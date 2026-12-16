import { classifyPersistenceError, QaaatiDatabase } from '../db/qaaatiDb';
import {
  bookingInputSchema,
  paymentInputSchema,
  paymentReversalSchema,
} from '../schemas/domainSchemas';
import {
  AppointmentStatus,
  AuditActionType,
  AuditLogEntry,
  Booking,
  BookingPeriod,
  PaymentRecord,
  SyncOutboxItem,
} from '../types/booking';
import {
  calculateLedgerPaidAmount,
  detectFinancialDiscrepancy,
  fromMinorUnits,
  toMinorUnits,
  validateNewPayment,
} from './financeService';
import { createUuid, extractReceiptNumericSuffix } from './idService';

export class BookingConflictError extends Error {
  public readonly conflicts: Booking[];

  constructor(message: string, conflicts: Booking[]) {
    super(message);
    this.name = 'BookingConflictError';
    this.conflicts = conflicts;
  }
}

export class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

const DEFAULT_RECEIPT_START = 2041;
const DEFAULT_RECEIPT_PREFIX = 'BK-';

// Async per-hall mutex queue to serialize concurrent clicks / saves
const hallMutexQueues = new Map<string, Promise<unknown>>();

export async function withHallLock<T>(hallId: string, task: () => Promise<T>): Promise<T> {
  const previous = hallMutexQueues.get(hallId) ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => next, () => next);
  hallMutexQueues.set(hallId, chained);

  await previous.catch(() => {});
  try {
    return await task();
  } finally {
    release();
    if (hallMutexQueues.get(hallId) === chained) {
      hallMutexQueues.delete(hallId);
    }
  }
}

export function doPeriodsConflict(a: BookingPeriod, b: BookingPeriod): boolean {
  if (a === 'full_day' || b === 'full_day') return true;
  return a === b;
}

