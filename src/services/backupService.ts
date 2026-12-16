import { classifyPersistenceError, QaaatiDatabase } from '../db/qaaatiDb';
import {
  backupEnvelopeSchema,
  encryptedBackupEnvelopeSchema,
} from '../schemas/domainSchemas';
import { Booking, BookingPeriod, HallSettings, PaymentRecord } from '../types/booking';
import {
  buildAuditEntry,
  ensureReceiptSequenceFloorInTx,
  findBookingConflicts,
  listActiveBookings,
} from './bookingService';
import { detectFinancialDiscrepancy, fromMinorUnits, toMinorUnits } from './financeService';
import { createUuid, extractReceiptNumericSuffix } from './idService';

const VALID_PERIODS: BookingPeriod[] = [
  'full_day',
  'half_day_morning',
  'half_day_evening',
];

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('ميزة التشفير غير مدعومة في هذه البيئة.');
  }
  const baseKey = await subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createVersionedBackupPayload(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  settings: HallSettings,
  options?: { password?: string }
): Promise<{ jsonString: string; encrypted: boolean; filename: string; bookingCount: number }> {
  const bookings = await listActiveBookings(db, hallId);
  const seq = await db.receipt_sequences.get(hallId);
  const exportedAt = new Date().toISOString();

  const plainEnvelope = {
    schemaVersion: '2.0',
    app: 'QAAATI_PRO_2',
    hallId,
    exportedAt,
    encrypted: false as const,
    receiptSequenceNext: seq?.nextNumber ?? 2041,
    settings,
    bookings,
  };

  let jsonString: string;
  let encrypted = false;

  const password = options?.password?.trim();
  if (password) {
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    globalThis.crypto.getRandomValues(salt);
    globalThis.crypto.getRandomValues(iv);
    const iterations = 150_000;
    const key = await deriveAesKey(password, salt, iterations);
    const plaintext = new TextEncoder().encode(JSON.stringify(plainEnvelope));
    const cipherBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      plaintext
    );

    const encryptedEnvelope = {
      schemaVersion: '2.0' as const,
      app: 'QAAATI_PRO_2' as const,
      encrypted: true as const,
      kdf: 'PBKDF2-SHA256' as const,
      iterations,
      cipher: 'AES-256-GCM' as const,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      exportedAt,
    };
    jsonString = JSON.stringify(encryptedEnvelope, null, 2);
    encrypted = true;
  } else {
    jsonString = JSON.stringify(plainEnvelope, null, 2);
  }

  await db.audit_logs.add(
    buildAuditEntry({
      hallId,
      deviceId,
      action: 'backup_exported',
      entityType: 'backup',
      entityId: hallId,
      summary: `تصدير نسخة احتياطية ${encrypted ? 'مشفرة (AES-256-GCM)' : 'قياسية (JSON)'} تحتوي ${bookings.length} حجز`,
      metadata: { encrypted, bookingCount: bookings.length },
    })
  );

  const dateStamp = exportedAt.slice(0, 10);
  const filename = encrypted
    ? `qaaati-backup-${dateStamp}.qaaati.enc.json`
    : `qaaati-backup-${dateStamp}.json`;

  return { jsonString, encrypted, filename, bookingCount: bookings.length };
}

export interface BackupInspectionPreview {
  schemaVersion: string;
  encrypted: boolean;
  exportedAt: string;
  settings?: Partial<HallSettings>;
  bookings: Booking[];
  duplicateIdsCount: number;
  receiptCollisionsCount: number;
  dateConflictsCount: number;
  discrepancyCount: number;
  warnings: string[];
}

