import { JournalEntry, JournalEventType, JournalReportPeriod, Worksite } from '../types';

export interface JournalEventTypeMeta {
  id: JournalEventType;
  labelAr: string;
  labelFr: string;
  dotColorClass: string;
  accentTextClass: string;
  borderAccentClass: string;
  softBgClass: string;
  reportSection:
    | 'travaux_realises'
    | 'travaux_arretes'
    | 'difficultes'
    | 'reunions_instructions'
    | 'observations'
    | 'autres';
}

export const JOURNAL_EVENT_TYPES: JournalEventTypeMeta[] = [
  {
    id: 'travaux_realises',
    labelAr: 'الأشغال المنجزة',
    labelFr: 'Travaux réalisés',
    dotColorClass: 'bg-emerald-500',
    accentTextClass: 'text-emerald-700 dark:text-emerald-300',
    borderAccentClass: 'border-r-emerald-500',
    softBgClass: 'bg-emerald-50/70 dark:bg-emerald-500/10',
    reportSection: 'travaux_realises',
  },
  {
    id: 'travaux_arretes',
    labelAr: 'الأشغال المتوقفة',
    labelFr: 'Travaux arrêtés',
    dotColorClass: 'bg-rose-500',
    accentTextClass: 'text-rose-700 dark:text-rose-300',
    borderAccentClass: 'border-r-rose-500',
    softBgClass: 'bg-rose-50/70 dark:bg-rose-500/10',
    reportSection: 'travaux_arretes',
  },
  {
    id: 'difficultes',
    labelAr: 'العراقيل والمشاكل',
    labelFr: 'Difficultés et obstacles',
    dotColorClass: 'bg-orange-500',
    accentTextClass: 'text-orange-700 dark:text-orange-300',
    borderAccentClass: 'border-r-orange-500',
    softBgClass: 'bg-orange-50/70 dark:bg-orange-500/10',
    reportSection: 'difficultes',
  },
  {
    id: 'reunions',
    labelAr: 'الاجتماعات',
    labelFr: 'Réunions',
    dotColorClass: 'bg-sky-500',
    accentTextClass: 'text-sky-700 dark:text-sky-300',
    borderAccentClass: 'border-r-sky-500',
    softBgClass: 'bg-sky-50/70 dark:bg-sky-500/10',
    reportSection: 'reunions_instructions',
  },
  {
    id: 'instructions',
    labelAr: 'التعليمات',
    labelFr: 'Instructions',
    dotColorClass: 'bg-indigo-500',
    accentTextClass: 'text-indigo-700 dark:text-indigo-300',
    borderAccentClass: 'border-r-indigo-500',
    softBgClass: 'bg-indigo-50/70 dark:bg-indigo-500/10',
    reportSection: 'reunions_instructions',
  },
  {
    id: 'interventions',
    labelAr: 'تدخلات المصالح الخارجية',
    labelFr: 'Interventions',
    dotColorClass: 'bg-cyan-500',
    accentTextClass: 'text-cyan-700 dark:text-cyan-300',
    borderAccentClass: 'border-r-cyan-500',
    softBgClass: 'bg-cyan-50/70 dark:bg-cyan-500/10',
    reportSection: 'autres',
  },
  {
    id: 'main_oeuvre',
    labelAr: 'العمال والحضور',
    labelFr: "Main-d'œuvre",
    dotColorClass: 'bg-amber-500',
    accentTextClass: 'text-amber-700 dark:text-amber-300',
    borderAccentClass: 'border-r-amber-500',
    softBgClass: 'bg-amber-50/70 dark:bg-amber-500/10',
    reportSection: 'autres',
  },
  {
    id: 'materiel_pannes',
    labelAr: 'المعدات والأعطال',
    labelFr: 'Matériel et pannes',
    dotColorClass: 'bg-purple-500',
    accentTextClass: 'text-purple-700 dark:text-purple-300',
    borderAccentClass: 'border-r-purple-500',
    softBgClass: 'bg-purple-50/70 dark:bg-purple-500/10',
    reportSection: 'difficultes',
  },
  {
    id: 'meteo',
    labelAr: 'الظروف الجوية',
    labelFr: 'Conditions météorologiques',
    dotColorClass: 'bg-teal-500',
    accentTextClass: 'text-teal-700 dark:text-teal-300',
    borderAccentClass: 'border-r-teal-500',
    softBgClass: 'bg-teal-50/70 dark:bg-teal-500/10',
    reportSection: 'observations',
  },
  {
    id: 'observations',
    labelAr: 'ملاحظات عامة',
    labelFr: 'Observations',
    dotColorClass: 'bg-slate-500',
    accentTextClass: 'text-slate-700 dark:text-slate-300',
    borderAccentClass: 'border-r-slate-500',
    softBgClass: 'bg-slate-100/80 dark:bg-slate-800/60',
    reportSection: 'observations',
  },
  {
    id: 'autres',
    labelAr: 'أحداث أخرى',
    labelFr: 'Autres',
    dotColorClass: 'bg-zinc-500',
    accentTextClass: 'text-zinc-700 dark:text-zinc-300',
    borderAccentClass: 'border-r-zinc-500',
    softBgClass: 'bg-zinc-100/80 dark:bg-zinc-800/60',
    reportSection: 'autres',
  },
];