export function findBookingConflicts(
  existingBookings: Booking[],
  date: string,
  period: BookingPeriod,
  excludeBookingId?: string,
  appointmentTime?: string
): Booking[] {
  const cleanIncomingTime = appointmentTime?.trim() || '';
  return existingBookings.filter((b) => {
    if (b.deletedAt) return false;
    if (b.status === 'cancelled') return false;
    if (excludeBookingId && b.id === excludeBookingId) return false;
    if (b.date !== date) return false;
    if (period === 'full_day' || b.period === 'full_day') return true;
    const existingTime = b.appointmentTime?.trim() || '';
    if (cleanIncomingTime && existingTime) {
      return existingTime === cleanIncomingTime;
    }
    return doPeriodsConflict(b.period, period);
  });
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildAuditEntry(params: {
  hallId: string;
  deviceId: string;
  actorLabel?: string;
  action: AuditActionType;
  entityType: AuditLogEntry['entityType'];
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): AuditLogEntry {
  return {
    id: createUuid(),
    hallId: params.hallId,
    deviceId: params.deviceId,
    actorLabel: params.actorLabel || 'مدير النظام',
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary,
    metadata: params.metadata,
    createdAt: new Date().toISOString(),
  };
}

function buildOutboxEntry(params: {
  hallId: string;
  entityType: SyncOutboxItem['entityType'];
  entityId: string;
  operation: SyncOutboxItem['operation'];
  payload: Record<string, unknown>;
}): SyncOutboxItem {
  const nowIso = new Date().toISOString();
  return {
    id: createUuid(),
    hallId: params.hallId,
    entityType: params.entityType,
    entityId: params.entityId,
    operation: params.operation,
    payload: params.payload,
    idempotencyKey: createUuid(),
    attempts: 0,
    maxAttempts: 8,
    nextRetryAt: Date.now(),
    status: 'pending',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function ensureReceiptSequenceFloorInTx(
  db: QaaatiDatabase,
  hallId: string,
  extraBookings: Booking[] = []
): Promise<number> {
  const existingSeq = await db.receipt_sequences.get(hallId);
  const hallBookings = await db.bookings.where('hallId').equals(hallId).toArray();

  let highest = Math.max(DEFAULT_RECEIPT_START - 1, (existingSeq?.nextNumber ?? DEFAULT_RECEIPT_START) - 1);
  for (const b of hallBookings) {
    const num = extractReceiptNumericSuffix(b.receiptNumber);
    if (num > highest) highest = num;
  }
  for (const b of extraBookings) {
    const num = extractReceiptNumericSuffix(b.receiptNumber);
    if (num > highest) highest = num;
  }

  const nextNumber = highest + 1;
  await db.receipt_sequences.put({
    hallId,
    prefix: existingSeq?.prefix || DEFAULT_RECEIPT_PREFIX,
    nextNumber,
    updatedAt: new Date().toISOString(),
  });
  return nextNumber;
}

async function allocateNextReceiptNumberInTx(
  db: QaaatiDatabase,
  hallId: string
): Promise<string> {
  const seq = await db.receipt_sequences.get(hallId);
  const prefix = seq?.prefix || DEFAULT_RECEIPT_PREFIX;
  let candidateNum = seq?.nextNumber ?? DEFAULT_RECEIPT_START;

  // Ensure monotonic floor above any persisted booking (even if bookings were deleted later, never go backwards)
  const existingBookings = await db.bookings.where('hallId').equals(hallId).toArray();
  for (const b of existingBookings) {
    const suffix = extractReceiptNumericSuffix(b.receiptNumber);
    if (suffix >= candidateNum) {
      candidateNum = suffix + 1;
    }
  }

  let candidate = `${prefix}${candidateNum}`;
  // Double-check compound index uniqueness
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const duplicate = await db.bookings
      .where('[hallId+receiptNumber]')
      .equals([hallId, candidate])
      .first();
    if (!duplicate) break;
    candidateNum += 1;
    candidate = `${prefix}${candidateNum}`;
  }

  await db.receipt_sequences.put({
    hallId,
    prefix,
    nextNumber: candidateNum + 1,
    updatedAt: new Date().toISOString(),
  });

  return candidate;
}

export interface SaveBookingInput {
  customerName: string;
  phone: string;
  date: string;
  appointmentTime?: string;
  serviceType?: string;
  status?: AppointmentStatus;
  notes: string;
  period: BookingPeriod;
  guestsCount: number;
  totalAmount: number;
  paidAmount: number;
}

export async function listActiveBookings(
  db: QaaatiDatabase,
  hallId: string
): Promise<Booking[]> {
  const rows = await db.bookings.where('hallId').equals(hallId).toArray();
  return rows
    .filter((b) => !b.deletedAt)
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return (a.appointmentTime || '').localeCompare(b.appointmentTime || '');
    });
}

export async function saveBookingAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  rawInput: SaveBookingInput,
  editingId?: string
): Promise<Booking> {
  const parsed = bookingInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainValidationError(
      parsed.error.issues[0]?.message || 'بيانات الموعد غير مكتملة أو غير صالحة.'
    );
  }
  const input = parsed.data;

  return withHallLock(hallId, async () => {
    try {
      return await db.transaction(
        'rw',
        [db.bookings, db.payments, db.receipt_sequences, db.audit_logs, db.sync_outbox],
        async () => {
          // 1. Atomic in-transaction conflict check on [hallId+date] (skipped if appointment is cancelled)
          const sameDayBookings = await db.bookings
            .where('[hallId+date]')
            .equals([hallId, input.date])
            .toArray();

          const conflicts =
            input.status === 'cancelled'
              ? []
              : findBookingConflicts(
                  sameDayBookings,
                  input.date,
                  input.period,
                  editingId,
                  input.appointmentTime
                );

          if (conflicts.length > 0) {
            throw new BookingConflictError(
              `يوجد تعارض في الموعد بتاريخ ${input.date}. لا يمكن حفظ الموعد قبل اختيار وقت أو تاريخ متاح.`,
              conflicts
            );
          }

          const nowIso = new Date().toISOString();

          if (editingId) {
            const existing = await db.bookings.get(editingId);
            if (!existing || existing.hallId !== hallId || existing.deletedAt) {
              throw new DomainValidationError('الموعد المطلوب تعديله غير موجود.');
            }

            // Preserve payment ledger integrity on edit
            const existingPayments = await db.payments
              .where('[hallId+bookingId]')
              .equals([hallId, editingId])
              .toArray();
            const payments =
              existingPayments.length > 0 ? existingPayments : existing.payments || [];

            const nextTotalMinor = toMinorUnits(input.totalAmount);
            const currentPaidMinor =
              payments.length > 0
                ? toMinorUnits(calculateLedgerPaidAmount(payments))
                : toMinorUnits(existing.paidAmount);

            if (nextTotalMinor < currentPaidMinor) {
              throw new DomainValidationError(
                'لا يمكن تخفيض قيمة العقد الإجمالية إلى أقل من إجمالي الدفعات المستلمة بالفعل.'
              );
            }

            const normalizedPaid = fromMinorUnits(currentPaidMinor);
            const discrepancy = detectFinancialDiscrepancy(
              {
                totalAmount: fromMinorUnits(nextTotalMinor),
                paidAmount: normalizedPaid,
                payments,
              },
              nowIso
            );

            const updated: Booking = {
              ...existing,
              hallId,
              customerName: input.customerName,
              phone: input.phone,
              date: input.date,
              appointmentTime: input.appointmentTime || undefined,
              serviceType: input.serviceType || undefined,
              status: input.status || 'confirmed',
              notes: input.notes,
              period: input.period,
              guestsCount: input.guestsCount,
              totalAmount: fromMinorUnits(nextTotalMinor),
              paidAmount: normalizedPaid,
              payments,
              updatedAt: nowIso,
              version: (existing.version ?? 1) + 1,
              syncStatus: 'pending',
              financialDiscrepancy: discrepancy,
              isSample: false,
            };

            await db.bookings.put(updated);
            await db.audit_logs.add(
              buildAuditEntry({
                hallId,
                deviceId,
                action: 'booking_updated',
                entityType: 'booking',
                entityId: updated.id,
                summary: `تعديل موعد ${updated.customerName} (${updated.receiptNumber}) بتاريخ ${updated.date}`,
                metadata: {
                  receiptNumber: updated.receiptNumber,
                  date: updated.date,
                  period: updated.period,
                  appointmentTime: updated.appointmentTime,
                  serviceType: updated.serviceType,
                  status: updated.status,
                  totalAmount: updated.totalAmount,
                },
              })
            );
            await db.sync_outbox.add(
              buildOutboxEntry({
                hallId,
                entityType: 'booking',
                entityId: updated.id,
                operation: 'upsert',
                payload: updated as unknown as Record<string, unknown>,
              })
            );
            return updated;
          }

          // New booking creation
          const bookingId = createUuid();
          const receiptNumber = await allocateNextReceiptNumberInTx(db, hallId);
          const today = getTodayIso();
          const normalizedTotal = fromMinorUnits(toMinorUnits(input.totalAmount));
          const normalizedPaid = fromMinorUnits(toMinorUnits(input.paidAmount));

          const initialPayments: PaymentRecord[] =
            toMinorUnits(normalizedPaid) > 0
              ? [
                  {
                    id: createUuid(),
                    hallId,
                    bookingId,
                    amount: normalizedPaid,
                    date: today,
                    note: 'دفعة أولى عند تأكيد الموعد',
                    kind: 'payment',
                    createdAt: nowIso,
                  },
                ]
              : [];

          const newBooking: Booking = {
            id: bookingId,
            hallId,
            receiptNumber,
            customerName: input.customerName,
            phone: input.phone,
            date: input.date,
            appointmentTime: input.appointmentTime || undefined,
            serviceType: input.serviceType || undefined,
            status: input.status || 'confirmed',
            notes: input.notes,
            period: input.period,
            guestsCount: input.guestsCount,
            totalAmount: normalizedTotal,
            paidAmount: normalizedPaid,
            payments: initialPayments,
            createdAt: nowIso,
            updatedAt: nowIso,
            version: 1,
            syncStatus: 'pending',
            deletedAt: null,
            financialDiscrepancy: null,
            isSample: false,
          };

          await db.bookings.add(newBooking);
          if (initialPayments.length > 0) {
            await db.payments.bulkAdd(initialPayments);
          }

          await db.audit_logs.add(
            buildAuditEntry({
              hallId,
              deviceId,
              action: 'booking_created',
              entityType: 'booking',
              entityId: newBooking.id,
              summary: `إنشاء موعد جديد ${newBooking.customerName} (${newBooking.receiptNumber}) بتاريخ ${newBooking.date}`,
              metadata: {
                receiptNumber: newBooking.receiptNumber,
                date: newBooking.date,
                period: newBooking.period,
                appointmentTime: newBooking.appointmentTime,
                serviceType: newBooking.serviceType,
                status: newBooking.status,
                totalAmount: newBooking.totalAmount,
                paidAmount: newBooking.paidAmount,
              },
            })
          );

          await db.sync_outbox.add(
            buildOutboxEntry({
              hallId,
              entityType: 'booking',
              entityId: newBooking.id,
              operation: 'upsert',
              payload: newBooking as unknown as Record<string, unknown>,
            })
          );

          return newBooking;
        }
      );
    } catch (err) {
      if (err instanceof BookingConflictError || err instanceof DomainValidationError) {
        throw err;
      }
      throw classifyPersistenceError(err);
    }
  });
}