function normalizeImportedBookings(rawItems: unknown[], hallId: string): {
  bookings: Booking[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const bookings: Booking[] = [];
  const nowIso = new Date().toISOString();

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const customerName = String(obj.customerName || '').trim();
    if (!customerName) {
      warnings.push(`تم تجاوز سجل رقم #${i + 1} لخلوه من اسم الزبون.`);
      continue;
    }

    const rawDate = String(obj.date || '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : nowIso.slice(0, 10);
    const period: BookingPeriod = VALID_PERIODS.includes(obj.period as BookingPeriod)
      ? (obj.period as BookingPeriod)
      : 'full_day';
    const totalAmount = fromMinorUnits(
      toMinorUnits(Math.max(0, Number(obj.totalAmount) || 0))
    );
    const paidAmount = fromMinorUnits(
      toMinorUnits(Math.max(0, Number(obj.paidAmount) || 0))
    );
    const guestsCount = Math.max(1, Math.round(Number(obj.guestsCount) || 1));
    const id = String(obj.id || '').trim() || createUuid();
    const receiptNumber = String(obj.receiptNumber || '').trim() || `BK-${2041 + i}`;

    const payments: PaymentRecord[] = Array.isArray(obj.payments)
      ? obj.payments
          .filter((p) => p && typeof p === 'object')
          .map((p) => {
            const rec = p as Record<string, unknown>;
            return {
              id: String(rec.id || '').trim() || createUuid(),
              hallId,
              bookingId: id,
              amount: fromMinorUnits(toMinorUnits(Number(rec.amount) || 0)),
              date: /^\d{4}-\d{2}-\d{2}$/.test(String(rec.date || ''))
                ? String(rec.date)
                : date,
              note: rec.note ? String(rec.note) : undefined,
              kind:
                rec.kind === 'reversal' || rec.kind === 'adjustment'
                  ? rec.kind
                  : 'payment',
              referencePaymentId: rec.referencePaymentId
                ? String(rec.referencePaymentId)
                : undefined,
              reversalReason: rec.reversalReason ? String(rec.reversalReason) : undefined,
              createdAt: rec.createdAt ? String(rec.createdAt) : nowIso,
            };
          })
      : [];

    const discrepancy = detectFinancialDiscrepancy(
      { totalAmount, paidAmount, payments },
      nowIso
    );

    bookings.push({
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
      payments,
      createdAt: String(obj.createdAt || nowIso),
      updatedAt: nowIso,
      version: Number(obj.version) || 1,
      syncStatus: 'pending',
      deletedAt: null,
      financialDiscrepancy: discrepancy,
      isSample: Boolean(obj.isSample),
    });
  }

  return { bookings, warnings };
}

export async function inspectBackupFile(
  db: QaaatiDatabase,
  hallId: string,
  rawText: string,
  password?: string
): Promise<BackupInspectionPreview> {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error('الملف المحدد ليس ملف JSON صالحاً.');
  }

  let wasEncrypted = false;
  let unsealed: unknown = parsedJson;

  if (
    parsedJson &&
    typeof parsedJson === 'object' &&
    (parsedJson as Record<string, unknown>).encrypted === true
  ) {
    const encCheck = encryptedBackupEnvelopeSchema.safeParse(parsedJson);
    if (!encCheck.success) {
      throw new Error('بنية النسخة الاحتياطية المشفرة تالفة أو غير مدعومة.');
    }
    const cleanPass = password?.trim();
    if (!cleanPass) {
      throw new Error('هذه النسخة الاحتياطية مشفرة. يرجى إدخال كلمة مرور فك التشفير أولاً.');
    }
    try {
      const salt = base64ToBytes(encCheck.data.salt);
      const iv = base64ToBytes(encCheck.data.iv);
      const ciphertext = base64ToBytes(encCheck.data.ciphertext);
      const key = await deriveAesKey(cleanPass, salt, encCheck.data.iterations);
      const plainBuf = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        ciphertext as BufferSource
      );
      unsealed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plainBuf));
      wasEncrypted = true;
    } catch {
      throw new Error('كلمة المرور غير صحيحة أو أن الملف المشفر تالف.');
    }
  }

  let rawBookings: unknown[];
  let schemaVersion = '1.0';
  let exportedAt = new Date().toISOString();
  let settings: Partial<HallSettings> | undefined;

  if (Array.isArray(unsealed)) {
    rawBookings = unsealed;
  } else {
    const envCheck = backupEnvelopeSchema.safeParse(unsealed);
    if (!envCheck.success) {
      throw new Error('صيغة النسخة الاحتياطية غير مطابقة للمخطط المعتمد.');
    }
    rawBookings = envCheck.data.bookings;
    schemaVersion = envCheck.data.schemaVersion;
    exportedAt = envCheck.data.exportedAt;
    settings = envCheck.data.settings;
  }

  const { bookings, warnings } = normalizeImportedBookings(rawBookings, hallId);
  const existing = await listActiveBookings(db, hallId);
  const existingIds = new Set(existing.map((b) => b.id));
  const existingReceipts = new Set(existing.map((b) => b.receiptNumber));

  let duplicateIdsCount = 0;
  let receiptCollisionsCount = 0;
  let dateConflictsCount = 0;
  let discrepancyCount = 0;

  for (const b of bookings) {
    if (existingIds.has(b.id)) duplicateIdsCount += 1;
    if (existingReceipts.has(b.receiptNumber)) receiptCollisionsCount += 1;
    if (!existingIds.has(b.id) && b.status !== 'cancelled') {
      const conflicts = findBookingConflicts(
        existing,
        b.date,
        b.period,
        undefined,
        b.appointmentTime
      );
      if (conflicts.length > 0) dateConflictsCount += 1;
    }
    if (b.financialDiscrepancy) discrepancyCount += 1;
  }

  return {
    schemaVersion,
    encrypted: wasEncrypted,
    exportedAt,
    settings,
    bookings,
    duplicateIdsCount,
    receiptCollisionsCount,
    dateConflictsCount,
    discrepancyCount,
    warnings,
  };
}

export interface RestoreBackupResult {
  restoredCount: number;
  skippedDuplicates: number;
  skippedConflicts: number;
  reassignedReceipts: number;
  snapshotId: string;
}

