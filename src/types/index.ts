export type WorkerStatus = 'active' | 'suspended' | 'archived';

export interface Worker {
  id: string;
  name: string;
  phone: string;
  nationalId?: string;
  jobTitle: string; // e.g. بنّاء, لحام ألياف بصرية, كهربائي, عامل يومي, رئيس ورشة, سائق
  dailyWage: number; // in DZD (د.ج)
  overtimeHourlyRate: number; // in DZD/hour (د.ج/ساعة)
  startDate: string; // YYYY-MM-DD
  status: WorkerStatus;
  assignedWorksiteId?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type WorksiteStatus = 'active' | 'completed' | 'paused' | 'archived';

export interface Worksite {
  id: string;
  name: string;
  code?: string;
  location: string;
  supervisor: string;
  startDate: string;
  endDate?: string;
  status: WorksiteStatus;
  description?: string;
  createdAt: string;
  updatedAt?: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'paid_leave' | 'unpaid_leave';

export interface AttendanceRecord {
  id: string;
  workerId: string;
  worksiteId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  dailyWageSnapshot: number; // to preserve historical rate
  notes?: string;
  updatedAt: string;
}

export interface OvertimeRecord {
  id: string;
  workerId: string;
  worksiteId: string;
  date: string; // YYYY-MM-DD
  hours: number;
  hourlyRateSnapshot: number;
  totalAmount: number; // hours * hourlyRateSnapshot
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type PaymentType = 'advance' | 'wage_payment' | 'bonus';
export type PaymentMethod = 'cash' | 'baridimob' | 'ccp' | 'bank' | 'other';

export interface PaymentRecord {
  id: string;
  workerId: string;
  worksiteId?: string;
  date: string; // YYYY-MM-DD
  type: PaymentType;
  amount: number; // in DZD
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type ExpenseCategory = 
  | 'fuel'         // وقود
  | 'transport'    // نقل
  | 'equipment'    // معدات
  | 'wages'        // أجور
  | 'maintenance'  // صيانة
  | 'tools'        // أدوات ومستلزمات
  | 'materials'    // مواد بناء
  | 'meals'        // إعاشة
  | 'other';       // أخرى

export interface ExpenseRecord {
  id: string;
  name?: string; // اسم المصروف
  worksiteId: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  amount: number; // in DZD
  paidBy?: string;
  invoiceNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

// Categories for Files & Documents Management (NO worker files)
export type FileCategory = 
  | 'worksites'      // ملفات الورشات والشونطيات
  | 'contracts'      // العقود والاتفاقيات
  | 'invoices'       // الفواتير
  | 'administrative' // الوثائق الإدارية
  | 'other';         // ملفات أخرى

export type FileType = 'image' | 'pdf' | 'document' | 'other';

export interface AppFileRecord {
  id: string;
  name: string; // اسم الملف
  category: FileCategory; // التصنيف
  worksiteId?: string; // الورشة المرتبطة (اختياري)
  fileType: FileType; // نوع الملف
  fileData?: string; // Base64 data URL for preview and download
  blobRef?: string; // Optional Firestore blob document ID for large attachments
  fileName?: string; // Original filename (e.g. contract-2026.pdf)
  fileSize?: number; // Size in bytes
  mimeType?: string; // MIME type
  documentDate?: string; // تاريخ الوثيقة (YYYY-MM-DD)
  referenceNumber?: string; // الرقم المرجعي / رقم الفاتورة أو العقد
  supplierOrClient?: string; // المتعامل / المورد / الهيئة
  amount?: number; // المبلغ بدون رسوم (HT) بالدينار الجزائري مع السنتيم
  aiExtracted?: boolean; // هل تمت القراءة والتعبئة بالذكاء الاصطناعي
  createdAt: string; // تاريخ الإنشاء / التسجيل
  updatedAt?: string;
  notes?: string; // ملاحظات
}

// ==========================================
// ODS & PROJECT LIFECYCLE MANAGEMENT TYPES
// ==========================================

export type ODSStage = 
  | 'execution'           // 1. قيد إنجاز الأشغال (الأيام المتبقية تحسب وتظهر لحظياً)
  | 'attachement_proforma' // 2. مطلوب إرفاق الأتشمون والفاتورة الشكلية
  | 'waiting_franchise'    // 3. في انتظار إرسال الفرونشيز
  | 'final_invoice'        // 4. مطلوب إعداد ورفع الفاتورة النهائية
  | 'waiting_payment'      // 5. في انتظار التحصيل والدفع
  | 'completed_paid';      // 6. مكتمل ومدفوع بالكامل 🟢

export type FranchiseStatus = 'waiting' | 'received' | 'not_required';
export type ODSPaymentStatus = 'unpaid' | 'partial' | 'paid';

export interface ODSProjectAttachedDoc {
  name: string;
  dataUrl?: string; // Base64 data URL for preview and download
  blobRef?: string; // Optional Firestore blob document ID for large attachments
  fileName?: string;
  fileType: 'image' | 'pdf' | 'document';
  fileSize?: number;
  uploadedAt: string;
}

export type RetenueGarantieStatus = 'pending' | 'matured' | 'recovered';

export type ODSProjectType = 
  | 'odn_canalisation'      // ODN Canalisation (قنوات ومسارات الأنابيب للشبكة البصرية)
  | 'odn'                   // ODN (شبكة التوزيع والألياف البصرية والكوابل)
  | 'installation_abonnes'  // Installation les abonnés (ربط وتركيب الزبائن والمشتركين)
  | 'other';                // أشغال أو خدمات أخرى

export interface ODSProject {
  id: string;
  // Basic info
  title: string;              // اسم المشروع أو الورشة
  location?: string;          // مكان المشروع / الورشة (الولاية / البلدية / الحي)
  projectType?: ODSProjectType; // نوع المشروع: ODN Canalisation, ODN, Installation les abonnés
  worksiteId?: string;        // الورشة المرتبطة (اختياري)
  clientName?: string;        // الهيئة أو العميل (e.g. اتصالات الجزائر)

