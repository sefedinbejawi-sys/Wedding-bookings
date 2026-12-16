import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { Booking, HallSettings } from '../types/booking';
import {
  formatArabicDate,
  formatCurrency,
  formatNumber,
  formatShortNumericDate,
  getPeriodLabel,
  getRemainingAmount,
  getStatusLabel,
  getTodayString,
} from '../utils/formatters';

interface ReceiptPrintModalProps {
  booking: Booking | null;
  settings: HallSettings;
  onClose: () => void;
}

export function ReceiptPrintModal({
  booking,
  settings,
  onClose,
}: ReceiptPrintModalProps) {
  if (!booking) return null;

  const remaining = getRemainingAmount(booking);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/85 p-3 sm:p-5 backdrop-blur-md pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))] print:static print:block print:bg-white print:p-0"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-auto max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#0E131D] shadow-2xl print-only-sheet">
        {/* Top Modal Controls (hidden on print) */}
        <div className="no-print flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <h2 id="receipt-modal-title" className="text-sm font-bold text-[#F8FAFC]">
            معاينة وصل الموعد المالي ({booking.receiptNumber})
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#080B11] hover:bg-[#E5C158]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable Crisp Paper Sheet */}
        <div className="m-4 rounded-lg bg-white p-6 text-slate-900 sm:p-8 print:m-0 print:rounded-none print:p-2">
          {/* Receipt Header */}
          <div className="flex flex-col justify-between gap-4 border-b-2 border-slate-900 pb-5 sm:flex-row sm:items-start">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                {settings.hallName}
              </h1>
              {settings.hallAddress && (
                <p className="mt-1 text-xs text-slate-600">
                  {settings.hallAddress}
                </p>
              )}
              {settings.hallPhone && (
                <p className="mt-0.5 text-xs text-slate-600">
                  هاتف الإدارة:{' '}
                  <span dir="ltr" className="font-mono">
                    {settings.hallPhone}
                  </span>
                </p>
              )}
            </div>

            <div className="text-right sm:text-left">
              <p className="text-lg font-bold text-amber-700">وصل حجز موعد ومقبوضات</p>
              <p className="mt-1 font-mono text-xs text-slate-700 tabular-nums">
                رقم الوصل: {booking.receiptNumber}
              </p>
              <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                تاريخ التحرير: {formatShortNumericDate(getTodayString())}
              </p>
            </div>
          </div>

          {/* Customer & Appointment Details */}
          <div className="mt-6 grid grid-cols-1 gap-4 border-b border-slate-200 pb-6 sm:grid-cols-2">
            <div className="space-y-2 text-sm">
              <p>
                <span className="font-semibold text-slate-500">اسم العميل / المستفيد: </span>
                <span className="font-bold text-slate-900">{booking.customerName}</span>
              </p>
              <p>
                <span className="font-semibold text-slate-500">رقم الهاتف: </span>
                <span dir="ltr" className="font-mono font-semibold text-slate-900">
                  {booking.phone}
                </span>
              </p>
              {booking.serviceType && (
                <p>
                  <span className="font-semibold text-slate-500">نوع الخدمة: </span>
                  <span className="font-bold text-slate-900">{booking.serviceType}</span>
                </p>
              )}
              <p>
                <span className="font-semibold text-slate-500">عدد الأشخاص: </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatNumber(booking.guestsCount)}
                </span>
              </p>
            </div>

            <div className="space-y-2 text-sm">
              <p>
                <span className="font-semibold text-slate-500">تاريخ الموعد: </span>
                <span className="font-bold text-slate-900">
                  {formatArabicDate(booking.date)}
                </span>
              </p>
              <p>
                <span className="font-semibold text-slate-500">الوقت والفترة: </span>
                <span className="font-bold text-slate-900">
                  {booking.appointmentTime ? `${booking.appointmentTime} · ` : ''}
                  {getPeriodLabel(booking.period)}
                </span>
              </p>
              <p>
                <span className="font-semibold text-slate-500">حالة الموعد: </span>
                <span className="font-bold text-slate-800">
                  {getStatusLabel(booking.status)}
                </span>
              </p>
            </div>
          </div>

          {booking.notes && (
            <div className="mt-4 border-b border-slate-200 pb-4 text-sm">
              <span className="font-semibold text-slate-500">تفاصيل وملاحظات: </span>
              <span className="text-slate-800">{booking.notes}</span>
            </div>
          )}

          {/* Financial Table */}
          <div className="mt-6">
            <h3 className="mb-3 text-sm font-bold text-slate-800">
              التفاصيل المالية والدفعات
            </h3>
            <table className="w-full border-collapse border border-slate-300 text-right text-sm">
              <tbody>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-slate-700">
                    المبلغ الكامل المتفق عليه
                  </td>
                  <td className="px-4 py-2.5 text-left font-mono font-bold text-slate-900 tabular-nums">
                    {formatCurrency(booking.totalAmount, settings.currency)}
                  </td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className="px-4 py-2.5 font-semibold text-slate-700">
                    إجمالي المبلغ المدفوع
                  </td>
                  <td className="px-4 py-2.5 text-left font-mono font-bold text-emerald-700 tabular-nums">
                    {formatCurrency(booking.paidAmount, settings.currency)}
                  </td>
                </tr>
                <tr className="bg-amber-50/70">
                  <td className="px-4 py-3 font-bold text-slate-900">
                    المبلغ الباقي للدفع
                  </td>
                  <td
                    className={`px-4 py-3 text-left font-mono text-base font-bold tabular-nums ${
                      remaining > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    {remaining > 0
                      ? formatCurrency(remaining, settings.currency)
                      : 'خالص بالكامل (0)'}
                  </td>
                </tr>
              </tbody>
            </table>

            {booking.payments && booking.payments.length > 0 && (
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-semibold text-slate-600">
                  تفصيل الحركات والدفعات المستلمة:
                </p>
                <div className="divide-y divide-slate-200 border border-slate-200 text-xs">
                  {booking.payments.map((p) => {
                    const isRev = p.kind === 'reversal' || p.amount < 0;
                    return (
                      <div key={p.id} className="flex items-center justify-between px-3 py-1.5">
                        <span className={isRev ? 'text-rose-700' : 'text-slate-700'}>
                          {p.note || 'دفعة مالية'} ({formatShortNumericDate(p.date)})
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            isRev ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {isRev ? '-' : ''}
                          {formatCurrency(Math.abs(p.amount), settings.currency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {settings.contractTerms && (
            <div className="mt-5 rounded border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
              <p className="mb-1 font-bold text-slate-800">شروط وبنود الموعد:</p>
              <p className="whitespace-pre-line">{settings.contractTerms}</p>
            </div>
          )}

          {/* Signatures */}
          <div className="mt-10 grid grid-cols-2 gap-8 border-t border-slate-200 pt-6 text-center text-xs font-semibold text-slate-600">
            <div>
              <p>توقيع وختم الإدارة</p>
              <div className="mt-10 border-b border-dashed border-slate-300" />
            </div>
            <div>
              <p>توقيع العميل بالموافقة</p>
              <div className="mt-10 border-b border-dashed border-slate-300" />
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
