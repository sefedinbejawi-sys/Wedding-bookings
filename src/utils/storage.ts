import { Booking, BookingPeriod, HallSettings, PaymentRecord } from '../types/booking';
import { addDaysToDateString, getTodayString } from './formatters';

const BOOKINGS_STORAGE_KEY = 'banquet_hall_bookings_v1';
const SETTINGS_STORAGE_KEY = 'banquet_hall_settings_v1';
const SEEN_ALERTS_STORAGE_KEY = 'banquet_hall_seen_alerts_v1';

export const DEFAULT_SETTINGS: HallSettings = {
  hallName: 'مركز الأعمال والمواعيد',
  hallPhone: '0550123456',
  hallAddress: 'حي النخيل، الجزائر',
  businessCategory: 'general',
  currency: 'د.ج',
  soundAlertsEnabled: true,
  browserNotificationsEnabled: false,
};

const VALID_PERIODS: BookingPeriod[] = [
  'full_day',
  'half_day_morning',
  'half_day_evening',
];

export function sanitizeBookingsList(rawList: unknown[]): Booking[] {
  const result: Booking[] = [];
  const today = getTodayString();

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    const customerName = String(obj.customerName || '').trim();
    if (!customerName) continue;

    const rawDate = String(obj.date || '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : today;

    const rawPeriod = String(obj.period || '') as BookingPeriod;
    const period: BookingPeriod = VALID_PERIODS.includes(rawPeriod)
      ? rawPeriod
      : 'full_day';

    const totalAmount = Math.max(0, Number(obj.totalAmount) || 0);
    const paidAmount = Math.min(totalAmount, Math.max(0, Number(obj.paidAmount) || 0));
    const guestsCount = Math.max(1, Number(obj.guestsCount) || 1);

    const payments: PaymentRecord[] = Array.isArray(obj.payments)
      ? obj.payments
          .filter((p) => p && typeof p === 'object')
          .map((p, idx) => {
            const rec = p as Record<string, unknown>;
            return {
              id: String(rec.id || `pay-${i}-${idx}`),
              amount: Math.max(0, Number(rec.amount) || 0),
              date: /^\d{4}-\d{2}-\d{2}$/.test(String(rec.date || ''))
                ? String(rec.date)
                : date,
              note: rec.note ? String(rec.note) : undefined,
            };
          })
      : [];

    result.push({
      id: String(obj.id || `bk-${Date.now()}-${i}`),
      receiptNumber: String(obj.receiptNumber || `BK-${2041 + i}`),
      customerName,
      phone: String(obj.phone || '').trim(),
      date,
      appointmentTime: obj.appointmentTime ? String(obj.appointmentTime).trim() : undefined,
      serviceType: obj.serviceType ? String(obj.serviceType).trim() : undefined,
      status:
        obj.status === 'pending' || obj.status === 'completed' || obj.status === 'cancelled'
          ? obj.status
          : 'confirmed',
      notes: String(obj.notes || ''),
      period,
      guestsCount,
      totalAmount,
      paidAmount,
      payments,
      createdAt: String(obj.createdAt || new Date().toISOString()),
      isSample: Boolean(obj.isSample),
    });
  }

  return result;
}

