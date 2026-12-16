import {
  classifyPersistenceError,
  DEFAULT_HALL_ID,
  QaaatiDatabase,
} from '../db/qaaatiDb';
import {
  Booking,
  BookingPeriod,
  HallSettings,
  MigrationReport,
  PaymentRecord,
} from '../types/booking';
import { buildAuditEntry, ensureReceiptSequenceFloorInTx } from './bookingService';
import { detectFinancialDiscrepancy, fromMinorUnits, toMinorUnits } from './financeService';
import { createUuid, extractReceiptNumericSuffix } from './idService';

export const LEGACY_KEYS = {
  bookings: 'banquet_hall_bookings_v1',
  settings: 'banquet_hall_settings_v1',
  seenAlerts: 'banquet_hall_seen_alerts_v1',
  license: 'banquet_hall_license_v1',
  trialUsage: 'banquet_hall_trial_usage_v1',
  preMigrationSnapshot: 'qaaati_pre_migration_snapshot_v1',
} as const;

const MIGRATION_META_KEY = 'migration_v1_report';
const VALID_PERIODS: BookingPeriod[] = [
  'full_day',
  'half_day_morning',
  'half_day_evening',
];

export const PRODUCTION_DEFAULT_SETTINGS: HallSettings = {
  hallId: DEFAULT_HALL_ID,
  hallName: 'مركز إدارة المواعيد',
  hallPhone: '',
  hallAddress: '',
  businessCategory: 'general',
  currency: 'د.ج',
  soundAlertsEnabled: true,
  browserNotificationsEnabled: false,
};

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function hasLegacyLocalStorageData(): boolean {
  try {
    return Boolean(
      localStorage.getItem(LEGACY_KEYS.bookings) ||
        localStorage.getItem(LEGACY_KEYS.settings) ||
        localStorage.getItem(LEGACY_KEYS.seenAlerts)
    );
  } catch {
    return false;
  }
}

