import React, { useState, useMemo } from 'react';
import { 
  ChevronRight, 
  ChevronLeft, 
  Calendar, 
  Users, 
  User, 
  Check, 
  X, 
  Clock, 
  Coffee, 
  Coins, 
  Percent, 
  Table, 
  LayoutGrid, 
  CalendarDays,
  Sparkles,
  ArrowRight,
  Filter
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AttendanceStatus, Worker } from '../../types';
import { 
  formatArabicDate, 
  formatDZD, 
  getAttendanceStatusInfo, 
  getTodayDateString 
} from '../../utils/formatters';

interface Props {
  onSelectDateToEdit?: (dateStr: string) => void;
}

type CalendarSubMode = 'worksite_overview' | 'worker_specific' | 'matrix_table';

const ARABIC_MONTH_NAMES = [
  'جانفي (يناير)',
  'فيفري (فبراير)',
  'مارس',
  'أفريل (أبريل)',
  'ماي (مايو)',
  'جوان (يونيو)',
  'جويلية (يوليو)',
  'أوت (أغسطس)',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر'
];

// Week days in Algeria & Arab region starting from Saturday
const WEEK_DAYS = [
  { id: 6, name: 'السبت', short: 'سبت' },
  { id: 0, name: 'الأحد', short: 'أحد' },
  { id: 1, name: 'الإثنين', short: 'إثنين' },
  { id: 2, name: 'الثلاثاء', short: 'ثلاثاء' },
  { id: 3, name: 'الأربعاء', short: 'أربعاء' },
  { id: 4, name: 'الخميس', short: 'خميس' },
  { id: 5, name: 'الجمعة', short: 'جمعة' },
];

