import React, { useMemo } from 'react';
import { 
  Users, 
  FolderKanban, 
  Receipt, 
  HardHat, 
  ArrowLeft, 
  Cloud, 
  RefreshCw,
  Sparkles,
  ChevronLeft
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatDZD, getTodayDateString } from '../../utils/formatters';

interface Props {
  onNavigateTab: (tab: any) => void;
  onOpenAddWorker?: () => void;
  onOpenAddAdvance?: () => void;
  onOpenAddExpense?: () => void;
  onOpenAddOvertime?: () => void;
  onOpenAddPaymentForWorker?: (workerId: string, type: 'advance' | 'wage_payment') => void;
  onOpenAddOvertimeForWorker?: (workerId: string) => void;
  onEditPayment?: (payment: any) => void;
}

export const DashboardView: React.FC<Props> = ({ onNavigateTab }) => {
  const { 
    db, 
    selectedWorksiteId, 
    currentUser, 
    syncEmail, 
    syncStatus, 
    syncErrorMessage,
    isCloudDataLoading,
    manualSyncToCloud 
  } = useApp();

  const todayStr = getTodayDateString();
  const currentMonthStr = todayStr.substring(0, 7);

  // Safe arrays
  const safeWorkers = db?.workers || [];
  const safeExpenses = db?.expenses || [];
  const safeFiles = db?.files || [];
  const safeAttendance = db?.attendance || [];

  // Quick stats for badges
  const presentTodayCount = useMemo(() => {
    return safeAttendance.filter(a => {
      if (a.date !== todayStr) return false;
      if (selectedWorksiteId !== 'all' && a.worksiteId !== selectedWorksiteId) return false;
      return a.status === 'present' || a.status === 'half_day';
    }).length;
  }, [safeAttendance, todayStr, selectedWorksiteId]);

  const { todayExpensesTotal, monthExpensesTotal } = useMemo(() => {
    let today = 0;
    let month = 0;
    for (const exp of safeExpenses) {
      if (selectedWorksiteId !== 'all' && exp.worksiteId !== selectedWorksiteId) continue;
      const amt = exp.amount || 0;
      if (exp.date === todayStr) today += amt;
      if (exp.date && exp.date.startsWith(currentMonthStr)) month += amt;
    }
    return { todayExpensesTotal: today, monthExpensesTotal: month };
  }, [safeExpenses, selectedWorksiteId, todayStr, currentMonthStr]);

  return (
    <div 
      className="min-h-[calc(100vh-10rem)] flex flex-col justify-center items-center py-4 px-2 sm:px-4 animate-in fade-in zoom-in-95 duration-300 select-none"
      dir="rtl"
    >
      <div className="w-full max-w-xl mx-auto space-y-4">
        
        {/* Subtle Live Sync Indicator */}
        <div className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl border shadow-sm dark:shadow-none text-[11px] ${
          syncStatus === 'error'
            ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200'
            : syncStatus === 'offline'
              ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-200'
              : 'bg-white dark:bg-slate-900/80 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
        }`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${
              isCloudDataLoading || syncStatus === 'syncing' ? 'bg-amber-400 animate-ping' :
              syncStatus === 'offline' ? 'bg-amber-500' :
              syncStatus === 'error' ? 'bg-rose-500 animate-pulse' :
              'bg-emerald-500 dark:bg-emerald-400 animate-pulse'
            }`}></span>
            <span className="break-words leading-relaxed">
              {isCloudDataLoading ? (
                <strong className="text-amber-600 dark:text-amber-300">جاري تحميل البيانات من السحابة...</strong>
              ) : syncStatus === 'error' ? (
                <strong className="text-rose-700 dark:text-rose-300">
                  توقفت المزامنة: {syncErrorMessage || 'تعذر الاتصال بالسحابة'}
                </strong>
              ) : syncStatus === 'offline' ? (
                <strong className="text-amber-800 dark:text-amber-300">
                  غير متصل — التعديلات محفوظة محلياً
                </strong>
              ) : syncStatus === 'syncing' ? (
                <strong className="text-amber-600 dark:text-amber-300">جاري المزامنة السحابية...</strong>
              ) : (
                <>
                  مزامنة سحابية نشطة: <strong className="text-slate-800 dark:text-slate-200 font-mono">{syncEmail || currentUser?.email || 'الحساب المعتمد'}</strong>
                </>
              )}
            </span>
          </div>

          <button
            type="button"
            onClick={() => manualSyncToCloud()}
            disabled={syncStatus === 'syncing'}
            className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg border transition active:scale-95 flex-shrink-0 disabled:opacity-50 ${
              syncStatus === 'error'
                ? 'text-rose-700 dark:text-rose-200 bg-rose-100 dark:bg-rose-500/20 border-rose-300 dark:border-rose-500/40'
                : syncStatus === 'offline'
                  ? 'text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-500/20 border-amber-300 dark:border-amber-500/40'
                  : 'text-emerald-700 dark:text-emerald-400 hover:text-emerald-600 dark:hover:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20'
            }`}
            title="تحديث ومزامنة فورية"
          >
            <RefreshCw className={`w-3 h-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{syncStatus === 'error' || syncStatus === 'offline' ? 'إعادة المحاولة' : 'تحديث'}</span>
          </button>
        </div>

        {/* Central Welcome Greeting */}
        <div className="text-center pt-1 pb-1">
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center justify-center gap-2">
            <span>مرحباً بك في</span>
            <span className="text-amber-500 dark:text-amber-400 font-mono">MKFIBER</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            اختر أحد الأقسام الرئيسية للبدء في إدارة وتتبع المشروع
          </p>
        </div>

        {/* ========================================================================= */}
        {/* 3 PRIMARY CARDS CENTERED IN THE MIDDLE (البطاقات الرئيسية الثلاث في الوسط) */}
        {/* ========================================================================= */}
        <div className="space-y-3.5">
          
          {/* ================= CARD 1: تنظيم العمال 👷 ================= */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigateTab('workers')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigateTab('workers'); }}
            className="w-full bg-white hover:bg-amber-50/40 dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800/90 dark:to-slate-900 dark:hover:from-amber-950/30 dark:hover:via-slate-800 dark:hover:to-slate-900 border-2 border-amber-400/70 dark:border-amber-500/50 hover:border-amber-500 dark:hover:border-amber-400 rounded-3xl p-5 sm:p-6 shadow-md shadow-slate-200/70 dark:shadow-2xl hover:shadow-amber-500/15 transition-all duration-200 cursor-pointer group active:scale-[0.98] text-right relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl pointer-events-none group-hover:bg-amber-500/20 transition duration-300" />
            
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-amber-400 via-amber-500 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/25 ring-2 ring-amber-400/40 flex-shrink-0 group-hover:scale-105 transition duration-200">
                  <HardHat className="w-8 h-8 stroke-[2.3]" />
                </div>
                
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-300 transition">
                      تنظيم العمال 👷
                    </h2>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30 font-mono">
                      {safeWorkers.length} عامل
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">
                    الحضور والغياب، الأجور اليومية والشهرية، الساعات الإضافية، التسبيقات، المستحقات وكشف الحساب.
                  </p>

                  <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                      ✓ حضور اليوم: {presentTodayCount}
                    </span>
                    <span>•</span>
                    <span className="text-amber-700 dark:text-amber-300/90 font-medium">
                      كشوفات مفصلة ووصولات دفع
                    </span>
                  </div>
                </div>
              </div>

              {/* Navigation Action Arrow */}
              <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-slate-800 border border-amber-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0 group-hover:bg-amber-400 group-hover:text-slate-950 group-hover:border-amber-400 transition shadow-sm dark:shadow-md">
                <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
              </div>
            </div>
          </div>

          {/* ================= CARD 2: تنظيم الملفات 📁 ================= */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigateTab('files')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigateTab('files'); }}
            className="w-full bg-white hover:bg-sky-50/40 dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800/90 dark:to-slate-900 dark:hover:from-sky-950/30 dark:hover:via-slate-800 dark:hover:to-slate-900 border-2 border-sky-400/70 dark:border-sky-500/50 hover:border-sky-500 dark:hover:border-sky-400 rounded-3xl p-5 sm:p-6 shadow-md shadow-slate-200/70 dark:shadow-2xl hover:shadow-sky-500/15 transition-all duration-200 cursor-pointer group active:scale-[0.98] text-right relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 w-32 h-32 bg-sky-500/10 rounded-full blur-2xl pointer-events-none group-hover:bg-sky-500/20 transition duration-300" />
            
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-sky-400 via-sky-500 to-sky-600 text-white dark:text-slate-950 flex items-center justify-center font-black shadow-lg shadow-sky-500/25 ring-2 ring-sky-400/40 flex-shrink-0 group-hover:scale-105 transition duration-200">
                  <FolderKanban className="w-8 h-8 stroke-[2.3]" />
                </div>
                
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-300 transition">
                      تنظيم الملفات 📁
                    </h2>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-400/15 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-400/30 font-mono">
                      {safeFiles.length} وثيقة
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">
                    ملفات الورشات والشونطيات، العقود والاتفاقيات، الفواتير، والوثائق الإدارية (صور وPDF).
                  </p>

                  <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                    <span className="text-sky-600 dark:text-sky-300 font-bold">
                      ✓ توثيق سحابي آمن
                    </span>
                    <span>•</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      معاينة وتحميل مباشر
                    </span>
                  </div>
                </div>
              </div>

              {/* Navigation Action Arrow */}
              <div className="w-10 h-10 rounded-2xl bg-sky-50 dark:bg-slate-800 border border-sky-200 dark:border-slate-700 text-sky-600 dark:text-sky-400 flex items-center justify-center flex-shrink-0 group-hover:bg-sky-500 dark:group-hover:bg-sky-400 group-hover:text-white dark:group-hover:text-slate-950 group-hover:border-sky-500 dark:group-hover:border-sky-400 transition shadow-sm dark:shadow-md">
                <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
              </div>
            </div>
          </div>

          {/* ================= CARD 3: تنظيم المصاريف 💰 ================= */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => onNavigateTab('expenses')}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigateTab('expenses'); }}
            className="w-full bg-white hover:bg-rose-50/40 dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800/90 dark:to-slate-900 dark:hover:from-rose-950/30 dark:hover:via-slate-800 dark:hover:to-slate-900 border-2 border-rose-400/70 dark:border-rose-500/50 hover:border-rose-500 dark:hover:border-rose-400 rounded-3xl p-5 sm:p-6 shadow-md shadow-slate-200/70 dark:shadow-2xl hover:shadow-rose-500/15 transition-all duration-200 cursor-pointer group active:scale-[0.98] text-right relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 w-32 h-32 bg-rose-500/10 rounded-full blur-2xl pointer-events-none group-hover:bg-rose-500/20 transition duration-300" />
            
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-rose-500 via-rose-600 to-rose-700 text-white flex items-center justify-center font-black shadow-lg shadow-rose-600/25 ring-2 ring-rose-400/40 flex-shrink-0 group-hover:scale-105 transition duration-200">
                  <Receipt className="w-8 h-8 stroke-[2.3]" />
                </div>
                
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white group-hover:text-rose-600 dark:group-hover:text-rose-300 transition">
                      تنظيم المصاريف 💰
                    </h2>
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-400/15 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-400/30 font-mono">
                      {safeExpenses.length} مصروف
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">
                    تسجيل وتتبع مصاريف الورشات بالدينار (وقود، نقل، معدات، أجور، صيانة، أخرى) ومجموع التكاليف.
                  </p>

                  <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                    <span className="text-rose-600 dark:text-rose-400 font-bold">
                      ✓ اليوم: {formatDZD(todayExpensesTotal)}
                    </span>
                    <span>•</span>
                    <span className="text-slate-500 dark:text-slate-400 font-mono">
                      الشهر: {formatDZD(monthExpensesTotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Navigation Action Arrow */}
              <div className="w-10 h-10 rounded-2xl bg-rose-50 dark:bg-slate-800 border border-rose-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0 group-hover:bg-rose-600 group-hover:text-white group-hover:border-rose-600 transition shadow-sm dark:shadow-md">
                <ChevronLeft className="w-5 h-5 stroke-[2.5]" />
              </div>
            </div>
          </div>

        </div>

        {/* Bottom Helpful Tip */}
        <p className="text-[11px] text-slate-500 text-center pt-2">
          💡 يمكنك أيضاً التنقل السريع بين الأقسام والإعدادات عبر شريط القائمة السفلي في أي وقت.
        </p>

      </div>
    </div>
  );
};
