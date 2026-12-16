import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Clock, X } from 'lucide-react';
import { bookingInputSchema } from '../schemas/domainSchemas';
import { findBookingConflicts } from '../services/bookingService';
import { fromMinorUnits, toMinorUnits } from '../services/financeService';
import {
  AppointmentStatus,
  Booking,
  BookingPeriod,
  HallSettings,
} from '../types/booking';
import {
  formatCurrency,
  getPeriodLabel,
  getServicePresetsForCategory,
  getTodayString,
} from '../utils/formatters';

interface BookingModalProps {
  isOpen: boolean;
  editingBooking: Booking | null;
  prefilledDate?: string | null;
  existingBookings: Booking[];
  settings: HallSettings;
  onClose: () => void;
  onSave: (
    data: Omit<Booking, 'id' | 'receiptNumber' | 'createdAt' | 'payments'>,
    editingId?: string
  ) => Promise<void> | void;
}

export function BookingModal({
  isOpen,
  editingBooking,
  prefilledDate,
  existingBookings,
  settings,
  onClose,
  onSave,
}: BookingModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(getTodayString());
  const [appointmentTime, setAppointmentTime] = useState('');
  const [serviceType, setServiceType] = useState('');
  const [status, setStatus] = useState<AppointmentStatus>('confirmed');
  const [period, setPeriod] = useState<BookingPeriod>('half_day_morning');
  const [guestsCount, setGuestsCount] = useState('1');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const servicePresets = getServicePresetsForCategory(settings.businessCategory);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setIsSubmitting(false);
    if (editingBooking) {
      setCustomerName(editingBooking.customerName);
      setPhone(editingBooking.phone);
      setDate(editingBooking.date);
      setAppointmentTime(editingBooking.appointmentTime || '');
      setServiceType(editingBooking.serviceType || '');
      setStatus(editingBooking.status || 'confirmed');
      setPeriod(editingBooking.period);
      setGuestsCount(String(editingBooking.guestsCount));
      setTotalAmount(String(editingBooking.totalAmount));
      setPaidAmount(String(editingBooking.paidAmount));
      setNotes(editingBooking.notes || '');
    } else {
      setCustomerName('');
      setPhone('');
      setDate(prefilledDate || getTodayString());
      setAppointmentTime('');
      setServiceType('');
      setStatus('confirmed');
      setPeriod(settings.businessCategory === 'hall' ? 'full_day' : 'half_day_morning');
      setGuestsCount('1');
      setTotalAmount('');
      setPaidAmount('0');
      setNotes('');
    }
  }, [isOpen, editingBooking, prefilledDate, settings.businessCategory]);

  if (!isOpen) return null;

  const numericTotal = Math.max(0, Number(totalAmount) || 0);
  const numericPaid = Math.max(0, Number(paidAmount) || 0);
  const remaining = fromMinorUnits(
    Math.max(0, toMinorUnits(numericTotal) - toMinorUnits(numericPaid))
  );

  const conflicts =
    status === 'cancelled'
      ? []
      : findBookingConflicts(
          existingBookings,
          date,
          period,
          editingBooking?.id,
          appointmentTime
        );
  const hasConflict = conflicts.length > 0;

  const handleTimeChange = (nextTime: string) => {
    setAppointmentTime(nextTime);
    if (nextTime && period !== 'full_day') {
      const hour = parseInt(nextTime.split(':')[0] || '0', 10);
      if (!Number.isNaN(hour)) {
        setPeriod(hour >= 13 ? 'half_day_evening' : 'half_day_morning');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (hasConflict) {
      setErrorMsg(
        `ممنوع الحفظ: يوجد تعارض في الموعد بتاريخ ${date}. يرجى اختيار وقت أو فترة متاحة أو تاريخ آخر.`
      );
      return;
    }

    const parsed = bookingInputSchema.safeParse({
      customerName: customerName.trim(),
      phone: phone.trim(),
      date,
      appointmentTime: appointmentTime.trim(),
      serviceType: serviceType.trim(),
      status,
      period,
      guestsCount: Math.max(1, Math.round(Number(guestsCount) || 1)),
      totalAmount: numericTotal,
      paidAmount: numericPaid,
      notes: notes.trim(),
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || 'يرجى التحقق من صحة البيانات.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      await onSave(parsed.data, editingBooking?.id);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر حفظ الموعد. يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 sm:p-5 backdrop-blur-md pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="luxury-glass my-auto max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.08] bg-[#0B1120]/95 px-5 py-4 backdrop-blur-md">
          <h2 id="booking-modal-title" className="text-base font-bold text-[#F8FAFC] sm:text-lg">
            {editingBooking ? 'تعديل بيانات الموعد' : 'تسجيل موعد جديد'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          {/* Hard Conflict Prevention Alert */}
          {hasConflict && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/15 p-3.5 text-sm text-[#FCA5A5]"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#EF4444]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-bold text-[#F8FAFC]">
                  تعارض مؤكد في الموعد — الحفظ معطل لمنع التداخل!
                </p>
                <p className="text-xs leading-relaxed">
                  التاريخ ({date}) محجوز مسبقاً لـ{' '}
                  {conflicts
                    .map(
                      (c) =>
                        `${c.customerName} (${
                          c.appointmentTime ? `الساعة ${c.appointmentTime}` : getPeriodLabel(c.period)
                        })`
                    )
                    .join(' و ')}.
                  {' '}يرجى تحديد ساعة مختلفة، أو اختيار فترة أو تاريخ آخر.
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3.5 py-2.5 text-xs font-medium text-[#FCD34D]"
            >
              {errorMsg}
            </div>
          )}

          {/* Customer Info */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="customerName"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                اسم العميل / المستفيد <span className="text-[#EF4444]">*</span>
              </label>
              <input
                id="customerName"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="مثال: كريم بن عبد الله"
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 text-sm text-[#F8FAFC] placeholder-[#475569] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="phone"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                رقم الهاتف <span className="text-[#EF4444]">*</span>
              </label>
              <input
                id="phone"
                type="tel"
                dir="ltr"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0550123456"
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 text-right font-mono text-sm text-[#F8FAFC] placeholder-[#475569] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {/* Service Type + Quick Presets */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="serviceType"
                  className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                >
                  نوع الخدمة / الموعد
                </label>
                <input
                  id="serviceType"
                  type="text"
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value)}
                  placeholder="مثال: استشارة، كشف، جلسة صيانة..."
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 text-sm text-[#F8FAFC] placeholder-[#475569] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="appointmentStatus"
                  className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                >
                  حالة الموعد
                </label>
                <select
                  id="appointmentStatus"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
                >
                  <option value="confirmed">مؤكد</option>
                  <option value="pending">قيد الانتظار</option>
                  <option value="completed">مكتمل</option>
                  <option value="cancelled">ملغي (يحرر الموعد)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#94A3B8]">
              <span>اختيارات سريعة:</span>
              {servicePresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setServiceType(preset)}
                  className={`rounded-lg border px-2 py-1 transition-colors ${
                    serviceType === preset
                      ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#F3E5AB]'
                      : 'border-white/[0.1] bg-white/[0.03] text-[#CBD5E1] hover:border-[#D4AF37]/40 hover:text-[#E5C158]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Date, Time, Period, Count */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="bookingDate"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                تاريخ الموعد <span className="text-[#EF4444]">*</span>
              </label>
              <input
                id="bookingDate"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 font-mono text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="appointmentTime"
                className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#CBD5E1]"
              >
                <Clock className="h-3.5 w-3.5 text-[#E5C158]" aria-hidden="true" />
                <span>ساعة الموعد</span>
              </label>
              <input
                id="appointmentTime"
                type="time"
                dir="ltr"
                value={appointmentTime}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 font-mono text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bookingPeriod"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                الفترة <span className="text-[#EF4444]">*</span>
              </label>
              <select
                id="bookingPeriod"
                value={period}
                onChange={(e) => setPeriod(e.target.value as BookingPeriod)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="half_day_morning">الفترة الصباحية</option>
                <option value="half_day_evening">الفترة المسائية</option>
                <option value="full_day">يوم كامل (حصري)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="guestsCount"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                عدد الأشخاص
              </label>
              <input
                id="guestsCount"
                type="number"
                min="1"
                value={guestsCount}
                onChange={(e) => setGuestsCount(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 font-mono text-sm text-[#F8FAFC] tabular-nums focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {/* Financials */}
          <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#06080D]/70 p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="totalAmount"
                  className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                >
                  المبلغ الكامل ({settings.currency}) <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  id="totalAmount"
                  type="number"
                  min="1"
                  step="any"
                  required
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  placeholder="0"
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0F17] px-3 font-mono text-sm text-[#F8FAFC] tabular-nums focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="paidAmount"
                  className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
                >
                  المبلغ المدفوع ({settings.currency})
                </label>
                <input
                  id="paidAmount"
                  type="number"
                  min="0"
                  step="any"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  disabled={Boolean(editingBooking)}
                  className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#0B0F17] px-3 font-mono text-sm text-[#10B981] tabular-nums disabled:opacity-60 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]">
                  المبلغ الباقي (تلقائي)
                </span>
                <div
                  className={`flex min-h-[42px] items-center rounded-lg border px-3 font-mono text-sm font-bold tabular-nums ${
                    remaining > 0
                      ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B]'
                      : 'border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]'
                  }`}
                >
                  {formatCurrency(remaining, settings.currency)}
                </div>
              </div>
            </div>

            {!editingBooking && numericTotal > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-[#94A3B8]">
                <span>تعبئة سريعة للدفعة:</span>
                <button
                  type="button"
                  onClick={() => setPaidAmount(String(Math.round(numericTotal * 0.25)))}
                  className="rounded border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-[#CBD5E1] hover:border-[#D4AF37] hover:text-[#E5C158]"
                >
                  25% عربون
                </button>
                <button
                  type="button"
                  onClick={() => setPaidAmount(String(Math.round(numericTotal * 0.5)))}
                  className="rounded border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-[#CBD5E1] hover:border-[#D4AF37] hover:text-[#E5C158]"
                >
                  50% دفعة أولى
                </button>
                <button
                  type="button"
                  onClick={() => setPaidAmount(String(numericTotal))}
                  className="rounded border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-[#10B981] hover:border-[#10B981]/40"
                >
                  سداد كامل (100%)
                </button>
              </div>
            )}

            {editingBooking && (
              <p className="text-[11px] text-[#64748B]">
                لتسجيل دفعة جديدة أو تسوية قيد مالي، استخدم نافذة الدفعات من سجل المواعيد.
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="bookingNotes"
              className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
            >
              تفاصيل إضافية / ملاحظات
            </label>
            <textarea
              id="bookingNotes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: طلبات خاصة بالموعد، تجهيزات مطلوبة، أو متابعة..."
              className="w-full rounded-lg border border-white/[0.1] bg-[#06080D] p-3 text-sm text-[#F8FAFC] placeholder-[#475569] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg border border-white/[0.1] px-5 py-2 text-sm font-medium text-[#CBD5E1] hover:bg-white/[0.04]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={hasConflict || isSubmitting}
              className="min-h-[42px] rounded-lg bg-[#D4AF37] px-6 py-2 text-sm font-semibold text-[#06080D] hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isSubmitting
                ? 'جاري الحفظ...'
                : editingBooking
                ? 'حفظ التعديلات'
                : 'تأكيد وحفظ الموعد'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

