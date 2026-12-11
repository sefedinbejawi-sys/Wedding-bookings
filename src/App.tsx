import { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, Search } from 'lucide-react';
import { ActivationGate } from './components/ActivationGate';
import { AlertsDrawer } from './components/AlertsDrawer';
import { BookingModal } from './components/BookingModal';
import { BookingsView } from './components/BookingsView';
import { CalendarView } from './components/CalendarView';
import { Header } from './components/Header';
import { LuxuryBackdrop } from './components/LuxuryBackdrop';
import { PaymentModal } from './components/PaymentModal';
import { ReceiptPrintModal } from './components/ReceiptPrintModal';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { StatsBar } from './components/StatsBar';
import { UpcomingAlertsBanner } from './components/UpcomingAlertsBanner';
import { ActiveView, Booking, FilterType, HallSettings } from './types/booking';
import {
  getDayDifferenceFromToday,
  getRemainingAmount,
  getTodayString,
  playChimeAlert,
  sanitizePhoneForLink,
  sendSafeBrowserNotification,
} from './utils/formatters';
import {
  clearLicenseState,
  LicenseState,
  loadLicenseState,
  saveLicenseState,
} from './utils/license';
import {
  generateReceiptNumber,
  generateSampleBookings,
  loadBookings,
  loadSeenAlerts,
  loadSettings,
  saveBookings,
  saveSeenAlerts,
  saveSettings,
} from './utils/storage';
import {
  isNativeAndroid,
  registerNativeBackButton,
  requestNativeNotificationPermission,
  syncNativeBookingNotifications,
} from './utils/nativeAndroid';