export async function recordPaymentAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  bookingId: string,
  rawInput: { amount: number; date: string; note?: string }
): Promise<Booking> {
  const parsed = paymentInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainValidationError(
      parsed.error.issues[0]?.message || 'بيانات الدفعة غير صالحة.'
    );
  }

  return withHallLock(hallId, async () => {
    try {
      return await db.transaction(
        'rw',
        [db.bookings, db.payments, db.audit_logs, db.sync_outbox],
        async () => {
          const booking = await db.bookings.get(bookingId);
          if (!booking || booking.hallId !== hallId || booking.deletedAt) {
            throw new DomainValidationError('الحجز غير موجود.');
          }

          const check = validateNewPayment(booking, parsed.data.amount, parsed.data.date);
          if (!check.valid || check.normalizedAmount === undefined) {
            throw new DomainValidationError(check.reason || 'الدفعة غير مقبولة.');
          }

          const nowIso = new Date().toISOString();
          const paymentEntry: PaymentRecord = {
            id: createUuid(),
            hallId,
            bookingId,
            amount: check.normalizedAmount,
            date: parsed.data.date,
            note: parsed.data.note || 'دفعة مالية',
            kind: 'payment',
            createdAt: nowIso,
          };

          const existingPayments = await db.payments
            .where('[hallId+bookingId]')
            .equals([hallId, bookingId])
            .toArray();

          const basePayments =
            existingPayments.length > 0 ? existingPayments : booking.payments || [];
          const nextPayments = [...basePayments, paymentEntry];

          // Preserve legacy discrepancy base if one existed, or compute directly from ledger
          const nextPaidMinor =
            toMinorUnits(booking.paidAmount) + toMinorUnits(check.normalizedAmount);
          const nextPaid = fromMinorUnits(nextPaidMinor);
          const discrepancy = detectFinancialDiscrepancy(
            {
              totalAmount: booking.totalAmount,
              paidAmount: nextPaid,
              payments: nextPayments,
            },
            nowIso
          );

          const updated: Booking = {
            ...booking,
            paidAmount: nextPaid,
            payments: nextPayments,
            updatedAt: nowIso,
            version: (booking.version ?? 1) + 1,
            syncStatus: 'pending',
            financialDiscrepancy: discrepancy,
          };

          await db.payments.add(paymentEntry);
          await db.bookings.put(updated);

          await db.audit_logs.add(
            buildAuditEntry({
              hallId,
              deviceId,
              action: 'payment_recorded',
              entityType: 'payment',
              entityId: paymentEntry.id,
              summary: `تسجيل دفعة بقيمة ${paymentEntry.amount} للحجز ${booking.receiptNumber} (${booking.customerName})`,
              metadata: {
                bookingId,
                receiptNumber: booking.receiptNumber,
                amount: paymentEntry.amount,
                date: paymentEntry.date,
              },
            })
          );

          await db.sync_outbox.add(
            buildOutboxEntry({
              hallId,
              entityType: 'payment',
              entityId: paymentEntry.id,
              operation: 'payment',
              payload: {
                payment: paymentEntry,
                bookingVersion: updated.version,
              },
            })
          );

          return updated;
        }
      );
    } catch (err) {
      if (err instanceof DomainValidationError) throw err;
      throw classifyPersistenceError(err);
    }
  });
}