export function generateSampleBookings(): Booking[] {
  const today = getTodayString();
  const tomorrow = addDaysToDateString(today, 1);
  const inThreeDays = addDaysToDateString(today, 3);
  const inEightDays = addDaysToDateString(today, 8);

  return [
    {
      id: 'sample-1',
      receiptNumber: 'BK-2041',
      customerName: 'أحمد بن علي',
      phone: '0551482910',
      date: today,
      appointmentTime: '10:00',
      serviceType: 'استشارة ومراجعة ملف',
      status: 'confirmed',
      notes: 'حضور شخصي مع إحضار الوثائق والملف الكامل للمراجعة والتوقيع',
      period: 'half_day_morning',
      guestsCount: 2,
      totalAmount: 18000,
      paidAmount: 10000,
      payments: [
        {
          id: 'pay-1a',
          amount: 5000,
          date: addDaysToDateString(today, -12),
          note: 'دفعة حجز الموعد',
        },
        {
          id: 'pay-1b',
          amount: 5000,
          date: addDaysToDateString(today, -4),
          note: 'دفعة ثانية',
        },
      ],
      createdAt: new Date().toISOString(),
      isSample: true,
    },
    {
      id: 'sample-2',
      receiptNumber: 'BK-2042',
      customerName: 'سارة بلقاسم',
      phone: '0662903418',
      date: tomorrow,
      appointmentTime: '16:30',
      serviceType: 'جلسة فحص ومتابعة',
      status: 'confirmed',
      notes: 'فترة مسائية — جلسة متابعة دورية وتقييم النتائج',
      period: 'half_day_evening',
      guestsCount: 1,
      totalAmount: 12000,
      paidAmount: 12000,
      payments: [
        {
          id: 'pay-2a',
          amount: 12000,
          date: addDaysToDateString(today, -7),
          note: 'سداد كامل عند تأكيد الموعد',
        },
      ],
      createdAt: new Date().toISOString(),
      isSample: true,
    },
    {
      id: 'sample-3',
      receiptNumber: 'BK-2043',
      customerName: 'مراد منصوري',
      phone: '0770319842',
      date: inThreeDays,
      appointmentTime: '11:30',
      serviceType: 'جلسة تجهيز وتصوير',
      status: 'pending',
      notes: 'تجهيز الاستوديو والإضاءة قبل الموعد بربع ساعة',
      period: 'half_day_morning',
      guestsCount: 3,
      totalAmount: 35000,
      paidAmount: 15000,
      payments: [
        {
          id: 'pay-3a',
          amount: 15000,
          date: addDaysToDateString(today, -5),
          note: 'عربون تأكيد',
        },
      ],
      createdAt: new Date().toISOString(),
      isSample: true,
    },
    {
      id: 'sample-4',
      receiptNumber: 'BK-2044',
      customerName: 'شركة النخبة للتكوين',
      phone: '0558741209',
      date: inEightDays,
      appointmentTime: '09:00',
      serviceType: 'ورشة عمل وتدريب',
      status: 'confirmed',
      notes: 'حجز يوم كامل — قاعة التدريب مع جهاز العرض والضيافة',
      period: 'full_day',
      guestsCount: 24,
      totalAmount: 95000,
      paidAmount: 45000,
      payments: [
        {
          id: 'pay-4a',
          amount: 45000,
          date: addDaysToDateString(today, -3),
          note: 'دفعة أولى',
        },
      ],
      createdAt: new Date().toISOString(),
      isSample: true,
    },
  ];
}

export function loadBookings(): Booking[] {
  try {
    const raw = localStorage.getItem(BOOKINGS_STORAGE_KEY);
    if (raw === null) {
      const sample = generateSampleBookings();
      saveBookings(sample);
      return sample;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sanitizeBookingsList(parsed) : [];
  } catch {
    return generateSampleBookings();
  }
}

export function saveBookings(bookings: Booking[]): void {
  try {
    localStorage.setItem(BOOKINGS_STORAGE_KEY, JSON.stringify(bookings));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSettings(): HallSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      saveSettings(DEFAULT_SETTINGS);
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw);
    return {
      hallName: String(parsed.hallName || DEFAULT_SETTINGS.hallName),
      hallPhone: String(parsed.hallPhone ?? DEFAULT_SETTINGS.hallPhone),
      hallAddress: String(parsed.hallAddress ?? DEFAULT_SETTINGS.hallAddress),
      currency: String(parsed.currency || DEFAULT_SETTINGS.currency),
      soundAlertsEnabled:
        typeof parsed.soundAlertsEnabled === 'boolean'
          ? parsed.soundAlertsEnabled
          : DEFAULT_SETTINGS.soundAlertsEnabled,
      browserNotificationsEnabled:
        typeof parsed.browserNotificationsEnabled === 'boolean'
          ? parsed.browserNotificationsEnabled
          : DEFAULT_SETTINGS.browserNotificationsEnabled,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: HallSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSeenAlerts(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_ALERTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveSeenAlerts(keys: string[]): void {
  try {
    localStorage.setItem(SEEN_ALERTS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function generateReceiptNumber(existing: Booking[]): string {
  const maxNum = existing.reduce((max, b) => {
    const match = b.receiptNumber?.match(/(\d+)$/);
    const num = match ? parseInt(match[1], 10) : 2040;
    return num > max ? num : max;
  }, 2040);
  return `BK-${maxNum + 1}`;
}
