import { AttendanceStatus, ExpenseCategory, PaymentMethod, PaymentType, WorkerStatus, WorksiteStatus } from '../types';

/**
 * Format currency in Algerian Dinars (DZD) with centimes support (الكسور العشرية / السنتيم)
 */
export function formatDZD(amount: number | null | undefined, forceDecimals = false): string {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '0 د.ج';
  }
  const num = Number(amount);
  const hasCentimes = Math.abs(num % 1) >= 0.005;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: hasCentimes || forceDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `${formatted} د.ج`;
}

/**
 * Format date string (YYYY-MM-DD) into readable Arabic date
 */
export function formatArabicDate(dateStr: string, includeDayName = true): string {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    
    return date.toLocaleDateString('ar-DZ', {
      weekday: includeDayName ? 'long' : undefined,
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Short date formatted as DD/MM/YYYY
 */
export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  } catch {
    return dateStr;
  }
}

/**
 * Get today's date formatted as YYYY-MM-DD in local time
 */
export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Label and badge color for attendance status
 */
export function getAttendanceStatusInfo(status: AttendanceStatus): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  bgClass: string;
  textClass: string;
  days: number;
} {
  switch (status) {
    case 'present':
      return {
        label: 'حاضر (يوم كامل)',
        shortLabel: 'حاضر',
        badgeClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
        bgClass: 'bg-emerald-500 text-white',
        textClass: 'text-emerald-600 dark:text-emerald-400',
        days: 1.0,
      };
    case 'half_day':
      return {
        label: 'نصف يوم (0.5)',
        shortLabel: 'نصف يوم',
        badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
        bgClass: 'bg-amber-500 text-slate-900',
        textClass: 'text-amber-600 dark:text-amber-400',
        days: 0.5,
      };
    case 'paid_leave':
    case 'unpaid_leave':
      return {
        label: 'عطلة',
        shortLabel: 'عطلة',
        badgeClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-200 dark:border-sky-500/30',
        bgClass: 'bg-sky-500 text-slate-950 font-bold',
        textClass: 'text-sky-600 dark:text-sky-400',
        days: 0,
      };
    case 'absent':
      return {
        label: 'غائب',
        shortLabel: 'غائب',
        badgeClass: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
        bgClass: 'bg-rose-500 text-white',
        textClass: 'text-rose-600 dark:text-rose-400',
        days: 0,
      };
    default:
      return {
        label: 'غير مسجل',
        shortLabel: '-',
        badgeClass: 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600',
        bgClass: 'bg-slate-700 text-white',
        textClass: 'text-slate-600 dark:text-slate-300',
        days: 0,
      };
  }
}

/**
 * Worker status labels
 */
