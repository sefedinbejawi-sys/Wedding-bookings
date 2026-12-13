import { useEffect, useState } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

export function OfflineIndicator() {
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [updateSwFn, setUpdateSwFn] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
    try {
      updateSW = registerSW({
        onNeedRefresh() {
          setNeedsRefresh(true);
        },
        onOfflineReady() {
          // App shell cached safely for offline operation
        },
      });
      setUpdateSwFn(() => async () => {
        await updateSW?.(true);
      });
    } catch {
      // Ignore in test / Capacitor native asset contexts if SW unsupported
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div className="flex items-center gap-1.5">
      {!online ? (
        <span
          role="status"
          title="التطبيق يعمل محلياً دون إنترنت"
          className="inline-flex items-center gap-1 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] whitespace-nowrap"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" aria-hidden="true" />
          <span className="hidden sm:inline">دون إنترنت</span>
        </span>
      ) : (
        <span
          title="متصل بالإنترنت"
          className="hidden items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-[#94A3B8] lg:inline-flex whitespace-nowrap"
        >
          <Wifi className="h-3 w-3 text-[#10B981]" aria-hidden="true" />
          <span>متصل</span>
        </span>
      )}

      {needsRefresh && updateSwFn && (
        <button
          type="button"
          onClick={() => {
            void updateSwFn();
          }}
          className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/20 px-2.5 py-1 text-[11px] font-bold text-[#F3E5AB] hover:bg-[#D4AF37]/30 whitespace-nowrap"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span>تحديث متاح</span>
        </button>
      )}
    </div>
  );
}
