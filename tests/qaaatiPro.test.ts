import 'fake-indexeddb/auto';
import * as ed25519 from '@noble/ed25519';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createQaaatiDatabase,
  QaaatiDatabase,
  StoragePersistenceError,
} from '../src/db/qaaatiDb';
import {
  setHallPinLock,
  verifyHallPin,
} from '../src/services/accountService';
import {
  createVersionedBackupPayload,
  inspectBackupFile,
  restoreBackupAtomic,
} from '../src/services/backupService';
import {
  BookingConflictError,
  deleteBookingAtomic,
  listActiveBookings,
  recordPaymentAtomic,
  reversePaymentAtomic,
  saveBookingAtomic,
} from '../src/services/bookingService';
import {
  calculateLedgerPaidAmount,
  computeFinancialReports,
  detectFinancialDiscrepancy,
  fromMinorUnits,
  toMinorUnits,
  validateNewPayment,
} from '../src/services/financeService';
import {
  canonicalizeLicenseV2Message,
  verifyV2LicenseToken,
} from '../src/services/licenseV2Service';
import {
  LEGACY_KEYS,
  runLegacyMigrationIfNeeded,
} from '../src/services/migrationService';
import {
  resolveSyncConflictAtomic,
  runSyncCycle,
  SyncTransportAdapter,
} from '../src/services/syncService';
import { Booking } from '../src/types/booking';
import {
  getTrialStatus,
  startOrResumeTrialWindow,
  TRIAL_DURATION_MS,
  TRIAL_LICENSE_KEY,
  validateLicenseKey,
} from '../src/utils/license';

// Minimal in-memory localStorage mock for Node test environment
function installLocalStorageMock() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
  });
  return mock;
}

