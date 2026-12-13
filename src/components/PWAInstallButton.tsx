import { useState } from 'react';
import { CheckCircle2, Download, HelpCircle, Monitor, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isNative, isInstalled, canPromptInstall, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isNative) return null;

  if (isInstalled) {
    return (
      <span
        title="التطبيق مثبّت ويعمل في نافذة مستقلة"
        className="hidden items-center gap-1 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-2.5 py-1 text-[11px] font-semibold text-[#10B981] sm:inline-flex whitespace-nowrap"
      >
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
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
          title="تثبيت التطبيق على ويندوز أو الهاتف"
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/12 px-2.5 py-1 text-[11px] font-semibold text-[#F3E5AB] transition-colors hover:bg-[#D4AF37]/22 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">تثبيت التطبيق</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="طريقة التثبيت على ويندوز (Chrome / Edge)"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-[#CBD5E1] transition-colors hover:border-[#D4AF37]/40 hover:text-[#F3E5AB]"
          aria-label="دليل تثبيت التطبيق على الحاسوب"
        >
          <Monitor className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="luxury-glass w-full max-w-md rounded-2xl p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
                <h2 id="pwa-guide-title" className="text-sm font-bold text-[#F8FAFC]">
                  تثبيت QAAATI PRO على Windows والهاتف
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#94A3B8] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[#CBD5E1]">
              <div className="rounded-xl border border-white/[0.08] bg-[#070B14]/70 p-3">
                <p className="font-bold text-[#F3E5AB]">1. على حاسوب Windows (Chrome / Edge):</p>
                <p className="mt-1">
                  اضغط على أيقونة التثبيت في شريط العنوان أعلى المتصفح أو افتح القائمة
                  (&#8942;) واختر «تثبيت قاعتي برو» أو «التطبيقات ← تثبيت هذا الموقع كتطبيق».
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#070B14]/70 p-3">
                <p className="font-bold text-[#F3E5AB]">2. على هاتف Android (Chrome):</p>
                <p className="mt-1">
                  افتح قائمة المتصفح (&#8942;) واختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت
                  التطبيق»، أو ثبّت ملف APK مباشرة.
                </p>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                بعد التثبيت الأول يعمل التطبيق بالكامل بدون إنترنت مع حفظ جميع الحجوزات والدفعات
                في قاعدة البيانات المحلية.
              </p>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="luxury-gold-btn rounded-xl px-4 py-2 text-xs font-bold"
              >
                فهمت
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
