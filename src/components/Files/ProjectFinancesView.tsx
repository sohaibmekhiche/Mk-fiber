import React, { useState, useMemo } from 'react';
import { 
  Coins, 
  Receipt, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Search, 
  Filter, 
  ArrowRight, 
  Plus, 
  Building2, 
  Percent, 
  Sparkles, 
  ChevronLeft, 
  ShieldCheck, 
  ShieldAlert, 
  Eye, 
  Edit3, 
  Check, 
  Calendar,
  Layers,
  ArrowUpRight,
  TrendingUp,
  FileText,
  Printer
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ODSProject, ODSProjectType, ODSProjectAttachedDoc } from '../../types';
import { formatDZD, formatShortDate, formatArabicDate } from '../../utils/formatters';
import { 
  calculateODSFinancialSummary, 
  getRetenueGarantieInfo, 
  getPaymentDeadlineInfo, 
  getODSProjectTypeInfo,
  getODSStageInfo,
  getProjectFinancialBreakdown,
  getRecommendedODSStage
} from '../../utils/odsHelpers';
import { ODSProjectDetailModal, ODSDetailTab } from './ODSProjectDetailModal';
import { ODSProjectModal } from './ODSProjectModal';
import { ODSDocViewerModal } from './ODSDocViewerModal';

interface Props {
  onNavigateBack?: () => void;
  onOpenAddODS?: () => void;
}

