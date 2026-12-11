export type BookingPeriod = 'full_day' | 'half_day_morning' | 'half_day_evening';

export interface PaymentRecord {
  id: string;
  amount: number;
  date: string;
  note?: string;
}

export interface Booking {
  id: string;
  receiptNumber: string;
  customerName: string;
  phone: string;
  date: string; // YYYY-MM-DD
  notes: string; // Event time / notes
  period: BookingPeriod;
  guestsCount: number;
  totalAmount: number;
  paidAmount: number;
  payments: PaymentRecord[];
  createdAt: string;
  isSample?: boolean;
}

export interface HallSettings {
  hallName: string;
  hallPhone: string;
  hallAddress: string;
  currency: string;
  soundAlertsEnabled: boolean;
  browserNotificationsEnabled: boolean;
}

export type FilterType =
  | 'all'
  | 'upcoming'
  | 'full_day'
  | 'half_day'
  | 'unpaid';

export type ActiveView = 'bookings' | 'calendar' | 'reports' | 'settings';
