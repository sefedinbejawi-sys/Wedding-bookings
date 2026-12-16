import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Building2,
  Check,
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BackupInspectionPreview,
  createVersionedBackupPayload,
  inspectBackupFile,
  RestoreBackupResult,
} from '../services/backupService';
import {
  isV2LicenseFormat,
  verifyV2LicenseToken,
} from '../services/licenseV2Service';
import {
  getSyncConfigurationStatus,
  SyncRunSummary,
} from '../services/syncService';
import { getQaaatiDb } from '../db/qaaatiDb';
import {
  AuditLogEntry,
  Booking,
  HallRecord,
  HallSettings,
  SyncConflictRecord,
  SyncStateRecord,
} from '../types/booking';
import {
  BUSINESS_CATEGORY_OPTIONS,
  exportBookingsToCSV,
} from '../utils/formatters';
import {
  formatTrialCountdown,
  LicenseState,
  validateLicenseKey,
} from '../utils/license';
import {
  applyBgTheme,
  BACKGROUND_THEMES,
  BgThemeId,
  getStoredBgTheme,
  THEME_CHANGE_EVENT,
} from '../utils/theme';

interface SettingsViewProps {
  hallId: string;
  deviceId: string;
  halls: HallRecord[];
  settings: HallSettings;
  bookings: Booking[];
  licenseState: LicenseState;
  trialRemainingMs?: number | null;
  pinEnabled: boolean;
  auditLogs: AuditLogEntry[];
  syncState: SyncStateRecord | null;
  pendingOutboxCount: number;
  syncConflicts: SyncConflictRecord[];
  onSaveSettings: (next: HallSettings) => Promise<void> | void;
  onRestoreBackup: (
    preview: BackupInspectionPreview,
    mode: 'merge' | 'replace'
  ) => Promise<RestoreBackupResult>;
  onClearSampleData: () => Promise<void> | void;
  onClearAllData: () => Promise<void> | void;
  onLoadSampleData: () => Promise<void> | void;
  onUpdateLicense: (next: LicenseState) => void;
  onLockApp: () => void;
  onSetPin: (pin: string) => Promise<void>;
  onDisablePin: () => Promise<void>;
  onSwitchHall: (hallId: string) => Promise<void>;
  onCreateHall: (name: string) => Promise<void>;
  onToggleSync: (enabled: boolean) => Promise<void>;
  onTriggerSync: () => Promise<SyncRunSummary>;
  onOpenConflictsModal: () => void;
}

const CURRENCY_PRESETS = ['د.ج', 'ر.س', 'د.إ', 'د.ك', 'د.م', '$', '€'];

