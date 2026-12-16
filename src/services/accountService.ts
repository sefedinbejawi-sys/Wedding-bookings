import { DEFAULT_HALL_ID, QaaatiDatabase } from '../db/qaaatiDb';
import { DeviceRecord, HallRecord, HallSettings } from '../types/booking';
import { buildAuditEntry } from './bookingService';
import { createUuid } from './idService';

const ACTIVE_HALL_META_KEY = 'active_hall_id';
const DEVICE_ID_STORAGE_KEY = 'qaaati_device_id_v2';
const PIN_CONFIG_PREFIX = 'hall_pin_hash_';

export interface StoredPinConfig {
  hallId: string;
  saltHex: string;
  hashHex: string;
  iterations: number;
  updatedAt: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function derivePinHashHex(
  pin: string,
  saltBytes: Uint8Array,
  iterations: number = 100_000
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API غير متوفرة لتأمين رمز القفل.');
  }
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const next = createUuid();
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, next);
    return next;
  } catch {
    return createUuid();
  }
}

export function detectDevicePlatform(): DeviceRecord['platform'] {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) return 'android';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (isStandalone && /Windows/i.test(ua)) return 'windows_pwa';
  return 'web';
}

export async function ensureDeviceRegistered(
  db: QaaatiDatabase,
  hallId: string
): Promise<DeviceRecord> {
  const deviceId = getOrCreateDeviceId();
  const nowIso = new Date().toISOString();
  const platform = detectDevicePlatform();
  const existing = await db.devices.get(deviceId);
  if (existing && existing.hallId === hallId) {
    const updated: DeviceRecord = { ...existing, lastSeenAt: nowIso, platform };
    await db.devices.put(updated);
    return updated;
  }
  const label =
    platform === 'android'
      ? 'تطبيق أندرويد'
      : platform === 'windows_pwa'
      ? 'تطبيق ويندوز (PWA)'
      : 'متصفح الويب';
  const record: DeviceRecord = {
    id: deviceId,
    hallId,
    label,
    platform,
    trusted: true,
    createdAt: nowIso,
    lastSeenAt: nowIso,
  };
  await db.devices.put(record);
  await db.audit_logs.add(
    buildAuditEntry({
      hallId,
      deviceId,
      action: 'device_registered',
      entityType: 'security',
      entityId: deviceId,
      summary: `تسجيل جهاز موثوق: ${label}`,
    })
  );
  return record;
}

export async function getActiveHallId(db: QaaatiDatabase): Promise<string> {
  const meta = await db.app_metadata.get(ACTIVE_HALL_META_KEY);
  if (meta && typeof meta.value === 'string' && meta.value.trim()) {
    return meta.value.trim();
  }
  await db.app_metadata.put({
    key: ACTIVE_HALL_META_KEY,
    value: DEFAULT_HALL_ID,
    updatedAt: new Date().toISOString(),
  });
  return DEFAULT_HALL_ID;
}

export async function setActiveHallId(db: QaaatiDatabase, hallId: string): Promise<void> {
  await db.app_metadata.put({
    key: ACTIVE_HALL_META_KEY,
    value: hallId,
    updatedAt: new Date().toISOString(),
  });
}

export async function listHalls(db: QaaatiDatabase): Promise<HallRecord[]> {
  return db.halls.orderBy('createdAt').toArray();
}

export async function createOrUpdateHallProfile(
  db: QaaatiDatabase,
  params: { id?: string; name: string; phone?: string; address?: string; currency?: string }
): Promise<HallRecord> {
  const nowIso = new Date().toISOString();
  const hallId = params.id?.trim() || `hall_${createUuid().slice(0, 8)}`;
  const existing = await db.halls.get(hallId);
  const record: HallRecord = {
    id: hallId,
    name: params.name.trim(),
    phone: params.phone ?? existing?.phone ?? '',
    address: params.address ?? existing?.address ?? '',
    currency: params.currency ?? existing?.currency ?? 'د.ج',
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
  await db.halls.put(record);
  const existingSettings = await db.hall_settings.get(hallId);
  if (!existingSettings) {
    const newSettings: HallSettings & { hallId: string } = {
      hallId,
      hallName: record.name,
      hallPhone: record.phone || '',
      hallAddress: record.address || '',
      currency: record.currency,
      businessCategory: 'general',
      soundAlertsEnabled: true,
      browserNotificationsEnabled: false,
      updatedAt: nowIso,
    };
    await db.hall_settings.put(newSettings);
  }
  return record;
}

export async function isPinLockConfigured(
  db: QaaatiDatabase,
  hallId: string
): Promise<boolean> {
  const rec = await db.app_metadata.get(`${PIN_CONFIG_PREFIX}${hallId}`);
  return Boolean(rec?.value);
}

export async function setHallPinLock(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string,
  pin: string
): Promise<void> {
  if (!/^\d{4,12}$/.test(pin.trim())) {
    throw new Error('يجب أن يتكون رمز القفل من 4 إلى 12 رقماً.');
  }
  const saltBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);
  const iterations = 100_000;
  const hashHex = await derivePinHashHex(pin.trim(), saltBytes, iterations);
  const nowIso = new Date().toISOString();

  const config: StoredPinConfig = {
    hallId,
    saltHex: bytesToHex(saltBytes),
    hashHex,
    iterations,
    updatedAt: nowIso,
  };

  await db.app_metadata.put({
    key: `${PIN_CONFIG_PREFIX}${hallId}`,
    value: config,
    updatedAt: nowIso,
  });

  await db.audit_logs.add(
    buildAuditEntry({
      hallId,
      deviceId,
      action: 'pin_updated',
      entityType: 'security',
      entityId: hallId,
      summary: 'تفعيل أو تحديث رمز القفل المحلي (PIN) بتشفير PBKDF2',
    })
  );
}

export async function verifyHallPin(
  db: QaaatiDatabase,
  hallId: string,
  pin: string
): Promise<boolean> {
  const rec = await db.app_metadata.get(`${PIN_CONFIG_PREFIX}${hallId}`);
  if (!rec?.value) return true;
  const config = rec.value as StoredPinConfig;
  const saltBytes = hexToBytes(config.saltHex);
  const candidateHex = await derivePinHashHex(pin.trim(), saltBytes, config.iterations);
  // Constant-time string comparison
  if (candidateHex.length !== config.hashHex.length) return false;
  let diff = 0;
  for (let i = 0; i < candidateHex.length; i++) {
    diff |= candidateHex.charCodeAt(i) ^ config.hashHex.charCodeAt(i);
  }
  return diff === 0;
}

export async function disableHallPinLock(
  db: QaaatiDatabase,
  hallId: string,
  deviceId: string
): Promise<void> {
  await db.app_metadata.delete(`${PIN_CONFIG_PREFIX}${hallId}`);
  await db.audit_logs.add(
    buildAuditEntry({
      hallId,
      deviceId,
      action: 'pin_updated',
      entityType: 'security',
      entityId: hallId,
      summary: 'إلغاء رمز القفل المحلي (PIN)',
    })
  );
}
