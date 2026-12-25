import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Calendar,
  Clock,
  FileDown,
  Sparkles,
  Building2,
  Paperclip,
  Image as ImageIcon,
  FileText,
  RefreshCw,
  Edit3,
  Trash2,
  ArrowUpDown,
  Lock,
  Unlock,
  Archive,
  CheckCircle2,
  CalendarDays,
  ChevronUp,
  ChevronDown,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { JournalEntry, JournalEventType, JournalReportPeriod, Worksite } from '../../types';
import {
  compareJournalEntriesAsc,
  compareJournalEntriesDesc,
  computeProjectJournalStats,
  getCurrentLocalDateString,
  getEntryDisplayText,
  getJournalEventMeta,
  getProjectDayNumber,
  JOURNAL_EVENT_TYPES,
} from '../../utils/journalHelpers';
import { formatArabicDate, getWorksiteStatusInfo } from '../../utils/formatters';
import { resolveJournalAttachmentUrl } from '../../lib/journalSync';
import { JournalEntryModal } from './JournalEntryModal';
import { JournalDetailModal } from './JournalDetailModal';
import { JournalReportModal } from './JournalReportModal';
import { JournalAIChatModal } from './JournalAIChatModal';
import { WorksiteJournalCalendar } from './WorksiteJournalCalendar';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

interface Props {
  initialWorksiteId?: string;
}

