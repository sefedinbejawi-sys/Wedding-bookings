import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Booking, HallSettings } from '../types/booking';
import { exportBackupJSON, exportBookingsToCSV } from '../utils/formatters';
import {
  formatTrialCountdown,
  LicenseState,
  validateLicenseKey,
} from '../utils/license';
import { sanitizeBookingsList } from '../utils/storage';

interface SettingsViewProps {
  settings: HallSettings;
  bookings: Booking[];
  licenseState: LicenseState;
  trialRemainingMs?: number | null;
  onSaveSettings: (next: HallSettings) => void;
  onImportBackup: (bookings: Booking[], settings?: HallSettings) => void;
  onClearSampleData: () => void;
  onClearAllData: () => void;
  onLoadSampleData: () => void;
  onUpdateLicense: (next: LicenseState) => void;
  onLockApp: () => void;
}

const CURRENCY_PRESETS = ['د.ج', 'ر.س', 'د.إ', 'د.ك', 'د.م', '$', '€'];

export function SettingsView({
  settings,
  bookings,
  licenseState,
  trialRemainingMs,
  onSaveSettings,
  onImportBackup,
  onClearSampleData,
  onClearAllData,
  onLoadSampleData,
  onUpdateLicense,
  onLockApp,
}: SettingsViewProps) {
  const [form, setForm] = useState<HallSettings>(settings);
  const [savedToast, setSavedToast] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // License management state
  const [newKeyInput, setNewKeyInput] = useState('');
  const [licenseFeedback, setLicenseFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const sampleCount = bookings.filter((b) => b.isSample).length;
  const isHallNameLocked =
    licenseState.mode === 'full' && Boolean(licenseState.licensedHallName);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      hallName: isHallNameLocked
        ? licenseState.licensedHallName!
        : settings.hallName,
    }));
  }, [isHallNameLocked, licenseState.licensedHallName, settings.hallName]);

  const liveUpgradePreview = useMemo(() => {
    if (!newKeyInput.trim()) return null;
    return validateLicenseKey(newKeyInput);
  }, [newKeyInput]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({
      ...form,
      hallName: isHallNameLocked
        ? licenseState.licensedHallName!
        : form.hallName.trim() || 'قاعة الحفلات',
      currency: form.currency.trim() || 'د.ج',
    });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2500);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed)) {
          const clean = sanitizeBookingsList(parsed);
          onImportBackup(clean);
          setStatusMessage({
            type: 'success',
            text: `تمت استعادة ${clean.length} حجز بنجاح.`,
          });
        } else if (parsed && Array.isArray(parsed.bookings)) {
          const clean = sanitizeBookingsList(parsed.bookings);
          onImportBackup(clean, parsed.settings);
          if (parsed.settings) {
            setForm((prev) => ({
              ...prev,
              hallName: isHallNameLocked
                ? licenseState.licensedHallName!
                : String(parsed.settings.hallName || prev.hallName),
              hallPhone: String(parsed.settings.hallPhone ?? prev.hallPhone),
              hallAddress: String(parsed.settings.hallAddress ?? prev.hallAddress),
              currency: String(parsed.settings.currency || prev.currency),
            }));
          }
          setStatusMessage({
            type: 'success',
            text: `تمت استعادة النسخة الاحتياطية (${clean.length} حجز) بنجاح.`,
          });
        } else {
          setStatusMessage({
            type: 'error',
            text: 'صيغة الملف غير صالحة. يرجى اختيار ملف نسخة احتياطية JSON صحيح.',
          });
        }
      } catch {
        setStatusMessage({
          type: 'error',
          text: 'تعذر قراءة الملف. تأكد من أنه ملف JSON صالح.',
        });
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleActivateNewKey = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateLicenseKey(newKeyInput);
    if (!res.valid || !res.mode || !res.normalizedKey) {
      setLicenseFeedback({
        type: 'error',
        text: res.reason || 'رمز التفعيل غير صالح.',
      });
      return;
    }

    onUpdateLicense({
      activated: true,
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
      aria-label="إعدادات القاعة والترخيص والنسخ الاحتياطي"
      className="space-y-6"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Hall Settings Form */}
        <form
          onSubmit={handleSubmit}
          className="luxury-glass space-y-5 rounded-xl p-5 lg:col-span-2"
        >
          <div className="border-b border-white/[0.08] pb-3">
            <h2 className="text-base font-bold text-[#F8FAFC]">
              إعدادات القاعة والوصل
            </h2>
            <p className="mt-1 text-xs text-[#94A3B8]">
              تُحفظ هذه البيانات محلياً وتظهر في الواجهة الرئيسية ووصل الحجز المطبوع
              ورسائل التذكير للزبائن.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="hallName"
                  className="block text-xs font-semibold text-[#CBD5E1]"
                >
                  اسم قاعة الحفلات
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
              {isHallNameLocked && (
                <p className="mt-1 text-[11px] text-[#94A3B8]">
                  اسم القاعة مرتبط تلقائياً برمز التفعيل الرسمي ولا يمكن تعديله في النسخة المرخّصة.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="hallPhone"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                هاتف الإدارة (للوصل والواجهة)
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
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hallAddress"
                className="mb-1.5 block text-xs font-semibold text-[#CBD5E1]"
              >
                عنوان القاعة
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

        {/* Backup, Export & Sample Data Management */}
        <div className="luxury-glass space-y-5 rounded-xl p-5">
          <div className="border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#F8FAFC]">
                النسخ الاحتياطي والتصدير
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              تصدير جداول إكسل أو حفظ نسخة احتياطية كاملة واستعادتها في أي وقت.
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
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10 px-4 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/20"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>تصدير جدول إكسل (CSV)</span>
            </button>

            <button
              type="button"
              onClick={() => exportBackupJSON(bookings, settings)}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 text-xs font-semibold text-[#E5C158] hover:bg-[#D4AF37]/20"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>تصدير نسخة احتياطية (JSON)</span>
            </button>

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
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-semibold text-[#F8FAFC] hover:bg-white/[0.08]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>استعادة نسخة احتياطية (JSON)</span>
            </button>
          </div>

          <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
            <h3 className="text-xs font-semibold text-[#94A3B8]">
              إدارة البيانات التجريبية والسجل
            </h3>

            {sampleCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  onClearSampleData();
                  setStatusMessage({
                    type: 'success',
                    text: 'تم مسح الحجوزات التجريبية مع الإبقاء على حجوزاتك الفعلية.',
                  });
                }}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 text-xs font-semibold text-[#F59E0B] hover:bg-[#F59E0B]/20"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>مسح البيانات التجريبية (البدء من الصفر)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onLoadSampleData();
                  setStatusMessage({
                    type: 'success',
                    text: 'تمت إضافة حجوزات تجريبية للمعاينة.',
                  });
                }}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-white/[0.12] px-4 text-xs font-medium text-[#CBD5E1] hover:bg-white/[0.04]"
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
                    onClearAllData();
                    setConfirmClearAll(false);
                    setStatusMessage({
                      type: 'success',
                      text: 'تم تفريغ جميع الحجوزات من السجل.',
                    });
                  }}
                  className="min-h-[40px] flex-1 rounded-lg bg-[#EF4444] px-3 text-xs font-semibold text-white hover:bg-[#DC2626]"
                >
                  نعم، مسح الكل نهائياً
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="min-h-[40px] rounded-lg border border-white/[0.12] px-3 text-xs text-[#94A3B8] hover:text-white"
                >
                  إلغاء
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#EF4444]/25 px-4 text-xs font-medium text-[#EF4444] hover:bg-[#EF4444]/10"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>تفريغ السجل بالكامل</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* License Activation Status & Lock Controls */}
      <div className="luxury-glass space-y-4 rounded-xl p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#E5C158]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#F8FAFC]">
                حالة التفعيل والترخيص
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              يمكنك ترقية النسخة التجريبية برمز التفعيل الخاص بك أو قفل التطبيق لاختبار
              شاشة التفعيل مع الحفاظ التام على جميع حجوزاتك.
            </p>
          </div>

          <span
            className={`rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
              licenseState.mode === 'full'
                ? 'border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981]'
                : 'border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B]'
            }`}
          >
            {licenseState.mode === 'full' ? 'نسخة كاملة مفعلة' : 'نسخة تجريبية'}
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
                <span className="text-[#94A3B8]">اسم القاعة المرخّصة:</span>
                <span className="font-bold text-[#E5C158]">
                  {licenseState.licensedHallName}
                </span>
              </div>
            )}
            {licenseState.mode === 'trial' &&
              typeof trialRemainingMs === 'number' && (
                <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-2">
                  <span className="text-[#94A3B8]">الوقت المتبقي للتجربة:</span>
                  <span
                    dir="ltr"
                    className="font-mono font-bold text-[#F59E0B] tabular-nums"
                  >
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

        {liveUpgradePreview?.valid && liveUpgradePreview.licensedHallName && (
          <div className="flex items-center gap-2 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-3 py-2 text-xs font-bold text-[#F3E5AB]">
            <Award className="h-4 w-4 shrink-0 text-[#E5C158]" aria-hidden="true" />
            <span>اسم القاعة المرخّصة: {liveUpgradePreview.licensedHallName}</span>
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
            placeholder="أدخل رمز تفعيل جديد للترقية"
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
    </section>
  );
}
