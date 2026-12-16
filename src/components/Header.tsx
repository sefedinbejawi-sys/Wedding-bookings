import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarCheck,
  CalendarDays,
  Check,
  Lock,
  Palette,
  Plus,
  Settings,
} from 'lucide-react';
import { ActiveView } from '../types/booking';
import { formatTrialCountdown, LicenseMode } from '../utils/license';
import {
  applyBgTheme,
  BACKGROUND_THEMES,
  BgThemeId,
  getStoredBgTheme,
  THEME_CHANGE_EVENT,
} from '../utils/theme';
import appLogoUrl from '../assets/images/app_icon_logo_1796975351178.jpg';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  hallName: string;
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  onNewBooking: () => void;
  onOpenAlertsDrawer: () => void;
  alertsCount: number;
  licenseMode: LicenseMode;
  trialRemainingMs?: number | null;
  pinEnabled?: boolean;
  onTriggerPinLock?: () => void;
}

export function Header({
  hallName,
  activeView,
  onChangeView,
  onNewBooking,
  onOpenAlertsDrawer,
  alertsCount,
  licenseMode,
  trialRemainingMs,
  pinEnabled,
  onTriggerPinLock,
}: HeaderProps) {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [currentTheme, setCurrentTheme] = useState<BgThemeId>(() =>
    getStoredBgTheme()
  );
  const themeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncTheme = (e: Event) => {
      const custom = e as CustomEvent<BgThemeId>;
      if (custom.detail) {
        setCurrentTheme(custom.detail);
      } else {
        setCurrentTheme(getStoredBgTheme());
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, syncTheme);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, syncTheme);
  }, []);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [themeMenuOpen]);

  const navItems: {
    id: ActiveView;
    label: string;
    icon: typeof CalendarCheck;
  }[] = [
    { id: 'bookings', label: 'المواعيد', icon: CalendarCheck },
    { id: 'calendar', label: 'التقويم', icon: CalendarDays },
    { id: 'reports', label: 'التقارير المالية', icon: BarChart3 },
    { id: 'settings', label: 'الإعدادات', icon: Settings },
  ];

  const isTrialLow =
    typeof trialRemainingMs === 'number' && trialRemainingMs <= 5 * 60 * 1000;

  return (
    <header className="no-print sticky top-0 z-30 border-b border-[#D4AF37]/20 bg-[var(--app-header-bg)] pt-[max(0.35rem,env(safe-area-inset-top,0px))] backdrop-blur-xl transition-colors duration-200">
      {/* Row 1: Strict Non-Overlapping Mobile-First Flex Bar */}
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3 lg:px-8">
        {/* Zone 1: Brand App Logo + Truncating Hall Wordmark */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeView('bookings')}
            title={hallName}
            className="flex min-w-0 max-w-full items-center gap-2 text-right transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
          >
            <img
              src={appLogoUrl}
              alt="شعار التطبيق"
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-xl border border-[#D4AF37]/45 bg-[#070B14] object-cover shadow-sm sm:h-10 sm:w-10"
            />
            <span className="luxury-gold-text min-w-0 max-w-[125px] xs:max-w-[170px] sm:max-w-none truncate text-sm font-bold tracking-tight sm:text-xl whitespace-nowrap">
              {hallName}
            </span>
          </button>

          {licenseMode === 'trial' && (
            <button
              type="button"
              onClick={() => onChangeView('settings')}
              title="نسخة تجريبية (30 دقيقة) — اضغط للترقية"
              className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors sm:inline-flex whitespace-nowrap ${
                isTrialLow
                  ? 'border-[#EF4444]/45 bg-[#EF4444]/15 text-[#FCA5A5] hover:bg-[#EF4444]/25'
                  : 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B] hover:bg-[#F59E0B]/20'
              }`}
            >
              <span>تجريبية</span>
              {typeof trialRemainingMs === 'number' && (
                <span dir="ltr" className="font-mono tabular-nums">
                  {formatTrialCountdown(trialRemainingMs)}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Zone 2 (Desktop): Pill-Style Navigation Tabs with Icons */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden items-center gap-1.5 rounded-full border border-white/[0.08] bg-black/25 p-1 md:flex"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                  isActive
                    ? 'bg-gradient-to-l from-[#D4AF37] to-[#E9CC70] text-[#070B14] shadow-sm'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Offline Status, PWA Install, Theme Picker, Bell, PIN Lock & Primary Action */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <OfflineIndicator />
          <PWAInstallButton />

          <div ref={themeMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setThemeMenuOpen((prev) => !prev)}
              aria-label="تغيير لون الخلفية"
              aria-expanded={themeMenuOpen}
              title="تغيير لون الخلفية"
              className="inline-flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-black/30 text-[#E5C158] transition-colors hover:border-[#D4AF37]/55 hover:text-[#F3E5AB]"
            >
              <Palette className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                aria-label="ألوان الخلفية"
                className="luxury-glass absolute left-0 top-full z-40 mt-2 w-52 rounded-xl p-2 shadow-2xl"
              >
                <p className="px-2 py-1 text-[11px] font-bold text-[#F3E5AB]">
                  لون الخلفية
                </p>
                <div className="mt-1 space-y-1">
                  {BACKGROUND_THEMES.map((theme) => {
                    const active = currentTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          applyBgTheme(theme.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#D4AF37]/18 text-[#F3E5AB]'
                            : 'text-[#CBD5E1] hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="h-4 w-4 shrink-0 rounded-full border border-[#D4AF37]/50"
                            style={{
                              background: `linear-gradient(135deg, ${theme.swatchPrimary}, ${theme.swatchSecondary})`,
                            }}
                          />
                          <span>{theme.label}</span>
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {pinEnabled && onTriggerPinLock && (
            <button
              type="button"
              onClick={onTriggerPinLock}
              aria-label="قفل الشاشة برمز PIN"
              title="قفل الشاشة برمز PIN"
              className="inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-black/30 text-[#CBD5E1] transition-colors hover:border-[#D4AF37]/45 hover:text-[#F3E5AB]"
            >
              <Lock className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAlertsDrawer}
            aria-label={`التنبيهات (${alertsCount})`}
            title="مركز التنبيهات"
            className="relative inline-flex h-8 w-8 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/25 bg-black/30 text-[#E5C158] transition-colors hover:border-[#D4AF37]/55 hover:text-[#F3E5AB]"
          >
            <Bell className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            {alertsCount > 0 && (
              <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#EF4444] px-1 font-mono text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-[var(--app-bg-solid)]">
                {alertsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onNewBooking}
            className="luxury-gold-btn inline-flex min-h-[34px] sm:min-h-[40px] shrink-0 items-center gap-1 sm:gap-1.5 rounded-xl px-2.5 py-1.5 sm:px-4 sm:py-2 text-xs font-bold active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3E5AB] sm:text-sm whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" aria-hidden="true" />
            <span>موعد جديد</span>
          </button>
        </div>
      </div>

      {/* Row 2 (Mobile): Horizontal Scrollable Pill Tabs with Icons */}
      <nav
        aria-label="تنقل الجوال"
        className="flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.06] px-3.5 py-2 md:hidden"
      >
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeView(item.id)}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-gradient-to-l from-[#D4AF37] to-[#E9CC70] text-[#070B14]'
                  : 'border border-white/[0.08] bg-[#0D1426]/70 text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