const EVENT_TYPE_MAP = new Map<JournalEventType, JournalEventTypeMeta>(
  JOURNAL_EVENT_TYPES.map((t) => [t.id, t])
);

export function getJournalEventMeta(eventType: JournalEventType | string): JournalEventTypeMeta {
  return EVENT_TYPE_MAP.get(eventType as JournalEventType) || JOURNAL_EVENT_TYPES[JOURNAL_EVENT_TYPES.length - 1];
}

export function getCurrentLocalTimeString(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function getCurrentLocalDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidYmd(ymd?: string | null): boolean {
  return typeof ymd === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ymd);
}

/**
 * Computes signed whole-day difference (endYmd - startYmd) in UTC calendar days to avoid DST drift.
 */
export function diffDaysYmd(startYmd: string, endYmd: string): number {
  if (!isValidYmd(startYmd) || !isValidYmd(endYmd)) return 0;
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  const sMs = Date.UTC(sy, sm - 1, sd);
  const eMs = Date.UTC(ey, em - 1, ed);
  return Math.round((eMs - sMs) / 86_400_000);
}

/**
 * Chronological comparison (latest first).
 */
export function compareJournalEntriesDesc(a: JournalEntry, b: JournalEntry): number {
  const dateCmp = (b.date || '').localeCompare(a.date || '');
  if (dateCmp !== 0) return dateCmp;
  const timeCmp = (b.time || '00:00').localeCompare(a.time || '00:00');
  if (timeCmp !== 0) return timeCmp;
  return (b.createdAt || '').localeCompare(a.createdAt || '');
}

/**
 * Chronological comparison (Day 1 first -> Last day).
 */
export function compareJournalEntriesAsc(a: JournalEntry, b: JournalEntry): number {
  return compareJournalEntriesDesc(b, a);
}

/**
 * Resolves the effective start date of a worksite journal:
 * worksite.startDate if valid, otherwise earliest logged entry date, createdAt date, or today.
 */
export function getEffectiveProjectStartDate(worksite: Worksite, worksiteEntries: JournalEntry[]): string {
  const candidates: string[] = [];
  if (isValidYmd(worksite.startDate)) {
    candidates.push(worksite.startDate);
  }
  for (const e of worksiteEntries) {
    if (isValidYmd(e.date)) {
      candidates.push(e.date);
    }
  }
  if (candidates.length === 0) {
    if (worksite.createdAt && isValidYmd(worksite.createdAt.slice(0, 10))) {
      return worksite.createdAt.slice(0, 10);
    }
    return getCurrentLocalDateString();
  }
  if (isValidYmd(worksite.startDate)) {
    return worksite.startDate;
  }
  return candidates.sort()[0];
}

/**
 * Returns 1-based project day index relative to projectStartDate, or null if targetDate precedes startDate.
 */
export function getProjectDayNumber(projectStartDate: string, targetDate: string): number | null {
  if (!isValidYmd(projectStartDate) || !isValidYmd(targetDate)) return null;
  const delta = diffDaysYmd(projectStartDate, targetDate);
  return delta >= 0 ? delta + 1 : null;
}