export async function restoreBackupAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  preview: BackupInspectionPreview,
  mode: 'merge' | 'replace'
): Promise<RestoreBackupResult> {
  const nowIso = new Date().toISOString();
  const snapshotId = `pre_restore_snapshot_${Date.now()}`;

  try {
    return await db.transaction(
      'rw',
      [
        db.bookings,
        db.payments,
        db.receipt_sequences,
        db.hall_settings,
        db.audit_logs,
        db.app_metadata,
      ],
      async () => {
        const currentBookings = await db.bookings.where('hallId').equals(hallId).toArray();
        const currentSettings = await db.hall_settings.get(hallId);

        // Automatic pre-restore safety snapshot
        await db.app_metadata.put({
          key: snapshotId,
          value: {
            capturedAt: nowIso,
            hallId,
            bookings: currentBookings,
            settings: currentSettings,
          },
          updatedAt: nowIso,
        });

        let restoredCount = 0;
        let skippedDuplicates = 0;
        let skippedConflicts = 0;
        let reassignedReceipts = 0;

        if (mode === 'replace') {
          for (const old of currentBookings) {
            if (!old.deletedAt) {
              await db.bookings.put({ ...old, deletedAt: nowIso, updatedAt: nowIso });
            }
          }
        }

        const activeAfterMode =
          mode === 'replace' ? [] : currentBookings.filter((b) => !b.deletedAt);
        const usedReceiptSet = new Set(currentBookings.map((b) => b.receiptNumber));
        let maxReceiptNum = currentBookings.reduce(
          (max, b) => Math.max(max, extractReceiptNumericSuffix(b.receiptNumber)),
          2040
        );
        const seq = await db.receipt_sequences.get(hallId);
        if (seq && seq.nextNumber - 1 > maxReceiptNum) {
          maxReceiptNum = seq.nextNumber - 1;
        }

        const acceptedSoFar: Booking[] = [...activeAfterMode];

        for (const candidate of preview.bookings) {
          if (mode === 'merge' && activeAfterMode.some((b) => b.id === candidate.id)) {
            skippedDuplicates += 1;
            continue;
          }

          const conflicts =
            candidate.status === 'cancelled'
              ? []
              : findBookingConflicts(
                  acceptedSoFar,
                  candidate.date,
                  candidate.period,
                  undefined,
                  candidate.appointmentTime
                );
          if (conflicts.length > 0) {
            skippedConflicts += 1;
            continue;
          }

          let finalReceipt = candidate.receiptNumber;
          if (usedReceiptSet.has(finalReceipt)) {
            maxReceiptNum += 1;
            finalReceipt = `BK-${maxReceiptNum}`;
            reassignedReceipts += 1;
          }
          usedReceiptSet.add(finalReceipt);

          const suffix = extractReceiptNumericSuffix(finalReceipt);
          if (suffix > maxReceiptNum) maxReceiptNum = suffix;

          const toStore: Booking = {
            ...candidate,
            id: mode === 'replace' && currentBookings.some((b) => b.id === candidate.id)
              ? createUuid()
              : candidate.id,
            hallId,
            receiptNumber: finalReceipt,
            updatedAt: nowIso,
          };

          const fixedPayments = toStore.payments.map((p) => ({
            ...p,
            hallId,
            bookingId: toStore.id,
          }));
          toStore.payments = fixedPayments;

          await db.bookings.put(toStore);
          for (const p of fixedPayments) {
            await db.payments.put(p);
          }

          acceptedSoFar.push(toStore);
          restoredCount += 1;
        }

        await ensureReceiptSequenceFloorInTx(db, hallId, acceptedSoFar);

        if (preview.settings && currentSettings) {
          await db.hall_settings.put({
            ...currentSettings,
            hallPhone: preview.settings.hallPhone ?? currentSettings.hallPhone,
            hallAddress: preview.settings.hallAddress ?? currentSettings.hallAddress,
            businessCategory:
              preview.settings.businessCategory ?? currentSettings.businessCategory,
            currency: preview.settings.currency ?? currentSettings.currency,
            hallName: preview.settings.hallName ?? currentSettings.hallName,
            updatedAt: nowIso,
          });
        }

        await db.audit_logs.add(
          buildAuditEntry({
            hallId,
            deviceId,
            action: 'backup_imported',
            entityType: 'backup',
            entityId: snapshotId,
            summary: `استعادة نسخة احتياطية (${mode === 'merge' ? 'دمج' : 'استبدال'}): ${restoredCount} حجز مستعاد، ${skippedDuplicates} مكرر، ${skippedConflicts} متعارض`,
            metadata: {
              mode,
              restoredCount,
              skippedDuplicates,
              skippedConflicts,
              reassignedReceipts,
              snapshotId,
            },
          })
        );

        return {
          restoredCount,
          skippedDuplicates,
          skippedConflicts,
          reassignedReceipts,
          snapshotId,
        };
      }
    );
  } catch (err) {
    throw classifyPersistenceError(err);
  }
}
