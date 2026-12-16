import { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Clock,
  Download,
  Edit3,
  MessageCircle,
  Phone,
  Printer,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { AppointmentStatus, Booking, FilterType, HallSettings } from '../types/booking';
import {
  buildCustomerWhatsAppMessage,
  exportBookingsToCSV,
  formatArabicDate,
  formatCurrency,
  formatNumber,
  formatShortNumericDate,
  getDayDifferenceFromToday,
  getPeriodLabel,
  getRelativeDayLabel,
  getRemainingAmount,
  getStatusLabel,
  sanitizePhoneForLink,
  sanitizePhoneForWhatsApp,
} from '../utils/formatters';

interface BookingsViewProps {
  bookings: Booking[];
  settings: HallSettings;
  filter: FilterType;
  searchQuery: string;
  onResetFilters: () => void;
  onNewBooking: () => void;
  onEditBooking: (booking: Booking) => void;
  onDeleteBooking: (id: string) => void;
  onAddPayment: (booking: Booking) => void;
  onPrintReceipt: (booking: Booking) => void;
  onLoadSampleData?: () => void;
}

type SortOption = 'date_asc' | 'date_desc' | 'remaining_desc';

export function BookingsView({
  bookings,
  settings,
  filter,
  searchQuery,
  onResetFilters,
  onNewBooking,
  onEditBooking,
  onDeleteBooking,
  onAddPayment,
  onPrintReceipt,
  onLoadSampleData,
}: BookingsViewProps) {
  const [sortBy, setSortBy] = useState<SortOption>('date_asc');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bookings.filter((b) => {
      if (filter === 'upcoming' && getDayDifferenceFromToday(b.date) < 0)
        return false;
      if (filter === 'full_day' && b.period !== 'full_day') return false;
      if (filter === 'half_day' && b.period === 'full_day') return false;
      if (filter === 'unpaid' && getRemainingAmount(b) <= 0) return false;

      if (!q) return true;
      return (
        b.customerName.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.receiptNumber.toLowerCase().includes(q) ||
        (b.serviceType && b.serviceType.toLowerCase().includes(q)) ||
        (b.appointmentTime && b.appointmentTime.toLowerCase().includes(q)) ||
        (b.notes && b.notes.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'date_asc') {
        const cmp = a.date.localeCompare(b.date);
        return cmp !== 0 ? cmp : (a.appointmentTime || '').localeCompare(b.appointmentTime || '');
      }
      if (sortBy === 'date_desc') {
        const cmp = b.date.localeCompare(a.date);
        return cmp !== 0 ? cmp : (b.appointmentTime || '').localeCompare(a.appointmentTime || '');
      }
      return getRemainingAmount(b) - getRemainingAmount(a);
    });
  }, [bookings, filter, searchQuery, sortBy]);

  const getStatusBadgeClass = (status?: AppointmentStatus) => {
    switch (status) {
      case 'pending':
        return 'border-[#F59E0B]/35 bg-[#F59E0B]/12 text-[#FCD34D]';
      case 'completed':
        return 'border-[#10B981]/35 bg-[#10B981]/12 text-[#34D399]';
      case 'cancelled':
        return 'border-[#EF4444]/35 bg-[#EF4444]/12 text-[#FCA5A5]';
      case 'confirmed':
      default:
        return 'border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#E5C158]';
    }
  };

  return (
    <section aria-label="سجل المواعيد والحجوزات" className="space-y-4">
      {/* Compact List Header: Count, Sort & Excel Export */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <p className="text-xs font-semibold text-[#94A3B8] tabular-nums">
          عرض {formatNumber(filteredBookings.length)} من أصل{' '}
          {formatNumber(bookings.length)} موعد
        </p>

        <div className="flex items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="ترتيب المواعيد"
            className="luxury-glass min-h-[38px] rounded-xl px-3 text-xs font-medium text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="date_asc">ترتيب: الأقرب تاريخاً</option>
            <option value="date_desc">ترتيب: الأحدث تاريخاً</option>
            <option value="remaining_desc">ترتيب: الأعلى مبلغاً متبقياً</option>
          </select>

          <button
            type="button"
            onClick={() => exportBookingsToCSV(filteredBookings, settings)}
            title="تصدير القائمة الحالية إلى Excel"
            className="luxury-glass inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-[#CBD5E1] transition-colors hover:border-[#D4AF37]/45 hover:text-white whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-[#E5C158]" aria-hidden="true" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {filteredBookings.length === 0 ? (
        <div className="luxury-glass flex flex-col items-center justify-center rounded-2xl px-6 py-14 text-center">
          <CalendarPlus className="h-10 w-10 text-[#64748B]" aria-hidden="true" />
          <h3 className="mt-4 text-base font-semibold text-[#F8FAFC]">
            لا توجد مواعيد مطابقة للعرض
          </h3>
          <p className="mt-1 max-w-md text-sm text-[#94A3B8]">
            {bookings.length === 0
              ? 'ابدأ بإضافة أول موعد لتنظيم جدول العمل والعملاء والدفعات المالية.'
              : 'جرّب تغيير فلتر البحث أو مسح نص البحث لعرض بقية المواعيد.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {filter !== 'all' || searchQuery ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="min-h-[40px] rounded-xl border border-white/[0.12] px-4 py-2 text-xs font-semibold text-[#F8FAFC] hover:bg-white/[0.04]"
              >
                عرض كل المواعيد
              </button>
            ) : null}
            <button
              type="button"
              onClick={onNewBooking}
              className="luxury-gold-btn min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold"
            >
              + إضافة موعد جديد
            </button>
            {bookings.length === 0 && onLoadSampleData && (
              <button
                type="button"
                onClick={onLoadSampleData}
                className="min-h-[40px] rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] transition-colors hover:bg-[#D4AF37]/20"
              >
                تحميل بيانات تجريبية للمعاينة
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Editorial Data Table */}
          <div className="luxury-glass hidden overflow-x-auto rounded-2xl lg:block">
            <table className="w-full border-collapse text-right">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-semibold text-[#94A3B8]">
                  <th className="px-4 py-3.5">العميل والخدمة</th>
                  <th className="px-4 py-3.5">التاريخ والوقت</th>
                  <th className="px-4 py-3.5">الأشخاص</th>
                  <th className="px-4 py-3.5">المبلغ الكامل</th>
                  <th className="px-4 py-3.5">المدفوع</th>
                  <th className="px-4 py-3.5">الباقي والدفع</th>
                  <th className="px-4 py-3.5">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {filteredBookings.map((booking) => {
                  const remaining = getRemainingAmount(booking);
                  const relLabel = getRelativeDayLabel(booking.date);
                  const diff = getDayDifferenceFromToday(booking.date);
                  const paidPct =
                    booking.totalAmount > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (booking.paidAmount / booking.totalAmount) * 100
                          )
                        )
                      : 0;
                  const waCustomerUrl = `https://wa.me/${sanitizePhoneForWhatsApp(
                    booking.phone
                  )}?text=${encodeURIComponent(
                    buildCustomerWhatsAppMessage(booking, settings)
                  )}`;

                  return (
                    <tr
                      key={booking.id}
                      className="transition-colors hover:bg-white/[0.02]"
                    >
                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#F8FAFC]">
                            {booking.customerName}
                          </span>
                          {booking.status && booking.status !== 'confirmed' && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                                booking.status
                              )}`}
                            >
                              {getStatusLabel(booking.status)}
                            </span>
                          )}
                        </div>
                        {booking.serviceType && (
                          <div className="mt-1 text-xs font-medium text-[#E5C158]/90">
                            {booking.serviceType}
                          </div>
                        )}
                        <div className="mt-1 flex items-center gap-2 text-xs text-[#94A3B8]">
                          <span dir="ltr" className="font-mono tabular-nums">
                            {booking.phone}
                          </span>
                          <span aria-hidden="true" className="text-[#475569]">
                            ·
                          </span>
                          <span className="font-mono text-[#64748B]">
                            {booking.receiptNumber}
                          </span>
                        </div>
                        {booking.notes && (
                          <p
                            className="mt-1.5 max-w-xs truncate text-xs text-[#94A3B8]/80"
                            title={booking.notes}
                          >
                            {booking.notes}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-medium text-[#F8FAFC] tabular-nums">
                            {formatShortNumericDate(booking.date)}
                          </span>
                          {relLabel && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                diff === 0
                                  ? 'bg-[#EF4444]/15 text-[#FCA5A5]'
                                  : diff > 0 && diff <= 3
                                  ? 'bg-[#D4AF37]/15 text-[#F3E5AB]'
                                  : 'bg-white/[0.05] text-[#94A3B8]'
                              }`}
                            >
                              {relLabel}
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {booking.appointmentTime && (
                            <span
                              dir="ltr"
                              className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#F3E5AB] tabular-nums"
                            >
                              {booking.appointmentTime}
                            </span>
                          )}
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              booking.period === 'full_day'
                                ? 'border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#E5C158]'
                                : 'border-white/[0.1] bg-white/[0.04] text-[#CBD5E1]'
                            }`}
                          >
                            {getPeriodLabel(booking.period)}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top font-mono text-sm text-[#CBD5E1] tabular-nums">
                        {formatNumber(booking.guestsCount)}
                      </td>

                      <td className="px-4 py-4 align-top font-mono text-sm text-[#F8FAFC] tabular-nums whitespace-nowrap">
                        {formatCurrency(booking.totalAmount, settings.currency)}
                      </td>

                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        <span className="block font-mono text-sm text-[#10B981] tabular-nums">
                          {formatCurrency(booking.paidAmount, settings.currency)}
                        </span>
                        <div className="mt-1.5 h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full bg-[#10B981]"
                            style={{ width: `${paidPct}%` }}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top whitespace-nowrap">
                        {remaining > 0 ? (
                          <div className="space-y-1.5">
                            <span className="block font-mono text-sm font-semibold text-[#F59E0B] tabular-nums">
                              {formatCurrency(remaining, settings.currency)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="rounded-full border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-2 py-0.5 text-[10px] font-semibold text-[#F59E0B]">
                                متبقي دفعة
                              </span>
                              <button
                                type="button"
                                onClick={() => onAddPayment(booking)}
                                className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#F3E5AB] transition-colors hover:bg-[#D4AF37]/25 whitespace-nowrap"
                              >
                                <Wallet className="h-3 w-3" aria-hidden="true" />
                                <span>+ دفعة</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="inline-block rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-0.5 text-xs font-semibold text-[#10B981]">
                            مدفوع بالكامل
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={`tel:${sanitizePhoneForLink(booking.phone)}`}
                            title="اتصال بالعميل"
                            aria-label={`اتصال بـ ${booking.customerName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#CBD5E1] transition-colors hover:border-white/20 hover:text-white"
                          >
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          </a>

                          <a
                            href={waCustomerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="تذكير واتساب للعميل"
                            aria-label={`إرسال تذكير واتساب إلى ${booking.customerName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#10B981]/25 bg-[#10B981]/10 text-[#10B981] transition-colors hover:bg-[#10B981]/20"
                          >
                            <MessageCircle className="h-4 w-4" aria-hidden="true" />
                          </a>

                          <button
                            type="button"
                            onClick={() => onPrintReceipt(booking)}
                            title="طباعة وصل الموعد"
                            aria-label={`طباعة وصل موعد ${booking.customerName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#CBD5E1] transition-colors hover:border-white/20 hover:text-white"
                          >
                            <Printer className="h-4 w-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onEditBooking(booking)}
                            title="تعديل الموعد"
                            aria-label={`تعديل موعد ${booking.customerName}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#CBD5E1] transition-colors hover:border-white/20 hover:text-white"
                          >
                            <Edit3 className="h-4 w-4" aria-hidden="true" />
                          </button>

                          {confirmDeleteId === booking.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteBooking(booking.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="h-9 rounded-lg bg-[#EF4444] px-2.5 text-xs font-semibold text-white hover:bg-[#DC2626] whitespace-nowrap"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-9 rounded-lg border border-white/[0.1] px-2 text-xs text-[#94A3B8] hover:text-white"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(booking.id)}
                              title="حذف الحجز"
                              aria-label={`حذف حجز ${booking.customerName}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#94A3B8] transition-colors hover:border-[#EF4444]/40 hover:text-[#EF4444]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet VIP Invitation-Ticket Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:hidden">
            {filteredBookings.map((booking) => {
              const remaining = getRemainingAmount(booking);
              const relLabel = getRelativeDayLabel(booking.date);
              const diff = getDayDifferenceFromToday(booking.date);
              const waCustomerUrl = `https://wa.me/${sanitizePhoneForWhatsApp(
                booking.phone
              )}?text=${encodeURIComponent(
                buildCustomerWhatsAppMessage(booking, settings)
              )}`;

              return (
                <article
                  key={booking.id}
                  className="luxury-glass luxury-glass-hover relative overflow-hidden rounded-2xl"
                >
                  {/* Top Gold Hairline Crown */}
                  <div
                    aria-hidden="true"
                    className="h-[2px] w-full bg-gradient-to-l from-[#D4AF37]/70 via-[#F3E5AB]/80 to-[#D4AF37]/30"
                  />

                  <div className="p-4">
                    {/* Ticket Header: Customer Name + Contact Quick Icons */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#E5C158]">
                            {booking.receiptNumber}
                          </span>
                          {relLabel && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                diff === 0
                                  ? 'bg-[#EF4444]/20 text-[#FCA5A5]'
                                  : diff > 0 && diff <= 3
                                  ? 'bg-[#D4AF37]/20 text-[#F3E5AB]'
                                  : 'bg-white/[0.06] text-[#CBD5E1]'
                              }`}
                            >
                              {relLabel}
                            </span>
                          )}
                          {booking.status && booking.status !== 'confirmed' && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getStatusBadgeClass(
                                booking.status
                              )}`}
                            >
                              {getStatusLabel(booking.status)}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 truncate text-base font-bold text-[#F8FAFC]">
                          {booking.customerName}
                        </h3>
                        {booking.serviceType && (
                          <p className="mt-0.5 truncate text-xs font-medium text-[#E5C158]">
                            {booking.serviceType}
                          </p>
                        )}
                        <p
                          dir="ltr"
                          className="mt-0.5 text-right font-mono text-xs text-[#94A3B8] tabular-nums"
                        >
                          {booking.phone}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <a
                          href={`tel:${sanitizePhoneForLink(booking.phone)}`}
                          aria-label={`اتصال بـ ${booking.customerName}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.12] bg-white/[0.04] text-[#F8FAFC] hover:border-[#D4AF37]/40"
                        >
                          <Phone className="h-4 w-4" aria-hidden="true" />
                        </a>
                        <a
                          href={waCustomerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`واتساب ${booking.customerName}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#10B981]/30 bg-[#10B981]/15 text-[#10B981]"
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" />
                        </a>
                      </div>
                    </div>

                    {/* Appointment Details Badges */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-[#070B14]/60 px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1]">
                        <Calendar className="h-3 w-3 text-[#E5C158]" aria-hidden="true" />
                        <span>{formatArabicDate(booking.date)}</span>
                      </span>

                      {booking.appointmentTime && (
                        <span
                          dir="ltr"
                          className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/35 bg-[#D4AF37]/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#F3E5AB] tabular-nums"
                        >
                          <Clock className="h-3 w-3 text-[#E5C158]" aria-hidden="true" />
                          <span>{booking.appointmentTime}</span>
                        </span>
                      )}

                      <span
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                          booking.period === 'full_day'
                            ? 'border-[#D4AF37]/35 bg-[#D4AF37]/12 text-[#F3E5AB]'
                            : 'border-white/[0.1] bg-white/[0.05] text-[#CBD5E1]'
                        }`}
                      >
                        {getPeriodLabel(booking.period)}
                      </span>

                      {booking.guestsCount > 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.1] bg-[#070B14]/60 px-2.5 py-1 text-[11px] text-[#CBD5E1] tabular-nums">
                          <Users className="h-3 w-3 text-[#94A3B8]" aria-hidden="true" />
                          <span>{formatNumber(booking.guestsCount)} أشخاص</span>
                        </span>
                      )}
                    </div>

                    {booking.notes && (
                      <p className="mt-2.5 text-xs leading-relaxed text-[#94A3B8]">
                        {booking.notes}
                      </p>
                    )}

                    {/* Perforated Ticket Divider */}
                    <div className="relative my-4 flex items-center">
                      <span
                        aria-hidden="true"
                        className="absolute -right-6 h-4 w-4 rounded-full border border-[#D4AF37]/25 bg-[#070B14]"
                      />
                      <div className="w-full border-t border-dashed border-[#D4AF37]/25" />
                      <span
                        aria-hidden="true"
                        className="absolute -left-6 h-4 w-4 rounded-full border border-[#D4AF37]/25 bg-[#070B14]"
                      />
                    </div>

                    {/* 3-Column Financial Strip */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.06] bg-[#070B14]/55 p-2.5 text-center">
                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          الكامل
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums">
                          {formatCurrency(booking.totalAmount, settings.currency)}
                        </span>
                      </div>
                      <div className="border-x border-white/[0.07]">
                        <span className="block text-[10px] text-[#94A3B8]">
                          المدفوع
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#10B981] tabular-nums">
                          {formatCurrency(booking.paidAmount, settings.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[#94A3B8]">
                          الباقي
                        </span>
                        <span
                          className={`font-mono text-xs font-bold tabular-nums ${
                            remaining > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]'
                          }`}
                        >
                          {remaining > 0
                            ? formatCurrency(remaining, settings.currency)
                            : 'مدفوع بالكامل'}
                        </span>
                      </div>
                    </div>

                    {/* Ticket Footer Action Buttons */}
                    <div className="mt-3.5 flex flex-wrap items-center gap-2">
                      {remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => onAddPayment(booking)}
                          className="luxury-gold-btn inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap"
                        >
                          <Wallet className="h-4 w-4" aria-hidden="true" />
                          <span>+ دفعة</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onPrintReceipt(booking)}
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 whitespace-nowrap"
                      >
                        <Printer className="h-4 w-4" aria-hidden="true" />
                        <span>طباعة وصل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditBooking(booking)}
                        aria-label={`تعديل ${booking.customerName}`}
                        className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#CBD5E1] hover:text-white"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      </button>

                      {confirmDeleteId === booking.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteBooking(booking.id);
                            setConfirmDeleteId(null);
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#EF4444] px-3 text-xs font-semibold text-white"
                        >
                          تأكيد الحذف
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(booking.id)}
                          aria-label={`حذف ${booking.customerName}`}
                          className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#94A3B8] hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
