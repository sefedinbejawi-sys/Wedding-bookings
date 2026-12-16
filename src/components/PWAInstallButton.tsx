import { useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isNative, isInstalled, canPromptInstall, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isNative) return null;

  if (isInstalled) {
    return (
      <span
        title="التطبيق مثبّت ويعمل في نافذة مستقلة"
        className="hidden items-center gap-1 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-[#10B981] sm:inline-flex whitespace-nowrap"
      >
        <CheckCircle2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        <span>مثبّت</span>
      </span>
    );
  }

  return (
    <>
      {canPromptInstall ? (
        <button
          type="button"
          onClick={() => {
            void promptInstall();
          }}
          title="تثبيت التطبيق على جهازك"
          className="inline-flex min-h-[32px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/12 px-2.5 py-1 text-[11px] font-semibold text-[#F3E5AB] transition-colors hover:bg-[#D4AF37]/22 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">تثبيت التطبيق</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="تثبيت التطبيق كـ PWA على الهاتف أو الحاسوب"
          className="inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#CBD5E1] transition-colors hover:border-[#D4AF37]/40 hover:text-[#F3E5AB]"
          aria-label="تثبيت التطبيق كـ PWA على الهاتف أو الحاسوب"
        >
          <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
        </button>
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/85 p-4 sm:p-6 backdrop-blur-md pt-[calc(1.5rem+env(safe-area-inset-top,0px))] pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
          >
            <div className="luxury-glass my-auto max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
                  <h2 id="pwa-guide-title" className="text-sm font-bold text-[#F8FAFC]">
                    تثبيت التطبيق على الهاتف والحاسوب
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="إغلاق"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#CBD5E1]">
                <div className="rounded-xl border border-[#D4AF37]/35 bg-[#070B14]/80 p-3.5">
                  <p className="font-bold text-[#F3E5AB] flex items-center gap-1.5">
                    <span>📱 على هاتف Android (متصفح Chrome):</span>
                  </p>
                  <p className="mt-1.5 text-[#E2E8F0]">
                    اضغط على قائمة المتصفح أعلى الشاشة (الثلاث نقاط <span className="font-bold text-white">⋮</span>) ثم اختر:
                  </p>
                  <div className="mt-2 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 p-2 text-center font-bold text-[#F3E5AB]">
                    « إضافة إلى الشاشة الرئيسية » أو « تثبيت التطبيق »
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#070B14]/70 p-3.5">
                  <p className="font-bold text-[#CBD5E1]">
                    💻 على حاسوب Windows (Chrome / Edge):
                  </p>
                  <p className="mt-1 text-[#94A3B8]">
                    اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح، أو من القائمة (⋮) واختر:
                  </p>
                  <div className="mt-2 rounded-lg border border-white/[0.08] bg-white/[0.03] p-2 text-center text-[#CBD5E1]">
                    « تثبيت مواعيدي برو » أو « Apps ← Install this site »
                  </div>
                </div>

                <div className="rounded-lg bg-white/[0.03] p-2.5 text-[11px] text-[#94A3B8] leading-relaxed">
                  💡 يعمل التطبيق بالكامل بدون إنترنت بمجرد التثبيت، مع حفظ جميع المواعيد والدفعات محلياً على جهازك.
                </div>
              </div>

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="luxury-gold-btn rounded-xl px-5 py-2 text-xs font-bold"
                >
                  فهمت، إغلاق
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
