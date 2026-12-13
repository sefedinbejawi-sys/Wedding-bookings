import { classifyPersistenceError, QaaatiDatabase } from '../db/qaaatiDb';
import {
  Booking,
  SyncConflictRecord,
  SyncOutboxItem,
  SyncStateRecord,
} from '../types/booking';
import {
  buildAuditEntry,
  ensureReceiptSequenceFloorInTx,
  findBookingConflicts,
} from './bookingService';
import { createUuid } from './idService';

export interface SyncTransportPushResult {
  acceptedIds: string[];
  conflicts?: Array<{
    entityType: 'booking' | 'payment' | 'settings';
    entityId: string;
    remoteVersion: Record<string, unknown>;
    reason: string;
  }>;
}

export interface SyncTransportPullResult {
  nextCursor: string;
  remoteBookings: Booking[];
}

export interface SyncTransportAdapter {
  isConfigured(): boolean;
  pushOutbox(
    hallId: string,
    items: SyncOutboxItem[]
  ): Promise<SyncTransportPushResult>;
  pullChanges(
    hallId: string,
    cursor: string | null
  ): Promise<SyncTransportPullResult>;
}

export interface SyncConfigurationStatus {
  configured: boolean;
  providerName: string;
  reason?: string;
}

export function getEnvSyncAdapter(): SyncTransportAdapter | null {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const supabaseUrl = env?.VITE_SUPABASE_URL?.trim();
  const supabaseKey = env?.VITE_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseKey) {
    return null;
  }

  return {
    isConfigured: () => true,
    async pushOutbox(hallId, items) {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/qaaati_sync_push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ p_hall_id: hallId, p_items: items }),
      });
      if (!response.ok) {
        throw new Error(`فشل إرسال التغييرات إلى الخادم (${response.status})`);
      }
      return (await response.json()) as SyncTransportPushResult;
    },
    async pullChanges(hallId, cursor) {
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/qaaati_sync_pull`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({ p_hall_id: hallId, p_cursor: cursor }),
      });
      if (!response.ok) {
        throw new Error(`فشل جلب التحديثات من الخادم (${response.status})`);
      }
      return (await response.json()) as SyncTransportPullResult;
    },
  };
}

export function getSyncConfigurationStatus(
  customAdapter?: SyncTransportAdapter | null
): SyncConfigurationStatus {
  const adapter = customAdapter ?? getEnvSyncAdapter();
  if (adapter && adapter.isConfigured()) {
    return {
      configured: true,
      providerName: 'خادم المزامنة السحابي (Supabase / REST)',
    };
  }
  return {
    configured: false,
    providerName: 'غير مهيأ',
    reason:
      'المزامنة السحابية اختيارية وتتطلب ضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY ونشر جداول القاعدة على الخادم. جميع بياناتك تعمل محلياً بالكامل بدون إنترنت.',
  };
}

export async function getOrInitSyncState(
  db: QaaatiDatabase,
  hallId: string
): Promise<SyncStateRecord> {
  const existing = await db.sync_state.get(hallId);
  if (existing) return existing;
  const initial: SyncStateRecord = {
    hallId,
    cursor: null,
    lastSyncAt: null,
    syncEnabled: false,
    autoSyncOnReconnect: false,
    lastError: null,
  };
  await db.sync_state.put(initial);
  return initial;
}

export interface SyncRunSummary {
  executed: boolean;
  pushedCount: number;
  pulledCount: number;
  conflictsDetected: number;
  pendingRemaining: number;
  message: string;
}

export async function runSyncCycle(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  customAdapter?: SyncTransportAdapter
): Promise<SyncRunSummary> {
  const adapter = customAdapter ?? getEnvSyncAdapter();
  const state = await getOrInitSyncState(db, hallId);

  if (!state.syncEnabled && !customAdapter) {
    const pendingCount = await db.sync_outbox
      .where('[hallId+status]')
      .equals([hallId, 'pending'])
      .count();
    return {
      executed: false,
      pushedCount: 0,
      pulledCount: 0,
      conflictsDetected: 0,
      pendingRemaining: pendingCount,
      message: 'المزامنة الاختيارية معطلة حالياً. يعمل التطبيق في الوضع المحلي بالكامل.',
    };
  }

  if (!adapter || !adapter.isConfigured()) {
    const pendingCount = await db.sync_outbox
      .where('[hallId+status]')
      .equals([hallId, 'pending'])
      .count();
    return {
      executed: false,
      pushedCount: 0,
      pulledCount: 0,
      conflictsDetected: 0,
      pendingRemaining: pendingCount,
      message:
        'لا يوجد خادم مزامنة مهيأ (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). التغييرات محفوظة بأمان في طابور الانتظار المحلي.',
    };
  }

  const nowMs = Date.now();
  const outboxRows = await db.sync_outbox
    .where('hallId')
    .equals(hallId)
    .toArray();
  const readyItems = outboxRows.filter(
    (item) =>
      (item.status === 'pending' || item.status === 'failed') &&
      item.attempts < item.maxAttempts &&
      item.nextRetryAt <= nowMs
  );

  let pushedCount = 0;
  let pulledCount = 0;
  let conflictsDetected = 0;

  try {
    if (readyItems.length > 0) {
      const pushRes = await adapter.pushOutbox(hallId, readyItems);
      const acceptedSet = new Set(pushRes.acceptedIds || []);

      await db.transaction(
        'rw',
        [db.sync_outbox, db.bookings, db.sync_conflicts, db.audit_logs],
        async () => {
          const nowIso = new Date().toISOString();
          for (const item of readyItems) {
            if (acceptedSet.has(item.id)) {
              await db.sync_outbox.put({
                ...item,
                status: 'synced',
                updatedAt: nowIso,
              });
              if (item.entityType === 'booking') {
                const bk = await db.bookings.get(item.entityId);
                if (bk && bk.syncStatus !== 'conflict') {
                  await db.bookings.put({ ...bk, syncStatus: 'synced' });
                }
              }
              pushedCount += 1;
            }
          }

          for (const c of pushRes.conflicts || []) {
            conflictsDetected += 1;
            const localBk = await db.bookings.get(c.entityId);
            const conflictRec: SyncConflictRecord = {
              id: createUuid(),
              hallId,
              entityType: c.entityType,
              entityId: c.entityId,
              localVersion: (localBk as unknown as Record<string, unknown>) || {},
              remoteVersion: c.remoteVersion,
              reason: c.reason,
              detectedAt: nowIso,
            };
            await db.sync_conflicts.put(conflictRec);
            if (localBk) {
              await db.bookings.put({ ...localBk, syncStatus: 'conflict' });
            }
            await db.audit_logs.add(
              buildAuditEntry({
                hallId,
                deviceId,
                action: 'sync_conflict_detected',
                entityType: 'sync',
                entityId: conflictRec.id,
                summary: `رصد تعارض مزامنة: ${c.reason}`,
              })
            );
          }
        }
      );
    }

    const pullRes = await adapter.pullChanges(hallId, state.cursor);
    await db.transaction(
      'rw',
      [db.bookings, db.payments, db.receipt_sequences, db.sync_conflicts, db.sync_state, db.audit_logs],
      async () => {
        const nowIso = new Date().toISOString();
        const localAll = await db.bookings.where('hallId').equals(hallId).toArray();

        for (const remote of pullRes.remoteBookings || []) {
          const localMatch = localAll.find((b) => b.id === remote.id);

          // 1. Check same-ID local un-synced divergence
          if (localMatch && localMatch.syncStatus === 'pending') {
            if ((localMatch.version ?? 1) !== (remote.version ?? 1) ||
                localMatch.updatedAt !== remote.updatedAt) {
              conflictsDetected += 1;
              const conflictRec: SyncConflictRecord = {
                id: createUuid(),
                hallId,
                entityType: 'booking',
                entityId: remote.id,
                localVersion: localMatch as unknown as Record<string, unknown>,
                remoteVersion: remote as unknown as Record<string, unknown>,
                reason: `تعديل متزامن من جهازين للحجز ${localMatch.receiptNumber} (${localMatch.customerName})`,
                detectedAt: nowIso,
              };
              await db.sync_conflicts.put(conflictRec);
              await db.bookings.put({ ...localMatch, syncStatus: 'conflict' });
              await db.audit_logs.add(
                buildAuditEntry({
                  hallId,
                  deviceId,
                  action: 'sync_conflict_detected',
                  entityType: 'sync',
                  entityId: conflictRec.id,
                  summary: conflictRec.reason,
                })
              );
              continue;
            }
          }

          // 2. Check cross-device date/period conflict before accepting remote booking!
          if (!remote.deletedAt) {
            const slotConflicts = findBookingConflicts(
              localAll,
              remote.date,
              remote.period,
              remote.id
            );
            if (slotConflicts.length > 0) {
              conflictsDetected += 1;
              const conflictRec: SyncConflictRecord = {
                id: createUuid(),
                hallId,
                entityType: 'booking',
                entityId: remote.id,
                localVersion: slotConflicts[0] as unknown as Record<string, unknown>,
                remoteVersion: remote as unknown as Record<string, unknown>,
                reason: `تعارض موعد عبر الأجهزة بتاريخ ${remote.date}: الحجز المحلي (${slotConflicts[0].customerName}) مع الحجز القادم (${remote.customerName})`,
                detectedAt: nowIso,
              };
              await db.sync_conflicts.put(conflictRec);
              await db.bookings.put({ ...slotConflicts[0], syncStatus: 'conflict' });
              await db.audit_logs.add(
                buildAuditEntry({
                  hallId,
                  deviceId,
                  action: 'sync_conflict_detected',
                  entityType: 'sync',
                  entityId: conflictRec.id,
                  summary: conflictRec.reason,
                })
              );
              continue;
            }
          }

          const acceptedRemote: Booking = {
            ...remote,
            hallId,
            syncStatus: 'synced',
          };
          await db.bookings.put(acceptedRemote);
          for (const pay of acceptedRemote.payments || []) {
            await db.payments.put({ ...pay, hallId, bookingId: acceptedRemote.id });
          }
          pulledCount += 1;
        }

        await ensureReceiptSequenceFloorInTx(db, hallId);

        await db.sync_state.put({
          ...state,
          cursor: pullRes.nextCursor,
          lastSyncAt: nowIso,
          lastError: null,
        });

        await db.audit_logs.add(
          buildAuditEntry({
            hallId,
            deviceId,
            action: 'sync_completed',
            entityType: 'sync',
            entityId: hallId,
            summary: `اكتمال دورة المزامنة: إرسال ${pushedCount}، استلام ${pulledCount}، تعارضات ${conflictsDetected}`,
          })
        );
      }
    );

    const remainingPending = await db.sync_outbox
      .where('[hallId+status]')
      .equals([hallId, 'pending'])
      .count();

    return {
      executed: true,
      pushedCount,
      pulledCount,
      conflictsDetected,
      pendingRemaining: remainingPending,
      message:
        conflictsDetected > 0
          ? `تمت المزامنة مع وجود ${conflictsDetected} تعارض يتطلب قرارك.`
          : 'تمت المزامنة بنجاح.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'فشل الاتصال بخادم المزامنة.';
    const nowIso = new Date().toISOString();
    try {
      await db.transaction('rw', [db.sync_outbox, db.sync_state], async () => {
        for (const item of readyItems) {
          const nextAttempts = item.attempts + 1;
          const backoffMs = Math.min(60_000, 1000 * Math.pow(2, nextAttempts));
          await db.sync_outbox.put({
            ...item,
            attempts: nextAttempts,
            nextRetryAt: Date.now() + backoffMs,
            lastError: errMsg,
            status: nextAttempts >= item.maxAttempts ? 'failed' : 'pending',
            updatedAt: nowIso,
          });
        }
        await db.sync_state.put({
          ...state,
          lastError: errMsg,
        });
      });
    } catch (persistErr) {
      throw classifyPersistenceError(persistErr);
    }

    const pendingRemaining = await db.sync_outbox
      .where('[hallId+status]')
      .equals([hallId, 'pending'])
      .count();

    return {
      executed: false,
      pushedCount: 0,
      pulledCount: 0,
      conflictsDetected: 0,
      pendingRemaining,
      message: errMsg,
    };
  }
}

export async function resolveSyncConflictAtomic(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  conflictId: string,
  choice: 'keep_local' | 'keep_remote'
): Promise<void> {
  try {
    await db.transaction(
      'rw',
      [db.bookings, db.payments, db.sync_conflicts, db.sync_outbox, db.audit_logs],
      async () => {
        const conflict = await db.sync_conflicts.get(conflictId);
        if (!conflict || conflict.hallId !== hallId || conflict.resolvedAt) return;

        const nowIso = new Date().toISOString();
        const localBk = conflict.localVersion as unknown as Booking;
        const remoteBk = conflict.remoteVersion as unknown as Booking;

        if (choice === 'keep_remote' && remoteBk?.id) {
          // If conflict was between two different booking IDs on the same slot, archive local booking
          if (localBk?.id && localBk.id !== remoteBk.id) {
            await db.bookings.put({
              ...localBk,
              deletedAt: nowIso,
              updatedAt: nowIso,
              syncStatus: 'pending',
            });
          }
          await db.bookings.put({
            ...remoteBk,
            hallId,
            syncStatus: 'synced',
            updatedAt: nowIso,
          });
          for (const pay of remoteBk.payments || []) {
            await db.payments.put({ ...pay, hallId, bookingId: remoteBk.id });
          }
        } else if (localBk?.id) {
          const nextLocal: Booking = {
            ...localBk,
            hallId,
            syncStatus: 'pending',
            version: Math.max((localBk.version ?? 1) + 1, (remoteBk?.version ?? 1) + 1),
            updatedAt: nowIso,
          };
          await db.bookings.put(nextLocal);
          await db.sync_outbox.add({
            id: createUuid(),
            hallId,
            entityType: 'booking',
            entityId: nextLocal.id,
            operation: 'upsert',
            payload: nextLocal as unknown as Record<string, unknown>,
            idempotencyKey: createUuid(),
            attempts: 0,
            maxAttempts: 8,
            nextRetryAt: Date.now(),
            status: 'pending',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }

        await db.sync_conflicts.put({
          ...conflict,
          resolvedAt: nowIso,
          resolution: choice,
        });

        await db.audit_logs.add(
          buildAuditEntry({
            hallId,
            deviceId,
            action: 'sync_conflict_resolved',
            entityType: 'sync',
            entityId: conflict.id,
            summary: `حسم تعارض المزامنة (${choice === 'keep_local' ? 'اعتماد النسخة المحلية' : 'اعتماد النسخة السحابية'})`,
            metadata: { conflictId, choice },
          })
        );
      }
    );
  } catch (err) {
    throw classifyPersistenceError(err);
  }
}