export const WorksiteJournalView: React.FC<Props> = ({ initialWorksiteId }) => {
  const {
    currentUser,
    db,
    selectedWorksiteId,
    setSelectedWorksiteId,
    journalEntries,
    journalSyncStatus,
    deleteJournalEntry,
    retryJournalSync,
    updateWorksite,
    showToast,
  } = useApp();

  const safeWorksites = db?.worksites || [];

  // Strict worksite scoping: each worksite has its own independent journal
  const [activeWorksiteId, setActiveWorksiteId] = useState<string>(() => {
    if (initialWorksiteId && initialWorksiteId !== 'all') return initialWorksiteId;
    if (selectedWorksiteId && selectedWorksiteId !== 'all') return selectedWorksiteId;
    return safeWorksites[0]?.id || '';
  });

  // Keep synced when user switches global header worksite or opens directly from a worksite card
  useEffect(() => {
    if (initialWorksiteId && initialWorksiteId !== 'all') {
      setActiveWorksiteId(initialWorksiteId);
    }
  }, [initialWorksiteId]);

  useEffect(() => {
    if (selectedWorksiteId && selectedWorksiteId !== 'all') {
      setActiveWorksiteId(selectedWorksiteId);
    } else if (!activeWorksiteId && safeWorksites.length > 0) {
      setActiveWorksiteId(safeWorksites[0].id);
    }
  }, [selectedWorksiteId, safeWorksites, activeWorksiteId]);

  const activeWorksite: Worksite | undefined = useMemo(
    () => safeWorksites.find((w) => w.id === activeWorksiteId) || safeWorksites[0],
    [safeWorksites, activeWorksiteId]
  );

  // Filters, chronological ordering (default: Day 1 -> Last day) & calendar panel
  const [searchQuery, setSearchQuery] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState<'all' | JournalEventType>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [showCalendar, setShowCalendar] = useState(true);

  // Modals
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(undefined);
  const [entryToEdit, setEntryToEdit] = useState<JournalEntry | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<JournalEntry | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<JournalEntry | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportInitialPeriod, setReportInitialPeriod] = useState<JournalReportPeriod>('daily');
  const [isAIChatOpen, setIsAIChatOpen] = useState(false);

  // Close / Archive Project Confirmation Modal
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [closeDateInput, setCloseDateInput] = useState(getCurrentLocalDateString());

  // Inline thumbnail cache for timeline cards
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({});

  // Clear per-worksite date filter when changing active worksite
  useEffect(() => {
    setDateFilter('');
  }, [activeWorksite?.id]);

  // Strictly scoped entries for ONLY the active worksite
  const worksiteEntries = useMemo(() => {
    if (!activeWorksite) return [];
    const comparator = sortOrder === 'asc' ? compareJournalEntriesAsc : compareJournalEntriesDesc;
    return journalEntries
      .filter((e) => e.worksiteId === activeWorksite.id)
      .sort(comparator);
  }, [journalEntries, activeWorksite, sortOrder]);

  // Project progress summary from Day 1 to closure or today
  const projectStats = useMemo(() => {
    if (!activeWorksite) return null;
    return computeProjectJournalStats(activeWorksite, worksiteEntries);
  }, [activeWorksite, worksiteEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return worksiteEntries.filter((entry) => {
      if (eventTypeFilter !== 'all' && entry.eventType !== eventTypeFilter) {
        return false;
      }
      if (dateFilter && entry.date !== dateFilter) {
        return false;
      }
      if (q) {
        const hay = [
          entry.title,
          entry.summary,
          entry.description,
          entry.arabicText || '',
          entry.frenchText || '',
          entry.observations || '',
          entry.rawInputText || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [worksiteEntries, eventTypeFilter, dateFilter, searchQuery]);

  // Owner & open/archive edit permission check
  const canModifyEntry = (entry: JournalEntry): boolean => {
    if (!projectStats || projectStats.isClosed) return false;
    if (entry.userId && currentUser?.uid && entry.userId !== currentUser.uid) {
      return false;
    }
    return true;
  };

  // Preload up to 2 thumbnails per visible timeline card smoothly
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const entry of filteredEntries.slice(0, 20)) {
        const images = (entry.attachments || []).filter((a) => a.fileType === 'image').slice(0, 2);
        for (const img of images) {
          if (thumbMap[img.id]) continue;
          const url = await resolveJournalAttachmentUrl(img);
          if (url && !cancelled) {
            setThumbMap((prev) => (prev[img.id] ? prev : { ...prev, [img.id]: url }));
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [filteredEntries, thumbMap]);

  if (!activeWorksite || !projectStats) {
    return (
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-3"
        dir="rtl"
      >
        <Building2 className="w-10 h-10 text-amber-500 mx-auto" />
        <h3 className="text-base font-black text-slate-900 dark:text-white">
          لا توجد ورشات مضافة بعد
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
          يمتلك كل مشروع أو ورشة دفتر يومية مستقلاً يبدأ من تاريخ بداية الأشغال. أضف أول ورشة من قسم الورشات أو مشاريع الـ ODS للبدء.
        </p>
      </div>
    );
  }

  const wsStatusInfo = getWorksiteStatusInfo(activeWorksite.status);

  const openNewEntryModal = (preselectedDate?: string) => {
    if (projectStats.isClosed) {
      showToast('هذا الدفتر مغلق في الأرشيف. أعد فتح الدفتر أولاً لإضافة تسجيل جديد.', 'info');
      return;
    }
    setEntryToEdit(null);
    setModalDefaultDate(preselectedDate);
    setIsEntryModalOpen(true);
  };

  const handleConfirmCloseProject = () => {
    const resolvedEnd = closeDateInput || getCurrentLocalDateString();
    if (projectStats.projectStartDate && resolvedEnd < projectStats.projectStartDate) {
      showToast('تاريخ نهاية المشروع يجب أن يكون مساوياً أو بعد تاريخ البداية', 'error');
      return;
    }
    updateWorksite(activeWorksite.id, {
      status: 'completed',
      endDate: resolvedEnd,
    });
    setIsCloseModalOpen(false);
    showToast('تم إغلاق دفتر يومية الورشة وحفظ جميع تسجيلاته في الأرشيف بنجاح', 'success');
  };

  const handleReopenProject = () => {
    updateWorksite(activeWorksite.id, {
      status: 'active',
      endDate: '',
    });
    showToast('تمت إعادة فتح دفتر يومية الورشة مع الحفاظ على كامل السجل السابق', 'success');
  };

  return (
    <div className="space-y-4 pb-24 text-right" dir="rtl">
      {/* Worksite Selector & Journal Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center flex-shrink-0 shadow-md shadow-amber-500/20">
              <BookOpen className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                  دفتر يومية الورشة (Journal de Chantier)
                </h2>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${wsStatusInfo.badgeClass}`}>
                  {projectStats.isClosed ? 'مغلق في الأرشيف' : wsStatusInfo.label}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {activeWorksite.name} · {projectStats.totalEventsCount} تسجيل محفوظ منذ البداية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {journalSyncStatus !== 'synced' && (
              <button
                type="button"
                onClick={retryJournalSync}
                className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
                  journalSyncStatus === 'error'
                    ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                    : 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-300'
                }`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${journalSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                <span>
                  {journalSyncStatus === 'syncing'
                    ? 'مزامنة...'
                    : journalSyncStatus === 'offline'
                    ? 'بانتظار الشبكة'
                    : 'إعادة المزامنة'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsAIChatOpen(true)}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>مساعد الذكاء</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReportInitialPeriod(projectStats.isClosed ? 'full_project' : 'daily');
                setIsReportModalOpen(true);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>{projectStats.isClosed ? 'التقرير النهائي PDF' : 'تقارير PDF'}</span>
            </button>

            {!projectStats.isClosed && (
              <button
                type="button"
                onClick={() => openNewEntryModal(dateFilter || undefined)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-md shadow-amber-500/20 active:scale-98 transition cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.8]" />
                <span>إضافة تسجيل</span>
              </button>
            )}
          </div>
        </div>

        {/* Dedicated Worksite Switcher & Lifecycle Actions */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Building2 className="w-4 h-4 text-amber-500 flex-shrink-0" />
            <label className="text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
              الورشة:
            </label>
            <select
              value={activeWorksite.id}
              onChange={(e) => {
                const nextId = e.target.value;
                setActiveWorksiteId(nextId);
                setSelectedWorksiteId(nextId);
              }}
              className="flex-1 min-h-[42px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-slate-900 dark:text-white font-bold focus:outline-none focus:border-amber-500"
            >
              {safeWorksites.map((ws) => {
                const count = journalEntries.filter((je) => je.worksiteId === ws.id).length;
                const closedLabel =
                  ws.status === 'completed' || ws.status === 'archived' || ws.endDate
                    ? ' · أرشيف مغلق'
                    : '';
                return (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} ({count}{closedLabel})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setReportInitialPeriod('full_project');
                setIsReportModalOpen(true);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-500" />
              <span>التقرير الشامل للمشروع</span>
            </button>

            {projectStats.isClosed ? (
              <button
                type="button"
                onClick={handleReopenProject}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>إعادة فتح الدفتر</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCloseDateInput(getCurrentLocalDateString());
                  setIsCloseModalOpen(true);
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400 dark:text-amber-600" />
                <span>إنهاء المشروع وإغلاق الدفتر</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Closed / Archive Banner (Never deletes old entries) */}
      {projectStats.isClosed && (
        <div className="bg-slate-900 dark:bg-slate-900 border border-slate-700 text-slate-100 rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center flex-shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white">
                هذا الدفتر محفوظ في أرشيف المشاريع المنتهية
              </h3>
              <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                تاريخ نهاية الأشغال المسجل:{' '}
                <span className="font-mono font-bold text-amber-300">
                  {projectStats.projectEndDate || 'مكتمل'}
                </span>
                {' · '}جميع التسجيلات والصور السابقة ({projectStats.totalEventsCount}) محفوظة بشكل دائم ويمكن تصفحها أو تصديرها في أي وقت.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setReportInitialPeriod('full_project');
              setIsReportModalOpen(true);
            }}
            className="min-h-[42px] px-4 py-2 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 flex-shrink-0 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>تصدير التقرير النهائي الشامل (PDF)</span>
          </button>
        </div>
      )}

      {/* Project Progress Summary (ملخص تقدم المشروع) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              ملخص تقدم المشروع منذ البداية
            </h3>
          </div>
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {projectStats.isClosed
              ? `مغلق (${projectStats.projectStartDate} → ${projectStats.projectEndDate || projectStats.lastLoggedDate || '—'})`
              : `مفتوح من ${projectStats.projectStartDate} حتى اليوم`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
              تاريخ بداية المشروع
            </div>
            <div className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {projectStats.projectStartDate}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
              تاريخ آخر يوم مسجل
            </div>
            <div className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
              {projectStats.lastLoggedDate || '—'}
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
              إجمالي أيام المشروع
            </div>
            <div className="text-base font-black font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
              {projectStats.totalProjectDays} <span className="text-xs font-bold">يوم</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30">
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold">
              أيام العمل المسجلة
            </div>
            <div className="text-base font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              {projectStats.workedDaysCount} <span className="text-xs font-bold">يوم</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30">
            <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold">
              عدد أيام التوقف
            </div>
            <div className="text-base font-black font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-1">
              {projectStats.stoppedDaysCount} <span className="text-xs font-bold">يوم</span>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-sky-50/70 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30">
            <div className="text-[11px] text-sky-700 dark:text-sky-300 font-bold">
              إجمالي الأحداث المسجلة
            </div>
            <div className="text-base font-black font-mono tabular-nums text-sky-700 dark:text-sky-300 mt-1">
              {projectStats.totalEventsCount} <span className="text-xs font-bold">حدث</span>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Worksite Chronological Calendar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => setShowCalendar((prev) => !prev)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 hover:border-amber-400 transition cursor-pointer"
          >
            <CalendarDays className="w-4 h-4 text-amber-500" />
            <span>{showCalendar ? 'إخفاء التقويم الزمني للورشة' : 'إظهار التقويم الزمني للورشة'}</span>
            {showCalendar ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {projectStats.unloggedDaysCount > 0 && (
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              أيام بدون تسجيل: {projectStats.unloggedDaysCount}
            </span>
          )}
        </div>

        {showCalendar && (
          <WorksiteJournalCalendar
            projectStartDate={projectStats.projectStartDate}
            projectEndDate={projectStats.projectEndDate}
            lastLoggedDate={projectStats.lastLoggedDate}
            entries={worksiteEntries}
            selectedDate={dateFilter}
            canEdit={!projectStats.isClosed}
            isClosed={projectStats.isClosed}
            onSelectDate={(ymd) => setDateFilter(ymd)}
            onAddEntryForDate={(ymd) => openNewEntryModal(ymd)}
          />
        )}
      </div>

      {/* Search, Filters & Chronological Order Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-sm space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="relative sm:col-span-4">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالكلمات المفتاحية..."
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3.5 py-2 pl-9 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="sm:col-span-3">
            <select
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value as 'all' | JournalEventType)}
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            >
              <option value="all">جميع أنواع الأحداث</option>
              {JOURNAL_EVENT_TYPES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.labelAr}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3 flex items-center gap-1.5">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
                title="عرض كل التواريخ"
              >
                الكل
              </button>
            )}
          </div>

          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              className="w-full min-h-[44px] px-3 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-500/15 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5 transition cursor-pointer"
              title="تبديل التسلسل الزمني"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
              <span>{sortOrder === 'asc' ? 'من اليوم 1' : 'الأحدث أولاً'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Timeline Feed */}
      {filteredEntries.length === 0 ? (
        <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <BookOpen className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {worksiteEntries.length === 0
                ? `دفتر يومية "${activeWorksite.name}" جاهز للتسجيل`
                : dateFilter
                ? `لا توجد تسجيلات مسجلة بتاريخ ${dateFilter}`
                : 'لا توجد تسجيلات مطابقة للبحث أو التصفية'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
              سجّل أحداث الورشة بالكتابة اليدوية أو التسجيل الصوتي بالدارجة أو العربية أو الفرنسية مع إمكانية الإضافة لأي يوم سابق.
            </p>
          </div>
          {!projectStats.isClosed && (
            <button
              type="button"
              onClick={() => openNewEntryModal(dateFilter || undefined)}
              className="min-h-[46px] px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-md inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.8]" />
              <span>
                {dateFilter
                  ? `إضافة تسجيل بتاريخ ${dateFilter}`
                  : 'إضافة أول تسجيل في هذه الورشة'}
              </span>
            </button>
          )}
        </div>
      ) : (
        <div className="relative pr-5 sm:pr-6 space-y-3.5 before:content-[''] before:absolute before:top-3 before:bottom-3 before:right-2 sm:before:right-2.5 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
          {filteredEntries.map((entry) => {
            const meta = getJournalEventMeta(entry.eventType);
            const displaySummary = entry.summary || getEntryDisplayText(entry);
            const imageAttachments = (entry.attachments || []).filter((a) => a.fileType === 'image');
            const otherCount = (entry.attachments || []).length - imageAttachments.length;
            const dayNum = getProjectDayNumber(projectStats.projectStartDate, entry.date);
            const editable = canModifyEntry(entry);

            return (
              <div key={entry.id} className="relative">
                {/* Timeline dot */}
                <span
                  className={`absolute -right-[17px] sm:-right-[21px] top-5 w-3.5 h-3.5 rounded-full ring-4 ring-slate-50 dark:ring-slate-950 ${meta.dotColorClass}`}
                />

                <div
                  onClick={() => setSelectedEntry(entry)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500/50 rounded-3xl p-4 shadow-sm transition cursor-pointer space-y-2.5"
                >
                  {/* Top metadata line (clean unboxed separation) */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {dayNum !== null && (
                          <>
                            <span className="text-amber-600 dark:text-amber-400 font-black font-mono tabular-nums">
                              اليوم {dayNum}
                            </span>
                            <span>·</span>
                          </>
                        )}
                        <span className={meta.accentTextClass}>{meta.labelAr}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums flex items-center gap-1 text-slate-700 dark:text-slate-300">
                          <Calendar className="w-3 h-3 text-amber-500" />
                          {entry.date}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums flex items-center gap-1 text-slate-700 dark:text-slate-300">
                          <Clock className="w-3 h-3 text-sky-500" />
                          {entry.time}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
                        {entry.title}
                      </h3>
                    </div>

                    {editable ? (
                      <div
                        className="flex items-center gap-1 flex-shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEntryToEdit(entry);
                            setModalDefaultDate(undefined);
                            setIsEntryModalOpen(true);
                          }}
                          className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-slate-600 dark:text-slate-300 flex items-center justify-center transition cursor-pointer"
                          title="تعديل"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEntryToDelete(entry)}
                          className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 flex items-center justify-center transition cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span
                        className="min-h-[32px] min-w-[32px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center flex-shrink-0"
                        title="السجل محفوظ في الأرشيف المغلق"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>

                  {/* Summary */}
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                    {displaySummary}
                  </p>

                  {/* Footer: Date label & Attachment previews */}
                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {formatArabicDate(entry.date, false)}
                    </span>

                    {(imageAttachments.length > 0 || otherCount > 0) && (
                      <div className="flex items-center gap-2">
                        {imageAttachments.slice(0, 3).map((att) => {
                          const src = thumbMap[att.id] || att.dataUrl || att.downloadUrl;
                          return src ? (
                            <img
                              key={att.id}
                              src={src}
                              alt={att.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <span
                              key={att.id}
                              className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
                            >
                              <ImageIcon className="w-4 h-4" />
                            </span>
                          );
                        })}
                        {(imageAttachments.length > 3 || otherCount > 0) && (
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                            <Paperclip className="w-3.5 h-3.5 text-sky-500" />
                            {otherCount > 0 ? (
                              <span className="flex items-center gap-1">
                                <FileText className="w-3 h-3" />
                                {(entry.attachments || []).length}
                              </span>
                            ) : (
                              <span>+{imageAttachments.length - 3}</span>
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      <JournalEntryModal
        isOpen={isEntryModalOpen}
        worksite={activeWorksite}
        entryToEdit={entryToEdit}
        defaultDate={modalDefaultDate}
        onClose={() => {
          setIsEntryModalOpen(false);
          setEntryToEdit(null);
          setModalDefaultDate(undefined);
        }}
      />

      {/* Detail Inspector Modal */}
      <JournalDetailModal
        entry={selectedEntry}
        worksite={activeWorksite}
        dayNumber={
          selectedEntry
            ? getProjectDayNumber(projectStats.projectStartDate, selectedEntry.date)
            : null
        }
        canModify={selectedEntry ? canModifyEntry(selectedEntry) : false}
        isClosed={projectStats.isClosed}
        onClose={() => setSelectedEntry(null)}
        onEdit={(entry) => {
          setSelectedEntry(null);
          setEntryToEdit(entry);
          setModalDefaultDate(undefined);
          setIsEntryModalOpen(true);
        }}
        onDelete={(entry) => {
          setSelectedEntry(null);
          setEntryToDelete(entry);
        }}
      />

      {/* Report Export Modal */}
      <JournalReportModal
        isOpen={isReportModalOpen}
        worksite={activeWorksite}
        entries={journalEntries}
        initialPeriod={reportInitialPeriod}
        onClose={() => setIsReportModalOpen(false)}
      />

      {/* AI Q&A Assistant Modal */}
      <JournalAIChatModal
        isOpen={isAIChatOpen}
        worksite={activeWorksite}
        entries={journalEntries}
        onClose={() => setIsAIChatOpen(false)}
        onSelectEntry={(refEntry) => {
          setIsAIChatOpen(false);
          setSelectedEntry(refEntry);
        }}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!entryToDelete}
        title="تأكيد حذف تسجيل اليومية"
        message="هل أنت متأكد من رغبتك في حذف هذا التسجيل ومرفقاته من دفتر يومية الورشة؟"
        itemDetails={
          entryToDelete ? `${entryToDelete.date} · ${entryToDelete.title}` : undefined
        }
        confirmLabel="نعم، حذف التسجيل"
        onConfirm={() => {
          if (entryToDelete) {
            deleteJournalEntry(entryToDelete.id);
            setEntryToDelete(null);
          }
        }}
        onClose={() => setEntryToDelete(null)}
      />

      {/* Close & Archive Project Confirmation Modal */}
      {isCloseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
          dir="rtl"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">
                    إنهاء المشروع وإغلاق الدفتر
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeWorksite.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCloseModalOpen(false)}
                className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
              لن يتم حذف أي تسجيل أو صورة من هذا الدفتر عند إغلاقه؛ سيبقى السجل الكامل ({projectStats.totalEventsCount} حدثاً) محفوظاً في الأرشيف ويمكنك استخراج التقرير النهائي PDF في أي وقت.
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                تاريخ نهاية الأشغال الفعلي *
              </label>
              <input
                type="date"
                value={closeDateInput}
                min={projectStats.projectStartDate}
                onChange={(e) => setCloseDateInput(e.target.value)}
                className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-2xl px-3.5 py-2 font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmCloseProject}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-2xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-black text-xs transition cursor-pointer"
              >
                تأكيد إغلاق الدفتر وحفظه في الأرشيف
              </button>
              <button
                type="button"
                onClick={() => setIsCloseModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
