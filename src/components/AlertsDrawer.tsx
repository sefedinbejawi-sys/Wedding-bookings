import { useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarClock,
  MessageCircle,
  Phone,
  Printer,
  Volume2,
  Wallet,
  X,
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

interface AlertsDrawerProps {
  isOpen: boolean;
  bookings: Booking[];
  settings: HallSettings;
  onClose: () => void;
  onUpdateSettings: (next: HallSettings) => void;
  onAddPayment: (booking: Booking) => void;
  onPrintReceipt: (booking: Booking) => void;
}

export function AlertsDrawer({
  isOpen,
  bookings,
  settings,
  onClose,
  onUpdateSettings,
  onAddPayment,
  onPrintReceipt,
}: AlertsDrawerProps) {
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

  if (!isOpen) return null;

  const upcomingThreeDays = bookings
    .filter((b) => {
      if (b.status === 'cancelled') return false;
      const diff = getDayDifferenceFromToday(b.date);
      return diff >= 0 && diff <= 3;
    })
    .sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      return cmp !== 0 ? cmp : (a.appointmentTime || '').localeCompare(b.appointmentTime || '');
    });

  const unpaidBookings = bookings
    .filter((b) => getRemainingAmount(b) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const handleToggleBrowserNotifications = async () => {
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
          settings.hallName,
          'تم تفعيل تنبيهات الجهاز للمواعيد القادمة.'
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
          settings.hallName,
          'تم تفعيل تنبيهات الجهاز للمواعيد القادمة.'
        );
      }
    } else {
      onUpdateSettings({ ...settings, browserNotificationsEnabled: false });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-drawer-title"
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-r border-[#D4AF37]/25 bg-[#0A0F1D]/95 shadow-2xl backdrop-blur-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-[#E5C158]" aria-hidden="true" />
            <div>
              <h2
                id="alerts-drawer-title"
                className="text-base font-bold text-[#F8FAFC]"
              >
                مركز التنبيهات والمواعيد
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                تذكيرات المواعيد القريبة والذمم المالية
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق مركز التنبيهات"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Device Sound & Notification Controls */}
        <div className="space-y-2.5 border-b border-white/[0.08] bg-[#070B14]/70 px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  soundAlertsEnabled: !settings.soundAlertsEnabled,
                })
              }
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                settings.soundAlertsEnabled
                  ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#E5C158]'
                  : 'border-white/[0.1] bg-white/[0.03] text-[#94A3B8]'
              }`}
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                الصوت: {settings.soundAlertsEnabled ? 'مفعل' : 'متوقف'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleBrowserNotifications}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                settings.browserNotificationsEnabled &&
                notifPermission === 'granted'
                  ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-white/[0.1] bg-white/[0.03] text-[#CBD5E1]'
              }`}
            >
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {notifPermission === 'denied'
                  ? 'الإشعارات محظورة'
                  : settings.browserNotificationsEnabled &&
                    notifPermission === 'granted'
                  ? 'إشعارات الجهاز مفعلة'
                  : 'تفعيل إشعارات الجهاز'}
              </span>
            </button>

            <button
              type="button"
              onClick={playChimeAlert}
              className="min-h-[36px] rounded-lg border border-white/[0.1] px-2.5 text-xs text-[#CBD5E1] hover:bg-white/[0.05]"
            >
              تجربة النغمة
            </button>
          </div>
        </div>

        {/* Scrollable Alerts Feed */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {/* Upcoming Events: Today / Tomorrow / 3 Days */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <CalendarClock
                className="h-4 w-4 text-[#E5C158]"
                aria-hidden="true"
              />
              <h3 className="text-xs font-bold text-[#E5C158]">
                مواعيد خلال 3 أيام ({upcomingThreeDays.length})
              </h3>
            </div>

            {upcomingThreeDays.length === 0 ? (
              <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 text-center text-xs text-[#94A3B8]">
                لا توجد مواعيد مجدولة خلال الأيام الثلاثة القادمة.
              </p>
            ) : (
              <div className="space-y-3">
                {upcomingThreeDays.map((booking) => {
                  const diff = getDayDifferenceFromToday(booking.date);
                  const relLabel = getRelativeDayLabel(booking.date);
                  const remaining = getRemainingAmount(booking);
                  const waUrl = `https://wa.me/${sanitizePhoneForWhatsApp(
                    booking.phone
                  )}?text=${encodeURIComponent(
                    buildCustomerWhatsAppMessage(booking, settings)
                  )}`;

                  return (
                    <div
                      key={booking.id}
                      className="rounded-xl border border-[#D4AF37]/25 bg-[#131C31]/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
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
                            <span className="text-[#475569]">·</span>
                            <span className="text-sm font-bold text-[#F8FAFC]">
                              {booking.customerName}
                            </span>
                            {booking.appointmentTime && (
                              <span dir="ltr" className="font-mono text-xs font-semibold text-[#F3E5AB]">
                                ({booking.appointmentTime})
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[#94A3B8] tabular-nums">
                            {formatShortNumericDate(booking.date)} ·{' '}
                            {booking.serviceType ? `${booking.serviceType} · ` : ''}
                            {getPeriodLabel(booking.period)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between text-xs">
                        {remaining > 0 ? (
                          <span className="font-semibold text-[#F59E0B] tabular-nums">
                            متبقي: {formatCurrency(remaining, settings.currency)}
                          </span>
                        ) : (
                          <span className="font-semibold text-[#10B981]">
                            مدفوع بالكامل
                          </span>
                        )}

                        <div className="flex items-center gap-1.5">
                          {remaining > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onAddPayment(booking);
                              }}
                              className="rounded-md border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-1 text-[11px] font-semibold text-[#F59E0B] hover:bg-[#F59E0B]/20"
                            >
                              + دفعة
                            </button>
                          )}
                          <a
                            href={`tel:${sanitizePhoneForLink(booking.phone)}`}
                            aria-label={`اتصال بـ ${booking.customerName}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] text-[#CBD5E1] hover:text-white"
                          >
                            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`واتساب ${booking.customerName}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#10B981]/30 text-[#10B981] hover:bg-[#10B981]/15"
                          >
                            <MessageCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onPrintReceipt(booking);
                            }}
                            aria-label={`طباعة وصل ${booking.customerName}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] text-[#CBD5E1] hover:text-white"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unpaid Balances Alerts */}
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Wallet className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
              <h3 className="text-xs font-bold text-[#F59E0B]">
                تنبيهات المبالغ المتبقية ({unpaidBookings.length})
              </h3>
            </div>

            {unpaidBookings.length === 0 ? (
              <p className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 text-center text-xs text-[#10B981]">
                جميع المواعيد مدفوعة بالكامل.
              </p>
            ) : (
              <div className="space-y-2.5">
                {unpaidBookings.map((booking) => {
                  const remaining = getRemainingAmount(booking);
                  return (
                    <div
                      key={booking.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#131C31]/50 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#F8FAFC]">
                          {booking.customerName}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                          {formatShortNumericDate(booking.date)} · باقي{' '}
                          <span className="font-semibold text-[#F59E0B]">
                            {formatCurrency(remaining, settings.currency)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onAddPayment(booking);
                        }}
                        className="shrink-0 rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#F59E0B] hover:bg-[#F59E0B]/20"
                      >
                        + إضافة دفعة
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
