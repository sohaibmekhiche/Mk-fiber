import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Filter, 
  Calendar, 
  Clock, 
  AlertTriangle, 
  AlertCircle, 
  CheckCircle2, 
  Building2, 
  FileText, 
  ShieldAlert, 
  Receipt, 
  Coins, 
  ChevronLeft, 
  Layers, 
  Eye, 
  Edit3, 
  Trash2, 
  Sparkles,
  ArrowRight,
  Bell,
  BellRing,
  Percent,
  Timer,
  ArrowUpDown
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ODSProject, ODSStage, ODSProjectAttachedDoc, ODSProjectType } from '../../types';
import { 
  formatArabicDate, 
  formatShortDate, 
  formatDZD 
} from '../../utils/formatters';
import { 
  getODSDaysRemaining, 
  getODSStageInfo,
  getFranchiseDelayInfo,
  getPaymentDeadlineInfo,
  getRetenueGarantieInfo,
  getODSProjectTypeInfo,
  calculateODSFinancialSummary,
  calculateProjectStartDateFromReception,
  getProjectFinancialBreakdown,
  getRecommendedODSStage,
  compareODSProjectsOldestFirst
} from '../../utils/odsHelpers';
import { useODSNotifications } from '../../hooks/useODSNotifications';
import { BatchFixODSReceptionModal } from './BatchFixODSReceptionModal';

interface Props {
  onOpenAddODS: () => void;
  onEditODS: (project: ODSProject) => void;
  onOpenODSDetail: (project: ODSProject) => void;
  onDeleteODS: (project: ODSProject) => void;
  onPreviewDoc: (doc: ODSProjectAttachedDoc, title?: string) => void;
  onOpenProjectFinances?: () => void;
}

