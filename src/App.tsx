import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Pencil, Search, X } from 'lucide-react';
import { ActivationGate } from './components/ActivationGate';
import { AlertsDrawer } from './components/AlertsDrawer';
import { BookingModal } from './components/BookingModal';
import { BookingsView } from './components/BookingsView';
import { CalendarView } from './components/CalendarView';
import { Header } from './components/Header';
import { LuxuryBackdrop } from './components/LuxuryBackdrop';
import { PaymentModal } from './components/PaymentModal';
import { PinLockGate } from './components/PinLockGate';
import { ReceiptPrintModal } from './components/ReceiptPrintModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { StatsBar } from './components/StatsBar';
import { SyncConflictModal } from './components/SyncConflictModal';
import { UpcomingAlertsBanner } from './components/UpcomingAlertsBanner';
import { DEFAULT_HALL_ID, getQaaatiDb } from './db/qaaatiDb';
import {
  createOrUpdateHallProfile,
  disableHallPinLock,
  ensureDeviceRegistered,
  getActiveHallId,
  getOrCreateDeviceId,
  isPinLockConfigured,
  listHalls,
  setActiveHallId,
  setHallPinLock,
  verifyHallPin,
} from './services/accountService';
import {
  BackupInspectionPreview,
  restoreBackupAtomic,
  RestoreBackupResult,
} from './services/backupService';
import {
  buildAuditEntry,
  clearAllBookingsAtomic,
  clearSampleBookingsAtomic,
  deleteBookingAtomic,
  ensureReceiptSequenceFloorInTx,
  listActiveBookings,
  recordPaymentAtomic,
  reversePaymentAtomic,
  saveBookingAtomic,
} from './services/bookingService';
import {
  PRODUCTION_DEFAULT_SETTINGS,
  runLegacyMigrationIfNeeded,
} from './services/migrationService';
import {
  getOrInitSyncState,
  resolveSyncConflictAtomic,
  runSyncCycle,
  SyncRunSummary,
} from './services/syncService';
import {
  ActiveView,
  AuditLogEntry,
  Booking,
  FilterType,
  HallRecord,
  HallSettings,
  MigrationReport,
  SyncConflictRecord,
  SyncStateRecord,
} from './types/booking';
import {
  getDayDifferenceFromToday,
  getRemainingAmount,
  playChimeAlert,
  sanitizePhoneForLink,
  sendSafeBrowserNotification,
} from './utils/formatters';
import {
  clearLicenseState,
  formatTrialCountdown,
  getTrialStatus,
  LicenseState,
  loadLicenseState,
  saveLicenseState,
  validateLicenseKey,
} from './utils/license';
import {
  isNativeAndroid,
  registerNativeBackButton,
  requestNativeNotificationPermission,
  syncNativeBookingNotifications,
} from './utils/nativeAndroid';
import { generateSampleBookings } from './utils/storage';
import appLogoUrl from './assets/images/app_icon_logo_1796975351178.jpg';