// Helper ONLY for legacy golden test generation inside unit tests
function makeLegacyKeyForTest(core: string, hallName: string): string {
  const bytes = new TextEncoder().encode(hallName);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const encodedHall = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const input = `${core}|${encodedHall}|ELOUED-HALL-2026-SECRET`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const len = alpha.length;
  const chk =
    alpha[unsigned % len] +
    alpha[Math.floor(unsigned / len) % len] +
    alpha[Math.floor(unsigned / (len * len)) % len];
  return `${core}-${chk}.${encodedHall}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

describe('QAAATI PRO 2.0 Automated Verification Suite', () => {
  let db: QaaatiDatabase;
  const hallId = 'hall_test_main';
  const deviceId = 'device_test_1';

  beforeEach(async () => {
    installLocalStorageMock();
    db = createQaaatiDatabase(`qaaati_test_${Date.now()}_${Math.random()}`);
    await db.open();
  });

  // 1. Booking Engine & Conflict Prevention
  describe('1. Booking Conflict Prevention & Double-Submit Guard', () => {
    it('blocks conflicting bookings on the same date while allowing morning + evening half-days', async () => {
      const morning = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'أحمد الصباحي',
        phone: '0550111111',
        date: '2026-12-20',
        period: 'half_day_morning',
        guestsCount: 120,
        totalAmount: 100000,
        paidAmount: 25000,
        notes: '',
      });

      // Same morning slot MUST fail atomically
      await expect(
        saveBookingAtomic(db, hallId, deviceId, {
          customerName: 'عميل متعارض',
          phone: '0550222222',
          date: '2026-12-20',
          period: 'half_day_morning',
          guestsCount: 100,
          totalAmount: 90000,
          paidAmount: 0,
          notes: '',
        })
      ).rejects.toThrow(BookingConflictError);

      // Full day on date with morning booking MUST fail
      await expect(
        saveBookingAtomic(db, hallId, deviceId, {
          customerName: 'عميل نهار كامل',
          phone: '0550333333',
          date: '2026-12-20',
          period: 'full_day',
          guestsCount: 250,
          totalAmount: 200000,
          paidAmount: 0,
          notes: '',
        })
      ).rejects.toThrow(BookingConflictError);

      // Evening slot on same date MUST succeed
      const evening = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'سارة المسائي',
        phone: '0550444444',
        date: '2026-12-20',
        period: 'half_day_evening',
        guestsCount: 180,
        totalAmount: 130000,
        paidAmount: 50000,
        notes: '',
      });
      expect(evening.id).not.toBe(morning.id);

      // Editing morning booking itself excludes self from conflict check
      const editedMorning = await saveBookingAtomic(
        db,
        hallId,
        deviceId,
        {
          customerName: 'أحمد الصباحي المعدل',
          phone: '0550111111',
          date: '2026-12-20',
          period: 'half_day_morning',
          guestsCount: 140,
          totalAmount: 110000,
          paidAmount: 25000,
          notes: 'تحديث',
        },
        morning.id
      );
      expect(editedMorning.customerName).toBe('أحمد الصباحي المعدل');
    });

    it('prevents concurrent double-click race conditions on the same date', async () => {
      const results = await Promise.allSettled([
        saveBookingAtomic(db, hallId, deviceId, {
          customerName: 'طلب أول',
          phone: '0550100100',
          date: '2026-12-25',
          period: 'full_day',
          guestsCount: 200,
          totalAmount: 180000,
          paidAmount: 50000,
          notes: '',
        }),
        saveBookingAtomic(db, hallId, deviceId, {
          customerName: 'طلب مكرر سريع',
          phone: '0550200200',
          date: '2026-12-25',
          period: 'full_day',
          guestsCount: 200,
          totalAmount: 180000,
          paidAmount: 50000,
          notes: '',
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
    });

    it('allows multiple timed appointments on the same period with distinct times, blocks exact time duplicates, and frees cancelled slots', async () => {
      const appt1 = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'مراجع أول',
        phone: '0551112233',
        date: '2026-12-26',
        period: 'half_day_morning',
        appointmentTime: '09:00',
        serviceType: 'كشف واستشارة',
        status: 'confirmed',
        guestsCount: 1,
        totalAmount: 5000,
        paidAmount: 2000,
        notes: '',
      });

      // Different time in the same morning period MUST succeed
      const appt2 = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'مراجع ثاني',
        phone: '0552223344',
        date: '2026-12-26',
        period: 'half_day_morning',
        appointmentTime: '10:30',
        serviceType: 'جلسة متابعة',
        status: 'pending',
        guestsCount: 1,
        totalAmount: 4000,
        paidAmount: 0,
        notes: '',
      });
      expect(appt2.id).not.toBe(appt1.id);
      expect(appt2.appointmentTime).toBe('10:30');

      // Exact duplicate time MUST fail
      await expect(
        saveBookingAtomic(db, hallId, deviceId, {
          customerName: 'مراجع متعارض بالوقت',
          phone: '0553334455',
          date: '2026-12-26',
          period: 'half_day_morning',
          appointmentTime: '09:00',
          serviceType: 'كشف',
          status: 'confirmed',
          guestsCount: 1,
          totalAmount: 5000,
          paidAmount: 0,
          notes: '',
        })
      ).rejects.toThrow(BookingConflictError);

      // Cancelling appt1 frees 09:00 so a new appointment at 09:00 succeeds
      await saveBookingAtomic(
        db,
        hallId,
        deviceId,
        {
          customerName: appt1.customerName,
          phone: appt1.phone,
          date: appt1.date,
          period: appt1.period,
          appointmentTime: appt1.appointmentTime,
          serviceType: appt1.serviceType,
          status: 'cancelled',
          guestsCount: appt1.guestsCount,
          totalAmount: appt1.totalAmount,
          paidAmount: appt1.paidAmount,
          notes: appt1.notes,
        },
        appt1.id
      );

      const replacement = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'بديل الساعة 09:00',
        phone: '0554445566',
        date: '2026-12-26',
        period: 'half_day_morning',
        appointmentTime: '09:00',
        serviceType: 'كشف جديد',
        status: 'confirmed',
        guestsCount: 1,
        totalAmount: 5000,
        paidAmount: 5000,
        notes: '',
      });
      expect(replacement.appointmentTime).toBe('09:00');
      expect(replacement.status).toBe('confirmed');
    });
  });

  // 2. Financial Integrity, Reversals & Reports
  describe('2. Financial Engine, Ledger Verification & Reversals', () => {
    it('performs exact integer minor-unit arithmetic without floating-point drift', () => {
      const minorSum = toMinorUnits(100.1) + toMinorUnits(200.2);
      expect(fromMinorUnits(minorSum)).toBe(300.3);
    });

    it('rejects invalid or over-remaining payments and supports non-destructive reversals', async () => {
      const bk = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'كريم المالي',
        phone: '0550999888',
        date: '2026-12-28',
        period: 'full_day',
        guestsCount: 250,
        totalAmount: 200000,
        paidAmount: 50000,
        notes: '',
      });

      expect(validateNewPayment(bk, 0, '2026-12-11').valid).toBe(false);
      expect(validateNewPayment(bk, 160000, '2026-12-11').valid).toBe(false);

      await expect(
        recordPaymentAtomic(db, hallId, deviceId, bk.id, {
          amount: 160000,
          date: '2026-12-11',
          note: 'دفعة زائدة',
        })
      ).rejects.toThrow();

      const afterPay = await recordPaymentAtomic(db, hallId, deviceId, bk.id, {
        amount: 75000,
        date: '2026-12-11',
        note: 'دفعة ثانية',
      });
      expect(afterPay.paidAmount).toBe(125000);
      expect(calculateLedgerPaidAmount(afterPay.payments)).toBe(125000);

      // Reverse the 75,000 payment with an explicit reason
      const secondPaymentId = afterPay.payments[1].id;
      const afterReversal = await reversePaymentAtomic(db, hallId, deviceId, {
        bookingId: bk.id,
        targetPaymentId: secondPaymentId,
        reason: 'خطأ في إدخال قيمة الدفعة',
        date: '2026-12-12',
      });

      expect(afterReversal.paidAmount).toBe(50000);
      expect(afterReversal.payments).toHaveLength(3);
      expect(afterReversal.payments[2].kind).toBe('reversal');

      const report = computeFinancialReports([afterReversal]);
      expect(report.totalPaidFromBookings).toBe(50000);
      expect(report.totalLedgerCollected).toBe(50000);
      expect(report.totalRemaining).toBe(150000);
    });
  });

  // 3. Permanent Atomic Receipt Sequences
  describe('3. Receipt Number Monotonicity & Non-Reuse', () => {
    it('never reuses deleted receipt numbers and advances past imported receipts', async () => {
      const b1 = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'عميل 1',
        phone: '0550000001',
        date: '2026-12-15',
        period: 'full_day',
        guestsCount: 100,
        totalAmount: 50000,
        paidAmount: 0,
        notes: '',
      });
      const b2 = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'عميل 2',
        phone: '0550000002',
        date: '2026-12-16',
        period: 'full_day',
        guestsCount: 100,
        totalAmount: 50000,
        paidAmount: 0,
        notes: '',
      });
      expect(b1.receiptNumber).toBe('BK-2041');
      expect(b2.receiptNumber).toBe('BK-2042');

      // Delete BK-2042
      await deleteBookingAtomic(db, hallId, deviceId, b2.id);

      // Next booking MUST get BK-2043, NEVER BK-2042!
      const b3 = await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'عميل 3',
        phone: '0550000003',
        date: '2026-12-17',
        period: 'full_day',
        guestsCount: 100,
        totalAmount: 50000,
        paidAmount: 0,
        notes: '',
      });
      expect(b3.receiptNumber).toBe('BK-2043');
    });
  });

  // 4. Legacy Migration & Discrepancy Flagging
  describe('4. Legacy localStorage Migration & Financial Discrepancy Detection', () => {
    it('migrates legacy records idempotently, resolves duplicate receipts, and flags payment mismatches', async () => {
      localStorage.setItem(
        LEGACY_KEYS.settings,
        JSON.stringify({
          hallName: 'قاعة الأمل القديمة',
          hallPhone: '0551234567',
          hallAddress: 'الوادي',
          currency: 'د.ج',
        })
      );
      localStorage.setItem(
        LEGACY_KEYS.bookings,
        JSON.stringify([
          {
            id: 'old-1',
            receiptNumber: 'BK-2050',
            customerName: 'حجز قديم متطابق',
            phone: '0551000000',
            date: '2026-12-18',
            period: 'full_day',
            guestsCount: 200,
            totalAmount: 100000,
            paidAmount: 40000,
            payments: [{ id: 'p1', amount: 40000, date: '2026-12-01' }],
          },
          {
            id: 'old-2',
            receiptNumber: 'BK-2050', // Duplicate receipt collision!
            customerName: 'حجز قديم بفرق مالي',
            phone: '0552000000',
            date: '2026-12-19',
            period: 'full_day',
            guestsCount: 150,
            totalAmount: 90000,
            paidAmount: 50000, // Mismatch vs ledger 30000!
            payments: [{ id: 'p2', amount: 30000, date: '2026-12-02' }],
          },
        ])
      );

      const report = await runLegacyMigrationIfNeeded(db, hallId, deviceId);
      expect(report.migratedBookings).toBe(2);
      expect(report.correctedReceiptCollisions).toBe(1);
      expect(report.flaggedDiscrepancies).toBe(1);

      const migrated = await listActiveBookings(db, hallId);
      expect(migrated).toHaveLength(2);
      expect(new Set(migrated.map((b) => b.receiptNumber)).size).toBe(2);

      // Paid amount was NOT silently altered; discrepancy was flagged
      const mismatched = migrated.find((b) => b.id === 'old-2')!;
      expect(mismatched.paidAmount).toBe(50000);
      expect(mismatched.financialDiscrepancy?.expectedPaid).toBe(30000);
      expect(detectFinancialDiscrepancy(mismatched)).not.toBeNull();

      // Legacy keys cleaned up after verified readback
      expect(localStorage.getItem(LEGACY_KEYS.bookings)).toBeNull();

      // Idempotent second run does not duplicate
      const secondRun = await runLegacyMigrationIfNeeded(db, hallId, deviceId);
      expect(secondRun.migratedBookings).toBe(2);
      expect(await listActiveBookings(db, hallId)).toHaveLength(2);
    });

    it('surfaces StoragePersistenceError (isQuotaError=true) when storage quota fails instead of swallowing errors', async () => {
      const originalTx = db.transaction.bind(db);
      db.transaction = (() => {
        const err = new Error('Storage quota exceeded');
        err.name = 'QuotaExceededError';
        return Promise.reject(err);
      }) as unknown as typeof db.transaction;

      let caught: unknown;
      try {
        await saveBookingAtomic(db, hallId, deviceId, {
          customerName: 'اختبار امتلاء الذاكرة',
          phone: '0550990099',
          date: '2026-12-30',
          period: 'full_day',
          guestsCount: 150,
          totalAmount: 100000,
          paidAmount: 0,
          notes: '',
        });
      } catch (e) {
        caught = e;
      } finally {
        db.transaction = originalTx;
      }

      expect(caught).toBeInstanceOf(StoragePersistenceError);
      expect((caught as StoragePersistenceError).isQuotaError).toBe(true);
    });
  });

  // 5. Dual Licensing: Legacy Golden Tests + V2 Ed25519
  describe('5. Dual Licensing Architecture (Legacy + V2 Ed25519)', () => {
    it('passes legacy golden tests for HALL-TRIAL-2026 and HALL-XXXX-CCC.<BASE64URL>', () => {
      // Trial key valid initially, expires after 30 minutes
      expect(validateLicenseKey(TRIAL_LICENSE_KEY).valid).toBe(true);
      const start = Date.now() - TRIAL_DURATION_MS - 5000;
      localStorage.setItem(
        'banquet_hall_trial_usage_v1',
        JSON.stringify({ startedAt: start, expiresAt: start + TRIAL_DURATION_MS })
      );
      expect(getTrialStatus().expired).toBe(true);
      expect(validateLicenseKey(TRIAL_LICENSE_KEY).valid).toBe(false);

      // Paid hall-bound legacy key
      const validLegacyKey = makeLegacyKeyForTest('HALL-9A7K', 'قاعة الفردوس الذهبية');
      const verified = validateLicenseKey(validLegacyKey);
      expect(verified.valid).toBe(true);
      expect(verified.mode).toBe('full');
      expect(verified.licensedHallName).toBe('قاعة الفردوس الذهبية');

      // Tampered checksum fails
      expect(validateLicenseKey('HALL-9A7K-ZZZ.2YLYp9i52Kk=').valid).toBe(false);
    });

    it('verifies V2 Ed25519 signed licenses offline and rejects tampering/expiration', async () => {
      // Generate ephemeral keypair purely inside the test
      const { secretKey, publicKey } = await ed25519.keygenAsync();
      const pubHex = bytesToHex(publicKey);

      const unsigned = {
        version: 2 as const,
        licenseId: 'LIC-2026-0001',
        hallId,
        hallName: 'قصر اليمامة الملكي',
        productId: 'QAAATI_PRO_2' as const,
        issuedAt: '2026-12-01T00:00:00.000Z',
        expiresAt: '2028-12-01T00:00:00.000Z',
        plan: 'pro' as const,
        allowedDevices: 5,
      };
      const msg = canonicalizeLicenseV2Message(unsigned);
      const sig = await ed25519.signAsync(msg, secretKey);
      const payloadB64 = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(unsigned)));
      const token = `QAAATI2.${payloadB64}.${bytesToBase64Url(sig)}`;

      const okRes = await verifyV2LicenseToken(token, { publicKeyHex: pubHex });
      expect(okRes.valid).toBe(true);
      expect(okRes.payload?.hallName).toBe('قصر اليمامة الملكي');

      // Tampered hallName fails Ed25519 verification
      const tampered = { ...unsigned, hallName: 'قاعة مزورة' };
      const tamperedToken = `QAAATI2.${bytesToBase64Url(
        new TextEncoder().encode(JSON.stringify(tampered))
      )}.${bytesToBase64Url(sig)}`;
      const failRes = await verifyV2LicenseToken(tamperedToken, { publicKeyHex: pubHex });
      expect(failRes.valid).toBe(false);

      // Expired check
      const expiredRes = await verifyV2LicenseToken(token, {
        publicKeyHex: pubHex,
        nowMs: Date.parse('2029-01-01T00:00:00.000Z'),
      });
      expect(expiredRes.valid).toBe(false);
    });
  });

  // 6. Encrypted Backups, PBKDF2 PIN Lock & Two-Device Sync Conflict Resolution
  describe('6. Encrypted Backups, PBKDF2 PIN Lock & 2-Device Sync Conflicts', () => {
    it('encrypts/decrypts AES-256-GCM backups and hashes PINs via PBKDF2', async () => {
      await setHallPinLock(db, hallId, deviceId, '4590');
      expect(await verifyHallPin(db, hallId, '4590')).toBe(true);
      expect(await verifyHallPin(db, hallId, '0000')).toBe(false);

      await saveBookingAtomic(db, hallId, deviceId, {
        customerName: 'عميل النسخة المشفرة',
        phone: '0555123123',
        date: '2027-01-10',
        period: 'full_day',
        guestsCount: 220,
        totalAmount: 150000,
        paidAmount: 60000,
        notes: '',
      });

      const exported = await createVersionedBackupPayload(
        db,
        hallId,
        deviceId,
        {
          hallName: 'قاعة التشفير',
          hallPhone: '0555123123',
          hallAddress: 'الجزائر',
          currency: 'د.ج',
          soundAlertsEnabled: true,
          browserNotificationsEnabled: false,
        },
        { password: 'StrongBackupPassword#2026' }
      );
      expect(exported.encrypted).toBe(true);

      // Wrong password must fail
      await expect(
        inspectBackupFile(db, hallId, exported.jsonString, 'WrongPass')
      ).rejects.toThrow();

      // Correct password previews & restores
      const preview = await inspectBackupFile(
        db,
        hallId,
        exported.jsonString,
        'StrongBackupPassword#2026'
      );
      expect(preview.encrypted).toBe(true);
      expect(preview.bookings).toHaveLength(1);

      const restored = await restoreBackupAtomic(db, hallId, deviceId, preview, 'replace');
      expect(restored.restoredCount).toBe(1);
    });

    it('detects 2-device booking conflicts during sync without silent LWW and resolves cleanly', async () => {
      // Device A books 2027-02-14 locally offline
      const localBooking = await saveBookingAtomic(db, hallId, 'device_A', {
        customerName: 'زبون الجهاز الأول',
        phone: '0551111111',
        date: '2027-02-14',
        period: 'full_day',
        guestsCount: 300,
        totalAmount: 250000,
        paidAmount: 100000,
        notes: '',
      });

      // Remote Device B already booked the same date with a different booking ID
      const remoteBooking: Booking = {
        id: 'remote-booking-b',
        hallId,
        receiptNumber: 'BK-3001',
        customerName: 'زبون الجهاز الثاني',
        phone: '0552222222',
        date: '2027-02-14',
        period: 'full_day',
        guestsCount: 280,
        totalAmount: 240000,
        paidAmount: 120000,
        notes: '',
        payments: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        version: 1,
      };

      const mockAdapter: SyncTransportAdapter = {
        isConfigured: () => true,
        async pushOutbox(_hid, items) {
          return { acceptedIds: items.map((i) => i.id) };
        },
        async pullChanges() {
          return { nextCursor: 'cursor-2', remoteBookings: [remoteBooking] };
        },
      };

      await db.sync_state.put({
        hallId,
        cursor: null,
        lastSyncAt: null,
        syncEnabled: true,
        autoSyncOnReconnect: true,
      });

      const syncRes = await runSyncCycle(db, hallId, 'device_A', mockAdapter);
      expect(syncRes.conflictsDetected).toBe(1);

      const conflicts = await db.sync_conflicts.where('hallId').equals(hallId).toArray();
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0].resolvedAt).toBeUndefined();

      // Local booking is preserved until owner decides
      const activeBefore = await listActiveBookings(db, hallId);
      expect(activeBefore.some((b) => b.id === localBooking.id)).toBe(true);

      // Owner resolves by choosing keep_remote
      await resolveSyncConflictAtomic(db, hallId, 'device_A', conflicts[0].id, 'keep_remote');
      const activeAfter = await listActiveBookings(db, hallId);
      expect(activeAfter).toHaveLength(1);
      expect(activeAfter[0].id).toBe(remoteBooking.id);
    });
  });
});
