import { useState } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { LuxuryBackdrop } from './LuxuryBackdrop';
import appLogoUrl from '../assets/images/app_icon_logo_1796975351178.jpg';

interface PinLockGateProps {
  hallName: string;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onUnlocked: () => void;
}

export function PinLockGate({
  hallName,
  onVerifyPin,
  onUnlocked,
}: PinLockGateProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || checking) return;
    setChecking(true);
    setError('');
    try {
      const ok = await onVerifyPin(pin.trim());
      if (ok) {
        setPin('');
        onUnlocked();
      } else {
        setError('رمز القفل غير صحيح. يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 text-[#F4F5F7]">
      <LuxuryBackdrop />
      <div className="luxury-glass relative z-10 w-full max-w-sm rounded-2xl p-6 text-center shadow-2xl sm:p-7">
        <img
          src={appLogoUrl}
          alt={hallName}
          className="mx-auto h-14 w-14 rounded-2xl border border-[#D4AF37]/45 bg-[#070B14] object-cover"
        />
        <h1 className="luxury-gold-text mt-3 text-base font-bold">{hallName}</h1>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-[#94A3B8]">
          <Lock className="h-3.5 w-3.5 text-[#E5C158]" aria-hidden="true" />
          <span>الجلسة محمية برمز القفل المحلي (PIN)</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          {error && (
            <div className="flex items-center justify-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <input
            type="password"
            inputMode="numeric"
            dir="ltr"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="••••"
            aria-label="أدخل رمز القفل"
            className="min-h-[46px] w-full rounded-xl border border-[#D4AF37]/30 bg-[#070B14]/90 px-4 text-center font-mono text-lg tracking-[0.4em] text-[#F3E5AB] focus:border-[#D4AF37] focus:outline-none"
          />

          <button
            type="submit"
            disabled={checking}
            className="luxury-gold-btn min-h-[44px] w-full rounded-xl text-sm font-bold disabled:opacity-60"
          >
            {checking ? 'جاري التحقق...' : 'فتح التطبيق'}
          </button>
        </form>
      </div>
    </div>
  );
}
