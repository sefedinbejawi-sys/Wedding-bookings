export type BgThemeId =
  | 'emerald'
  | 'obsidian'
  | 'petrol'
  | 'burgundy'
  | 'indigo'
  | 'midnight';

export interface BgThemeOption {
  id: BgThemeId;
  label: string;
  swatchPrimary: string;
  swatchSecondary: string;
  themeColor: string;
}

export const BG_THEME_STORAGE_KEY = 'mawaidi_bg_theme_v1';
export const DEFAULT_BG_THEME: BgThemeId = 'emerald';
export const THEME_CHANGE_EVENT = 'mawaidi-theme-change';

export const BACKGROUND_THEMES: BgThemeOption[] = [
  {
    id: 'emerald',
    label: 'زمردي داكن',
    swatchPrimary: '#041511',
    swatchSecondary: '#0E3127',
    themeColor: '#041511',
  },
  {
    id: 'obsidian',
    label: 'فحمي أوبسيديان',
    swatchPrimary: '#0A0A0D',
    swatchSecondary: '#1B1B22',
    themeColor: '#0A0A0D',
  },
  {
    id: 'petrol',
    label: 'بترولي عميق',
    swatchPrimary: '#05131A',
    swatchSecondary: '#0F2F3B',
    themeColor: '#05131A',
  },
  {
    id: 'burgundy',
    label: 'عنابي مخملي',
    swatchPrimary: '#14070D',
    swatchSecondary: '#2C101D',
    themeColor: '#14070D',
  },
  {
    id: 'indigo',
    label: 'بنفسجي ليلي',
    swatchPrimary: '#0D091A',
    swatchSecondary: '#20173A',
    themeColor: '#0D091A',
  },
  {
    id: 'midnight',
    label: 'كحلي كلاسيكي',
    swatchPrimary: '#070B14',
    swatchSecondary: '#111827',
    themeColor: '#070B14',
  },
];

function isValidThemeId(val: string | null): val is BgThemeId {
  return BACKGROUND_THEMES.some((t) => t.id === val);
}

export function getStoredBgTheme(): BgThemeId {
  try {
    const saved = localStorage.getItem(BG_THEME_STORAGE_KEY);
    return isValidThemeId(saved) ? saved : DEFAULT_BG_THEME;
  } catch {
    return DEFAULT_BG_THEME;
  }
}

export function applyBgTheme(themeId: BgThemeId): void {
  const theme =
    BACKGROUND_THEMES.find((t) => t.id === themeId) || BACKGROUND_THEMES[0];

  try {
    localStorage.setItem(BG_THEME_STORAGE_KEY, theme.id);
  } catch {
    // Ignore storage quota / privacy mode errors for UI preference
  }

  if (typeof document !== 'undefined') {
    document.documentElement.dataset.bgTheme = theme.id;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme.themeColor);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<BgThemeId>(THEME_CHANGE_EVENT, { detail: theme.id })
    );
  }
}

export function initBgTheme(): BgThemeId {
  const initial = getStoredBgTheme();
  applyBgTheme(initial);
  return initial;
}
