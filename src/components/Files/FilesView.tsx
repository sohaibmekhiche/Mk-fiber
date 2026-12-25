import React, { useState, useMemo } from 'react';
import { 
  FolderKanban, 
  Plus, 
  Search, 
  FileText, 
  Image, 
  Download, 
  Trash2, 
  Eye, 
  Building2, 
  Calendar, 
  Tag, 
  Filter,
  Layers,
  FileCheck,
  Receipt,
  FileSpreadsheet,
  Clock,
  AlertTriangle,
  ShieldCheck,
  Coins,
  Sparkles,
  Loader2,
  BookOpen
} from 'lucide-react';
import { extractDocumentWithAI } from '../../utils/aiDocumentScanner';
import { useApp } from '../../context/AppContext';
import { AppFileRecord, FileCategory, ODSProject, ODSProjectAttachedDoc } from '../../types';
import { formatArabicDate, formatDZD } from '../../utils/formatters';
import { FileModal } from './FileModal';
import { FilePreviewModal } from './FilePreviewModal';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';
import { ODSProjectsList } from './ODSProjectsList';
import { ODSProjectModal } from './ODSProjectModal';
import { ODSProjectDetailModal } from './ODSProjectDetailModal';
import { ODSDocViewerModal } from './ODSDocViewerModal';
import { BulkSmartScanModal } from './BulkSmartScanModal';
import { WorksiteJournalView } from '../Journal/WorksiteJournalView';
import { 
  getODSDaysRemaining, 
  getFranchiseDelayInfo, 
  getPaymentDeadlineInfo, 
  getRetenueGarantieInfo 
} from '../../utils/odsHelpers';
import { resolveDocDataUrl, resolveFileDataUrl } from '../../lib/cloudSync';
import { triggerSmartDownload } from './ZoomableFileViewer';

const CATEGORIES: { id: FileCategory | 'all'; label: string; icon: string }[] = [
  { id: 'all', label: 'الكل', icon: '📂' },
  { id: 'worksites', label: 'ملفات الورشات والشونطيات', icon: '🏗️' },
  { id: 'contracts', label: 'العقود والاتفاقيات', icon: '📜' },
  { id: 'invoices', label: 'الفواتير والوصولات', icon: '🧾' },
  { id: 'administrative', label: 'الوثائق الإدارية', icon: '📋' },
  { id: 'other', label: 'ملفات أخرى', icon: '📁' },
];

interface Props {
  onNavigateToFinances?: () => void;
  initialSection?: 'ods' | 'general' | 'journal';
  initialWorksiteId?: string;
  sectionRequestKey?: number;
}