  // Stage 1: ODS & Bon de Commande (أمر بداية الأشغال وسند الطلب)
  odsNumber: string;          // رقم الـ ODS
  odsDate: string;            // تاريخ الـ ODS (YYYY-MM-DD)
  bcNumber: string;           // رقم بون كوموند (Bon de commande)
  bcDate: string;             // تاريخ بون كوموند
  receptionDate: string;      // تاريخ استلام الـ ODS / سند الطلب
  durationDays: number;       // المدة المحددة لإنشاء وإنجاز المشروع (بالأيام)
  calculatedEndDate: string;  // تاريخ انتهاء المدة المحسوب تلقائياً
  odsDocument?: ODSProjectAttachedDoc; // وثيقة الـ ODS المرفقة
  bcDocument?: ODSProjectAttachedDoc;  // وثيقة بون كوموند المرفقة

  // Stage 2: Attachement & Facture Proforma (الأتشمون بدون مبلغ، والفاتورة الشكلية HT)
  attachementDate?: string;    // تاريخ الأتشمون
  attachementDocument?: ODSProjectAttachedDoc; // وثيقة الأتشمون المرفقة
  proformaNumber?: string;    // رقم الفاتورة الشكلية
  proformaDate?: string;      // تاريخ الفاتورة الشكلية
  proformaAmount?: number;    // مبلغ الفاتورة الشكلية بدون رسوم (Montant HT بالدينار)
  proformaDocument?: ODSProjectAttachedDoc; // وثيقة الفاتورة الشكلية المرفقة

  // Stage 3: Franchise (الفرونشيز / إعفاء أو رخصة الإعفاء)
  franchiseStatus: FranchiseStatus; // حالة الفرونشيز
  franchiseNumber?: string;   // رقم مقرر الفرونشيز
  franchiseDate?: string;     // تاريخ استلام الفرونشيز
  franchiseDocument?: ODSProjectAttachedDoc; // وثيقة الفرونشيز المرفقة

  // Stage 4: Facture Définitive (الفاتورة النهائية - المبلغ HT)
  finalInvoiceNumber?: string; // رقم الفاتورة النهائية
  finalInvoiceDate?: string;   // تاريخ الفاتورة النهائية
  finalInvoiceAmount?: number; // مبلغ الفاتورة النهائية بدون رسوم (Montant HT بالدينار)
  finalInvoiceDocument?: ODSProjectAttachedDoc; // وثيقة الفاتورة النهائية المرفقة

  // Stage 5: Payment / Encaissement (التحصيل والدفع)
  paymentStatus: ODSPaymentStatus; // حالة الدفع
  paidAmount?: number;         // المبلغ المدفوع (DZD)
  paymentDate?: string;        // تاريخ التحصيل والدفع
  paymentMethod?: PaymentMethod; // طريقة الدفع
  paymentReceiptDocument?: ODSProjectAttachedDoc; // وصل التحويل أو الإشعار البنكي

  // Retenue de Garantie 5% (خصم الضمان واسترداده بعد عام كامل)
  applyRetenueGarantie?: boolean; // تطبيق خصم ضمان حسن التنفيذ (افتراضياً 5%)
  retenueGarantieRate?: number;   // نسبة الخصم (5%)
  retenueGarantieAmount?: number; // مبلغ الضمان المقتطع (5% من الفاتورة HT)
  netPayableAmount?: number;      // المبلغ الصافي المستحق للدفع فوراً (95%)
  retenueGarantieDueDate?: string; // تاريخ استحقاق استرداد الضمان بعد مرور عام (365 يوماً)
  retenueGarantieStatus?: RetenueGarantieStatus; // حالة الضمان: قيد الانتظار، استحق بعد عام، أو تم استرداده
  retenueGarantieRecoveredDate?: string; // تاريخ استرداد الضمان
  retenueGarantieReceiptDoc?: ODSProjectAttachedDoc; // وثيقة أو وصل استرداد الضمان