export async function reversePaymentAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  rawInput: { bookingId: string; targetPaymentId: string; reason: string; date: string }
): Promise<Booking> {
  const parsed = paymentReversalSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new DomainValidationError(
      parsed.error.issues[0]?.message || 'بيانات التسوية غير صالحة.'
    );
  }

  return withHallLock(hallId, async () => {
    try {
      return await db.transaction(
        'rw',
        [db.bookings, db.payments, db.audit_logs, db.sync_outbox],
        async () => {
          const booking = await db.bookings.get(parsed.data.bookingId);
          if (!booking || booking.hallId !== hallId || booking.deletedAt) {
            throw new DomainValidationError('الحجز غير موجود.');
          }

          const existingPayments = await db.payments
            .where('[hallId+bookingId]')
            .equals([hallId, booking.id])
            .toArray();
          const payments =
            existingPayments.length > 0 ? existingPayments : booking.payments || [];

          const target = payments.find((p) => p.id === parsed.data.targetPaymentId);
          if (!target) {
            throw new DomainValidationError('الدفعة المستهدفة بالتسوية غير موجودة.');
          }
          if (target.kind === 'reversal' || target.amount <= 0) {
            throw new DomainValidationError('لا يمكن عكس قيد تسوية أو قيمة سالبة.');
          }
          const alreadyReversed = payments.some(
            (p) => p.kind === 'reversal' && p.referencePaymentId === target.id
          );
          if (alreadyReversed) {
            throw new DomainValidationError('تم عكس وتسوية هذه الدفعة مسبقاً.');
          }

          const nowIso = new Date().toISOString();
          const reversalEntry: PaymentRecord = {
            id: createUuid(),
            hallId,
            bookingId: booking.id,
            amount: -Math.abs(target.amount),
            date: parsed.data.date,
            note: `تسوية/إلغاء دفعة: ${parsed.data.reason}`,
            kind: 'reversal',
            referencePaymentId: target.id,
            reversalReason: parsed.data.reason,
            createdAt: nowIso,
          };

          const nextPayments = [...payments, reversalEntry];
          const nextPaidMinor = Math.max(
            0,
            toMinorUnits(booking.paidAmount) - toMinorUnits(Math.abs(target.amount))
          );
          const nextPaid = fromMinorUnits(nextPaidMinor);
          const discrepancy = detectFinancialDiscrepancy(
            {
              totalAmount: booking.totalAmount,
              paidAmount: nextPaid,
              payments: nextPayments,
            },
            nowIso
          );

          const updated: Booking = {
            ...booking,
            paidAmount: nextPaid,
            payments: nextPayments,
            updatedAt: nowIso,
            version: (booking.version ?? 1) + 1,
            syncStatus: 'pending',
            financialDiscrepancy: discrepancy,
          };

          await db.payments.add(reversalEntry);
          await db.bookings.put(updated);

          await db.audit_logs.add(
            buildAuditEntry({
              hallId,
              deviceId,
              action: 'payment_reversed',
              entityType: 'payment',
              entityId: reversalEntry.id,
              summary: `تسوية/عكس دفعة (${target.amount}) في الحجز ${booking.receiptNumber} — السبب: ${parsed.data.reason}`,
              metadata: {
                bookingId: booking.id,
                targetPaymentId: target.id,
                reason: parsed.data.reason,
                reversedAmount: target.amount,
              },
            })
          );

          await db.sync_outbox.add(
            buildOutboxEntry({
              hallId,
              entityType: 'payment',
              entityId: reversalEntry.id,
              operation: 'reversal',
              payload: {
                reversal: reversalEntry,
                bookingVersion: updated.version,
              },
            })
          );

          return updated;
        }
      );
    } catch (err) {
      if (err instanceof DomainValidationError) throw err;
      throw classifyPersistenceError(err);
    }
  });
}

