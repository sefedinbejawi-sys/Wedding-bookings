import {
  Booking,
  BookingPeriod,
  FinancialDiscrepancy,
  PaymentRecord,
} from '../types/booking';

const MINOR_FACTOR = 100; // 2 decimal places exact integer arithmetic

export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new Error('قيمة مالية غير صالحة');
  }
  return Math.round(amount * MINOR_FACTOR);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Math.round(minor) / MINOR_FACTOR;
}

export function sumMinorUnits(amounts: number[]): number {
  let total = 0;
  for (const val of amounts) {
    if (Number.isFinite(val)) {
      total += toMinorUnits(val);
    }
  }
  return total;
}

export function calculateLedgerPaidAmount(payments: PaymentRecord[] | undefined): number {
  if (!payments || payments.length === 0) return 0;
  let minorSum = 0;
  for (const entry of payments) {
    if (!Number.isFinite(entry.amount)) continue;
    const minor = toMinorUnits(entry.amount);
    if (entry.kind === 'reversal') {
      minorSum += minor <= 0 ? minor : -minor;
    } else {
      minorSum += minor;
    }
  }
  return fromMinorUnits(Math.max(0, minorSum));
}

export function getExactRemainingAmount(booking: Pick<Booking, 'totalAmount' | 'paidAmount'>): number {
  const totalMinor = toMinorUnits(Math.max(0, Number(booking.totalAmount) || 0));
  const paidMinor = toMinorUnits(Math.max(0, Number(booking.paidAmount) || 0));
  return fromMinorUnits(Math.max(0, totalMinor - paidMinor));
}

export function detectFinancialDiscrepancy(
  booking: Pick<Booking, 'totalAmount' | 'paidAmount' | 'payments'>,
  nowIso: string = new Date().toISOString()
): FinancialDiscrepancy | null {
  if (!booking.payments || booking.payments.length === 0) {
    if (toMinorUnits(booking.paidAmount) === 0) return null;
    return {
      expectedPaid: 0,
      recordedPaid: fromMinorUnits(toMinorUnits(booking.paidAmount)),
      difference: fromMinorUnits(toMinorUnits(booking.paidAmount)),
      flaggedAt: nowIso,
    };
  }

  const ledgerMinor = toMinorUnits(calculateLedgerPaidAmount(booking.payments));
  const recordedMinor = toMinorUnits(booking.paidAmount);
  if (ledgerMinor === recordedMinor) {
    return null;
  }

  return {
    expectedPaid: fromMinorUnits(ledgerMinor),
    recordedPaid: fromMinorUnits(recordedMinor),
    difference: fromMinorUnits(recordedMinor - ledgerMinor),
    flaggedAt: nowIso,
  };
}

export interface PaymentValidationResult {
  valid: boolean;
  reason?: string;
  normalizedAmount?: number;
  remainingAfter?: number;
}

export function validateNewPayment(
  booking: Pick<Booking, 'totalAmount' | 'paidAmount' | 'payments'>,
  amount: number,
  date: string
): PaymentValidationResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
    return { valid: false, reason: 'يرجى تحديد تاريخ صالح للدفعة.' };
  }
  if (!Number.isFinite(amount)) {
    return { valid: false, reason: 'يرجى إدخال مبلغ صحيح.' };
  }
  const amountMinor = toMinorUnits(amount);
  if (amountMinor <= 0) {
    return { valid: false, reason: 'يجب أن يكون مبلغ الدفعة أكبر من صفر.' };
  }

  const remainingMinor = toMinorUnits(getExactRemainingAmount(booking));
  if (remainingMinor <= 0) {
    return { valid: false, reason: 'هذا الحجز مدفوع بالكامل بالفعل.' };
  }
  if (amountMinor > remainingMinor) {
    return {
      valid: false,
      reason: `المبلغ يتجاوز الرصيد المتبقي (${fromMinorUnits(remainingMinor).toLocaleString('en-US')}).`,
    };
  }

  return {
    valid: true,
    normalizedAmount: fromMinorUnits(amountMinor),
    remainingAfter: fromMinorUnits(remainingMinor - amountMinor),
  };
}

export interface FinancialReportSummary {
  bookingCount: number;
  totalContractValue: number;
  totalPaidFromBookings: number;
  totalLedgerCollected: number;
  totalRemaining: number;
  collectionPct: number;
  totalGuests: number;
  avgGuests: number;
  avgContractValue: number;
  discrepancyCount: number;
  unpaidCount: number;
  monthlyBreakdown: Array<{
    monthKey: string;
    count: number;
    total: number;
    paid: number;
    remaining: number;
  }>;
  yearlyBreakdown: Array<{
    yearKey: string;
    count: number;
    total: number;
    paid: number;
    remaining: number;
  }>;
  dailyCollections: Array<{
    date: string;
    paymentsCount: number;
    collected: number;
  }>;
  periodBreakdown: Array<{
    period: BookingPeriod;
    count: number;
    revenue: number;
    avgGuests: number;
  }>;
}