export const MonthCalendarView: React.FC<Props> = ({ onSelectDateToEdit }) => {
  const { 
    db, 
    selectedWorksiteId, 
    setAttendanceRecord, 
    deleteAttendanceRecord,
    batchSetAttendance
  } = useApp();

  const today = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(today.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(today.getMonth() + 1); // 1-12
  const [subMode, setSubMode] = useState<CalendarSubMode>('worksite_overview');
  
  // Active selected date in calendar for direct attendance taking
  const [activeDate, setActiveDate] = useState<string>(getTodayDateString());

  // Specific worker selection
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(() => {
    return db.workers[0]?.id || '';
  });

  // Selected Day Modal for viewing/editing that day's attendance
  const [inspectedDate, setInspectedDate] = useState<string | null>(null);

  // Quick navigation helpers
  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(y => y - 1);
    } else {
      setSelectedMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(y => y + 1);
    } else {
      setSelectedMonth(m => m + 1);
    }
  };

  const handleGoToCurrentMonth = () => {
    const now = new Date();
    setSelectedYear(now.getFullYear());
    setSelectedMonth(now.getMonth() + 1);
  };

  // Filtered workers
  const relevantWorkers = useMemo(() => {
    return db.workers.filter(w => {
      if (w.status === 'archived') return false;
      if (selectedWorksiteId !== 'all' && w.assignedWorksiteId && w.assignedWorksiteId !== selectedWorksiteId) {
        return false;
      }
      return true;
    });
  }, [db.workers, selectedWorksiteId]);

  // Selected worker object
  const activeWorker = useMemo(() => {
    return db.workers.find(w => w.id === selectedWorkerId) || db.workers[0] || null;
  }, [db.workers, selectedWorkerId]);

  // Days count in selected month
  const daysInMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonth, 0).getDate();
  }, [selectedYear, selectedMonth]);

  // Prefix for date strings: YYYY-MM-
  const monthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  // Starting day of week for the 1st day of month (0 = Sunday, 6 = Saturday)
  const firstDayOfWeek = useMemo(() => {
    const firstDate = new Date(selectedYear, selectedMonth - 1, 1);
    return firstDate.getDay();
  }, [selectedYear, selectedMonth]);

  // Saturday-based padding calculation:
  // WEEK_DAYS: Saturday (6) = index 0, Sunday (0) = index 1, ..., Friday (5) = index 6
  const startPaddingDays = useMemo(() => {
    const satIndex = (firstDayOfWeek + 1) % 7;
    return satIndex;
  }, [firstDayOfWeek]);

  // Map of all attendance records in this month: "YYYY-MM-DD" -> array of records
  const monthAttendanceByDate = useMemo(() => {
    const map = new Map<string, typeof db.attendance>();
    for (const att of db.attendance) {
      if (att.date.startsWith(monthPrefix)) {
        if (selectedWorksiteId !== 'all' && att.worksiteId !== selectedWorksiteId) {
          continue;
        }
        const existing = map.get(att.date) || [];
        existing.push(att);
        map.set(att.date, existing);
      }
    }
    return map;
  }, [db.attendance, monthPrefix, selectedWorksiteId]);

  // Map of specific worker attendance in this month: "YYYY-MM-DD" -> record
  const workerMonthAttendance = useMemo(() => {
    if (!activeWorker) return new Map<string, typeof db.attendance[0]>();
    const map = new Map<string, typeof db.attendance[0]>();
    for (const att of db.attendance) {
      if (att.workerId === activeWorker.id && att.date.startsWith(monthPrefix)) {
        if (selectedWorksiteId !== 'all' && att.worksiteId !== selectedWorksiteId) {
          continue;
        }
        map.set(att.date, att);
      }
    }
    return map;
  }, [db.attendance, activeWorker, monthPrefix, selectedWorksiteId]);

  // Monthly summary stats for the whole worksite
  const worksiteMonthStats = useMemo(() => {
    let totalPresentDays = 0;
    let totalAbsentDays = 0;
    let totalHalfDays = 0;
    let totalLeaveDays = 0;
    let totalWages = 0;
    let daysRecordedCount = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const records = monthAttendanceByDate.get(dateStr) || [];
      if (records.length > 0) {
        daysRecordedCount++;
        for (const r of records) {
          const info = getAttendanceStatusInfo(r.status);
          if (r.status === 'present') totalPresentDays++;
          else if (r.status === 'absent') totalAbsentDays++;
          else if (r.status === 'half_day') totalHalfDays++;
          else if (r.status === 'paid_leave' || r.status === 'unpaid_leave') totalLeaveDays++;

          const worker = db.workers.find(w => w.id === r.workerId);
          const wage = r.dailyWageSnapshot || worker?.dailyWage || 0;
          totalWages += wage * info.days;
        }
      }
    }

    const totalDaysRecorded = totalPresentDays + totalAbsentDays + totalHalfDays + totalLeaveDays;
    const disciplineRate = totalDaysRecorded > 0
      ? Math.round(((totalPresentDays + totalHalfDays * 0.5 + totalLeaveDays) / totalDaysRecorded) * 100)
      : 0;

    return {
      totalPresentDays,
      totalAbsentDays,
      totalHalfDays,
      totalLeaveDays,
      totalWages,
      daysRecordedCount,
      disciplineRate
    };
  }, [daysInMonth, monthPrefix, monthAttendanceByDate, db.workers]);

  // Monthly summary stats for the selected worker
  const activeWorkerMonthStats = useMemo(() => {
    if (!activeWorker) return null;

    let present = 0;
    let absent = 0;
    let halfDay = 0;
    let leave = 0;
    let earned = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const rec = workerMonthAttendance.get(dateStr);
      if (rec) {
        const info = getAttendanceStatusInfo(rec.status);
        if (rec.status === 'present') present++;
        else if (rec.status === 'absent') absent++;
        else if (rec.status === 'half_day') halfDay++;
        else if (rec.status === 'paid_leave' || rec.status === 'unpaid_leave') leave++;

        const wage = rec.dailyWageSnapshot || activeWorker.dailyWage;
        earned += wage * info.days;
      }
    }

    const totalRecorded = present + absent + halfDay + leave;
    const rate = totalRecorded > 0
      ? Math.round(((present + halfDay * 0.5 + leave) / totalRecorded) * 100)
      : 0;

    return {
      present,
      absent,
      halfDay,
      leave,
      earned,
      totalRecorded,
      rate
    };
  }, [activeWorker, daysInMonth, monthPrefix, workerMonthAttendance]);

  // Active date's attendance records and stats for instant inline attendance
  const activeDateRecords = useMemo(() => {
    return db.attendance.filter(a => {
      if (a.date !== activeDate) return false;
      if (selectedWorksiteId !== 'all' && a.worksiteId !== selectedWorksiteId) return false;
      return true;
    });
  }, [db.attendance, activeDate, selectedWorksiteId]);

  const activeDateRecordMap = useMemo(() => {
    const map = new Map<string, typeof db.attendance[0]>();
    for (const r of activeDateRecords) {
      map.set(r.workerId, r);
    }
    return map;
  }, [activeDateRecords]);

  const activeDateStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let half = 0;
    let leave = 0;
    let wages = 0;

    for (const w of relevantWorkers) {
      const rec = activeDateRecordMap.get(w.id);
      if (rec) {
        const info = getAttendanceStatusInfo(rec.status);
        if (rec.status === 'present') present++;
        else if (rec.status === 'absent') absent++;
        else if (rec.status === 'half_day') half++;
        else if (rec.status === 'paid_leave' || rec.status === 'unpaid_leave') leave++;
        wages += (rec.dailyWageSnapshot || w.dailyWage) * info.days;
      }
    }

    return { present, absent, half, leave, wages };
  }, [relevantWorkers, activeDateRecordMap]);

  // Helper to shift active date forward/backward
  const handleShiftActiveDate = (days: number) => {
    const [y, m, d] = activeDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    dateObj.setDate(dateObj.getDate() + days);
    
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    const newDateStr = `${year}-${month}-${day}`;
    setActiveDate(newDateStr);
    
    // Sync month/year if changed
    if (year !== selectedYear || (dateObj.getMonth() + 1) !== selectedMonth) {
      setSelectedYear(year);
      setSelectedMonth(dateObj.getMonth() + 1);
    }
  };

  const handleMarkAllActiveDate = (status: AttendanceStatus) => {
    const records = relevantWorkers.map(w => ({
      workerId: w.id,
      worksiteId: w.assignedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : db.worksites[0]?.id || 'ws-1'),
      date: activeDate,
      status,
    }));
    batchSetAttendance(records);
  };

  const handleSetWorkerStatusOnActiveDate = (workerId: string, status: AttendanceStatus) => {
    const existing = db.attendance.find(a => a.workerId === workerId && a.date === activeDate);
    // If already has this status, toggle off
    if (existing && existing.status === status) {
      deleteAttendanceRecord(existing.id);
      return;
    }

    const worker = db.workers.find(w => w.id === workerId);
    const worksiteId = worker?.assignedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : db.worksites[0]?.id || 'ws-1');
    setAttendanceRecord({
      workerId,
      worksiteId,
      date: activeDate,
      status,
    });
  };

  // Inspected Day's detailed records
  const inspectedDayData = useMemo(() => {
    if (!inspectedDate) return null;

    const records = db.attendance.filter(a => {
      if (a.date !== inspectedDate) return false;
      if (selectedWorksiteId !== 'all' && a.worksiteId !== selectedWorksiteId) return false;
      return true;
    });

    const recordByWorker = new Map<string, typeof db.attendance[0]>();
    for (const r of records) {
      recordByWorker.set(r.workerId, r);
    }

    let dayPresent = 0;
    let dayAbsent = 0;
    let dayHalf = 0;
    let dayWages = 0;

    for (const w of relevantWorkers) {
      const rec = recordByWorker.get(w.id);
      if (rec) {
        const info = getAttendanceStatusInfo(rec.status);
        if (rec.status === 'present') dayPresent++;
        else if (rec.status === 'absent') dayAbsent++;
        else if (rec.status === 'half_day') dayHalf++;
        dayWages += (rec.dailyWageSnapshot || w.dailyWage) * info.days;
      }
    }

    return {
      date: inspectedDate,
      records,
      recordByWorker,
      dayPresent,
      dayAbsent,
      dayHalf,
      dayWages,
    };
  }, [inspectedDate, db.attendance, selectedWorksiteId, relevantWorkers]);

  // Set worker status on a specific date directly from calendar
  const handleQuickSetStatus = (workerId: string, dateStr: string, status: AttendanceStatus) => {
    const existing = db.attendance.find(a => a.workerId === workerId && a.date === dateStr);
    // If already has this status, toggle off
    if (existing && existing.status === status) {
      deleteAttendanceRecord(existing.id);
      return;
    }

    const worker = db.workers.find(w => w.id === workerId);
    const worksiteId = worker?.assignedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : db.worksites[0]?.id || 'ws-1');
    setAttendanceRecord({
      workerId,
      worksiteId,
      date: dateStr,
      status,
    });
  };

  const todayStr = getTodayDateString();

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      
      {/* ========================================================================= */}
      {/* 1. TOP MONTH NAVIGATION BAR */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          
          {/* Shift Backward: Previous Month (In RTL, Right arrow is previous) */}
          <button
            onClick={handlePrevMonth}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition active:scale-95 flex items-center gap-1 text-xs"
            title="الشهر السابق"
          >
            <ChevronRight className="w-4 h-4" />
            <span className="hidden sm:inline">الشهر السابق</span>
          </button>

          {/* Current Month & Year Display */}
          <div className="text-center min-w-0">
            <div className="flex items-center justify-center gap-2">
              <CalendarDays className="w-5 h-5 text-amber-500 dark:text-amber-400" />
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {ARABIC_MONTH_NAMES[selectedMonth - 1]} {selectedYear}
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
              {daysInMonth} يوم في هذا الشهر
            </p>
          </div>

          {/* Shift Forward: Next Month (In RTL, Left arrow is next) */}
          <button
            onClick={handleNextMonth}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition active:scale-95 flex items-center gap-1 text-xs"
            title="الشهر التالي"
          >
            <span className="hidden sm:inline">الشهر التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Jump & View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700/50">
          <button
            onClick={handleGoToCurrentMonth}
            className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-400/10 hover:bg-amber-100 dark:hover:bg-amber-400/20 text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-400/30 text-xs font-semibold flex items-center gap-1 transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>الشهر الحالي</span>
          </button>

          {/* Sub-modes: Grid vs Worker vs Matrix */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700/60 text-xs">
            <button
              onClick={() => setSubMode('worksite_overview')}
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 transition ${
                subMode === 'worksite_overview'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>تقويم الورشة</span>
            </button>

            <button
              onClick={() => setSubMode('worker_specific')}
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 transition ${
                subMode === 'worker_specific'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>كالندر عامل</span>
            </button>

            <button
              onClick={() => setSubMode('matrix_table')}
              className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1.5 transition ${
                subMode === 'matrix_table'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Table className="w-3.5 h-3.5" />
              <span>جدول مجمع</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. MONTH METRICS BAR */}
      {/* ========================================================================= */}
      {subMode === 'worksite_overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 text-center shadow-sm">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">أيام الحضور المحتسبة</span>
            <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
              {worksiteMonthStats.totalPresentDays} <span className="text-xs font-normal">يوم</span>
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 text-center shadow-sm">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">أيام الغياب المسجلة</span>
            <span className="text-lg font-black text-rose-600 dark:text-rose-400 font-mono">
              {worksiteMonthStats.totalAbsentDays} <span className="text-xs font-normal">يوم</span>
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 text-center shadow-sm">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">نسبة الانضباط للشهر</span>
            <span className="text-lg font-black text-purple-600 dark:text-purple-400 font-mono">
              {worksiteMonthStats.disciplineRate}%
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 text-center shadow-sm">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">مستحقات أجور الشهر</span>
            <span className="text-base font-black text-amber-600 dark:text-amber-400 font-mono truncate block">
              {formatDZD(worksiteMonthStats.totalWages)}
            </span>
          </div>
        </div>
      )}

      {/* Worker Selector Bar (if in worker_specific subMode) */}
      {subMode === 'worker_specific' && (
        <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 shadow-sm dark:shadow-md space-y-3">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white">اختر العامل لعرض تقويمه الشهري:</span>
          </div>

          {/* Quick Horizontal Scrollable Worker Chips */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
            {relevantWorkers.map(w => {
              const isSelected = activeWorker?.id === w.id;
              return (
                <button
                  key={w.id}
                  onClick={() => setSelectedWorkerId(w.id)}
                  className={`px-3 py-1.5 rounded-xl font-bold flex-shrink-0 transition flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-amber-400 text-slate-950 shadow-md'
                      : 'bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span>{w.name}</span>
                  <span className="text-[10px] opacity-75 font-mono">({formatDZD(w.dailyWage)})</span>
                </button>
              );
            })}
          </div>

          {/* Active Worker Monthly Stats Card */}
          {activeWorkerMonthStats && activeWorker && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/60 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">أيام الحضور</span>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-base">
                  {activeWorkerMonthStats.present} يوم
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">أيام الغياب</span>
                <span className="font-mono font-black text-rose-600 dark:text-rose-400 text-base">
                  {activeWorkerMonthStats.absent} يوم
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">نسبة الانضباط</span>
                <span className="font-mono font-black text-purple-600 dark:text-purple-400 text-base">
                  {activeWorkerMonthStats.rate}%
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">أجر الشهر المستحق</span>
                <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-sm truncate block">
                  {formatDZD(activeWorkerMonthStats.earned)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. CALENDAR GRID: WORKSITE OVERVIEW */}
      {/* ========================================================================= */}
      {subMode === 'worksite_overview' && (
        <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 shadow-sm dark:shadow-xl space-y-2">
          
          {/* Weekday Headers (Saturday to Friday) */}
          <div className="grid grid-cols-7 gap-1 text-center font-bold text-[11px] text-slate-500 dark:text-slate-400 pb-2 border-b border-slate-200 dark:border-slate-700/70">
            {WEEK_DAYS.map((day, idx) => (
              <div 
                key={day.id} 
                className={`py-1 rounded-lg ${idx === 6 ? 'text-amber-600 dark:text-amber-400/90 font-black' : ''}`}
              >
                <span className="hidden sm:inline">{day.name}</span>
                <span className="sm:hidden">{day.short}</span>
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {/* Empty slots for start padding */}
            {Array.from({ length: startPaddingDays }).map((_, i) => (
              <div 
                key={`empty-${i}`} 
                className="min-h-[64px] sm:min-h-[85px] rounded-xl bg-slate-100/50 dark:bg-slate-900/30 border border-slate-200/60 dark:border-slate-800/40 opacity-40" 
              />
            ))}

            {/* Actual Month Days */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dateStr = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
              const isDayToday = dateStr === todayStr;
              
              // Get day records
              const dayRecords = monthAttendanceByDate.get(dateStr) || [];
              let presentCount = 0;
              let absentCount = 0;
              let halfCount = 0;
              let dayWages = 0;

              for (const r of dayRecords) {
                if (r.status === 'present') presentCount++;
                else if (r.status === 'absent') absentCount++;
                else if (r.status === 'half_day') halfCount++;

                const info = getAttendanceStatusInfo(r.status);
                const worker = db.workers.find(w => w.id === r.workerId);
                dayWages += (r.dailyWageSnapshot || worker?.dailyWage || 0) * info.days;
              }

              const hasRecords = dayRecords.length > 0;
              const isSelected = dateStr === activeDate;

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setActiveDate(dateStr)}
                  className={`min-h-[64px] sm:min-h-[88px] p-1 sm:p-2 rounded-xl text-right flex flex-col justify-between transition relative border active:scale-95 group ${
                    isSelected
                      ? 'bg-amber-50 dark:bg-amber-500/25 border-amber-400 ring-2 ring-amber-400/80 shadow-md dark:shadow-lg shadow-amber-500/20 z-10'
                      : isDayToday
                      ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-400/80 shadow-sm dark:shadow-md shadow-amber-500/10'
                      : hasRecords
                      ? 'bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 border-slate-300 dark:border-slate-700/80 hover:border-slate-400 dark:hover:border-slate-500'
                      : 'bg-slate-50 dark:bg-slate-900/50 hover:bg-slate-100 dark:hover:bg-slate-800/60 border-slate-200 dark:border-slate-800/80 text-slate-500'
                  }`}
                >
                  {/* Top: Day Number & Today indicator */}
                  <div className="flex items-center justify-between w-full">
                    <span 
                      className={`text-xs sm:text-sm font-mono font-bold ${
                        isSelected
                          ? 'w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center font-black shadow-sm'
                          : isDayToday
                          ? 'w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-amber-100 dark:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-400/60 flex items-center justify-center font-black'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {dayNum}
                    </span>

                    {isSelected ? (
                      <span className="text-[9px] px-1 py-0.2 rounded bg-amber-400 text-slate-950 font-bold hidden sm:inline">
                        محدد
                      </span>
                    ) : isDayToday ? (
                      <span className="text-[9px] text-amber-600 dark:text-amber-400 font-bold hidden sm:inline">
                        اليوم
                      </span>
                    ) : null}
                  </div>

                  {/* Middle: Attendance badges */}
                  <div className="space-y-0.5 my-1 w-full text-[10px]">
                    {hasRecords ? (
                      <>
                        {presentCount > 0 && (
                          <div className="flex items-center justify-between px-1 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                            <span className="flex items-center gap-0.5">
                              <Check className="w-2.5 h-2.5" />
                              <span className="hidden sm:inline">حاضر</span>
                            </span>
                            <span>{presentCount}</span>
                          </div>
                        )}

                        {absentCount > 0 && (
                          <div className="flex items-center justify-between px-1 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-mono font-bold">
                            <span className="flex items-center gap-0.5">
                              <X className="w-2.5 h-2.5" />
                              <span className="hidden sm:inline">غائب</span>
                            </span>
                            <span>{absentCount}</span>
                          </div>
                        )}

                        {halfCount > 0 && (
                          <div className="flex items-center justify-between px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono font-bold">
                            <span>½</span>
                            <span>{halfCount}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-[9px] text-slate-400 dark:text-slate-600 text-center py-1 sm:py-2">
                        -
                      </div>
                    )}
                  </div>

                  {/* Bottom: Day Wage sum if any */}
                  {dayWages > 0 && (
                    <div className="text-[9px] font-mono font-bold text-amber-600 dark:text-amber-400/80 truncate w-full text-left hidden sm:block">
                      {formatDZD(dayWages)}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Calendar Legend */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-3 border-t border-slate-200 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded bg-amber-400 text-slate-950 font-black flex items-center justify-center text-[9px]">✔</span>
              <span>اليوم المحدد للتسجيل</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded bg-emerald-100 dark:bg-emerald-500/30 border border-emerald-400 dark:border-emerald-500/60"></span>
              <span>حاضر (يوم كامل)</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded bg-amber-100 dark:bg-amber-500/30 border border-amber-400 dark:border-amber-500/60"></span>
              <span>نصف يوم (0.5)</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="w-3 h-3 rounded bg-rose-100 dark:bg-rose-500/30 border border-rose-400 dark:border-rose-500/60"></span>
              <span>غائب</span>
            </span>
          </div>

          {/* ========================================================================= */}
          {/* DIRECT INLINE ATTENDANCE RECORDING FOR THE SELECTED DATE IN CALENDAR */}
          {/* ========================================================================= */}
          <div className="mt-4 pt-4 border-t-2 border-amber-400/40 dark:border-amber-500/30 space-y-3">
            <div className="bg-slate-50 dark:bg-gradient-to-r dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border border-amber-300 dark:border-amber-400/50 rounded-2xl p-3 sm:p-4 shadow-sm dark:shadow-xl">
              
              {/* Header of Active Date */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-700/80">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center justify-center font-mono text-base shadow-md shadow-amber-400/20">
                    {activeDate.split('-')[2]}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                      <span>تسجيل حضور يوم:</span>
                      <span className="text-amber-600 dark:text-amber-300">{formatArabicDate(activeDate, true)}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                      {activeDate} • انقر على أي تاريخ في الكالندر أعلاه للتنقل والتسجيل مباشرة
                    </p>
                  </div>
                </div>

                {/* Day Navigation & Action Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleShiftActiveDate(-1)}
                    className="p-1.5 rounded-xl bg-white dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-transparent transition text-xs flex items-center gap-1"
                    title="اليوم السابق"
                  >
                    <ChevronRight className="w-4 h-4" />
                    <span className="hidden sm:inline">السابق</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShiftActiveDate(1)}
                    className="p-1.5 rounded-xl bg-white dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-transparent transition text-xs flex items-center gap-1"
                    title="اليوم التالي"
                  >
                    <span className="hidden sm:inline">التالي</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMarkAllActiveDate('present')}
                    className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>الكل حاضر</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMarkAllActiveDate('unpaid_leave')}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 transition flex items-center gap-1"
                  >
                    <Coffee className="w-3.5 h-3.5" />
                    <span>الكل عطلة</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMarkAllActiveDate('absent')}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5 stroke-[3]" />
                    <span>الكل غائب</span>
                  </button>
                </div>
              </div>

              {/* Day Quick Summary */}
              <div className="grid grid-cols-5 gap-1.5 my-3 text-center text-xs">
                <div className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25">
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-300 block">حاضر</span>
                  <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm sm:text-base">{activeDateStats.present}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25">
                  <span className="text-[10px] text-amber-700 dark:text-amber-300 block">نصف يوم</span>
                  <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-sm sm:text-base">{activeDateStats.half}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25">
                  <span className="text-[10px] text-sky-700 dark:text-sky-300 block">عطلة</span>
                  <span className="font-mono font-black text-sky-600 dark:text-sky-400 text-sm sm:text-base">{activeDateStats.leave}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25">
                  <span className="text-[10px] text-rose-700 dark:text-rose-300 block">غائب</span>
                  <span className="font-mono font-black text-rose-600 dark:text-rose-400 text-sm sm:text-base">{activeDateStats.absent}</span>
                </div>
                <div className="p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">أجور اليوم</span>
                  <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-[10px] sm:text-xs truncate block mt-0.5">
                    {formatDZD(activeDateStats.wages)}
                  </span>
                </div>
              </div>

              {/* Worker Cards List for taking attendance on activeDate */}
              <div className="space-y-2.5 mt-3">
                {relevantWorkers.length === 0 ? (
                  <div className="text-center py-6 text-slate-500 dark:text-slate-400 text-xs">
                    لا يوجد عمال نشطون في هذه الورشة
                  </div>
                ) : (
                  relevantWorkers.map(w => {
                    const rec = activeDateRecordMap.get(w.id);
                    const currentStatus = rec?.status;

                    return (
                      <div
                        key={w.id}
                        className={`p-3 rounded-2xl border transition-all bg-white dark:bg-slate-800/90 ${
                          currentStatus === 'present'
                            ? 'border-emerald-300 dark:border-emerald-500/40 shadow-sm'
                            : currentStatus === 'absent'
                            ? 'border-rose-300 dark:border-rose-500/40 shadow-sm'
                            : currentStatus === 'half_day'
                            ? 'border-amber-300 dark:border-amber-500/40 shadow-sm'
                            : currentStatus === 'paid_leave' || currentStatus === 'unpaid_leave'
                            ? 'border-blue-300 dark:border-blue-500/40 shadow-sm'
                            : 'dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                              {w.name}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              {w.jobTitle} • {formatDZD(w.dailyWage)}/يوم
                            </div>
                          </div>

                          {/* Status text badge */}
                          {currentStatus && (
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${getAttendanceStatusInfo(currentStatus).badgeClass}`}>
                              {getAttendanceStatusInfo(currentStatus).shortLabel}
                            </span>
                          )}
                        </div>

                        {/* Large Fast Tap Action Buttons */}
                        <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
                          <button
                            type="button"
                            onClick={() => handleSetWorkerStatusOnActiveDate(w.id, 'present')}
                            className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                              currentStatus === 'present'
                                ? 'bg-emerald-500 text-slate-950 font-black shadow-md shadow-emerald-500/20'
                                : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span className="text-[10px] font-bold">حاضر</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSetWorkerStatusOnActiveDate(w.id, 'half_day')}
                            className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                              currentStatus === 'half_day'
                                ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
                                : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-bold">نصف يوم</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSetWorkerStatusOnActiveDate(w.id, 'absent')}
                            className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                              currentStatus === 'absent'
                                ? 'bg-rose-500 text-white font-black shadow-md shadow-rose-500/20'
                                : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                            }`}
                          >
                            <X className="w-3.5 h-3.5 stroke-[3]" />
                            <span className="text-[10px] font-bold">غائب</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSetWorkerStatusOnActiveDate(w.id, 'unpaid_leave')}
                            className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                              currentStatus === 'paid_leave' || currentStatus === 'unpaid_leave'
                                ? 'bg-sky-500 text-slate-950 font-black shadow-md shadow-sky-500/20'
                                : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                            }`}
                          >
                            <Coffee className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-bold">عطلة</span>
                          </button>
                        </div>

                      </div>
                    );
                  })
                )}
              </div>

            </div>
          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. CALENDAR GRID: WORKER SPECIFIC */}
      {/* ========================================================================= */}
      {subMode === 'worker_specific' && activeWorker && (
        <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 shadow-sm dark:shadow-xl space-y-2">
          
          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-700/70">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 font-bold flex items-center justify-center font-mono">
                {activeWorker.name.charAt(0)}
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">{activeWorker.name}</h3>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">{activeWorker.jobTitle} • {formatDZD(activeWorker.dailyWage)}/يوم</p>
              </div>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              انقر على أي يوم لتغيير الحالة فوراً
            </span>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center font-bold text-[11px] text-slate-500 dark:text-slate-400 pb-2">
            {WEEK_DAYS.map((day, idx) => (
              <div key={day.id} className={idx === 6 ? 'text-amber-600 dark:text-amber-400/90' : ''}>
                <span className="hidden sm:inline">{day.name}</span>
                <span className="sm:hidden">{day.short}</span>
              </div>
            ))}
          </div>

          {/* Days Grid for Worker */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {/* Empty slots for start padding */}
            {Array.from({ length: startPaddingDays }).map((_, i) => (
              <div 
                key={`empty-w-${i}`} 
                className="min-h-[58px] sm:min-h-[76px] rounded-xl bg-slate-100/50 dark:bg-slate-900/30 border border-slate-200/60 dark:border-slate-800/40 opacity-40" 
              />
            ))}

            {/* Worker days */}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dateStr = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
              const isDayToday = dateStr === todayStr;
              const record = workerMonthAttendance.get(dateStr);
              const status = record?.status;

              return (
                <div
                  key={dateStr}
                  className={`min-h-[58px] sm:min-h-[76px] p-1 sm:p-2 rounded-xl flex flex-col justify-between border transition relative ${
                    status === 'present'
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/40'
                      : status === 'absent'
                      ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/40'
                      : status === 'half_day'
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-500/40'
                      : status === 'paid_leave' || status === 'unpaid_leave'
                      ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-500/40'
                      : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
                  } ${isDayToday ? 'ring-2 ring-amber-400' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs sm:text-sm font-bold font-mono text-slate-700 dark:text-slate-300">
                      {dayNum}
                    </span>
                    {isDayToday && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                    )}
                  </div>

                  {/* Status Indicator */}
                  <div className="my-1 text-center">
                    {status === 'present' && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                        <Check className="w-2.5 h-2.5" />
                        <span>حاضر</span>
                      </span>
                    )}
                    {status === 'absent' && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold text-[10px]">
                        <X className="w-2.5 h-2.5" />
                        <span>غائب</span>
                      </span>
                    )}
                    {status === 'half_day' && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                        <span>½ يوم</span>
                      </span>
                    )}
                    {status === 'paid_leave' && (
                      <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-bold text-[9px]">
                        <span>عطلة</span>
                      </span>
                    )}
                    {!status && (
                      <span className="text-[10px] text-slate-400 dark:text-slate-600 block">-</span>
                    )}
                  </div>

                  {/* Quick Action Toggle Buttons */}
                  <div className="grid grid-cols-3 gap-0.5 pt-1 border-t border-slate-200 dark:border-slate-700/40">
                    <button
                      type="button"
                      title="تسجيل حاضر"
                      onClick={() => handleQuickSetStatus(activeWorker.id, dateStr, 'present')}
                      className={`p-1 rounded text-center text-[9px] font-bold transition ${
                        status === 'present' ? 'bg-emerald-500 text-white' : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400'
                      }`}
                    >
                      ✔
                    </button>
                    <button
                      type="button"
                      title="تسجيل غائب"
                      onClick={() => handleQuickSetStatus(activeWorker.id, dateStr, 'absent')}
                      className={`p-1 rounded text-center text-[9px] font-bold transition ${
                        status === 'absent' ? 'bg-rose-500 text-white' : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400'
                      }`}
                    >
                      ✖
                    </button>
                    <button
                      type="button"
                      title="تسجيل نصف يوم"
                      onClick={() => handleQuickSetStatus(activeWorker.id, dateStr, 'half_day')}
                      className={`p-1 rounded text-center text-[9px] font-bold transition ${
                        status === 'half_day' ? 'bg-amber-500 text-slate-950' : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400'
                      }`}
                    >
                      ½
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

        </div>
      )}

      {/* Empty State when in worker_specific and no workers exist */}
      {subMode === 'worker_specific' && !activeWorker && (
        <div className="p-10 text-center bg-white dark:bg-slate-800/80 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
          <User className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">لا يوجد عمال مسجلون لعرض تقويمهم</p>
          <p className="text-xs text-slate-500">يمكنك إضافة عمال جدد من تبويب "العمال"</p>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. MATRIX TABLE: ALL WORKERS × ALL DAYS */}
      {/* ========================================================================= */}
      {subMode === 'matrix_table' && (
        <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 shadow-sm dark:shadow-xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm flex items-center gap-2">
              <Table className="w-4 h-4 text-amber-500 dark:text-amber-400" />
              <span>جدول حضور الشهر الكامل لجميع العمال</span>
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {relevantWorkers.length} عامل
            </span>
          </div>

          {relevantWorkers.length === 0 ? (
            <div className="text-center py-10 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs">
              لا يوجد عمال مسجلون لعرض الجدول المجمع
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-700/80 rounded-xl">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-900/90 text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 sticky right-0 bg-slate-100 dark:bg-slate-900 z-10 font-bold min-w-[130px] border-l border-slate-200 dark:border-slate-700">
                    العامل
                  </th>
                  {Array.from({ length: daysInMonth }).map((_, i) => (
                    <th 
                      key={i + 1} 
                      className={`py-2 px-1 text-center font-mono font-bold min-w-[26px] ${
                        `${monthPrefix}-${String(i + 1).padStart(2, '0')}` === todayStr
                          ? 'bg-amber-100 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300'
                          : ''
                      }`}
                    >
                      {i + 1}
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-center font-bold min-w-[50px] border-r border-slate-200 dark:border-slate-700">
                    الحضور
                  </th>
                  <th className="py-2.5 px-2 text-center font-bold min-w-[80px]">
                    المستحقات
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {relevantWorkers.map(w => {
                  let workerPresentTotal = 0;
                  let workerWagesTotal = 0;

                  return (
                    <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/40 transition">
                      {/* Sticky worker name */}
                      <td className="py-2 px-3 sticky right-0 bg-white/95 dark:bg-slate-800/95 z-10 border-l border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        <div className="truncate max-w-[120px]">{w.name}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{formatDZD(w.dailyWage)}</div>
                      </td>

                      {/* Day cells 1..31 */}
                      {Array.from({ length: daysInMonth }).map((_, i) => {
                        const dayNum = i + 1;
                        const dateStr = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
                        const dayRecs = monthAttendanceByDate.get(dateStr) || [];
                        const rec = dayRecs.find(r => r.workerId === w.id);
                        
                        if (rec) {
                          const info = getAttendanceStatusInfo(rec.status);
                          workerPresentTotal += info.days;
                          workerWagesTotal += (rec.dailyWageSnapshot || w.dailyWage) * info.days;
                        }

                        return (
                          <td 
                            key={dayNum} 
                            className="p-0.5 text-center font-mono text-[10px]"
                          >
                            {rec?.status === 'present' ? (
                              <span className="w-5 h-5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold inline-flex items-center justify-center">
                                ح
                              </span>
                            ) : rec?.status === 'absent' ? (
                              <span className="w-5 h-5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 font-bold inline-flex items-center justify-center">
                                غ
                              </span>
                            ) : rec?.status === 'half_day' ? (
                              <span className="w-5 h-5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold inline-flex items-center justify-center">
                                ½
                              </span>
                            ) : rec?.status === 'paid_leave' || rec?.status === 'unpaid_leave' ? (
                              <span className="w-5 h-5 rounded-md bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 font-bold inline-flex items-center justify-center">
                                ع
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-700">-</span>
                            )}
                          </td>
                        );
                      })}

                      {/* Total Present Days */}
                      <td className="py-2 px-2 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400 border-r border-slate-200 dark:border-slate-700">
                        {workerPresentTotal}
                      </td>

                      {/* Total Wages */}
                      <td className="py-2 px-2 text-center font-mono font-black text-amber-600 dark:text-amber-400 whitespace-nowrap">
                        {formatDZD(workerWagesTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. INSPECTED DAY MODAL */}
      {/* ========================================================================= */}
      {inspectedDayData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div 
            className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-5 text-right my-auto max-h-[90vh] overflow-y-auto"
            dir="rtl"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-amber-500 dark:text-amber-400" />
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                    حضور يوم: {formatArabicDate(inspectedDayData.date)}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    {inspectedDayData.date}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setInspectedDate(null)}
                className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Metrics for the day */}
            <div className="grid grid-cols-3 gap-2 my-3 text-center text-xs">
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 block">الحاضرون</span>
                <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                  {inspectedDayData.dayPresent}
                </span>
              </div>
              <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20">
                <span className="text-[10px] text-rose-700 dark:text-rose-300 block">الغائبون</span>
                <span className="font-mono font-black text-rose-600 dark:text-rose-400 text-sm">
                  {inspectedDayData.dayAbsent}
                </span>
              </div>
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20">
                <span className="text-[10px] text-amber-700 dark:text-amber-300 block">أجور اليوم</span>
                <span className="font-mono font-black text-amber-600 dark:text-amber-400 text-xs truncate block">
                  {formatDZD(inspectedDayData.dayWages)}
                </span>
              </div>
            </div>

            {/* Workers list & fast action toggles */}
            <div className="space-y-2 mt-4 max-h-[50vh] overflow-y-auto pr-1">
              {relevantWorkers.map(w => {
                const rec = inspectedDayData.recordByWorker.get(w.id);
                const currentStatus = rec?.status;

                return (
                  <div
                    key={w.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white text-xs truncate">{w.name}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                        {w.jobTitle} • {formatDZD(w.dailyWage)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => handleQuickSetStatus(w.id, inspectedDayData.date, 'present')}
                        className={`px-2 py-1 rounded-lg text-xs font-bold transition ${
                          currentStatus === 'present'
                            ? 'bg-emerald-500 text-white shadow-sm'
                            : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        حاضر
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickSetStatus(w.id, inspectedDayData.date, 'half_day')}
                        className={`px-2 py-1 rounded-lg text-xs font-bold transition ${
                          currentStatus === 'half_day'
                            ? 'bg-amber-500 text-slate-950 shadow-sm'
                            : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        ½ يوم
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickSetStatus(w.id, inspectedDayData.date, 'absent')}
                        className={`px-2 py-1 rounded-lg text-xs font-bold transition ${
                          currentStatus === 'absent'
                            ? 'bg-rose-500 text-white shadow-sm'
                            : 'bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        غائب
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Bottom Actions */}
            <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const records = relevantWorkers.map(w => ({
                    workerId: w.id,
                    worksiteId: w.assignedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : db.worksites[0]?.id || 'ws-1'),
                    date: inspectedDayData.date,
                    status: 'present' as AttendanceStatus,
                  }));
                  batchSetAttendance(records);
                }}
                className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition"
              >
                تسجيل الجميع حاضر
              </button>

              {onSelectDateToEdit && (
                <button
                  type="button"
                  onClick={() => {
                    const d = inspectedDayData.date;
                    setInspectedDate(null);
                    onSelectDateToEdit(d);
                  }}
                  className="py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center gap-1 transition"
                >
                  <span>فتح في التسجيل اليومي</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
