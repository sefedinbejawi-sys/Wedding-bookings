export type LicenseMode = 'trial' | 'full';

export interface LicenseState {
  activated: boolean;
  mode: LicenseMode;
  key: string;
  activatedAt: string;
  licensedHallName?: string;
}

export const TRIAL_LICENSE_KEY = 'HALL-TRIAL-2026';
const LICENSE_STORAGE_KEY = 'banquet_hall_license_v1';
const CHECKSUM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VERIFICATION_SEED = 'ELOUED-HALL-2026-SECRET';

export function normalizeLicenseKey(raw: string): string {
  const compact = raw
    .trim()
    .replace(/[\s\u200B-\u200F\u202A-\u202E\uFEFF]+/g, '');
  if (!compact) return '';
  if (compact.toUpperCase() === TRIAL_LICENSE_KEY) {
    return TRIAL_LICENSE_KEY;
  }
  const dotIdx = compact.indexOf('.');
  if (dotIdx !== -1) {
    const leftPart = compact.slice(0, dotIdx).toUpperCase();
    const encodedHall = compact.slice(dotIdx + 1);
    return `${leftPart}.${encodedHall}`;
  }
  return compact.toUpperCase();
}

function decodeBase64UrlUtf8(encoded: string): string | null {
  if (!encoded || !/^[A-Za-z0-9_-]+={0,2}$/.test(encoded)) {
    return null;
  }
  try {
    const base64 = encoded
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .replace(/=+$/, '');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8', { fatal: true })
      .decode(bytes)
      .trim();
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}

function computeFnv1aChecksum(corePart: string, encodedHall: string): string {
  const input = `${corePart}|${encodedHall}|${VERIFICATION_SEED}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  const len = CHECKSUM_ALPHABET.length;
  const c1 = CHECKSUM_ALPHABET[unsigned % len];
  const c2 = CHECKSUM_ALPHABET[Math.floor(unsigned / len) % len];
  const c3 = CHECKSUM_ALPHABET[Math.floor(unsigned / (len * len)) % len];
  return `${c1}${c2}${c3}`;
}

export interface KeyValidationResult {
  valid: boolean;
  mode?: LicenseMode;
  normalizedKey?: string;
  licensedHallName?: string;
  reason?: string;
}

export function validateLicenseKey(rawKey: string): KeyValidationResult {
  const normalized = normalizeLicenseKey(rawKey);
  if (!normalized) {
    return { valid: false, reason: 'يرجى إدخال رمز التفعيل.' };
  }

  if (normalized === TRIAL_LICENSE_KEY) {
    return {
      valid: true,
      mode: 'trial',
      normalizedKey: TRIAL_LICENSE_KEY,
    };
  }

  const invalidResult: KeyValidationResult = {
    valid: false,
    reason: 'رمز التفعيل غير صالح. يرجى التأكد من الرمز والمحاولة مرة أخرى.',
  };

  const parts = normalized.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return invalidResult;
  }

  const [leftPart, encodedHall] = parts;
  const leftPattern = /^(HALL-[A-Z0-9]{4})-([A-Z0-9]{3})$/;
  const match = leftPart.match(leftPattern);
  if (!match) {
    return invalidResult;
  }

  const licensedHallName = decodeBase64UrlUtf8(encodedHall);
  if (!licensedHallName) {
    return invalidResult;
  }

  const corePart = match[1];
  const providedChecksum = match[2];
  const expectedChecksum = computeFnv1aChecksum(corePart, encodedHall);

  if (providedChecksum !== expectedChecksum) {
    return invalidResult;
  }

  return {
    valid: true,
    mode: 'full',
    normalizedKey: `${leftPart}.${encodedHall}`,
    licensedHallName,
  };
}

export function loadLicenseState(): LicenseState | null {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LicenseState;
    if (!parsed?.activated || !parsed.key) return null;
    const check = validateLicenseKey(parsed.key);
    if (!check.valid || !check.mode || !check.normalizedKey) return null;
    return {
      activated: true,
      mode: check.mode,
      key: check.normalizedKey,
      activatedAt: parsed.activatedAt || new Date().toISOString(),
      licensedHallName: check.licensedHallName,
    };
  } catch {
    return null;
  }
}

export function saveLicenseState(state: LicenseState): void {
  try {
    localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors gracefully
  }
}

export function clearLicenseState(): void {
  try {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully
  }
}
