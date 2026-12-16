import { useState } from 'react';
import {
  BellRing,
  CalendarClock,
  MessageCircle,
  Phone,
  Printer,
  Volume2,
  Wallet,
} from 'lucide-react';
import { Booking, HallSettings } from '../types/booking';
import {
  buildCustomerWhatsAppMessage,
  formatCurrency,
  formatShortNumericDate,
  getDayDifferenceFromToday,
  getPeriodLabel,
  getRelativeDayLabel,
  getRemainingAmount,
  playChimeAlert,
  requestSafeNotificationPermission,
  sanitizePhoneForLink,
  sanitizePhoneForWhatsApp,
  sendSafeBrowserNotification,
} from '../utils/formatters';
import {
  checkNativeNotificationPermission,
  isNativeAndroid,
  requestNativeNotificationPermission,
  sendNativeImmediateNotification,
  syncNativeBookingNotifications,
} from '../utils/nativeAndroid';

interface UpcomingAlertsBannerProps {
  bookings: Booking[];
  settings: HallSettings;
  onUpdateSettings: (next: HallSettings) => void;
  onAddPayment: (booking: Booking) => void;
  onPrintReceipt: (booking: Booking) => void;
  onOpenAlertsDrawer: () => void;
}

export function UpcomingAlertsBanner({
  bookings,
  settings,
  onUpdateSettings,
  onAddPayment,
  onPrintReceipt,
  onOpenAlertsDrawer,
}: UpcomingAlertsBannerProps) {
  const [notifPermission, setNotifPermission] = useState<string>(() => {
    if (isNativeAndroid()) return 'granted';
    try {
      return typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'unsupported';
    } catch {
      return 'unsupported';
    }
  });

  const imminentBookings = bookings
    .filter((b) => {
      if (b.status === 'cancelled') return false;
      const diff = getDayDifferenceFromToday(b.date);
      return diff >= 0 && diff <= 3;
    })
    .sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      return cmp !== 0 ? cmp : (a.appointmentTime || '').localeCompare(b.appointmentTime || '');
    });

  if (imminentBookings.length === 0) {
    return null;
  }

  const hasTodayOrTomorrow = imminentBookings.some((b) => {
    const d = getDayDifferenceFromToday(b.date);
    return d === 0 || d === 1;
  });

  const handleEnableBrowserAlerts = async () => {
    if (isNativeAndroid()) {
      const currentPerm = await checkNativeNotificationPermission();
      const granted =
        currentPerm === 'granted' ||
        (await requestNativeNotificationPermission());
      setNotifPermission(granted ? 'granted' : 'denied');
      if (granted && !settings.browserNotificationsEnabled) {
        onUpdateSettings({ ...settings, browserNotificationsEnabled: true });
        await syncNativeBookingNotifications(bookings, settings);
        await sendNativeImmediateNotification(
          `تنبيهات ${settings.hallName}`,
          `لديك ${imminentBookings.length} مواعيد قريبة خلال 3 أيام.`
        );
      } else if (settings.browserNotificationsEnabled) {
        onUpdateSettings({ ...settings, browserNotificationsEnabled: false });
      }
      return;
    }

    if (!settings.browserNotificationsEnabled) {
      const perm = await requestSafeNotificationPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        onUpdateSettings({ ...settings, browserNotificationsEnabled: true });
        sendSafeBrowserNotification(
          `تنبيهات ${settings.hallName}`,
          `لديك ${imminentBookings.length} مواعيد قريبة خلال 3 أيام.`
        );
      }
    } else {
      onUpdateSettings({ ...settings, browserNotificationsEnabled: false });
    }
  };

  return (
    <section
      aria-label="تنبيهات المواعيد العاجلة والقريبة"
      className={`luxury-glass rounded-xl ${
        hasTodayOrTomorrow ? 'border-[#D4AF37]/45' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <CalendarClock className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
          <h2 className="text-sm font-bold text-[#F8FAFC]">
            {hasTodayOrTomorrow
              ? 'تنبيه عاجل: مواعيد اليوم وغداً'
              : 'مواعيد قادمة خلال 3 أيام'}
          </h2>
          <span className="text-xs text-[#94A3B8] tabular-nums">
            · {imminentBookings.length} مواعيد
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const nextSound = !settings.soundAlertsEnabled;
              onUpdateSettings({ ...settings, soundAlertsEnabled: nextSound });
              if (nextSound) playChimeAlert();
            }}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              settings.soundAlertsEnabled
                ? 'border-[#D4AF37]/35 bg-[#D4AF37]/10 text-[#E5C158]'
                : 'border-white/[0.1] bg-white/[0.03] text-[#94A3B8]'
            }`}
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>تنبيه صوتي</span>
          </button>

          <button
            type="button"
            onClick={handleEnableBrowserAlerts}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              settings.browserNotificationsEnabled &&
              notifPermission === 'granted'
                ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981]'
                : 'border-white/[0.1] bg-white/[0.03] text-[#CBD5E1]'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {settings.browserNotificationsEnabled &&
              notifPermission === 'granted'
                ? 'إشعارات الجهاز مفعلة'
                : 'إشعارات الجهاز'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAlertsDrawer}
            className="text-xs font-semibold text-[#F3E5AB] transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            كل التنبيهات
          </button>
        </div>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {imminentBookings.slice(0, 3).map((booking) => {
          const diff = getDayDifferenceFromToday(booking.date);
          const relLabel = getRelativeDayLabel(booking.date);
          const remaining = getRemainingAmount(booking);
          const waCustomerUrl = `https://wa.me/${sanitizePhoneForWhatsApp(
            booking.phone
          )}?text=${encodeURIComponent(
            buildCustomerWhatsAppMessage(booking, settings)
          )}`;

          return (
            <div
              key={booking.id}
              className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span
                    className={`text-xs font-bold ${
                      diff === 0
                        ? 'text-[#EF4444]'
                        : diff === 1
                        ? 'text-[#F59E0B]'
                        : 'text-[#E5C158]'
                    }`}
                  >
                    {relLabel}
                  </span>
                  <span aria-hidden="true" className="text-[#475569]">
                    ·
                  </span>
                  <span className="text-sm font-semibold text-[#F8FAFC]">
                    {booking.customerName}
                  </span>
                  {booking.appointmentTime && (
                    <>
                      <span aria-hidden="true" className="text-[#475569]">
                        ·
                      </span>
                      <span dir="ltr" className="font-mono text-xs font-bold text-[#F3E5AB]">
                        {booking.appointmentTime}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-[#475569]">
                    ·
                  </span>
                  <span className="text-xs text-[#94A3B8]">
                    {booking.serviceType ? `${booking.serviceType} · ` : ''}
                    {getPeriodLabel(booking.period)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#94A3B8]">
                  <span className="font-mono tabular-nums">
                    {formatShortNumericDate(booking.date)}
                  </span>
                  {booking.guestsCount > 1 && (
                    <>
                      <span aria-hidden="true" className="text-[#475569]">
                        ·
                      </span>
                      <span className="tabular-nums">{booking.guestsCount} أشخاص</span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-[#475569]">
                    ·
                  </span>
                  {remaining > 0 ? (
                    <span className="font-medium text-[#F59E0B] tabular-nums">
                      متبقي دفعة: {formatCurrency(remaining, settings.currency)}
                    </span>
                  ) : (
                    <span className="text-[#10B981]">مدفوع بالكامل</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => onAddPayment(booking)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 py-1.5 text-xs font-medium text-[#F59E0B] transition-colors hover:bg-[#F59E0B]/20 whitespace-nowrap shrink-0"
                  >
                    <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>+ إضافة دفعة</span>
                  </button>
                )}

                <a
                  href={`tel:${sanitizePhoneForLink(booking.phone)}`}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap shrink-0"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>اتصال</span>
                </a>

                <a
                  href={waCustomerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1.5 text-xs font-medium text-[#10B981] transition-colors hover:bg-[#10B981]/20 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تذكير العميل</span>
                </a>

                <button
                  type="button"
                  onClick={() => onPrintReceipt(booking)}
                  aria-label={`طباعة وصل ${booking.customerName}`}
                  className="inline-flex min-h-[36px] w-9 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-[#CBD5E1] transition-colors hover:bg-white/[0.08] hover:text-white shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
