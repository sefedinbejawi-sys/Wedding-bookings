import { useEffect, useState } from 'react';
import { Wallet, X } from 'lucide-react';
import { Booking, HallSettings } from '../types/booking';
import {
  formatCurrency,
  formatShortNumericDate,
  getRemainingAmount,
} from '../utils/formatters';

interface PaymentModalProps {
  booking: Booking | null;
  settings: HallSettings;
  onClose: () => void;
  onRecordPayment: (bookingId: string, amount: number, note: string) => void;
}

export function PaymentModal({
  booking,
  settings,
  onClose,
  onRecordPayment,
}: PaymentModalProps) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!booking) return;
    const rem = getRemainingAmount(booking);
    setAmount(rem > 0 ? String(rem) : '');
    setNote('دفعة مالية إضافية');
    setErrorMsg('');
  }, [booking]);

  if (!booking) return null;

  const remaining = getRemainingAmount(booking);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount) || 0;
    if (num <= 0) {
      setErrorMsg('يرجى إدخال مبلغ صحيح أكبر من 0.');
      return;
    }
    if (num > remaining) {
      setErrorMsg(
        `المبلغ المدخل يتجاوز المبلغ المتبقي (${formatCurrency(
          remaining,
          settings.currency
        )}).`
      );
      return;
    }
    onRecordPayment(booking.id, num, note.trim() || 'دفعة مالية');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="luxury-glass max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#E5C158]" aria-hidden="true" />
            <h2 id="payment-modal-title" className="text-base font-bold text-[#F8FAFC]">
              تسجيل دفعة جديدة — {booking.customerName}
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

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="paymentAmount"
                className="text-xs font-semibold text-[#CBD5E1]"
              >
                قيمة الدفعة ({settings.currency})
              </label>
              {remaining > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAmount(String(Math.round(remaining / 2)))}
                    className="text-[11px] font-semibold text-[#94A3B8] hover:text-[#E5C158]"
                  >
                    نصف المتبقي
                  </button>
                  <span aria-hidden="true" className="text-[#475569]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setAmount(String(remaining))}
                    className="text-[11px] font-semibold text-[#E5C158] hover:text-[#F8E7A6]"
                  >
                    سداد المتبقي بالكامل
                  </button>
                </div>
              )}
            </div>
            <input
              id="paymentAmount"
              type="number"
              min="1"
              max={remaining}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-white/[0.1] bg-[#080B11] px-3 font-mono text-base font-semibold text-[#F8FAFC] tabular-nums focus:border-[#D4AF37] focus:outline-none"
            />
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

          {/* Payment History */}
          {booking.payments && booking.payments.length > 0 && (
            <div className="border-t border-white/[0.08] pt-3">
              <p className="mb-2 text-xs font-semibold text-[#94A3B8]">
                سجل الدفعات السابقة ({booking.payments.length})
              </p>
              <div className="max-h-32 divide-y divide-white/[0.06] overflow-y-auto rounded-lg border border-white/[0.06] bg-[#080B11]/60">
                {booking.payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="text-[#CBD5E1]">{p.note || 'دفعة مالية'}</span>
                      <span className="mr-2 font-mono text-[#64748B] tabular-nums">
                        {formatShortNumericDate(p.date)}
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-[#10B981] tabular-nums">
                      {formatCurrency(p.amount, settings.currency)}
                    </span>
                  </div>
                ))}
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
              disabled={remaining <= 0}
              className="min-h-[40px] rounded-lg bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#080B11] hover:bg-[#E5C158] disabled:opacity-50"
            >
              تأكيد الدفعة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
