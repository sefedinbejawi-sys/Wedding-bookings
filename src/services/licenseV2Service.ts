import * as ed25519 from '@noble/ed25519';
import { z } from 'zod';
import { licenseV2PayloadSchema } from '../schemas/domainSchemas';

export type LicenseV2Payload = z.infer<typeof licenseV2PayloadSchema>;

export interface LicenseV2VerificationResult {
  valid: boolean;
  payload?: LicenseV2Payload;
  reason?: string;
}

// Public-only Ed25519 verification key (NEVER put a private signing key in the client app)
const DEFAULT_PUBLIC_KEY_HEX =
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_LICENSE_V2_PUBLIC_KEY ||
  '9a28d8f6b5c4e3d2a1b09876543210fedcba9876543210abcdef0123456789ab';

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!input || !/^[A-Za-z0-9_-]+={0,2}$/.test(input)) return null;
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function hexToBytes(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function canonicalizeLicenseV2Message(
  payload: Omit<LicenseV2Payload, 'signature'>
): Uint8Array {
  const canonical = [
    String(payload.version),
    payload.licenseId.trim(),
    payload.hallId.trim(),
    payload.hallName.trim(),
    payload.productId,
    payload.issuedAt.trim(),
    payload.expiresAt ? payload.expiresAt.trim() : '',
    payload.plan,
    String(payload.allowedDevices),
  ].join('|');
  return new TextEncoder().encode(canonical);
}

export function isV2LicenseFormat(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  return trimmed.startsWith('QAAATI2.') || trimmed.startsWith('{');
}

export async function verifyV2LicenseToken(
  rawInput: string,
  options?: {
    publicKeyHex?: string;
    expectedHallId?: string;
    nowMs?: number;
  }
): Promise<LicenseV2VerificationResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, reason: 'رمز الترخيص فارغ.' };
  }

  let parsedRaw: unknown;

  if (trimmed.startsWith('QAAATI2.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 3 || !parts[1] || !parts[2]) {
      return { valid: false, reason: 'صيغة ترخيص V2 غير مكتملة.' };
    }
    const payloadBytes = base64UrlToBytes(parts[1]);
    if (!payloadBytes) {
      return { valid: false, reason: 'تعذر فك ترميز بيانات الترخيص.' };
    }
    try {
      const jsonObj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payloadBytes));
      parsedRaw = { ...jsonObj, signature: parts[2] };
    } catch {
      return { valid: false, reason: 'بيانات ترخيص V2 تالفة.' };
    }
  } else if (trimmed.startsWith('{')) {
    try {
      parsedRaw = JSON.parse(trimmed);
    } catch {
      return { valid: false, reason: 'ملف JSON للترخيص غير صالح.' };
    }
  } else {
    return { valid: false, reason: 'صيغة ترخيص V2 غير معروفة.' };
  }

  const parsed = licenseV2PayloadSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    return {
      valid: false,
      reason: 'حقول ترخيص V2 غير مكتملة أو غير مطابقة للمواصفات.',
    };
  }

  const payload = parsed.data;
  const nowMs = options?.nowMs ?? Date.now();

  if (payload.expiresAt) {
    const expMs = Date.parse(payload.expiresAt);
    if (!Number.isFinite(expMs)) {
      return { valid: false, reason: 'تاريخ انتهاء الترخيص غير صالح.' };
    }
    if (expMs <= nowMs) {
      return { valid: false, reason: 'انتهت صلاحية هذا الترخيص.' };
    }
  }

  if (options?.expectedHallId && payload.hallId !== options.expectedHallId) {
    return {
      valid: false,
      reason: 'هذا الترخيص مخصص لقاعة أخرى ولا يطابق معرف القاعة الحالي.',
    };
  }

  const pubKeyBytes = hexToBytes(options?.publicKeyHex || DEFAULT_PUBLIC_KEY_HEX);
  if (!pubKeyBytes) {
    return { valid: false, reason: 'مفتاح التحقق العمومي غير مهيأ.' };
  }

  const sigBytes = base64UrlToBytes(payload.signature);
  if (!sigBytes || sigBytes.length !== 64) {
    return { valid: false, reason: 'توقيع الترخيص غير صالح.' };
  }

  const { signature: _sig, ...unsignedPayload } = payload;
  const message = canonicalizeLicenseV2Message(unsignedPayload);

  try {
    const ok = await ed25519.verifyAsync(sigBytes, message, pubKeyBytes);
    if (!ok) {
      return {
        valid: false,
        reason: 'فشل التحقق التشفيري من توقيع الترخيص (Ed25519).',
      };
    }
  } catch {
    return {
      valid: false,
      reason: 'تعذر التحقق التشفيري من الترخيص.',
    };
  }

  return {
    valid: true,
    payload,
  };
}
