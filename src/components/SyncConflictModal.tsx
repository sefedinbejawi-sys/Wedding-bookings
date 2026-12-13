import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Cloud, Laptop, X } from 'lucide-react';
import { Booking, SyncConflictRecord } from '../types/booking';
import { formatCurrency, formatShortNumericDate, getPeriodLabel } from '../utils/formatters';

interface SyncConflictModalProps {
  conflicts: SyncConflictRecord[];
  currency: string;
  onResolve: (conflictId: string, choice: 'keep_local' | 'keep_remote') => Promise<void>;
  onClose: () => void;
}

export function SyncConflictModal({
  conflicts,
  currency,
  onResolve,
  onClose,
}: SyncConflictModalProps) {
  if (conflicts.length === 0) return null;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-conflict-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/80 p-3 sm:p-5 backdrop-blur-md pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="luxury-glass my-auto max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#F59E0B]" aria-hidden="true" />
            <h2 id="sync-conflict-title" className="text-base font-bold text-[#F8FAFC]">
              تعارضات المزامنة تتطلب قرارك ({conflicts.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-xs text-[#94A3B8]">
          لضمان عدم ضياع أي حجز أو دفعة مالية، لا يقوم النظام بالكتابة فوق التغييرات المتزامنة
          تلقائياً. اختر النسخة المعتمدة لكل تعارض:
        </p>

        <div className="mt-4 space-y-4">
          {conflicts.map((conflict) => {
            const localBk = conflict.localVersion as unknown as Partial<Booking>;
            const remoteBk = conflict.remoteVersion as unknown as Partial<Booking>;
            return (
              <div
                key={conflict.id}
                className="rounded-xl border border-[#F59E0B]/35 bg-[#070B14]/75 p-4 space-y-3"
              >
                <p className="text-xs font-bold text-[#FDE68A]">{conflict.reason}</p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-white/[0.1] bg-white/[0.03] p-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-[#E5C158]">
                      <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>النسخة المحلية (هذا الجهاز)</span>
                    </div>
                    <p className="font-semibold text-white">{localBk.customerName || '—'}</p>
                    <p className="text-[#94A3B8]">
                      {localBk.date ? formatShortNumericDate(localBk.date) : '—'} ·{' '}
                      {localBk.period ? getPeriodLabel(localBk.period) : '—'}
                    </p>
                    <p className="font-mono text-[#10B981]">
                      المدفوع: {formatCurrency(localBk.paidAmount || 0, currency)} /{' '}
                      {formatCurrency(localBk.totalAmount || 0, currency)}
                    </p>
                    <button
                      type="button"
                      onClick={() => void onResolve(conflict.id, 'keep_local')}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/15 py-1.5 font-bold text-[#F3E5AB] hover:bg-[#D4AF37]/25"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>اعتماد النسخة المحلية</span>
                    </button>
                  </div>

                  <div className="rounded-lg border border-white/[0.1] bg-white/[0.03] p-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-[#38BDF8]">
                      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>النسخة القادمة (السحابة)</span>
                    </div>
                    <p className="font-semibold text-white">{remoteBk.customerName || '—'}</p>
                    <p className="text-[#94A3B8]">
                      {remoteBk.date ? formatShortNumericDate(remoteBk.date) : '—'} ·{' '}
                      {remoteBk.period ? getPeriodLabel(remoteBk.period) : '—'}
                    </p>
                    <p className="font-mono text-[#10B981]">
                      المدفوع: {formatCurrency(remoteBk.paidAmount || 0, currency)} /{' '}
                      {formatCurrency(remoteBk.totalAmount || 0, currency)}
                    </p>
                    <button
                      type="button"
                      onClick={() => void onResolve(conflict.id, 'keep_remote')}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/15 py-1.5 font-bold text-[#BAE6FD] hover:bg-[#38BDF8]/25"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>اعتماد النسخة السحابية</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}
