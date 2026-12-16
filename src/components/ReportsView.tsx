import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Download,
  MessageCircle,
  Phone,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { computeFinancialReports } from '../services/financeService';
import { Booking, HallSettings } from '../types/booking';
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
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    for (const b of bookings) {
      if (b.date?.length >= 4) set.add(b.date.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bookings]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const b of bookings) {
      if (b.date?.length >= 7) {
        if (selectedYear === 'all' || b.date.startsWith(selectedYear)) {
          set.add(b.date.slice(0, 7));
        }
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [bookings, selectedYear]);

  const report = useMemo(
    () =>
      computeFinancialReports(bookings, {
        year: selectedYear !== 'all' ? selectedYear : undefined,
        month: selectedMonth !== 'all' ? selectedMonth : undefined,
      }),
    [bookings, selectedYear, selectedMonth]
  );

  const filteredBookings = useMemo(
    () =>
      bookings.filter((b) => {
        if (selectedYear !== 'all' && !b.date.startsWith(selectedYear)) return false;
        if (selectedMonth !== 'all' && !b.date.startsWith(selectedMonth)) return false;
        return true;
      }),
    [bookings, selectedYear, selectedMonth]
  );

  const maxMonthlyTotal = useMemo(
    () => Math.max(1, ...report.monthlyBreakdown.map((m) => m.total)),
    [report.monthlyBreakdown]
  );

  const unpaidBookings = useMemo(
    () =>
      filteredBookings
        .filter((b) => getRemainingAmount(b) > 0)
        .sort((a, b) => a.date.localeCompare(b.date)),
    [filteredBookings]
  );

  return (
    <section aria-label="التقارير والتحليلات المالية" className="space-y-6">
      {/* Top Executive Summary Header + Period Filters */}
      <div className="flex flex-col justify-between gap-4 rounded-xl luxury-glass p-5 lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#F8FAFC]">
              التقرير المالي اليومي والشهري والسنوي
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#94A3B8]">
            حسابات دقيقة مرتبطة مباشرة بسجل الدفعات والتسويات (دون تقريبات عائمة).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(e.target.value);
              setSelectedMonth('all');
            }}
            aria-label="تصفية حسب السنة"
            className="min-h-[38px] rounded-lg border border-white/[0.1] bg-[#070B14]/80 px-3 text-xs font-semibold text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="all">كل السنوات</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                سنة {y}
              </option>
            ))}
          </select>

          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="تصفية حسب الشهر"
            className="min-h-[38px] rounded-lg border border-white/[0.1] bg-[#070B14]/80 px-3 text-xs font-semibold text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
          >
            <option value="all">كل الأشهر</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatArabicMonthYear(m)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => exportBookingsToCSV(filteredBookings, settings)}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-[#F8FAFC] transition-colors hover:bg-white/[0.08] whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
            <span>تصدير Excel</span>
          </button>
        </div>
      </div>

      {report.discrepancyCount > 0 && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/45 bg-[#F59E0B]/12 px-4 py-3 text-xs text-[#FDE68A]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
          <span>
            تم رصد {formatNumber(report.discrepancyCount)} موعد يحتوي على فرق بين الرصيد
            المسجل ومجموع الدفعات التفصيلية (من بيانات مرحلة سابقة). راجع سجل التدقيق أو
            افتح نافذة الدفعات للموعد المعني.
          </span>
        </div>
      )}

      {/* 4 Financial Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">إجمالي قيمة المواعيد</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#F8FAFC] tabular-nums">
            {formatCurrency(report.totalContractValue, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            متوسط الموعد: {formatCurrency(report.avgContractValue, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">نسبة التحصيل الفعلية</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#10B981] tabular-nums">
            {report.collectionPct}%
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            محصل: {formatCurrency(report.totalPaidFromBookings, settings.currency)}
          </p>
        </div>

        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">إجمالي المستحقات غير المحصلة</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#F59E0B] tabular-nums">
            {formatCurrency(report.totalRemaining, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            موزعة على {formatNumber(report.unpaidCount)} موعد
          </p>
        </div>

        <div className="rounded-xl luxury-glass p-4">
          <p className="text-xs text-[#94A3B8]">إجمالي المستفيدين / الأشخاص</p>
          <p className="mt-2 font-mono text-xl font-semibold text-[#E5C158] tabular-nums">
            {formatNumber(report.totalGuests)} شخص
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            المتوسط لكل موعد: {formatNumber(report.avgGuests)}
          </p>
        </div>
      </div>

      {/* Monthly Breakdown + Period Distribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl luxury-glass p-5 lg:col-span-2">
          <h3 className="border-b border-white/[0.07] pb-3 text-sm font-bold text-[#F8FAFC]">
            الإيرادات حسب الشهر
          </h3>

          {report.monthlyBreakdown.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#64748B]">
              لا توجد بيانات مالية لعرضها ضمن النطاق المحدد.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {report.monthlyBreakdown.map((m) => {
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
                          · {formatNumber(m.count)} موعد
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

        <div className="space-y-6">
          <div className="rounded-xl luxury-glass p-5">
            <h3 className="border-b border-white/[0.07] pb-3 text-sm font-bold text-[#F8FAFC]">
              توزيع الفترات الزمنية
            </h3>
            <div className="mt-4 divide-y divide-white/[0.06]">
              {report.periodBreakdown.map((p) => {
                const share = report.bookingCount
                  ? Math.round((p.count / report.bookingCount) * 100)
                  : 0;
                return (
                  <div key={p.period} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-[#F8FAFC]">
                        {getPeriodLabel(p.period)}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#E5C158] tabular-nums">
                        {formatNumber(p.count)} ({share}%)
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-[#94A3B8] tabular-nums">
                      <span>متوسط {formatNumber(p.avgGuests)} فرد</span>
                      <span className="font-mono text-[#CBD5E1]">
                        {formatCurrency(p.revenue, settings.currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {report.yearlyBreakdown.length > 0 && (
            <div className="rounded-xl luxury-glass p-5">
              <h3 className="border-b border-white/[0.07] pb-3 text-sm font-bold text-[#F8FAFC]">
                الملخص السنوي
              </h3>
              <div className="mt-3 divide-y divide-white/[0.06]">
                {report.yearlyBreakdown.map((y) => (
                  <div key={y.yearKey} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#F8FAFC]">{y.yearKey}</span>
                      <span className="mr-2 text-[#64748B]">({y.count} موعد)</span>
                    </div>
                    <span className="font-mono font-semibold text-[#10B981] tabular-nums">
                      {formatCurrency(y.paid, settings.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Daily Collections Ledger */}
      {report.dailyCollections.length > 0 && (
        <div className="rounded-xl luxury-glass">
          <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#F8FAFC]">
                التحصيل النقدي اليومي حسب تاريخ الدفع
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold text-[#10B981] tabular-nums">
              {formatCurrency(report.totalLedgerCollected, settings.currency)}
            </span>
          </div>
          <div className="max-h-56 divide-y divide-white/[0.06] overflow-y-auto">
            {report.dailyCollections.map((d) => (
              <div
                key={d.date}
                className="flex items-center justify-between px-5 py-2.5 text-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-[#F8FAFC] tabular-nums">
                    {formatShortNumericDate(d.date)}
                  </span>
                  <span className="text-[#94A3B8]">
                    {formatNumber(d.paymentsCount)} عملية دفع
                  </span>
                </div>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    d.collected >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                  }`}
                >
                  {formatCurrency(d.collected, settings.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Outstanding Balances Ledger */}
      <div className="rounded-xl luxury-glass">
        <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <h3 className="text-sm font-bold text-[#F8FAFC]">
            سجل الذمم المالية المستحقة ({unpaidBookings.length})
          </h3>
          <span className="font-mono text-xs font-semibold text-[#F59E0B] tabular-nums">
            الإجمالي: {formatCurrency(report.totalRemaining, settings.currency)}
          </span>
        </div>

        {unpaidBookings.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#10B981]">
            ممتاز! جميع المواعيد في هذا النطاق مسددة بالكامل.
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