export const FilesView: React.FC<Props> = ({
  onNavigateToFinances,
  initialSection,
  initialWorksiteId,
  sectionRequestKey,
}) => {
  const { 
    db, 
    selectedWorksiteId, 
    setSelectedWorksiteId, 
    deleteFileRecord,
    deleteODSProject,
    commitBulkDatabase,
    journalEntries,
    showToast 
  } = useApp();

  // Top section switcher: 'ods' for ODS project lifecycle, 'general' for general archives, 'journal' for Journal de Chantier
  const [activeSection, setActiveSection] = useState<'ods' | 'general' | 'journal'>(initialSection || 'ods');

  React.useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection, sectionRequestKey]);

  // General files filters
  const [activeCategory, setActiveCategory] = useState<FileCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // General files modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<AppFileRecord | null>(null);
  const [fileToDelete, setFileToDelete] = useState<AppFileRecord | null>(null);
  const [isBatchCompletingFiles, setIsBatchCompletingFiles] = useState(false);
  const [batchFilesProgress, setBatchFilesProgress] = useState<string | null>(null);

  // ODS Modals State
  const [isODSModalOpen, setIsODSModalOpen] = useState(false);
  const [projectToEdit, setProjectToEdit] = useState<ODSProject | null>(null);
  const [activeODSForDetail, setActiveODSForDetail] = useState<ODSProject | null>(null);
  const [odsToDelete, setOdsToDelete] = useState<ODSProject | null>(null);
  const [docToPreview, setDocToPreview] = useState<{ doc: ODSProjectAttachedDoc; title?: string } | null>(null);
  const [isBulkScanModalOpen, setIsBulkScanModalOpen] = useState(false);

  // Safe arrays
  const safeFiles = db?.files || [];
  const safeWorksites = db?.worksites || [];
  const safeODS = db?.odsProjects || [];

  // ODS Urgent alerts count for the top tab badge (deadlines, franchise delay, payment 45d, 1-yr 5% guarantee)
  const odsUrgentCount = useMemo(() => {
    let count = 0;
    for (const p of safeODS) {
      const days = getODSDaysRemaining(p.calculatedEndDate);
      if (p.currentStage !== 'completed_paid' && (days.isExpired || days.isUrgent)) {
        count++;
        continue;
      }

      if (p.attachementDate && p.franchiseStatus !== 'received') {
        const fInfo = getFranchiseDelayInfo(p.attachementDate, p.franchiseStatus);
        if (fInfo.isWarning || fInfo.isOverdue) {
          count++;
          continue;
        }
      }

      if (p.finalInvoiceDate && p.paymentStatus !== 'paid') {
        const pInfo = getPaymentDeadlineInfo(p.finalInvoiceDate, p.paymentStatus);
        if (pInfo.isWarning || pInfo.isOverdue) {
          count++;
          continue;
        }
      }

      const rg = getRetenueGarantieInfo(p);
      if (rg.isMatured && !rg.isRecovered && rg.retenueAmount > 0) {
        count++;
      }
    }
    return count;
  }, [safeODS]);

  // Keep activeODSForDetail fresh with real-time state from db.odsProjects
  const currentDetailProject = useMemo(() => {
    if (!activeODSForDetail) return null;
    return safeODS.find(p => p.id === activeODSForDetail.id) || activeODSForDetail;
  }, [safeODS, activeODSForDetail]);

  interface LinkedODSDocItem {
    id: string;
    project: ODSProject;
    doc: ODSProjectAttachedDoc;
    category: FileCategory;
    displayTitle: string;
    kindLabel: string;
    referenceNumber?: string;
    documentDate?: string;
    amount?: number;
  }

  // Surface all documents uploaded inside ODS projects (especially Proforma & Final Invoices) in the General Archive too
  const odsLinkedDocs = useMemo<LinkedODSDocItem[]>(() => {
    const items: LinkedODSDocItem[] = [];
    for (const p of safeODS) {
      const pushIfPresent = (
        key: string,
        doc: ODSProjectAttachedDoc | undefined,
        category: FileCategory,
        displayTitle: string,
        kindLabel: string,
        referenceNumber?: string,
        documentDate?: string,
        amount?: number
      ) => {
        if (!doc) return;
        items.push({
          id: `odsdoc-${p.id}-${key}`,
          project: p,
          doc,
          category,
          displayTitle,
          kindLabel,
          referenceNumber,
          documentDate: documentDate || (doc.uploadedAt ? doc.uploadedAt.slice(0, 10) : ''),
          amount,
        });
      };

      pushIfPresent(
        'finalInvoice',
        p.finalInvoiceDocument,
        'invoices',
        `الفاتورة النهائية • ${p.title || p.odsNumber}`,
        'فاتورة نهائية (ODS)',
        p.finalInvoiceNumber,
        p.finalInvoiceDate,
        p.finalInvoiceAmount
      );
      pushIfPresent(
        'proforma',
        p.proformaDocument,
        'invoices',
        `الفاتورة الشكلية (Proforma) • ${p.title || p.odsNumber}`,
        'فاتورة شكلية (ODS)',
        p.proformaNumber,
        p.proformaDate,
        p.proformaAmount
      );
      pushIfPresent(
        'paymentReceipt',
        p.paymentReceiptDocument,
        'invoices',
        `وصل الدفع والتسديد • ${p.title || p.odsNumber}`,
        'وصل دفع (ODS)',
        p.finalInvoiceNumber || p.odsNumber,
        p.paymentDate,
        p.paidAmount
      );
      pushIfPresent(
        'garantieReceipt',
        p.retenueGarantieReceiptDoc,
        'invoices',
        `وصل استرداد ضمان 5% • ${p.title || p.odsNumber}`,
        'وصل ضمان 5% (ODS)',
        p.odsNumber,
        p.retenueGarantieRecoveredDate,
        p.retenueGarantieAmount
      );
      pushIfPresent(
        'ods',
        p.odsDocument,
        'worksites',
        `وثيقة ODS • ${p.title || p.odsNumber}`,
        'أمر بداية الأشغال (ODS)',
        p.odsNumber,
        p.odsDate
      );
      pushIfPresent(
        'bc',
        p.bcDocument,
        'contracts',
        `سند الطلب (BC) • ${p.title || p.odsNumber}`,
        'بون كوموند (BC)',
        p.bcNumber,
        p.bcDate
      );
      pushIfPresent(
        'attachement',
        p.attachementDocument,
        'worksites',
        `محضر الأتشمون • ${p.title || p.odsNumber}`,
        'محضر الأتشمون',
        p.odsNumber,
        p.attachementDate
      );
      pushIfPresent(
        'franchise',
        p.franchiseDocument,
        'administrative',
        `رخصة الفرونشيز • ${p.title || p.odsNumber}`,
        'رخصة الفرونشيز',
        p.franchiseNumber,
        p.franchiseDate
      );
    }
    return items.sort((a, b) => (b.doc.uploadedAt || '').localeCompare(a.doc.uploadedAt || ''));
  }, [safeODS]);

  // Filtered general files
  const filteredFiles = useMemo(() => {
    return safeFiles.filter(file => {
      // Category filter
      if (activeCategory !== 'all' && file.category !== activeCategory) {
        return false;
      }
      // Worksite filter
      if (selectedWorksiteId !== 'all' && file.worksiteId && file.worksiteId !== selectedWorksiteId) {
        return false;
      }
      // Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchName = file.name.toLowerCase().includes(query);
        const matchNotes = (file.notes || '').toLowerCase().includes(query);
        const matchFileName = (file.fileName || '').toLowerCase().includes(query);
        const matchRef = (file.referenceNumber || '').toLowerCase().includes(query);
        const matchParty = (file.supplierOrClient || '').toLowerCase().includes(query);
        if (!matchName && !matchNotes && !matchFileName && !matchRef && !matchParty) {
          return false;
        }
      }
      return true;
    }).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [safeFiles, activeCategory, selectedWorksiteId, searchQuery]);

  // Filtered ODS-linked documents for General Archive & Invoices tab
  const filteredLinkedODSDocs = useMemo(() => {
    return odsLinkedDocs.filter(item => {
      if (activeCategory !== 'all' && item.category !== activeCategory) {
        return false;
      }
      if (selectedWorksiteId !== 'all' && item.project.worksiteId && item.project.worksiteId !== selectedWorksiteId) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchTitle = item.displayTitle.toLowerCase().includes(query);
        const matchOds = (item.project.odsNumber || '').toLowerCase().includes(query);
        const matchFileName = (item.doc.fileName || '').toLowerCase().includes(query);
        const matchRef = (item.referenceNumber || '').toLowerCase().includes(query);
        const matchClient = (item.project.clientName || '').toLowerCase().includes(query);
        if (!matchTitle && !matchOds && !matchFileName && !matchRef && !matchClient) {
          return false;
        }
      }
      return true;
    });
  }, [odsLinkedDocs, activeCategory, selectedWorksiteId, searchQuery]);

  // Category counts (including both general files & ODS-linked documents)
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: safeFiles.length + odsLinkedDocs.length };
    for (const f of safeFiles) {
      counts[f.category] = (counts[f.category] || 0) + 1;
    }
    for (const d of odsLinkedDocs) {
      counts[d.category] = (counts[d.category] || 0) + 1;
    }
    return counts;
  }, [safeFiles, odsLinkedDocs]);

  const getWorksiteName = (id?: string) => {
    if (!id) return '';
    const ws = safeWorksites.find(w => w.id === id);
    return ws ? ws.name : '';
  };

  const getCategoryBadge = (cat: FileCategory) => {
    switch (cat) {
      case 'worksites':
        return { label: 'ورشات وشونطيات', color: 'bg-amber-50 dark:bg-amber-400/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-400/30' };
      case 'contracts':
        return { label: 'عقود واتفاقيات', color: 'bg-purple-50 dark:bg-purple-400/10 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-400/30' };
      case 'invoices':
        return { label: 'فواتير ووصولات', color: 'bg-rose-50 dark:bg-rose-400/10 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-400/30' };
      case 'administrative':
        return { label: 'وثائق إدارية', color: 'bg-sky-50 dark:bg-sky-400/10 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-400/30' };
      default:
        return { label: 'ملفات أخرى', color: 'bg-slate-100 dark:bg-slate-400/10 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700' };
    }
  };

  const handleDownload = async (file: AppFileRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    const resolvedData = await resolveFileDataUrl(file);
    if (!resolvedData) return;

    triggerSmartDownload(
      resolvedData,
      file.fileName || file.name,
      file.fileType === 'pdf' ? 'pdf' : file.fileType === 'image' ? 'jpg' : 'bin'
    );
  };

  const handleDownloadODSDoc = async (doc: ODSProjectAttachedDoc, title: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const resolvedData = await resolveDocDataUrl(doc, true);
    if (!resolvedData) return;

    triggerSmartDownload(
      resolvedData,
      doc.fileName || title,
      doc.fileType === 'pdf' ? 'pdf' : doc.fileType === 'image' ? 'jpg' : 'bin'
    );
  };

  const incompleteGeneralFiles = useMemo(() => {
    return safeFiles.filter(
      (f) => (f.fileData || f.blobRef) && (!f.documentDate || !f.referenceNumber)
    );
  }, [safeFiles]);

  const handleBatchCompleteGeneralFiles = async () => {
    if (isBatchCompletingFiles || incompleteGeneralFiles.length === 0) return;
    setIsBatchCompletingFiles(true);
    setBatchFilesProgress(`جاري فحص (${incompleteGeneralFiles.length}) ملفات بالـ AI...`);

    const patches = new Map<string, Partial<AppFileRecord>>();
    try {
      for (let i = 0; i < incompleteGeneralFiles.length; i++) {
        const f = incompleteGeneralFiles[i];
        setBatchFilesProgress(`قراءة (${i + 1}/${incompleteGeneralFiles.length}): ${f.name}`);
        try {
          const url = await resolveFileDataUrl(f);
          if (!url) continue;
          const data = await extractDocumentWithAI(url, f.fileName, f.category, {
            onProgress: (msg) => setBatchFilesProgress(`${f.name}: ${msg}`),
          });
          const nextPatch: Partial<AppFileRecord> = {};
          const docDate = (data.documentDate || data.finalInvoiceDate || data.proformaDate || data.odsDate || data.paymentDate || '').trim();
          const refNum = (data.referenceNumber || data.finalInvoiceNumber || data.proformaNumber || data.odsNumber || data.bcNumber || '').trim();
          const party = (data.supplierOrClient || data.clientName || '').trim();
          const amt = Number(data.amount ?? data.finalInvoiceAmount ?? data.proformaAmount ?? 0);

          if (!f.documentDate && docDate) nextPatch.documentDate = docDate;
          if (!f.referenceNumber && refNum) nextPatch.referenceNumber = refNum;
          if (!f.supplierOrClient && party) nextPatch.supplierOrClient = party;
          if (!(f.amount && f.amount > 0) && amt > 0) nextPatch.amount = amt;
          if (!f.notes && (data.notes || data.summary)) {
            nextPatch.notes = (data.notes || data.summary || '').trim();
          }

          if (Object.keys(nextPatch).length > 0) {
            nextPatch.aiExtracted = true;
            patches.set(f.id, nextPatch);
          }
        } catch (err) {
          console.warn('Batch complete general file notice:', f.id, err);
        }
      }

      if (patches.size > 0) {
        await commitBulkDatabase((prev) => ({
          ...prev,
          files: (prev.files || []).map((file) => {
            const patch = patches.get(file.id);
            return patch ? { ...file, ...patch, updatedAt: new Date().toISOString() } : file;
          }),
        }), `تم استكمال بيانات (${patches.size}) ملفات بالـ AI وحفظها في السحابة ✓`);
      } else {
        showToast('لم يتم العثور على حقول إضافية ناقصة في الملفات المختارة', 'info');
      }
    } catch (err: any) {
      showToast(err?.message || 'تعذر حفظ التحديثات إلى السحابة', 'error');
    } finally {
      setIsBatchCompletingFiles(false);
      setBatchFilesProgress(null);
    }
  };

  return (
    <div className="space-y-4 text-right" dir="rtl">

      {/* ========================================================================= */}
      {/* 0. SMART BULK DOCUMENT SCANNER & AUTO-ROUTER BANNER                        */}
      {/* ========================================================================= */}
      <div className="bg-gradient-to-l from-amber-50 via-white to-sky-50 dark:from-amber-500/15 dark:via-slate-900 dark:to-sky-500/10 border border-amber-300/80 dark:border-amber-500/35 rounded-3xl p-3.5 sm:p-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-md shadow-amber-500/25 flex-shrink-0">
            <Sparkles className="w-6 h-6 stroke-[2.2]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              عندك وثائق كثيرة؟ سكاني الكل وأرسلها لأماكنها تلقائياً
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              ارفع كل الصور وملفات PDF دفعة واحدة — الذكاء الاصطناعي يفرزها ويربطها بمشاريعها أو يفتح مشروع ODS + ورشة جديدة تلقائياً.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsBulkScanModalOpen(true)}
          className="py-3 px-5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:brightness-105 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-amber-500/25 active:scale-95 transition flex items-center justify-center gap-2 flex-shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 stroke-[2.5]" />
          <span>نسكاني الوثائق وأرسلها تلقائياً ⚡</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 1. TOP SEGMENTED SWITCHER: ODS LIFECYCLE VS GENERAL ARCHIVE VS JOURNAL */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-1.5 shadow-xl grid grid-cols-1 sm:grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => setActiveSection('ods')}
          className={`min-h-[44px] py-2.5 px-3 rounded-2xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSection === 'ods'
              ? 'bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 text-slate-950 shadow-lg shadow-amber-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Clock className={`w-4 h-4 flex-shrink-0 ${activeSection === 'ods' ? 'stroke-[2.5]' : 'text-amber-500 dark:text-amber-400'}`} />
          <span className="truncate">مشاريع الـ ODS</span>
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full flex-shrink-0 ${
            activeSection === 'ods'
              ? 'bg-slate-950/20 text-slate-950 font-black'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            {safeODS.length}
          </span>
          {odsUrgentCount > 0 && (
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping flex-shrink-0" title="تنبيهات عاجلة" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('journal')}
          className={`min-h-[44px] py-2.5 px-3 rounded-2xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSection === 'journal'
              ? 'bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-500 text-slate-950 shadow-lg shadow-emerald-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <BookOpen className={`w-4 h-4 flex-shrink-0 ${activeSection === 'journal' ? 'stroke-[2.5]' : 'text-emerald-600 dark:text-emerald-400'}`} />
          <span className="truncate">📒 دفتر يومية الورشة</span>
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full flex-shrink-0 ${
            activeSection === 'journal'
              ? 'bg-slate-950/20 text-slate-950 font-black'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            {journalEntries.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('general')}
          className={`min-h-[44px] py-2.5 px-3 rounded-2xl font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSection === 'general'
              ? 'bg-gradient-to-r from-sky-400 via-sky-500 to-sky-600 text-slate-950 shadow-lg shadow-sky-500/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <FolderKanban className={`w-4 h-4 flex-shrink-0 ${activeSection === 'general' ? 'stroke-[2.5]' : 'text-sky-600 dark:text-sky-400'}`} />
          <span className="truncate">الأرشيف والملفات</span>
          <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full flex-shrink-0 ${
            activeSection === 'general'
              ? 'bg-slate-950/20 text-slate-950 font-black'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            {safeFiles.length + odsLinkedDocs.length}
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 2. SECTION CONTENT: ODS PROJECTS LIFECYCLE TRACKING */}
      {/* ========================================================================= */}
      {activeSection === 'ods' && (
        <ODSProjectsList
          onOpenAddODS={() => {
            setProjectToEdit(null);
            setIsODSModalOpen(true);
          }}
          onEditODS={(p) => {
            setProjectToEdit(p);
            setIsODSModalOpen(true);
          }}
          onOpenODSDetail={(p) => setActiveODSForDetail(p)}
          onDeleteODS={(p) => setOdsToDelete(p)}
          onPreviewDoc={(doc, title) => setDocToPreview({ doc, title })}
          onOpenProjectFinances={onNavigateToFinances}
        />
      )}

      {/* ========================================================================= */}
      {/* 2B. SECTION CONTENT: WORKSITE JOURNAL DE CHANTIER                         */}
      {/* ========================================================================= */}
      {activeSection === 'journal' && (
        <WorksiteJournalView initialWorksiteId={initialWorksiteId} />
      )}

      {/* ========================================================================= */}
      {/* 3. SECTION CONTENT: GENERAL FILES & ARCHIVE (الملفات العامة) */}
      {/* ========================================================================= */}
      {activeSection === 'general' && (
        <div className="space-y-4">
          
          {/* Top Actions & Filters Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 shadow-xl space-y-3.5">
            
            {/* Search & Add Row */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث في الملفات بالاسم، الملاحظات، أو اسم الملف..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition pl-10"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                {incompleteGeneralFiles.length > 0 && (
                  <button
                    type="button"
                    disabled={isBatchCompletingFiles}
                    onClick={handleBatchCompleteGeneralFiles}
                    className="py-2.5 px-3.5 rounded-2xl bg-purple-50 dark:bg-purple-500/15 hover:bg-purple-100 dark:hover:bg-purple-500/25 border border-purple-300 dark:border-purple-500/40 text-purple-800 dark:text-purple-200 font-black text-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isBatchCompletingFiles ? (
                      <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-purple-300" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-purple-600 dark:text-purple-300" />
                    )}
                    <span>إكمال بيانات الناقصة بالـ AI ({incompleteGeneralFiles.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="py-2.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-lg shadow-amber-400/20 active:scale-95 transition flex items-center justify-center gap-2 flex-shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[3]" />
                  <span>إضافة ملف جديد</span>
                </button>
              </div>
            </div>

            {isBatchCompletingFiles && batchFilesProgress && (
              <div className="p-2.5 rounded-2xl bg-purple-50 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-500/40 text-purple-900 dark:text-purple-200 text-xs flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-purple-400 flex-shrink-0" />
                <span className="break-words leading-relaxed font-bold">{batchFilesProgress}</span>
              </div>
            )}

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-thin">
              {CATEGORIES.map(cat => {
                const count = categoryCounts[cat.id] || 0;
                const isActive = activeCategory === cat.id;

                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold transition flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20'
                        : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-slate-950/30 text-slate-950 font-black' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

          </div>

          {/* Files Grid (General Files + Linked ODS Invoices & Docs) */}
          {filteredFiles.length === 0 && filteredLinkedODSDocs.length === 0 ? (
            <div className="bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 sm:p-12 text-center space-y-4">
              <div className="w-16 h-16 rounded-3xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
                <FolderKanban className="w-8 h-8 stroke-[1.8]" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">لا توجد ملفات مطابقة</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1">
                  لم يتم العثور على أي ملفات في هذا القسم أو باستخدام عبارة البحث المدخلة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="py-2.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-md transition inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>إضافة أول ملف في هذا القسم</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {/* Linked ODS Invoices & Project Documents (automatically visible for preview here too) */}
              {filteredLinkedODSDocs.map(item => {
                const badge = getCategoryBadge(item.category);
                const worksiteName = getWorksiteName(item.project.worksiteId);

                return (
                  <div
                    key={item.id}
                    onClick={() => setDocToPreview({ doc: item.doc, title: item.displayTitle })}
                    className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/30 hover:border-amber-400 rounded-3xl p-4 shadow-xl transition duration-200 cursor-pointer flex flex-col justify-between group active:scale-[0.99] text-right"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${badge.color}`}>
                            {badge.label}
                          </span>
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-400/30 font-mono">
                            ODS {item.project.odsNumber}
                          </span>
                        </div>

                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 uppercase">
                          {item.doc.fileType || 'ملف'}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition">
                          {item.doc.fileType === 'image' ? (
                            <Image className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Receipt className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-300 transition truncate">
                            {item.displayTitle}
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">
                            {item.doc.fileName || item.kindLabel}
                          </p>
                        </div>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-300 font-bold">
                          {item.kindLabel}
                        </span>
                        {item.referenceNumber && (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 font-mono">
                            #{item.referenceNumber}
                          </span>
                        )}
                        {item.amount && item.amount > 0 ? (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                            {formatDZD(item.amount)} HT
                          </span>
                        ) : null}
                      </div>

                      {worksiteName && (
                        <div className="mt-2.5 flex items-center gap-1 text-[11px] text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-500/30 px-2 py-0.5 rounded-lg w-fit">
                          <Building2 className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate max-w-[180px]">ورشة: {worksiteName}</span>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex items-center gap-1 font-mono">
                        <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                        <span>{item.documentDate || '-'}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => handleDownloadODSDoc(item.doc, item.displayTitle, e)}
                          className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                          title="تحميل الوثيقة"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDocToPreview({ doc: item.doc, title: item.displayTitle });
                          }}
                          className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 hover:text-sky-900 dark:hover:text-white font-bold transition flex items-center gap-1 cursor-pointer"
                          title="معاينة الوثيقة"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Standalone General Files */}
              {filteredFiles.map(file => {
                const badge = getCategoryBadge(file.category);
                const worksiteName = getWorksiteName(file.worksiteId);

                return (
                  <div
                    key={file.id}
                    onClick={() => setPreviewFile(file)}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-500/50 rounded-3xl p-4 shadow-xl transition duration-200 cursor-pointer flex flex-col justify-between group active:scale-[0.99] text-right"
                  >
                    <div>
                      {/* Top Badges */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${badge.color}`}>
                          {badge.label}
                        </span>

                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-950 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-800 uppercase">
                          {file.fileType || 'ملف'}
                        </span>
                      </div>

                      {/* File Icon & Name */}
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400 flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition">
                          {file.fileType === 'image' ? (
                            <Image className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <FileText className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-300 transition truncate">
                            {file.name}
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">
                            {file.fileName || 'مرفق'}
                          </p>
                        </div>
                      </div>

                      {(file.referenceNumber || file.supplierOrClient || (file.amount && file.amount > 0)) && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          {file.referenceNumber && (
                            <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 font-mono">
                              #{file.referenceNumber}
                            </span>
                          )}
                          {file.supplierOrClient && (
                            <span className="px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-500/30 text-purple-700 dark:text-purple-200 truncate max-w-[160px]">
                              {file.supplierOrClient}
                            </span>
                          )}
                          {file.amount && file.amount > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono font-bold">
                              {formatDZD(file.amount)} HT
                            </span>
                          )}
                        </div>
                      )}

                      {file.notes && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-1.5 leading-relaxed">
                          {file.notes}
                        </p>
                      )}

                      {worksiteName && (
                        <div className="mt-2.5 flex items-center gap-1 text-[11px] text-sky-700 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-500/30 px-2 py-0.5 rounded-lg w-fit">
                          <Building2 className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate max-w-[180px]">ورشة: {worksiteName}</span>
                        </div>
                      )}
                    </div>

                    {/* Bottom Actions */}
                    <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex items-center gap-1 font-mono">
                        <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                        <span>{file.documentDate || (file.createdAt ? file.createdAt.slice(0, 10) : '')}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        {(file.fileData || file.blobRef) && (
                          <button
                            type="button"
                            onClick={(e) => handleDownload(file, e)}
                            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                            title="تحميل الملف"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewFile(file);
                          }}
                          className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 hover:text-sky-900 dark:hover:text-white font-bold transition flex items-center gap-1 cursor-pointer"
                          title="معاينة الملف"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFileToDelete(file);
                          }}
                          className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
                          title="حذف الملف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. MODALS & POPUPS */}
      {/* ========================================================================= */}

      {/* General File Add Modal */}
      <FileModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        preselectedWorksiteId={selectedWorksiteId !== 'all' ? selectedWorksiteId : undefined}
      />

      {/* General File Preview Modal */}
      <FilePreviewModal
        file={previewFile}
        worksiteName={previewFile?.worksiteId ? getWorksiteName(previewFile.worksiteId) : undefined}
        onClose={() => setPreviewFile(null)}
        onDelete={(id) => {
          deleteFileRecord(id);
          setPreviewFile(null);
        }}
      />

      {/* General File Delete Modal */}
      <ConfirmDeleteModal
        isOpen={!!fileToDelete}
        title="تأكيد حذف الملف"
        message="هل أنت متأكد من رغبتك في حذف هذا الملف نهائياً؟ سيتم إزالته من السحابة ولا يمكن استرجاعه."
        itemDetails={fileToDelete ? `${fileToDelete.name} (${fileToDelete.fileName || 'ملف'})` : undefined}
        confirmLabel="نعم، حذف الملف نهائياً"
        cancelLabel="إلغاء"
        onConfirm={() => {
          if (fileToDelete) {
            deleteFileRecord(fileToDelete.id);
            setFileToDelete(null);
          }
        }}
        onClose={() => setFileToDelete(null)}
      />

      {/* ODS Project Add / Edit Modal */}
      <ODSProjectModal
        isOpen={isODSModalOpen}
        onClose={() => {
          setIsODSModalOpen(false);
          setProjectToEdit(null);
        }}
        projectToEdit={projectToEdit}
        defaultWorksiteId={selectedWorksiteId !== 'all' ? selectedWorksiteId : undefined}
        onOpenDocViewer={(doc, title) => setDocToPreview({ doc, title })}
      />

      {/* ODS Project 5-Stage Interactive Detail Modal */}
      <ODSProjectDetailModal
        project={currentDetailProject}
        onClose={() => setActiveODSForDetail(null)}
        onEditGeneral={(p) => {
          setProjectToEdit(p);
          setIsODSModalOpen(true);
        }}
        onOpenDocViewer={(doc, title) => setDocToPreview({ doc, title })}
      />

      {/* ODS Dedicated In-App Document Viewer (Images with zoom + PDF) */}
      <ODSDocViewerModal
        document={docToPreview ? docToPreview.doc : null}
        title={docToPreview?.title}
        onClose={() => setDocToPreview(null)}
      />

      {/* ODS Project Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!odsToDelete}
        title="تأكيد حذف مشروع الـ ODS"
        message="هل أنت متأكد من رغبتك في حذف هذا المشروع وكافة وثائقه ومراحله؟ سيتم حذف بيانات الـ ODS والأتشمون والفرونشيز والفواتير المرتبطة به."
        itemDetails={odsToDelete ? `ODS N° ${odsToDelete.odsNumber} - ${odsToDelete.clientName || 'مشروع'}` : undefined}
        confirmLabel="نعم، حذف المشروع نهائياً"
        cancelLabel="إلغاء"
        onConfirm={() => {
          if (odsToDelete) {
            deleteODSProject(odsToDelete.id);
            setOdsToDelete(null);
          }
        }}
        onClose={() => setOdsToDelete(null)}
      />

      {/* Bulk Smart Document Scanner & Auto-Router Modal */}
      <BulkSmartScanModal
        isOpen={isBulkScanModalOpen}
        onClose={() => setIsBulkScanModalOpen(false)}
        onOpenProject={(proj) => {
          setActiveSection('ods');
          setActiveODSForDetail(proj);
        }}
      />

    </div>
  );
};
