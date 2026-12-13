import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, RotateCcw, Wallet, X } from 'lucide-react';
import {
  getExactRemainingAmount,
  validateNewPayment,
} from '../services/financeService';
import { Booking, HallSettings } from '../types/booking';
import {
  formatCurrency,
  formatShortNumericDate,
  getTodayString,
} from '../utils/formatters';

interface PaymentModalProps {
  booking: Booking | null;
  settings: HallSettings;
  onClose: () => void;
  onRecordPayment: (
    bookingId: string,
    amount: number,
    date: string,
    note: string
  ) => Promise<void> | void;
  onReversePayment?: (
    bookingId: string,
    paymentId: string,
    reason: string,
    date: string
  ) => Promise<void> | void;
}

export function PaymentModal({
  booking,
  settings,
  onClose,
  onRecordPayment,
  onReversePayment,
}: PaymentModalProps) {
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayString());
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState('');

  useEffect(() => {
    if (!booking) return;
    const rem = getExactRemainingAmount(booking);
    setAmount(rem > 0 ? String(rem) : '');
    setPaymentDate(getTodayString());
    setNote('دفعة مالية إضافية');
    setErrorMsg('');
    setIsSubmitting(false);
    setReversingId(null);
    setReversalReason('');
  }, [booking]);

  if (!booking) return null;

  const remaining = getExactRemainingAmount(booking);
  const reversedIds = new Set(
    (booking.payments || [])
      .filter((p) => p.kind === 'reversal' && p.referencePaymentId)
      .map((p) => p.referencePaymentId as string)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const num = Number(amount);
    const check = validateNewPayment(booking, num, paymentDate);
    if (!check.valid || check.normalizedAmount === undefined) {
      setErrorMsg(check.reason || 'الدفعة غير صالحة.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      await onRecordPayment(
        booking.id,
        check.normalizedAmount,
        paymentDate,
        note.trim() || 'دفعة مالية'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReversal = async (paymentId: string) => {
    if (!onReversePayment || isSubmitting) return;
    if (reversalReason.trim().length < 3) {
      setErrorMsg('يرجى كتابة سبب واضح للتسوية (3 أحرف على الأقل).');
      return;
    }
    setIsSubmitting(true);
    setErrorMsg('');
    try {
      await onReversePayment(booking.id, paymentId, reversalReason.trim(), getTodayString());
      setReversingId(null);
      setReversalReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل تسوية الدفعة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 sm:p-5 backdrop-blur-md pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="luxury-glass my-auto max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#E5C158]" aria-hidden="true" />
            <h2 id="payment-modal-title" className="text-base font-bold text-[#F8FAFC]">
              سجل الدفعات المالية — {booking.customerName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {booking.financialDiscrepancy && !booking.financialDiscrepancy.resolved && (
            <div className="flex items-start gap-2.5 rounded-lg border border-[#F59E0B]/45 bg-[#F59E0B]/12 px-3 py-2.5 text-xs text-[#FDE68A]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
              <span>
                ملاحظة تدقيق: الرصيد المسجل ({booking.financialDiscrepancy.recordedPaid}) يختلف عن
                مجموع الدفعات المفصلة ({booking.financialDiscrepancy.expectedPaid}).
              </span>
            </div>
          )}

          {/* Balance Breakdown */}
          <div className="grid grid-cols-3 gap-3 rounded-lg border border-white/[0.08] bg-[#080B11] p-3.5 text-center">
            <div>
              <span className="block text-[11px] text-[#94A3B8]">الكامل</span>
              <span className="font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
                {formatCurrency(booking.totalAmount, settings.currency)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#94A3B8]">المدفوع</span>
              <span className="font-mono text-sm font-semibold text-[#10B981] tabular-nums">
                {formatCurrency(booking.paidAmount, settings.currency)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-[#94A3B8]">المتبقي</span>
              <span className="font-mono text-sm font-bold text-[#F59E0B] tabular-nums">
                {formatCurrency(remaining, settings.currency)}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="paymentAmount"
                  className="text-xs font-semibold text-[#CBD5E1]"
                >
                  قيمة الدفعة ({settings.currency})
                </label>
                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount(String(remaining))}
                    className="text-[11px] font-semibold text-[#E5C158] hover:text-[#F8E7A6]"
                  >
                    كامل المتبقي
                  </button>
                )}
              </div>
              <input
                id="paymentAmount"
                type="number"
                min="0.01"
                step="any"
                max={remaining > 0 ? remaining : undefined}
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#080B11] px-3 font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="paymentDate"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                تاريخ الدفعة <span className="text-[#EF4444]">*</span>
              </label>
              <input
                id="paymentDate"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.1] bg-[#080B11] px-3 font-mono text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="paymentNote"
              className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
            >
              بيان الدفعة (اختياري)
            </label>
            <input
              id="paymentNote"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: دفعة ثانية نقداً"
              className="min-h-[40px] w-full rounded-lg border border-white/[0.1] bg-[#080B11] px-3 text-sm text-[#F8FAFC] placeholder-[#475569] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          {/* Payment History with Explicit Reversal/Adjustment Support */}
          {booking.payments && booking.payments.length > 0 && (
            <div className="border-t border-white/[0.08] pt-3">
              <p className="mb-2 text-xs font-semibold text-[#94A3B8]">
                سجل الحركات المالية ({booking.payments.length})
              </p>
              <div className="max-h-44 divide-y divide-white/[0.06] overflow-y-auto rounded-lg border border-white/[0.06] bg-[#080B11]/60">
                {booking.payments.map((p) => {
                  const isReversal = p.kind === 'reversal' || p.amount < 0;
                  const alreadyReversed = reversedIds.has(p.id);
                  return (
                    <div key={p.id} className="space-y-2 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className={isReversal ? 'text-[#FCA5A5]' : 'text-[#CBD5E1]'}>
                            {p.note || 'دفعة مالية'}
                          </span>
                          <span className="mr-2 font-mono text-[#64748B] tabular-nums">
                            {formatShortNumericDate(p.date)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              isReversal ? 'text-[#EF4444]' : 'text-[#10B981]'
                            }`}
                          >
                            {isReversal ? '-' : '+'}
                            {formatCurrency(Math.abs(p.amount), settings.currency)}
                          </span>
                          {onReversePayment && !isReversal && !alreadyReversed && (
                            <button
                              type="button"
                              onClick={() => {
                                setReversingId(reversingId === p.id ? null : p.id);
                                setReversalReason('');
                              }}
                              title="تسوية أو عكس هذه الدفعة"
                              className="inline-flex items-center gap-1 rounded border border-white/[0.1] px-2 py-0.5 text-[10px] text-[#94A3B8] hover:border-[#F59E0B]/40 hover:text-[#F59E0B]"
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              <span>تسوية</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {reversingId === p.id && (
                        <div className="flex flex-col gap-2 rounded border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-2 sm:flex-row">
                          <input
                            type="text"
                            value={reversalReason}
                            onChange={(e) => setReversalReason(e.target.value)}
                            placeholder="سبب التسوية أو الإلغاء..."
                            className="flex-1 rounded border border-white/[0.15] bg-[#080B11] px-2.5 py-1 text-xs text-white focus:border-[#D4AF37] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleConfirmReversal(p.id)}
                            className="rounded bg-[#EF4444] px-3 py-1 text-xs font-semibold text-white hover:bg-[#DC2626]"
                          >
                            تأكيد التسوية
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-white/[0.1] px-4 py-2 text-sm text-[#CBD5E1] hover:bg-white/[0.04]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={remaining <= 0 || isSubmitting}
              className="min-h-[40px] rounded-lg bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#080B11] hover:bg-[#E5C158] disabled:opacity-50"
            >
              {isSubmitting ? 'جاري التسجيل...' : 'تأكيد الدفعة'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