export async function deleteBookingAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  bookingId: string
): Promise<void> {
  return withHallLock(hallId, async () => {
    try {
      await db.transaction(
        'rw',
        [db.bookings, db.audit_logs, db.sync_outbox],
        async () => {
          const booking = await db.bookings.get(bookingId);
          if (!booking || booking.hallId !== hallId || booking.deletedAt) {
            return;
          }
          const nowIso = new Date().toISOString();
          // Soft-delete preserves receipt number uniqueness & sync tombstones while freeing the calendar slot
          const deleted: Booking = {
            ...booking,
            deletedAt: nowIso,
            updatedAt: nowIso,
            version: (booking.version ?? 1) + 1,
            syncStatus: 'pending',
          };
          await db.bookings.put(deleted);

          await db.audit_logs.add(
            buildAuditEntry({
              hallId,
              deviceId,
              action: 'booking_deleted',
              entityType: 'booking',
              entityId: booking.id,
              summary: `حذف موعد ${booking.customerName} (${booking.receiptNumber}) بتاريخ ${booking.date}`,
              metadata: {
                receiptNumber: booking.receiptNumber,
                date: booking.date,
              },
            })
          );

          await db.sync_outbox.add(
            buildOutboxEntry({
              hallId,
              entityType: 'booking',
              entityId: booking.id,
              operation: 'delete',
              payload: {
                id: booking.id,
                deletedAt: nowIso,
                version: deleted.version,
              },
            })
          );
        }
      );
    } catch (err) {
      throw classifyPersistenceError(err);
    }
  });
}

