export type LicenseMode = 'trial' | 'full';
export type LicenseFormat = 'legacy' | 'v2';

export interface LicenseState {
  activated: boolean;
  mode: LicenseMode;
  format?: LicenseFormat;
  key: string;
  activatedAt: string;
  licensedHallName?: string;
  licensedHallId?: string;
  licenseId?: string;
  plan?: string;
  allowedDevices?: number;
  expiresAt?: string | null;
  trialExpiresAt?: number;
}

export const TRIAL_LICENSE_KEY = 'HALL-TRIAL-2026';
export const TRIAL_DURATION_MS = 30 * 60 * 1000; // 30 minutes
const LICENSE_STORAGE_KEY = 'banquet_hall_license_v1';
const TRIAL_USAGE_STORAGE_KEY = 'banquet_hall_trial_usage_v1';
const CHECKSUM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VERIFICATION_SEED = 'ELOUED-HALL-2026-SECRET';

export interface TrialStatus {
  hasStarted: boolean;
  expired: boolean;
  remainingMs: number;
  expiresAt: number | null;
}

function readTrialWindow(): { startedAt: number; expiresAt: number } | null {
  try {
    const raw = localStorage.getItem(TRIAL_USAGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { startedAt?: unknown; expiresAt?: unknown };
    const startedAt = Number(parsed?.startedAt);
    const expiresAt = Number(parsed?.expiresAt);
    if (!Number.isFinite(startedAt) || !Number.isFinite(expiresAt) || startedAt <= 0) {
      return null;
    }
    const cappedExpiresAt = Math.min(expiresAt, startedAt + TRIAL_DURATION_MS);
    return { startedAt, expiresAt: cappedExpiresAt };
  } catch {
    return null;
  }
}

export function getTrialStatus(now: number = Date.now()): TrialStatus {
  const windowData = readTrialWindow();
  if (!windowData) {
    return {
      hasStarted: false,
      expired: false,
      remainingMs: TRIAL_DURATION_MS,
      expiresAt: null,
    };
  }

  // Guard against clock rollback tampering (>60s before trial started)
  if (windowData.startedAt > now + 60_000) {
    return {
      hasStarted: true,
      expired: true,
      remainingMs: 0,
      expiresAt: windowData.expiresAt,
    };
  }

  const remainingMs = Math.max(0, windowData.expiresAt - now);
  return {
    hasStarted: true,
    expired: remainingMs <= 0,
    remainingMs,
    expiresAt: windowData.expiresAt,
  };
}

export function startOrResumeTrialWindow(fallbackStartMs?: number): {
  startedAt: number;
  expiresAt: number;
} {
  const existing = readTrialWindow();
  if (existing) {
    return existing;
  }
  const now = Date.now();
  const startedAt =
    fallbackStartMs && Number.isFinite(fallbackStartMs) && fallbackStartMs <= now
      ? fallbackStartMs
      : now;
  const record = {
    startedAt,
    expiresAt: startedAt + TRIAL_DURATION_MS,
  };
  try {
    localStorage.setItem(TRIAL_USAGE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage errors gracefully
  }
  return record;
}

export function formatTrialCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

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
  trialExpired?: boolean;
  reason?: string;
}

export function validateLicenseKey(rawKey: string): KeyValidationResult {
  const normalized = normalizeLicenseKey(rawKey);
  if (!normalized) {
    return { valid: false, reason: 'يرجى إدخال رمز التفعيل.' };
  }

  if (normalized === TRIAL_LICENSE_KEY) {
    const trialStatus = getTrialStatus();
    if (trialStatus.expired) {
      return {
        valid: false,
        trialExpired: true,
        reason:
          'انتهت مدة الكود التجريبي (30 دقيقة). يرجى إدخال رمز التفعيل الكامل لفتح البرنامج.',
      };
    }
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

    if (parsed.format === 'v2') {
      if (parsed.expiresAt && Date.parse(parsed.expiresAt) <= Date.now()) {
        clearLicenseState();
        return null;
      }
      return {
        ...parsed,
        activated: true,
        format: 'v2',
        mode: 'full',
      };
    }

    if (normalizeLicenseKey(parsed.key) === TRIAL_LICENSE_KEY) {
      if (!readTrialWindow()) {
        const parsedTime = Date.parse(parsed.activatedAt || '');
        startOrResumeTrialWindow(
          Number.isFinite(parsedTime) ? parsedTime : Date.now()
        );
      }
      const status = getTrialStatus();
      if (status.expired) {
        clearLicenseState();
        return null;
      }
      return {
        activated: true,
        format: 'legacy',
        mode: 'trial',
        key: TRIAL_LICENSE_KEY,
        activatedAt: parsed.activatedAt || new Date().toISOString(),
        trialExpiresAt: status.expiresAt ?? undefined,
      };
    }

    const check = validateLicenseKey(parsed.key);
    if (!check.valid || !check.mode || !check.normalizedKey) return null;
    return {
      activated: true,
      format: 'legacy',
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
    let toSave = state;
    if (state.mode === 'trial') {
      const parsedTime = Date.parse(state.activatedAt || '');
      const win = startOrResumeTrialWindow(
        Number.isFinite(parsedTime) ? parsedTime : undefined
      );
      toSave = {
        ...state,
        format: 'legacy',
        trialExpiresAt: win.expiresAt,
      };
    }
    localStorage.setItem(LICENSE_STORAGE_KEY, JSON.stringify(toSave));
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