export function isWorksiteJournalClosed(worksite: Worksite): boolean {
  return (
    worksite.status === 'completed' ||
    worksite.status === 'archived' ||
    isValidYmd(worksite.endDate)
  );
}

export interface ProjectJournalProgressStats {
  projectStartDate: string;
  projectEndDate: string | null;
  lastLoggedDate: string | null;
  firstLoggedDate: string | null;
  totalProjectDays: number;
  workedDaysCount: number;
  stoppedDaysCount: number;
  loggedDaysCount: number;
  unloggedDaysCount: number;
  totalEventsCount: number;
  obstaclesCount: number;
  isClosed: boolean;
}

/**
 * Computes full-lifecycle progress summary metrics for a worksite journal from Day 1 to closure or today.
 */
export function computeProjectJournalStats(
  worksite: Worksite,
  entriesForWorksite: JournalEntry[],
  todayOverride?: string
): ProjectJournalProgressStats {
  const today = todayOverride && isValidYmd(todayOverride) ? todayOverride : getCurrentLocalDateString();
  const scoped = entriesForWorksite
    .filter((e) => e.worksiteId === worksite.id)
    .sort(compareJournalEntriesAsc);

  const projectStartDate = getEffectiveProjectStartDate(worksite, scoped);
  const projectEndDate = isValidYmd(worksite.endDate) ? worksite.endDate! : null;
  const isClosed = isWorksiteJournalClosed(worksite);

  const datedEntries = scoped.filter((e) => isValidYmd(e.date));
  const firstLoggedDate = datedEntries.length > 0 ? datedEntries[0].date : null;
  const lastLoggedDate = datedEntries.length > 0 ? datedEntries[datedEntries.length - 1].date : null;

  // Horizon end: for closed projects, use endDate (or latest log if later); for active, today (or latest future log)
  let horizonEnd = projectEndDate || today;
  if (lastLoggedDate && lastLoggedDate > horizonEnd) {
    horizonEnd = lastLoggedDate;
  }
  if (horizonEnd < projectStartDate) {
    horizonEnd = projectStartDate;
  }

  const totalProjectDays =
    projectStartDate > today && !isClosed && datedEntries.length === 0
      ? 0
      : Math.max(1, diffDaysYmd(projectStartDate, horizonEnd) + 1);

  const allLoggedDates = new Set<string>();
  const stopDates = new Set<string>();
  const nonStopActivityDates = new Set<string>();
  const activeWorkDates = new Set<string>();
  let obstaclesCount = 0;

  for (const e of datedEntries) {
    allLoggedDates.add(e.date);
    if (e.eventType === 'travaux_arretes') {
      stopDates.add(e.date);
    } else {
      nonStopActivityDates.add(e.date);
      if (e.eventType === 'travaux_realises') {
        activeWorkDates.add(e.date);
      }
    }
    if (e.eventType === 'difficultes' || e.eventType === 'materiel_pannes') {
      obstaclesCount++;
    }
  }

  // Worked days: days with travaux_realises or general non-stop activity
  const workedDaysSet = new Set<string>();
  for (const d of allLoggedDates) {
    if (activeWorkDates.has(d) || (!stopDates.has(d) && nonStopActivityDates.has(d))) {
      workedDaysSet.add(d);
    }
  }

  let loggedWithinSpan = 0;
  for (const d of allLoggedDates) {
    if (d >= projectStartDate && d <= horizonEnd) {
      loggedWithinSpan++;
    }
  }

  return {
    projectStartDate,
    projectEndDate,
    lastLoggedDate,
    firstLoggedDate,
    totalProjectDays,
    workedDaysCount: workedDaysSet.size,
    stoppedDaysCount: stopDates.size,
    loggedDaysCount: allLoggedDates.size,
    unloggedDaysCount: Math.max(0, totalProjectDays - loggedWithinSpan),
    totalEventsCount: scoped.length,
    obstaclesCount,
    isClosed,
  };
}

/**
 * Computes inclusive week start (Sunday) and end (Saturday) in YYYY-MM-DD for a given reference date.
 */
