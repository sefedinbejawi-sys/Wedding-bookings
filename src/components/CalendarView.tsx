import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Booking, HallSettings } from '../types/booking';
import {
  formatArabicDate,
  formatCurrency,
  formatDateInput,
  getPeriodLabel,
  getRemainingAmount,
  getStatusLabel,
  getTodayString,
} from '../utils/formatters';

interface CalendarViewProps {
  bookings: Booking[];
  settings: HallSettings;
  onCreateBookingForDate: (date: string) => void;
  onEditBooking: (booking: Booking) => void;
}

const WEEKDAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export function CalendarView({
  bookings,
  settings,
  onCreateBookingForDate,
  onEditBooking,
}: CalendarViewProps) {
  const now = new Date();
  const [currentMonth, setCurrentMonth] = useState(
    new Date(now.getFullYear(), now.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState<string>(getTodayString());

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();

  const monthTitle = new Intl.DateTimeFormat('ar-DZ', {
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
  }).format(currentMonth);

  const calendarDays = useMemo(() => {
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (string | null)[] = [];

    for (let i = 0; i < firstDayIndex; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(formatDateInput(new Date(year, month, d)));
    }
    return cells;
  }, [year, month]);

  const bookingsByDate = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of bookings) {
      const list = map.get(b.date) ?? [];
      list.push(b);
      map.set(b.date, list);
    }
    for (const [key, list] of map.entries()) {
      list.sort((a, b) => (a.appointmentTime || '').localeCompare(b.appointmentTime || ''));
      map.set(key, list);
    }
    return map;
  }, [bookings]);

  const selectedDayBookings = bookingsByDate.get(selectedDate) ?? [];
  const todayStr = getTodayString();

  return (
    <section aria-label="التقويم الشهري للمواعيد" className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      {/* Monthly Grid */}
      <div className="rounded-xl luxury-glass p-4 sm:p-5 lg:col-span-2">
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
          <h2 className="text-base font-bold text-[#F8FAFC] sm:text-lg">
            {monthTitle}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, month - 1, 1))}
              aria-label="الشهر السابق"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#CBD5E1] hover:text-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const today = new Date();
                setCurrentMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                setSelectedDate(getTodayString());
              }}
              className="h-9 rounded-lg border border-white/[0.08] px-3 text-xs font-semibold text-[#E5C158] hover:bg-white/[0.04]"
            >
              اليوم
            </button>
            <button
              type="button"
              onClick={() => setCurrentMonth(new Date(year, month + 1, 1))}
              aria-label="الشهر التالي"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[#CBD5E1] hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-[#64748B]">
          {WEEKDAYS.map((day) => (
            <div key={day} className="py-1.5">
              {day}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1.5">
          {calendarDays.map((dateStr, idx) => {
            if (!dateStr) {
              return <div key={`empty-${idx}`} className="h-16 sm:h-20" />;
            }

            const dayNumber = parseInt(dateStr.split('-')[2], 10);
            const dayBookings = (bookingsByDate.get(dateStr) ?? []).filter(
              (b) => b.status !== 'cancelled'
            );
            const isSelected = dateStr === selectedDate;
            const isToday = dateStr === todayStr;
            const hasFullDay = dayBookings.some((b) => b.period === 'full_day');

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => setSelectedDate(dateStr)}
                className={`flex h-16 flex-col items-start justify-between rounded-lg border p-1.5 text-right transition-colors sm:h-20 sm:p-2 ${
                  isSelected
                    ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                    : isToday
                    ? 'border-white/25 bg-white/[0.04]'
                    : 'border-white/[0.06] bg-[#111827]/40 hover:border-white/15'
                }`}
              >
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    isSelected
                      ? 'text-[#E5C158]'
                      : isToday
                      ? 'text-white'
                      : 'text-[#CBD5E1]'
                  }`}
                >
                  {dayNumber}
                </span>

                {dayBookings.length > 0 ? (
                  <div className="w-full space-y-0.5 text-[10px] leading-tight">
                    <span
                      className={`block truncate font-semibold ${
                        hasFullDay ? 'text-[#E5C158]' : 'text-[#10B981]'
                      }`}
                    >
                      {hasFullDay
                        ? 'يوم كامل'
                        : dayBookings.length === 1
                        ? 'موعد واحد'
                        : `${dayBookings.length} مواعيد`}
                    </span>
                    <span className="hidden truncate text-[#94A3B8] sm:block">
                      {dayBookings[0].appointmentTime
                        ? `${dayBookings[0].appointmentTime} ${dayBookings[0].customerName}`
                        : dayBookings[0].customerName}
                    </span>
                  </div>
                ) : (
                  <span className="text-[10px] text-[#475569]">متاح</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Details Panel */}
      <div className="flex flex-col justify-between rounded-xl luxury-glass p-4 sm:p-5">
        <div>
          <p className="text-xs font-medium text-[#94A3B8]">جدول اليوم المحدد</p>
          <h3 className="mt-1 text-base font-bold text-[#F8FAFC]">
            {formatArabicDate(selectedDate)}
          </h3>

          <div className="mt-4 divide-y divide-white/[0.07] border-t border-white/[0.07]">
            {selectedDayBookings.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-medium text-[#CBD5E1]">
                  اليوم متاح بالكامل للتسجيل
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  يمكنك تسجيل مواعيد صباحية أو مسائية محددة بالساعة، أو حجز يوم كامل.
                </p>
              </div>
            ) : (
              selectedDayBookings.map((b) => {
                const remaining = getRemainingAmount(b);
                return (
                  <div key={b.id} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-sm font-semibold text-[#F8FAFC]">
                            {b.customerName}
                          </p>
                          {b.appointmentTime && (
                            <span
                              dir="ltr"
                              className="rounded border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#F3E5AB]"
                            >
                              {b.appointmentTime}
                            </span>
                          )}
                          {b.status && b.status !== 'confirmed' && (
                            <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] text-[#CBD5E1]">
                              {getStatusLabel(b.status)}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#E5C158]">
                          {b.serviceType ? `${b.serviceType} · ` : ''}
                          {getPeriodLabel(b.period)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onEditBooking(b)}
                        className="text-xs font-semibold text-[#94A3B8] hover:text-[#F8FAFC]"
                      >
                        تعديل
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[#94A3B8] tabular-nums">
                      {b.guestsCount > 1 && (
                        <>
                          <span>{b.guestsCount} أشخاص</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>
                        {remaining > 0
                          ? `متبقي ${formatCurrency(remaining, settings.currency)}`
                          : 'خالص بالكامل'}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onCreateBookingForDate(selectedDate)}
          className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#080B11] transition-colors hover:bg-[#E5C158]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>إضافة موعد في هذا التاريخ</span>
        </button>
      </div>
    </section>
  );
}