export function getWorkerStatusInfo(status: WorkerStatus): { label: string; badgeClass: string } {
  switch (status) {
    case 'active':
      return { label: 'نشط', badgeClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30' };
    case 'suspended':
      return { label: 'متوقف مؤقتاً', badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30' };
    case 'archived':
      return { label: 'مؤرشف', badgeClass: 'bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-600' };
  }
}

/**
 * Worksite status labels
 */
export function getWorksiteStatusInfo(status: WorksiteStatus): { label: string; badgeClass: string } {
  switch (status) {
    case 'active':
      return { label: 'قيد الإنجاز', badgeClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30' };
    case 'completed':
      return { label: 'مكتملة ومنتهية', badgeClass: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/30' };
    case 'archived':
      return { label: 'مؤرشفة (مغلقة)', badgeClass: 'bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600' };
    case 'paused':
      return { label: 'متوقفة مؤقتاً', badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30' };
  }
}

/**
 * Payment type labels
 */
export function getPaymentTypeInfo(type: PaymentType): { label: string; badgeClass: string; isDeduction: boolean } {
  switch (type) {
    case 'advance':
      return { label: 'تسبيق (سلفة)', badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30', isDeduction: true };
    case 'wage_payment':
      return { label: 'دفعة أجر (تسديد)', badgeClass: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/30', isDeduction: true };
    case 'bonus':
      return { label: 'مكافأة / منحة', badgeClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30', isDeduction: false };
  }
}

/**
 * Payment method labels
 */
export function getPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'نقداً (كاش)';
    case 'baridimob':
      return 'بريدي موب (BaridiMob)';
    case 'ccp':
      return 'حوالة بريدية (CCP)';
    case 'bank':
      return 'تحويل بنكي';
    case 'other':
      return 'أخرى';
  }
}

/**
 * Expense category info
 */
export function getExpenseCategoryInfo(category: ExpenseCategory): { label: string; iconName: string; colorClass: string } {
  switch (category) {
    case 'fuel':
      return { label: 'وقود ومحروقات', iconName: 'Fuel', colorClass: 'text-amber-600 dark:text-amber-400' };
    case 'transport':
      return { label: 'نقل وتوصيل', iconName: 'Truck', colorClass: 'text-blue-600 dark:text-blue-400' };
    case 'tools':
      return { label: 'أدوات وعِدد', iconName: 'Wrench', colorClass: 'text-indigo-600 dark:text-indigo-400' };
    case 'materials':
      return { label: 'مواد وكوابل', iconName: 'Layers', colorClass: 'text-purple-600 dark:text-purple-400' };
    case 'maintenance':
      return { label: 'صيانة وإصلاح', iconName: 'Hammer', colorClass: 'text-rose-600 dark:text-rose-400' };
    case 'equipment':
      return { label: 'معدات وعتاد', iconName: 'Wrench', colorClass: 'text-amber-600 dark:text-amber-300' };
    case 'wages':
      return { label: 'أجور ومتفرقات', iconName: 'Coins', colorClass: 'text-emerald-600 dark:text-emerald-300' };
    case 'other':
    default:
      return { label: 'مصاريف أخرى', iconName: 'MoreHorizontal', colorClass: 'text-slate-600 dark:text-slate-400' };
  }
}

/**
 * Converts positive integer numbers up to millions into Arabic words for financial receipts
 */
export function numberToArabicWords(amount: number): string {
  const n = Math.floor(Math.abs(amount));
  if (n === 0) return 'صفر دينار جزائري';

  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  const teens = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

  function convertHundreds(num: number): string {
    const parts: string[] = [];
    const h = Math.floor(num / 100);
    const rem = num % 100;

    if (h > 0) parts.push(hundreds[h]);

    if (rem > 0) {
      if (rem < 10) {
        parts.push(ones[rem]);
      } else if (rem < 20) {
        parts.push(teens[rem - 10]);
      } else {
        const u = rem % 10;
        const t = Math.floor(rem / 10);
        if (u > 0) {
          parts.push(`${ones[u]} و${tens[t]}`);
        } else {
          parts.push(tens[t]);
        }
      }
    }
    return parts.join(' و');
  }

  const parts: string[] = [];
  const millions = Math.floor(n / 1000000);
  const thousands = Math.floor((n % 1000000) / 1000);
  const remainder = n % 1000;

  if (millions > 0) {
    if (millions === 1) parts.push('مليون');
    else if (millions === 2) parts.push('مليونان');
    else if (millions >= 3 && millions <= 10) parts.push(`${convertHundreds(millions)} ملايين`);
    else parts.push(`${convertHundreds(millions)} مليون`);
  }

  if (thousands > 0) {
    if (thousands === 1) parts.push('ألف');
    else if (thousands === 2) parts.push('ألفان');
    else if (thousands >= 3 && thousands <= 10) parts.push(`${convertHundreds(thousands)} آلاف`);
    else parts.push(`${convertHundreds(thousands)} ألف`);
  }

  if (remainder > 0) {
    parts.push(convertHundreds(remainder));
  }

  const result = parts.join(' و');
  const centimes = Math.round((Math.abs(amount) % 1) * 100);
  if (centimes > 0) {
    return `فقط ${result} دينار جزائري و${convertHundreds(centimes)} سنتيم لا غير`;
  }
  return `فقط ${result} دينار جزائري لا غير`;
}
