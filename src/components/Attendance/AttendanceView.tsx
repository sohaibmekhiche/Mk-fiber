import React, { useState, useMemo } from 'react';
import { 
  CalendarCheck2, 
  CalendarDays,
  ChevronRight, 
  ChevronLeft, 
  Calendar, 
  Building2, 
  Check, 
  Clock, 
  X, 
  Coffee, 
  AlertCircle,
  FileEdit,
  Save,
  CheckCheck,
  Users,
  UserCheck,
  UserX,
  Search,
  Filter,
  Trash2,
  TrendingUp,
  Percent,
  Coins
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AttendanceStatus, Worker } from '../../types';
import { 
  formatArabicDate, 
  formatDZD, 
  getAttendanceStatusInfo, 
  getTodayDateString 
} from '../../utils/formatters';
import { MonthCalendarView } from './MonthCalendarView';

type AttendanceTabMode = 'daily' | 'calendar' | 'all_log' | 'by_worker';

export const AttendanceView: React.FC = () => {
  const { 
    db, 
    selectedWorksiteId, 
    setSelectedWorksiteId, 
    batchSetAttendance, 
    setAttendanceRecord,
    deleteAttendanceRecord 
  } = useApp();

  // Active Main Tab Mode
  const [tabMode, setTabMode] = useState<AttendanceTabMode>('daily');

  // --- STATE FOR DAILY TAB ---
  const [currentDate, setCurrentDate] = useState<string>(getTodayDateString());
  const [editingNotesWorkerId, setEditingNotesWorkerId] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');

  // --- STATE FOR ALL LOG TAB ---
  const [logStatusFilter, setLogStatusFilter] = useState<string>('all');
  const [logSearchQuery, setLogSearchQuery] = useState<string>('');
  const [logDaysRange, setLogDaysRange] = useState<'all' | '7' | '30'>('all');

  // --- STATE FOR BY WORKER TAB ---
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(() => {
    return db.workers[0]?.id || '';
  });
  const [workerSubFilter, setWorkerSubFilter] = useState<'all' | 'present' | 'absent'>('all');

  // Helper: Shift date forward/backward
  const handleShiftDate = (days: number) => {
    const [y, m, d] = currentDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    dateObj.setDate(dateObj.getDate() + days);
    
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const day = String(dateObj.getDate()).padStart(2, '0');
    setCurrentDate(`${year}-${month}-${day}`);
  };

  const isToday = currentDate === getTodayDateString();

  // Active worksite or first worksite
  const activeWorksiteId = selectedWorksiteId !== 'all' 
    ? selectedWorksiteId 
    : (db.worksites[0]?.id || 'ws-1');

  // Filter non-archived workers
  const relevantWorkers = useMemo(() => {
    return db.workers.filter(w => {
      if (w.status === 'archived') return false;
      if (selectedWorksiteId !== 'all' && w.assignedWorksiteId && w.assignedWorksiteId !== selectedWorksiteId) {
        return false;
      }
      return true;
    });
  }, [db.workers, selectedWorksiteId]);

  // Map of workerId -> attendance record for selected date
  const attendanceMap = useMemo(() => {
    const map = new Map<string, typeof db.attendance[0]>();
    for (const att of db.attendance) {
      if (att.date === currentDate) {
        map.set(att.workerId, att);
      }
    }
    return map;
  }, [db.attendance, currentDate]);

  // Daily statistics for the selected currentDate
  const stats = useMemo(() => {
    let presentCount = 0;
    let absentCount = 0;
    let halfDayCount = 0;
    let leaveCount = 0;
    let totalDayWages = 0;

    for (const worker of relevantWorkers) {
      const att = attendanceMap.get(worker.id);
      if (att) {
        const info = getAttendanceStatusInfo(att.status);
        if (att.status === 'present') presentCount++;
        else if (att.status === 'half_day') halfDayCount++;
        else if (att.status === 'absent') absentCount++;
        else if (att.status === 'paid_leave' || att.status === 'unpaid_leave') leaveCount++;

        totalDayWages += (att.dailyWageSnapshot || worker.dailyWage) * info.days;
      }
    }

    return { presentCount, absentCount, halfDayCount, leaveCount, totalDayWages };
  }, [relevantWorkers, attendanceMap]);

  // Quick Action: Mark All Present/Absent
  const handleMarkAll = (status: AttendanceStatus) => {
    const records = relevantWorkers.map(w => ({
      workerId: w.id,
      worksiteId: w.assignedWorksiteId || activeWorksiteId,
      date: currentDate,
      status,
    }));
    batchSetAttendance(records);
  };

  const handleSetWorkerStatus = (workerId: string, status: AttendanceStatus) => {
    const existing = attendanceMap.get(workerId);
    // If the worker already has this exact status, clicking it again cancels / clears it back to unrecorded
    if (existing && existing.status === status) {
      deleteAttendanceRecord(existing.id);
      return;
    }

    const worker = db.workers.find(w => w.id === workerId);
    const worksiteId = worker?.assignedWorksiteId || activeWorksiteId;
    setAttendanceRecord({
      workerId,
      worksiteId,
      date: currentDate,
      status,
    });
  };

  const handleSaveNote = (workerId: string) => {
    const existing = attendanceMap.get(workerId);
    const worker = db.workers.find(w => w.id === workerId);
    setAttendanceRecord({
      workerId,
      worksiteId: existing?.worksiteId || worker?.assignedWorksiteId || activeWorksiteId,
      date: currentDate,
      status: existing?.status || 'present',
      notes: noteText.trim(),
    });
    setEditingNotesWorkerId(null);
    setNoteText('');
  };

  // ==========================================
  // ALL LOGS TAB DATA
  // ==========================================
  const allAttendanceRecords = useMemo(() => {
    const now = new Date();
    return db.attendance
      .filter(record => {
        // Worksite filter
        if (selectedWorksiteId !== 'all' && record.worksiteId !== selectedWorksiteId) {
          return false;
        }

        // Status filter
        if (logStatusFilter !== 'all') {
          if (logStatusFilter === 'present' && record.status !== 'present') return false;
          if (logStatusFilter === 'absent' && record.status !== 'absent') return false;
          if (logStatusFilter === 'half_day' && record.status !== 'half_day') return false;
          if (logStatusFilter === 'paid_leave' && record.status !== 'paid_leave' && record.status !== 'unpaid_leave') return false;
        }

        // Days range filter
        if (logDaysRange !== 'all') {
          const days = parseInt(logDaysRange, 10);
          const limitDate = new Date();
          limitDate.setDate(now.getDate() - days);
          const limitStr = limitDate.toISOString().slice(0, 10);
          if (record.date < limitStr) return false;
        }

        // Search by worker name
        if (logSearchQuery.trim()) {
          const worker = db.workers.find(w => w.id === record.workerId);
          if (!worker || !worker.name.toLowerCase().includes(logSearchQuery.toLowerCase())) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [db.attendance, db.workers, selectedWorksiteId, logStatusFilter, logDaysRange, logSearchQuery]);

  // Overall log totals
  const logStats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let halfDay = 0;
    let leave = 0;

    for (const r of allAttendanceRecords) {
      if (r.status === 'present') present++;
      else if (r.status === 'absent') absent++;
      else if (r.status === 'half_day') halfDay++;
      else if (r.status === 'paid_leave' || r.status === 'unpaid_leave') leave++;
    }

    const totalDaysRecorded = present + absent + halfDay + leave;
    const attendancePercentage = totalDaysRecorded > 0 
      ? Math.round(((present + halfDay * 0.5) / totalDaysRecorded) * 100) 
      : 0;

    return { present, absent, halfDay, leave, totalDaysRecorded, attendancePercentage };
  }, [allAttendanceRecords]);

  // ==========================================
  // BY WORKER TAB DATA
  // ==========================================
  const activeWorker = useMemo(() => {
    return (db?.workers || []).find(w => w.id === selectedWorkerId) || (db?.workers || [])[0] || null;
  }, [db.workers, selectedWorkerId]);

  const workerAttendanceHistory = useMemo(() => {
    if (!activeWorker) return [];
    return (db?.attendance || [])
      .filter(a => {
        if (a.workerId !== activeWorker.id) return false;
        if (selectedWorksiteId !== 'all' && a.worksiteId !== selectedWorksiteId) return false;
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [activeWorker, db.attendance, selectedWorksiteId]);

  const workerAttendanceStats = useMemo(() => {
    let presentDays = 0;
    let absentDays = 0;
    let halfDays = 0;
    let leaveDays = 0;
    let totalWagesFromAttendance = 0;

    const presentDates: typeof workerAttendanceHistory = [];
    const absentDates: typeof workerAttendanceHistory = [];

    for (const rec of workerAttendanceHistory) {
      const wage = Number(rec.dailyWageSnapshot) || Number(activeWorker?.dailyWage) || 0;
      if (rec.status === 'present') {
        presentDays++;
        totalWagesFromAttendance += wage;
        presentDates.push(rec);
      } else if (rec.status === 'half_day') {
        halfDays++;
        totalWagesFromAttendance += (wage * 0.5);
        presentDates.push(rec);
      } else if (rec.status === 'paid_leave' || rec.status === 'unpaid_leave') {
        leaveDays++;
        // Vacation (عطلة) is unpaid -> 0 wages added
      } else if (rec.status === 'absent') {
        absentDays++;
        absentDates.push(rec);
      }
    }

    const totalRecorded = presentDays + absentDays + halfDays + leaveDays;
    const disciplineRate = totalRecorded > 0 
      ? Math.round(((presentDays + halfDays * 0.5) / totalRecorded) * 100) 
      : 0;

    return {
      presentDays,
      absentDays,
      halfDays,
      leaveDays,
      totalRecorded,
      disciplineRate,
      totalWagesFromAttendance,
      presentDates,
      absentDates,
    };
  }, [workerAttendanceHistory, activeWorker]);

  // Filtered list for selected worker based on sub-tab
  const displayedWorkerRecords = useMemo(() => {
    if (workerSubFilter === 'present') {
      return workerAttendanceStats.presentDates;
    } else if (workerSubFilter === 'absent') {
      return workerAttendanceStats.absentDates;
    }
    return workerAttendanceHistory;
  }, [workerAttendanceHistory, workerAttendanceStats, workerSubFilter]);

  const getWorker = (id: string) => db.workers.find(w => w.id === id);
  const getWorksite = (id?: string) => db.worksites.find(ws => ws.id === id);

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300">
      
      {/* ================= MAIN NAVIGATION MODE BAR ================= */}
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-1.5 sm:p-2 shadow-sm dark:shadow-lg">
        <div className="grid grid-cols-4 gap-1 sm:gap-1.5 text-xs font-bold">
          
          {/* Tab 1: Daily Entry */}
          <button
            onClick={() => setTabMode('daily')}
            className={`py-2 px-1 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
              tabMode === 'daily'
                ? 'bg-amber-400 text-slate-950 font-black shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/50'
            }`}
          >
            <CalendarCheck2 className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">تسجيل اليوم</span>
          </button>

          {/* Tab 2: Full Month Calendar */}
          <button
            onClick={() => setTabMode('calendar')}
            className={`py-2 px-1 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
              tabMode === 'calendar'
                ? 'bg-amber-400 text-slate-950 font-black shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/50'
            }`}
          >
            <CalendarDays className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">كالندر الشهر</span>
          </button>

          {/* Tab 3: All Workers Log */}
          <button
            onClick={() => setTabMode('all_log')}
            className={`py-2 px-1 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
              tabMode === 'all_log'
                ? 'bg-amber-400 text-slate-950 font-black shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/50'
            }`}
          >
            <Users className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">سجل الجميع</span>
          </button>

          {/* Tab 4: By Worker Dossier */}
          <button
            onClick={() => setTabMode('by_worker')}
            className={`py-2 px-1 rounded-xl transition flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
              tabMode === 'by_worker'
                ? 'bg-amber-400 text-slate-950 font-black shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700/50'
            }`}
          >
            <UserCheck className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">حسب العامل</span>
          </button>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODE 1: DAILY RECORDING (التسجيل اليومي) */}
      {/* ========================================================================= */}
      {tabMode === 'daily' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          {/* Date Navigation & Worksite Bar */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              
              {/* Shift Backward (In RTL, right is previous) */}
              <button
                onClick={() => handleShiftDate(-1)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition active:scale-95 flex items-center gap-1 text-xs"
                title="اليوم السابق"
              >
                <ChevronRight className="w-4 h-4" />
                <span className="hidden sm:inline">السابق</span>
              </button>

              {/* Date Indicator & Picker */}
              <div className="text-center min-w-0">
                <div className="flex items-center justify-center gap-1.5 font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                  <Calendar className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                  <span>{formatArabicDate(currentDate, true)}</span>
                </div>
                
                <div className="flex items-center justify-center gap-2 mt-1">
                  <input
                    type="date"
                    value={currentDate}
                    onChange={e => e.target.value && setCurrentDate(e.target.value)}
                    className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300 focus:outline-none focus:border-amber-400 font-mono text-center cursor-pointer"
                  />
                  {!isToday && (
                    <button
                      onClick={() => setCurrentDate(getTodayDateString())}
                      className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 text-[10px] font-bold hover:bg-amber-200 dark:hover:bg-amber-500/30 transition"
                    >
                      العودة لليوم
                    </button>
                  )}
                </div>
              </div>

              {/* Shift Forward (In RTL, left is next) */}
              <button
                onClick={() => handleShiftDate(1)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition active:scale-95 flex items-center gap-1 text-xs"
                title="اليوم التالي"
              >
                <span className="hidden sm:inline">التالي</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Date Day Stats Strip */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 grid grid-cols-5 gap-1 sm:gap-1.5 text-center text-xs">
              <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
                <span className="font-black text-emerald-600 dark:text-emerald-400 block text-xs sm:text-sm">{stats.presentCount}</span>
                <span className="text-[9px] sm:text-[10px] text-emerald-700 dark:text-emerald-300/80">حاضر</span>
              </div>

              <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20">
                <span className="font-black text-amber-600 dark:text-amber-400 block text-xs sm:text-sm">{stats.halfDayCount}</span>
                <span className="text-[9px] sm:text-[10px] text-amber-700 dark:text-amber-300/80">نصف يوم</span>
              </div>

              <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20">
                <span className="font-black text-rose-600 dark:text-rose-400 block text-xs sm:text-sm">{stats.absentCount}</span>
                <span className="text-[9px] sm:text-[10px] text-rose-700 dark:text-rose-300/80">غائب</span>
              </div>

              <div className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20">
                <span className="font-black text-sky-600 dark:text-sky-400 block text-xs sm:text-sm">{stats.leaveCount}</span>
                <span className="text-[9px] sm:text-[10px] text-sky-700 dark:text-sky-300/80">عطلة</span>
              </div>

              <div className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <span className="font-black text-amber-600 dark:text-amber-400 block text-[11px] sm:text-xs font-mono truncate">
                  {formatDZD(stats.totalDayWages)}
                </span>
                <span className="text-[9px] sm:text-[10px] text-slate-500 dark:text-slate-400">أجور اليوم</span>
              </div>
            </div>
          </div>

          {/* Mini Calendar Strip for Fast Date Switching & Attendance Taking */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 rounded-2xl p-2.5 shadow-sm dark:shadow-md space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>تقويم الشهر للتنقل السريع والتسجيل:</span>
              </span>
              <button
                type="button"
                onClick={() => setTabMode('calendar')}
                className="text-[11px] text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 font-bold flex items-center gap-1 transition"
              >
                <span>الكالندر الكامل</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Horizontal Scrollable Days Bar */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar scroll-smooth">
              {(() => {
                const [currentY, currentM] = currentDate.split('-').map(Number);
                const daysInCurrentMonth = new Date(currentY, currentM, 0).getDate();
                const monthPrefixCurrent = `${currentY}-${String(currentM).padStart(2, '0')}`;
                const todayStr = getTodayDateString();

                return Array.from({ length: daysInCurrentMonth }).map((_, i) => {
                  const dayNum = i + 1;
                  const dStr = `${monthPrefixCurrent}-${String(dayNum).padStart(2, '0')}`;
                  const isSelected = dStr === currentDate;
                  const isDayToday = dStr === todayStr;
                  
                  const dayRecs = db.attendance.filter(a => {
                    if (a.date !== dStr) return false;
                    if (selectedWorksiteId !== 'all' && a.worksiteId !== selectedWorksiteId) return false;
                    return true;
                  });
                  
                  const hasRecorded = dayRecs.length > 0;
                  const hasAbsences = dayRecs.some(r => r.status === 'absent');

                  const dObj = new Date(currentY, currentM - 1, dayNum);
                  const dayNameShort = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'][dObj.getDay()];

                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => setCurrentDate(dStr)}
                      className={`flex-shrink-0 w-11 py-1.5 rounded-xl border flex flex-col items-center justify-between transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-amber-400 text-slate-950 font-black border-amber-300 shadow-md shadow-amber-400/25 ring-2 ring-amber-400/50'
                          : isDayToday
                          ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/60 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                          : hasRecorded
                          ? 'bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                          : 'bg-slate-50 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span className="text-[9px] font-semibold opacity-80">{dayNameShort}</span>
                      <span className="text-xs font-mono font-black my-0.5">{dayNum}</span>
                      <span className="flex items-center justify-center">
                        {isSelected ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-950"></span>
                        ) : hasAbsences ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 dark:bg-rose-400"></span>
                        ) : hasRecorded ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"></span>
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700"></span>
                        )}
                      </span>
                    </button>
                  );
                });
              })()}
            </div>
          </div>

          {/* Bulk Action Controls */}
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              تسجيل جماعي لـ ({relevantWorkers.length}) عمال:
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleMarkAll('present')}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/30 text-xs font-bold transition active:scale-95"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>الكل حاضر</span>
              </button>

              <button
                onClick={() => handleMarkAll('absent')}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/30 text-xs font-medium transition active:scale-95"
              >
                <X className="w-3.5 h-3.5" />
                <span>الكل غائب</span>
              </button>

              <button
                onClick={() => handleMarkAll('unpaid_leave')}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/20 border border-sky-200 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/30 text-xs font-medium transition active:scale-95"
              >
                <Coffee className="w-3.5 h-3.5" />
                <span>الكل عطلة</span>
              </button>
            </div>
          </div>

          {/* Workers Attendance List */}
          {relevantWorkers.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl">
              <CalendarCheck2 className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">لا يوجد عمال نشطون في هذه الورشة</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {relevantWorkers.map(worker => {
                const att = attendanceMap.get(worker.id);
                const currentStatus = att ? att.status : undefined;
                const isEditingNote = editingNotesWorkerId === worker.id;

                return (
                  <div
                    key={worker.id}
                    className={`p-3.5 rounded-2xl border transition-all shadow-sm ${
                      currentStatus === 'present'
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-500/30'
                        : currentStatus === 'half_day'
                        ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/30'
                        : currentStatus === 'absent'
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30'
                        : currentStatus === 'paid_leave' || currentStatus === 'unpaid_leave'
                        ? 'bg-sky-50/70 dark:bg-sky-950/20 border-sky-200 dark:border-sky-500/30'
                        : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/70'
                    }`}
                  >
                    {/* Worker info top row */}
                    <div className="flex items-center justify-between mb-2.5">
                      <div>
                        <h4 className="font-bold text-slate-900 dark:text-white text-sm">{worker.name}</h4>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <span>{worker.jobTitle}</span>
                          <span>•</span>
                          <span className="font-mono text-amber-600 dark:text-amber-300">{formatDZD(worker.dailyWage)}/يوم</span>
                        </div>
                      </div>

                      {/* Note pill/button */}
                      <button
                        onClick={() => {
                          if (isEditingNote) {
                            setEditingNotesWorkerId(null);
                          } else {
                            setEditingNotesWorkerId(worker.id);
                            setNoteText(att?.notes || '');
                          }
                        }}
                        className={`text-[11px] px-2 py-1 rounded-lg border transition flex items-center gap-1 ${
                          att?.notes
                            ? 'bg-amber-100 dark:bg-amber-400/15 border-amber-300 dark:border-amber-400/30 text-amber-800 dark:text-amber-300'
                            : 'bg-slate-100 dark:bg-slate-700/50 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        <FileEdit className="w-3 h-3" />
                        <span>{att?.notes ? 'ملاحظة مسجلة' : '+ ملاحظة'}</span>
                      </button>
                    </div>

                    {/* Status Selection Buttons */}
                    <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                      {/* Present */}
                      <button
                        onClick={() => handleSetWorkerStatus(worker.id, 'present')}
                        className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                          currentStatus === 'present'
                            ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20 font-black'
                            : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                        }`}
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        <span className="text-[11px]">حاضر</span>
                      </button>

                      {/* Half-day */}
                      <button
                        onClick={() => handleSetWorkerStatus(worker.id, 'half_day')}
                        className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                          currentStatus === 'half_day'
                            ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 font-black'
                            : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        <span className="text-[11px]">نصف يوم</span>
                      </button>

                      {/* Absent */}
                      <button
                        onClick={() => handleSetWorkerStatus(worker.id, 'absent')}
                        className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                          currentStatus === 'absent'
                            ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20 font-black'
                            : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                        }`}
                      >
                        <X className="w-4 h-4 stroke-[3]" />
                        <span className="text-[11px]">غائب</span>
                      </button>

                      {/* Leave / Vacation (Unpaid) */}
                      <button
                        onClick={() => handleSetWorkerStatus(worker.id, 'unpaid_leave')}
                        className={`py-2 px-1 rounded-xl transition flex flex-col items-center justify-center gap-0.5 active:scale-95 ${
                          currentStatus === 'paid_leave' || currentStatus === 'unpaid_leave'
                            ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20 font-black'
                            : 'bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-600/50'
                        }`}
                      >
                        <Coffee className="w-4 h-4" />
                        <span className="text-[11px]">عطلة</span>
                      </button>
                    </div>

                    {/* Note Editor Row */}
                    {isEditingNote && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700/60 flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="أدخل ملاحظة (تأخر، مغادرة طارئة، إذن...)"
                          value={noteText}
                          onChange={e => setNoteText(e.target.value)}
                          className="flex-1 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          onClick={() => handleSaveNote(worker.id)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>حفظ</span>
                        </button>
                      </div>
                    )}

                    {/* Existing Note display if not editing */}
                    {!isEditingNote && att?.notes && (
                      <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-300/80 bg-amber-50 dark:bg-slate-900/60 px-2.5 py-1 rounded-lg border border-amber-200 dark:border-slate-700/40">
                        ملاحظة: {att.notes}
                      </div>
                    )}

                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 2: FULL MONTH CALENDAR (كالندر كامل الشهر) */}
      {/* ========================================================================= */}
      {tabMode === 'calendar' && (
        <MonthCalendarView
          onSelectDateToEdit={(selectedDate) => {
            setCurrentDate(selectedDate);
            setTabMode('daily');
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODE 3: ALL WORKERS LOG (سجل الحضور الشامل لجميع العمال) */}
      {/* ========================================================================= */}
      {tabMode === 'all_log' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          {/* Header Summary Cards for All Records */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            
            {/* Total Present Days */}
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30">
              <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center gap-1">
                <Check className="w-3.5 h-3.5" />
                <span>أيام الحضور</span>
              </span>
              <span className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono block mt-1">
                {logStats.present}
              </span>
              <span className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80">
                + {logStats.halfDay} نصف يوم
              </span>
            </div>

            {/* Total Absent Days */}
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30">
              <span className="text-[11px] text-rose-700 dark:text-rose-300 font-bold flex items-center justify-center gap-1">
                <X className="w-3.5 h-3.5" />
                <span>أيام الغياب</span>
              </span>
              <span className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 font-mono block mt-1">
                {logStats.absent}
              </span>
              <span className="text-[10px] text-rose-700/80 dark:text-rose-300/80">أيام غياب مسجلة</span>
            </div>

            {/* Attendance Rate */}
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-sm">
              <span className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold flex items-center justify-center gap-1">
                <Percent className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>نسبة الانضباط</span>
              </span>
              <span className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 font-mono block mt-1">
                {logStats.attendancePercentage}%
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">إجمالي الأيام المسجلة</span>
            </div>

            {/* Total Records */}
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-sm">
              <span className="text-[11px] text-slate-600 dark:text-slate-300 font-semibold flex items-center justify-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                <span>مجموع التسجيلات</span>
              </span>
              <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 font-mono block mt-1">
                {allAttendanceRecords.length}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">سجل حضور وغياب</span>
            </div>

          </div>

          {/* Filter Bar: Status & Time Period & Search */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 shadow-sm dark:shadow-md space-y-2.5">
            
            {/* Search Input */}
            <div className="relative">
              <input
                type="text"
                placeholder="ابحث باسم العامل في سجل الحضور..."
                value={logSearchQuery}
                onChange={e => setLogSearchQuery(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl py-2 pr-9 pl-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
              />
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            </div>

            {/* Filter Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              
              {/* Status Filter */}
              <div className="flex gap-1 overflow-x-auto text-xs">
                <button
                  onClick={() => setLogStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition ${
                    logStatusFilter === 'all'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  الكل ({db.attendance.length})
                </button>

                <button
                  onClick={() => setLogStatusFilter('present')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 ${
                    logStatusFilter === 'present'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>الحاضرون فقط</span>
                </button>

                <button
                  onClick={() => setLogStatusFilter('absent')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 ${
                    logStatusFilter === 'absent'
                      ? 'bg-rose-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <X className="w-3 h-3 stroke-[3]" />
                  <span>الغائبون فقط</span>
                </button>

                <button
                  onClick={() => setLogStatusFilter('half_day')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition ${
                    logStatusFilter === 'half_day'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-900 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  نصف يوم
                </button>

                <button
                  onClick={() => setLogStatusFilter('paid_leave')}
                  className={`px-2.5 py-1 rounded-lg font-bold transition flex items-center gap-1 ${
                    logStatusFilter === 'paid_leave'
                      ? 'bg-sky-500 text-slate-950 font-black'
                      : 'bg-slate-100 dark:bg-slate-900 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Coffee className="w-3 h-3" />
                  <span>عطلة فقط</span>
                </button>
              </div>

              {/* Range Filter */}
              <div className="flex items-center gap-1 text-[11px]">
                <button
                  onClick={() => setLogDaysRange('all')}
                  className={`px-2 py-0.5 rounded-md font-medium ${
                    logDaysRange === 'all' ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  كافة التواريخ
                </button>
                <button
                  onClick={() => setLogDaysRange('7')}
                  className={`px-2 py-0.5 rounded-md font-medium ${
                    logDaysRange === '7' ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  آخر 7 أيام
                </button>
                <button
                  onClick={() => setLogDaysRange('30')}
                  className={`px-2 py-0.5 rounded-md font-medium ${
                    logDaysRange === '30' ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-bold' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  آخر شهر
                </button>
              </div>

            </div>
          </div>

          {/* Records List */}
          {allAttendanceRecords.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-500 dark:text-slate-400">
              لا توجد سجلات حضور أو غياب تطابق خيارات البحث
            </div>
          ) : (
            <div className="space-y-2">
              {allAttendanceRecords.map(rec => {
                const worker = getWorker(rec.workerId);
                const worksite = getWorksite(rec.worksiteId);
                const info = getAttendanceStatusInfo(rec.status);
                const isAbsent = rec.status === 'absent';
                const isLeave = rec.status === 'paid_leave' || rec.status === 'unpaid_leave';
                const isPresent = rec.status === 'present';

                return (
                  <div
                    key={rec.id}
                    className={`p-3 rounded-2xl border transition flex items-center justify-between gap-3 shadow-sm ${
                      isPresent
                        ? 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-emerald-500/40'
                        : isLeave
                        ? 'bg-sky-50/70 dark:bg-sky-950/20 border-sky-200 dark:border-sky-500/30 hover:border-sky-300 dark:hover:border-sky-500/50'
                        : isAbsent
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30 hover:border-rose-300 dark:hover:border-rose-500/50'
                        : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      
                      {/* Status Icon */}
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        isPresent ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30' :
                        isLeave ? 'bg-sky-50 dark:bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-500/30' :
                        isAbsent ? 'bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30' :
                        'bg-amber-50 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30'
                      }`}>
                        {isPresent ? <Check className="w-5 h-5 stroke-[2.5]" /> :
                         isLeave ? <Coffee className="w-4 h-4" /> :
                         isAbsent ? <X className="w-5 h-5 stroke-[2.5]" /> :
                         <Clock className="w-4 h-4" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                            {worker?.name || 'عامل غير محدد'}
                          </h4>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${info.badgeClass}`}>
                            {info.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <span className="font-mono text-slate-700 dark:text-slate-300">
                            {formatArabicDate(rec.date, true)}
                          </span>
                          {worksite && (
                            <>
                              <span>•</span>
                              <span className="truncate max-w-[120px]">{worksite.name}</span>
                            </>
                          )}
                          {rec.notes && (
                            <>
                              <span>•</span>
                              <span className="text-amber-700 dark:text-amber-300/90 italic truncate max-w-[150px]">
                                {rec.notes}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right side: Daily Wage & Delete button */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <div className="text-left font-mono">
                        <span className={`text-xs sm:text-sm font-bold block ${
                          isPresent ? 'text-emerald-600 dark:text-emerald-400' : isAbsent ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-amber-600 dark:text-amber-400'
                        }`}>
                          {formatDZD((rec.dailyWageSnapshot || worker?.dailyWage || 0) * info.days)}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الأجر المستحق</span>
                      </div>

                      <button
                        onClick={() => deleteAttendanceRecord(rec.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition"
                        title="حذف هذا السجل"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 3: BY WORKER DOSSIER (سجل الحضور المفصل لكل عامل) */}
      {/* ========================================================================= */}
      {tabMode === 'by_worker' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          
          {/* Worker Selector Card with Fast Chips */}
          <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>اختر العامل لعرض سجل حضوره وغيابه:</span>
              </label>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                {relevantWorkers.length} عامل
              </span>
            </div>

            {/* Select Dropdown */}
            <select
              value={selectedWorkerId}
              onChange={e => setSelectedWorkerId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-amber-700 dark:text-amber-300 focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              {relevantWorkers.map(w => (
                <option key={w.id} value={w.id}>
                  👤 {w.name} - {w.jobTitle} ({formatDZD(w.dailyWage)}/يوم)
                </option>
              ))}
            </select>

            {/* Quick 1-tap Avatar Chips */}
            <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
              {relevantWorkers.map(w => {
                const isSelected = selectedWorkerId === w.id;
                return (
                  <button
                    key={w.id}
                    onClick={() => setSelectedWorkerId(w.id)}
                    className={`px-2.5 py-1 rounded-xl flex items-center gap-1.5 flex-shrink-0 transition active:scale-95 ${
                      isSelected
                        ? 'bg-amber-400 text-slate-950 font-black shadow-md shadow-amber-400/20'
                        : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-slate-800 text-amber-400 flex items-center justify-center text-[10px]">
                      {w.name.charAt(0)}
                    </span>
                    <span className="truncate max-w-[100px]">{w.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Worker Attendance Scorecard */}
          {activeWorker && (
            <div className="bg-white dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 shadow-sm dark:shadow-xl space-y-3.5">
              
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-400 flex items-center justify-center font-black text-xl flex-shrink-0">
                    {activeWorker.name.charAt(0)}
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">{activeWorker.name}</h3>
                    <p className="text-xs text-amber-600 dark:text-amber-300 font-medium mt-0.5">{activeWorker.jobTitle}</p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono mt-0.5">
                      اليومية الأساسية: <strong>{formatDZD(activeWorker.dailyWage)}</strong>
                    </p>
                  </div>
                </div>

                {/* Attendance Discipline Rate Badge */}
                <div className="text-center p-2 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-semibold">نسبة الانضباط</span>
                  <span className={`text-lg font-black font-mono block ${
                    workerAttendanceStats.disciplineRate >= 80 ? 'text-emerald-600 dark:text-emerald-400' :
                    workerAttendanceStats.disciplineRate >= 60 ? 'text-amber-600 dark:text-amber-400' :
                    'text-rose-600 dark:text-rose-400'
                  }`}>
                    {workerAttendanceStats.disciplineRate}%
                  </span>
                </div>
              </div>

              {/* Statistics Breakdown Grid */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs pt-1 border-t border-slate-200 dark:border-slate-700/60">
                
                {/* Present Days Card */}
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30">
                  <span className="text-emerald-700 dark:text-emerald-300 font-bold block text-[11px] flex items-center justify-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>أيام الحضور</span>
                  </span>
                  <span className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono block mt-0.5">
                    {workerAttendanceStats.presentDays} <span className="text-xs font-normal">يوم</span>
                  </span>
                  {workerAttendanceStats.halfDays > 0 && (
                    <span className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 block">
                      +{workerAttendanceStats.halfDays} نصف يوم
                    </span>
                  )}
                </div>

                {/* Absent Days Card */}
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30">
                  <span className="text-rose-700 dark:text-rose-300 font-bold block text-[11px] flex items-center justify-center gap-1">
                    <X className="w-3.5 h-3.5" />
                    <span>أيام الغياب</span>
                  </span>
                  <span className="text-xl font-black text-rose-600 dark:text-rose-400 font-mono block mt-0.5">
                    {workerAttendanceStats.absentDays} <span className="text-xs font-normal">يوم</span>
                  </span>
                  <span className="text-[10px] text-rose-700/80 dark:text-rose-300/80 block">غير مدفوعة</span>
                </div>

                {/* Daily Wages Earned */}
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-700 dark:text-slate-300 font-bold block text-[11px] flex items-center justify-center gap-1">
                    <Coins className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                    <span>أجور الحضور</span>
                  </span>
                  <span className="text-base font-black text-amber-600 dark:text-amber-400 font-mono block mt-0.5 truncate">
                    {formatDZD(workerAttendanceStats.totalWagesFromAttendance)}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">قبل الإضافي والسلف</span>
                </div>

              </div>

            </div>
          )}

          {/* Sub-Filter Tabs: All vs Present vs Absent */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
            <div className="flex gap-1.5 text-xs overflow-x-auto">
              <button
                onClick={() => setWorkerSubFilter('all')}
                className={`px-3 py-1.5 rounded-xl font-bold transition flex-shrink-0 ${
                  workerSubFilter === 'all'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                }`}
              >
                كافة الأيام ({workerAttendanceHistory.length})
              </button>

              <button
                onClick={() => setWorkerSubFilter('present')}
                className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 flex-shrink-0 ${
                  workerSubFilter === 'present'
                    ? 'bg-emerald-500 text-slate-950 font-black'
                    : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                <span>الأيام التي حضر فيها ({workerAttendanceStats.presentDates.length})</span>
              </button>

              <button
                onClick={() => setWorkerSubFilter('absent')}
                className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 flex-shrink-0 ${
                  workerSubFilter === 'absent'
                    ? 'bg-rose-500 text-white font-black'
                    : 'bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:text-white border border-slate-200 dark:border-slate-700'
                }`}
              >
                <X className="w-3.5 h-3.5 stroke-[3]" />
                <span>الأيام التي غاب فيها ({workerAttendanceStats.absentDates.length})</span>
              </button>
            </div>
          </div>

          {/* Detailed Days Log for Selected Worker */}
          {displayedWorkerRecords.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-xs text-slate-500 dark:text-slate-400">
              {workerSubFilter === 'present' ? 'لم يسجل هذا العامل أي حضور بعد' :
               workerSubFilter === 'absent' ? 'ممتاز! لا يوجد أي يوم غياب مسجل لهذا العامل' :
               'لا توجد سجلات حضور مسجلة لهذا العامل'}
            </div>
          ) : (
            <div className="space-y-2">
              {displayedWorkerRecords.map(rec => {
                const info = getAttendanceStatusInfo(rec.status);
                const worksite = getWorksite(rec.worksiteId);
                const isAbsent = rec.status === 'absent';
                const isLeave = rec.status === 'paid_leave' || rec.status === 'unpaid_leave';
                const isPresent = rec.status === 'present';

                return (
                  <div
                    key={rec.id}
                    className={`p-3 rounded-2xl border transition flex items-center justify-between gap-3 shadow-sm ${
                      isPresent
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-500/30'
                        : isLeave
                        ? 'bg-sky-50/70 dark:bg-sky-950/20 border-sky-200 dark:border-sky-500/30'
                        : isAbsent
                        ? 'bg-rose-50/70 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30'
                        : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      
                      {/* Icon */}
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                        isPresent ? 'bg-emerald-500 text-slate-950' :
                        isLeave ? 'bg-sky-500 text-slate-950' :
                        isAbsent ? 'bg-rose-500 text-white' :
                        'bg-amber-500 text-slate-950'
                      }`}>
                        {isPresent ? <Check className="w-5 h-5 stroke-[3]" /> :
                         isLeave ? <Coffee className="w-5 h-5" /> :
                         isAbsent ? <X className="w-5 h-5 stroke-[3]" /> :
                         <Clock className="w-5 h-5" />}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm font-mono">
                            {formatArabicDate(rec.date, true)}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${info.badgeClass}`}>
                            {info.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {worksite && (
                            <span className="flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                              <span className="truncate max-w-[120px]">{worksite.name}</span>
                            </span>
                          )}
                          {rec.notes ? (
                            <span className="text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-slate-900/80 px-2 py-0.5 rounded-md border border-amber-200 dark:border-slate-700/60">
                              ملاحظة: {rec.notes}
                            </span>
                          ) : isAbsent ? (
                            <span className="text-rose-600 dark:text-rose-400/80 text-[10px]">
                              غياب بدون تبرير مسبق
                            </span>
                          ) : null}
                        </div>
                      </div>

                    </div>

                    {/* Quick Inline Status Toggle or Delete */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      
                      <div className="text-left font-mono">
                        <span className={`text-xs sm:text-sm font-bold block ${
                          isPresent ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                        }`}>
                          {formatDZD((rec.dailyWageSnapshot || activeWorker?.dailyWage || 0) * info.days)}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {isPresent ? 'مكتسب' : 'مخصوم'}
                        </span>
                      </div>

                      {/* Quick toggle to switch status */}
                      <button
                        onClick={() => {
                          const nextStatus: AttendanceStatus = isPresent ? 'absent' : 'present';
                          setAttendanceRecord({
                            workerId: rec.workerId,
                            worksiteId: rec.worksiteId,
                            date: rec.date,
                            status: nextStatus,
                            notes: rec.notes,
                          });
                        }}
                        className={`p-1.5 rounded-xl border text-[11px] font-bold transition active:scale-95 flex items-center gap-1 ${
                          isPresent
                            ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                            : 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25'
                        }`}
                        title={isPresent ? 'تغيير إلى غائب' : 'تغيير إلى حاضر'}
                      >
                        {isPresent ? (
                          <>
                            <X className="w-3 h-3" />
                            <span className="hidden sm:inline">تحويل لغائب</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-3 h-3" />
                            <span className="hidden sm:inline">تحويل لحاضر</span>
                          </>
                        )}
                      </button>

                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

    </div>
  );
};