export async function clearSampleBookingsAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string
): Promise<number> {
  return withHallLock(hallId, async () => {
    try {
      return await db.transaction('rw', [db.bookings, db.audit_logs], async () => {
        const all = await db.bookings.where('hallId').equals(hallId).toArray();
        const samples = all.filter((b) => b.isSample && !b.deletedAt);
        const nowIso = new Date().toISOString();
        for (const s of samples) {
          await db.bookings.put({ ...s, deletedAt: nowIso, updatedAt: nowIso });
        }
        if (samples.length > 0) {
          await db.audit_logs.add(
            buildAuditEntry({
              hallId,
              deviceId,
              action: 'booking_deleted',
              entityType: 'booking',
              entityId: 'sample_batch',
              summary: `حذف ${samples.length} حجوزات تجريبية`,
            })
          );
        }
        return samples.length;
      });
    } catch (err) {
      throw classifyPersistenceError(err);
    }
  });
}

export async function clearAllBookingsAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string
): Promise<void> {
  return withHallLock(hallId, async () => {
    try {
      await db.transaction(
        'rw',
        [db.bookings, db.payments, db.audit_logs, db.sync_outbox],
        async () => {
          const all = await db.bookings.where('hallId').equals(hallId).toArray();
          const nowIso = new Date().toISOString();
          for (const b of all) {
            if (!b.deletedAt) {
              await db.bookings.put({
                ...b,
                deletedAt: nowIso,
                updatedAt: nowIso,
                version: (b.version ?? 1) + 1,
                syncStatus: 'pending',
              });
            }
          }
          await db.audit_logs.add(
            buildAuditEntry({
              hallId,
              deviceId,
              action: 'booking_deleted',
              entityType: 'booking',
              entityId: 'all',
              summary: 'تفريغ سجل الحجوزات بالكامل (مع الاحتفاظ بتسلسل الإيصالات)',
            })
          );
        }
      );
    } catch (err) {
      throw classifyPersistenceError(err);
    }
  });
}
