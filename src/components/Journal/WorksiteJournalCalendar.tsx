import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
  FilterX,
  Lock,
} from 'lucide-react';
import { JournalEntry } from '../../types';
import {
  getCurrentLocalDateString,
  getProjectDayNumber,
  isValidYmd,
} from '../../utils/journalHelpers';
import { formatArabicDate } from '../../utils/formatters';

interface Props {
  projectStartDate: string;
  projectEndDate: string | null;
  lastLoggedDate: string | null;
  entries: JournalEntry[];
  selectedDate: string;
  canEdit: boolean;
  isClosed: boolean;
  onSelectDate: (ymd: string) => void;
  onAddEntryForDate: (ymd: string) => void;
}

const ARABIC_MONTHS = [
  'جانفي',
  'فيفري',
  'مارس',
  'أفريل',
  'ماي',
  'جوان',
  'جويلية',
  'أوت',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const WEEKDAYS_AR = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

export const WorksiteJournalCalendar: React.FC<Props> = ({
  projectStartDate,
  projectEndDate,
  lastLoggedDate,
  entries,
  selectedDate,
  canEdit,
  isClosed,
  onSelectDate,
  onAddEntryForDate,
}) => {
  const today = getCurrentLocalDateString();
  const initialFocus =
    (isValidYmd(selectedDate) && selectedDate) ||
    (isValidYmd(lastLoggedDate) && lastLoggedDate!) ||
    (isValidYmd(projectStartDate) && projectStartDate) ||
    today;

  const [viewYear, setViewYear] = useState<number>(() => Number(initialFocus.slice(0, 4)) || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => Number(initialFocus.slice(5, 7)) || new Date().getMonth() + 1);

  useEffect(() => {
    const target = selectedDate || lastLoggedDate || projectStartDate;
    if (isValidYmd(target)) {
      const y = Number(target.slice(0, 4));
      const m = Number(target.slice(5, 7));
      if (Number.isFinite(y) && Number.isFinite(m)) {
        setViewYear(y);
        setViewMonth(m);
      }
    }
  }, [selectedDate, projectStartDate]);

  // Index entries by YYYY-MM-DD
  const entriesByDate = useMemo(() => {
    const map = new Map<string, { count: number; hasStop: boolean; hasObstacle: boolean }>();
    for (const e of entries) {
      if (!isValidYmd(e.date)) continue;
      const cur = map.get(e.date) || { count: 0, hasStop: false, hasObstacle: false };
      cur.count += 1;
      if (e.eventType === 'travaux_arretes') cur.hasStop = true;
      if (e.eventType === 'difficultes' || e.eventType === 'materiel_pannes') cur.hasObstacle = true;
      map.set(e.date, cur);
    }
    return map;
  }, [entries]);

  const effectiveHorizonEnd = useMemo(() => {
    let end = projectEndDate && isValidYmd(projectEndDate) ? projectEndDate : today;
    if (lastLoggedDate && isValidYmd(lastLoggedDate) && lastLoggedDate > end) {
      end = lastLoggedDate;
    }
    return end;
  }, [projectEndDate, lastLoggedDate, today]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const list: ({ day: number; ymd: string } | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      list.push({ day: d, ymd });
    }
    return list;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth() + 1);
  };

  const jumpToDate = (ymd: string) => {
    if (!isValidYmd(ymd)) return;
    setViewYear(Number(ymd.slice(0, 4)));
    setViewMonth(Number(ymd.slice(5, 7)));
    onSelectDate(ymd);
  };

  const activeDaySummary = useMemo(() => {
    if (!isValidYmd(selectedDate)) return null;
    const stats = entriesByDate.get(selectedDate);
    const dayNum = getProjectDayNumber(projectStartDate, selectedDate);
    return {
      ymd: selectedDate,
      count: stats?.count || 0,
      hasStop: Boolean(stats?.hasStop),
      dayNum,
    };
  }, [selectedDate, entriesByDate, projectStartDate]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-sm">
      {/* Header & Quick Range Jump */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4 text-amber-500 flex-shrink-0" />
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            التقويم الزمني للورشة
          </h3>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
          {isValidYmd(projectStartDate) && (
            <button
              type="button"
              onClick={() => jumpToDate(projectStartDate)}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-slate-700 dark:text-slate-200 font-bold transition cursor-pointer"
            >
              اليوم 1 ({projectStartDate})
            </button>
          )}
          {lastLoggedDate && (
            <button
              type="button"
              onClick={() => jumpToDate(lastLoggedDate)}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-slate-700 dark:text-slate-200 font-bold transition cursor-pointer"
            >
              آخر تسجيل ({lastLoggedDate})
            </button>
          )}
          <button
            type="button"
            onClick={() => jumpToDate(today)}
            className="min-h-[34px] px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 font-bold transition cursor-pointer"
          >
            اليوم
          </button>
          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate('')}
              className="min-h-[34px] px-2.5 py-1 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold flex items-center gap-1 cursor-pointer"
            >
              <FilterX className="w-3.5 h-3.5" />
              <span>عرض كل الأيام</span>
            </button>
          )}
        </div>
      </div>

      {/* Month Navigator */}
      <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 py-2">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          className="min-h-[38px] min-w-[38px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-amber-400 cursor-pointer"
          aria-label="الشهر السابق"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white font-mono tabular-nums">
          {ARABIC_MONTHS[viewMonth - 1]} {viewYear}
        </div>

        <button
          type="button"
          onClick={() => shiftMonth(1)}
          className="min-h-[38px] min-w-[38px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-amber-400 cursor-pointer"
          aria-label="الشهر التالي"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* Legend (Clean text without pill clutter) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
          <span>أيام مسجلة بأحداث</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
          <span>أيام فيها توقف أشغال</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-slate-400 inline-block" />
          <span>أيام المشروع بدون تسجيل</span>
        </span>
      </div>

      {/* Calendar Grid */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400">
          {WEEKDAYS_AR.map((dayName) => (
            <div key={dayName} className="py-1">
              {dayName}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {cells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="min-h-[48px] sm:min-h-[54px]" />;
            }

            const { day, ymd } = cell;
            const info = entriesByDate.get(ymd);
            const isSelected = selectedDate === ymd;
            const isToday = ymd === today;
            const inProjectRange =
              isValidYmd(projectStartDate) &&
              ymd >= projectStartDate &&
              ymd <= effectiveHorizonEnd;

            let tileStyle =
              'bg-slate-50/40 dark:bg-slate-950/30 border-slate-100 dark:border-slate-800/60 text-slate-400 dark:text-slate-600';

            if (info && info.count > 0) {
              tileStyle = info.hasStop
                ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 font-bold'
                : 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 font-bold';
            } else if (inProjectRange) {
              tileStyle =
                'bg-white dark:bg-slate-900 border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300';
            }

            if (isSelected) {
              tileStyle += ' ring-2 ring-amber-500 border-amber-500 dark:border-amber-400';
            }

            return (
              <button
                key={ymd}
                type="button"
                onClick={() => onSelectDate(isSelected ? '' : ymd)}
                className={`min-h-[48px] sm:min-h-[54px] rounded-xl border p-1 flex flex-col items-center justify-between transition cursor-pointer ${tileStyle}`}
              >
                <span className="text-xs font-mono tabular-nums leading-none">
                  {day}
                </span>
                <span className="text-[10px] leading-none font-mono tabular-nums">
                  {info && info.count > 0 ? (
                    <span>{info.count} {info.count === 1 ? 'حدث' : 'أحداث'}</span>
                  ) : inProjectRange ? (
                    <span className="text-slate-400 dark:text-slate-500">—</span>
                  ) : isToday ? (
                    <span className="text-amber-600 dark:text-amber-400">اليوم</span>
                  ) : (
                    <span>&nbsp;</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Inspector / Backdate Entry Action */}
      {activeDaySummary && (
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5 text-xs">
            <div className="font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
              <span className="font-mono tabular-nums">{activeDaySummary.ymd}</span>
              <span className="text-slate-400">·</span>
              <span>{formatArabicDate(activeDaySummary.ymd, true)}</span>
              {activeDaySummary.dayNum !== null && (
                <>
                  <span className="text-slate-400">·</span>
                  <span className="text-amber-600 dark:text-amber-400">
                    اليوم {activeDaySummary.dayNum} من المشروع
                  </span>
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeDaySummary.count > 0
                ? `يحتوي هذا اليوم على ${activeDaySummary.count} تسجيل${activeDaySummary.hasStop ? ' (يتضمن توقف أشغال)' : ''}`
                : 'لم يتم تسجيل أي أحداث في هذا التاريخ بعد.'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {isClosed ? (
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" />
                <span>الدفتر مغلق</span>
              </span>
            ) : (
              canEdit && (
                <button
                  type="button"
                  onClick={() => onAddEntryForDate(activeDaySummary.ymd)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
                  <span>إضافة تسجيل لهذا اليوم</span>
                </button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