export const ODSProjectsList: React.FC<Props> = ({
  onOpenAddODS,
  onEditODS,
  onOpenODSDetail,
  onDeleteODS,
  onPreviewDoc,
  onOpenProjectFinances,
}) => {
  const { db, selectedWorksiteId, updateODSProject, showToast } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeStageFilter, setActiveStageFilter] = useState<string>('all');
  const [projectTypeFilter, setProjectTypeFilter] = useState<'all' | ODSProjectType>('all');
  const [sortOrder, setSortOrder] = useState<'oldest' | 'newest'>('oldest');
  const [isBatchFixOpen, setIsBatchFixOpen] = useState(false);

  // Phone push notifications hook
  const { isSupported, isGranted, enableNotifications } = useODSNotifications();

  const safeODS = db?.odsProjects || [];
  const safeWorksites = db?.worksites || [];

  // All projects within current worksite context for comprehensive financial accounting
  const contextProjects = useMemo(() => {
    return safeODS.filter(p => {
      if (selectedWorksiteId !== 'all' && p.worksiteId && p.worksiteId !== selectedWorksiteId) {
        return false;
      }
      return true;
    });
  }, [safeODS, selectedWorksiteId]);

  // Executive Financial Accounting Summary: (المجموع، قداه خلصت، قداه مزلت نسال، مبالغ ضمان الـ 5%)
  const financialSummary = useMemo(() => {
    return calculateODSFinancialSummary(contextProjects);
  }, [contextProjects]);

  // Filtered projects for the list
  const filteredProjects = useMemo(() => {
    return safeODS.filter(project => {
      // Worksite filter
      if (selectedWorksiteId !== 'all' && project.worksiteId && project.worksiteId !== selectedWorksiteId) {
        return false;
      }

      // Project Type Filter (ODN Canalisation, ODN, Installation les abonnés)
      if (projectTypeFilter !== 'all') {
        const pType = project.projectType || 'odn_canalisation';
        if (pType !== projectTypeFilter) return false;
      }

      // Stage / Alert Filter
      if (activeStageFilter !== 'all') {
        if (activeStageFilter === 'urgent_deadline') {
          const daysInfo = getODSDaysRemaining(project.calculatedEndDate);
          if (!daysInfo.isWarning && !daysInfo.isExpired) return false;
          if (project.currentStage === 'completed_paid') return false;
        } else if (activeStageFilter === 'franchise_delayed') {
          const franchiseInfo = getFranchiseDelayInfo(project.attachementDate, project.franchiseStatus);
          if (!franchiseInfo.isWarning && !franchiseInfo.isOverdue) return false;
        } else if (activeStageFilter === 'payment_delayed') {
          const paymentInfo = getPaymentDeadlineInfo(project.finalInvoiceDate, project.paymentStatus);
          if (!paymentInfo.isWarning && !paymentInfo.isOverdue) return false;
        } else if (activeStageFilter === 'rg_matured') {
          const rgInfo = getRetenueGarantieInfo(project);
          if (!rgInfo.isMatured || rgInfo.isRecovered) return false;
        } else if (project.currentStage !== activeStageFilter) {
          return false;
        }
      }

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchODS = project.odsNumber.toLowerCase().includes(q);
        const matchBC = (project.bcNumber || '').toLowerCase().includes(q);
        const matchClient = (project.clientName || '').toLowerCase().includes(q);
        const matchTitle = (project.title || '').toLowerCase().includes(q);
        const matchNotes = (project.notes || '').toLowerCase().includes(q);
        if (!matchODS && !matchBC && !matchClient && !matchTitle && !matchNotes) {
          return false;
        }
      }

      return true;
    }).sort((a, b) =>
      sortOrder === 'oldest'
        ? compareODSProjectsOldestFirst(a, b)
        : compareODSProjectsOldestFirst(b, a)
    );
  }, [safeODS, selectedWorksiteId, projectTypeFilter, activeStageFilter, searchQuery, sortOrder]);

  // Urgent alerts calculation for all stages: ODS, Franchise (20-30 days), Payment (45 days), and 1-year 5% guarantee
  const alerts = useMemo(() => {
    const expired: ODSProject[] = [];
    const urgentSoon: ODSProject[] = [];
    const franchiseDelayed: { project: ODSProject; text: string; isOverdue: boolean }[] = [];
    const paymentOverdue: { project: ODSProject; text: string; isOverdue: boolean }[] = [];
    const rgMatured: { project: ODSProject; amount: number; daysPassed: number }[] = [];

    const orderedODS = [...safeODS].sort(compareODSProjectsOldestFirst);
    for (const p of orderedODS) {
      // 1. ODS Deadline
      if (p.currentStage === 'execution' || p.currentStage === 'attachement_proforma') {
        const days = getODSDaysRemaining(p.calculatedEndDate);
        if (days.isExpired) {
          expired.push(p);
        } else if (days.isUrgent) {
          urgentSoon.push(p);
        }
      }

      // 2. Franchise Delay (20 days to 1 month after Attachement)
      if (p.attachementDate && p.franchiseStatus !== 'received') {
        const fInfo = getFranchiseDelayInfo(p.attachementDate, p.franchiseStatus);
        if (fInfo.isWarning || fInfo.isOverdue) {
          franchiseDelayed.push({ project: p, text: fInfo.text, isOverdue: fInfo.isOverdue });
        }
      }

      // 3. Payment Deadline (45 days after Final Invoice)
      if (p.finalInvoiceDate && p.paymentStatus !== 'paid') {
        const payInfo = getPaymentDeadlineInfo(p.finalInvoiceDate, p.paymentStatus);
        if (payInfo.isWarning || payInfo.isOverdue) {
          paymentOverdue.push({ project: p, text: payInfo.text, isOverdue: payInfo.isOverdue });
        }
      }

      // 4. Retenue de Garantie (5%) 1-Year Maturity
      const rg = getRetenueGarantieInfo(p);
      if (rg.isMatured && !rg.isRecovered && rg.retenueAmount > 0) {
        rgMatured.push({ project: p, amount: rg.retenueAmount, daysPassed: rg.daysPassedSinceInvoice });
      }
    }

    return { expired, urgentSoon, franchiseDelayed, paymentOverdue, rgMatured };
  }, [safeODS]);

  const getWorksiteName = (worksiteId?: string) => {
    if (!worksiteId) return '';
    const ws = safeWorksites.find(w => w.id === worksiteId);
    return ws ? ws.name : '';
  };

  return (
    <div className="space-y-4 text-right" dir="rtl">

      {/* ========================================================================= */}
      {/* 1. EXECUTIVE FINANCIAL SUMMARY HEADER & LINK TO DEDICATED FINANCIAL VIEW */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500/40 rounded-3xl p-4 sm:p-5 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 transition">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/20 flex-shrink-0">
            <Coins className="w-6 h-6 stroke-[2.4]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                الحساب المالي لمشاريع الـ ODS
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300 font-bold">
                {financialSummary.totalProjectsCount} مشاريع
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs mt-1.5 flex-wrap font-mono">
              <span className="text-slate-600 dark:text-slate-300">
                المجموع (HT): <strong className="text-slate-900 dark:text-white font-bold">{formatDZD(financialSummary.totalBilledAmount)}</strong>
              </span>
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">•</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                خلصت: <strong>{formatDZD(financialSummary.totalPaidAmount)}</strong>
              </span>
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">•</span>
              <span className="text-rose-600 dark:text-rose-400 font-bold">
                مزلت نسال: <strong>{formatDZD(financialSummary.totalRemainingAmount)}</strong>
              </span>
              {financialSummary.pendingRetenueAmount > 0 && (
                <>
                  <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">•</span>
                  <span className="text-amber-700 dark:text-amber-300 font-bold">
                    ضمان 5% قيد الحجز: <strong>{formatDZD(financialSummary.pendingRetenueAmount)}</strong>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {onOpenProjectFinances && (
          <button
            type="button"
            onClick={onOpenProjectFinances}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs transition shadow-lg shadow-amber-400/25 active:scale-95 flex-shrink-0 cursor-pointer"
          >
            <Coins className="w-4 h-4 stroke-[2.5]" />
            <span>عرض الحساب المالي الشامل بالتفصيل</span>
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. NOTIFICATIONS & ALERTS CENTER (تنبيهات الآجال والفرونشيز والدفع والضمان) */}
      {/* ========================================================================= */}
      <div className="space-y-2.5">

        {/* Retenue de Garantie (5%) 1-Year Maturity Banner */}
        {alerts.rgMatured.length > 0 && (
          <div className="p-3.5 sm:p-4 rounded-3xl bg-gradient-to-r from-amber-50 via-amber-100/60 to-white dark:from-amber-500/20 dark:via-amber-600/10 dark:to-slate-900 border-2 border-amber-400 shadow-xl flex items-start justify-between gap-3 animate-in fade-in">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center flex-shrink-0 font-black shadow-md mt-0.5">
                <Sparkles className="w-5 h-5 animate-spin" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-200 flex items-center gap-2">
                  <span>تنبيه هام: مرّ عام كامل على ({alerts.rgMatured.length}) مشاريع! حان موعد استرداد ضمان الـ 5%</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono">
                    استرداد Retenue de Garantie
                  </span>
                </h4>
                <p className="text-[11px] sm:text-xs text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                  انقضت مدة سنة كاملة (365 يوماً) على المشاريع التالية. يمكنك الآن تقديم طلب الإفراج عن مبالغ الضمان المقتطعة وقبضها.
                </p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {alerts.rgMatured.map(({ project, amount }) => (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => onOpenODSDetail(project)}
                      className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 hover:bg-amber-300 transition shadow flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>ODS N° {project.odsNumber}</span>
                      <span>({formatDZD(amount)})</span>
                      <span>←</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ODS Expired Execution Deadline */}
        {alerts.expired.length > 0 && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-500/50 shadow-xl flex items-start justify-between gap-3 animate-in fade-in">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/40 flex items-center justify-center flex-shrink-0 mt-0.5">
                <AlertCircle className="w-5 h-5 animate-pulse" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-black text-rose-900 dark:text-rose-200 flex items-center gap-2">
                  <span>تنبيه عاجل: انتهت المدة المحددة لـ ({alerts.expired.length}) مشاريع ODS!</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/40 font-mono">
                    مطلوب التدخل
                  </span>
                </h4>
                <p className="text-[11px] sm:text-xs text-rose-700 dark:text-rose-300/90 mt-1 leading-relaxed">
                  يجب استخراج وإرفاق وثيقة <strong>الأتشمون (Attachement)</strong> و<strong>الفاتورة الشكلية (Proforma)</strong> لتفادي غرامات التأخير والمطالبة برخصة الفرونشيز.
                </p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {alerts.expired.slice(0, 3).map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenODSDetail(p)}
                      className="text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-900/60 hover:bg-rose-200 dark:hover:bg-rose-900 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 transition cursor-pointer"
                    >
                      ODS N° {p.odsNumber} ←
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Franchise Delay Alerts (20 days to 1 month after Attachement) */}
        {alerts.franchiseDelayed.length > 0 && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-500/40 shadow-lg flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-500/40 flex items-center justify-center flex-shrink-0 mt-0.5">
              <ShieldAlert className="w-5 h-5 animate-pulse" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-bold text-purple-900 dark:text-purple-200">
                تنبيه مرحلة الفرونشيز: ({alerts.franchiseDelayed.length}) مشاريع بلغت مهلة (20 يوماً إلى شهر) بعد الأتشمون!
              </h4>
              <p className="text-[11px] text-purple-700 dark:text-purple-300/90 mt-0.5 leading-relaxed">
                بعد إيداع الأتشمون، من المفترض إرسال رخصة الفرونشيز في مدة 20 يوم إلى 30 يوم. يرجى المتابعة مع المتعامل لتسريع استلامها.
              </p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {alerts.franchiseDelayed.map(({ project, text, isOverdue }) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenODSDetail(project)}
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg border transition cursor-pointer ${
                      isOverdue 
                        ? 'bg-rose-100 dark:bg-rose-900/50 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 hover:bg-rose-200 dark:hover:bg-rose-900' 
                        : 'bg-purple-100 dark:bg-purple-900/50 border-purple-300 dark:border-purple-500/40 text-purple-800 dark:text-purple-200 hover:bg-purple-200 dark:hover:bg-purple-900'
                    }`}
                  >
                    ODS N° {project.odsNumber} ({isOverdue ? 'تأخرت أكثر من شهر!' : 'مرت 20+ يوماً'}) ←
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Payment Deadline Alerts (45 days after Final Invoice) */}
        {alerts.paymentOverdue.length > 0 && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 shadow-lg flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-500/40 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Coins className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-bold text-rose-900 dark:text-rose-200">
                تنبيه أجل الدفع (45 يوماً): ({alerts.paymentOverdue.length}) فواتير بلغت أو تجاوزت مهلة الدفع!
              </h4>
              <p className="text-[11px] text-rose-700 dark:text-rose-300/90 mt-0.5 leading-relaxed">
                الأجل المحدد لدفع الفاتورة النهائية هو 45 يوماً. يرجى الاتصال بمصالح المحاسبة والمالية لتسوية الدفع.
              </p>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                {alerts.paymentOverdue.map(({ project, isOverdue }) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenODSDetail(project)}
                    className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-rose-100 dark:bg-rose-900/60 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 hover:bg-rose-200 dark:hover:bg-rose-900 transition cursor-pointer"
                  >
                    ODS N° {project.odsNumber} ({isOverdue ? 'تجاوزت 45 يوماً!' : 'اقترب الأجل'}) ←
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* ========================================================================= */}
      {/* 2. TOP ACTION BAR: SEARCH, ADD BUTTON, AND PHONE NOTIFICATION SWITCH */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-3.5 sm:p-4 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          
          {/* Search Input */}
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث برقم ODS، رقم BC، اسم المتعامل أو ملاحظات المشروع..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition pl-10"
            />
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
            {/* Oldest -> Newest Sort Toggle (defaults to oldest first) */}
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'oldest' ? 'newest' : 'oldest'))}
              className="py-2.5 px-3 rounded-2xl text-xs font-bold transition flex items-center gap-1.5 border cursor-pointer bg-slate-50 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              title="تبديل ترتيب مشاريع ODS حسب التاريخ"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-500" />
              <span>{sortOrder === 'oldest' ? 'أول ODS ← آخر ODS' : 'آخر ODS ← أول ODS'}</span>
            </button>

            {/* Phone Push Notification Button */}
            {isSupported && (
              <button
                type="button"
                onClick={enableNotifications}
                className={`py-2.5 px-3 rounded-2xl text-xs font-bold transition flex items-center gap-1.5 border cursor-pointer ${
                  isGranted
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950'
                    : 'bg-amber-50 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-slate-700 border-amber-400 dark:border-amber-500/50 text-amber-800 dark:text-amber-300 shadow-md animate-pulse'
                }`}
                title="تفعيل تنبيهات الهاتف لآجال الـ ODS، الفرونشيز، الدفع، وضمان 5%"
              >
                {isGranted ? <BellRing className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Bell className="w-4 h-4 text-amber-500 dark:text-amber-400" />}
                <span className="hidden sm:inline">
                  {isGranted ? 'إشعارات الهاتف مفعلة ✓' : 'تفعيل إشعارات الهاتف 🔔'}
                </span>
              </button>
            )}

            {/* Batch AI Dateur & Missing Fields Repair Button */}
            {safeODS.length > 0 && (
              <button
                type="button"
                onClick={() => setIsBatchFixOpen(true)}
                className="py-2.5 px-3 rounded-2xl bg-purple-50 dark:bg-purple-500/15 hover:bg-purple-100 dark:hover:bg-purple-500/25 border border-purple-300 dark:border-purple-500/40 text-purple-800 dark:text-purple-200 font-black text-xs transition flex items-center gap-1.5 cursor-pointer"
                title="إعادة قراءة جميع الـ ODS لاستخراج ختم الداتور أسفل الورقة وإكمال النواقص بالـ AI"
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-300" />
                <span>تصحيح الكل بالداتور ⚡</span>
              </button>
            )}

            {/* Add ODS Project Button */}
            <button
              type="button"
              onClick={onOpenAddODS}
              className="py-2.5 px-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:from-amber-300 hover:to-amber-500 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>فتح مشروع ODS جديد</span>
            </button>
          </div>
        </div>

        {/* Status / Stage Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-thin">
          <button
            type="button"
            onClick={() => setActiveStageFilter('all')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeStageFilter === 'all'
                ? 'bg-amber-400 text-slate-950 shadow-md'
                : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
            }`}
          >
            <span>الكل</span>
            <span className="font-mono text-[10px] opacity-80">({safeODS.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStageFilter('rg_matured')}
            className={`px-3 py-1.5 rounded-xl font-black transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeStageFilter === 'rg_matured'
                ? 'bg-amber-400 text-slate-950 shadow-md ring-2 ring-amber-400/30'
                : 'bg-amber-50 dark:bg-slate-950 text-amber-800 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 border border-amber-300 dark:border-amber-400/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <span>استحقاق ضمان 5% (مرور عام)</span>
            {alerts.rgMatured.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-mono flex items-center justify-center font-bold">
                {alerts.rgMatured.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveStageFilter('franchise_delayed')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeStageFilter === 'franchise_delayed'
                ? 'bg-purple-500 text-white shadow-md'
                : 'bg-purple-50 dark:bg-slate-950 text-purple-700 dark:text-purple-300 hover:text-purple-900 dark:hover:text-purple-200 border border-purple-200 dark:border-purple-500/40'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 text-purple-500 dark:text-purple-400" />
            <span>تأخر الفرونشيز (20-30 يوم)</span>
            {alerts.franchiseDelayed.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-purple-500 text-white text-[10px] font-mono flex items-center justify-center font-bold">
                {alerts.franchiseDelayed.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveStageFilter('payment_delayed')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeStageFilter === 'payment_delayed'
                ? 'bg-rose-500 text-white shadow-md'
                : 'bg-rose-50 dark:bg-slate-950 text-rose-700 dark:text-rose-300 hover:text-rose-900 dark:hover:text-rose-200 border border-rose-200 dark:border-rose-500/40'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
            <span>تأخر الدفع (45 يوماً)</span>
            {alerts.paymentOverdue.length > 0 && (
              <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-mono flex items-center justify-center font-bold">
                {alerts.paymentOverdue.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveStageFilter('urgent_deadline')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeStageFilter === 'urgent_deadline'
                ? 'bg-rose-500 text-white shadow-md'
                : 'bg-rose-50 dark:bg-slate-950 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 border border-rose-200 dark:border-rose-500/30'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>شارفت / انتهت مدة ODS</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveStageFilter('completed_paid')}
            className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
              activeStageFilter === 'completed_paid'
                ? 'bg-emerald-500 text-slate-950 shadow-md'
                : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>مكتملة ومدفوعة 🟢</span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. PROJECT CARDS LIST */}
      {/* ========================================================================= */}
      {filteredProjects.length === 0 ? (
        <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto shadow-inner">
            <FileText className="w-8 h-8 stroke-[1.8]" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">لا توجد مشاريع ODS في هذا القسم</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
              قم بفتح مشروع ODS جديد بتسجيل رقم الـ ODS، رقم البون كوموند، تاريخ الاستلام والمدة، وسيتولى التطبيق حساب تاريخ الانتهاء وتذكيرك بمراحل الأتشمون والفرونشيز (20-30 يوم) والدفع (45 يوم) وضمان الـ 5% (بعد عام كامل).
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAddODS}
            className="py-3 px-5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-xl shadow-amber-400/20 active:scale-95 transition inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>فتح مشروع ODS الآن</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:gap-4">
          {filteredProjects.map((project) => {
            const daysInfo = getODSDaysRemaining(project.calculatedEndDate);
            const stageInfo = getODSStageInfo(project.currentStage);
            const typeInfo = getODSProjectTypeInfo(project.projectType);
            const franchiseDelay = getFranchiseDelayInfo(project.attachementDate, project.franchiseStatus);
            const paymentDeadline = getPaymentDeadlineInfo(project.finalInvoiceDate, project.paymentStatus);
            const rgInfo = getRetenueGarantieInfo(project);
            const fin = getProjectFinancialBreakdown(project);
            const wsName = getWorksiteName(project.worksiteId);

            // Step indicators 1 to 6
            const steps = [
              { num: 1, label: 'إنجاز', active: project.currentStage === 'execution' },
              { num: 2, label: 'أتشمون و بروفورما', active: project.currentStage === 'attachement_proforma' },
              { num: 3, label: 'فرونشيز (20-30ي)', active: project.currentStage === 'waiting_franchise' },
              { num: 4, label: 'فاتورة وخصم 5%', active: project.currentStage === 'final_invoice' },
              { num: 5, label: 'الدفع (45ي)', active: project.currentStage === 'waiting_payment' },
              { num: 6, label: 'ضمان 5% (عام)', active: project.currentStage === 'completed_paid' },
            ];

            return (
              <div
                key={project.id}
                className={`bg-white dark:bg-slate-900 border ${
                  rgInfo.isMatured && !rgInfo.isRecovered
                    ? 'border-amber-400 shadow-amber-400/10'
                    : daysInfo.isExpired && project.currentStage !== 'completed_paid'
                    ? 'border-rose-400 dark:border-rose-500/50 hover:border-rose-500 dark:hover:border-rose-400'
                    : franchiseDelay.isOverdue
                    ? 'border-purple-400 dark:border-purple-500/50 hover:border-purple-500 dark:hover:border-purple-400'
                    : paymentDeadline.isOverdue
                    ? 'border-rose-400 dark:border-rose-500/50 hover:border-rose-500 dark:hover:border-rose-400'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                } rounded-3xl p-4 sm:p-5 shadow-xl transition-all duration-200 group relative overflow-hidden`}
              >
                {/* Visual Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800/80">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center font-black flex-shrink-0 font-mono text-sm shadow-md">
                      ODS
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white font-mono tracking-tight">
                          N° {project.odsNumber}
                        </h3>

                        {/* Project Type Badge */}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${typeInfo.badgeClass}`}>
                          <span>{typeInfo.icon}</span>
                          <span>{typeInfo.shortLabel}</span>
                        </span>

                        {!project.bcNumber && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-400/15 border border-amber-200 dark:border-amber-400/40 text-amber-800 dark:text-amber-300 flex items-center gap-1">
                            <span>✏️</span>
                            <span>جاهز لتعبئة بيانات الـ ODS</span>
                          </span>
                        )}

                        {project.bcNumber && (
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            BC: {project.bcNumber}
                          </span>
                        )}
                        {project.clientName && (
                          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300/90 truncate max-w-[150px]">
                            • {project.clientName}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {project.title || 'مشروع أشغال وألياف بصرية'}
                        {project.location ? ` • 📍 ${project.location}` : ''}
                        {wsName ? ` • ورشة: ${wsName}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Deadline countdown & special alerts badges */}
                  <div className="flex items-center gap-2 flex-shrink-0 self-start sm:self-center flex-wrap">
                    {rgInfo.isMatured && !rgInfo.isRecovered ? (
                      <span className="text-[11px] font-black px-3 py-1 rounded-xl bg-amber-400 text-slate-950 border border-amber-400 flex items-center gap-1.5 shadow-md animate-bounce">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>استحقاق ضمان الـ 5% (مر عام كامل)</span>
                      </span>
                    ) : (
                      <span className={`text-[11px] font-bold px-3 py-1 rounded-xl border flex items-center gap-1.5 shadow-sm ${daysInfo.badgeClass}`}>
                        <Clock className="w-3.5 h-3.5" />
                        <span>{daysInfo.text}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Key Metrics Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 py-3 text-xs">
                  <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">تاريخ الاستلام (الداتور)</span>
                    <span className="text-slate-900 dark:text-white font-mono font-bold block">
                      {formatShortDate(project.receptionDate)}
                    </span>
                    {project.receptionDate && (
                      <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-mono font-bold block mt-0.5">
                        بداية المشروع: {formatShortDate(calculateProjectStartDateFromReception(project.receptionDate))}
                      </span>
                    )}
                    {project.odsDate && (
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono block mt-0.5">
                        تاريخ ODS: {formatShortDate(project.odsDate)}
                      </span>
                    )}
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block mt-0.5">
                      المدة: {project.durationDays} يوماً
                    </span>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">تاريخ الانتهاء المحسوب</span>
                    <span className={`font-mono font-black block ${daysInfo.isExpired ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {formatShortDate(project.calculatedEndDate)}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
                      {formatArabicDate(project.calculatedEndDate, false)}
                    </span>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">حالة ومهلة الفرونشيز</span>
                    <span className={`font-bold block ${
                      project.franchiseStatus === 'received' ? 'text-emerald-600 dark:text-emerald-400' :
                      franchiseDelay.isOverdue ? 'text-rose-600 dark:text-rose-400 font-black' :
                      franchiseDelay.isWarning ? 'text-amber-600 dark:text-amber-400' : 'text-purple-600 dark:text-purple-400'
                    }`}>
                      {project.franchiseStatus === 'received' ? 'تم استلام الفرونشيز ✓' :
                       franchiseDelay.isOverdue ? `تأخرت! (${franchiseDelay.daysPassed} يوم)` :
                       franchiseDelay.isWarning ? `مرت ${franchiseDelay.daysPassed} يوماً (مهلة شهر)` : 'في الانتظار (20-30 يوم)'}
                    </span>
                    {(project.franchiseNumber || project.franchiseDate) && (
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block break-words mt-0.5">
                        {project.franchiseNumber ? `رقم: ${project.franchiseNumber}` : ''}
                        {project.franchiseNumber && project.franchiseDate ? ' • ' : ''}
                        {project.franchiseDate ? `${formatShortDate(project.franchiseDate)}` : ''}
                      </span>
                    )}
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-2.5">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">الدفع والخصم ({fin.applyRetenue ? `${fin.retenueRate}%` : '0%'})</span>
                    <span className={`font-bold block ${
                      project.paymentStatus === 'paid' ? 'text-emerald-600 dark:text-emerald-400' :
                      paymentDeadline.isOverdue ? 'text-rose-600 dark:text-rose-400 font-black' :
                      project.paymentStatus === 'partial' ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'
                    }`}>
                      {project.paymentStatus === 'paid' ? 'مسدد بالكامل 🟢' :
                       paymentDeadline.isOverdue ? `تأخر الدفع! (>45 يوم)` :
                       project.paymentStatus === 'partial' ? 'مدفوع جزئياً 🟡' :
                       paymentDeadline.isWarning ? `أجل 45ي (متبقي ${paymentDeadline.daysRemaining}ي)` : 'غير مسدد 🔴'}
                    </span>
                    {fin.billed > 0 && (
                      <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 block truncate mt-0.5">
                        {project.finalInvoiceAmount
                          ? `فاتورة HT: ${formatDZD(fin.billed)} (صافي: ${formatDZD(fin.netPayable)})`
                          : `شكلية HT: ${formatDZD(fin.billed)} (صافي: ${formatDZD(fin.netPayable)})`}
                      </span>
                    )}
                  </div>
                </div>

                {/* 5% Retenue de Garantie Quick Strip */}
                {fin.billed > 0 && (
                  <div className="mb-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Percent className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        {fin.applyRetenue ? `خصم الضمان (${fin.retenueRate}%):` : 'بدون خصم ضمان (0%):'}
                      </span>
                      <strong className="text-amber-600 dark:text-amber-400 font-mono">{formatDZD(fin.retenueAmount)}</strong>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-lg border font-bold text-[10px] ${rgInfo.badgeClass}`}>
                        {rgInfo.text}
                      </span>
                    </div>
                  </div>
                )}

                {/* ========================================================================= */}
                {/* 4. VISUAL LIFECYCLE BAR (شريط مراحل وحالة توقف الملف) */}
                {/* ========================================================================= */}
                <div className="mt-1 pt-2.5 border-t border-slate-200 dark:border-slate-800/60">
                  <div className="flex items-center justify-between text-[11px] mb-2">
                    <span className="text-slate-600 dark:text-slate-400 font-bold flex items-center gap-1.5">
                      <span>حالة ومرحلة الملف الحالية:</span>
                      <span className={`px-2 py-0.5 rounded-lg border font-bold ${stageInfo.badgeClass}`}>
                        {stageInfo.shortLabel}
                      </span>
                    </span>
                    {project.currentStage !== 'completed_paid' && (
                      <span className="text-amber-600 dark:text-amber-400 text-[10px] font-bold animate-pulse">
                        الملف متوقف هنا ⚠️
                      </span>
                    )}
                  </div>

                  {/* 6-Step Progress Indicators */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center">
                    {steps.map((st) => (
                      <div
                        key={st.num}
                        className={`py-1.5 px-1 rounded-xl text-[10px] font-bold transition border ${
                          st.active
                            ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-md ring-2 ring-amber-400/30'
                            : st.num < stageInfo.step
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                            : 'bg-slate-100 dark:bg-slate-950 text-slate-500 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <span className="block font-mono text-[9px] opacity-75">المرحلة {st.num}</span>
                        <span className="block truncate">{st.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Attached Quick Documents Preview Bar */}
                {(project.odsDocument || project.bcDocument || project.attachementDocument || project.proformaDocument || project.franchiseDocument || project.finalInvoiceDocument || project.paymentReceiptDocument || project.retenueGarantieReceiptDoc) && (
                  <div className="mt-3 pt-2 border-t border-slate-200 dark:border-slate-800/40 flex items-center gap-2 overflow-x-auto text-[11px] text-slate-700 dark:text-slate-300 pb-1 scrollbar-thin">
                    <span className="text-slate-500 text-[10px] flex-shrink-0 font-bold">الوثائق:</span>
                    
                    {project.odsDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.odsDocument!, `وثيقة ODS N° ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                        <span>وثيقة ODS</span>
                      </button>
                    )}

                    {project.bcDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.bcDocument!, `بون كوموند BC N° ${project.bcNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                        <span>بون كوموند</span>
                      </button>
                    )}

                    {project.attachementDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.attachementDocument!, `محضر الأتشمون ODS N° ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                        <span>الأتشمون</span>
                      </button>
                    )}

                    {project.proformaDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.proformaDocument!, `الفاتورة الشكلية Proforma${project.proformaNumber ? ` (${project.proformaNumber})` : ''} • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/40 text-sky-800 dark:text-sky-200 hover:text-sky-900 dark:hover:text-white font-bold transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                        <span>الفاتورة الشكلية</span>
                      </button>
                    )}

                    {project.franchiseDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.franchiseDocument!, `رخصة الفرونشيز Franchise • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                        <span>الفرونشيز</span>
                      </button>
                    )}

                    {project.finalInvoiceDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.finalInvoiceDocument!, `الفاتورة النهائية Facture Définitive${project.finalInvoiceNumber ? ` (${project.finalInvoiceNumber})` : ''} • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 hover:text-emerald-900 dark:hover:text-white font-bold transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>الفاتورة النهائية</span>
                      </button>
                    )}

                    {project.paymentReceiptDocument && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.paymentReceiptDocument!, `وصل الدفع والتسديد • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>وصل الدفع</span>
                      </button>
                    )}

                    {project.retenueGarantieReceiptDoc && (
                      <button
                        type="button"
                        onClick={() => onPreviewDoc(project.retenueGarantieReceiptDoc!, `وصل استرداد ضمان الـ 5% • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex-shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                        <span>وصل استرداد الضمان</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Actions Footer */}
                <div className="mt-3.5 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onEditODS(project)}
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition text-xs cursor-pointer"
                      title="تعديل وتعبئة بيانات الـ ODS"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteODS(project)}
                      className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-500/50 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 transition text-xs cursor-pointer"
                      title="حذف المشروع"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {!project.bcNumber && (
                      <button
                        type="button"
                        onClick={() => onEditODS(project)}
                        className="py-1 px-2.5 rounded-lg bg-amber-50 dark:bg-amber-400/20 hover:bg-amber-100 dark:hover:bg-amber-400/30 border border-amber-300 dark:border-amber-400/40 text-amber-800 dark:text-amber-300 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>تعبئة بيانات الـ ODS الآن</span>
                      </button>
                    )}

                    {/* Quick Paid / Unpaid Toggle right in ODS card */}
                    {project.paymentStatus === 'paid' || project.paymentStatus === 'partial' ? (
                      <button
                        type="button"
                        onClick={() => {
                          const restoredStage = getRecommendedODSStage({
                            ...project,
                            paymentStatus: 'unpaid',
                          });
                          updateODSProject(project.id, {
                            paymentStatus: 'unpaid',
                            paidAmount: 0,
                            paymentDate: '',
                            currentStage: restoredStage,
                          });
                          showToast(`تم التراجع وإرجاع مشروع ${project.odsNumber} إلى غير مسدد ✓`, 'info');
                        }}
                        className="py-1 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                        title="التراجع وإرجاع حالة الدفع إلى غير مسدد"
                      >
                        <span>تراجع: غير مسدد ↩️</span>
                      </button>
                    ) : fin.billed > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          updateODSProject(project.id, {
                            paymentStatus: 'paid',
                            paidAmount: fin.netPayable,
                            retenueGarantieAmount: fin.retenueAmount,
                            netPayableAmount: fin.netPayable,
                            currentStage: 'completed_paid',
                          });
                          showToast(`تم تسجيل تسديد الصافي (${formatDZD(fin.netPayable)}) لمشروع ${project.odsNumber} ✓`, 'success');
                        }}
                        className="py-1 px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                        title="تسجيل تسديد الصافي"
                      >
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>مسدد بالكامل ✓</span>
                      </button>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenODSDetail(project)}
                    className="py-2 px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-md transition flex items-center gap-1.5 active:scale-95 cursor-pointer"
                  >
                    <span>فتح وتحديث مراحل الملف</span>
                    <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BatchFixODSReceptionModal
        isOpen={isBatchFixOpen}
        onClose={() => setIsBatchFixOpen(false)}
        onOpenProject={onOpenODSDetail}
      />

    </div>
  );
};
