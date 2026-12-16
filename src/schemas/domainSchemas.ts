import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const time24Regex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const bookingPeriodSchema = z.enum([
  'full_day',
  'half_day_morning',
  'half_day_evening',
]);

export const appointmentStatusSchema = z.enum([
  'confirmed',
  'pending',
  'completed',
  'cancelled',
]);

export const bookingInputSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(2, 'اسم العميل يجب أن يحتوي على حرفين على الأقل')
      .max(120, 'اسم العميل طويل جداً'),
    phone: z
      .string()
      .trim()
      .min(6, 'يرجى إدخال رقم هاتف صحيح')
      .max(32, 'رقم الهاتف طويل جداً'),
    date: z
      .string()
      .trim()
      .regex(isoDateRegex, 'تاريخ الموعد غير صالح (YYYY-MM-DD)'),
    appointmentTime: z
      .string()
      .trim()
      .refine((v) => v === '' || time24Regex.test(v), 'صيغة وقت الموعد غير صالحة (HH:mm)')
      .optional()
      .default(''),
    serviceType: z
      .string()
      .trim()
      .max(100, 'اسم الخدمة أو التصنيف طويل جداً')
      .optional()
      .default(''),
    status: appointmentStatusSchema.optional().default('confirmed'),
    period: bookingPeriodSchema,
    guestsCount: z
      .number({ error: 'عدد الأشخاص غير صالح' })
      .int('عدد الأشخاص يجب أن يكون رقماً صحيحاً')
      .min(1, 'عدد الأشخاص يجب أن يكون 1 على الأقل')
      .max(10000, 'عدد الأشخاص تجاوز الحد المسموح'),
    totalAmount: z
      .number({ error: 'المبلغ الكلي غير صالح' })
      .finite('المبلغ الكلي غير صالح')
      .positive('يجب أن يكون المبلغ الكلي أكبر من صفر')
      .max(1_000_000_000, 'المبلغ الكلي غير منطقي'),
    paidAmount: z
      .number({ error: 'المبلغ المدفوع غير صالح' })
      .finite('المبلغ المدفوع غير صالح')
      .min(0, 'المبلغ المدفوع لا يمكن أن يكون سالباً'),
    notes: z.string().trim().max(1500, 'الملاحظات طويلة جداً').default(''),
  })
  .refine((val) => val.paidAmount <= val.totalAmount, {
    message: 'لا يمكن أن يتجاوز المبلغ المدفوع القيمة الإجمالية للموعد',
    path: ['paidAmount'],
  });

export const paymentInputSchema = z.object({
  amount: z
    .number({ error: 'مبلغ الدفعة غير صالح' })
    .finite('مبلغ الدفعة غير صالح')
    .positive('يجب أن يكون مبلغ الدفعة أكبر من صفر')
    .max(1_000_000_000, 'المبلغ تجاوز الحد المسموح'),
  date: z
    .string()
    .trim()
    .regex(isoDateRegex, 'تاريخ الدفعة غير صالح (YYYY-MM-DD)'),
  note: z.string().trim().max(300, 'ملاحظة الدفعة طويلة جداً').optional(),
});

export const paymentReversalSchema = z.object({
  bookingId: z.string().trim().min(1),
  targetPaymentId: z.string().trim().min(1),
  reason: z
    .string()
    .trim()
    .min(3, 'يرجى كتابة سبب واضح للتصحيح أو الإلغاء (3 أحرف على الأقل)')
    .max(300),
  date: z
    .string()
    .trim()
    .regex(isoDateRegex, 'تاريخ التسوية غير صالح (YYYY-MM-DD)'),
});

export const hallSettingsSchema = z.object({
  hallId: z.string().trim().optional(),
  hallName: z.string().trim().min(1, 'اسم النشاط أو الجهة مطلوب').max(140),
  hallPhone: z.string().trim().max(40).default(''),
  hallAddress: z.string().trim().max(240).default(''),
  businessCategory: z.string().trim().max(64).optional(),
  currency: z.string().trim().min(1).max(16).default('د.ج'),
  soundAlertsEnabled: z.boolean().default(true),
  browserNotificationsEnabled: z.boolean().default(false),
  contractTerms: z.string().trim().max(2000).optional(),
  updatedAt: z.string().optional(),
});

export const paymentRecordSchema = z.object({
  id: z.string().trim().min(1),
  hallId: z.string().trim().optional(),
  bookingId: z.string().trim().optional(),
  amount: z.number().finite(),
  date: z.string().regex(isoDateRegex),
  note: z.string().optional(),
  kind: z.enum(['payment', 'reversal', 'adjustment']).optional(),
  referencePaymentId: z.string().optional(),
  reversalReason: z.string().optional(),
  createdAt: z.string().optional(),
});

export const bookingRecordSchema = z.object({
  id: z.string().trim().min(1),
  hallId: z.string().trim().optional(),
  receiptNumber: z.string().trim().min(1),
  customerName: z.string().trim().min(1),
  phone: z.string().trim().default(''),
  date: z.string().regex(isoDateRegex),
  appointmentTime: z.string().optional(),
  serviceType: z.string().optional(),
  status: appointmentStatusSchema.optional(),
  notes: z.string().default(''),
  period: bookingPeriodSchema,
  guestsCount: z.number().int().min(1),
  totalAmount: z.number().finite().min(0),
  paidAmount: z.number().finite().min(0),
  payments: z.array(paymentRecordSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string().optional(),
  version: z.number().int().min(1).optional(),
  syncStatus: z.enum(['synced', 'pending', 'conflict']).optional(),
  deletedAt: z.string().nullable().optional(),
  isSample: z.boolean().optional(),
});

export const backupEnvelopeSchema = z.object({
  schemaVersion: z.string().default('1.0'),
  app: z.string().optional(),
  hallId: z.string().optional(),
  exportedAt: z.string(),
  encrypted: z.literal(false).optional(),
  settings: hallSettingsSchema.partial().optional(),
  receiptSequenceNext: z.number().int().min(1).optional(),
  bookings: z.array(z.unknown()),
});

export const encryptedBackupEnvelopeSchema = z.object({
  schemaVersion: z.literal('2.0'),
  app: z.literal('QAAATI_PRO_2'),
  encrypted: z.literal(true),
  kdf: z.literal('PBKDF2-SHA256'),
  iterations: z.number().int().min(100_000),
  cipher: z.literal('AES-256-GCM'),
  salt: z.string().min(8),
  iv: z.string().min(8),
  ciphertext: z.string().min(8),
  exportedAt: z.string(),
});

export const licenseV2PayloadSchema = z.object({
  version: z.literal(2),
  licenseId: z.string().trim().min(4).max(64),
  hallId: z.string().trim().min(2).max(64),
  hallName: z.string().trim().min(2).max(140),
  productId: z.literal('QAAATI_PRO_2'),
  issuedAt: z.string().min(10),
  expiresAt: z.string().nullable().optional(),
  plan: z.enum(['standard', 'pro', 'enterprise']).default('pro'),
  allowedDevices: z.number().int().min(1).max(100).default(3),
  signature: z.string().trim().min(32),
});
