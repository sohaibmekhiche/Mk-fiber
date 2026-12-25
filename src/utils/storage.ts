import { AppDatabase, AttendanceRecord, ExpenseRecord, OvertimeRecord, PaymentRecord, Worker, Worksite } from '../types';
import { getTodayDateString } from './formatters';

const STORAGE_KEY = 'mkfiber_database_v1';

function getPastDate(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const INITIAL_WORKSITES: Worksite[] = [
  {
    id: 'ws-1',
    name: 'مشروع ربط الألياف البصرية - الجزائر العاصمة',
    code: 'FIB-ALG-01',
    location: 'الجزائر العاصمة (بئر مراد رايس / حيدرة)',
    supervisor: 'مراد بن عيسى',
    startDate: '2026-09-01',
    status: 'active',
    description: 'تمديد وربط شبكة الألياف البصرية للمؤسسات والمباني السكنية',
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'ws-2',
    name: 'ورشة إنجاز وتمديد قنوات الشبكة - وهران',
    code: 'NET-ORN-02',
    location: 'وهران (حي الصباح / إيسطو)',
    supervisor: 'كريم ملوك',
    startDate: '2026-09-15',
    status: 'active',
    description: 'أشغال الحفر وتمديد الكوابل تحت الأرضية وإعادة تهيئة الرصيف',
    createdAt: '2026-09-15T08:00:00Z',
  },
  {
    id: 'ws-3',
    name: 'مشروع مركز البيانات والاتصالات - قسنطينة',
    code: 'DAT-QST-03',
    location: 'قسنطينة (المدينة الجديدة علي منجلي)',
    supervisor: 'صالح بوزيد',
    startDate: '2026-08-01',
    status: 'completed',
    description: 'تجهيز صالة السيرفرات وغرف التوصيل المركزية',
    createdAt: '2026-08-01T08:00:00Z',
  },
];

export const INITIAL_WORKERS: Worker[] = [
  {
    id: 'w-1',
    name: 'أحمد قدور',
    phone: '0661234567',
    nationalId: '10982345112',
    jobTitle: 'تقني لحام ألياف بصرية',
    dailyWage: 3500,
    overtimeHourlyRate: 600,
    startDate: '2026-09-01',
    status: 'active',
    assignedWorksiteId: 'ws-1',
    notes: 'مختص في لحام الألياف بصرية فايبر أوبتيك وقياس OTDR',
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'w-2',
    name: 'مصطفى رحماني',
    phone: '0770987654',
    nationalId: '10873456981',
    jobTitle: 'بنّاء ورئيس فريق',
    dailyWage: 3200,
    overtimeHourlyRate: 500,
    startDate: '2026-09-01',
    status: 'active',
    assignedWorksiteId: 'ws-1',
    notes: 'بناء غرف التفتيش وصب القواعد الخرسانية',
    createdAt: '2026-09-01T08:00:00Z',
  },
  {
    id: 'w-3',
    name: 'يوسف بلقاسم',
    phone: '0555123987',
    nationalId: '10923456780',
    jobTitle: 'كهربائي شبكات وتوصيلات',
    dailyWage: 3000,
    overtimeHourlyRate: 500,
    startDate: '2026-09-05',
    status: 'active',
    assignedWorksiteId: 'ws-2',
    notes: 'مسؤول عن لوحات التوزيع وتأريض الشبكات',
    createdAt: '2026-09-05T08:00:00Z',
  },
  {
    id: 'w-4',
    name: 'عبد القادر بوعلام',
    phone: '0669876123',
    nationalId: '10765432109',
    jobTitle: 'مساعد ورشة وحفار',
    dailyWage: 2300,
    overtimeHourlyRate: 400,
    startDate: '2026-09-10',
    status: 'active',
    assignedWorksiteId: 'ws-1',
    notes: 'أعمال الحفر وتمرير الكوابل وسحب الخيوط',
    createdAt: '2026-09-10T08:00:00Z',
  },
  {
    id: 'w-5',
    name: 'رضوان سحنون',
    phone: '0772345678',
    nationalId: '10812345671',
    jobTitle: 'سائق شاحنة وآليات',
    dailyWage: 2800,
    overtimeHourlyRate: 450,
    startDate: '2026-09-15',
    status: 'active',
    assignedWorksiteId: 'ws-2',
    notes: 'سائق شاحنة النقل ورافعة الأنابيب',
    createdAt: '2026-09-15T08:00:00Z',
  },
  {
    id: 'w-6',
    name: 'سمير عثماني',
    phone: '0560112233',
    nationalId: '10955443322',
    jobTitle: 'تقني سحب وتركيب كوابل',
    dailyWage: 2700,
    overtimeHourlyRate: 450,
    startDate: '2026-09-20',
    status: 'active',
    assignedWorksiteId: 'ws-2',
    notes: 'سحب الكوابل الأرضية والداخلية',
    createdAt: '2026-09-20T08:00:00Z',
  },
];

export function generateInitialDatabase(): AppDatabase {
  const today = getTodayDateString();
  const d1 = getPastDate(1);
  const d2 = getPastDate(2);
  const d3 = getPastDate(3);
  const d4 = getPastDate(4);

  const attendance: AttendanceRecord[] = [
    // Today
    { id: 'att-1', workerId: 'w-1', worksiteId: 'ws-1', date: today, status: 'present', dailyWageSnapshot: 3500, updatedAt: today },
    { id: 'att-2', workerId: 'w-2', worksiteId: 'ws-1', date: today, status: 'present', dailyWageSnapshot: 3200, updatedAt: today },
    { id: 'att-3', workerId: 'w-3', worksiteId: 'ws-2', date: today, status: 'present', dailyWageSnapshot: 3000, updatedAt: today },
    { id: 'att-4', workerId: 'w-4', worksiteId: 'ws-1', date: today, status: 'half_day', dailyWageSnapshot: 2300, notes: 'إذن مغادرة نصف يوم', updatedAt: today },
    { id: 'att-5', workerId: 'w-5', worksiteId: 'ws-2', date: today, status: 'present', dailyWageSnapshot: 2800, updatedAt: today },
    { id: 'att-6', workerId: 'w-6', worksiteId: 'ws-2', date: today, status: 'absent', dailyWageSnapshot: 2700, notes: 'غياب مبرر عائلي', updatedAt: today },
    
    // Day -1
    { id: 'att-7', workerId: 'w-1', worksiteId: 'ws-1', date: d1, status: 'present', dailyWageSnapshot: 3500, updatedAt: d1 },
    { id: 'att-8', workerId: 'w-2', worksiteId: 'ws-1', date: d1, status: 'present', dailyWageSnapshot: 3200, updatedAt: d1 },
    { id: 'att-9', workerId: 'w-3', worksiteId: 'ws-2', date: d1, status: 'present', dailyWageSnapshot: 3000, updatedAt: d1 },
    { id: 'att-10', workerId: 'w-4', worksiteId: 'ws-1', date: d1, status: 'present', dailyWageSnapshot: 2300, updatedAt: d1 },
    { id: 'att-11', workerId: 'w-5', worksiteId: 'ws-2', date: d1, status: 'present', dailyWageSnapshot: 2800, updatedAt: d1 },
    { id: 'att-12', workerId: 'w-6', worksiteId: 'ws-2', date: d1, status: 'present', dailyWageSnapshot: 2700, updatedAt: d1 },

    // Day -2
    { id: 'att-13', workerId: 'w-1', worksiteId: 'ws-1', date: d2, status: 'present', dailyWageSnapshot: 3500, updatedAt: d2 },
    { id: 'att-14', workerId: 'w-2', worksiteId: 'ws-1', date: d2, status: 'present', dailyWageSnapshot: 3200, updatedAt: d2 },
    { id: 'att-15', workerId: 'w-3', worksiteId: 'ws-2', date: d2, status: 'present', dailyWageSnapshot: 3000, updatedAt: d2 },
    { id: 'att-16', workerId: 'w-4', worksiteId: 'ws-1', date: d2, status: 'present', dailyWageSnapshot: 2300, updatedAt: d2 },
    { id: 'att-17', workerId: 'w-5', worksiteId: 'ws-2', date: d2, status: 'present', dailyWageSnapshot: 2800, updatedAt: d2 },
    { id: 'att-18', workerId: 'w-6', worksiteId: 'ws-2', date: d2, status: 'present', dailyWageSnapshot: 2700, updatedAt: d2 },

    // Day -3
    { id: 'att-19', workerId: 'w-1', worksiteId: 'ws-1', date: d3, status: 'present', dailyWageSnapshot: 3500, updatedAt: d3 },
    { id: 'att-20', workerId: 'w-2', worksiteId: 'ws-1', date: d3, status: 'present', dailyWageSnapshot: 3200, updatedAt: d3 },
    { id: 'att-21', workerId: 'w-3', worksiteId: 'ws-2', date: d3, status: 'half_day', dailyWageSnapshot: 3000, updatedAt: d3 },
    { id: 'att-22', workerId: 'w-4', worksiteId: 'ws-1', date: d3, status: 'present', dailyWageSnapshot: 2300, updatedAt: d3 },
    { id: 'att-23', workerId: 'w-5', worksiteId: 'ws-2', date: d3, status: 'present', dailyWageSnapshot: 2800, updatedAt: d3 },
    { id: 'att-24', workerId: 'w-6', worksiteId: 'ws-2', date: d3, status: 'present', dailyWageSnapshot: 2700, updatedAt: d3 },

    // Day -4
    { id: 'att-25', workerId: 'w-1', worksiteId: 'ws-1', date: d4, status: 'present', dailyWageSnapshot: 3500, updatedAt: d4 },
    { id: 'att-26', workerId: 'w-2', worksiteId: 'ws-1', date: d4, status: 'paid_leave', dailyWageSnapshot: 3200, notes: 'عطلة رسمية', updatedAt: d4 },
    { id: 'att-27', workerId: 'w-3', worksiteId: 'ws-2', date: d4, status: 'present', dailyWageSnapshot: 3000, updatedAt: d4 },
    { id: 'att-28', workerId: 'w-4', worksiteId: 'ws-1', date: d4, status: 'present', dailyWageSnapshot: 2300, updatedAt: d4 },
  ];

  const overtime: OvertimeRecord[] = [
    {
      id: 'ot-1',
      workerId: 'w-1',
      worksiteId: 'ws-1',
      date: d1,
      hours: 3,
      hourlyRateSnapshot: 600,
      totalAmount: 1800,
      notes: 'إكمال لحام علبة التوزيع المركزية رقم 4',
      createdAt: d1,
    },
    {
      id: 'ot-2',
      workerId: 'w-2',
      worksiteId: 'ws-1',
      date: d2,
      hours: 2.5,
      hourlyRateSnapshot: 500,
      totalAmount: 1250,
      notes: 'صب الخرسانة المسلحة وتأمين الممر',
      createdAt: d2,
    },
    {
      id: 'ot-3',
      workerId: 'w-4',
      worksiteId: 'ws-1',
      date: d1,
      hours: 2,
      hourlyRateSnapshot: 400,
      totalAmount: 800,
      notes: 'مساعدة الفريق في غلق الحفريات',
      createdAt: d1,
    },
    {
      id: 'ot-4',
      workerId: 'w-3',
      worksiteId: 'ws-2',
      date: d2,
      hours: 4,
      hourlyRateSnapshot: 500,
      totalAmount: 2000,
      notes: 'توصيل كابل الضغط المنخفض الرئيسي',
      createdAt: d2,
    },
  ];

  const payments: PaymentRecord[] = [
    {
      id: 'pay-1',
      workerId: 'w-1',
      worksiteId: 'ws-1',
      date: d3,
      type: 'advance',
      amount: 5000,
      paymentMethod: 'cash',
      referenceNumber: 'REC-2026-001',
      notes: 'تسبيق نقدي لمصاريف طارئة',
      createdAt: d3,
    },
    {
      id: 'pay-2',
      workerId: 'w-2',
      worksiteId: 'ws-1',
      date: d4,
      type: 'advance',
      amount: 4000,
      paymentMethod: 'baridimob',
      referenceNumber: 'BMOB-9832145',
      notes: 'تسبيق عبر بريدي موب',
      createdAt: d4,
    },
    {
      id: 'pay-3',
      workerId: 'w-4',
      worksiteId: 'ws-1',
      date: d2,
      type: 'advance',
      amount: 3000,
      paymentMethod: 'cash',
      referenceNumber: 'REC-2026-002',
      notes: 'تسبيق أسبوعي',
      createdAt: d2,
    },
    {
      id: 'pay-4',
      workerId: 'w-3',
      worksiteId: 'ws-2',
      date: d3,
      type: 'advance',
      amount: 4500,
      paymentMethod: 'cash',
      referenceNumber: 'REC-2026-003',
      notes: 'سلفة على الأجر',
      createdAt: d3,
    },
    {
      id: 'pay-5',
      workerId: 'w-1',
      worksiteId: 'ws-1',
      date: d2,
      type: 'bonus',
      amount: 2000,
      paymentMethod: 'cash',
      notes: 'مكافأة جودة إتقان وسرعة اللحام',
      createdAt: d2,
    },
  ];

  const expenses: ExpenseRecord[] = [
    {
      id: 'exp-1',
      worksiteId: 'ws-1',
      date: d1,
      category: 'fuel',
      amount: 4500,
      paidBy: 'مراد بن عيسى',
      invoiceNumber: 'NAFT-4412',
      notes: 'مازوت للمولد الكهربائي وشاحنة الورشة',
      createdAt: d1,
    },
    {
      id: 'exp-2',
      worksiteId: 'ws-1',
      date: d2,
      category: 'materials',
      amount: 14500,
      paidBy: 'مراد بن عيسى',
      invoiceNumber: 'INV-8812',
      notes: 'شراء أنابيب حماية PVC وملاط إسمنتي سريع الجفاف',
      createdAt: d2,
    },
    {
      id: 'exp-3',
      worksiteId: 'ws-1',
      date: d3,
      category: 'meals',
      amount: 3600,
      paidBy: 'مراد بن عيسى',
      invoiceNumber: 'RES-091',
      notes: 'وجبات غداء لعمال الورشة',
      createdAt: d3,
    },
    {
      id: 'exp-4',
      worksiteId: 'ws-2',
      date: d1,
      category: 'tools',
      amount: 7200,
      paidBy: 'كريم ملوك',
      invoiceNumber: 'OUT-552',
      notes: 'شراء كوابل سحب فولاذية ورؤوس أدوات ثقب',
      createdAt: d1,
    },
    {
      id: 'exp-5',
      worksiteId: 'ws-2',
      date: d2,
      category: 'fuel',
      amount: 3800,
      paidBy: 'رضوان سحنون',
      invoiceNumber: 'NAFT-991',
      notes: 'وقود شاحنة النقل',
      createdAt: d2,
    },
  ];

  return {
    version: 1,
    lastBackupDate: new Date().toISOString(),
    workers: INITIAL_WORKERS,
    worksites: INITIAL_WORKSITES,
    attendance,
    overtime,
    payments,
    expenses,
    files: [
      {
        id: 'file-sample-1',
        name: 'مخطط تمديد الألياف البصرية - الجزائر العاصمة',
        category: 'worksites',
        worksiteId: 'ws-1',
        fileType: 'pdf',
        fileName: 'fiber_map_algiers_2026.pdf',
        fileSize: 145000,
        createdAt: '2026-09-02',
        notes: 'المخطط التنفيذي لمسار الكوابل وغرف التفتيش',
      },
      {
        id: 'file-sample-2',
        name: 'عقد تزويد مواد الحفر والمواسير',
        category: 'contracts',
        worksiteId: 'ws-1',
        fileType: 'document',
        fileName: 'supply_contract_2026.pdf',
        fileSize: 85000,
        createdAt: '2026-09-05',
        notes: 'عقد التوريد المعتمد مع شركة مواد البناء',
      },
      {
        id: 'file-sample-3',
        name: 'فاتورة كراء آليات الحفر الثقيلة',
        category: 'invoices',
        worksiteId: 'ws-2',
        fileType: 'image',
        fileName: 'invoice_excavator_sep.jpg',
        fileSize: 62000,
        createdAt: '2026-09-18',
        notes: 'فاتورة تسوية إيجار الحفارة للشهر الماضي',
      },
      {
        id: 'file-sample-4',
        name: 'رخصة أشغال الحفر وشهادة المطابقة الإدارية',
        category: 'administrative',
        worksiteId: 'ws-1',
        fileType: 'pdf',
        fileName: 'administrative_permit.pdf',
        fileSize: 110000,
        createdAt: '2026-09-01',
        notes: 'ترخيص رسمي صادر عن بلدية بئر مراد رايس',
      }
    ],
  };
}

/**
 * Creates a completely clean and empty database (no demo data, no workers)
 */
export function createEmptyDatabase(): AppDatabase {
  return {
    version: 1,
    lastBackupDate: new Date().toISOString(),
    workers: [],
    worksites: [],
    attendance: [],
    overtime: [],
    payments: [],
    expenses: [],
    files: [],
    odsProjects: [],
  };
}

export function getUserStorageKey(userId: string): string {
  return `mkfiber_user_${userId}_v1`;
}

export function clearLocalStorageData(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('mkfiber_database_snapshots_v1');
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('mkfiber_user_') || key.startsWith('mkfiber_database_'))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

export function loadUserDatabase(userId: string): AppDatabase | null {
  return null;
}

export function saveUserDatabase(userId: string, db: AppDatabase): void {
  // Pure Online-Only: LocalStorage disabled for all entity data
}

/**
 * Pure Online-Only: Memory only, no LocalStorage
 */
export function loadDatabase(): AppDatabase {
  return createEmptyDatabase();
}

/**
 * Pure Online-Only: LocalStorage disabled
 */
export function saveDatabase(db: AppDatabase): void {
  // Pure Online-Only: LocalStorage disabled for all entity data
}

/**
 * Triggers JSON download of the complete database
 */
export function exportDatabaseAsJSON(db: AppDatabase): void {
  const exportData = {
    ...db,
    lastBackupDate: new Date().toISOString(),
  };
  const jsonStr = JSON.stringify(exportData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = getTodayDateString();
  link.setAttribute('href', url);
  link.setAttribute('download', `mkfiber_backup_${today}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Validates and imports a JSON database string
 */
export function importDatabaseFromJSON(jsonString: string): { success: boolean; data?: AppDatabase; error?: string } {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      return { success: false, error: 'الملف لا يحتوي على كائن بيانات صالح' };
    }
    if (!Array.isArray(parsed.workers)) {
      return { success: false, error: 'تنسيق الملف غير متوافق: مصفوفة العمال مفقودة' };
    }

    const validatedDb: AppDatabase = {
      version: parsed.version || 1,
      lastBackupDate: new Date().toISOString(),
      workers: parsed.workers || [],
      worksites: parsed.worksites || [],
      attendance: parsed.attendance || [],
      overtime: parsed.overtime || [],
      payments: parsed.payments || [],
      expenses: parsed.expenses || [],
      files: Array.isArray(parsed.files) ? parsed.files : [],
      odsProjects: Array.isArray(parsed.odsProjects) ? parsed.odsProjects : [],
    };

    saveDatabase(validatedDb);
    return { success: true, data: validatedDb };
  } catch (err) {
    return { success: false, error: 'فشل تحليل ملف JSON. تأكد من سلامة الملف وصحته.' };
  }
}

/**
 * Exports data into a CSV string with BOM for correct Arabic rendering in Excel
 */
export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  // UTF-8 BOM so Microsoft Excel correctly displays Arabic text without encoding corruption
  const BOM = '\uFEFF';
  const csvContent = rows
    .map(row => 
      row
        .map(cell => {
          const val = cell === null || cell === undefined ? '' : String(cell);
          // Escape quotes
          const escaped = val.replace(/"/g, '""');
          return `"${escaped}"`;
        })
        .join(',')
    )
    .join('\r\n');

  const fullCSV = BOM + headers.map(h => `"${h.replace(/"/g, '""')}"`).join(',') + '\r\n' + csvContent;
  const blob = new Blob([fullCSV], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ==========================================
// DEMO PURGE, SMART MERGE & SNAPSHOT SYSTEM
// ==========================================

export const DEMO_WORKER_IDS = ['w-1', 'w-2', 'w-3', 'w-4', 'w-5', 'w-6'];
export const DEMO_WORKSITE_IDS = ['ws-1', 'ws-2', 'ws-3'];

export function isDemoWorker(id: string): boolean {
  return DEMO_WORKER_IDS.includes(id);
}

export function isDemoWorksite(id: string): boolean {
  return DEMO_WORKSITE_IDS.includes(id);
}

/**
 * Checks if the database is only containing default initial demo data
 */
export function isPureDemoDatabase(db: AppDatabase): boolean {
  if (!db.workers || db.workers.length === 0) return false;
  const hasOnlyDemoWorkers = db.workers.every(w => isDemoWorker(w.id));
  const hasOnlyDemoWorksites = db.worksites.every(ws => isDemoWorksite(ws.id));
  return hasOnlyDemoWorkers && hasOnlyDemoWorksites;
}

/**
 * Checks if database has mixed demo items and user items
 */
export function hasMixedDemoData(db: AppDatabase): boolean {
  const hasDemo = db.workers.some(w => isDemoWorker(w.id)) || db.worksites.some(ws => isDemoWorksite(ws.id));
  const hasCustom = db.workers.some(w => !isDemoWorker(w.id)) || db.worksites.some(ws => !isDemoWorksite(ws.id));
  return hasDemo && hasCustom;
}

/**
 * Strips demo workers, worksites, and their corresponding transactions
 */
export function purgeDemoEntities(db: AppDatabase): AppDatabase {
  const cleanWorkers = db.workers.filter(w => !isDemoWorker(w.id));
  let cleanWorksites = db.worksites.filter(ws => !isDemoWorksite(ws.id));

  // If all worksites were demo, create a default clean worksite so the user isn't left empty
  if (cleanWorksites.length === 0) {
    cleanWorksites = [{
      id: `ws-${Date.now()}`,
      name: 'ورشة العمل الرئيسية',
      code: 'WS-01',
      location: 'الجزائر',
      supervisor: 'المشرف',
      startDate: new Date().toISOString().split('T')[0],
      status: 'active',
      description: 'الورشة الأساسية',
      createdAt: new Date().toISOString(),
    }];
  }

  const defaultWorksiteId = cleanWorksites[0]?.id || '';
  const cleanWorkerIds = new Set(cleanWorkers.map(w => w.id));
  const cleanWorksiteIds = new Set(cleanWorksites.map(ws => ws.id));

  // Reassign workers whose worksite was a demo worksite
  const reassignedWorkers = cleanWorkers.map(w => ({
    ...w,
    assignedWorksiteId: (w.assignedWorksiteId && cleanWorksiteIds.has(w.assignedWorksiteId)) ? w.assignedWorksiteId : defaultWorksiteId
  }));

  const cleanAttendance = db.attendance.filter(a => 
    cleanWorkerIds.has(a.workerId) && !isDemoWorker(a.workerId)
  ).map(a => ({
    ...a,
    worksiteId: cleanWorksiteIds.has(a.worksiteId) ? a.worksiteId : defaultWorksiteId
  }));

  const cleanOvertime = db.overtime.filter(o => 
    cleanWorkerIds.has(o.workerId) && !isDemoWorker(o.workerId)
  ).map(o => ({
    ...o,
    worksiteId: cleanWorksiteIds.has(o.worksiteId) ? o.worksiteId : defaultWorksiteId
  }));

  const cleanPayments = db.payments.filter(p => 
    cleanWorkerIds.has(p.workerId) && !isDemoWorker(p.workerId)
  ).map(p => ({
    ...p,
    worksiteId: p.worksiteId && cleanWorksiteIds.has(p.worksiteId) ? p.worksiteId : defaultWorksiteId
  }));

  const cleanExpenses = db.expenses.filter(e => 
    !isDemoWorksite(e.worksiteId)
  ).map(e => ({
    ...e,
    worksiteId: cleanWorksiteIds.has(e.worksiteId) ? e.worksiteId : defaultWorksiteId
  }));

  return {
    version: db.version || 1,
    lastBackupDate: new Date().toISOString(),
    workers: reassignedWorkers,
    worksites: cleanWorksites,
    attendance: cleanAttendance,
    overtime: cleanOvertime,
    payments: cleanPayments,
    expenses: cleanExpenses,
    files: db.files || [],
  };
}

/**
 * Intelligent non-destructive database merger
 * Resolves multi-device edits by ID and entity keys
 */
export function smartMergeDatabases(localDb: AppDatabase, remoteDb: AppDatabase): AppDatabase {
  // If one of them is pure demo, prefer the real one completely
  if (isPureDemoDatabase(localDb) && !isPureDemoDatabase(remoteDb)) {
    return remoteDb;
  }
  if (!isPureDemoDatabase(localDb) && isPureDemoDatabase(remoteDb)) {
    return localDb;
  }

  // 1. Worksites Map: local first, then remote overrides
  const worksitesMap = new Map<string, Worksite>();
  localDb.worksites.forEach(ws => worksitesMap.set(ws.id, ws));
  remoteDb.worksites.forEach(ws => worksitesMap.set(ws.id, ws));

  // 2. Workers Map: local first, then remote overrides
  const workersMap = new Map<string, Worker>();
  localDb.workers.forEach(w => workersMap.set(w.id, w));
  remoteDb.workers.forEach(w => {
    if (!workersMap.has(w.id)) {
      workersMap.set(w.id, w);
    } else {
      const existing = workersMap.get(w.id)!;
      // Remote worker overwrites local fields
      workersMap.set(w.id, {
        ...existing,
        ...w,
      });
    }
  });

  // 3. Attendance Map: local first, then remote overrides
  const attendanceMap = new Map<string, AttendanceRecord>();
  localDb.attendance.forEach(att => attendanceMap.set(`${att.workerId}_${att.date}`, att));
  remoteDb.attendance.forEach(att => attendanceMap.set(`${att.workerId}_${att.date}`, att));

  // 4. Overtime Map: local first, then remote overrides
  const overtimeMap = new Map<string, OvertimeRecord>();
  localDb.overtime.forEach(ot => overtimeMap.set(ot.id, ot));
  remoteDb.overtime.forEach(ot => overtimeMap.set(ot.id, ot));

  // 5. Payments Map: local first, then remote overrides
  const paymentsMap = new Map<string, PaymentRecord>();
  localDb.payments.forEach(pay => paymentsMap.set(pay.id, pay));
  remoteDb.payments.forEach(pay => paymentsMap.set(pay.id, pay));

  // 6. Expenses Map: local first, then remote overrides
  const expensesMap = new Map<string, ExpenseRecord>();
  localDb.expenses.forEach(exp => expensesMap.set(exp.id, exp));
  remoteDb.expenses.forEach(exp => expensesMap.set(exp.id, exp));

  // 7. Files Map: local first, then remote overrides
  const filesMap = new Map<string, any>();
  (localDb.files || []).forEach(f => filesMap.set(f.id, f));
  (remoteDb.files || []).forEach(f => filesMap.set(f.id, f));

  // 8. ODS Projects Map: local first, then remote overrides
  const odsProjectsMap = new Map<string, any>();
  (localDb.odsProjects || []).forEach(p => odsProjectsMap.set(p.id, p));
  (remoteDb.odsProjects || []).forEach(p => odsProjectsMap.set(p.id, p));

  const mergedDb: AppDatabase = {
    version: Math.max(localDb.version || 1, remoteDb.version || 1),
    lastBackupDate: new Date().toISOString(),
    workers: Array.from(workersMap.values()),
    worksites: Array.from(worksitesMap.values()),
    attendance: Array.from(attendanceMap.values()),
    overtime: Array.from(overtimeMap.values()),
    payments: Array.from(paymentsMap.values()),
    expenses: Array.from(expensesMap.values()),
    files: Array.from(filesMap.values()),
    odsProjects: Array.from(odsProjectsMap.values()),
  };

  // If there are real user workers, purge fake demo items to keep clean accounts
  const hasCustomWorkers = mergedDb.workers.some(w => !isDemoWorker(w.id));
  if (hasCustomWorkers) {
    return purgeDemoEntities(mergedDb);
  }

  return mergedDb;
}

// ==========================================
// AUTOMATIC SNAPSHOTS & RECOVERY
// ==========================================

export interface LocalSnapshot {
  id: string;
  timestamp: string;
  label: string;
  workersCount: number;
  worksitesCount: number;
  data: AppDatabase;
}

const SNAPSHOTS_KEY = 'mkfiber_database_snapshots_v1';

export function saveLocalSnapshot(db: AppDatabase, label: string): void {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    let list: LocalSnapshot[] = raw ? JSON.parse(raw) : [];

    const newSnapshot: LocalSnapshot = {
      id: `snap-${Date.now()}`,
      timestamp: new Date().toISOString(),
      label,
      workersCount: db.workers.length,
      worksitesCount: db.worksites.length,
      data: JSON.parse(JSON.stringify(db)),
    };

    // Prepend new snapshot, keep last 10
    list = [newSnapshot, ...list.filter(s => s.id !== newSnapshot.id)].slice(0, 10);
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
  } catch (err) {
    console.warn('Failed to save snapshot:', err);
  }
}

export function getLocalSnapshots(): LocalSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function restoreSnapshotById(id: string): AppDatabase | null {
  const snapshots = getLocalSnapshots();
  const found = snapshots.find(s => s.id === id);
  if (!found) return null;
  saveDatabase(found.data);
  return found.data;
}

/**
 * Deep clones an AppDatabase to ensure all nested arrays and objects receive fresh references in React state
 */
export function deepCloneDatabase(database: AppDatabase): AppDatabase {
  return {
    version: database.version || 1,
    lastBackupDate: database.lastBackupDate || new Date().toISOString(),
    workers: Array.isArray(database.workers) ? database.workers.map(w => ({ ...w })) : [],
    worksites: Array.isArray(database.worksites) ? database.worksites.map(ws => ({ ...ws })) : [],
    attendance: Array.isArray(database.attendance) ? database.attendance.map(a => ({ ...a })) : [],
    overtime: Array.isArray(database.overtime) ? database.overtime.map(o => ({ ...o })) : [],
    payments: Array.isArray(database.payments) ? database.payments.map(p => ({ ...p })) : [],
    expenses: Array.isArray(database.expenses) ? database.expenses.map(e => ({ ...e })) : [],
    files: Array.isArray(database.files) ? database.files.map(f => ({ ...f })) : [],
    odsProjects: Array.isArray(database.odsProjects) ? database.odsProjects.map(p => ({ ...p })) : [],
  };
}

