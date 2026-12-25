import { 
  ODSProject, 
  ODSStage, 
  FranchiseStatus, 
  ODSPaymentStatus, 
  RetenueGarantieStatus, 
  ODSProjectType,
  AppDatabase,
  Worksite
} from '../types';
import { getTodayDateString } from './formatters';

/**
 * Normalizes an ODS number for duplicate detection (case-insensitive, ignores spaces and common ODS/N° prefixes).
 */
export function normalizeODSNumberKey(odsNumber?: string): string {
  if (!odsNumber) return '';
  // Normalize Arabic/Persian numerals -> ASCII 0-9
  const ascii = odsNumber
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim()
    .toLowerCase();

  if (!ascii) return '';

  // Keep auto/synthetic prefixes intact so AUTO-* / BC-* / PF-* / FAC-* never collide with real ODS numbers
  if (/^(?:auto|bc|pf|fac)[\s\-_/]/i.test(ascii)) {
    return ascii.replace(/[\s\-_/\\.]+/g, '');
  }

  // Strip common ODS labels/prefixes including trailing hyphens/slashes/dots/colons
  let stripped = ascii
    .replace(/^(?:ordre\s*de\s*service|o\.?\s*d\.?\s*s\.?|ods|n°|numéro|numero|num|no|رقم|#|:|\s|-|\.)+/gi, '')
    .trim();

  if (!stripped) return '';

  // Normalize "045 - 2025" or "045 / 2025" -> "45/2025"
  const pairMatch = stripped.match(/^0*(\d+)\s*[/\\\-_]+\s*(\d{2,4})$/);
  if (pairMatch) {
    return `${parseInt(pairMatch[1], 10)}/${pairMatch[2]}`;
  }

  // Normalize standalone numeric ODS like "0045" -> "45"
  if (/^0*\d+$/.test(stripped)) {
    return String(parseInt(stripped, 10));
  }

  return stripped.replace(/\s+/g, '');
}

/**
 * Returns an existing ODS project with the same normalized ODS number (excluding `excludeId` when editing).
 */
export function findDuplicateODSProject(
  projects: ODSProject[],
  odsNumber?: string,
  excludeId?: string
): ODSProject | undefined {
  const targetKey = normalizeODSNumberKey(odsNumber);
  if (!targetKey) return undefined;
  return projects.find(
    (p) => p.id !== excludeId && normalizeODSNumberKey(p.odsNumber) === targetKey
  );
}

export const INSTALLATION_ABONNES_ZONES = [
  'مسيلة',
  'سيدي عيسى',
  'بوسعادة',
  'مسيلة 2',
] as const;

export type InstallationAbonnesZone = (typeof INSTALLATION_ABONNES_ZONES)[number];

/**
 * Normalizes a zone/location string to one of the 4 canonical Wilaya de M'Sila zones
 * ('مسيلة 2', 'سيدي عيسى', 'بوسعادة', 'مسيلة') when matched, keeping specific zones ahead of generic 'مسيلة'.
 */
export function normalizeZoneName(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned === 'غير محدد') return '';

  // Specific sub-zones MUST be checked BEFORE generic 'مسيلة' (since letterheads mention DOT M'Sila)
  if (/(?:ال)?م[\s'\-’`]?سيل[ةه]\s*[-_/]?\s*(?:0?2|ii\b)|m[\s'\-’`]?sila\s*[-_/]?\s*(?:0?2|ii\b)/i.test(cleaned)) {
    return 'مسيلة 2';
  }
  if (/سيدي\s*عيس[ىيا]|sidi[\s\-_/]+a[iï]ssa|s[\s./\-]+a[iï]ssa/i.test(cleaned)) {
    return 'سيدي عيسى';
  }
  if (/بو\s*سعاد[ةه]|bou[\s\-_]*s{1,2}a[aâ]da/i.test(cleaned)) {
    return 'بوسعادة';
  }
  if (/(?:ال)?م[\s'\-’`]?سيل[ةه]|m[\s'\-’`]?sila/i.test(cleaned)) {
    return 'مسيلة';
  }

  return cleaned;
}

/**
 * Scans multiple text candidates (location, objet, title, notes, fileName) to detect one of the 4 canonical zones.
 * Checks 'مسيلة 2', 'سيدي عيسى', and 'بوسعادة' across all inputs before falling back to 'مسيلة'.
 */
export function detectZoneFromTexts(...texts: Array<string | undefined>): InstallationAbonnesZone | '' {
  const nonEmpty = texts
    .map((t) =>
      (t || '')
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((t) => t.length > 0 && t !== 'غير محدد');

  if (nonEmpty.length === 0) return '';

  for (const t of nonEmpty) {
    if (/(?:ال)?م[\s'\-’`]?سيل[ةه]\s*[-_/]?\s*(?:0?2|ii\b)|m[\s'\-’`]?sila\s*[-_/]?\s*(?:0?2|ii\b)/i.test(t)) {
      return 'مسيلة 2';
    }
  }
  for (const t of nonEmpty) {
    if (/سيدي\s*عيس[ىيا]|sidi[\s\-_/]+a[iï]ssa|s[\s./\-]+a[iï]ssa/i.test(t)) {
      return 'سيدي عيسى';
    }
  }
  for (const t of nonEmpty) {
    if (/بو\s*سعاد[ةه]|bou[\s\-_]*s{1,2}a[aâ]da/i.test(t)) {
      return 'بوسعادة';
    }
  }
  for (const t of nonEmpty) {
    if (/(?:ال)?م[\s'\-’`]?سيل[ةه]|m[\s'\-’`]?sila/i.test(t)) {
      return 'مسيلة';
    }
  }

  return '';
}

/**
 * Formats the title strictly for 'installation_abonnes' projects: ODS number and Zone only.
 * Example: "280/2026 - مسيلة", "280/2026 - سيدي عيسى", "280/2026 - بوسعادة", "280/2026 - مسيلة 2".
 */
export function formatInstallationAbonnesTitle(odsNumber?: string, zone?: string): string {
  const cleanOds = (odsNumber || '').trim();
  const cleanZone = normalizeZoneName(zone);
  if (cleanOds && cleanZone) {
    return `${cleanOds} - ${cleanZone}`;
  }
  return cleanOds || cleanZone || '';
}

/**
 * Idempotently migrates existing 'installation_abonnes' ODS projects (and linked worksites)
 * so their title uses "ODS Number - Zone" (مسيلة / سيدي عيسى / بوسعادة / مسيلة 2) instead of old Objet or ODS + Date.
 */
export function migrateInstallationAbonnesTitles(
  database: AppDatabase
): { database: AppDatabase; updatedCount: number } {
  const existingODS = database.odsProjects || [];
  const existingWorksites = database.worksites || [];

  if (existingODS.length === 0) {
    return { database, updatedCount: 0 };
  }

  let updatedCount = 0;
  const worksiteUpdates = new Map<string, { name: string; location?: string }>();

  const nextODS = existingODS.map((p) => {
    if (p.projectType !== 'installation_abonnes') {
      return p;
    }

    const linkedWs = p.worksiteId ? existingWorksites.find((w) => w.id === p.worksiteId) : undefined;
    const detectedCanonicalZone = detectZoneFromTexts(
      p.location,
      p.title,
      linkedWs?.location,
      linkedWs?.name,
      p.notes,
      p.odsDocument?.fileName,
      p.odsDocument?.name,
      p.bcDocument?.fileName
    );
    const fallbackLocation =
      p.location && p.location.trim() && p.location.trim() !== 'غير محدد'
        ? normalizeZoneName(p.location)
        : '';
    const resolvedZone = detectedCanonicalZone || fallbackLocation;

    const cleanOds = (p.odsNumber || '').trim();
    const targetTitle =
      formatInstallationAbonnesTitle(cleanOds, resolvedZone) || cleanOds || p.title;
    const targetLocation = detectedCanonicalZone || p.location;

    const titleChanged = Boolean(targetTitle && targetTitle !== p.title);
    const locationChanged = Boolean(
      detectedCanonicalZone &&
        (!p.location || p.location === 'غير محدد' || normalizeZoneName(p.location) === detectedCanonicalZone) &&
        p.location !== detectedCanonicalZone
    );

    if (p.worksiteId && linkedWs) {
      const wsTitleDiffers = Boolean(targetTitle && linkedWs.name !== targetTitle);
      const wsLocDiffers = Boolean(
        detectedCanonicalZone &&
          (!linkedWs.location ||
            linkedWs.location === 'غير محدد' ||
            normalizeZoneName(linkedWs.location) === detectedCanonicalZone) &&
          linkedWs.location !== detectedCanonicalZone
      );
      if (wsTitleDiffers || wsLocDiffers) {
        worksiteUpdates.set(p.worksiteId, {
          name: targetTitle || linkedWs.name,
          location: wsLocDiffers ? detectedCanonicalZone : linkedWs.location,
        });
      }
    }

    if (!titleChanged && !locationChanged) {
      return p;
    }

    updatedCount++;
    return {
      ...p,
      title: targetTitle || p.title,
      location: locationChanged ? targetLocation : p.location,
    };
  });

  const nextWorksitesBase =
    worksiteUpdates.size > 0
      ? existingWorksites.map((ws) => {
          const patch = worksiteUpdates.get(ws.id);
          if (!patch) return ws;
          return {
            ...ws,
            name: patch.name,
            location: patch.location ?? ws.location,
          };
        })
      : existingWorksites;

  // Idempotently align ODS project end dates and linked worksite startDates to next working day after receptionDate
  let lifecycleChanged = false;
  const startSyncMap = new Map<string, string>();
  const finalODS = nextODS.map((p) => {
    const rec = (p.receptionDate || '').trim();
    if (!rec || !/^\d{4}-\d{2}-\d{2}$/.test(rec)) return p;

    const expectedStart = calculateProjectStartDateFromReception(rec);
    if (p.worksiteId) {
      startSyncMap.set(p.worksiteId, expectedStart);
    }

    const dur = Number(p.durationDays) || 0;
    if (dur > 0) {
      const legacyEnd = calculateDatePlusDays(rec, dur);
      const expectedEnd = calculateODSEndDate(rec, dur);
      if ((!p.calculatedEndDate || p.calculatedEndDate === legacyEnd) && expectedEnd && p.calculatedEndDate !== expectedEnd) {
        lifecycleChanged = true;
        return { ...p, calculatedEndDate: expectedEnd };
      }
    }
    return p;
  });

  const finalWorksites = nextWorksitesBase.map((ws) => {
    const expectedStart = startSyncMap.get(ws.id);
    if (!expectedStart) return ws;
    const linkedProj = finalODS.find((p) => p.worksiteId === ws.id);
    const rec = linkedProj?.receptionDate || '';
    const odsD = linkedProj?.odsDate || '';
    if ((!ws.startDate || ws.startDate === rec || (odsD && ws.startDate === odsD)) && ws.startDate !== expectedStart) {
      lifecycleChanged = true;
      return { ...ws, startDate: expectedStart };
    }
    return ws;
  });

  if (updatedCount === 0 && worksiteUpdates.size === 0 && !lifecycleChanged) {
    return { database, updatedCount: 0 };
  }

  return {
    database: {
      ...database,
      odsProjects: finalODS,
      worksites: finalWorksites,
    },
    updatedCount: Math.max(updatedCount, worksiteUpdates.size, lifecycleChanged ? 1 : 0),
  };
}

/**
 * Calculates a future or past date by adding N days to a base date (YYYY-MM-DD)
 */
export function calculateDatePlusDays(baseDateStr: string, days: number): string {
  if (!baseDateStr) return '';
  const numDays = Number(days) || 0;
  try {
    const [y, m, d] = baseDateStr.split('-').map(Number);
    // Use noon (12:00:00) to eliminate daylight saving time (DST) shifts
    const date = new Date(y, m - 1, d, 12, 0, 0);
    date.setDate(date.getDate() + numDays);
    
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return baseDateStr;
  }
}

/**
 * Calculates duration in days between two dates (receptionDate and endDate)
 */
export function calculateDurationBetweenDates(startDateStr: string, endDateStr: string): number {
  if (!startDateStr || !endDateStr) return 0;
  try {
    const [sy, sm, sd] = startDateStr.split('-').map(Number);
    const [ey, em, ed] = endDateStr.split('-').map(Number);
    const start = new Date(sy, sm - 1, sd, 12, 0, 0);
    const end = new Date(ey, em - 1, ed, 12, 0, 0);
    const diffMs = end.getTime() - start.getTime();
    return Math.max(0, Math.round(diffMs / (1000 * 60 * 60 * 24)));
  } catch {
    return 0;
  }
}

/**
 * Computes the official Project Start Date from the ODS receipt date (Dateur):
 * - Starts on the day AFTER receptionDate (+1 day).
 * - If that next day falls on Friday (5) or Saturday (6), shifts to Sunday (the next working day).
 */
export function calculateProjectStartDateFromReception(receptionDateStr: string): string {
  if (!receptionDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(receptionDateStr.trim())) {
    return receptionDateStr || '';
  }
  try {
    const [y, m, d] = receptionDateStr.trim().split('-').map(Number);
    // Use noon (12:00:00) to avoid DST off-by-one shifts
    const dt = new Date(y, m - 1, d, 12, 0, 0);
    if (isNaN(dt.getTime())) return receptionDateStr;

    dt.setDate(dt.getDate() + 1);
    const dow = dt.getDay(); // 0=Sun..4=Thu, 5=Fri, 6=Sat
    if (dow === 5) {
      dt.setDate(dt.getDate() + 2);
    } else if (dow === 6) {
      dt.setDate(dt.getDate() + 1);
    }

    const year = dt.getFullYear();
    const month = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch {
    return receptionDateStr;
  }
}

/**
 * Returns true if the day immediately following receptionDate fell on Friday or Saturday
 * and was therefore shifted to Sunday.
 */
export function wasStartDateShiftedForWeekend(receptionDateStr: string): boolean {
  if (!receptionDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(receptionDateStr.trim())) {
    return false;
  }
  try {
    const [y, m, d] = receptionDateStr.trim().split('-').map(Number);
    const nextDay = new Date(y, m - 1, d + 1, 12, 0, 0);
    const dow = nextDay.getDay();
    return dow === 5 || dow === 6;
  } catch {
    return false;
  }
}

/**
 * Calculates project end date starting from the official Project Start Date
 * (next working day after receptionDate, skipping Friday/Saturday to Sunday) plus durationDays.
 */
export function calculateODSEndDate(receptionDateStr: string, durationDays: number): string {
  const projectStart = calculateProjectStartDateFromReception(receptionDateStr);
  return calculateDatePlusDays(projectStart, Math.max(0, Number(durationDays) || 0));
}

export interface ODSDaysRemainingInfo {
  days: number;
  isExpired: boolean;
  isUrgent: boolean; // <= 7 days
  isWarning: boolean; // <= 15 days
  text: string;
  badgeClass: string;
  borderClass: string;
}

/**
 * Calculates remaining days before ODS execution deadline
 */
export function getODSDaysRemaining(calculatedEndDateStr: string): ODSDaysRemainingInfo {
  if (!calculatedEndDateStr) {
    return {
      days: 0,
      isExpired: false,
      isUrgent: false,
      isWarning: false,
      text: 'غير محدد',
      badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
      borderClass: 'border-slate-200 dark:border-slate-800',
    };
  }

  const todayStr = getTodayDateString();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ey, em, ed] = calculatedEndDateStr.split('-').map(Number);

  const todayDate = new Date(ty, tm - 1, td);
  const endDate = new Date(ey, em - 1, ed);

  const diffMs = endDate.getTime() - todayDate.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const passed = Math.abs(diffDays);
    return {
      days: diffDays,
      isExpired: true,
      isUrgent: true,
      isWarning: true,
      text: `انتهت المدة منذ ${passed} ${passed === 1 ? 'يوم' : passed === 2 ? 'يومين' : passed <= 10 ? 'أيام' : 'يوماً'}`,
      badgeClass: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/35 font-black animate-pulse',
      borderClass: 'border-rose-300 dark:border-rose-500/40',
    };
  }

  if (diffDays === 0) {
    return {
      days: 0,
      isExpired: false,
      isUrgent: true,
      isWarning: true,
      text: 'اليوم هو آخر أجل للإنجاز!',
      badgeClass: 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-500/40 font-black',
      borderClass: 'border-rose-400 dark:border-rose-500/50',
    };
  }

  if (diffDays <= 7) {
    return {
      days: diffDays,
      isExpired: false,
      isUrgent: true,
      isWarning: true,
      text: `متبقي ${diffDays} ${diffDays === 1 ? 'يوم' : diffDays === 2 ? 'يومين' : 'أيام'} فقط!`,
      badgeClass: 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 font-black',
      borderClass: 'border-amber-300 dark:border-amber-500/40',
    };
  }

  if (diffDays <= 15) {
    return {
      days: diffDays,
      isExpired: false,
      isUrgent: false,
      isWarning: true,
      text: `متبقي ${diffDays} يوماً على الأجل`,
      badgeClass: 'bg-amber-50 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-400/30 font-bold',
      borderClass: 'border-amber-200 dark:border-amber-400/30',
    };
  }

  return {
    days: diffDays,
    isExpired: false,
    isUrgent: false,
    isWarning: false,
    text: `متبقي ${diffDays} يوماً`,
    badgeClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30 font-medium',
    borderClass: 'border-slate-200 dark:border-slate-800',
  };
}

// =========================================================================
// 1. تنبيه مرحلة الفرونشيز بعد الأتشمون (مدة 20 يوم إلى شهر / 30 يوم)
// =========================================================================

export interface FranchiseDelayInfo {
  daysPassed: number;
  isOverdue: boolean; // مرت أكثر من 30 يوماً (شهر)
  isWarning: boolean; // مرت بين 20 إلى 30 يوماً
  text: string;
  badgeClass: string;
}

export function getFranchiseDelayInfo(attachementDate?: string, franchiseStatus?: FranchiseStatus): FranchiseDelayInfo {
  if (!attachementDate || franchiseStatus === 'received' || franchiseStatus === 'not_required') {
    return {
      daysPassed: 0,
      isOverdue: false,
      isWarning: false,
      text: '',
      badgeClass: '',
    };
  }

  const todayStr = getTodayDateString();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ay, am, ad] = attachementDate.split('-').map(Number);

  const today = new Date(ty, tm - 1, td);
  const attDate = new Date(ay, am - 1, ad);

  const diffMs = today.getTime() - attDate.getTime();
  const daysPassed = Math.max(0, Math.round(diffMs / (1000 * 60 * 60 * 24)));

  if (daysPassed >= 30) {
    return {
      daysPassed,
      isOverdue: true,
      isWarning: true,
      text: `تأخرت الفرونشيز! مرت ${daysPassed} يوماً (أكثر من شهر) منذ الأتشمون`,
      badgeClass: 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40 font-black animate-pulse',
    };
  }

  if (daysPassed >= 20) {
    return {
      daysPassed,
      isOverdue: false,
      isWarning: true,
      text: `مرت ${daysPassed} يوماً على الأتشمون (أجل وصول الفرونشيز بين 20 و 30 يوماً)`,
      badgeClass: 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 font-bold',
    };
  }

  return {
    daysPassed,
    isOverdue: false,
    isWarning: false,
    text: `مرت ${daysPassed} ${daysPassed === 1 ? 'يوم' : daysPassed === 2 ? 'يومين' : 'أيام'} على الأتشمون (الفرونشيز متوقعة خلال 20-30 يوم)`,
    badgeClass: 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30 font-medium',
  };
}

// =========================================================================
// 2. تنبيه مرحلة الدفع بعد الفاتورة النهائية (في مدة 45 يوماً)
// =========================================================================

export interface PaymentDeadlineInfo {
  daysPassed: number;
  daysRemaining: number;
  isOverdue: boolean; // تجاوزت 45 يوماً دون دفع
  isWarning: boolean; // مرت بين 35 إلى 44 يوماً (متبقي أقل من 10 أيام)
  deadlineDate: string; // finalInvoiceDate + 45 days
  text: string;
  badgeClass: string;
}

export function getPaymentDeadlineInfo(finalInvoiceDate?: string, paymentStatus?: ODSPaymentStatus): PaymentDeadlineInfo {
  if (!finalInvoiceDate || paymentStatus === 'paid') {
    return {
      daysPassed: 0,
      daysRemaining: 45,
      isOverdue: false,
      isWarning: false,
      deadlineDate: '',
      text: '',
      badgeClass: '',
    };
  }

  const deadlineDate = calculateDatePlusDays(finalInvoiceDate, 45);

  const todayStr = getTodayDateString();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [iy, im, id] = finalInvoiceDate.split('-').map(Number);
  const [dy, dm, dd] = deadlineDate.split('-').map(Number);

  const today = new Date(ty, tm - 1, td);
  const invDate = new Date(iy, im - 1, id);
  const deadDate = new Date(dy, dm - 1, dd);

  const diffMsPassed = today.getTime() - invDate.getTime();
  const daysPassed = Math.max(0, Math.round(diffMsPassed / (1000 * 60 * 60 * 24)));

  const diffMsRemaining = deadDate.getTime() - today.getTime();
  const daysRemaining = Math.round(diffMsRemaining / (1000 * 60 * 60 * 24));

  if (daysPassed >= 45 || daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      daysPassed,
      daysRemaining,
      isOverdue: true,
      isWarning: true,
      deadlineDate,
      text: `تأخر الدفع! تجاوزت الفاتورة أجل 45 يوماً (مرت ${daysPassed} يوماً منذ الفاتورة)`,
      badgeClass: 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40 font-black animate-pulse',
    };
  }

  if (daysPassed >= 35) {
    return {
      daysPassed,
      daysRemaining,
      isOverdue: false,
      isWarning: true,
      deadlineDate,
      text: `اقترب أقصى أجل للدفع (45 يوماً): متبقي ${daysRemaining} ${daysRemaining === 1 ? 'يوم' : daysRemaining === 2 ? 'يومين' : 'أيام'} فقط!`,
      badgeClass: 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 font-bold',
    };
  }

  return {
    daysPassed,
    daysRemaining,
    isOverdue: false,
    isWarning: false,
    deadlineDate,
    text: `أجل الدفع القانوني: 45 يوماً (متبقي ${daysRemaining} يوماً)`,
    badgeClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30 font-medium',
  };
}

// =========================================================================
// 3. خصم الضمان 5% ريتوني قارونتي (Retenue de Garantie) وتنبيه مرور عام كامل
// =========================================================================

export interface RetenueGarantieCalculations {
  finalAmount: number;
  rate: number; // 5%
  retenueAmount: number; // 5% of final invoice
  netPayable: number; // 95% of final invoice
  dueDate: string; // Date after 1 year (365 days)
  daysPassedSinceInvoice: number;
  daysRemainingUntilMaturity: number;
  isMatured: boolean; // مرت سنة كاملة (عام كامل)
  isRecovered: boolean; // تم استرداد الضمان
  status: RetenueGarantieStatus;
  text: string;
  badgeClass: string;
}

export function getRetenueGarantieInfo(project: ODSProject): RetenueGarantieCalculations {
  const finalAmount =
    Number(project.finalInvoiceAmount) ||
    Number(project.proformaAmount) ||
    0;
  const rate = Number(project.retenueGarantieRate ?? 5);
  const apply = project.applyRetenueGarantie ?? true;

  const retenueAmount = apply && finalAmount > 0 ? Math.round(finalAmount * (rate / 100) * 100) / 100 : 0;
  const netPayable = Math.max(0, Math.round((finalAmount - retenueAmount) * 100) / 100);

  // Base date for 1-year guarantee clock: strictly from Final Invoice Date ONLY
  const baseDate = (project.finalInvoiceDate || '').trim();
  const dueDate = baseDate ? calculateDatePlusDays(baseDate, 365) : '';

  const isRecovered = apply && retenueAmount > 0 && project.retenueGarantieStatus === 'recovered';

  if (isRecovered && !baseDate) {
    return {
      finalAmount,
      rate,
      retenueAmount,
      netPayable,
      dueDate: '',
      daysPassedSinceInvoice: 0,
      daysRemainingUntilMaturity: 0,
      isMatured: true,
      isRecovered: true,
      status: 'recovered',
      text: 'تم استرداد وقبض ضمان الـ 5% بالكامل ✓',
      badgeClass: 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40 font-bold',
    };
  }

  if (!baseDate || !dueDate || !apply || finalAmount <= 0) {
    return {
      finalAmount,
      rate,
      retenueAmount,
      netPayable,
      dueDate: apply ? dueDate : '',
      daysPassedSinceInvoice: 0,
      daysRemainingUntilMaturity: 365,
      isMatured: false,
      isRecovered: false,
      status: apply ? (project.retenueGarantieStatus || 'pending') : 'pending',
      text: !apply
        ? 'بدون خصم ضمان (0%)'
        : !baseDate && finalAmount > 0
        ? 'بانتظار تاريخ الفاتورة النهائية'
        : `${rate}% ضمان حسن التنفيذ`,
      badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    };
  }

  const todayStr = getTodayDateString();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [by, bm, bd] = baseDate.split('-').map(Number);
  const [dy, dm, dd] = dueDate.split('-').map(Number);

  const today = new Date(ty, tm - 1, td);
  const base = new Date(by, bm - 1, bd);
  const due = new Date(dy, dm - 1, dd);

  const diffMsPassed = today.getTime() - base.getTime();
  const daysPassed = Math.max(0, Math.round(diffMsPassed / (1000 * 60 * 60 * 24)));

  const diffMsRemaining = due.getTime() - today.getTime();
  const daysRemaining = Math.round(diffMsRemaining / (1000 * 60 * 60 * 24));

  const isMatured = daysPassed >= 365 || daysRemaining <= 0;

  if (isRecovered) {
    return {
      finalAmount,
      rate,
      retenueAmount,
      netPayable,
      dueDate,
      daysPassedSinceInvoice: daysPassed,
      daysRemainingUntilMaturity: 0,
      isMatured: true,
      isRecovered: true,
      status: 'recovered',
      text: 'تم استرداد وقبض ضمان الـ 5% بالكامل ✓',
      badgeClass: 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40 font-bold',
    };
  }

  if (isMatured) {
    return {
      finalAmount,
      rate,
      retenueAmount,
      netPayable,
      dueDate,
      daysPassedSinceInvoice: daysPassed,
      daysRemainingUntilMaturity: 0,
      isMatured: true,
      isRecovered: false,
      status: 'matured',
      text: `مر عام كامل! استحقاق استرداد ضمان الـ 5% (مرت ${daysPassed} يوماً)`,
      badgeClass: 'bg-amber-400 text-slate-950 border-amber-400 font-black animate-pulse shadow-md',
    };
  }

  return {
    finalAmount,
    rate,
    retenueAmount,
    netPayable,
    dueDate,
    daysPassedSinceInvoice: daysPassed,
    daysRemainingUntilMaturity: daysRemaining,
    isMatured: false,
    isRecovered: false,
    status: 'pending',
    text: `قيد فترة الضمان: متبقي ${daysRemaining} يوماً لاستكمال العام`,
    badgeClass: 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30 font-medium',
  };
}

// =========================================================================
// 4. مراحل دورة حياة مشروع الـ ODS
// =========================================================================

export interface ODSStageInfo {
  step: number;
  id: ODSStage;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  iconName: string;
  actionPrompt?: string;
}

/**
 * Returns comprehensive visual metadata for each stage in the ODS project lifecycle
 */
export function getODSStageInfo(stage: ODSStage): ODSStageInfo {
  switch (stage) {
    case 'execution':
      return {
        step: 1,
        id: 'execution',
        label: 'المرحلة 1: إنجاز الأشغال (Travaux en cours)',
        shortLabel: 'قيد إنجاز الأشغال',
        description: 'الأشغال جارية في الميدان قبل انتهاء المدة المحددة للـ ODS',
        badgeClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
        iconName: 'Clock',
        actionPrompt: 'تتبع المدة المتبقية، وعند إتمام الأشغال اطلب الأتشمون والفاتورة الشكلية.',
      };
    case 'attachement_proforma':
      return {
        step: 2,
        id: 'attachement_proforma',
        label: 'المرحلة 2: الأتشمون والفاتورة الشكلية (Attachement & Proforma)',
        shortLabel: 'مطلوب الأتشمون والبروفورما',
        description: 'انتهت الأشغال أو اقتربت المدة: مطلوب إرفاق الأتشمون والفاتورة الشكلية',
        badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/35 font-bold',
        iconName: 'FileText',
        actionPrompt: 'قم برفع وثيقة الأتشمون (Attachement) وتاريخها، والفاتورة الشكلية (Proforma) وتاريخها ومبلغها (HT).',
      };
    case 'waiting_franchise':
      return {
        step: 3,
        id: 'waiting_franchise',
        label: 'المرحلة 3: رخصة الفرونشيز (En attente de la franchise)',
        shortLabel: 'في انتظار وصول الفرونشيز (20-30 يوم)',
        description: 'تم إيداع الأتشمون: الملف متوقف في انتظار إرسال الفرونشيز من الإدارة (خلال 20 يوم إلى شهر)',
        badgeClass: 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/35 font-bold',
        iconName: 'ShieldAlert',
        actionPrompt: 'الملف متوقف هنا حتى يتم إرسال مقرر الفرونشيز لك من قِبل المتعامل (المفروض بين 20 و 30 يوماً).',
      };
    case 'final_invoice':
      return {
        step: 4,
        id: 'final_invoice',
        label: 'المرحلة 4: الفاتورة النهائية (Facture Définitive)',
        shortLabel: 'مطلوب الفاتورة النهائية وخصم 5%',
        description: 'وصلت الفرونشيز: حان وقت إصدار ورفع الفاتورة النهائية HT للمشروع وتطبيق خصم 5% ضمان',
        badgeClass: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/35 font-bold',
        iconName: 'Receipt',
        actionPrompt: 'أدخل رقم وتاريخ ومبلغ الفاتورة النهائية (HT) مع احتساب خصم 5% ريتوني قارونتي وصافي الدفع 95%.',
      };
    case 'waiting_payment':
      return {
        step: 5,
        id: 'waiting_payment',
        label: 'المرحلة 5: التحصيل والدفع (أجل أقصاه 45 يوماً)',
        shortLabel: 'في انتظار التحصيل والدفع (45 يوم)',
        description: 'تم إيداع الفاتورة النهائية: في انتظار معالجة الدفع وتسديد الصافي (95%) خلال 45 يوماً',
        badgeClass: 'bg-amber-100 dark:bg-amber-400/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-400/40 font-bold',
        iconName: 'Coins',
        actionPrompt: 'متابعة الدفع مع مصالح المالية والمحاسبة خلال مهلة الـ 45 يوماً المحددة.',
      };
    case 'completed_paid':
      return {
        step: 6,
        id: 'completed_paid',
        label: 'المرحلة 6: مدفوع ومكتمل (Clôturé & Payé)',
        shortLabel: 'مدفوع ومكتمل 🟢 (بانتظار استرداد 5% بعد عام)',
        description: 'تم تسديد الصافي (95%)، ويبقى استرداد ضمان الـ 5% بعد مرور عام كامل (365 يوماً)',
        badgeClass: 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40 font-black',
        iconName: 'CheckCircle2',
        actionPrompt: 'تم تحصيل المستحقات بنجاح، ويتم التذكير باسترداد الـ 5% تلقائياً عند مرور عام.',
      };
  }
}

/**
 * Evaluates the automatic recommended stage for an ODS Project
 */
export function getRecommendedODSStage(project: ODSProject): ODSStage {
  if (project.paymentStatus === 'paid') {
    return 'completed_paid';
  }
  if (project.finalInvoiceNumber || project.finalInvoiceDocument) {
    return 'waiting_payment';
  }
  if (project.franchiseStatus === 'received' || project.franchiseDocument) {
    return 'final_invoice';
  }
  if (project.attachementDocument || project.proformaDocument || project.attachementDate) {
    return 'waiting_franchise';
  }
  
  // If still in stage 1, check if deadline is reached or expired
  const daysInfo = getODSDaysRemaining(project.calculatedEndDate);
  if (daysInfo.isExpired || daysInfo.isUrgent) {
    return 'attachement_proforma';
  }

  return 'execution';
}

// =========================================================================
// 5. تصنيف أنواع مشاريع الألياف البصرية (ODN Canalisation, ODN, Installation abonnés)
// =========================================================================

export interface ODSProjectTypeInfo {
  id: ODSProjectType;
  label: string;
  shortLabel: string;
  badgeClass: string;
  icon: string;
  description: string;
}

export function getODSProjectTypeInfo(type?: ODSProjectType): ODSProjectTypeInfo {
  switch (type) {
    case 'odn_canalisation':
      return {
        id: 'odn_canalisation',
        label: 'ODN Canalisation (قنوات ومسارات الأنابيب)',
        shortLabel: 'ODN Canalisation',
        badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
        icon: '🚜',
        description: 'أشغال حفر وتمديد القنوات والأنابيب وغرف السحب للشبكة البصرية',
      };
    case 'odn':
      return {
        id: 'odn',
        label: 'ODN (شبكة التوزيع وكوابل الألياف البصرية)',
        shortLabel: 'ODN Réseau',
        badgeClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30',
        icon: '🌐',
        description: 'سحب كوابل النقل والتوزيع، تركيب البواط والعلب وتلحيم الألياف البصرية',
      };
    case 'installation_abonnes':
      return {
        id: 'installation_abonnes',
        label: 'Installation les abonnés (ربط وتركيب المشتركين)',
        shortLabel: 'Installation Abonnés',
        badgeClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30',
        icon: '🔌',
        description: 'ربط وتركيب الزبائن النهائيين (PTO، كوابل التوصيل والتشغيل)',
      };
    default:
      return {
        id: 'other',
        label: 'أشغال وخدمات اتصالات أخرى',
        shortLabel: 'أشغال أخرى',
        badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
        icon: '📁',
        description: 'أشغال صيانة أو تمديد أو توريد أخرى',
      };
  }
}

// =========================================================================
// 6. الحساب المالي الشامل (قداه خلصت، قداه مزلت نسال، المجموع، وضمان الـ 5%)
// =========================================================================

export interface ProjectFinancialBreakdown {
  billed: number;
  applyRetenue: boolean;
  retenueRate: number;
  retenueAmount: number;
  netPayable: number;
  invoicePaid: number;
  recoveredRetenue: number;
  pendingRetenue: number;
  totalCollected: number;
  remainingImmediate: number;
  isFullyPaid: boolean;
  isRecovered: boolean;
}

/**
 * Unified single-source-of-truth financial breakdown per ODS project (HT + 5% Retenue de Garantie).
 * Ensures billed === totalCollected + remainingImmediate + pendingRetenue at all times.
 */
export function getProjectFinancialBreakdown(project: ODSProject): ProjectFinancialBreakdown {
  const billed =
    Number(project.finalInvoiceAmount) ||
    Number(project.proformaAmount) ||
    0;
  const applyRetenue = project.applyRetenueGarantie ?? true;
  const retenueRate = Number(project.retenueGarantieRate ?? 5);
  const retenueAmount =
    applyRetenue && billed > 0 ? Math.round(billed * (retenueRate / 100) * 100) / 100 : 0;
  const netPayable = Math.max(0, Math.round((billed - retenueAmount) * 100) / 100);
  const isRecovered = applyRetenue && retenueAmount > 0 && project.retenueGarantieStatus === 'recovered';

  let invoicePaid = 0;
  if (project.paymentStatus === 'paid') {
    const rawPaid = Number(project.paidAmount) || 0;
    invoicePaid = rawPaid > 0 ? rawPaid : netPayable;
  } else if (project.paymentStatus === 'partial') {
    invoicePaid = Math.max(0, Number(project.paidAmount) || 0);
  } else {
    invoicePaid = 0;
  }

  const extraBeyondNet = Math.max(0, Math.round((invoicePaid - netPayable) * 100) / 100);
  const recoveredRetenue = isRecovered
    ? retenueAmount
    : Math.min(retenueAmount, extraBeyondNet);
  const pendingRetenue = Math.max(0, Math.round((retenueAmount - recoveredRetenue) * 100) / 100);

  const collected =
    isRecovered && invoicePaid <= netPayable + 0.01
      ? Math.round((invoicePaid + retenueAmount) * 100) / 100
      : invoicePaid;
  const totalCollected = Math.min(billed, Math.max(0, collected));

  const remainingImmediate =
    project.paymentStatus === 'paid'
      ? 0
      : Math.max(0, Math.round((netPayable - Math.min(invoicePaid, netPayable)) * 100) / 100);

  const isFullyPaid = project.paymentStatus === 'paid';

  return {
    billed,
    applyRetenue,
    retenueRate,
    retenueAmount,
    netPayable,
    invoicePaid,
    recoveredRetenue,
    pendingRetenue,
    totalCollected,
    remainingImmediate,
    isFullyPaid,
    isRecovered,
  };
}

export interface ODSFinancialSummary {
  // المجموع الكلي للمشاريع (Total Global Facturé HT)
  totalBilledAmount: number;
  // قداه خلصت (Total Encaissé / Payé)
  totalPaidAmount: number;
  // قداه مزلت نسال (Total Reste à Payer / Créances immédiates)
  totalRemainingAmount: number;
  // إجمالي مبالغ الضمان 5% (Total Retenue de Garantie)
  totalRetenueGarantie: number;
  // مبالغ الضمان 5% قيد الحجز (غير مستردة بعد)
  pendingRetenueAmount: number;
  // مبالغ الضمان المستحقة للاسترداد بعد عام كامل (Matured)
  maturedRetenueAmount: number;
  // مبالغ الضمان المستردة فعلياً (Recovered)
  recoveredRetenueAmount: number;
  // عدد المشاريع الكلي
  totalProjectsCount: number;
  // المشاريع المدفوعة بالكامل
  paidProjectsCount: number;
  // المشاريع غير المدفوعة أو المدفوعة جزئياً
  unpaidProjectsCount: number;

  // تفصيل حسب النوع (ODN Canalisation, ODN, Installation les abonnés)
  byType: {
    odn_canalisation: { count: number; billed: number; paid: number; remaining: number; retenue: number };
    odn: { count: number; billed: number; paid: number; remaining: number; retenue: number };
    installation_abonnes: { count: number; billed: number; paid: number; remaining: number; retenue: number };
    other: { count: number; billed: number; paid: number; remaining: number; retenue: number };
  };
}

export function calculateODSFinancialSummary(projects: ODSProject[]): ODSFinancialSummary {
  let totalBilledAmount = 0;
  let totalPaidAmount = 0;
  let totalRemainingAmount = 0;
  let totalRetenueGarantie = 0;
  let pendingRetenueAmount = 0;
  let maturedRetenueAmount = 0;
  let recoveredRetenueAmount = 0;
  let paidProjectsCount = 0;
  let unpaidProjectsCount = 0;

  const byType = {
    odn_canalisation: { count: 0, billed: 0, paid: 0, remaining: 0, retenue: 0 },
    odn: { count: 0, billed: 0, paid: 0, remaining: 0, retenue: 0 },
    installation_abonnes: { count: 0, billed: 0, paid: 0, remaining: 0, retenue: 0 },
    other: { count: 0, billed: 0, paid: 0, remaining: 0, retenue: 0 },
  };

  for (const p of projects) {
    const typeKey = (p.projectType || 'other') as keyof typeof byType;
    const typeBucket = byType[typeKey] || byType.other;
    typeBucket.count++;

    const fin = getProjectFinancialBreakdown(p);
    const rgInfo = getRetenueGarantieInfo(p);

    totalBilledAmount += fin.billed;
    totalPaidAmount += fin.totalCollected;
    totalRemainingAmount += fin.remainingImmediate;
    totalRetenueGarantie += fin.retenueAmount;
    pendingRetenueAmount += fin.pendingRetenue;
    recoveredRetenueAmount += fin.recoveredRetenue;

    if (!fin.isRecovered && rgInfo.isMatured && fin.pendingRetenue > 0) {
      maturedRetenueAmount += fin.pendingRetenue;
    }

    typeBucket.billed += fin.billed;
    typeBucket.paid += fin.totalCollected;
    typeBucket.remaining += fin.remainingImmediate;
    typeBucket.retenue += fin.pendingRetenue;

    if (fin.isFullyPaid) {
      paidProjectsCount++;
    } else {
      unpaidProjectsCount++;
    }
  }

  return {
    totalBilledAmount: Math.round(totalBilledAmount * 100) / 100,
    totalPaidAmount: Math.round(totalPaidAmount * 100) / 100,
    totalRemainingAmount: Math.round(totalRemainingAmount * 100) / 100,
    totalRetenueGarantie: Math.round(totalRetenueGarantie * 100) / 100,
    pendingRetenueAmount: Math.round(pendingRetenueAmount * 100) / 100,
    maturedRetenueAmount: Math.round(maturedRetenueAmount * 100) / 100,
    recoveredRetenueAmount: Math.round(recoveredRetenueAmount * 100) / 100,
    totalProjectsCount: projects.length,
    paidProjectsCount,
    unpaidProjectsCount,
    byType,
  };
}

/**
 * Ensures every existing worksite in the application has an associated ODS project.
 * If a worksite doesn't have an ODS project, creates a draft/empty ODS project
 * pre-linked to that worksite, preserving all worksite data and history while
 * making it immediately ready for the user to fill in its ODS details.
 */
export function syncWorksitesWithODSProjects(database: AppDatabase): { database: AppDatabase; createdCount: number } {
  const safeWorksites = database.worksites || [];
  const existingODS = database.odsProjects || [];
  
  // Find worksites that have no corresponding ODS project linked (and avoid duplicate ODS numbers)
  const seenKeys = new Set(
    existingODS.map(p => normalizeODSNumberKey(p.odsNumber)).filter(Boolean)
  );
  const worksitesWithoutODS = safeWorksites.filter(ws => {
    if (existingODS.some(p => p.worksiteId === ws.id)) return false;
    const candidateOds = ws.code ? `ODS-${ws.code}` : `ODS-${ws.name.replace(/\s+/g, '-')}`;
    const key = normalizeODSNumberKey(candidateOds);
    if (key && seenKeys.has(key)) return false;
    if (key) seenKeys.add(key);
    return true;
  });

  if (worksitesWithoutODS.length === 0) {
    return { database, createdCount: 0 };
  }

  const today = getTodayDateString();
  const newODSProjects: ODSProject[] = worksitesWithoutODS.map(ws => {
    const reception = ws.startDate || today;
    const duration = 30;
    const calculatedEnd = calculateODSEndDate(reception, duration);

    return {
      id: `ods-ws-${ws.id}`,
      title: ws.name,
      worksiteId: ws.id,
      clientName: 'اتصالات الجزائر (Algérie Télécom)',
      projectType: 'odn_canalisation',
      odsNumber: ws.code ? `ODS-${ws.code}` : `ODS-${ws.name.replace(/\s+/g, '-')}`,
      odsDate: reception,
      bcNumber: '',
      bcDate: reception,
      receptionDate: reception,
      durationDays: duration,
      calculatedEndDate: calculatedEnd,
      franchiseStatus: 'waiting',
      paymentStatus: 'unpaid',
      applyRetenueGarantie: true,
      retenueGarantieRate: 5,
      retenueGarantieStatus: 'pending',
      currentStage: 'execution',
      notes: ws.description ? `${ws.description} (ورشة عمل موجودة مسبقاً جاهزة لتعبئة رقم الـ ODS والوثائق)` : `ورشة عمل موجودة مسبقاً (${ws.name}) - جاهزة لتعبئة رقم الـ ODS وسند الطلب والمراحل.`,
      createdAt: ws.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  });

  return {
    database: {
      ...database,
      odsProjects: [...newODSProjects, ...existingODS],
    },
    createdCount: newODSProjects.length,
  };
}

function toSortableDateKey(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
  if (!trimmed) return '';

  // Match YYYY-MM-DD or YYYY/MM/DD (including ISO timestamps starting with YYYY-MM-DD)
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Match DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Match DD/MM/YY or DD-MM-YY
  const dmyShortMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
  if (dmyShortMatch) {
    const [, d, m, yy] = dmyShortMatch;
    return `20${yy}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return '';
}

function parseODSNumberForSort(
  odsNumber?: string,
  fallbackDateKey?: string
): { year: number; seq: number } | null {
  if (!odsNumber) return null;
  const ascii = odsNumber
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();

  if (!ascii) return null;

  // Synthetic / placeholder numbers shouldn't sort by random timestamps as real ODS numbers
  if (/^(?:auto|bc|pf|fac|ods-ws)[\s\-_/]/i.test(ascii)) {
    return null;
  }

  const clean = ascii
    .replace(/^(?:ordre\s*de\s*service|o\.?\s*d\.?\s*s\.?|ods|n°|numéro|numero|num|no|رقم|#|:|\s|-|\.)+/gi, '')
    .trim();
  if (!clean) return null;

  // Format: YYYY/NNN (year first)
  const yearFirstMatch = clean.match(/^(20\d{2})\s*[/\\\-_]+\s*0*(\d+)\b/);
  if (yearFirstMatch) {
    const year = parseInt(yearFirstMatch[1], 10);
    const seq = parseInt(yearFirstMatch[2], 10);
    if (Number.isFinite(seq) && Number.isFinite(year)) {
      return { year, seq };
    }
  }

  // Format: NNN/.../YYYY or NNN/YYYY (4-digit year)
  const fourDigitYearEndMatch = clean.match(/^0*(\d+)\s*[/\\\-_]+.*?\b(20\d{2})\b/);
  if (fourDigitYearEndMatch) {
    const seq = parseInt(fourDigitYearEndMatch[1], 10);
    const year = parseInt(fourDigitYearEndMatch[2], 10);
    if (Number.isFinite(seq) && Number.isFinite(year)) {
      return { year, seq };
    }
  }

  // Format: NNN/YY (2-digit year >= 20, e.g. 045/26)
  const twoDigitYearMatch = clean.match(/^0*(\d+)\s*[/\\\-_]+\s*(\d{2})\b/);
  if (twoDigitYearMatch) {
    const seq = parseInt(twoDigitYearMatch[1], 10);
    const yy = parseInt(twoDigitYearMatch[2], 10);
    if (Number.isFinite(seq) && Number.isFinite(yy) && yy >= 20) {
      return { year: 2000 + yy, seq };
    }
  }

  // Fallback standalone numeric ODS (infer year from project date if valid)
  const singleMatch = clean.match(/\b0*(\d+)\b/);
  if (singleMatch) {
    const seq = parseInt(singleMatch[1], 10);
    const inferredYear =
      fallbackDateKey && /^\d{4}/.test(fallbackDateKey)
        ? parseInt(fallbackDateKey.slice(0, 4), 10)
        : 0;
    if (Number.isFinite(seq)) {
      return { year: inferredYear, seq };
    }
  }

  return null;
}

/**
 * Compares two ODS projects strictly from first ODS to last ODS:
 * 1. Real ODS year & sequence number ascending (e.g. 001/2025 -> 120/2025 -> 001/2026 -> 280/2026),
 *    so missing/scan-day dates never shuffle an older ODS behind newer ones.
 * 2. Primary ODS / Reception date ascending (YYYY-MM-DD).
 * 3. Created timestamp ascending.
 */
export function compareODSProjectsOldestFirst(a: ODSProject, b: ODSProject): number {
  const dateA =
    toSortableDateKey(a.odsDate) ||
    toSortableDateKey(a.receptionDate) ||
    toSortableDateKey(a.createdAt) ||
    '9999-99-99';
  const dateB =
    toSortableDateKey(b.odsDate) ||
    toSortableDateKey(b.receptionDate) ||
    toSortableDateKey(b.createdAt) ||
    '9999-99-99';

  const numA = parseODSNumberForSort(a.odsNumber, dateA !== '9999-99-99' ? dateA : undefined);
  const numB = parseODSNumberForSort(b.odsNumber, dateB !== '9999-99-99' ? dateB : undefined);

  if (numA && numB) {
    if (numA.year && numB.year && numA.year !== numB.year) {
      return numA.year - numB.year;
    }
    if (numA.seq !== numB.seq) {
      return numA.seq - numB.seq;
    }
  }

  if (dateA !== dateB) {
    return dateA.localeCompare(dateB);
  }

  const createdA = a.createdAt || '';
  const createdB = b.createdAt || '';
  if (createdA !== createdB) {
    return createdA.localeCompare(createdB);
  }

  return (a.id || '').localeCompare(b.id || '');
}



