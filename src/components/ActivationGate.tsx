import { useMemo, useState } from 'react';
import { Award, ShieldCheck, Sparkles } from 'lucide-react';
import {
  LicenseState,
  TRIAL_LICENSE_KEY,
  validateLicenseKey,
} from '../utils/license';
import { LuxuryBackdrop } from './LuxuryBackdrop';
import appLogoUrl from '../assets/images/app_icon_logo_1796975351178.jpg';

interface ActivationGateProps {
  hallName: string;
  onActivate: (state: LicenseState) => void;
}

export function ActivationGate({ hallName, onActivate }: ActivationGateProps) {
  const [keyInput, setKeyInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const liveValidation = useMemo(() => {
    if (!keyInput.trim()) return null;
    return validateLicenseKey(keyInput);
  }, [keyInput]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateLicenseKey(keyInput);
    if (!res.valid || !res.mode || !res.normalizedKey) {
      setErrorMsg(res.reason || 'رمز التفعيل غير صالح.');
      return;
    }

    setErrorMsg('');
    onActivate({
      activated: true,
      mode: res.mode,
      key: res.normalizedKey,
      activatedAt: new Date().toISOString(),
      licensedHallName: res.licensedHallName,
    });
  };

  const handleUseTrial = () => {
    setKeyInput(TRIAL_LICENSE_KEY);
    setErrorMsg('');
  };

  const displayHallName =
    liveValidation?.valid && liveValidation.licensedHallName
      ? liveValidation.licensedHallName
      : hallName;

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 pt-[calc(2rem+env(safe-area-inset-top,0px))] pb-[calc(2rem+env(safe-area-inset-bottom,0px))] text-[#F4F5F7]">
      <LuxuryBackdrop />

      <div className="luxury-glass relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl sm:p-8">
        <div className="flex flex-col items-center text-center">
          <img
            src={appLogoUrl}
            alt={displayHallName}
            referrerPolicy="no-referrer"
            className="h-16 w-16 rounded-2xl border border-[#D4AF37]/45 bg-[#070B14] object-cover shadow-lg"
          />

          <p className="luxury-gold-text mt-4 text-sm font-bold">
            {displayHallName}
          </p>
          <h1 className="mt-1 text-xl font-bold text-[#F8FAFC] sm:text-2xl">
            تفعيل نظام إدارة الحجوزات
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
            أدخل رمز التفعيل الخاص بقاعتك لفتح لوحة التحكم الكاملة، أو استخدم الكود
            التجريبي لتجربة جميع المزايا فوراً.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#FCA5A5]"
            >
              {errorMsg}
            </div>
          )}

          <div>
            <label
              htmlFor="licenseKeyInput"
              className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
            >
              رمز التفعيل
            </label>
            <input
              id="licenseKeyInput"
              type="text"
              dir="ltr"
              required
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={keyInput}
              onChange={(e) => {
                setKeyInput(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="أدخل رمز التفعيل الخاص بك"
              className="min-h-[46px] w-full rounded-xl border border-[#D4AF37]/30 bg-[#070B14]/90 px-4 text-center font-mono text-sm font-semibold tracking-wide text-[#F3E5AB] placeholder-[#475569] focus:border-[#E5C158] focus:outline-none"
            />
          </div>

          {liveValidation?.valid && liveValidation.licensedHallName && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-gradient-to-l from-[#D4AF37]/20 via-[#D4AF37]/10 to-[#F3E5AB]/15 px-3.5 py-2.5 text-xs font-bold text-[#F3E5AB] shadow-sm"
            >
              <Award className="h-4 w-4 shrink-0 text-[#E5C158]" aria-hidden="true" />
              <span>اسم القاعة المرخّصة: {liveValidation.licensedHallName}</span>
            </div>
          )}

          <button
            type="submit"
            className="luxury-gold-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold shadow-lg"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>تفعيل وفتح النظام</span>
          </button>
        </form>

        {/* Effortless Trial Key Hint */}
        <div className="mt-6 rounded-xl border border-[#D4AF37]/20 bg-[#070B14]/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5C158]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>كود تجريبي للمعاينة</span>
            </div>
            <button
              type="button"
              onClick={handleUseTrial}
              className="text-xs font-semibold text-[#F3E5AB] underline underline-offset-4 hover:text-white"
            >
              تعبئة الكود تلقائياً
            </button>
          </div>
          <p className="mt-2 font-mono text-xs text-[#CBD5E1]" dir="ltr">
            {TRIAL_LICENSE_KEY}
          </p>
          <p className="mt-1.5 text-[11px] text-[#94A3B8]">
            يتيح لك الكود التجريبي اختبار كامل النظام مع حفظ بياناتك محلياً، ويمكنك
            الترقية برمز التفعيل الكامل من الإعدادات في أي وقت.
          </p>
        </div>
      </div>
    </div>
  );
}
