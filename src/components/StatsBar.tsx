import {
  CalendarCheck,
  CalendarClock,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Booking } from '../types/booking';
import {
  formatCurrency,
  formatNumber,
  getDayDifferenceFromToday,
  getRemainingAmount,
} from '../utils/formatters';

interface StatsBarProps {
  bookings: Booking[];
  currency: string;
  onFilterUpcoming: () => void;
  onFilterUnpaid: () => void;
  onFilterAll: () => void;
}

export function StatsBar({
  bookings,
  currency,
  onFilterUpcoming,
  onFilterUnpaid,
  onFilterAll,
}: StatsBarProps) {
  const totalBookings = bookings.length;
  const fullDayCount = bookings.filter((b) => b.period === 'full_day').length;
  const halfDayCount = totalBookings - fullDayCount;

  const upcomingBookings = bookings.filter(
    (b) => getDayDifferenceFromToday(b.date) >= 0
  );
  const imminentCount = upcomingBookings.filter(
    (b) => getDayDifferenceFromToday(b.date) <= 3
  ).length;

  const totalContractValue = bookings.reduce((sum, b) => sum + b.totalAmount, 0);
  const paidRevenue = bookings.reduce((sum, b) => sum + b.paidAmount, 0);
  const remainingBalance = bookings.reduce(
    (sum, b) => sum + getRemainingAmount(b),
    0
  );
  const unpaidCount = bookings.filter(
    (b) => getRemainingAmount(b) > 0
  ).length;

  const collectionRate =
    totalContractValue > 0
      ? Math.round((paidRevenue / totalContractValue) * 100)
      : 0;

  return (
    <section
      aria-label="ملخص المؤشرات التنفيذية"
      className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
    >
      {/* Card 1: Total Bookings */}
      <button
        type="button"
        onClick={onFilterAll}
        className="luxury-glass luxury-glass-hover flex flex-col justify-between rounded-2xl p-3.5 text-right sm:p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#94A3B8] sm:text-xs">
            إجمالي المواعيد
          </span>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-[#CBD5E1]">
            <CalendarCheck className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>

        <p className="mt-2 font-mono text-2xl font-bold text-[#F8FAFC] tabular-nums sm:text-3xl">
          {formatNumber(totalBookings)}
        </p>

        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold tabular-nums sm:text-[11px]">
          <span className="rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2 py-0.5 text-[#E5C158]">
            {formatNumber(fullDayCount)} يوم كامل
          </span>
          <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[#CBD5E1]">
            {formatNumber(halfDayCount)} فترات محددة
          </span>
        </div>
      </button>

      {/* Card 2: Upcoming Appointments */}
      <button
        type="button"
        onClick={onFilterUpcoming}
        className="luxury-glass luxury-glass-hover flex flex-col justify-between rounded-2xl p-3.5 text-right sm:p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#94A3B8] sm:text-xs">
            المواعيد القادمة
          </span>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#E5C158]">
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>

        <p className="luxury-gold-text mt-2 font-mono text-2xl font-bold tabular-nums sm:text-3xl">
          {formatNumber(upcomingBookings.length)}
        </p>

        <p className="mt-2.5 text-[11px] font-medium text-[#E5C158]/90 tabular-nums">
          {imminentCount > 0
            ? `${formatNumber(imminentCount)} مواعيد خلال 3 أيام`
            : 'لا توجد مواعيد خلال 3 أيام'}
        </p>
      </button>

      {/* Card 3: Paid Revenue + Progress Bar */}
      <div className="luxury-glass flex flex-col justify-between rounded-2xl p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#94A3B8] sm:text-xs">
            الإيرادات المحصلة
          </span>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>

        <p className="mt-2 font-mono text-lg font-bold text-[#10B981] tabular-nums sm:text-2xl">
          {formatCurrency(paidRevenue, currency)}
        </p>

        <div className="mt-2.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-semibold text-[#94A3B8] tabular-nums">
            <span>نسبة التحصيل</span>
            <span className="font-mono text-[#10B981]">{collectionRate}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full bg-gradient-to-l from-[#10B981] to-[#34D399] transition-all duration-300"
              style={{ width: `${collectionRate}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card 4: Remaining Balances */}
      <button
        type="button"
        onClick={onFilterUnpaid}
        className={`luxury-glass luxury-glass-hover flex flex-col justify-between rounded-2xl p-3.5 text-right sm:p-4 ${
          remainingBalance > 0 ? 'border-[#F59E0B]/35' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#94A3B8] sm:text-xs">
            المبالغ المتبقية
          </span>
          <span
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              remainingBalance > 0
                ? 'border-[#F59E0B]/35 bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-white/[0.1] bg-white/[0.04] text-[#94A3B8]'
            }`}
          >
            <Wallet className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>

        <p
          className={`mt-2 font-mono text-lg font-bold tabular-nums sm:text-2xl ${
            remainingBalance > 0 ? 'text-[#F59E0B]' : 'text-[#94A3B8]'
          }`}
        >
          {formatCurrency(remainingBalance, currency)}
        </p>

        <p
          className={`mt-2.5 text-[11px] font-medium tabular-nums ${
            unpaidCount > 0 ? 'text-[#FCA5A5]' : 'text-[#10B981]'
          }`}
        >
          {unpaidCount > 0
            ? `${formatNumber(unpaidCount)} موعد بانتظار التصفية`
            : 'جميع المواعيد خالصة'}
        </p>
      </button>
    </section>
  );
}
