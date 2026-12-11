export type LicenseMode = 'trial' | 'full';

export interface LicenseState {
  activated: boolean;
  mode: LicenseMode;
  key: string;
  activatedAt: string;
}

export const TRIAL_LICENSE_KEY = 'HALL-TRIAL-2026';
const LICENSE_STORAGE_KEY = 'banquet_hall_license_v1';
const CHECKSUM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VERIFICATION_SEED = 'ELOUED-HALL-2026-SECRET';

export function normalizeLicenseKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function computeFnv1aChecksum(coreKey: string): string {
  const input = `${coreKey}|${VERIFICATION_SEED}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  const len = CHECKSUM_ALPHABET.length;
  const first = CHECKSUM_ALPHABET[unsigned % len];
  const second = CHECKSUM_ALPHABET[Math.floor(unsigned / len) % len];
  return `${first}${second}`;
}

export interface KeyValidationResult {
  valid: boolean;
  mode?: LicenseMode;
  normalizedKey?: string;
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

  const pattern = /^(HALL-[A-Z0-9]{4}-[A-Z0-9]{4})-([A-Z0-9]{2})$/;
  const match = normalized.match(pattern);
  if (!match) {
    return {
      valid: false,
      reason: 'رمز التفعيل غير صالح. يرجى التأكد من الرمز والمحاولة مرة أخرى.',
    };
  }

  const coreKey = match[1];
  const providedChecksum = match[2];
  const expectedChecksum = computeFnv1aChecksum(coreKey);

  if (providedChecksum !== expectedChecksum) {
    return {
      valid: false,
      reason: 'رمز التفعيل غير صالح. يرجى التأكد من الرمز والمحاولة مرة أخرى.',
    };
  }

  return {
    valid: true,
    mode: 'full',
    normalizedKey: normalized,
  };
}

export function loadLicenseState(): LicenseState | null {
  try {
    const raw = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LicenseState;
    if (!parsed?.activated || !parsed.key) return null;
    const check = validateLicenseKey(parsed.key);
    if (!check.valid) return null;
    return {
      activated: true,
      mode: check.mode!,
      key: check.normalizedKey!,
      activatedAt: parsed.activatedAt || new Date().toISOString(),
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
