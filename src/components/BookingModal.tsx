import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { bookingInputSchema } from '../schemas/domainSchemas';
import { findBookingConflicts } from '../services/bookingService';
import { fromMinorUnits, toMinorUnits } from '../services/financeService';
import { Booking, BookingPeriod, HallSettings } from '../types/booking';
import {
  formatCurrency,
  getPeriodLabel,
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
  const [period, setPeriod] = useState<BookingPeriod>('full_day');
  const [guestsCount, setGuestsCount] = useState('200');
  const [totalAmount, setTotalAmount] = useState('');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setIsSubmitting(false);
    if (editingBooking) {
      setCustomerName(editingBooking.customerName);
      setPhone(editingBooking.phone);
      setDate(editingBooking.date);
      setPeriod(editingBooking.period);
      setGuestsCount(String(editingBooking.guestsCount));
      setTotalAmount(String(editingBooking.totalAmount));
      setPaidAmount(String(editingBooking.paidAmount));
      setNotes(editingBooking.notes || '');
    } else {
      setCustomerName('');
      setPhone('');
      setDate(prefilledDate || getTodayString());
      setPeriod('full_day');
      setGuestsCount('200');
      setTotalAmount('');
      setPaidAmount('0');
      setNotes('');
    }
  }, [isOpen, editingBooking, prefilledDate]);

  if (!isOpen) return null;

  const numericTotal = Math.max(0, Number(totalAmount) || 0);
  const numericPaid = Math.max(0, Number(paidAmount) || 0);
  const remaining = fromMinorUnits(
    Math.max(0, toMinorUnits(numericTotal) - toMinorUnits(numericPaid))
  );

  const conflicts = findBookingConflicts(
    existingBookings,
    date,
    period,
    editingBooking?.id
  );
  const hasConflict = conflicts.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (hasConflict) {
      setErrorMsg(
        `ممنوع الحفظ: يوجد تعارض في الموعد بتاريخ ${date}. يرجى اختيار فترة غير متعارضة أو تاريخ آخر.`
      );
      return;
    }

    const parsed = bookingInputSchema.safeParse({
      customerName: customerName.trim(),
      phone: phone.trim(),
      date,
      period,
      guestsCount: Math.max(1, Math.round(Number(guestsCount) || 0)),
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
        err instanceof Error ? err.message : 'تعذر حفظ الحجز. يرجى المحاولة مرة أخرى.'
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
            {editingBooking ? 'تعديل بيانات الحجز' : 'تسجيل حجز جديد'}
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
                  تعارض مؤكد في الموعد — الحفظ معطل لمنع الحجز المزدوج!
                </p>
                <p className="text-xs leading-relaxed">
                  التاريخ ({date}) محجوز مسبقاً لـ{' '}
                  {conflicts
                    .map((c) => `${c.customerName} (${getPeriodLabel(c.period)})`)
                    .join(' و ')}.
                  {' '}يرجى اختيار تاريخ آخر أو فترة متاحة.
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
                اسم ولقب الزبون <span className="text-[#EF4444]">*</span>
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

          {/* Date, Period, Guests */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="bookingDate"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                تاريخ الحجز <span className="text-[#EF4444]">*</span>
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
                htmlFor="bookingPeriod"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                نوع الحجز <span className="text-[#EF4444]">*</span>
              </label>
              <select
                id="bookingPeriod"
                value={period}
                onChange={(e) => setPeriod(e.target.value as BookingPeriod)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#06080D] px-3 text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="full_day">نهار كامل</option>
                <option value="half_day_morning">نصف يوم - صباحي</option>
                <option value="half_day_evening">نصف يوم - مسائي</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="guestsCount"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                عدد الضيوف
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
                <span>تعبئة سريعة للعربون:</span>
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
                لتسجيل دفعة جديدة أو تسوية قيد مالي، استخدم نافذة الدفعات من سجل الحجوزات.
              </p>
            )}
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="bookingNotes"
              className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
            >
              وقت الحفل / ملاحظات إضافية
            </label>
            <textarea
              id="bookingNotes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: دخول المدعوين الساعة 18:00، تجهيز طاولة العروسين..."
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
                : 'تأكيد وحفظ الحجز'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