export default function App() {
  const db = useMemo(() => getQaaatiDb(), []);
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const [dbReady, setDbReady] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [hallId, setHallId] = useState<string>(DEFAULT_HALL_ID);
  const [halls, setHalls] = useState<HallRecord[]>([]);
  const [migrationBanner, setMigrationBanner] = useState<MigrationReport | null>(
    null
  );

  const [licenseState, setLicenseState] = useState<LicenseState | null>(() =>
    loadLicenseState()
  );
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [settings, setSettings] = useState<HallSettings>(
    PRODUCTION_DEFAULT_SETTINGS
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [syncState, setSyncState] = useState<SyncStateRecord | null>(null);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [syncConflicts, setSyncConflicts] = useState<SyncConflictRecord[]>([]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);

  const [pinEnabled, setPinEnabled] = useState(false);
  const [pinLocked, setPinLocked] = useState(false);

  const [activeView, setActiveView] = useState<ActiveView>('bookings');
  const [filter, setFilter] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Modals & Drawers state
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [prefilledDate, setPrefilledDate] = useState<string | null>(null);
  const [paymentBookingId, setPaymentBookingId] = useState<string | null>(null);
  const [receiptBookingId, setReceiptBookingId] = useState<string | null>(null);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);
  const [seenAlertKeys, setSeenAlertKeys] = useState<string[]>([]);
  const [trialRemainingMs, setTrialRemainingMs] = useState<number | null>(() => {
    const initLic = loadLicenseState();
    return initLic?.mode === 'trial' ? getTrialStatus().remainingMs : null;
  });
  const [trialExpiredNotice, setTrialExpiredNotice] = useState<boolean>(
    () => getTrialStatus().expired
  );
  const hasPlayedSessionAlertRef = useRef(false);
  const backButtonHandlerRef = useRef<() => boolean>(() => false);

  const loadHallData = useCallback(
    async (targetHallId: string) => {
      const [
        activeBookings,
        storedSettings,
        allHalls,
        logs,
        sState,
        outboxPending,
        openConflicts,
        seenMeta,
        hasPin,
      ] = await Promise.all([
        listActiveBookings(db, targetHallId),
        db.hall_settings.get(targetHallId),
        listHalls(db),
        db.audit_logs
          .where('[hallId+createdAt]')
          .between([targetHallId, ''], [targetHallId, '\uffff'])
          .reverse()
          .limit(50)
          .toArray(),
        getOrInitSyncState(db, targetHallId),
        db.sync_outbox
          .where('[hallId+status]')
          .equals([targetHallId, 'pending'])
          .count(),
        db.sync_conflicts
          .where('hallId')
          .equals(targetHallId)
          .filter((c) => !c.resolvedAt)
          .toArray(),
        db.app_metadata.get(`seen_alerts_${targetHallId}`),
        isPinLockConfigured(db, targetHallId),
      ]);

      setBookings(activeBookings);
      setSettings(
        storedSettings || {
          ...PRODUCTION_DEFAULT_SETTINGS,
          hallId: targetHallId,
        }
      );
      setHalls(allHalls);
      setAuditLogs(logs);
      setSyncState(sState);
      setPendingOutboxCount(outboxPending);
      setSyncConflicts(openConflicts);
      setSeenAlertKeys(
        Array.isArray(seenMeta?.value) ? seenMeta.value.map(String) : []
      );
      setPinEnabled(hasPin);
      return { activeBookings, hasPin };
    },
    [db]
  );

  // Initialize Dexie, migrate legacy localStorage if present, and load active hall
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const activeId = await getActiveHallId(db);
        const migReport = await runLegacyMigrationIfNeeded(db, activeId, deviceId);

        const existingHall = await db.halls.get(activeId);
        if (!existingHall) {
          await createOrUpdateHallProfile(db, {
            id: activeId,
            name: PRODUCTION_DEFAULT_SETTINGS.hallName,
            currency: PRODUCTION_DEFAULT_SETTINGS.currency,
          });
        }
        await ensureDeviceRegistered(db, activeId);
        const { hasPin } = await loadHallData(activeId);

        if (!cancelled) {
          setHallId(activeId);
          setPinLocked(hasPin);
          if (
            migReport.migratedBookings > 0 ||
            migReport.flaggedDiscrepancies > 0 ||
            migReport.correctedReceiptCollisions > 0
          ) {
            setMigrationBanner(migReport);
          }
          setDbReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          setStartupError(
            err instanceof Error
              ? err.message
              : 'تعذر تهيئة قاعدة البيانات المحلية IndexedDB.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [db, deviceId, loadHallData]);

  const activeHallName =
    licenseState?.activated &&
    licenseState.mode === 'full' &&
    licenseState.licensedHallName
      ? licenseState.licensedHallName
      : settings.hallName;

  const activeSettings = useMemo<HallSettings>(
    () =>
      activeHallName === settings.hallName
        ? settings
        : { ...settings, hallName: activeHallName },
    [settings, activeHallName]
  );

  backButtonHandlerRef.current = () => {
    if (!licenseState?.activated || pinLocked) return false;
    if (conflictModalOpen) {
      setConflictModalOpen(false);
      return true;
    }
    if (receiptBookingId) {
      setReceiptBookingId(null);
      return true;
    }
    if (paymentBookingId) {
      setPaymentBookingId(null);
      return true;
    }
    if (bookingModalOpen) {
      setBookingModalOpen(false);
      setEditingBooking(null);
      return true;
    }
    if (alertsDrawerOpen) {
      setAlertsDrawerOpen(false);
      return true;
    }
    if (activeView !== 'bookings') {
      setActiveView('bookings');
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!isNativeAndroid()) return;
    const cleanupBack = registerNativeBackButton(() =>
      backButtonHandlerRef.current()
    );
    void requestNativeNotificationPermission().then((granted) => {
      if (granted && dbReady) {
        void syncNativeBookingNotifications(bookings, activeSettings);
      }
    });
    return cleanupBack;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dbReady || !isNativeAndroid() || !licenseState?.activated) return;
    void syncNativeBookingNotifications(bookings, activeSettings);
  }, [dbReady, bookings, activeSettings, licenseState?.activated]);

  // Enforce 30-minute trial countdown and auto-lock on expiration
  useEffect(() => {
    if (!licenseState?.activated || licenseState.mode !== 'trial') {
      setTrialRemainingMs(null);
      return;
    }

    const checkTrialWindow = () => {
      const status = getTrialStatus();
      if (status.expired) {
        clearLicenseState();
        setLicenseState(null);
        setTrialRemainingMs(0);
        setTrialExpiredNotice(true);
        setAlertsDrawerOpen(false);
        setBookingModalOpen(false);
        setEditingBooking(null);
        setPaymentBookingId(null);
        setReceiptBookingId(null);
        return true;
      }
      setTrialRemainingMs(status.remainingMs);
      return false;
    };

    if (checkTrialWindow()) return;

    const timer = window.setInterval(checkTrialWindow, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkTrialWindow();
      }
    };
    window.addEventListener('focus', checkTrialWindow);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkTrialWindow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [licenseState?.activated, licenseState?.mode]);

  useEffect(() => {
    document.title = `${activeHallName} — مواعيدي برو`;
  }, [activeHallName]);

  const { unseenAlertsCount, currentAlertKeys, hasTodayOrTomorrow } = useMemo(() => {
    const keys: string[] = [];
    const seenSet = new Set(seenAlertKeys);
    const unseenBookingIds = new Set<string>();
    let urgent = false;

    for (const b of bookings) {
      if (b.status === 'cancelled') continue;
      const diff = getDayDifferenceFromToday(b.date);
      if (diff >= 0 && diff <= 3) {
        const key = `up:${b.id}:${b.date}`;
        keys.push(key);
        if (!seenSet.has(key)) unseenBookingIds.add(b.id);
        if (diff <= 1) urgent = true;
      }
      const remaining = getRemainingAmount(b);
      if (remaining > 0) {
        const key = `rem:${b.id}:${remaining}`;
        keys.push(key);
        if (!seenSet.has(key)) unseenBookingIds.add(b.id);
      }
    }
    return {
      unseenAlertsCount: unseenBookingIds.size,
      currentAlertKeys: keys,
      hasTodayOrTomorrow: urgent,
    };
  }, [bookings, seenAlertKeys]);

  const handleOpenAlertsDrawer = () => {
    setAlertsDrawerOpen(true);
    if (currentAlertKeys.length > 0) {
      const merged = Array.from(new Set([...seenAlertKeys, ...currentAlertKeys]));
      setSeenAlertKeys(merged);
      void db.app_metadata.put({
        key: `seen_alerts_${hallId}`,
        value: merged,
        updatedAt: new Date().toISOString(),
      });
    }
  };

  useEffect(() => {
    if (!dbReady || !licenseState?.activated || pinLocked || hasPlayedSessionAlertRef.current) {
      return;
    }
    if (!hasTodayOrTomorrow) return;

    hasPlayedSessionAlertRef.current = true;
    if (activeSettings.browserNotificationsEnabled) {
      sendSafeBrowserNotification(
        `تنبيه عاجل — ${activeHallName}`,
        'لديك موعد مجدول اليوم أو غداً. راجع جدول المواعيد.'
      );
    }
    if (activeSettings.soundAlertsEnabled) {
      const timer = window.setTimeout(() => playChimeAlert(), 600);
      return () => window.clearTimeout(timer);
    }
  }, [
    dbReady,
    licenseState?.activated,
    pinLocked,
    hasTodayOrTomorrow,
    activeSettings.browserNotificationsEnabled,
    activeSettings.soundAlertsEnabled,
    activeHallName,
  ]);

  const sampleCount = useMemo(
    () => bookings.filter((b) => b.isSample).length,
    [bookings]
  );

  const paymentBooking = useMemo(
    () => bookings.find((b) => b.id === paymentBookingId) ?? null,
    [bookings, paymentBookingId]
  );

  const receiptBooking = useMemo(
    () => bookings.find((b) => b.id === receiptBookingId) ?? null,
    [bookings, receiptBookingId]
  );

  const handleActivate = (next: LicenseState) => {
    let resolvedLicense: LicenseState = next;
    if (next.format !== 'v2') {
      const verified = validateLicenseKey(next.key);
      const decodedHallName = next.licensedHallName || verified.licensedHallName;
      resolvedLicense = {
        ...next,
        format: 'legacy',
        key: verified.normalizedKey || next.key,
        mode: verified.mode || next.mode,
        licensedHallName: decodedHallName,
      };
    }

    saveLicenseState(resolvedLicense);
    setLicenseState(resolvedLicense);
    setTrialExpiredNotice(false);
    setTrialRemainingMs(
      resolvedLicense.mode === 'trial' ? getTrialStatus().remainingMs : null
    );

    const lockedName = resolvedLicense.licensedHallName;
    if (resolvedLicense.mode === 'full' && lockedName) {
      const nextSettings: HallSettings & { hallId: string } = {
        ...settings,
        hallId,
        hallName: lockedName,
        updatedAt: new Date().toISOString(),
      };
      setSettings(nextSettings);
      void db.transaction('rw', [db.hall_settings, db.halls, db.audit_logs], async () => {
        await db.hall_settings.put(nextSettings);
        const h = await db.halls.get(hallId);
        if (h) {
          await db.halls.put({ ...h, name: lockedName, updatedAt: new Date().toISOString() });
        }
        await db.audit_logs.add(
          buildAuditEntry({
            hallId,
            deviceId,
            action: 'license_activated',
            entityType: 'license',
            entityId: resolvedLicense.licenseId || resolvedLicense.key.slice(0, 20),
            summary: `تفعيل ترخيص (${resolvedLicense.format || 'legacy'}) باسم «${lockedName}»`,
          })
        );
      }).then(() => loadHallData(hallId));
    }
  };

  const handleSaveSettings = async (next: HallSettings) => {
    const resolvedName =
      licenseState?.mode === 'full' && licenseState.licensedHallName
        ? licenseState.licensedHallName
        : next.hallName;
    const updated = {
      ...next,
      hallId,
      hallName: resolvedName,
      updatedAt: new Date().toISOString(),
    };
    await db.transaction('rw', [db.hall_settings, db.halls, db.audit_logs], async () => {
      await db.hall_settings.put(updated);
      const existingHall = await db.halls.get(hallId);
      if (existingHall) {
        await db.halls.put({
          ...existingHall,
          name: resolvedName,
          phone: updated.hallPhone,
          address: updated.hallAddress,
          currency: updated.currency,
          updatedAt: updated.updatedAt!,
        });
      }
      await db.audit_logs.add(
        buildAuditEntry({
          hallId,
          deviceId,
          action: 'settings_updated',
          entityType: 'settings',
          entityId: hallId,
          summary: `تحديث إعدادات النشاط (${resolvedName})`,
        })
      );
    });
    await loadHallData(hallId);
  };

  const handleLockApp = () => {
    clearLicenseState();
    setLicenseState(null);
    setAlertsDrawerOpen(false);
  };

  const handleOpenNewBooking = (dateOverride?: string) => {
    setEditingBooking(null);
    setPrefilledDate(dateOverride ?? null);
    setBookingModalOpen(true);
  };

  const handleOpenEditBooking = (booking: Booking) => {
    setEditingBooking(booking);
    setPrefilledDate(null);
    setBookingModalOpen(true);
  };

  const handleSaveBooking = async (
    data: Omit<Booking, 'id' | 'receiptNumber' | 'createdAt' | 'payments'>,
    editingId?: string
  ) => {
    await saveBookingAtomic(db, hallId, deviceId, data, editingId);
    await loadHallData(hallId);
    setBookingModalOpen(false);
    setEditingBooking(null);
  };

  const handleDeleteBooking = async (id: string) => {
    try {
      await deleteBookingAtomic(db, hallId, deviceId, id);
      await loadHallData(hallId);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'تعذر حذف الحجز.');
    }
  };

  const handleRecordPayment = async (
    bookingId: string,
    amount: number,
    date: string,
    note: string
  ) => {
    await recordPaymentAtomic(db, hallId, deviceId, bookingId, {
      amount,
      date,
      note,
    });
    await loadHallData(hallId);
    setPaymentBookingId(null);
  };

  const handleReversePayment = async (
    bookingId: string,
    targetPaymentId: string,
    reason: string,
    date: string
  ) => {
    await reversePaymentAtomic(db, hallId, deviceId, {
      bookingId,
      targetPaymentId,
      reason,
      date,
    });
    await loadHallData(hallId);
  };

  const handleClearSampleData = async () => {
    await clearSampleBookingsAtomic(db, hallId, deviceId);
    await loadHallData(hallId);
  };

  const handleLoadSampleData = async () => {
    const samples = generateSampleBookings().map((b) => ({
      ...b,
      hallId,
      deletedAt: null,
      version: 1,
      syncStatus: 'pending' as const,
      payments: b.payments.map((p) => ({
        ...p,
        hallId,
        bookingId: b.id,
        kind: 'payment' as const,
      })),
    }));
    await db.transaction('rw', [db.bookings, db.payments, db.receipt_sequences], async () => {
      for (const s of samples) {
        const exists = await db.bookings.get(s.id);
        if (!exists || exists.deletedAt) {
          await db.bookings.put(s);
          for (const p of s.payments) {
            await db.payments.put(p);
          }
        }
      }
      await ensureReceiptSequenceFloorInTx(db, hallId, samples);
    });
    await loadHallData(hallId);
  };

  const handleClearAllData = async () => {
    await clearAllBookingsAtomic(db, hallId, deviceId);
    setSeenAlertKeys([]);
    await db.app_metadata.delete(`seen_alerts_${hallId}`);
    await loadHallData(hallId);
  };

  const handleRestoreBackup = async (
    preview: BackupInspectionPreview,
    mode: 'merge' | 'replace'
  ): Promise<RestoreBackupResult> => {
    const res = await restoreBackupAtomic(db, hallId, deviceId, preview, mode);
    await loadHallData(hallId);
    return res;
  };

  const handleSwitchHall = async (nextHallId: string) => {
    await setActiveHallId(db, nextHallId);
    await ensureDeviceRegistered(db, nextHallId);
    setHallId(nextHallId);
    const { hasPin } = await loadHallData(nextHallId);
    setPinLocked(hasPin);
  };

  const handleCreateHall = async (name: string) => {
    const created = await createOrUpdateHallProfile(db, { name });
    await handleSwitchHall(created.id);
  };

  const handleSetPin = async (pin: string) => {
    await setHallPinLock(db, hallId, deviceId, pin);
    await loadHallData(hallId);
  };

  const handleDisablePin = async () => {
    await disableHallPinLock(db, hallId, deviceId);
    setPinLocked(false);
    await loadHallData(hallId);
  };

  const handleToggleSync = async (enabled: boolean) => {
    const curr = await getOrInitSyncState(db, hallId);
    await db.sync_state.put({ ...curr, syncEnabled: enabled });
    await loadHallData(hallId);
  };

  const handleTriggerSync = async (): Promise<SyncRunSummary> => {
    const res = await runSyncCycle(db, hallId, deviceId);
    await loadHallData(hallId);
    return res;
  };

  const handleResolveConflict = async (
    conflictId: string,
    choice: 'keep_local' | 'keep_remote'
  ) => {
    await resolveSyncConflictAtomic(db, hallId, deviceId, conflictId, choice);
    await loadHallData(hallId);
  };

  if (startupError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--app-bg-solid)] p-6 text-center text-[#F8FAFC]">
        <div className="luxury-glass max-w-md rounded-2xl p-6 space-y-3">
          <AlertTriangle className="mx-auto h-10 w-10 text-[#EF4444]" />
          <h1 className="text-lg font-bold">تعذر تشغيل قاعدة البيانات المحلية</h1>
          <p className="text-xs text-[#CBD5E1]">{startupError}</p>
        </div>
      </div>
    );
  }

  if (!dbReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--app-bg-solid)] text-sm font-semibold text-[#F3E5AB]">
        جاري تهيئة مواعيدي برو...
      </div>
    );
  }

  if (!licenseState?.activated) {
    return (
      <ActivationGate
        hallName={activeHallName}
        trialExpiredNotice={trialExpiredNotice}
        onActivate={handleActivate}
      />
    );
  }

  if (pinLocked) {
    return (
      <PinLockGate
        hallName={activeHallName}
        onVerifyPin={(pin) => verifyHallPin(db, hallId, pin)}
        onUnlocked={() => setPinLocked(false)}
      />
    );
  }

  const todayFormatted = new Intl.DateTimeFormat('ar-DZ', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    numberingSystem: 'latn',
  }).format(new Date());

  const quickFilterChips: { id: FilterType; label: string }[] = [
    { id: 'all', label: 'الكل' },
    { id: 'upcoming', label: 'اليوم والقادمة' },
    { id: 'unpaid', label: 'متبقي دفعة' },
    { id: 'full_day', label: 'يوم كامل' },
    { id: 'half_day', label: 'فترات محددة' },
  ];

  return (
    <div className="relative min-h-screen text-[#F4F5F7]">
      <LuxuryBackdrop />

      <Header
        hallName={activeHallName}
        activeView={activeView}
        onChangeView={setActiveView}
        onNewBooking={() => handleOpenNewBooking()}
        onOpenAlertsDrawer={handleOpenAlertsDrawer}
        alertsCount={unseenAlertsCount}
        licenseMode={licenseState.mode}
        trialRemainingMs={trialRemainingMs}
        pinEnabled={pinEnabled}
        onTriggerPinLock={() => setPinLocked(true)}
      />

      <main className="no-print relative z-10 mx-auto max-w-7xl space-y-4 px-3.5 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:space-y-5 sm:px-6 sm:pt-5 lg:px-8">
        {globalError && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#EF4444]/45 bg-[#EF4444]/15 px-4 py-3 text-xs text-[#FCA5A5]">
            <span>{globalError}</span>
            <button type="button" onClick={() => setGlobalError(null)} aria-label="إغلاق">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {migrationBanner && (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 px-4 py-3 text-xs text-[#D1FAE5]">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <div>
                <p className="font-bold">
                  اكتمل ترحيل بياناتك بأمان إلى قاعدة البيانات المحلية الجديدة (IndexedDB):
                </p>
                <p className="mt-0.5 text-[#A7F3D0]">
                  تم نقل {migrationBanner.migratedBookings} حجز و{' '}
                  {migrationBanner.migratedPayments} دفعة مالية
                  {migrationBanner.correctedReceiptCollisions > 0
                    ? ` · تصحيح ${migrationBanner.correctedReceiptCollisions} رقم وصل مكرر`
                    : ''}
                  {migrationBanner.flaggedDiscrepancies > 0
                    ? ` · رصد ${migrationBanner.flaggedDiscrepancies} فروقات مالية للمراجعة`
                    : ''}
                  .
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMigrationBanner(null)}
              aria-label="إخفاء"
              className="text-[#A7F3D0] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {syncConflicts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/45 bg-[#F59E0B]/15 px-4 py-3 text-xs text-[#FDE68A]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
              <span>
                يوجد {syncConflicts.length} تعارض مزامنة بين الأجهزة يتطلب قرارك قبل
                الاعتماد.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConflictModalOpen(true)}
              className="rounded-lg bg-[#F59E0B] px-3 py-1 font-bold text-[#070B14]"
            >
              مراجعة وحل التعارضات
            </button>
          </div>
        )}

        {/* Compact Executive Overview Strip */}
        <section
          aria-label="ملخص النشاط والبحث السريع"
          className="luxury-glass rounded-2xl p-3.5 sm:p-4"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={appLogoUrl}
                  alt={activeHallName}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 shrink-0 rounded-xl border border-[#D4AF37]/40 bg-[#070B14] object-cover"
                />

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-bold text-[#F3E5AB] sm:text-sm">
                      {activeHallName}
                    </span>
                    {licenseState.mode === 'full' && licenseState.licensedHallName && (
                      <span className="rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/12 px-2 py-0.5 text-[10px] font-semibold text-[#E5C158]">
                        مرخّص
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-[#CBD5E1] sm:text-xs">
                    {todayFormatted}
                    {activeSettings.hallAddress ? ` • ${activeSettings.hallAddress}` : ''}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    {activeSettings.hallPhone && (
                      <a
                        href={`tel:${sanitizePhoneForLink(activeSettings.hallPhone)}`}
                        dir="ltr"
                        className="inline-block font-mono text-[11px] font-medium text-[#E5C158] hover:text-[#F3E5AB] tabular-nums"
                      >
                        {activeSettings.hallPhone}
                      </a>
                    )}
                    {licenseState.mode === 'trial' && (
                      <button
                        type="button"
                        onClick={() => setActiveView('settings')}
                        className="inline-flex items-center gap-1 rounded border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#F59E0B] sm:hidden"
                      >
                        <span>تجريبية</span>
                        {typeof trialRemainingMs === 'number' && (
                          <span dir="ltr" className="font-mono tabular-nums">
                            {formatTrialCountdown(trialRemainingMs)}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveView('settings')}
                title="تعديل معلومات النشاط"
                aria-label="تعديل معلومات النشاط"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-[#070B14]/70 text-[#E5C158] transition-colors hover:border-[#D4AF37]/55 hover:text-[#F3E5AB]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeView !== 'bookings') setActiveView('bookings');
                }}
                placeholder="بحث بالاسم، الهاتف، أو الخدمة..."
                aria-label="بحث سريع في المواعيد"
                className="min-h-[40px] w-full rounded-xl border border-white/[0.1] bg-[#070B14]/80 pr-9 pl-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#D4AF37] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.07] pt-3">
            {quickFilterChips.map((chip) => {
              const isActive = activeView === 'bookings' && filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setFilter(chip.id);
                    if (activeView !== 'bookings') setActiveView('bookings');
                  }}
                  className={`min-h-[32px] shrink-0 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-[#D4AF37] text-[#070B14] shadow-sm'
                      : 'border border-white/[0.09] bg-[#070B14]/60 text-[#CBD5E1] hover:border-[#D4AF37]/40 hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </section>

        <StatsBar
          bookings={bookings}
          currency={activeSettings.currency}
          onFilterAll={() => {
            setFilter('all');
            setActiveView('bookings');
          }}
          onFilterUpcoming={() => {
            setFilter('upcoming');
            setActiveView('bookings');
          }}
          onFilterUnpaid={() => {
            setFilter('unpaid');
            setActiveView('bookings');
          }}
        />

        {activeView === 'bookings' && (
          <UpcomingAlertsBanner
            bookings={bookings}
            settings={activeSettings}
            onUpdateSettings={(next) => {
              void handleSaveSettings(next);
            }}
            onAddPayment={(b) => setPaymentBookingId(b.id)}
            onPrintReceipt={(b) => setReceiptBookingId(b.id)}
            onOpenAlertsDrawer={handleOpenAlertsDrawer}
          />
        )}

        {activeView === 'bookings' && (
          <BookingsView
            bookings={bookings}
            settings={activeSettings}
            filter={filter}
            searchQuery={searchQuery}
            onResetFilters={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            onNewBooking={() => handleOpenNewBooking()}
            onEditBooking={handleOpenEditBooking}
            onDeleteBooking={(id) => {
              void handleDeleteBooking(id);
            }}
            onAddPayment={(b) => setPaymentBookingId(b.id)}
            onPrintReceipt={(b) => setReceiptBookingId(b.id)}
            onLoadSampleData={() => void handleLoadSampleData()}
          />
        )}

        {activeView === 'calendar' && (
          <CalendarView
            bookings={bookings}
            settings={activeSettings}
            onCreateBookingForDate={(dateStr) => handleOpenNewBooking(dateStr)}
            onEditBooking={handleOpenEditBooking}
          />
        )}

        {activeView === 'reports' && (
          <ReportsView
            bookings={bookings}
            settings={activeSettings}
            onAddPayment={(b) => setPaymentBookingId(b.id)}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            hallId={hallId}
            deviceId={deviceId}
            halls={halls}
            settings={activeSettings}
            bookings={bookings}
            licenseState={licenseState}
            trialRemainingMs={trialRemainingMs}
            pinEnabled={pinEnabled}
            auditLogs={auditLogs}
            syncState={syncState}
            pendingOutboxCount={pendingOutboxCount}
            syncConflicts={syncConflicts}
            onSaveSettings={handleSaveSettings}
            onRestoreBackup={handleRestoreBackup}
            onClearSampleData={handleClearSampleData}
            onClearAllData={handleClearAllData}
            onLoadSampleData={handleLoadSampleData}
            onUpdateLicense={handleActivate}
            onLockApp={handleLockApp}
            onSetPin={handleSetPin}
            onDisablePin={handleDisablePin}
            onSwitchHall={handleSwitchHall}
            onCreateHall={handleCreateHall}
            onToggleSync={handleToggleSync}
            onTriggerSync={handleTriggerSync}
            onOpenConflictsModal={() => setConflictModalOpen(true)}
          />
        )}

        {sampleCount > 0 && activeView !== 'settings' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4 text-xs text-[#94A3B8]">
            <span>
              يتم عرض {sampleCount} مواعيد تجريبية للمعاينة. يمكنك مسحها في أي وقت.
            </span>
            <button
              type="button"
              onClick={() => {
                void handleClearSampleData();
              }}
              className="font-semibold text-[#E5C158] underline underline-offset-4 hover:text-[#F3E5AB]"
            >
              مسح البيانات التجريبية (البدء من الصفر)
            </button>
          </div>
        )}
      </main>

      <AlertsDrawer
        isOpen={alertsDrawerOpen}
        bookings={bookings}
        settings={activeSettings}
        onClose={() => setAlertsDrawerOpen(false)}
        onUpdateSettings={(next) => {
          void handleSaveSettings(next);
        }}
        onAddPayment={(b) => setPaymentBookingId(b.id)}
        onPrintReceipt={(b) => setReceiptBookingId(b.id)}
      />

      <BookingModal
        isOpen={bookingModalOpen}
        editingBooking={editingBooking}
        prefilledDate={prefilledDate}
        existingBookings={bookings}
        settings={activeSettings}
        onClose={() => {
          setBookingModalOpen(false);
          setEditingBooking(null);
        }}
        onSave={handleSaveBooking}
      />

      <PaymentModal
        booking={paymentBooking}
        settings={activeSettings}
        onClose={() => setPaymentBookingId(null)}
        onRecordPayment={handleRecordPayment}
        onReversePayment={handleReversePayment}
      />

      <ReceiptPrintModal
        booking={receiptBooking}
        settings={activeSettings}
        onClose={() => setReceiptBookingId(null)}
      />

      {conflictModalOpen && (
        <SyncConflictModal
          conflicts={syncConflicts}
          currency={activeSettings.currency}
          onResolve={handleResolveConflict}
          onClose={() => setConflictModalOpen(false)}
        />
      )}
    </div>
  );
}