export default function App() {
  const [licenseState, setLicenseState] = useState<LicenseState | null>(() =>
    loadLicenseState()
  );
  const [bookings, setBookings] = useState<Booking[]>(() => loadBookings());
  const [settings, setSettings] = useState<HallSettings>(() => loadSettings());
  const [activeView, setActiveView] = useState<ActiveView>('bookings');
  const [filter, setFilter] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals & Drawers state
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [prefilledDate, setPrefilledDate] = useState<string | null>(null);
  const [paymentBookingId, setPaymentBookingId] = useState<string | null>(null);
  const [receiptBookingId, setReceiptBookingId] = useState<string | null>(null);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);
  const [seenAlertKeys, setSeenAlertKeys] = useState<string[]>(() =>
    loadSeenAlerts()
  );
  const hasPlayedSessionAlertRef = useRef(false);
  const backButtonHandlerRef = useRef<() => boolean>(() => false);

  backButtonHandlerRef.current = () => {
    if (!licenseState?.activated) return false;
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

  // Native Android startup: hardware back button + LocalNotifications permission
  useEffect(() => {
    if (!isNativeAndroid()) return;

    const cleanupBack = registerNativeBackButton(() =>
      backButtonHandlerRef.current()
    );

    requestNativeNotificationPermission().then((granted) => {
      if (granted) {
        syncNativeBookingNotifications(bookings, settings);
      }
    });

    return cleanupBack;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sync native Android notifications whenever bookings or hall settings change
  useEffect(() => {
    if (!isNativeAndroid() || !licenseState?.activated) return;
    syncNativeBookingNotifications(bookings, settings);
  }, [bookings, settings, licenseState?.activated]);

  // Persist bookings and settings
  useEffect(() => {
    saveBookings(bookings);
  }, [bookings]);

  useEffect(() => {
    saveSettings(settings);
    document.title = `${settings.hallName} — إدارة الحجوزات`;
  }, [settings]);

  // Calculate owner alert signatures & unseen badge count
  const { unseenAlertsCount, currentAlertKeys, hasTodayOrTomorrow } = useMemo(() => {
    const keys: string[] = [];
    const seenSet = new Set(seenAlertKeys);
    const unseenBookingIds = new Set<string>();
    let urgent = false;

    for (const b of bookings) {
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
      saveSeenAlerts(merged);
    }
  };

  // Gentle chime & device notification once per activated session if Today/Tomorrow booking exists
  useEffect(() => {
    if (!licenseState?.activated || hasPlayedSessionAlertRef.current) return;
    if (!hasTodayOrTomorrow) return;

    hasPlayedSessionAlertRef.current = true;
    if (settings.browserNotificationsEnabled) {
      sendSafeBrowserNotification(
        `تنبيه عاجل — ${settings.hallName}`,
        'لديك مناسبة مجدولة اليوم أو غداً. راجع لوحة الحجوزات.'
      );
    }
    if (settings.soundAlertsEnabled) {
      const timer = window.setTimeout(() => playChimeAlert(), 600);
      return () => window.clearTimeout(timer);
    }
  }, [
    licenseState?.activated,
    hasTodayOrTomorrow,
    settings.browserNotificationsEnabled,
    settings.soundAlertsEnabled,
    settings.hallName,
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
    saveLicenseState(next);
    setLicenseState(next);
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

  const handleSaveBooking = (
    data: Omit<Booking, 'id' | 'receiptNumber' | 'createdAt' | 'payments'>,
    editingId?: string
  ) => {
    if (editingId) {
      setBookings((prev) =>
        prev.map((b) =>
          b.id === editingId
            ? {
                ...b,
                ...data,
                isSample: false,
              }
            : b
        )
      );
    } else {
      const today = getTodayString();
      const newBooking: Booking = {
        ...data,
        id: `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        receiptNumber: generateReceiptNumber(bookings),
        payments:
          data.paidAmount > 0
            ? [
                {
                  id: `pay-${Date.now()}`,
                  amount: data.paidAmount,
                  date: today,
                  note: 'دفعة أولى عند الحجز',
                },
              ]
            : [],
        createdAt: new Date().toISOString(),
        isSample: false,
      };
      setBookings((prev) => [newBooking, ...prev]);
    }
    setBookingModalOpen(false);
    setEditingBooking(null);
  };

  const handleDeleteBooking = (id: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== id));
  };

  const handleRecordPayment = (bookingId: string, amount: number, note: string) => {
    const today = getTodayString();
    setBookings((prev) =>
      prev.map((b) => {
        if (b.id !== bookingId) return b;
        const nextPaid = Math.min(b.totalAmount, b.paidAmount + amount);
        return {
          ...b,
          paidAmount: nextPaid,
          payments: [
            ...(b.payments || []),
            {
              id: `pay-${Date.now()}`,
              amount,
              date: today,
              note,
            },
          ],
        };
      })
    );
    setPaymentBookingId(null);
  };

  const handleClearSampleData = () => {
    setBookings((prev) => prev.filter((b) => !b.isSample));
  };

  const handleLoadSampleData = () => {
    setBookings((prev) => {
      const existingIds = new Set(prev.map((b) => b.id));
      const samples = generateSampleBookings().filter(
        (s) => !existingIds.has(s.id)
      );
      return [...prev, ...samples];
    });
  };

  const handleClearAllData = () => {
    setBookings([]);
    setSeenAlertKeys([]);
    saveSeenAlerts([]);
  };

  const handleImportBackup = (
    importedBookings: Booking[],
    importedSettings?: HallSettings
  ) => {
    setBookings(importedBookings);
    if (importedSettings) {
      setSettings((prev) => ({ ...prev, ...importedSettings }));
    }
  };

  // Show Activation Gate until unlocked with a valid license key
  if (!licenseState?.activated) {
    return (
      <ActivationGate hallName={settings.hallName} onActivate={handleActivate} />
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
    { id: 'full_day', label: 'نهار كامل' },
    { id: 'half_day', label: 'نصف يوم' },
  ];

  return (
    <div className="relative min-h-screen text-[#F4F5F7]">
      <LuxuryBackdrop />

      <Header
        hallName={settings.hallName}
        activeView={activeView}
        onChangeView={setActiveView}
        onNewBooking={() => handleOpenNewBooking()}
        onOpenAlertsDrawer={handleOpenAlertsDrawer}
        alertsCount={unseenAlertsCount}
        licenseMode={licenseState.mode}
      />

      <main className="no-print relative z-10 mx-auto max-w-7xl space-y-4 px-3.5 py-4 sm:space-y-5 sm:px-6 sm:py-5 lg:px-8">
        {/* Compact Executive Overview Strip (No Duplication + Instant Search & Filters) */}
        <section
          aria-label="ملخص القاعة والبحث السريع"
          className="luxury-glass rounded-2xl p-3.5 sm:p-4"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Hall Monogram + Compact Single-Line Meta + Edit Icon */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/35 bg-[#070B14]/85">
                  <svg
                    viewBox="0 0 32 32"
                    className="h-5 w-5 text-[#E5C158]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <path d="M16 4L27 12V27H5V12L16 4Z" />
                    <path d="M11 27V18C11 15.2 13.2 13 16 13C18.8 13 21 15.2 21 18V27" />
                    <circle cx="16" cy="9" r="1.4" fill="currentColor" />
                  </svg>
                </div>

                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#CBD5E1] sm:text-sm">
                    {todayFormatted}
                    {settings.hallAddress ? ` • ${settings.hallAddress}` : ''}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    {settings.hallPhone && (
                      <a
                        href={`tel:${sanitizePhoneForLink(settings.hallPhone)}`}
                        dir="ltr"
                        className="inline-block font-mono text-[11px] font-medium text-[#E5C158] hover:text-[#F3E5AB] tabular-nums"
                      >
                        {settings.hallPhone}
                      </a>
                    )}
                    {licenseState.mode === 'trial' && (
                      <button
                        type="button"
                        onClick={() => setActiveView('settings')}
                        className="rounded border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#F59E0B] sm:hidden"
                      >
                        نسخة تجريبية
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveView('settings')}
                title="تعديل معلومات القاعة"
                aria-label="تعديل معلومات القاعة"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-[#070B14]/70 text-[#E5C158] transition-colors hover:border-[#D4AF37]/55 hover:text-[#F3E5AB]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Quick Search Bar */}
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
                placeholder="بحث سريع بالاسم أو الهاتف..."
                aria-label="بحث سريع في الحجوزات"
                className="min-h-[40px] w-full rounded-xl border border-white/[0.1] bg-[#070B14]/80 pr-9 pl-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#D4AF37] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          {/* Instant Filter Chips */}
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

        {/* Modern 2x2 KPI Cards */}
        <StatsBar
          bookings={bookings}
          currency={settings.currency}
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

        {/* Prominent Urgent Alerts Banner (Today / Tomorrow / Next 3 Days) */}
        {activeView === 'bookings' && (
          <UpcomingAlertsBanner
            bookings={bookings}
            settings={settings}
            onUpdateSettings={setSettings}
            onAddPayment={(b) => setPaymentBookingId(b.id)}
            onPrintReceipt={(b) => setReceiptBookingId(b.id)}
            onOpenAlertsDrawer={handleOpenAlertsDrawer}
          />
        )}

        {/* Active View Content */}
        {activeView === 'bookings' && (
          <BookingsView
            bookings={bookings}
            settings={settings}
            filter={filter}
            searchQuery={searchQuery}
            onResetFilters={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            onNewBooking={() => handleOpenNewBooking()}
            onEditBooking={handleOpenEditBooking}
            onDeleteBooking={handleDeleteBooking}
            onAddPayment={(b) => setPaymentBookingId(b.id)}
            onPrintReceipt={(b) => setReceiptBookingId(b.id)}
          />
        )}

        {activeView === 'calendar' && (
          <CalendarView
            bookings={bookings}
            settings={settings}
            onCreateBookingForDate={(dateStr) => handleOpenNewBooking(dateStr)}
            onEditBooking={handleOpenEditBooking}
          />
        )}

        {activeView === 'reports' && (
          <ReportsView
            bookings={bookings}
            settings={settings}
            onAddPayment={(b) => setPaymentBookingId(b.id)}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            settings={settings}
            bookings={bookings}
            licenseState={licenseState}
            onSaveSettings={setSettings}
            onImportBackup={handleImportBackup}
            onClearSampleData={handleClearSampleData}
            onClearAllData={handleClearAllData}
            onLoadSampleData={handleLoadSampleData}
            onUpdateLicense={handleActivate}
            onLockApp={handleLockApp}
          />
        )}

        {/* Quiet Sample Data Helper Footer */}
        {sampleCount > 0 && activeView !== 'settings' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-4 text-xs text-[#94A3B8]">
            <span>
              يتم عرض {sampleCount} حجوزات تجريبية لتجربة النظام. جميع التغييرات تحفظ تلقائياً على جهازك.
            </span>
            <button
              type="button"
              onClick={handleClearSampleData}
              className="font-semibold text-[#E5C158] underline underline-offset-4 hover:text-[#F3E5AB]"
            >
              مسح البيانات التجريبية (البدء من الصفر)
            </button>
          </div>
        )}
      </main>

      {/* Modals & Drawers */}
      <AlertsDrawer
        isOpen={alertsDrawerOpen}
        bookings={bookings}
        settings={settings}
        onClose={() => setAlertsDrawerOpen(false)}
        onUpdateSettings={setSettings}
        onAddPayment={(b) => setPaymentBookingId(b.id)}
        onPrintReceipt={(b) => setReceiptBookingId(b.id)}
      />

      <BookingModal
        isOpen={bookingModalOpen}
        editingBooking={editingBooking}
        prefilledDate={prefilledDate}
        existingBookings={bookings}
        settings={settings}
        onClose={() => {
          setBookingModalOpen(false);
          setEditingBooking(null);
        }}
        onSave={handleSaveBooking}
      />

      <PaymentModal
        booking={paymentBooking}
        settings={settings}
        onClose={() => setPaymentBookingId(null)}
        onRecordPayment={handleRecordPayment}
      />

      <ReceiptPrintModal
        booking={receiptBooking}
        settings={settings}
        onClose={() => setReceiptBookingId(null)}
      />
    </div>
  );
}