  // Lifecycle Stage & Status Tracking (حالة الملف وين راهي متوقفة)
  currentStage: ODSStage;      // المرحلة المتوقف عندها الملف حالياً
  notes?: string;              // ملاحظات إضافية
  createdAt: string;
  updatedAt?: string;
}

export interface WorkerFinancialSummary {
  worker: Worker;
  payableDays: number;
  dailyWagesEarned: number;
  overtimeHours: number;
  overtimePay: number;
  bonuses: number;
  totalGrossEarnings: number;
  totalAdvances: number;
  totalPayments: number;
  totalReceived: number; // advances + payments
  outstandingBalance: number; // totalGrossEarnings - totalReceived
}

export interface AppDatabase {
  version: number;
  lastBackupDate?: string;
  workers: Worker[];
  worksites: Worksite[];
  attendance: AttendanceRecord[];
  overtime: OvertimeRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  files: AppFileRecord[];
  odsProjects?: ODSProject[];
}

// ==========================================
// JOURNAL DE CHANTIER (دفتر يومية الورشة)
// ==========================================

export type JournalEventType =
  | 'travaux_realises'   // الأشغال المنجزة
  | 'travaux_arretes'    // الأشغال المتوقفة
  | 'difficultes'        // العراقيل والمشاكل
  | 'reunions'           // الاجتماعات
  | 'instructions'       // التعليمات
  | 'interventions'      // تدخلات المصالح الخارجية
  | 'main_oeuvre'        // العمال والحضور
  | 'materiel_pannes'    // المعدات والأعطال
  | 'meteo'              // الظروف الجوية
  | 'observations'       // ملاحظات عامة
  | 'autres';            // أحداث أخرى

export type JournalLanguagePreference = 'ar' | 'fr';

export type JournalAttachmentStorageType = 'firebase_storage' | 'firestore_blob' | 'inline';

export interface JournalAttachment {
  id: string;
  name: string;
  fileName?: string;
  fileType: 'image' | 'pdf' | 'document';
  mimeType?: string;
  fileSize?: number;
  storageType: JournalAttachmentStorageType;
  storagePath?: string;
  downloadUrl?: string;
  blobRef?: string;
  dataUrl?: string;
  uploadedAt: string;
}

export interface JournalEntry {
  id: string;
  worksiteId: string;
  userId: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  title: string;
  eventType: JournalEventType;
  summary: string;
  description: string;
  arabicText?: string;
  frenchText?: string;
  preferredLang?: JournalLanguagePreference;
  observations?: string;
  rawInputText?: string;
  inputMethod: 'manual' | 'voice' | 'ai';
  attachments: JournalAttachment[];
  createdAt: string;
  updatedAt: string;
  aiGenerated?: boolean;
}

export type JournalReportPeriod = 'daily' | 'weekly' | 'monthly' | 'full_project';

// ==========================================
// ADMIN CONTROL PANEL, SUBSCRIBERS & SESSIONS
// ==========================================

export type AccountStatus = 'active' | 'pending' | 'suspended' | 'banned';
export type SubscriptionPlan = 'trial' | 'monthly' | 'yearly' | 'enterprise' | 'lifetime';
export type SubscriptionStatus = 'active' | 'trial' | 'expired' | 'suspended';

export interface SubscriberRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  phone?: string;
  companyName?: string;
  role: 'admin' | 'subscriber';
  accountStatus: AccountStatus;
  subscriptionPlan: SubscriptionPlan;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartAt?: string;
  subscriptionExpiresAt?: string;
  maxWorksites: number;
  notes?: string;
  loginCount: number;
  isCurrentlyOnline?: boolean;
  lastDevice?: string;
  lastActiveView?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastLoginAt?: unknown;
  lastSeenAt?: unknown;
}

export type SessionStatus = 'online' | 'offline' | 'kicked';

export interface ActiveSessionRecord {
  sessionId: string;
  uid: string;
  email: string;
  displayName: string;
  deviceLabel: string;
  userAgent: string;
  platform: string;
  status: SessionStatus;
  activeView: string;
  revokedByAdmin: boolean;
  revokedReason?: string;
  revokedByUid?: string;
  loginAt?: unknown;
  lastSeenAt?: unknown;
  endedAt?: unknown;
}

export interface AppGlobalConfig {
  id: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewRegistrations: boolean;
  requireAdminApproval: boolean;
  defaultTrialDays: number;
  announcementEnabled: boolean;
  announcementText: string;
  announcementType: 'info' | 'warning' | 'urgent';
  featureAiScannerEnabled: boolean;
  featureJournalEnabled: boolean;
  featureCloudSyncEnabled: boolean;
  updatedAt?: unknown;
  updatedByUid?: string;
  updatedByEmail?: string;
}

export interface AdminMemberRecord {
  uid: string;
  email: string;
  displayName: string;
  grantedByUid: string;
  grantedByEmail?: string;
  createdAt?: unknown;
}

export interface AdminAuditLogRecord {
  id: string;
  action: string;
  targetType: 'subscriber' | 'session' | 'appConfig' | 'admin';
  targetId: string;
  targetEmail?: string;
  details: string;
  performedByUid: string;
  performedByEmail: string;
  createdAt?: unknown;
}