export const ProjectFinancesView: React.FC<Props> = ({
  onNavigateBack,
  onOpenAddODS,
}) => {
  const { db, selectedWorksiteId, setSelectedWorksiteId, updateODSProject, showToast } = useApp();
  
  // Search and filters
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTypeFilter, setActiveTypeFilter] = useState<'all' | ODSProjectType>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'unpaid' | 'rg_matured'>('all');

  // Modals inside finances view for smooth interaction
  const [detailProject, setDetailProject] = useState<ODSProject | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<ODSDetailTab>('stepper');
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [projectToEdit, setProjectToEdit] = useState<ODSProject | null>(null);
  const [docToPreview, setDocToPreview] = useState<{ doc: ODSProjectAttachedDoc; title: string } | null>(null);

  const safeODS = db?.odsProjects || [];
  const safeWorksites = db?.worksites || [];

  // Keep modal synced with latest live project from db.odsProjects
  const currentDetailProject = useMemo(() => {
    if (!detailProject) return null;
    return safeODS.find(p => p.id === detailProject.id) || detailProject;
  }, [safeODS, detailProject]);

  // Filter projects by active worksite context if any
  const contextProjects = useMemo(() => {
    return safeODS.filter(p => {
      if (selectedWorksiteId !== 'all' && p.worksiteId && p.worksiteId !== selectedWorksiteId) {
        return false;
      }
      return true;
    });
  }, [safeODS, selectedWorksiteId]);

  // Executive Financial Accounting Summary
  const summary = useMemo(() => {
    return calculateODSFinancialSummary(contextProjects);
  }, [contextProjects]);

  // Calculate collection percentage
  const collectionRate = summary.totalBilledAmount > 0
    ? Math.min(100, Math.round((summary.totalPaidAmount / summary.totalBilledAmount) * 100))
    : 0;

  // Projects with matured 5% retenue ready for recovery
  const maturedRGProjects = useMemo(() => {
    return contextProjects.filter(p => {
      const rg = getRetenueGarantieInfo(p);
      return rg.isMatured && !rg.isRecovered && rg.retenueAmount > 0;
    });
  }, [contextProjects]);

  // Filtered projects for the detailed ledger
  const filteredProjects = useMemo(() => {
    return contextProjects.filter(p => {
      // Type filter
      if (activeTypeFilter !== 'all') {
        const pType = p.projectType || 'odn_canalisation';
        if (pType !== activeTypeFilter) return false;
      }

      // Payment filter
      if (paymentFilter === 'paid') {
        if (p.paymentStatus !== 'paid') return false;
      } else if (paymentFilter === 'unpaid') {
        if (p.paymentStatus === 'paid') return false;
      } else if (paymentFilter === 'rg_matured') {
        const rg = getRetenueGarantieInfo(p);
        if (!rg.isMatured || rg.isRecovered || rg.retenueAmount <= 0) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchODS = p.odsNumber.toLowerCase().includes(q);
        const matchBC = (p.bcNumber || '').toLowerCase().includes(q);
        const matchClient = (p.clientName || '').toLowerCase().includes(q);
        const matchTitle = (p.title || '').toLowerCase().includes(q);
        const matchInvoice = (p.finalInvoiceNumber || p.proformaNumber || '').toLowerCase().includes(q);
        if (!matchODS && !matchBC && !matchClient && !matchTitle && !matchInvoice) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      // Prioritize projects with remaining amounts or matured RG
      const aBilled = Number(a.finalInvoiceAmount) || Number(a.proformaAmount) || 0;
      const bBilled = Number(b.finalInvoiceAmount) || Number(b.proformaAmount) || 0;
      return bBilled - aBilled;
    });
  }, [contextProjects, activeTypeFilter, paymentFilter, searchQuery]);

  const getWorksiteName = (worksiteId?: string) => {
    if (!worksiteId) return '';
    const ws = safeWorksites.find(w => w.id === worksiteId);
    return ws ? ws.name : '';
  };

  // Handler to mark 5% guarantee as recovered
  const handleRecoverGuarantee = async (project: ODSProject, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await updateODSProject(project.id, {
        retenueGarantieStatus: 'recovered',
      });
      showToast(`تم تسجيل استرداد ضمان الـ 5% لمشروع ${project.odsNumber} بنجاح ✓`, 'success');
    } catch {
      showToast('تعذر تحديث حالة الضمان', 'error');
    }
  };

  // Handler to undo/revert 5% guarantee recovery back to pending
  const handleUnrecoverGuarantee = async (project: ODSProject, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await updateODSProject(project.id, {
        retenueGarantieStatus: 'pending',
        retenueGarantieRecoveredDate: '',
      });
      showToast(`تم التراجع عن استرداد ضمان الـ 5% لمشروع ${project.odsNumber} ✓`, 'info');
    } catch {
      showToast('تعذر التراجع عن حالة الضمان', 'error');
    }
  };

  // Handler to quickly mark project as paid (Net after 5% Retenue de Garantie)
  const handleMarkProjectPaid = async (project: ODSProject, e: React.MouseEvent) => {
    e.stopPropagation();
    const fin = getProjectFinancialBreakdown(project);

    try {
      await updateODSProject(project.id, {
        paymentStatus: 'paid',
        paidAmount: fin.netPayable,
        retenueGarantieAmount: fin.retenueAmount,
        netPayableAmount: fin.netPayable,
        currentStage: 'completed_paid',
      });
      showToast(`تم تسجيل تسديد الصافي (${formatDZD(fin.netPayable)}) لمشروع ${project.odsNumber} ✓`, 'success');
    } catch {
      showToast('تعذر تحديث حالة الدفع', 'error');
    }
  };

  // Handler to undo/revert project back to unpaid (غير مسدد)
  const handleMarkProjectUnpaid = async (project: ODSProject, e: React.MouseEvent) => {
    e.stopPropagation();
    const restoredStage = getRecommendedODSStage({
      ...project,
      paymentStatus: 'unpaid',
    });

    try {
      await updateODSProject(project.id, {
        paymentStatus: 'unpaid',
        paidAmount: 0,
        paymentDate: '',
        currentStage: restoredStage,
      });
      showToast(`تم التراجع وإرجاع مشروع ${project.odsNumber} إلى غير مسدد ✓`, 'info');
    } catch {
      showToast('تعذر التراجع عن حالة الدفع', 'error');
    }
  };

  // Print summary report
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5 text-right pb-10" dir="rtl">

      {/* ========================================================================= */}
      {/* 1. TOP HEADER & EXECUTIVE NAVIGATION BAR */}
      {/* ========================================================================= */}
      <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-2xl relative overflow-hidden backdrop-blur-xl">
        <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>
        <div className="absolute bottom-0 left-0 w-60 h-60 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20"></div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          <div className="flex items-center gap-3">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 flex items-center justify-center transition active:scale-95 flex-shrink-0"
                title="العودة"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            )}

            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-400 via-amber-500 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/25 ring-2 ring-amber-400/30 flex-shrink-0">
              <Coins className="w-6 h-6 stroke-[2.4]" />
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  الحساب المالي الشامل للمشاريع
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30 font-mono">
                  {summary.totalProjectsCount} مشروع
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                دفتر المحاسبة التنفيذي: المجموع الكلي، قداه خلصت، قداه مزلت نسال، ومبالغ ضمان الـ 5%
              </p>
            </div>
          </div>

          {/* Quick Actions & Worksite Filter */}
          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700 transition text-xs font-semibold cursor-pointer"
              title="طباعة التقرير المالي"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span className="hidden sm:inline">طباعة التقرير</span>
            </button>

            {onOpenAddODS && (
              <button
                type="button"
                onClick={onOpenAddODS}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition shadow-lg shadow-amber-400/20 active:scale-95 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>إضافة مشروع ODS</span>
              </button>
            )}
          </div>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. THE 4 EXECUTIVE KPI CARDS (المجموع، خلصت، مزلت نسال، ضمان 5%) */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        
        {/* Card 1: Total Global Billed (HT) */}
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500/40 rounded-3xl p-4 shadow-xl relative overflow-hidden transition group">
          <div className="flex items-center justify-between text-slate-600 dark:text-slate-400 text-xs mb-1.5">
            <span className="font-bold flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>المجموع الكلي (HT)</span>
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
              Total Global HT
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono tracking-tight mt-1">
            {formatDZD(summary.totalBilledAmount)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 pt-2 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between">
            <span>إجمالي الفواتير والأتشمون (HT):</span>
            <span className="font-mono text-sky-700 dark:text-sky-300 font-bold">{summary.totalProjectsCount} مشاريع ODS</span>
          </div>
        </div>

        {/* Card 2: Total Paid (قداه خلصت) */}
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/40 hover:border-emerald-400 rounded-3xl p-4 shadow-xl relative overflow-hidden transition group">
          <div className="flex items-center justify-between text-emerald-800 dark:text-emerald-300 text-xs mb-1.5">
            <span className="font-black flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>قداه خلصت (المحصل)</span>
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold">
              {collectionRate}% محصل
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-300 font-mono tracking-tight mt-1">
            {formatDZD(summary.totalPaidAmount)}
          </div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400/90 mt-2 pt-2 border-t border-emerald-200 dark:border-emerald-900/40 flex items-center justify-between">
            <span>تم تسديده وقبضه بالكامل:</span>
            <span className="font-mono font-bold">{summary.paidProjectsCount} مشروع مدفوع</span>
          </div>
        </div>

        {/* Card 3: Total Remaining (قداه مزلت نسال) */}
        <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/40 hover:border-rose-400 rounded-3xl p-4 shadow-xl relative overflow-hidden transition group">
          <div className="flex items-center justify-between text-rose-800 dark:text-rose-300 text-xs mb-1.5">
            <span className="font-black flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>قداه مزلت نسال (المستحق)</span>
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 font-bold">
              قيد التحصيل
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-700 dark:text-rose-300 font-mono tracking-tight mt-1">
            {formatDZD(summary.totalRemainingAmount)}
          </div>
          <div className="text-[11px] text-rose-700 dark:text-rose-400/90 mt-2 pt-2 border-t border-rose-200 dark:border-rose-900/40 flex items-center justify-between">
            <span>مستحقات جارية لدى الزبائن:</span>
            <span className="font-mono font-bold">{summary.unpaidProjectsCount} مشروع قيد الدفع</span>
          </div>
        </div>

        {/* Card 4: 5% Retenue de Garantie */}
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/40 hover:border-amber-400 rounded-3xl p-4 shadow-xl relative overflow-hidden transition group">
          <div className="flex items-center justify-between text-amber-800 dark:text-amber-300 text-xs mb-1.5">
            <span className="font-black flex items-center gap-1.5">
              <Percent className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>ضمان الـ 5% قيد الحجز</span>
            </span>
            {summary.maturedRetenueAmount > 0 ? (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black animate-pulse">
                استحقاق عام ⚡
              </span>
            ) : (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300">
                بعد عام
              </span>
            )}
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-700 dark:text-amber-300 font-mono tracking-tight mt-1">
            {formatDZD(summary.pendingRetenueAmount)}
          </div>
          <div className="text-[11px] text-amber-800 dark:text-amber-400/90 mt-2 pt-2 border-t border-amber-200 dark:border-amber-900/40 flex items-center justify-between gap-2">
            <span>مستحق الآن: <strong className="font-mono">{formatDZD(summary.maturedRetenueAmount)}</strong></span>
            <span className="text-emerald-700 dark:text-emerald-300 font-mono">مسترد: <strong>{formatDZD(summary.recoveredRetenueAmount)}</strong></span>
          </div>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* 3. CASH COLLECTION PROGRESS BAR (مؤشر التحصيل المالي الشامل) */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-xl space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
          <span className="flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            <span>مؤشر ونسبة التحصيل المالي العام:</span>
          </span>
          <span className="font-mono text-emerald-600 dark:text-emerald-400 text-sm font-black">
            {collectionRate}% محصل فعلياً
          </span>
        </div>

        {/* Triple-color Progress bar (Green + Red + Amber = 100% of totalBilledAmount) */}
        <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
          <div 
            style={{ width: `${summary.totalBilledAmount > 0 ? Math.min(100, (summary.totalPaidAmount / summary.totalBilledAmount) * 100) : 0}%` }} 
            className="h-full bg-emerald-500 transition-all duration-500 rounded-r-full"
            title={`مدفوع: ${formatDZD(summary.totalPaidAmount)}`}
          />
          <div 
            style={{ width: `${summary.totalBilledAmount > 0 ? Math.min(100, (summary.totalRemainingAmount / summary.totalBilledAmount) * 100) : 0}%` }} 
            className="h-full bg-rose-500 transition-all duration-500"
            title={`متبقي قيد التحصيل: ${formatDZD(summary.totalRemainingAmount)}`}
          />
          <div 
            style={{ width: `${summary.totalBilledAmount > 0 ? Math.min(100, (summary.pendingRetenueAmount / summary.totalBilledAmount) * 100) : 0}%` }} 
            className="h-full bg-amber-400 transition-all duration-500 rounded-l-full"
            title={`ضمان 5% قيد الحجز: ${formatDZD(summary.pendingRetenueAmount)}`}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1 flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <span>خلصت (محصل): <strong className="text-emerald-700 dark:text-emerald-300 font-mono">{formatDZD(summary.totalPaidAmount)}</strong></span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
            <span>مزلت نسال (مستحق): <strong className="text-rose-700 dark:text-rose-300 font-mono">{formatDZD(summary.totalRemainingAmount)}</strong></span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400"></span>
            <span>ضمان 5% قيد الحجز: <strong className="text-amber-700 dark:text-amber-300 font-mono">{formatDZD(summary.pendingRetenueAmount)}</strong></span>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. NETWORK SPECIALIZATION BREAKDOWN (توزيع الحسابات حسب تخصصات FTTH) */}
      {/* ========================================================================= */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>توزيع الحساب حسب تخصصات شبكة الألياف البصرية (FTTH):</span>
          </h2>
          {activeTypeFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveTypeFilter('all')}
              className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>إلغاء التصفية ✕</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          
          {/* 1. ODN Canalisation */}
          <div 
            onClick={() => setActiveTypeFilter(activeTypeFilter === 'odn_canalisation' ? 'all' : 'odn_canalisation')}
            className={`p-4 rounded-3xl border transition cursor-pointer ${
              activeTypeFilter === 'odn_canalisation'
                ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-400 ring-2 ring-amber-400/40 shadow-xl'
                : 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">🚜</span>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-amber-800 dark:text-amber-300">ODN Canalisation</h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">أشغال الحفر والقنوات وغرف السحب</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 text-amber-700 dark:text-amber-400 border border-slate-200 dark:border-slate-800">
                {summary.byType.odn_canalisation.count} مشاريع
              </span>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs">
              <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">المجموع الكلي:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{formatDZD(summary.byType.odn_canalisation.billed)}</span>
              </div>
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">قداه خلصت:</span>
                <span className="font-mono">{formatDZD(summary.byType.odn_canalisation.paid)}</span>
              </div>
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 font-bold">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">قداه مزلت نسال:</span>
                <span className="font-mono">{formatDZD(summary.byType.odn_canalisation.remaining)}</span>
              </div>
              <div className="flex items-center justify-between text-amber-700 dark:text-amber-300 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">ضمان 5%:</span>
                <span className="font-mono">{formatDZD(summary.byType.odn_canalisation.retenue)}</span>
              </div>
            </div>
          </div>

          {/* 2. ODN Réseau */}
          <div 
            onClick={() => setActiveTypeFilter(activeTypeFilter === 'odn' ? 'all' : 'odn')}
            className={`p-4 rounded-3xl border transition cursor-pointer ${
              activeTypeFilter === 'odn'
                ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-400 ring-2 ring-sky-400/40 shadow-xl'
                : 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">🌐</span>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-sky-700 dark:text-sky-300">ODN Réseau</h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">كوابل التوزيع واللحام والبواط</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 text-sky-700 dark:text-sky-400 border border-slate-200 dark:border-slate-800">
                {summary.byType.odn.count} مشاريع
              </span>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs">
              <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">المجموع الكلي:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{formatDZD(summary.byType.odn.billed)}</span>
              </div>
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">قداه خلصت:</span>
                <span className="font-mono">{formatDZD(summary.byType.odn.paid)}</span>
              </div>
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 font-bold">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">قداه مزلت نسال:</span>
                <span className="font-mono">{formatDZD(summary.byType.odn.remaining)}</span>
              </div>
              <div className="flex items-center justify-between text-sky-700 dark:text-sky-300 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">ضمان 5%:</span>
                <span className="font-mono">{formatDZD(summary.byType.odn.retenue)}</span>
              </div>
            </div>
          </div>

          {/* 3. Installation les abonnés */}
          <div 
            onClick={() => setActiveTypeFilter(activeTypeFilter === 'installation_abonnes' ? 'all' : 'installation_abonnes')}
            className={`p-4 rounded-3xl border transition cursor-pointer ${
              activeTypeFilter === 'installation_abonnes'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 ring-2 ring-emerald-400/40 shadow-xl'
                : 'bg-white dark:bg-slate-900/90 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">🔌</span>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300">Installation Abonnés</h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">ربط وتوصيل وتركيب الزبائن</p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 text-emerald-700 dark:text-emerald-400 border border-slate-200 dark:border-slate-800">
                {summary.byType.installation_abonnes.count} مشاريع
              </span>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800/80 text-xs">
              <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">المجموع الكلي:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{formatDZD(summary.byType.installation_abonnes.billed)}</span>
              </div>
              <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">قداه خلصت:</span>
                <span className="font-mono">{formatDZD(summary.byType.installation_abonnes.paid)}</span>
              </div>
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 font-bold">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">قداه مزلت نسال:</span>
                <span className="font-mono">{formatDZD(summary.byType.installation_abonnes.remaining)}</span>
              </div>
              <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300 text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">ضمان 5%:</span>
                <span className="font-mono">{formatDZD(summary.byType.installation_abonnes.retenue)}</span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* 5. 5% RETENUE DE GARANTIE 1-YEAR MATURITY TRACKER & ACTION CALLOUT */}
      {/* ========================================================================= */}
      {maturedRGProjects.length > 0 && (
        <div className="bg-gradient-to-r from-amber-50 via-amber-100/70 to-white dark:from-amber-950/60 dark:via-amber-900/40 dark:to-slate-900 border-2 border-amber-400/80 rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center font-black animate-bounce flex-shrink-0">
                <Percent className="w-5 h-5 stroke-[2.5]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-amber-900 dark:text-amber-300 flex items-center gap-2">
                  <span>تنبيه: استحقاق استرداد مبالغ ضمان الـ 5% (مر عام كامل)</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black">
                    {maturedRGProjects.length} مشاريع
                  </span>
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-200/80 mt-0.5">
                  مرت 365 يوماً على إصدار الفواتير النهائية لهذه المشاريع، وأصبحت مبالغ ضمان حسن التنفيذ جاهزة للتحصيل فوراً!
                </p>
              </div>
            </div>
            <span className="text-base sm:text-lg font-black text-amber-700 dark:text-amber-300 font-mono hidden sm:inline">
              {formatDZD(summary.maturedRetenueAmount)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
            {maturedRGProjects.map(proj => {
              const rg = getRetenueGarantieInfo(proj);
              return (
                <div 
                  key={proj.id}
                  className="bg-white dark:bg-slate-950/80 border border-amber-300 dark:border-amber-500/40 rounded-2xl p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-white text-xs">{proj.odsNumber}</span>
                      <span className="text-[10px] text-amber-700 dark:text-amber-400 font-mono">مرت {rg.daysPassedSinceInvoice} يوماً</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">{proj.title || 'مشروع فايبر'}</p>
                    <span className="text-xs font-mono font-black text-amber-700 dark:text-amber-300 mt-1 block">
                      مبلغ الضمان: {formatDZD(rg.retenueAmount)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleRecoverGuarantee(proj, e)}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 transition active:scale-95 flex-shrink-0 shadow-lg shadow-emerald-600/30 cursor-pointer"
                    title="تأكيد قبض واسترداد مبلغ الضمان"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>قبض الضمان ✓</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. SEARCH & FILTER CONTROLS FOR THE LEDGER */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-3xl p-3.5 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث برقم ODS، بون كوموند، الفاتورة، أو اسم المشروع..."
              className="w-full pl-3 pr-10 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-800 focus:border-amber-400 text-slate-900 dark:text-white text-xs placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 text-xs"
              >
                ✕
              </button>
            )}
          </div>

          {/* Payment Status Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <button
              type="button"
              onClick={() => setPaymentFilter('all')}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition flex-shrink-0 cursor-pointer ${
                paymentFilter === 'all'
                  ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/20'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              الكل ({contextProjects.length})
            </button>

            <button
              type="button"
              onClick={() => setPaymentFilter('unpaid')}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition flex-shrink-0 cursor-pointer ${
                paymentFilter === 'unpaid'
                  ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              قيد التحصيل ({summary.unpaidProjectsCount})
            </button>

            <button
              type="button"
              onClick={() => setPaymentFilter('paid')}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition flex-shrink-0 cursor-pointer ${
                paymentFilter === 'paid'
                  ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              مسدد بالكامل ({summary.paidProjectsCount})
            </button>

            {maturedRGProjects.length > 0 && (
              <button
                type="button"
                onClick={() => setPaymentFilter('rg_matured')}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition flex-shrink-0 cursor-pointer ${
                  paymentFilter === 'rg_matured'
                    ? 'bg-amber-400 text-slate-950 font-black'
                    : 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
                }`}
              >
                ضمان مستحق ({maturedRGProjects.length})
              </button>
            )}
          </div>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* 7. DETAILED PROJECT FINANCIAL LEDGER / CARDS */}
      {/* ========================================================================= */}
      <div className="space-y-3">
        {filteredProjects.length === 0 ? (
          <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-3">
            <Coins className="w-12 h-12 text-slate-400 dark:text-slate-600 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">لا توجد مشاريع تطابق خيارات البحث والتصفية</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              يمكنك تغيير مرشحات البحث أو نوع المشروع لإظهار الحسابات المالية.
            </p>
          </div>
        ) : (
          filteredProjects.map(project => {
            const fin = getProjectFinancialBreakdown(project);
            const rg = getRetenueGarantieInfo(project);
            const typeInfo = getODSProjectTypeInfo(project.projectType);
            const stageInfo = getODSStageInfo(project.currentStage);
            const worksiteName = getWorksiteName(project.worksiteId);

            const billed = fin.billed;
            const paid = fin.totalCollected;
            const remaining = fin.remainingImmediate;
            const isFullyPaid = fin.isFullyPaid;

            return (
              <div
                key={project.id}
                onClick={() => {
                  setDetailInitialTab('stepper');
                  setDetailProject(project);
                }}
                className="bg-white dark:bg-slate-900/90 hover:bg-slate-50/80 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-3xl p-4 sm:p-5 shadow-xl transition space-y-3.5 cursor-pointer group"
              >
                
                {/* Project Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="text-xl flex-shrink-0">{typeInfo.icon}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-sm sm:text-base text-slate-900 dark:text-white tracking-tight">
                          {project.odsNumber}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${typeInfo.badgeClass}`}>
                          {typeInfo.shortLabel}
                        </span>
                        {worksiteName && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <Building2 className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                            <span>{worksiteName}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5 font-medium">
                        {project.title || 'مشروع شبكة ألياف بصرية'}
                      </p>
                    </div>
                  </div>

                  {/* Payment Badge & Stage */}
                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    {isFullyPaid ? (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>مسدد بالكامل ✓</span>
                      </span>
                    ) : project.paymentStatus === 'partial' ? (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/40 flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>مدفوع جزئياً 🟡</span>
                      </span>
                    ) : (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-xl bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/40 flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        <span>غير مسدد 🔴</span>
                      </span>
                    )}

                    <span className={`text-[10px] font-bold px-2 py-1 rounded-xl border ${stageInfo.badgeClass}`}>
                      {stageInfo.shortLabel}
                    </span>
                  </div>
                </div>

                {/* 4 Financial Columns Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 rounded-2xl p-3">
                  
                  {/* Col 1: Total Billed (HT) */}
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">المبلغ (HT):</span>
                    <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white font-mono block mt-0.5">
                      {formatDZD(billed)}
                    </span>
                    <span className="text-[9px] text-slate-500 block truncate">
                      {project.finalInvoiceNumber ? `فاتورة: ${project.finalInvoiceNumber}` : project.proformaNumber ? `بروفورما: ${project.proformaNumber}` : project.proformaAmount ? 'حسب البروفورما (HT)' : 'بانتظار الفاتورة'}
                    </span>
                  </div>

                  {/* Col 2: Retenue de Garantie (5%) */}
                  <div>
                    <span className="text-[10px] text-amber-700 dark:text-amber-300/80 block font-medium">
                      {fin.applyRetenue ? `ضمان الـ ${fin.retenueRate}%:` : 'بدون خصم ضمان (0%):'}
                    </span>
                    <span className="text-sm sm:text-base font-black text-amber-700 dark:text-amber-300 font-mono block mt-0.5">
                      {formatDZD(fin.retenueAmount)}
                    </span>
                    <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-md inline-block mt-0.5 ${rg.badgeClass}`}>
                      {!fin.applyRetenue ? 'معفى 0%' : fin.isRecovered ? 'مسترد ✓' : !project.finalInvoiceDate ? 'بانتظار تاريخ الفاتورة' : rg.isMatured ? 'مستحق الآن ⚡' : `متبقي ${rg.daysRemainingUntilMaturity} يوم`}
                    </span>
                  </div>

                  {/* Col 3: Paid (قداه خلصت) */}
                  <div>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400/80 block font-medium">قداه خلصت:</span>
                    <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-mono block mt-0.5">
                      {formatDZD(paid)}
                    </span>
                    <span className="text-[9px] text-slate-500 dark:text-slate-400 block">
                      {billed > 0 ? `${Math.round((paid / (fin.isRecovered ? billed : (fin.netPayable || billed))) * 100)}% مسدد` : '0%'}
                      {fin.applyRetenue && billed > 0 ? ` • صافي: ${formatDZD(fin.netPayable)}` : ''}
                    </span>
                  </div>

                  {/* Col 4: Remaining (قداه مزلت نسال) */}
                  <div>
                    <span className="text-[10px] text-rose-700 dark:text-rose-400/80 block font-medium">قداه مزلت نسال:</span>
                    <span className="text-sm sm:text-base font-black text-rose-600 dark:text-rose-400 font-mono block mt-0.5">
                      {formatDZD(remaining)}
                    </span>
                    <span className="text-[9px] text-slate-500 dark:text-slate-400 block">
                      {remaining > 0 ? 'مستحق فوري لدى العميل' : fin.pendingRetenue > 0 ? `يبقى ${formatDZD(fin.pendingRetenue)} ضمان 5%` : 'مسدد 100%'}
                    </span>
                  </div>

                </div>

                {/* Footer with Project Details & Fast Action buttons */}
                <div className="flex items-center justify-between text-xs pt-1 flex-wrap gap-2">
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-[11px] flex-wrap">
                    {project.bcNumber && (
                      <span className="font-mono">BC: {project.bcNumber}</span>
                    )}
                    {project.finalInvoiceDate && (
                      <span className="flex items-center gap-1 font-mono">
                        <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                        <span>فاتورة: {formatShortDate(project.finalInvoiceDate)}</span>
                      </span>
                    )}
                    {project.proformaDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDocToPreview({
                            doc: project.proformaDocument!,
                            title: `الفاتورة الشكلية Proforma • ODS ${project.odsNumber}`,
                          });
                        }}
                        className="px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>معاينة البروفورما</span>
                      </button>
                    )}
                    {project.finalInvoiceDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDocToPreview({
                            doc: project.finalInvoiceDocument!,
                            title: `الفاتورة النهائية • ODS ${project.odsNumber}`,
                          });
                        }}
                        className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>معاينة الفاتورة النهائية</span>
                      </button>
                    )}
                    {project.paymentReceiptDocument && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDocToPreview({
                            doc: project.paymentReceiptDocument!,
                            title: `وصل الدفع • ODS ${project.odsNumber}`,
                          });
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>وصل الدفع</span>
                      </button>
                    )}
                    {project.retenueGarantieReceiptDoc && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDocToPreview({
                            doc: project.retenueGarantieReceiptDoc!,
                            title: `وصل استرداد ضمان 5% • ODS ${project.odsNumber}`,
                          });
                        }}
                        className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Eye className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                        <span>وصل 5%</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Fast Recover Guarantee button if matured */}
                    {rg.isMatured && !fin.isRecovered && fin.retenueAmount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => handleRecoverGuarantee(project, e)}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/20 hover:bg-amber-100 dark:hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Check className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        <span>قبض الضمان {fin.retenueRate}%</span>
                      </button>
                    )}

                    {/* Undo Guarantee recovery if accidentally marked recovered */}
                    {fin.isRecovered && (
                      <button
                        type="button"
                        onClick={(e) => handleUnrecoverGuarantee(project, e)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                        title="التراجع عن تسجيل قبض ضمان 5%"
                      >
                        <span>تراجع عن قبض 5% ↩️</span>
                      </button>
                    )}

                    {/* Quick Paid / Unpaid Toggle & Undo */}
                    {isFullyPaid || project.paymentStatus === 'partial' ? (
                      <button
                        type="button"
                        onClick={(e) => handleMarkProjectUnpaid(project, e)}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/40 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                        title="التراجع وإرجاع المشروع إلى غير مسدد"
                      >
                        <span>تراجع إلى غير مسدد ↩️</span>
                      </button>
                    ) : null}

                    {!isFullyPaid && (
                      <button
                        type="button"
                        onClick={(e) => handleMarkProjectPaid(project, e)}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-600/20 hover:bg-emerald-100 dark:hover:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span>تسديد كامل ({fin.applyRetenue ? `${100 - fin.retenueRate}%` : '100%'})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailInitialTab('payment');
                        setDetailProject(project);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sky-700 dark:text-sky-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>تعديل الدفع / 5%</span>
                    </button>

                    <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1 group-hover:translate-x-[-2px] transition text-[11px]">
                      <span>التفاصيل</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODALS */}
      {/* ========================================================================= */}
      {currentDetailProject && (
        <ODSProjectDetailModal
          project={currentDetailProject}
          initialTab={detailInitialTab}
          onClose={() => setDetailProject(null)}
          onEditGeneral={(p) => {
            setProjectToEdit(p);
            setIsEditModalOpen(true);
          }}
          onOpenDocViewer={(doc, title) => setDocToPreview({ doc, title })}
        />
      )}

      {isEditModalOpen && (
        <ODSProjectModal
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setProjectToEdit(null);
          }}
          projectToEdit={projectToEdit}
        />
      )}

      {docToPreview && (
        <ODSDocViewerModal
          document={docToPreview.doc}
          title={docToPreview.title}
          onClose={() => setDocToPreview(null)}
        />
      )}

    </div>
  );
};
