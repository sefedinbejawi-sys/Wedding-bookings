export type LicenseMode = 'trial' | 'full';

export interface LicenseState {
  activated: boolean;
  mode: LicenseMode;
  key: string;
  activatedAt: string;
}

export const TRIAL_LICENSE_KEY = 'HALL-TRIAL-2026';
const LICENSE_STORAGE_KEY = 'banquet_hall_license_v1';
const VERIFIER_TAG = 'QAT_AL_YASMINE_M26_K9';

export function normalizeLicenseKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

function computeInternalTag(payload: string): string {
  const combined = `${VERIFIER_TAG}:${payload}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < combined.length; i++) {
    const code = combined.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ (code + i * 17), 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  const mixed = ((h1 >>> 0) ^ (h2 >>> 0)) % 1296;
  return mixed.toString(36).toUpperCase().padStart(2, '0');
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

  const pattern = /^HALL-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{2})$/;
  const match = normalized.match(pattern);
  if (!match) {
    return {
      valid: false,
      reason: 'رمز التفعيل غير صالح. يرجى التأكد من الرمز والمحاولة مرة أخرى.',
    };
  }

  const payload = `${match[1]}-${match[2]}`;
  const expectedTag = computeInternalTag(payload);
  if (match[3] !== expectedTag) {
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