export function getWeekBoundsForDate(dateStr: string): { startDate: string; endDate: string } {
  const parts = (dateStr || getCurrentLocalDateString()).split('-').map(Number);
  const dt =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  const day = dt.getDay(); // 0 = Sunday (Algerian workweek start)
  const start = new Date(dt);
  start.setDate(dt.getDate() - day);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);

  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { startDate: fmt(start), endDate: fmt(end) };
}

export function getMonthBounds(monthStr: string): { startDate: string; endDate: string } {
  const clean = /^\d{4}-\d{2}$/.test(monthStr)
    ? monthStr
    : getCurrentLocalDateString().slice(0, 7);
  const [yStr, mStr] = clean.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    startDate: `${clean}-01`,
    endDate: `${clean}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function filterEntriesForReport(
  entries: JournalEntry[],
  worksiteId: string,
  periodType: JournalReportPeriod,
  referenceDate: string,
  monthStr: string,
  worksite?: Worksite
): { filtered: JournalEntry[]; startDate: string; endDate: string } {
  const scopedAll = entries
    .filter((entry) => entry.worksiteId === worksiteId)
    .sort(compareJournalEntriesAsc);

  if (periodType === 'full_project') {
    const start = worksite
      ? getEffectiveProjectStartDate(worksite, scopedAll)
      : scopedAll[0]?.date || referenceDate || getCurrentLocalDateString();
    const lastEntryDate = scopedAll[scopedAll.length - 1]?.date;
    const end =
      (worksite && isValidYmd(worksite.endDate) ? worksite.endDate! : '') ||
      lastEntryDate ||
      getCurrentLocalDateString();
    return {
      filtered: scopedAll,
      startDate: start,
      endDate: end >= start ? end : start,
    };
  }

  let startDate = referenceDate;
  let endDate = referenceDate;

  if (periodType === 'weekly') {
    const bounds = getWeekBoundsForDate(referenceDate);
    startDate = bounds.startDate;
    endDate = bounds.endDate;
  } else if (periodType === 'monthly') {
    const bounds = getMonthBounds(monthStr);
    startDate = bounds.startDate;
    endDate = bounds.endDate;
  }

  const filtered = scopedAll.filter((entry) => {
    if (!entry.date) return false;
    return entry.date >= startDate && entry.date <= endDate;
  });

  return { filtered, startDate, endDate };
}

export interface CompiledReportSections {
  travauxRealises: JournalEntry[];
  travauxArretes: JournalEntry[];
  difficultes: JournalEntry[];
  reunionsInstructions: JournalEntry[];
  observations: JournalEntry[];
  autres: JournalEntry[];
  photoAttachments: { entry: JournalEntry; attachment: JournalEntry['attachments'][number] }[];
}

export function buildJournalReportSections(entries: JournalEntry[]): CompiledReportSections {
  const result: CompiledReportSections = {
    travauxRealises: [],
    travauxArretes: [],
    difficultes: [],
    reunionsInstructions: [],
    observations: [],
    autres: [],
    photoAttachments: [],
  };

  const sorted = [...entries].sort(compareJournalEntriesAsc);

  for (const entry of sorted) {
    const meta = getJournalEventMeta(entry.eventType);
    switch (meta.reportSection) {
      case 'travaux_realises':
        result.travauxRealises.push(entry);
        break;
      case 'travaux_arretes':
        result.travauxArretes.push(entry);
        break;
      case 'difficultes':
        result.difficultes.push(entry);
        break;
      case 'reunions_instructions':
        result.reunionsInstructions.push(entry);
        break;
      case 'observations':
        result.observations.push(entry);
        break;
      default:
        result.autres.push(entry);
        break;
    }

    for (const att of entry.attachments || []) {
      if (att.fileType === 'image') {
        result.photoAttachments.push({ entry, attachment: att });
      }
    }
  }

  return result;
}

export function getEntryDisplayText(
  entry: JournalEntry,
  lang: 'ar' | 'fr' = entry.preferredLang || 'ar'
): string {
  if (lang === 'fr') {
    return (entry.frenchText || entry.description || entry.arabicText || entry.summary || '').trim();
  }
  return (entry.arabicText || entry.description || entry.frenchText || entry.summary || '').trim();
}
