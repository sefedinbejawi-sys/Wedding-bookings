import Dexie, { type Table } from 'dexie';
import {
  AppMetadataRecord,
  AuditLogEntry,
  Booking,
  DeviceRecord,
  HallRecord,
  HallSettings,
  PaymentRecord,
  ReceiptSequenceRecord,
  StoredLicenseRecord,
  SyncConflictRecord,
  SyncOutboxItem,
  SyncStateRecord,
} from '../types/booking';

export class StoragePersistenceError extends Error {
  public readonly isQuotaError: boolean;
  public readonly causeError?: unknown;

  constructor(message: string, isQuotaError: boolean, causeError?: unknown) {
    super(message);
    this.name = 'StoragePersistenceError';
    this.isQuotaError = isQuotaError;
    this.causeError = causeError;
  }
}

export function classifyPersistenceError(err: unknown): StoragePersistenceError {
  if (err instanceof StoragePersistenceError) return err;
  const errObj = err as { name?: string; message?: string; inner?: { name?: string } } | null;
  const name = String(errObj?.name || errObj?.inner?.name || '');
  const msg = String(errObj?.message || err || '');
  const isQuota =
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota|storage full|exceeded/i.test(msg);

  if (isQuota) {
    return new StoragePersistenceError(
      'مساحة التخزين على الجهاز ممتلئة. يرجى تصدير نسخة احتياطية وتفريغ مساحة التخزين قبل المتابعة.',
      true,
      err
    );
  }
  return new StoragePersistenceError(
    `فشل حفظ البيانات في قاعدة البيانات المحلية: ${msg || 'خطأ غير معروف'}`,
    false,
    err
  );
}

export interface StoredHallSettings extends HallSettings {
  hallId: string;
}

export class QaaatiDatabase extends Dexie {
  halls!: Table<HallRecord, string>;
  bookings!: Table<Booking, string>;
  payments!: Table<PaymentRecord, string>;
  receipt_sequences!: Table<ReceiptSequenceRecord, string>;
  hall_settings!: Table<StoredHallSettings, string>;
  audit_logs!: Table<AuditLogEntry, string>;
  licenses!: Table<StoredLicenseRecord, string>;
  devices!: Table<DeviceRecord, string>;
  sync_outbox!: Table<SyncOutboxItem, string>;
  sync_state!: Table<SyncStateRecord, string>;
  sync_conflicts!: Table<SyncConflictRecord, string>;
  app_metadata!: Table<AppMetadataRecord, string>;

  constructor(databaseName: string = 'qaaati_pro_v2_db') {
    super(databaseName);

    this.version(1).stores({
      halls: 'id, name, createdAt, updatedAt',
      bookings:
        'id, hallId, [hallId+date], [hallId+receiptNumber], date, period, receiptNumber, syncStatus, deletedAt',
      payments:
        'id, hallId, bookingId, [hallId+bookingId], date, kind, referencePaymentId, createdAt',
      receipt_sequences: 'hallId',
      hall_settings: 'hallId',
      audit_logs:
        'id, hallId, [hallId+createdAt], entityType, entityId, action, createdAt',
      licenses: 'id, hallId, format, updatedAt',
      devices: 'id, hallId, trusted, lastSeenAt',
      sync_outbox:
        'id, hallId, [hallId+status], status, idempotencyKey, entityId, nextRetryAt, createdAt',
      sync_state: 'hallId',
      sync_conflicts: 'id, hallId, entityId, resolvedAt, detectedAt',
      app_metadata: 'key',
    });
  }
}

export function createQaaatiDatabase(name?: string): QaaatiDatabase {
  return new QaaatiDatabase(name);
}

let singletonDb: QaaatiDatabase | null = null;

export function getQaaatiDb(): QaaatiDatabase {
  if (!singletonDb) {
    singletonDb = new QaaatiDatabase('qaaati_pro_v2_db');
  }
  return singletonDb;
}

export const DEFAULT_HALL_ID = 'hall_primary';