export function SettingsView({
  hallId,
  deviceId,
  halls,
  settings,
  bookings,
  licenseState,
  trialRemainingMs,
  pinEnabled,
  auditLogs,
  syncState,
  pendingOutboxCount,
  syncConflicts,
  onSaveSettings,
  onRestoreBackup,
  onClearSampleData,
  onClearAllData,
  onLoadSampleData,
  onUpdateLicense,
  onLockApp,
  onSetPin,
  onDisablePin,
  onSwitchHall,
  onCreateHall,
  onToggleSync,
  onTriggerSync,
  onOpenConflictsModal,
}: SettingsViewProps) {
  const [form, setForm] = useState<HallSettings>(settings);
  const [selectedBgTheme, setSelectedBgTheme] = useState<BgThemeId>(() =>
    getStoredBgTheme()
  );
  const [savedToast, setSavedToast] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  useEffect(() => {
    const syncTheme = (e: Event) => {
      const custom = e as CustomEvent<BgThemeId>;
      setSelectedBgTheme(custom.detail || getStoredBgTheme());
    };
    window.addEventListener(THEME_CHANGE_EVENT, syncTheme);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, syncTheme);
  }, []);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Encrypted backup & restore preview state
  const [backupPassword, setBackupPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [pendingRawBackup, setPendingRawBackup] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupInspectionPreview | null>(
    null
  );
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');

  // PIN & Hall management
  const [pinInput, setPinInput] = useState('');
  const [pinFeedback, setPinFeedback] = useState<string | null>(null);
  const [newHallName, setNewHallName] = useState('');

  // License management state
  const [newKeyInput, setNewKeyInput] = useState('');
  const [licenseFeedback, setLicenseFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [v2UpgradePreview, setV2UpgradePreview] = useState<string | null>(null);

  // Sync status
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const sampleCount = bookings.filter((b) => b.isSample).length;
  const isHallNameLocked =
    licenseState.mode === 'full' && Boolean(licenseState.licensedHallName);

  const syncConfig = useMemo(() => getSyncConfigurationStatus(), []);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      ...settings,
      hallName: isHallNameLocked
        ? licenseState.licensedHallName!
        : settings.hallName,
    }));
  }, [isHallNameLocked, licenseState.licensedHallName, settings]);

  const legacyUpgradePreview = useMemo(() => {
    const trimmed = newKeyInput.trim();
    if (!trimmed || isV2LicenseFormat(trimmed)) return null;
    return validateLicenseKey(trimmed);
  }, [newKeyInput]);

  useEffect(() => {
    const trimmed = newKeyInput.trim();
    if (!trimmed || !isV2LicenseFormat(trimmed)) {
      setV2UpgradePreview(null);
      return;
    }
    let cancelled = false;
    void verifyV2LicenseToken(trimmed).then((res) => {
      if (!cancelled) {
        setV2UpgradePreview(res.valid && res.payload ? res.payload.hallName : null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [newKeyInput]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      ...form,
      hallName: isHallNameLocked
        ? licenseState.licensedHallName!
        : form.hallName.trim() || 'مركز إدارة المواعيد',
      currency: form.currency.trim() || 'د.ج',
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  const handleExportBackup = async (useEncryption: boolean) => {
    try {
      const db = getQaaatiDb();
      if (useEncryption && backupPassword.trim().length < 6) {
        setStatusMessage({
          type: 'error',
          text: 'للتشفير، يرجى إدخال كلمة مرور لا تقل عن 6 أحرف.',
        });
        return;
      }
      const res = await createVersionedBackupPayload(db, hallId, deviceId, settings, {
        password: useEncryption ? backupPassword.trim() : undefined,
      });
      const blob = new Blob([res.jsonString], {
        type: 'application/json;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = res.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setStatusMessage({
        type: 'success',
        text: `تم تصدير النسخة الاحتياطية ${res.encrypted ? 'المشفرة (AES-256-GCM)' : 'القياسية'} (${res.bookingCount} حجز).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.',
      });
    }
  };

  const inspectRawBackupText = async (rawText: string, pwd?: string) => {
    try {
      const db = getQaaatiDb();
      const preview = await inspectBackupFile(db, hallId, rawText, pwd);
      setRestorePreview(preview);
      setPendingRawBackup(null);
      setStatusMessage(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر فحص النسخة الاحتياطية.';
      if (msg.includes('مشفرة')) {
        setPendingRawBackup(rawText);
      }
      setStatusMessage({ type: 'error', text: msg });
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      void inspectRawBackupText(text, restorePassword);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    try {
      const result = await onRestoreBackup(restorePreview, restoreMode);
      setRestorePreview(null);
      setRestorePassword('');
      setStatusMessage({
        type: 'success',
        text: `اكتملت الاستعادة (${result.restoredCount} حجز مستعاد، ${result.skippedDuplicates} مكرر، ${result.skippedConflicts} متعارض). تم حفظ لقطة أمان مسبقة تلقائياً.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'فشلت استعادة النسخة الاحتياطية.',
      });
    }
  };

  const handleActivateNewKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newKeyInput.trim();
    if (!trimmed) return;

    if (isV2LicenseFormat(trimmed)) {
      const v2 = await verifyV2LicenseToken(trimmed);
      if (!v2.valid || !v2.payload) {
        setLicenseFeedback({
          type: 'error',
          text: v2.reason || 'ترخيص V2 غير صالح.',
        });
        return;
      }
      onUpdateLicense({
        activated: true,
        format: 'v2',
        mode: 'full',
        key: trimmed,
        activatedAt: new Date().toISOString(),
        licensedHallName: v2.payload.hallName,
        licensedHallId: v2.payload.hallId,
        licenseId: v2.payload.licenseId,
        plan: v2.payload.plan,
        allowedDevices: v2.payload.allowedDevices,
        expiresAt: v2.payload.expiresAt ?? null,
      });
      setNewKeyInput('');
      setLicenseFeedback({
        type: 'success',
        text: `تم تفعيل شهادة V2 الموقعة باسم «${v2.payload.hallName}» بنجاح!`,
      });
      return;
    }

    const res = validateLicenseKey(trimmed);
    if (!res.valid || !res.mode || !res.normalizedKey) {
      setLicenseFeedback({
        type: 'error',
        text: res.reason || 'رمز التفعيل غير صالح.',
      });
      return;
    }

    onUpdateLicense({
      activated: true,
      format: 'legacy',
      mode: res.mode,
      key: res.normalizedKey,
      activatedAt: new Date().toISOString(),
      licensedHallName: res.licensedHallName,
    });
    setNewKeyInput('');
    setLicenseFeedback({
      type: 'success',
      text:
        res.mode === 'full'
          ? `تم تفعيل النسخة الكاملة باسم «${res.licensedHallName}» بنجاح!`
          : 'تم التبديل إلى النسخة التجريبية بنجاح.',
    });
  };

  return (
    <section
      aria-label="إعدادات النشاط والترخيص والأمان والنسخ الاحتياطي"
      className="space-y-6"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Workspace Settings Form */}
        <form
          onSubmit={handleSubmit}
          className="luxury-glass space-y-5 rounded-xl p-5 lg:col-span-2"
        >
          <div className="border-b border-white/[0.08] pb-3">
            <h2 className="text-base font-bold text-[#F8FAFC]">
              إعدادات النشاط التجاري والوصل
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              تُحفظ هذه البيانات محلياً وتظهر في الواجهة ووصل الموعد المطبوع، وتحدد اختيارات الخدمات السريعة.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="hallName"
                  className="block text-xs font-semibold text-[#CBD5E1]"
                >
                  اسم النشاط / المؤسسة
                </label>
                {isHallNameLocked && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5C158]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>مقفل بالترخيص</span>
                  </span>
                )}
              </div>
              <input
                id="hallName"
                type="text"
                required
                disabled={isHallNameLocked}
                value={form.hallName}
                onChange={(e) => {
                  if (!isHallNameLocked) {
                    setForm({ ...form, hallName: e.target.value });
                  }
                }}
                className={`min-h-[42px] w-full rounded-lg border px-3 text-sm focus:outline-none ${
                  isHallNameLocked
                    ? 'cursor-not-allowed border-[#D4AF37]/30 bg-[#070B14]/45 font-semibold text-[#F3E5AB] opacity-90'
                    : 'border-white/[0.12] bg-[#070B14]/80 text-[#F8FAFC] focus:border-[#D4AF37]'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="businessCategory"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                مجال النشاط (لتخصيص قوالب الخدمات)
              </label>
              <select
                id="businessCategory"
                value={form.businessCategory || 'general'}
                onChange={(e) =>
                  setForm({ ...form, businessCategory: e.target.value })
                }
                className="min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              >
                {BUSINESS_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hallPhone"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                هاتف الاستقبال / الإدارة
              </label>
              <input
                id="hallPhone"
                type="tel"
                dir="ltr"
                value={form.hallPhone}
                onChange={(e) => setForm({ ...form, hallPhone: e.target.value })}
                className="min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-right font-mono text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="hallAddress"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                عنوان النشاط / المقر
              </label>
              <input
                id="hallAddress"
                type="text"
                value={form.hallAddress}
                onChange={(e) =>
                  setForm({ ...form, hallAddress: e.target.value })
                }
                className="min-h-[42px] w-full rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-sm text-[#F8FAFC] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="currencyInput"
              className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
            >
              العملة المعتمدة
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="currencyInput"
                type="text"
                value={form.currency}
                onChange={(e) =>
                  setForm({ ...form, currency: e.target.value })
                }
                className="min-h-[42px] w-24 rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-center text-sm font-semibold text-[#E5C158] focus:border-[#D4AF37] focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1">
                {CURRENCY_PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, currency: c })}
                    className={`min-h-[36px] rounded-md border px-2.5 text-xs font-medium transition-colors ${
                      form.currency === c
                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#E5C158]'
                        : 'border-white/[0.1] bg-[#070B14]/60 text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="contractTerms"
              className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
            >
              شروط وبنود الوصل المطبوع (اختياري)
            </label>
            <textarea
              id="contractTerms"
              rows={2}
              value={form.contractTerms || ''}
              onChange={(e) => setForm({ ...form, contractTerms: e.target.value })}
              placeholder="مثال: يرجى الحضور قبل الموعد بـ 10 دقائق، أو الإشعار قبل 24 ساعة في حال التأجيل..."
              className="w-full rounded-lg border border-white/[0.12] bg-[#070B14]/80 p-3 text-xs text-[#F8FAFC] placeholder-[#475569] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>

          <div className="border-t border-white/[0.08] pt-4">
            <div className="mb-2.5 flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#CBD5E1]">
                لون الخلفية والمظهر العام
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {BACKGROUND_THEMES.map((theme) => {
                const active = selectedBgTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => applyBgTheme(theme.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-all ${
                      active
                        ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB]'
                        : 'border-white/[0.1] bg-black/25 text-[#CBD5E1] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-[#D4AF37]/50"
                        style={{
                          background: `linear-gradient(135deg, ${theme.swatchPrimary}, ${theme.swatchSecondary})`,
                        }}
                      />
                      <span className="truncate">{theme.label}</span>
                    </span>
                    {active && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.08] pt-4">
            <div>
              {savedToast && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981]">
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>تم حفظ الإعدادات بنجاح</span>
                </span>
              )}
            </div>
            <button
              type="submit"
              className="luxury-gold-btn min-h-[42px] rounded-lg px-6 py-2 text-sm font-bold"
            >
              حفظ الإعدادات
            </button>
          </div>
        </form>

        {/* Versioned & AES-256-GCM Encrypted Backups */}
        <div className="luxury-glass space-y-4 rounded-xl p-5">
          <div className="border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#F8FAFC]">
                النسخ الاحتياطي والتشفير
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              تصدير JSON موثّق أو مشفر بكلمة مرور (AES-256-GCM)، مع معاينة قبل الاستعادة.
            </p>
          </div>

          {statusMessage && (
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs font-medium ${
                statusMessage.type === 'success'
                  ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                  : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
              }`}
            >
              {statusMessage.text}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => exportBookingsToCSV(bookings, settings)}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-4 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/20"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>تصدير جدول إكسل (CSV)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportBackup(false)}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 text-xs font-semibold text-[#E5C158] hover:bg-[#D4AF37]/20"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>تصدير نسخة احتياطية (JSON)</span>
            </button>

            <div className="rounded-lg border border-white/[0.08] bg-[#070B14]/60 p-2.5 space-y-2">
              <input
                type="password"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
                placeholder="كلمة مرور لتشفير النسخة (اختياري)"
                className="min-h-[36px] w-full rounded border border-white/[0.12] bg-[#070B14] px-2.5 text-xs text-white placeholder-[#64748B] focus:border-[#D4AF37] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleExportBackup(true)}
                className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded bg-[#D4AF37]/20 px-3 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/30"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>تصدير نسخة مشفرة (AES-GCM)</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileImport}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-semibold text-[#F8FAFC] hover:bg-white/[0.08]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>فحص واستعادة نسخة احتياطية</span>
            </button>

            {pendingRawBackup && (
              <div className="rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3 space-y-2">
                <p className="text-xs font-semibold text-[#FDE68A]">
                  الملف مشفر — أدخل كلمة المرور لفك التشفير:
                </p>
                <input
                  type="password"
                  value={restorePassword}
                  onChange={(e) => setRestorePassword(e.target.value)}
                  placeholder="كلمة مرور فك التشفير"
                  className="min-h-[36px] w-full rounded border border-white/[0.15] bg-[#070B14] px-2.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => void inspectRawBackupText(pendingRawBackup, restorePassword)}
                  className="luxury-gold-btn w-full rounded py-1.5 text-xs font-bold"
                >
                  فك التشفير ومعاينة المحتوى
                </button>
              </div>
            )}

            {restorePreview && (
              <div className="rounded-lg border border-[#D4AF37]/45 bg-[#070B14]/90 p-3 text-xs space-y-2">
                <p className="font-bold text-[#F3E5AB]">
                  معاينة الاستعادة ({restorePreview.bookings.length} حجز):
                </p>
                <ul className="space-y-0.5 text-[11px] text-[#CBD5E1]">
                  <li>• حجوزات مطابقة مسبقاً: {restorePreview.duplicateIdsCount}</li>
                  <li>• تداخل أرقام وصولات: {restorePreview.receiptCollisionsCount}</li>
                  <li>• تعارض مواعيد: {restorePreview.dateConflictsCount}</li>
                </ul>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRestoreMode('merge')}
                    className={`flex-1 rounded py-1 font-semibold ${
                      restoreMode === 'merge'
                        ? 'bg-[#D4AF37] text-[#070B14]'
                        : 'border border-white/15 text-[#CBD5E1]'
                    }`}
                  >
                    دمج ذكي
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreMode('replace')}
                    className={`flex-1 rounded py-1 font-semibold ${
                      restoreMode === 'replace'
                        ? 'bg-[#EF4444] text-white'
                        : 'border border-white/15 text-[#CBD5E1]'
                    }`}
                  >
                    استبدال كامل
                  </button>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleConfirmRestore()}
                    className="flex-1 rounded bg-[#10B981] py-1.5 font-bold text-[#070B14]"
                  >
                    تأكيد الاستعادة
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="rounded border border-white/15 px-3 py-1.5 text-[#94A3B8]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-white/[0.08] pt-3">
            <h3 className="text-xs font-semibold text-[#94A3B8]">
              إدارة البيانات التجريبية والسجل
            </h3>

            {sampleCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  void onClearSampleData();
                  setStatusMessage({
                    type: 'success',
                    text: 'تم مسح الحجوزات التجريبية.',
                  });
                }}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 text-xs font-semibold text-[#F59E0B]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>مسح البيانات التجريبية</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void onLoadSampleData();
                  setStatusMessage({
                    type: 'success',
                    text: 'تمت إضافة حجوزات تجريبية للمعاينة.',
                  });
                }}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] px-4 text-xs font-medium text-[#CBD5E1] hover:bg-white/[0.04]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>تحميل بيانات تجريبية للمعاينة</span>
              </button>
            )}

            {confirmClearAll ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onClearAllData();
                    setConfirmClearAll(false);
                    setStatusMessage({
                      type: 'success',
                      text: 'تم تفريغ الحجوزات مع الاحتفاظ بتسلسل الإيصالات.',
                    });
                  }}
                  className="min-h-[38px] flex-1 rounded-lg bg-[#EF4444] px-3 text-xs font-semibold text-white"
                >
                  نعم، مسح الكل
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="min-h-[38px] rounded-lg border border-white/[0.12] px-3 text-xs text-[#94A3B8]"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-[#EF4444]/25 px-4 text-xs font-medium text-[#EF4444] hover:bg-[#EF4444]/10"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>تفريغ السجل بالكامل</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Hall Accounts, PIN Security & Optional Cloud Sync */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Branch / Activity Accounts & Local PBKDF2 PIN Lock */}
        <div className="luxury-glass space-y-4 rounded-xl p-5">
          <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
            <Building2 className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#F8FAFC]">
              حسابات الفروع والأنشطة وقفل الأمان (PIN)
            </h2>
          </div>

          <div className="space-y-2">
            <label htmlFor="hallSelector" className="block text-xs font-semibold text-[#CBD5E1]">
              النشاط / الفرع النشط حالياً ({halls.length})
            </label>
            <div className="flex flex-wrap gap-2">
              <select
                id="hallSelector"
                value={hallId}
                onChange={(e) => void onSwitchHall(e.target.value)}
                className="min-h-[40px] flex-1 rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-xs font-semibold text-[#F8FAFC]"
              >
                {halls.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} ({h.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newHallName}
                onChange={(e) => setNewHallName(e.target.value)}
                placeholder="إنشاء حساب مستقل لفرع أو نشاط جديد..."
                className="min-h-[38px] flex-1 rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-xs text-white placeholder-[#64748B]"
              />
              <button
                type="button"
                onClick={() => {
                  if (newHallName.trim()) {
                    void onCreateHall(newHallName.trim());
                    setNewHallName('');
                  }
                }}
                className="rounded-lg border border-[#D4AF37]/35 bg-[#D4AF37]/15 px-3 text-xs font-semibold text-[#F3E5AB] whitespace-nowrap"
              >
                + إضافة فرع / نشاط
              </button>
            </div>
          </div>

          <div className="border-t border-white/[0.08] pt-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#CBD5E1]">قفل الشاشة المحلي برمز PIN</span>
              <span className={pinEnabled ? 'text-[#10B981]' : 'text-[#94A3B8]'}>
                {pinEnabled ? 'مفعّل (PBKDF2)' : 'غير مفعّل'}
              </span>
            </div>
            {pinFeedback && (
              <p className="text-xs text-[#E5C158]">{pinFeedback}</p>
            )}
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                dir="ltr"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="رمز PIN (4-12 رقم)"
                className="min-h-[38px] flex-1 rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-center font-mono text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  void onSetPin(pinInput)
                    .then(() => {
                      setPinInput('');
                      setPinFeedback('تم حفظ رمز القفل المحلي بنجاح.');
                    })
                    .catch((err) =>
                      setPinFeedback(err instanceof Error ? err.message : 'رمز غير صالح.')
                    );
                }}
                className="luxury-gold-btn rounded-lg px-4 text-xs font-bold"
              >
                {pinEnabled ? 'تحديث PIN' : 'تفعيل PIN'}
              </button>
              {pinEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    void onDisablePin().then(() => setPinFeedback('تم إلغاء قفل PIN.'));
                  }}
                  className="rounded-lg border border-[#EF4444]/30 px-3 text-xs text-[#FCA5A5]"
                >
                  إلغاء
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Optional Sync Center */}
        <div className="luxury-glass space-y-4 rounded-xl p-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#F8FAFC]">
                المزامنة الاختيارية بين الأجهزة
              </h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                syncConfig.configured
                  ? 'bg-[#10B981]/15 text-[#10B981]'
                  : 'bg-white/[0.06] text-[#94A3B8]'
              }`}
            >
              {syncConfig.configured ? 'الخادم جاهز' : 'محلي فقط'}
            </span>
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#070B14]/70 p-3 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">عمليات بانتظار المزامنة (Outbox):</span>
              <span className="font-mono font-bold text-[#E5C158]">{pendingOutboxCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">تعارضات تتطلب قرارك:</span>
              <span className="font-mono font-bold text-[#F59E0B]">
                {syncConflicts.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">آخر مزامنة:</span>
              <span className="font-mono text-[#CBD5E1]">
                {syncState?.lastSyncAt ? syncState.lastSyncAt.slice(0, 16).replace('T', ' ') : 'لم تتم بعد'}
              </span>
            </div>
          </div>

          {!syncConfig.configured && (
            <p className="text-[11px] leading-relaxed text-[#94A3B8]">
              {syncConfig.reason}
            </p>
          )}

          {syncMessage && (
            <p className="rounded border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-[#F3E5AB]">
              {syncMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onToggleSync(!syncState?.syncEnabled)}
              className={`min-h-[38px] rounded-lg border px-3 text-xs font-semibold ${
                syncState?.syncEnabled
                  ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]'
                  : 'border-white/[0.12] bg-white/[0.04] text-[#CBD5E1]'
              }`}
            >
              {syncState?.syncEnabled ? 'تعطيل المزامنة' : 'تفعيل المزامنة الاختيارية'}
            </button>

            <button
              type="button"
              disabled={syncing}
              onClick={() => {
                setSyncing(true);
                void onTriggerSync()
                  .then((res) => setSyncMessage(res.message))
                  .finally(() => setSyncing(false));
              }}
              className="luxury-gold-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-4 text-xs font-bold disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>مزامنة الآن</span>
            </button>

            {syncConflicts.length > 0 && (
              <button
                type="button"
                onClick={onOpenConflictsModal}
                className="min-h-[38px] rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-3 text-xs font-bold text-[#FDE68A]"
              >
                حل التعارضات ({syncConflicts.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* License Activation Status & Dual-Format Upgrade */}
      <div className="luxury-glass space-y-4 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#F8FAFC]">
                حالة التفعيل والترخيص (Legacy + V2 Ed25519)
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              يدعم النظام مفاتيح الإصدار الأول بالكامل بالإضافة إلى شهادات التوقيع الآمن V2.
            </p>
          </div>

          <span
            className={`rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
              licenseState.mode === 'full'
                ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981]'
                : 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B]'
            }`}
          >
            {licenseState.mode === 'full'
              ? licenseState.format === 'v2'
                ? 'ترخيص V2 موقع رقمياً'
                : 'نسخة كاملة مفعلة'
              : 'نسخة تجريبية'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-center">
          <div className="space-y-2 rounded-lg border border-white/[0.08] bg-[#070B14]/70 px-4 py-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#94A3B8]">الرمز النشط حالياً:</span>
              <span dir="ltr" className="truncate font-mono font-semibold text-[#F3E5AB]">
                {licenseState.key}
              </span>
            </div>
            {licenseState.mode === 'full' && licenseState.licensedHallName && (
              <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                <span className="text-[#94A3B8]">اسم الجهة المرخّصة:</span>
                <span className="font-bold text-[#E5C158]">
                  {licenseState.licensedHallName}
                </span>
              </div>
            )}
            {licenseState.mode === 'trial' && typeof trialRemainingMs === 'number' && (
              <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                <span className="text-[#94A3B8]">الوقت المتبقي للتجربة:</span>
                <span dir="ltr" className="font-mono font-bold text-[#F59E0B] tabular-nums">
                  {formatTrialCountdown(trialRemainingMs)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onLockApp}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.03] px-4 text-xs font-semibold text-[#CBD5E1] hover:border-[#F59E0B]/40 hover:text-[#F59E0B]"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>قفل التطبيق وإعادة تعيين التفعيل</span>
            </button>
          </div>
        </div>

        {licenseFeedback && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              licenseFeedback.type === 'success'
                ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
                : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
            }`}
          >
            {licenseFeedback.text}
          </div>
        )}

        {(v2UpgradePreview ||
          (legacyUpgradePreview?.valid && legacyUpgradePreview.licensedHallName)) && (
          <div className="flex items-center gap-2 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-3 py-2 text-xs font-bold text-[#F3E5AB]">
            <Award className="h-4 w-4 shrink-0 text-[#E5C158]" aria-hidden="true" />
            <span>
              اسم الجهة المرخّصة:{' '}
              {v2UpgradePreview || legacyUpgradePreview?.licensedHallName}
            </span>
          </div>
        )}

        <form onSubmit={handleActivateNewKey} className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            dir="ltr"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={newKeyInput}
            onChange={(e) => {
              setNewKeyInput(e.target.value);
              if (licenseFeedback) setLicenseFeedback(null);
            }}
            placeholder="أدخل رمز تفعيل جديد أو شهادة V2 للترقية"
            className="min-h-[42px] flex-1 rounded-lg border border-white/[0.12] bg-[#070B14]/80 px-3 text-center font-mono text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#D4AF37] focus:outline-none"
          />
          <button
            type="submit"
            className="luxury-gold-btn inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-5 text-xs font-bold whitespace-nowrap"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>تفعيل الرمز الجديد</span>
          </button>
        </form>
      </div>

      {/* Audit Log Viewer */}
      <div className="luxury-glass rounded-xl p-5">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#F8FAFC]">
              سجل التدقيق والعمليات (Audit Log)
            </h2>
          </div>
          <span className="text-xs text-[#94A3B8]">آخر {auditLogs.length} عملية</span>
        </div>
        {auditLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">
            لا توجد عمليات مسجلة بعد.
          </p>
        ) : (
          <div className="mt-3 max-h-60 divide-y divide-white/[0.06] overflow-y-auto text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-[#CBD5E1]">{log.summary}</span>
                <span dir="ltr" className="font-mono text-[11px] text-[#64748B] tabular-nums">
                  {log.createdAt.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
