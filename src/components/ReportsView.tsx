import { useMemo } from 'react';
import {
  Download,
  MessageCircle,
  Phone,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Booking, BookingPeriod, HallSettings } from '../types/booking';
import {
  buildCustomerWhatsAppMessage,
  exportBookingsToCSV,
  formatArabicMonthYear,
  formatCurrency,
  formatNumber,
  formatShortNumericDate,
  getPeriodLabel,
  getRemainingAmount,
  sanitizePhoneForLink,
  sanitizePhoneForWhatsApp,
} from '../utils/formatters';

interface ReportsViewProps {
  bookings: Booking[];
  settings: HallSettings;
  onAddPayment: (booking: Booking) => void;
}

export function ReportsView({
  bookings,
  settings,
  onAddPayment,
}: ReportsViewProps) {
  const summary = useMemo(() => {
    const totalValue = bookings.reduce((s, b) => s + b.totalAmount, 0);
    const totalPaid = bookings.reduce((s, b) => s + b.paidAmount, 0);
    const totalRemaining = bookings.reduce(
      (s, b) => s + getRemainingAmount(b),
      0
    );
    const totalGuests = bookings.reduce((s, b) => s + b.guestsCount, 0);
    const avgGuests = bookings.length
      ? Math.round(totalGuests / bookings.length)
      : 0;
    const avgValue = bookings.length
      ? Math.round(totalValue / bookings.length)
      : 0;
    const collectionPct =
      totalValue > 0 ? Math.round((totalPaid / totalValue) * 100) : 0;

    return {
      totalValue,
      totalPaid,
      totalRemaining,
      totalGuests,
      avgGuests,
      avgValue,
      collectionPct,
    };
  }, [bookings]);

  const monthlyStats = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        count: number;
        total: number;
        paid: number;
        remaining: number;
      }
    >();

    for (const b of bookings) {
      const monthKey = b.date.slice(0, 7);
      const curr = map.get(monthKey) ?? {
        monthKey,
        count: 0,
        total: 0,
        paid: 0,
        remaining: 0,
      };
      curr.count += 1;
      curr.total += b.totalAmount;
      curr.paid += b.paidAmount;
      curr.remaining += getRemainingAmount(b);
      map.set(monthKey, curr);
    }

    return Array.from(map.values()).sort((a, b) =>
      b.monthKey.localeCompare(a.monthKey)
    );
  }, [bookings]);

  const maxMonthlyTotal = useMemo(
    () => Math.max(1, ...monthlyStats.map((m) => m.total)),
    [monthlyStats]
  );

  const periodStats = useMemo(() => {
    const periods: BookingPeriod[] = [
      'full_day',
      'half_day_evening',
      'half_day_morning',
    ];
    return periods.map((period) => {
      const list = bookings.filter((b) => b.period === period);
      const revenue = list.reduce((s, b) => s + b.totalAmount, 0);
      const guests = list.reduce((s, b) => s + b.guestsCount, 0);
      return {
        period,
        label: getPeriodLabel(period),
        count: list.length,
        revenue,
        avgGuests: list.length ? Math.round(guests / list.length) : 0,
      };
    });
  }, [bookings]);

  const unpaidBookings = useMemo(
    () =>
      bookings
        .filter((b) => getRemainingAmount(b) > 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [bookings]
  );

  return (
    <section aria-label="التقارير والتحليلات المالية" className="space-y-6">
      {/* Top Executive Summary Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl luxury-glass p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#F8FAFC]">
              التقرير المالي والأداء التشغيلي
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#94A3B8]">
            تحليل فوري للإيرادات التعاقدية، نسب التحصيل، وتوزيع الفترات والذمم المالية.
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportBookingsToCSV(bookings, settings)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-white/[0.08] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
          <span>تصدير التقرير إلى Excel</span>
        </button>
      </div>

      {/* 4 Financial Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">إجمالي قيمة العقود</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums">
            {formatCurrency(summary.totalValue, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            متوسط قيمة الحجز: {formatCurrency(summary.avgValue, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">نسبة التحصيل الفعلية</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#10B981] tabular-nums">
            {summary.collectionPct}%
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            محصل: {formatCurrency(summary.totalPaid, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">إجمالي الذمم غير المحصلة</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#F59E0B] tabular-nums">
            {formatCurrency(summary.totalRemaining, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            موزعة على {formatNumber(unpaidBookings.length)} حجز
          </p>
        </div>

        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">متوسط عدد الضيوف</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#E5C158] tabular-nums">
            {formatNumber(summary.avgGuests)} ضيف
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            إجمالي الضيوف: {formatNumber(summary.totalGuests)}
          </p>
        </div>
      </div>

      {/* Monthly Breakdown + Period Distribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl luxury-glass p-5 lg:col-span-2">
          <h3 className="border-b border-white/[0.07] pb-3 text-sm font-bold text-[#F8FAFC]">
            الإيرادات حسب الشهر
          </h3>

          {monthlyStats.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#64748B]">
              لا توجد بيانات مالية لعرضها بعد.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {monthlyStats.map((m) => {
                const paidPct = Math.round((m.paid / maxMonthlyTotal) * 100);
                const remPct = Math.round((m.remaining / maxMonthlyTotal) * 100);
                return (
                  <div key={m.monthKey} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#F8FAFC]">
                          {formatArabicMonthYear(m.monthKey)}
                        </span>
                        <span className="text-[#64748B] tabular-nums">
                          · {formatNumber(m.count)} حجز
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono tabular-nums">
                        <span className="text-[#10B981]">
                          مدفوع: {formatCurrency(m.paid, settings.currency)}
                        </span>
                        {m.remaining > 0 && (
                          <span className="text-[#F59E0B]">
                            متبقي: {formatCurrency(m.remaining, settings.currency)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        className="h-full bg-[#10B981]"
                        style={{ width: `${paidPct}%` }}
                      />
                      <div
                        className="h-full bg-[#F59E0B]/80"
                        style={{ width: `${remPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl luxury-glass p-5">
          <h3 className="border-b border-white/[0.07] pb-3 text-sm font-bold text-[#F8FAFC]">
            توزيع أنواع الحجز
          </h3>
          <div className="mt-4 divide-y divide-white/[0.06]">
            {periodStats.map((p) => {
              const share = bookings.length
                ? Math.round((p.count / bookings.length) * 100)
                : 0;
              return (
                <div key={p.period} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-[#F8FAFC]">{p.label}</span>
                    <span className="font-mono text-xs font-semibold text-[#E5C158] tabular-nums">
                      {formatNumber(p.count)} ({share}%)
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs text-[#94A3B8] tabular-nums">
                    <span>متوسط {formatNumber(p.avgGuests)} ضيف</span>
                    <span className="font-mono text-[#CBD5E1]">
                      {formatCurrency(p.revenue, settings.currency)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Outstanding Balances Ledger */}
      <div className="rounded-xl luxury-glass">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <h3 className="text-sm font-bold text-[#F8FAFC]">
            سجل الذمم المالية المستحقة ({unpaidBookings.length})
          </h3>
          <span className="font-mono text-xs font-semibold text-[#F59E0B] tabular-nums">
            الإجمالي: {formatCurrency(summary.totalRemaining, settings.currency)}
          </span>
        </div>

        {unpaidBookings.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#10B981]">
            ممتاز! جميع الحجوزات الحالية مسددة بالكامل.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {unpaidBookings.map((booking) => {
              const remaining = getRemainingAmount(booking);
              const waUrl = `https://wa.me/${sanitizePhoneForWhatsApp(
                booking.phone
              )}?text=${encodeURIComponent(
                buildCustomerWhatsAppMessage(booking, settings)
              )}`;

              return (
                <div
                  key={booking.id}
                  className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#F8FAFC]">
                        {booking.customerName}
                      </span>
                      <span aria-hidden="true" className="text-[#475569]">
                        ·
                      </span>
                      <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                        {formatShortNumericDate(booking.date)}
                      </span>
                      <span aria-hidden="true" className="text-[#475569]">
                        ·
                      </span>
                      <span className="text-xs text-[#94A3B8]">
                        {getPeriodLabel(booking.period)}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-xs text-[#F59E0B] tabular-nums">
                      المتبقي: {formatCurrency(remaining, settings.currency)}{' '}
                      <span className="text-[#64748B]">
                        (من أصل {formatCurrency(booking.totalAmount, settings.currency)})
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAddPayment(booking)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 text-xs font-semibold text-[#F59E0B] hover:bg-[#F59E0B]/20 whitespace-nowrap"
                    >
                      <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>+ إضافة دفعة</span>
                    </button>

                    <a
                      href={`tel:${sanitizePhoneForLink(booking.phone)}`}
                      aria-label={`اتصال بـ ${booking.customerName}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#CBD5E1] hover:text-white"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </a>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`تذكير واتساب ${booking.customerName}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#10B981]/25 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
