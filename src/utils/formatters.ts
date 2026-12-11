import { Booking, BookingPeriod, HallSettings } from '../types/booking';

export function getTodayString(): string {
  return formatDateInput(new Date());
}

export function formatDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return formatDateInput(dt);
}

export function parseLocalDate(dateStr: string): Date {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date();
  }
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

export function getDayDifferenceFromToday(dateStr: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return -999;
  const today = parseLocalDate(getTodayString());
  const target = parseLocalDate(dateStr);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function formatArabicDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '—';
  const dt = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('ar-DZ', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    numberingSystem: 'latn',
  }).format(dt);
}

export function formatArabicMonthYear(monthKey: string): string {
  const parts = String(monthKey || '').split('-').map(Number);
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) {
    return monthKey || '—';
  }
  const [y, m] = parts;
  const dt = new Date(y, m - 1, 1);
  if (Number.isNaN(dt.getTime())) return monthKey || '—';
  return new Intl.DateTimeFormat('ar-DZ', {
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
  }).format(dt);
}

export function formatShortNumericDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${y}/${m}/${d}`;
}

export function getRelativeDayLabel(dateStr: string): string | null {
  const diff = getDayDifferenceFromToday(dateStr);
  if (diff === -999) return null;
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'غداً';
  if (diff === 2) return 'بعد غد';
  if (diff === 3) return 'خلال 3 أيام';
  if (diff > 3) return `بعد ${diff} يوم`;
  if (diff === -1) return 'أمس';
  return null;
}

export function getPeriodLabel(period: BookingPeriod): string {
  switch (period) {
    case 'full_day':
      return 'نهار كامل';
    case 'half_day_morning':
      return 'نصف يوم - صباحي';
    case 'half_day_evening':
      return 'نصف يوم - مسائي';
    default:
      return 'نهار كامل';
  }
}

export function formatCurrency(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
  return `${formatted} ${currency}`;
}

export function formatNumber(num: number): string {
  const safe = Number.isFinite(num) ? num : 0;
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 0,
  }).format(safe);
}

export function getRemainingAmount(
  booking: Pick<Booking, 'totalAmount' | 'paidAmount'>
): number {
  const total = Number.isFinite(booking.totalAmount) ? booking.totalAmount : 0;
  const paid = Number.isFinite(booking.paidAmount) ? booking.paidAmount : 0;
  return Math.max(0, total - paid);
}

export function sanitizePhoneForLink(phone: string): string {
  const trimmed = String(phone || '').trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

export function sanitizePhoneForWhatsApp(phone: string): string {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  return digits;
}

export function checkBookingConflict(
  bookings: Booking[],
  date: string,
  period: BookingPeriod,
  excludeId?: string
): Booking[] {
  if (!date) return [];
  return bookings.filter((b) => {
    if (excludeId && b.id === excludeId) return false;
    if (b.date !== date) return false;
    if (period === 'full_day' || b.period === 'full_day') return true;
    return b.period === period;
  });
}

export function buildCustomerWhatsAppMessage(
  booking: Booking,
  settings: HallSettings
): string {
  const remaining = getRemainingAmount(booking);
  const dateLabel = formatArabicDate(booking.date);
  const balanceLine =
    remaining > 0
      ? `\nنذكركم بأن المبلغ المتبقي من قيمة الحجز هو ${formatCurrency(
          remaining,
          settings.currency
        )}.`
      : `\nتم تأكيد سداد كامل قيمة الحجز.`;

  return (
    `السلام عليكم ${booking.customerName}،\n` +
    `تحية طيبة من ${settings.hallName}.\n` +
    `نذكركم بموعد حجزكم لدينا يوم ${dateLabel} (${getPeriodLabel(
      booking.period
    )}) لعدد ${formatNumber(booking.guestsCount)} ضيف.` +
    balanceLine +
    `\nنتشرف بخدمتكم ونتمنى لكم مناسبة سعيدة.`
  );
}

export function exportBookingsToCSV(
  bookings: Booking[],
  settings: HallSettings
): void {
  const headers = [
    'رقم الوصل',
    'اسم ولقب الزبون',
    'رقم الهاتف',
    'تاريخ الحجز',
    'نوع الحجز',
    'عدد الضيوف',
    'وقت الحفل / ملاحظات',
    `المبلغ الكامل (${settings.currency})`,
    `المبلغ المدفوع (${settings.currency})`,
    `المبلغ الباقي (${settings.currency})`,
  ];

  const escapeCell = (val: string | number): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = bookings.map((b) => [
    b.receiptNumber,
    b.customerName,
    b.phone,
    b.date,
    getPeriodLabel(b.period),
    b.guestsCount,
    b.notes || '',
    b.totalAmount,
    b.paidAmount,
    getRemainingAmount(b),
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `حجوزات-${settings.hallName.replace(/\s+/g, '-')}-${getTodayString()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportBackupJSON(
  bookings: Booking[],
  settings: HallSettings
): void {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    settings,
    bookings,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `نسخة-احتياطية-${getTodayString()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function playChimeAlert(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.46);
    });
  } catch {
    // Ignore audio context restrictions if blocked by browser
  }
}

export function sendSafeBrowserNotification(title: string, body: string): void {
  try {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification(title, { body });
    }
  } catch {
    // Ignore Notification constructor errors in WebViews / Android Capacitor
  }
}

export async function requestSafeNotificationPermission(): Promise<string> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}
