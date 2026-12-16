export type BookingPeriod = 'full_day' | 'half_day_morning' | 'half_day_evening';

export type AppointmentStatus = 'confirmed' | 'pending' | 'completed' | 'cancelled';

export type PaymentEntryKind = 'payment' | 'reversal' | 'adjustment';

export interface PaymentRecord {
  id: string;
  hallId?: string;
  bookingId?: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note?: string;
  kind?: PaymentEntryKind;
  referencePaymentId?: string;
  reversalReason?: string;
  createdAt?: string;
}

export interface FinancialDiscrepancy {
  expectedPaid: number;
  recordedPaid: number;
  difference: number;
  flaggedAt: string;
  resolved?: boolean;
  resolutionNote?: string;
}

export type SyncStatus = 'synced' | 'pending' | 'conflict';

export interface Booking {
  id: string;
  hallId?: string;
  receiptNumber: string;
  customerName: string;
  phone: string;
  date: string; // YYYY-MM-DD
  appointmentTime?: string; // HH:mm optional
  serviceType?: string;
  status?: AppointmentStatus;
  notes: string;
  period: BookingPeriod;
  guestsCount: number;
  totalAmount: number;
  paidAmount: number;
  payments: PaymentRecord[];
  createdAt: string;
  updatedAt?: string;
  version?: number;
  syncStatus?: SyncStatus;
  deletedAt?: string | null;
  financialDiscrepancy?: FinancialDiscrepancy | null;
  isSample?: boolean;
}

export interface HallSettings {
  hallId?: string;
  hallName: string;
  hallPhone: string;
  hallAddress: string;
  businessCategory?: string;
  currency: string;
  soundAlertsEnabled: boolean;
  browserNotificationsEnabled: boolean;
  contractTerms?: string;
  updatedAt?: string;
}

export interface HallRecord {
  id: string;
  name: string;
  ownerName?: string;
  phone?: string;
  address?: string;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptSequenceRecord {
  hallId: string;
  prefix: string;
  nextNumber: number;
  updatedAt: string;
}

export type AuditActionType =
  | 'booking_created'
  | 'booking_updated'
  | 'booking_deleted'
  | 'payment_recorded'
  | 'payment_reversed'
  | 'discrepancy_flagged'
  | 'discrepancy_resolved'
  | 'settings_updated'
  | 'license_activated'
  | 'license_locked'
  | 'migration_completed'
  | 'backup_exported'
  | 'backup_imported'
  | 'sync_completed'
  | 'sync_conflict_detected'
  | 'sync_conflict_resolved'
  | 'pin_updated'
  | 'device_registered';

export interface AuditLogEntry {
  id: string;
  hallId: string;
  deviceId: string;
  actorLabel: string;
  action: AuditActionType;
  entityType: 'booking' | 'payment' | 'settings' | 'license' | 'backup' | 'sync' | 'security' | 'migration';
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface DeviceRecord {
  id: string;
  hallId: string;
  label: string;
  platform: 'android' | 'windows_pwa' | 'web';
  trusted: boolean;
  createdAt: string;
  lastSeenAt: string;
}

export interface SyncOutboxItem {
  id: string;
  hallId: string;
  entityType: 'booking' | 'payment' | 'settings';
  entityId: string;
  operation: 'upsert' | 'delete' | 'payment' | 'reversal';
  payload: Record<string, unknown>;
  idempotencyKey: string;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number;
  lastError?: string;
  status: 'pending' | 'processing' | 'failed' | 'conflict' | 'synced';
  createdAt: string;
  updatedAt: string;
}

export interface SyncConflictRecord {
  id: string;
  hallId: string;
  entityType: 'booking' | 'payment' | 'settings';
  entityId: string;
  localVersion: Record<string, unknown>;
  remoteVersion: Record<string, unknown>;
  reason: string;
  detectedAt: string;
  resolvedAt?: string;
  resolution?: 'keep_local' | 'keep_remote' | 'merged';
}

export interface SyncStateRecord {
  hallId: string;
  cursor: string | null;
  lastSyncAt: string | null;
  syncEnabled: boolean;
  autoSyncOnReconnect: boolean;
  endpointUrl?: string;
  lastError?: string | null;
}

export interface AppMetadataRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface StoredLicenseRecord {
  id: string;
  hallId: string;
  format: 'legacy' | 'v2';
  mode: 'trial' | 'full';
  keyOrToken: string;
  licensedHallName?: string;
  activatedAt: string;
  expiresAt?: string | null;
  allowedDevices?: number;
  licenseId?: string;
  plan?: string;
  updatedAt: string;
}

export interface MigrationReport {
  status: 'not_needed' | 'completed' | 'completed_with_warnings' | 'failed';
  startedAt: string;
  completedAt?: string;
  migratedBookings: number;
  migratedPayments: number;
  skippedRecords: number;
  correctedReceiptCollisions: number;
  flaggedDiscrepancies: number;
  discrepancyDetails: Array<{
    bookingId: string;
    customerName: string;
    receiptNumber: string;
    recordedPaid: number;
    ledgerSum: number;
  }>;
  warnings: string[];
  backupSnapshotKey?: string;
}

export type ActiveView = 'bookings' | 'calendar' | 'reports' | 'settings';

export type FilterType = 'all' | 'upcoming' | 'full_day' | 'half_day' | 'unpaid';