export async function runLegacyMigrationIfNeeded(
  db: QaaatiDatabase,
  hallId: string = DEFAULT_HALL_ID,
  deviceId: string = 'local-device'
): Promise<MigrationReport> {
  const startedAt = new Date().toISOString();

  const existingMeta = await db.app_metadata.get(MIGRATION_META_KEY);
  const hasNewLegacyData = hasLegacyLocalStorageData();

  if (existingMeta && !hasNewLegacyData) {
    return existingMeta.value as MigrationReport;
  }

  let rawBookingsStr: string | null = null;
  let rawSettingsStr: string | null = null;
  let rawSeenAlertsStr: string | null = null;
  let rawLicenseStr: string | null = null;
  let rawTrialStr: string | null = null;

  try {
    rawBookingsStr = localStorage.getItem(LEGACY_KEYS.bookings);
    rawSettingsStr = localStorage.getItem(LEGACY_KEYS.settings);
    rawSeenAlertsStr = localStorage.getItem(LEGACY_KEYS.seenAlerts);
    rawLicenseStr = localStorage.getItem(LEGACY_KEYS.license);
    rawTrialStr = localStorage.getItem(LEGACY_KEYS.trialUsage);
  } catch {
    // localStorage inaccessible
  }

  if (!rawBookingsStr && !rawSettingsStr && !rawSeenAlertsStr) {
    const emptyReport: MigrationReport = {
      status: 'not_needed',
      startedAt,
      completedAt: new Date().toISOString(),
      migratedBookings: 0,
      migratedPayments: 0,
      skippedRecords: 0,
      correctedReceiptCollisions: 0,
      flaggedDiscrepancies: 0,
      discrepancyDetails: [],
      warnings: [],
    };
    await db.app_metadata.put({
      key: MIGRATION_META_KEY,
      value: emptyReport,
      updatedAt: new Date().toISOString(),
    });
    return emptyReport;
  }

  // Save a pre-migration snapshot safely before altering anything
  const snapshotPayload = {
    capturedAt: startedAt,
    bookings: rawBookingsStr,
    settings: rawSettingsStr,
    seenAlerts: rawSeenAlertsStr,
    license: rawLicenseStr,
    trialUsage: rawTrialStr,
  };
  try {
    localStorage.setItem(LEGACY_KEYS.preMigrationSnapshot, JSON.stringify(snapshotPayload));
  } catch {
    // Non-fatal if localStorage quota is tight; still store in Dexie app_metadata
  }

  const warnings: string[] = [];
  const discrepancyDetails: MigrationReport['discrepancyDetails'] = [];
  let skippedRecords = 0;
  let correctedReceiptCollisions = 0;
  let migratedPayments = 0;

  let parsedSettings: HallSettings | null = null;
  if (rawSettingsStr) {
    try {
      const s = JSON.parse(rawSettingsStr) as Record<string, unknown>;
      parsedSettings = {
        hallId,
        hallName: String(s.hallName || PRODUCTION_DEFAULT_SETTINGS.hallName).trim(),
        hallPhone: String(s.hallPhone ?? ''),
        hallAddress: String(s.hallAddress ?? ''),
        businessCategory: s.businessCategory ? String(s.businessCategory) : 'general',
        currency: String(s.currency || 'د.ج'),
        soundAlertsEnabled:
          typeof s.soundAlertsEnabled === 'boolean' ? s.soundAlertsEnabled : true,
        browserNotificationsEnabled:
          typeof s.browserNotificationsEnabled === 'boolean'
            ? s.browserNotificationsEnabled
            : false,
        updatedAt: startedAt,
      };
    } catch {
      warnings.push('تعذر قراءة ملف الإعدادات القديم؛ تم استخدام الإعدادات الافتراضية.');
    }
  }

  let parsedSeenAlerts: string[] = [];
  if (rawSeenAlertsStr) {
    try {
      const arr = JSON.parse(rawSeenAlertsStr);
      if (Array.isArray(arr)) parsedSeenAlerts = arr.map(String);
    } catch {
      warnings.push('تعذر قراءة سجل التنبيهات المقروءة القديم.');
    }
  }

  const normalizedBookings: Booking[] = [];
  const normalizedPayments: PaymentRecord[] = [];
  const seenReceiptNumbers = new Set<string>();
  const seenBookingIds = new Set<string>();
  let maxReceiptCounter = 2040;

  if (rawBookingsStr) {
    let rawList: unknown = [];
    try {
      rawList = JSON.parse(rawBookingsStr);
    } catch {
      warnings.push('ملف الحجوزات القديم غير قابل للقراءة JSON.');
      rawList = [];
    }

    if (Array.isArray(rawList)) {
      for (let i = 0; i < rawList.length; i++) {
        const item = rawList[i];
        if (!item || typeof item !== 'object') {
          skippedRecords += 1;
          continue;
        }
        const obj = item as Record<string, unknown>;
        const customerName = String(obj.customerName || '').trim();
        if (!customerName) {
          skippedRecords += 1;
          warnings.push(`تم تجاهل سجل حجز قديم رقم #${i + 1} لعدم وجود اسم زبون.`);
          continue;
        }

        let id = String(obj.id || '').trim() || createUuid();
        if (seenBookingIds.has(id)) {
          id = createUuid();
        }
        seenBookingIds.add(id);

        const rawDate = String(obj.date || '').trim();
        const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getTodayIso();
        const rawPeriod = String(obj.period || '') as BookingPeriod;
        const period: BookingPeriod = VALID_PERIODS.includes(rawPeriod)
          ? rawPeriod
          : 'full_day';

        const totalAmount = fromMinorUnits(
          toMinorUnits(Math.max(0, Number(obj.totalAmount) || 0))
        );
        const paidAmount = fromMinorUnits(
          toMinorUnits(Math.max(0, Number(obj.paidAmount) || 0))
        );
        const guestsCount = Math.max(1, Math.round(Number(obj.guestsCount) || 1));

        let receiptNumber = String(obj.receiptNumber || '').trim();
        const numericSuffix = extractReceiptNumericSuffix(receiptNumber);
        if (numericSuffix > maxReceiptCounter) {
          maxReceiptCounter = numericSuffix;
        }

        if (!receiptNumber || seenReceiptNumbers.has(receiptNumber)) {
          maxReceiptCounter += 1;
          const oldNum = receiptNumber || 'بدون رقم';
          receiptNumber = `BK-${maxReceiptCounter}`;
          correctedReceiptCollisions += 1;
          warnings.push(
            `تعارض رقم وصل في السجل القديم (${oldNum}) للزبون «${customerName}»، تم تعيين ${receiptNumber}.`
          );
        }
        seenReceiptNumbers.add(receiptNumber);

        const bookingPayments: PaymentRecord[] = [];
        if (Array.isArray(obj.payments)) {
          for (let pIdx = 0; pIdx < obj.payments.length; pIdx++) {
            const rawPay = obj.payments[pIdx];
            if (!rawPay || typeof rawPay !== 'object') continue;
            const pObj = rawPay as Record<string, unknown>;
            const amt = fromMinorUnits(toMinorUnits(Number(pObj.amount) || 0));
            const pDateRaw = String(pObj.date || '').trim();
            const pDate = /^\d{4}-\d{2}-\d{2}$/.test(pDateRaw) ? pDateRaw : date;
            const paymentRec: PaymentRecord = {
              id: String(pObj.id || '').trim() || createUuid(),
              hallId,
              bookingId: id,
              amount: amt,
              date: pDate,
              note: pObj.note ? String(pObj.note) : undefined,
              kind: 'payment',
              createdAt: String(obj.createdAt || startedAt),
            };
            bookingPayments.push(paymentRec);
            normalizedPayments.push(paymentRec);
            migratedPayments += 1;
          }
        }

        // Check financial discrepancy WITHOUT silently altering user's paidAmount
        const discrepancy = detectFinancialDiscrepancy(
          { totalAmount, paidAmount, payments: bookingPayments },
          startedAt
        );
        if (discrepancy) {
          discrepancyDetails.push({
            bookingId: id,
            customerName,
            receiptNumber,
            recordedPaid: discrepancy.recordedPaid,
            ledgerSum: discrepancy.expectedPaid,
          });
        }

        normalizedBookings.push({
          id,
          hallId,
          receiptNumber,
          customerName,
          phone: String(obj.phone || '').trim(),
          date,
          appointmentTime: obj.appointmentTime ? String(obj.appointmentTime).trim() : undefined,
          serviceType: obj.serviceType ? String(obj.serviceType).trim() : undefined,
          status:
            obj.status === 'pending' || obj.status === 'completed' || obj.status === 'cancelled'
              ? obj.status
              : 'confirmed',
          notes: String(obj.notes || ''),
          period,
          guestsCount,
          totalAmount,
          paidAmount,
          payments: bookingPayments,
          createdAt: String(obj.createdAt || startedAt),
          updatedAt: startedAt,
          version: 1,
          syncStatus: 'pending',
          deletedAt: null,
          financialDiscrepancy: discrepancy,
          isSample: Boolean(obj.isSample),
        });
      }
    }
  }

  try {
    await db.transaction(
      'rw',
      [
        db.halls,
        db.bookings,
        db.payments,
        db.receipt_sequences,
        db.hall_settings,
        db.audit_logs,
        db.app_metadata,
      ],
      async () => {
        await db.app_metadata.put({
          key: 'pre_migration_snapshot_v1',
          value: snapshotPayload,
          updatedAt: startedAt,
        });

        const existingHall = await db.halls.get(hallId);
        if (!existingHall) {
          await db.halls.put({
            id: hallId,
            name: parsedSettings?.hallName || PRODUCTION_DEFAULT_SETTINGS.hallName,
            phone: parsedSettings?.hallPhone || '',
            address: parsedSettings?.hallAddress || '',
            currency: parsedSettings?.currency || 'د.ج',
            createdAt: startedAt,
            updatedAt: startedAt,
          });
        }

        if (parsedSettings) {
          await db.hall_settings.put({ ...parsedSettings, hallId });
        }

        if (parsedSeenAlerts.length > 0) {
          await db.app_metadata.put({
            key: `seen_alerts_${hallId}`,
            value: parsedSeenAlerts,
            updatedAt: startedAt,
          });
        }

        // Idempotent bulk put (no duplicate insertion if rerun)
        for (const b of normalizedBookings) {
          const already = await db.bookings.get(b.id);
          if (!already) {
            await db.bookings.put(b);
          }
        }
        for (const p of normalizedPayments) {
          const alreadyPay = await db.payments.get(p.id);
          if (!alreadyPay) {
            await db.payments.put(p);
          }
        }

        await ensureReceiptSequenceFloorInTx(db, hallId, normalizedBookings);

        if (discrepancyDetails.length > 0) {
          for (const d of discrepancyDetails) {
            await db.audit_logs.add(
              buildAuditEntry({
                hallId,
                deviceId,
                action: 'discrepancy_flagged',
                entityType: 'booking',
                entityId: d.bookingId,
                summary: `رصد فرق حسابي عند الترحيل للحجز ${d.receiptNumber} (${d.customerName}): المسجل ${d.recordedPaid} مقابل مجموع الدفعات ${d.ledgerSum}`,
                metadata: d,
              })
            );
          }
        }

        const completedAt = new Date().toISOString();
        const report: MigrationReport = {
          status:
            warnings.length > 0 || discrepancyDetails.length > 0
              ? 'completed_with_warnings'
              : 'completed',
          startedAt,
          completedAt,
          migratedBookings: normalizedBookings.length,
          migratedPayments,
          skippedRecords,
          correctedReceiptCollisions,
          flaggedDiscrepancies: discrepancyDetails.length,
          discrepancyDetails,
          warnings,
          backupSnapshotKey: LEGACY_KEYS.preMigrationSnapshot,
        };

        await db.audit_logs.add(
          buildAuditEntry({
            hallId,
            deviceId,
            action: 'migration_completed',
            entityType: 'migration',
            entityId: hallId,
            summary: `ترحيل البيانات المحلية إلى IndexedDB: ${normalizedBookings.length} حجز، ${migratedPayments} دفعة، ${discrepancyDetails.length} فروقات مالية مرصودة`,
            metadata: {
              migratedBookings: normalizedBookings.length,
              migratedPayments,
              correctedReceiptCollisions,
              flaggedDiscrepancies: discrepancyDetails.length,
            },
          })
        );

        await db.app_metadata.put({
          key: MIGRATION_META_KEY,
          value: report,
          updatedAt: completedAt,
        });
      }
    );

    // Verify readback from Dexie before clearing legacy data keys
    const verifiedCount = await db.bookings.where('hallId').equals(hallId).count();
    if (verifiedCount < normalizedBookings.length) {
      throw new Error('فشل التحقق من قراءة السجلات المرحلة في قاعدة البيانات.');
    }

    try {
      localStorage.removeItem(LEGACY_KEYS.bookings);
      localStorage.removeItem(LEGACY_KEYS.settings);
      localStorage.removeItem(LEGACY_KEYS.seenAlerts);
    } catch {
      // Ignore cleanup failures safely
    }

    const saved = await db.app_metadata.get(MIGRATION_META_KEY);
    return saved?.value as MigrationReport;
  } catch (err) {
    throw classifyPersistenceError(err);
  }
}
