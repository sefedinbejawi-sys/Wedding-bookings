import { useEffect, useMemo, useState } from 'react';
import { Award, Clock, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import {
  isV2LicenseFormat,
  verifyV2LicenseToken,
} from '../services/licenseV2Service';
import {
  formatTrialCountdown,
  getTrialStatus,
  LicenseState,
  TRIAL_LICENSE_KEY,
  validateLicenseKey,
} from '../utils/license';
import { LuxuryBackdrop } from './LuxuryBackdrop';
import appLogoUrl from '../assets/images/app_icon_logo_1796975351178.jpg';

interface ActivationGateProps {
  hallName: string;
  trialExpiredNotice?: boolean;
  onActivate: (state: LicenseState) => void;
}

export function ActivationGate({
  hallName,
  trialExpiredNotice,
  onActivate,
}: ActivationGateProps) {
  const [keyInput, setKeyInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [trialStatus, setTrialStatus] = useState(() => getTrialStatus());
  const [v2Preview, setV2Preview] = useState<{
    valid: boolean;
    hallName?: string;
  } | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    const sync = () => setTrialStatus(getTrialStatus());
    sync();
    if (!trialStatus.hasStarted || trialStatus.expired) return;
    const interval = window.setInterval(sync, 1000);
    return () => window.clearInterval(interval);
  }, [trialStatus.hasStarted, trialStatus.expired]);

  const isTrialExpired = Boolean(trialExpiredNotice || trialStatus.expired);

  const legacyPreview = useMemo(() => {
    const trimmed = keyInput.trim();
    if (!trimmed || isV2LicenseFormat(trimmed)) return null;
    return validateLicenseKey(trimmed);
  }, [keyInput]);

  useEffect(() => {
    const trimmed = keyInput.trim();
    if (!trimmed || !isV2LicenseFormat(trimmed)) {
      setV2Preview(null);
      return;
    }
    let cancelled = false;
    void verifyV2LicenseToken(trimmed).then((res) => {
      if (!cancelled) {
        setV2Preview(
          res.valid && res.payload
            ? { valid: true, hallName: res.payload.hallName }
            : { valid: false }
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [keyInput]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setErrorMsg('يرجى إدخال رمز التفعيل.');
      return;
    }

    if (isV2LicenseFormat(trimmed)) {
      setIsVerifying(true);
      try {
        const v2Res = await verifyV2LicenseToken(trimmed);
        if (!v2Res.valid || !v2Res.payload) {
          setErrorMsg(v2Res.reason || 'رمز ترخيص V2 غير صالح.');
          return;
        }
        setErrorMsg('');
        onActivate({
          activated: true,
          format: 'v2',
          mode: 'full',
          key: trimmed,
          activatedAt: new Date().toISOString(),
          licensedHallName: v2Res.payload.hallName,
          licensedHallId: v2Res.payload.hallId,
          licenseId: v2Res.payload.licenseId,
          plan: v2Res.payload.plan,
          allowedDevices: v2Res.payload.allowedDevices,
          expiresAt: v2Res.payload.expiresAt ?? null,
        });
      } finally {
        setIsVerifying(false);
      }
      return;
    }

    const res = validateLicenseKey(trimmed);
    if (!res.valid || !res.mode || !res.normalizedKey) {
      setErrorMsg(res.reason || 'رمز التفعيل غير صالح.');
      if (res.trialExpired) {
        setTrialStatus(getTrialStatus());
      }
      return;
    }

    setErrorMsg('');
    onActivate({
      activated: true,
      format: 'legacy',
      mode: res.mode,
      key: res.normalizedKey,
      activatedAt: new Date().toISOString(),
      licensedHallName: res.licensedHallName,
    });
  };

  const handleUseTrial = () => {
    if (isTrialExpired) return;
    setKeyInput(TRIAL_LICENSE_KEY);
    setErrorMsg('');
  };

  const previewHallName =
    (v2Preview?.valid && v2Preview.hallName) ||
    (legacyPreview?.valid && legacyPreview.licensedHallName) ||
    null;

  const displayHallName = previewHallName || hallName;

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
            {isTrialExpired
              ? 'انتهت الفترة التجريبية للبرنامج'
              : 'مواعيدي برو — نظام إدارة المواعيد'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">
            {isTrialExpired
              ? 'تم إيقاف الوصول مؤقتاً بعد انقضاء 30 دقيقة. جميع مواعيدك وحجوزاتك محفوظة بأمان، أدخل رمز التفعيل الكامل لفتح البرنامج.'
              : 'منصة شاملة لإدارة المواعيد والعملاء والدفعات لجميع الأنشطة. أدخل رمز التفعيل الخاص بنشاطك أو استخدم الكود التجريبي لمدة 30 دقيقة.'}
          </p>
        </div>

        {isTrialExpired && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/45 bg-[#F59E0B]/12 px-3.5 py-3 text-xs leading-relaxed text-[#FDE68A]"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
            <span>
              انتهت مدة الكود التجريبي (30 دقيقة). يتطلب فتح التطبيق الآن رمز التفعيل
              الكامل الخاص بنشاطك.
            </span>
          </div>
        )}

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
              رمز التفعيل أو شهادة الترخيص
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
              placeholder={
                isTrialExpired
                  ? 'أدخل رمز التفعيل الكامل لفتح البرنامج'
                  : 'أدخل رمز التفعيل الخاص بك'
              }
              className="min-h-[46px] w-full rounded-xl border border-[#D4AF37]/30 bg-[#070B14]/90 px-4 text-center font-mono text-sm font-semibold tracking-wide text-[#F3E5AB] placeholder-[#475569] focus:border-[#E5C158] focus:outline-none"
            />
          </div>

          {previewHallName && (
            <div
              role="status"
              className="flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-gradient-to-l from-[#D4AF37]/20 via-[#D4AF37]/10 to-[#F3E5AB]/15 px-3.5 py-2.5 text-xs font-bold text-[#F3E5AB] shadow-sm"
            >
              <Award className="h-4 w-4 shrink-0 text-[#E5C158]" aria-hidden="true" />
              <span>اسم الجهة المرخّصة: {previewHallName}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="luxury-gold-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold shadow-lg disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {isVerifying
                ? 'جاري التحقق...'
                : isTrialExpired
                ? 'تفعيل النسخة الكاملة'
                : 'تفعيل وفتح النظام'}
            </span>
          </button>
        </form>

        {/* Trial Key Box (hidden/locked once 30 minutes expire) */}
        {!isTrialExpired && (
          <div className="mt-6 rounded-xl border border-[#D4AF37]/20 bg-[#070B14]/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5C158]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>كود تجريبي (لمدة 30 دقيقة)</span>
              </div>
              <button
                type="button"
                onClick={handleUseTrial}
                className="text-xs font-semibold text-[#F3E5AB] underline underline-offset-4 hover:text-white"
              >
                تعبئة الكود تلقائياً
              </button>
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="font-mono text-xs text-[#CBD5E1]" dir="ltr">
                {TRIAL_LICENSE_KEY}
              </p>
              {trialStatus.hasStarted && (
                <span
                  dir="ltr"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#F59E0B] tabular-nums"
                >
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatTrialCountdown(trialStatus.remainingMs)}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-[#94A3B8]">
              يمنحك الكود التجريبي 30 دقيقة لاختبار جميع المزايا، وبعدها يُقفل البرنامج
              تلقائياً حتى يتم التفعيل الكلي مع الحفاظ على بياناتك.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