export function computeFinancialReports(
  bookings: Booking[],
  options?: { year?: string; month?: string }
): FinancialReportSummary {
  const activeBookings = bookings.filter((b) => {
    if (b.deletedAt) return false;
    if (options?.month && !b.date.startsWith(options.month)) return false;
    if (options?.year && !b.date.startsWith(options.year)) return false;
    return true;
  });

  let totalContractMinor = 0;
  let totalPaidMinor = 0;
  let totalLedgerMinor = 0;
  let totalRemainingMinor = 0;
  let totalGuests = 0;
  let discrepancyCount = 0;
  let unpaidCount = 0;

  const monthMap = new Map<
    string,
    { monthKey: string; count: number; totalMinor: number; paidMinor: number; remMinor: number }
  >();
  const yearMap = new Map<
    string,
    { yearKey: string; count: number; totalMinor: number; paidMinor: number; remMinor: number }
  >();
  const dailyMap = new Map<string, { date: string; paymentsCount: number; minor: number }>();

  for (const b of activeBookings) {
    const tMinor = toMinorUnits(b.totalAmount);
    const pMinor = toMinorUnits(b.paidAmount);
    const rMinor = Math.max(0, tMinor - pMinor);
    const lMinor =
      b.payments && b.payments.length > 0
        ? toMinorUnits(calculateLedgerPaidAmount(b.payments))
        : pMinor;

    totalContractMinor += tMinor;
    totalPaidMinor += pMinor;
    totalLedgerMinor += lMinor;
    totalRemainingMinor += rMinor;
    totalGuests += b.guestsCount;

    if (rMinor > 0) unpaidCount += 1;
    if (b.financialDiscrepancy && !b.financialDiscrepancy.resolved) {
      discrepancyCount += 1;
    }

    const monthKey = b.date.slice(0, 7);
    const mCurr = monthMap.get(monthKey) ?? {
      monthKey,
      count: 0,
      totalMinor: 0,
      paidMinor: 0,
      remMinor: 0,
    };
    mCurr.count += 1;
    mCurr.totalMinor += tMinor;
    mCurr.paidMinor += pMinor;
    mCurr.remMinor += rMinor;
    monthMap.set(monthKey, mCurr);

    const yearKey = b.date.slice(0, 4);
    const yCurr = yearMap.get(yearKey) ?? {
      yearKey,
      count: 0,
      totalMinor: 0,
      paidMinor: 0,
      remMinor: 0,
    };
    yCurr.count += 1;
    yCurr.totalMinor += tMinor;
    yCurr.paidMinor += pMinor;
    yCurr.remMinor += rMinor;
    yearMap.set(yearKey, yCurr);

    for (const pay of b.payments || []) {
      const pDate = pay.date;
      if (options?.month && !pDate.startsWith(options.month)) continue;
      if (options?.year && !pDate.startsWith(options.year)) continue;
      const deltaMinor =
        pay.kind === 'reversal'
          ? toMinorUnits(pay.amount <= 0 ? pay.amount : -pay.amount)
          : toMinorUnits(pay.amount);
      const dCurr = dailyMap.get(pDate) ?? { date: pDate, paymentsCount: 0, minor: 0 };
      dCurr.paymentsCount += 1;
      dCurr.minor += deltaMinor;
      dailyMap.set(pDate, dCurr);
    }
  }

  const periods: BookingPeriod[] = ['full_day', 'half_day_evening', 'half_day_morning'];
  const periodBreakdown = periods.map((period) => {
    const list = activeBookings.filter((b) => b.period === period);
    const revMinor = sumMinorUnits(list.map((b) => b.totalAmount));
    const guests = list.reduce((s, b) => s + b.guestsCount, 0);
    return {
      period,
      count: list.length,
      revenue: fromMinorUnits(revMinor),
      avgGuests: list.length ? Math.round(guests / list.length) : 0,
    };
  });

  const collectionPct =
    totalContractMinor > 0
      ? Math.round((totalPaidMinor / totalContractMinor) * 100)
      : 0;

  return {
    bookingCount: activeBookings.length,
    totalContractValue: fromMinorUnits(totalContractMinor),
    totalPaidFromBookings: fromMinorUnits(totalPaidMinor),
    totalLedgerCollected: fromMinorUnits(totalLedgerMinor),
    totalRemaining: fromMinorUnits(totalRemainingMinor),
    collectionPct,
    totalGuests,
    avgGuests: activeBookings.length
      ? Math.round(totalGuests / activeBookings.length)
      : 0,
    avgContractValue: activeBookings.length
      ? fromMinorUnits(Math.round(totalContractMinor / activeBookings.length))
      : 0,
    discrepancyCount,
    unpaidCount,
    monthlyBreakdown: Array.from(monthMap.values())
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
      .map((m) => ({
        monthKey: m.monthKey,
        count: m.count,
        total: fromMinorUnits(m.totalMinor),
        paid: fromMinorUnits(m.paidMinor),
        remaining: fromMinorUnits(m.remMinor),
      })),
    yearlyBreakdown: Array.from(yearMap.values())
      .sort((a, b) => b.yearKey.localeCompare(a.yearKey))
      .map((y) => ({
        yearKey: y.yearKey,
        count: y.count,
        total: fromMinorUnits(y.totalMinor),
        paid: fromMinorUnits(y.paidMinor),
        remaining: fromMinorUnits(y.remMinor),
      })),
    dailyCollections: Array.from(dailyMap.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => ({
        date: d.date,
        paymentsCount: d.paymentsCount,
        collected: fromMinorUnits(d.minor),
      })),
    periodBreakdown,
  };
}
