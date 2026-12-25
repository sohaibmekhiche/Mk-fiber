import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, 
  Clock, 
  Calendar, 
  FileText, 
  Receipt, 
  ShieldCheck, 
  Coins, 
  CheckCircle2, 
  AlertCircle, 
  ChevronLeft, 
  ChevronRight, 
  Download, 
  Eye, 
  Upload, 
  Edit3, 
  Building2, 
  HardHat, 
  Check,
  ShieldAlert,
  ArrowRight,
  AlertTriangle,
  Sparkles,
  Percent,
  CheckCircle,
  Loader2,
  Bot
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ODSProject, ODSProjectAttachedDoc, ODSStage, ODSPaymentStatus, FranchiseStatus, RetenueGarantieStatus } from '../../types';
import { 
  getODSDaysRemaining, 
  getODSStageInfo, 
  calculateODSEndDate,
  calculateDatePlusDays,
  getFranchiseDelayInfo,
  getPaymentDeadlineInfo,
  getRetenueGarantieInfo,
  getODSProjectTypeInfo,
  getRecommendedODSStage,
  getProjectFinancialBreakdown
} from '../../utils/odsHelpers';
import { formatDZD, formatShortDate, formatArabicDate } from '../../utils/formatters';
import {
  extractDocumentWithAI,
  formatAIError,
  prepareUploadedFile,
} from '../../utils/aiDocumentScanner';
import { resolveDocDataUrl } from '../../lib/cloudSync';

export type ODSDetailTab = 'stepper' | 'attachement' | 'franchise' | 'final_invoice' | 'payment' | 'garantie';

interface Props {
  project: ODSProject | null;
  initialTab?: ODSDetailTab;
  onClose: () => void;
  onEditGeneral: (project: ODSProject) => void;
  onOpenDocViewer: (doc: ODSProjectAttachedDoc, title: string) => void;
}

export const ODSProjectDetailModal: React.FC<Props> = ({
  project,
  initialTab,
  onClose,
  onEditGeneral,
  onOpenDocViewer,
}) => {
  const { db, updateODSProject } = useApp();
  const safeWorksites = db?.worksites || [];

  const [activeTab, setActiveTab] = useState<ODSDetailTab>(initialTab || 'stepper');

  // Stage 2: Attachement & Proforma form state (Montants HT للفواتير فقط، الأتشمون بدون مبلغ)
  const [attachementDate, setAttachementDate] = useState('');
  const [proformaNumber, setProformaNumber] = useState('');
  const [proformaDate, setProformaDate] = useState('');
  const [proformaAmount, setProformaAmount] = useState<number>(0);
  const [attachementDoc, setAttachementDoc] = useState<ODSProjectAttachedDoc | undefined>(undefined);
  const [proformaDoc, setProformaDoc] = useState<ODSProjectAttachedDoc | undefined>(undefined);

  // Stage 3: Franchise form state
  const [franchiseStatus, setFranchiseStatus] = useState<FranchiseStatus>('waiting');
  const [franchiseNumber, setFranchiseNumber] = useState('');
  const [franchiseDate, setFranchiseDate] = useState('');
  const [franchiseDoc, setFranchiseDoc] = useState<ODSProjectAttachedDoc | undefined>(undefined);

  // Stage 4: Final Invoice form state
  const [finalInvoiceNumber, setFinalInvoiceNumber] = useState('');
  const [finalInvoiceDate, setFinalInvoiceDate] = useState('');
  const [finalInvoiceAmount, setFinalInvoiceAmount] = useState<number>(0);
  const [finalInvoiceDoc, setFinalInvoiceDoc] = useState<ODSProjectAttachedDoc | undefined>(undefined);

  // Retenue de Garantie (5%) state
  const [applyRetenueGarantie, setApplyRetenueGarantie] = useState<boolean>(true);
  const [retenueGarantieRate, setRetenueGarantieRate] = useState<number>(5);
  const [retenueGarantieStatus, setRetenueGarantieStatus] = useState<RetenueGarantieStatus>('pending');
  const [retenueGarantieRecoveredDate, setRetenueGarantieRecoveredDate] = useState<string>('');
  const [retenueGarantieReceiptDoc, setRetenueGarantieReceiptDoc] = useState<ODSProjectAttachedDoc | undefined>(undefined);

  // Stage 5: Payment form state
  const [paymentStatus, setPaymentStatus] = useState<ODSPaymentStatus>('unpaid');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<any>('bank');
  const [paymentReceiptDoc, setPaymentReceiptDoc] = useState<ODSProjectAttachedDoc | undefined>(undefined);

  // AI Document Reading State
  const [aiExtractingDoc, setAiExtractingDoc] = useState<string | null>(null);
  const [aiProgressNote, setAiProgressNote] = useState<string | null>(null);
  const [aiExtractMessage, setAiExtractMessage] = useState<string | null>(null);
  const loadedProjectIdRef = React.useRef<string | null>(null);

  const scanStageDocumentWithAI = async (
    docOrUrl: string | ODSProjectAttachedDoc, 
    fileName: string | undefined, 
    category: 'ods' | 'invoice' | 'proforma' | 'attachement' | 'franchise' | 'payment' | 'garantie' | 'general',
    allowDeepRetry = false
  ) => {
    setAiExtractingDoc(category);
    setAiProgressNote(null);
    setAiExtractMessage(null);
    try {
      const resolvedUrl = typeof docOrUrl === 'string' ? docOrUrl : await resolveDocDataUrl(docOrUrl);
      if (!resolvedUrl) {
        setAiExtractMessage('تعذر تحميل الوثيقة من السحابة للقراءة.');
        return;
      }
      const hintCat = category === 'invoice' ? 'final_invoice' : category === 'ods' ? 'ODS' : category;
      const data = await extractDocumentWithAI(resolvedUrl, fileName, hintCat, {
        maxDeepRetries: allowDeepRetry ? 1 : 0,
        onProgress: (msg) => setAiProgressNote(msg),
      });
      const filled: string[] = [];
      const autoPatch: Partial<ODSProject> = {};

      if (category === 'ods') {
        if (data.odsNumber?.trim() && (!project?.odsNumber || /^(?:AUTO|BC|PF|FAC)-/i.test(project.odsNumber))) {
          autoPatch.odsNumber = data.odsNumber.trim();
          filled.push(`رقم ODS (${data.odsNumber.trim()})`);
        }
        if (data.odsDate) {
          autoPatch.odsDate = data.odsDate;
          filled.push(`تاريخ ODS (${data.odsDate})`);
        }
        if (data.receptionDate) {
          autoPatch.receptionDate = data.receptionDate;
          filled.push(`الاستلام بالداتور (${data.receptionDate})`);
        }
        if (data.durationDays && data.durationDays > 0) {
          autoPatch.durationDays = data.durationDays;
          filled.push(`المدة (${data.durationDays} يوم)`);
        }
        const recBase = data.receptionDate || project?.receptionDate;
        const durBase = Number(data.durationDays || project?.durationDays || 0);
        if (recBase && durBase > 0) {
          autoPatch.calculatedEndDate = calculateODSEndDate(recBase, durBase);
        }
        if (data.bcNumber?.trim()) {
          autoPatch.bcNumber = data.bcNumber.trim();
          filled.push(`BC (${data.bcNumber.trim()})`);
        }
        if (data.bcDate) {
          autoPatch.bcDate = data.bcDate;
        }
      }

      if (category === 'invoice' || category === 'general') {
        const invNum = data.finalInvoiceNumber || data.referenceNumber;
        if (invNum) {
          setFinalInvoiceNumber(invNum);
          autoPatch.finalInvoiceNumber = invNum;
          filled.push(`رقم الفاتورة (${invNum})`);
        }
        const invDate = data.finalInvoiceDate || data.documentDate;
        if (invDate) {
          setFinalInvoiceDate(invDate);
          autoPatch.finalInvoiceDate = invDate;
          if (applyRetenueGarantie) {
            autoPatch.retenueGarantieDueDate = calculateDatePlusDays(invDate, 365);
          }
          filled.push(`تاريخ الفاتورة (${invDate})`);
        }
        if (data.finalInvoiceAmount || data.amount) {
          const amt = Number(data.finalInvoiceAmount || data.amount);
          setFinalInvoiceAmount(amt);
          autoPatch.finalInvoiceAmount = amt;
          const rate = Number(retenueGarantieRate ?? 5);
          const rgAmt = applyRetenueGarantie && amt > 0 ? Math.round(amt * (rate / 100) * 100) / 100 : 0;
          const netAmt = Math.max(0, Math.round((amt - rgAmt) * 100) / 100);
          autoPatch.retenueGarantieAmount = rgAmt;
          autoPatch.netPayableAmount = netAmt;
          filled.push(`المبلغ HT (${formatDZD(amt)})`);
        }
        // Always extract Franchise N° and date cited inside Final Invoice!
        if (data.franchiseNumber?.trim()) {
          const frNum = data.franchiseNumber.trim();
          setFranchiseNumber(frNum);
          setFranchiseStatus('received');
          autoPatch.franchiseNumber = frNum;
          autoPatch.franchiseStatus = 'received';
          filled.push(`رقم الفرونشيز (${frNum})`);
        }
        if (data.franchiseDate?.trim()) {
          const frDate = data.franchiseDate.trim();
          setFranchiseDate(frDate);
          setFranchiseStatus('received');
          autoPatch.franchiseDate = frDate;
          autoPatch.franchiseStatus = 'received';
          filled.push(`تاريخ الفرونشيز (${frDate})`);
        }
      }

      if (category === 'proforma' || category === 'general') {
        const profNum = data.proformaNumber || data.referenceNumber;
        if (profNum) {
          setProformaNumber(profNum);
          autoPatch.proformaNumber = profNum;
          filled.push(`رقم البروفورما (${profNum})`);
        }
        const profDate = data.proformaDate || data.documentDate;
        if (profDate) {
          setProformaDate(profDate);
          autoPatch.proformaDate = profDate;
          filled.push(`تاريخ البروفورما (${profDate})`);
        }
        if (data.proformaAmount || data.amount) {
          const amt = Number(data.proformaAmount || data.amount);
          setProformaAmount(amt);
          autoPatch.proformaAmount = amt;
          filled.push(`المبلغ HT (${formatDZD(amt)})`);
        }
      }

      if (category === 'attachement') {
        const attDate = data.attachementDate || data.documentDate;
        if (attDate) {
          setAttachementDate(attDate);
          autoPatch.attachementDate = attDate;
          filled.push(`تاريخ الأتشمون (${attDate})`);
        }
      }

      if (category === 'franchise') {
        const frNum = data.franchiseNumber || data.referenceNumber;
        if (frNum) {
          setFranchiseNumber(frNum);
          setFranchiseStatus('received');
          autoPatch.franchiseNumber = frNum;
          autoPatch.franchiseStatus = 'received';
          filled.push(`رقم الفرونشيز (${frNum})`);
        }
        const frDate = data.franchiseDate || data.documentDate;
        if (frDate) {
          setFranchiseDate(frDate);
          setFranchiseStatus('received');
          autoPatch.franchiseDate = frDate;
          autoPatch.franchiseStatus = 'received';
          filled.push(`تاريخ الفرونشيز (${frDate})`);
        }
      }

      if (category === 'payment') {
        const pDate = data.paymentDate || data.documentDate;
        if (pDate) {
          setPaymentDate(pDate);
          autoPatch.paymentDate = pDate;
          filled.push(`تاريخ الدفع (${pDate})`);
        }
        if (data.amount) {
          const amt = Number(data.amount);
          setPaidAmount(amt);
          setPaymentStatus('paid');
          autoPatch.paidAmount = amt;
          autoPatch.paymentStatus = 'paid';
          autoPatch.currentStage = 'completed_paid';
          filled.push(`المبلغ المسدد (${formatDZD(amt)})`);
        }
      }

      if (category === 'garantie') {
        const recDate = data.retenueRecoveredDate || data.documentDate;
        if (recDate) {
          setRetenueGarantieRecoveredDate(recDate);
          setRetenueGarantieStatus('recovered');
          autoPatch.retenueGarantieRecoveredDate = recDate;
          autoPatch.retenueGarantieStatus = 'recovered';
          filled.push(`تاريخ الاسترداد (${recDate})`);
        }
      }

      if (project && Object.keys(autoPatch).length > 0) {
        updateODSProject(project.id, autoPatch);
      }

      setAiExtractMessage(
        filled.length > 0 
          ? `تم استخراج البيانات وحفظها تلقائياً: ${filled.join(' • ')} ✨`
          : 'تم فحص الوثيقة بالذكاء الاصطناعي بنجاح'
      );
    } catch (err: any) {
      setAiExtractMessage(`خطأ: ${formatAIError(err?.message || 'فشلت المعالجة')}`);
    } finally {
      setAiExtractingDoc(null);
      setAiProgressNote(null);
    }
  };

  useEffect(() => {
    if (!project) {
      loadedProjectIdRef.current = null;
      return;
    }

    // Only hydrate full form state when opening a new/different project so live snapshots never wipe unsaved edits
    if (loadedProjectIdRef.current !== project.id) {
      loadedProjectIdRef.current = project.id;

      setAttachementDate(project.attachementDate || '');
      setProformaNumber(project.proformaNumber || '');
      setProformaDate(project.proformaDate || '');
      setProformaAmount(project.proformaAmount || 0);
      setAttachementDoc(project.attachementDocument);
      setProformaDoc(project.proformaDocument);

      setFranchiseStatus(project.franchiseStatus || 'waiting');
      setFranchiseNumber(project.franchiseNumber || '');
      setFranchiseDate(project.franchiseDate || '');
      setFranchiseDoc(project.franchiseDocument);

      setFinalInvoiceNumber(project.finalInvoiceNumber || '');
      setFinalInvoiceDate(project.finalInvoiceDate || '');
      setFinalInvoiceAmount(project.finalInvoiceAmount || project.proformaAmount || 0);
      setFinalInvoiceDoc(project.finalInvoiceDocument);

      setApplyRetenueGarantie(project.applyRetenueGarantie ?? true);
      setRetenueGarantieRate(project.retenueGarantieRate ?? 5);
      setRetenueGarantieStatus(project.retenueGarantieStatus || 'pending');
      setRetenueGarantieRecoveredDate(project.retenueGarantieRecoveredDate || '');
      setRetenueGarantieReceiptDoc(project.retenueGarantieReceiptDoc);

      const pStatus = project.paymentStatus || 'unpaid';
      setPaymentStatus(pStatus);
      const breakdown = getProjectFinancialBreakdown(project);
      if (pStatus === 'unpaid') {
        setPaidAmount(0);
      } else if (project.paidAmount !== undefined && project.paidAmount !== null && Number(project.paidAmount) > 0) {
        setPaidAmount(Number(project.paidAmount));
      } else if (pStatus === 'paid') {
        setPaidAmount(breakdown.netPayable);
      } else {
        setPaidAmount(0);
      }
      setPaymentDate(project.paymentDate || '');
      setPaymentMethod(project.paymentMethod || 'bank');
      setPaymentReceiptDoc(project.paymentReceiptDocument);
    }
  }, [project]);

  useEffect(() => {
    if (project?.id) {
      setActiveTab(initialTab || 'stepper');
    }
  }, [project?.id, initialTab]);

  // Compute attached docs still missing dates/numbers so user can trigger AI completion on demand via button
  const incompleteDocsTasks = useMemo(() => {
    if (!project) return [];
    const tasks: {
      doc: ODSProjectAttachedDoc;
      cat: 'ods' | 'attachement' | 'proforma' | 'franchise' | 'invoice' | 'payment' | 'garantie';
    }[] = [];

    if (
      project.odsDocument &&
      (project.odsDocument.dataUrl || project.odsDocument.blobRef) &&
      (!project.odsDate || !project.receptionDate || !project.bcNumber || project.receptionDate === project.odsDate)
    ) {
      tasks.push({ doc: project.odsDocument, cat: 'ods' });
    }
    if (
      project.attachementDocument &&
      (project.attachementDocument.dataUrl || project.attachementDocument.blobRef) &&
      !project.attachementDate
    ) {
      tasks.push({ doc: project.attachementDocument, cat: 'attachement' });
    }
    if (
      project.proformaDocument &&
      (project.proformaDocument.dataUrl || project.proformaDocument.blobRef) &&
      (!project.proformaNumber || !project.proformaDate || !(Number(project.proformaAmount) > 0))
    ) {
      tasks.push({ doc: project.proformaDocument, cat: 'proforma' });
    }
    if (
      project.franchiseDocument &&
      (project.franchiseDocument.dataUrl || project.franchiseDocument.blobRef) &&
      (!project.franchiseNumber || !project.franchiseDate)
    ) {
      tasks.push({ doc: project.franchiseDocument, cat: 'franchise' });
    }
    if (
      project.finalInvoiceDocument &&
      (project.finalInvoiceDocument.dataUrl || project.finalInvoiceDocument.blobRef) &&
      (!project.finalInvoiceNumber ||
        !project.finalInvoiceDate ||
        !(Number(project.finalInvoiceAmount) > 0) ||
        !project.franchiseNumber ||
        !project.franchiseDate)
    ) {
      tasks.push({ doc: project.finalInvoiceDocument, cat: 'invoice' });
    }
    if (
      project.paymentReceiptDocument &&
      (project.paymentReceiptDocument.dataUrl || project.paymentReceiptDocument.blobRef) &&
      (!project.paymentDate || !(Number(project.paidAmount) > 0))
    ) {
      tasks.push({ doc: project.paymentReceiptDocument, cat: 'payment' });
    }
    if (
      project.retenueGarantieReceiptDoc &&
      (project.retenueGarantieReceiptDoc.dataUrl || project.retenueGarantieReceiptDoc.blobRef) &&
      !project.retenueGarantieRecoveredDate
    ) {
      tasks.push({ doc: project.retenueGarantieReceiptDoc, cat: 'garantie' });
    }
    return tasks;
  }, [project]);

  const handleCompleteProjectDocsWithAI = async () => {
    if (!project || aiExtractingDoc || incompleteDocsTasks.length === 0) return;

    const combinedPatch: Partial<ODSProject> = {};
    const filledLabels: string[] = [];

    try {
      for (const t of incompleteDocsTasks) {
        setAiExtractingDoc(t.cat);
        setAiProgressNote('جاري فحص الوثائق المرفقة لإكمال التواريخ والأرقام الناقصة...');
        const url = await resolveDocDataUrl(t.doc);
        if (!url) continue;

        const hint = t.cat === 'invoice' ? 'final_invoice' : t.cat === 'ods' ? 'ODS' : t.cat;
        const data = await extractDocumentWithAI(url, t.doc.fileName, hint, {
          maxDeepRetries: 1,
          onProgress: (msg) => setAiProgressNote(msg),
        });

        if (t.cat === 'ods') {
          if (data.odsDate && !project.odsDate) {
            combinedPatch.odsDate = data.odsDate;
            filledLabels.push('تاريخ ODS');
          }
          if (
            data.receptionDate &&
            (!project.receptionDate ||
              (project.odsDate && project.receptionDate === project.odsDate && data.receptionDate !== project.odsDate))
          ) {
            combinedPatch.receptionDate = data.receptionDate;
            filledLabels.push('ختم الداتور');
          }
          if (data.durationDays && data.durationDays > 0 && !project.durationDays) {
            combinedPatch.durationDays = data.durationDays;
          }
          const recBase = combinedPatch.receptionDate || project.receptionDate;
          const durBase = Number(combinedPatch.durationDays || project.durationDays || 0);
          if (recBase && durBase > 0) {
            combinedPatch.calculatedEndDate = calculateODSEndDate(recBase, durBase);
          }
          if (data.bcNumber?.trim() && !project.bcNumber) {
            combinedPatch.bcNumber = data.bcNumber.trim();
            filledLabels.push('BC');
          }
        } else if (t.cat === 'attachement') {
          const attD = data.attachementDate || data.documentDate;
          if (attD && !project.attachementDate) {
            combinedPatch.attachementDate = attD;
            setAttachementDate(attD);
            filledLabels.push('تاريخ الأتشمون');
          }
        } else if (t.cat === 'proforma') {
          const pfN = data.proformaNumber || data.referenceNumber;
          const pfD = data.proformaDate || data.documentDate;
          const pfA = Number(data.proformaAmount || data.amount || 0);
          if (pfN && !project.proformaNumber) {
            combinedPatch.proformaNumber = pfN;
            setProformaNumber(pfN);
            filledLabels.push('رقم البروفورما');
          }
          if (pfD && !project.proformaDate) {
            combinedPatch.proformaDate = pfD;
            setProformaDate(pfD);
            filledLabels.push('تاريخ البروفورما');
          }
          if (pfA > 0 && !(Number(project.proformaAmount) > 0)) {
            combinedPatch.proformaAmount = pfA;
            setProformaAmount(pfA);
            filledLabels.push('مبلغ البروفورما');
          }
        } else if (t.cat === 'franchise') {
          const frN = data.franchiseNumber || data.referenceNumber;
          const frD = data.franchiseDate || data.documentDate;
          if (frN && !project.franchiseNumber && !combinedPatch.franchiseNumber) {
            combinedPatch.franchiseNumber = frN;
            combinedPatch.franchiseStatus = 'received';
            setFranchiseNumber(frN);
            setFranchiseStatus('received');
            filledLabels.push('رقم الفرونشيز');
          }
          if (frD && !project.franchiseDate && !combinedPatch.franchiseDate) {
            combinedPatch.franchiseDate = frD;
            combinedPatch.franchiseStatus = 'received';
            setFranchiseDate(frD);
            setFranchiseStatus('received');
            filledLabels.push('تاريخ الفرونشيز');
          }
        } else if (t.cat === 'invoice') {
          const invN = data.finalInvoiceNumber || data.referenceNumber;
          const invD = data.finalInvoiceDate || data.documentDate;
          const invA = Number(data.finalInvoiceAmount || data.amount || 0);
          if (invN && !project.finalInvoiceNumber) {
            combinedPatch.finalInvoiceNumber = invN;
            setFinalInvoiceNumber(invN);
            filledLabels.push('رقم الفاتورة');
          }
          if (invD && !project.finalInvoiceDate) {
            combinedPatch.finalInvoiceDate = invD;
            setFinalInvoiceDate(invD);
            if (project.applyRetenueGarantie ?? true) {
              combinedPatch.retenueGarantieDueDate = calculateDatePlusDays(invD, 365);
            }
            filledLabels.push('تاريخ الفاتورة');
          }
          if (invA > 0 && !(Number(project.finalInvoiceAmount) > 0)) {
            combinedPatch.finalInvoiceAmount = invA;
            setFinalInvoiceAmount(invA);
            const rate = Number(project.retenueGarantieRate ?? 5);
            const applyRg = project.applyRetenueGarantie ?? true;
            const rgAmt = applyRg ? Math.round(invA * (rate / 100) * 100) / 100 : 0;
            combinedPatch.retenueGarantieAmount = rgAmt;
            combinedPatch.netPayableAmount = Math.max(0, Math.round((invA - rgAmt) * 100) / 100);
            filledLabels.push('مبلغ الفاتورة HT');
          }
          if (data.franchiseNumber?.trim() && !project.franchiseNumber && !combinedPatch.franchiseNumber) {
            const frN = data.franchiseNumber.trim();
            combinedPatch.franchiseNumber = frN;
            combinedPatch.franchiseStatus = 'received';
            setFranchiseNumber(frN);
            setFranchiseStatus('received');
            filledLabels.push(`رقم الفرونشيز (${frN})`);
          }
          if (data.franchiseDate?.trim() && !project.franchiseDate && !combinedPatch.franchiseDate) {
            const frD = data.franchiseDate.trim();
            combinedPatch.franchiseDate = frD;
            combinedPatch.franchiseStatus = 'received';
            setFranchiseDate(frD);
            setFranchiseStatus('received');
            filledLabels.push(`تاريخ الفرونشيز (${frD})`);
          }
        } else if (t.cat === 'payment') {
          const pD = data.paymentDate || data.documentDate;
          const pA = Number(data.amount || 0);
          if (pD && !project.paymentDate) {
            combinedPatch.paymentDate = pD;
            setPaymentDate(pD);
            filledLabels.push('تاريخ الدفع');
          }
          if (pA > 0 && !(Number(project.paidAmount) > 0)) {
            combinedPatch.paidAmount = pA;
            combinedPatch.paymentStatus = 'paid';
            setPaidAmount(pA);
            setPaymentStatus('paid');
            filledLabels.push('المبلغ المدفوع');
          }
        } else if (t.cat === 'garantie') {
          const rgD = data.retenueRecoveredDate || data.documentDate;
          if (rgD && !project.retenueGarantieRecoveredDate) {
            combinedPatch.retenueGarantieRecoveredDate = rgD;
            combinedPatch.retenueGarantieStatus = 'recovered';
            setRetenueGarantieRecoveredDate(rgD);
            setRetenueGarantieStatus('recovered');
            filledLabels.push('تاريخ استرداد الضمان');
          }
        }
      }

      if (Object.keys(combinedPatch).length > 0) {
        updateODSProject(project.id, combinedPatch);
        setAiExtractMessage(`تم إكمال البيانات الناقصة بالـ AI: ${filledLabels.join(' • ')} ✨`);
      } else {
        setAiExtractMessage('تم فحص الوثائق المرفقة ولم يتم العثور على حقول إضافية قابلة للاستخراج.');
      }
    } catch (err: any) {
      setAiExtractMessage(`خطأ: ${formatAIError(err?.message || 'فشلت المعالجة')}`);
    } finally {
      setAiExtractingDoc(null);
      setAiProgressNote(null);
    }
  };

  if (!project) return null;

  const worksite = safeWorksites.find(w => w.id === project.worksiteId);
  const daysInfo = getODSDaysRemaining(project.calculatedEndDate);
  const stageInfo = getODSStageInfo(project.currentStage);
  const franchiseDelay = getFranchiseDelayInfo(project.attachementDate, project.franchiseStatus);
  const paymentDeadline = getPaymentDeadlineInfo(project.finalInvoiceDate, project.paymentStatus);
  const rgInfo = getRetenueGarantieInfo({
    ...project,
    finalInvoiceAmount: Number(finalInvoiceAmount) || project.finalInvoiceAmount,
    finalInvoiceDate,
    applyRetenueGarantie,
    retenueGarantieRate,
    retenueGarantieStatus,
  });
  const liveFin = getProjectFinancialBreakdown({
    ...project,
    proformaAmount: Number(proformaAmount) || project.proformaAmount,
    finalInvoiceAmount: Number(finalInvoiceAmount) || project.finalInvoiceAmount,
    applyRetenueGarantie,
    retenueGarantieRate,
    retenueGarantieStatus,
    paymentStatus,
    paidAmount,
  });

  // File upload helper using unified compression, PDF normalization, instant cloud save & AI extraction
  const handleGenericFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onSetDoc: (doc: ODSProjectAttachedDoc) => void,
    defaultName: string,
    category: 'invoice' | 'proforma' | 'attachement' | 'franchise' | 'payment' | 'garantie' | 'general' | undefined,
    docFieldKey: keyof ODSProject
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAiExtractMessage(null);
    try {
      const prepared = await prepareUploadedFile(file);
      const attachedDoc: ODSProjectAttachedDoc = {
        name: defaultName,
        dataUrl: prepared.dataUrl,
        fileName: prepared.fileName,
        fileType: prepared.fileType === 'pdf' ? 'pdf' : prepared.fileType === 'image' ? 'image' : 'document',
        fileSize: prepared.fileSize,
        uploadedAt: new Date().toISOString(),
      };
      onSetDoc(attachedDoc);

      // Immediately persist the uploaded document so closing the modal never loses it
      const immediatePatch: Partial<ODSProject> = {
        [docFieldKey]: attachedDoc,
      } as Partial<ODSProject>;

      if (docFieldKey === 'attachementDocument' || docFieldKey === 'proformaDocument') {
        if (project.currentStage === 'execution' || project.currentStage === 'attachement_proforma') {
          immediatePatch.currentStage = 'waiting_franchise';
        }
      } else if (docFieldKey === 'franchiseDocument') {
        setFranchiseStatus('received');
        immediatePatch.franchiseStatus = 'received';
        if (['execution', 'attachement_proforma', 'waiting_franchise'].includes(project.currentStage)) {
          immediatePatch.currentStage = 'final_invoice';
        }
      } else if (docFieldKey === 'finalInvoiceDocument') {
        if (['execution', 'attachement_proforma', 'waiting_franchise', 'final_invoice'].includes(project.currentStage)) {
          immediatePatch.currentStage = 'waiting_payment';
        }
      }

      updateODSProject(project.id, immediatePatch);

      if (category) {
        await scanStageDocumentWithAI(prepared.dataUrl, prepared.fileName, category);
      }
    } catch (err: any) {
      setAiExtractMessage(`خطأ: ${formatAIError(err?.message || 'تعذر قراءة الملف المرفق.')}`);
    }
  };

  const handleRemoveStageDoc = (
    docFieldKey: keyof ODSProject,
    onClearDoc: (doc: undefined) => void
  ) => {
    onClearDoc(undefined);
    updateODSProject(project.id, { [docFieldKey]: undefined } as Partial<ODSProject>);
  };

  // Save Stage 2
  const handleSaveStage2 = () => {
    let nextStage: ODSStage = project.currentStage;
    if (attachementDoc || proformaDoc || attachementDate || proformaAmount > 0) {
      if (project.currentStage === 'execution' || project.currentStage === 'attachement_proforma') {
        nextStage = 'waiting_franchise';
      }
    }
    updateODSProject(project.id, {
      attachementDate,
      proformaNumber,
      proformaDate,
      proformaAmount: Number(proformaAmount) || 0,
      attachementDocument: attachementDoc,
      proformaDocument: proformaDoc,
      currentStage: nextStage,
    });
    setActiveTab('stepper');
  };

  // Save Stage 3: Franchise
  const handleSaveStage3 = () => {
    let nextStage: ODSStage = project.currentStage;
    if (franchiseStatus === 'received' || franchiseDoc) {
      if (project.currentStage === 'waiting_franchise') {
        nextStage = 'final_invoice';
      }
    }
    updateODSProject(project.id, {
      franchiseStatus,
      franchiseNumber,
      franchiseDate,
      franchiseDocument: franchiseDoc,
      currentStage: nextStage,
    });
    setActiveTab('stepper');
  };

  // Save Stage 4: Final Invoice & 5% Retenue de Garantie (Preserving centimes / الكسور العشرية)
  const handleSaveStage4 = () => {
    let nextStage: ODSStage = project.currentStage;
    if (finalInvoiceNumber || finalInvoiceDoc) {
      if (project.currentStage === 'final_invoice') {
        nextStage = 'waiting_payment';
      }
    }
    const amt = Number(finalInvoiceAmount) || 0;
    const rate = Number(retenueGarantieRate ?? 5);
    const rgAmt = applyRetenueGarantie && amt > 0 ? Math.round(amt * (rate / 100) * 100) / 100 : 0;
    const netAmt = Math.max(0, Math.round((amt - rgAmt) * 100) / 100);
    const dueDate = finalInvoiceDate ? calculateDatePlusDays(finalInvoiceDate, 365) : '';

    updateODSProject(project.id, {
      finalInvoiceNumber,
      finalInvoiceDate,
      finalInvoiceAmount: amt,
      finalInvoiceDocument: finalInvoiceDoc,
      applyRetenueGarantie,
      retenueGarantieRate: rate,
      retenueGarantieAmount: rgAmt,
      netPayableAmount: netAmt,
      retenueGarantieDueDate: dueDate,
      retenueGarantieStatus: applyRetenueGarantie ? (retenueGarantieStatus || 'pending') : 'pending',
      currentStage: nextStage,
    });
    setActiveTab('stepper');
  };

  // Save Stage 5: Payment (Supports paid, partial, and full undo to unpaid)
  const handleSaveStage5 = () => {
    const candidateProject: ODSProject = {
      ...project,
      finalInvoiceNumber: finalInvoiceNumber || project.finalInvoiceNumber,
      finalInvoiceDocument: finalInvoiceDoc || project.finalInvoiceDocument,
      finalInvoiceAmount: Number(finalInvoiceAmount) || project.finalInvoiceAmount,
      proformaAmount: Number(proformaAmount) || project.proformaAmount,
      applyRetenueGarantie,
      retenueGarantieRate,
      paymentStatus,
    };

    const nextStage: ODSStage =
      paymentStatus === 'paid'
        ? 'completed_paid'
        : getRecommendedODSStage(candidateProject);

    const calcBreakdown = getProjectFinancialBreakdown(candidateProject);
    const finalPaid =
      paymentStatus === 'unpaid'
        ? 0
        : paymentStatus === 'paid'
        ? (Number(paidAmount) > 0 ? Number(paidAmount) : calcBreakdown.netPayable)
        : Math.max(0, Number(paidAmount) || 0);

    updateODSProject(project.id, {
      paymentStatus,
      paidAmount: finalPaid,
      paymentDate: paymentStatus === 'unpaid' ? '' : paymentDate,
      paymentMethod,
      paymentReceiptDocument: paymentReceiptDoc,
      applyRetenueGarantie,
      retenueGarantieRate: Number(retenueGarantieRate ?? 5),
      retenueGarantieAmount: calcBreakdown.retenueAmount,
      netPayableAmount: calcBreakdown.netPayable,
      currentStage: nextStage,
    });
    setActiveTab('stepper');
  };

  // Save Retenue de Garantie (5%)
  const handleSaveGarantie = () => {
    const rate = Number(retenueGarantieRate ?? 5);
    const baseAmt =
      Number(finalInvoiceAmount) ||
      Number(project.finalInvoiceAmount) ||
      Number(proformaAmount) ||
      Number(project.proformaAmount) ||
      0;
    const rgAmt = applyRetenueGarantie && baseAmt > 0 ? Math.round(baseAmt * (rate / 100) * 100) / 100 : 0;
    const netAmt = Math.max(0, Math.round((baseAmt - rgAmt) * 100) / 100);

    updateODSProject(project.id, {
      applyRetenueGarantie,
      retenueGarantieRate: rate,
      retenueGarantieAmount: rgAmt,
      netPayableAmount: netAmt,
      retenueGarantieStatus: applyRetenueGarantie ? retenueGarantieStatus : 'pending',
      retenueGarantieRecoveredDate: applyRetenueGarantie && retenueGarantieStatus === 'recovered' ? retenueGarantieRecoveredDate : '',
      retenueGarantieReceiptDoc,
    });
    setActiveTab('stepper');
  };

  // Stepper steps configuration
  const STEPS: { id: string; label: string; icon: string; tab: any; badge?: string }[] = [
    { id: 'execution', label: '1. أمر الـ ODS والأشغال', icon: '🏗️', tab: 'stepper' },
    { id: 'attachement_proforma', label: '2. الأتشمون والبروفورما', icon: '📝', tab: 'attachement' },
    { 
      id: 'waiting_franchise', 
      label: '3. الفرونشيز (20-30 يوم)', 
      icon: '🛡️', 
      tab: 'franchise',
      badge: franchiseDelay.isOverdue ? 'تأخرت!' : franchiseDelay.isWarning ? '20 يوم' : undefined
    },
    { id: 'final_invoice', label: '4. الفاتورة وخصم 5%', icon: '🧾', tab: 'final_invoice' },
    { 
      id: 'waiting_payment', 
      label: '5. الدفع (45 يوماً)', 
      icon: '💰', 
      tab: 'payment',
      badge: paymentDeadline.isOverdue ? 'تأخر الدفع!' : paymentDeadline.isWarning ? 'أجل 45 يوم' : undefined
    },
    { 
      id: 'garantie', 
      label: '6. ضمان 5% (عام كامل)', 
      icon: '🌟', 
      tab: 'garantie',
      badge: rgInfo.isMatured && !rgInfo.isRecovered ? 'استحق العام!' : undefined
    },
  ];

  const typeInfo = getODSProjectTypeInfo(project.projectType);

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 dark:bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
      dir="rtl"
    >
      <div 
        className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-right"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-400 via-amber-500 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/20 flex-shrink-0">
              <HardHat className="w-6 h-6 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                  {project.title}
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30 flex-shrink-0">
                  {project.odsNumber}
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${typeInfo.badgeClass}`}>
                  <span>{typeInfo.icon}</span>
                  <span>{typeInfo.shortLabel}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                <span className="text-slate-700 dark:text-slate-300 font-semibold">{project.clientName || 'المتعامل'}</span>
                {worksite && (
                  <>
                    <span>•</span>
                    <span className="text-sky-600 dark:text-sky-300 flex items-center gap-1">
                      <Building2 className="w-3 h-3" /> {worksite.name}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => onEditGeneral(project)}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              title="تعديل بيانات الـ ODS الأساسية"
            >
              <Edit3 className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Current Blocking Status Banner (ديما تبينلي حالة الملف وين راهي متوقفة) */}
        <div className="px-4 py-3 bg-slate-100/80 dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-amber-500 dark:bg-amber-400 animate-ping flex-shrink-0"></div>
            <div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 block">المرحلة المتوقف عندها الملف حالياً:</span>
              <strong className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>{stageInfo.shortLabel}</span>
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-xs px-2.5 py-1 rounded-xl border font-bold ${daysInfo.badgeClass}`}>
              {daysInfo.text}
            </span>
            <span className={`text-[11px] px-2.5 py-1 rounded-xl border ${stageInfo.badgeClass}`}>
              خطوة {stageInfo.step} من 6
            </span>
          </div>
        </div>

        {/* 6-Step Visual Stepper Bar */}
        <div className="bg-slate-50 dark:bg-slate-900 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-[700px]">
            {STEPS.map((step) => {
              const isCurrent = project.currentStage === step.id;
              const isPassed = 
                (step.id === 'execution' && project.currentStage !== 'execution') ||
                (step.id === 'attachement_proforma' && ['waiting_franchise', 'final_invoice', 'waiting_payment', 'completed_paid'].includes(project.currentStage)) ||
                (step.id === 'waiting_franchise' && ['final_invoice', 'waiting_payment', 'completed_paid'].includes(project.currentStage)) ||
                (step.id === 'final_invoice' && ['waiting_payment', 'completed_paid'].includes(project.currentStage)) ||
                (step.id === 'waiting_payment' && project.currentStage === 'completed_paid');

              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveTab(step.tab)}
                  className={`flex-1 py-2 px-2 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer relative border ${
                    activeTab === step.tab
                      ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-md shadow-amber-400/20'
                      : isPassed
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                      : isCurrent
                      ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 animate-pulse'
                      : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700/60 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{step.icon}</span>
                  <span className="truncate">{step.label}</span>
                  {step.badge && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] font-bold animate-pulse">
                      {step.badge}
                    </span>
                  )}
                  {isPassed && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 stroke-[3]" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Manual On-Demand Missing Docs AI Completion Button (saves AI quota!) */}
        {incompleteDocsTasks.length > 0 && !aiExtractingDoc && (
          <div className="px-4 py-2.5 bg-purple-50/80 dark:bg-purple-950/40 border-b border-purple-200 dark:border-purple-500/30 flex items-center justify-between gap-2 flex-wrap flex-shrink-0 text-xs">
            <span className="text-purple-900 dark:text-purple-200 font-bold break-words leading-relaxed">
              توجد ({incompleteDocsTasks.length}) وثائق مرفقة تنقصها بعض التواريخ أو الأرقام
            </span>
            <button
              type="button"
              onClick={handleCompleteProjectDocsWithAI}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-[11px] shadow flex items-center gap-1.5 cursor-pointer flex-shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>فحص وإكمال النواقص بالـ AI ⚡</span>
            </button>
          </div>
        )}

        {/* AI Reading Status Banner */}
        {aiExtractingDoc && (
          <div className="p-2.5 bg-gradient-to-r from-purple-50 via-white to-indigo-50 dark:from-purple-950/80 dark:via-slate-900 dark:to-indigo-950/80 border-b border-purple-300 dark:border-purple-500/30 flex items-center gap-2.5 text-xs text-purple-900 dark:text-purple-200 animate-pulse flex-shrink-0">
            <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-purple-400 flex-shrink-0" />
            <span className="break-words leading-relaxed">
              {aiProgressNote ||
                `جاري قراءة وثيقة ${
                  aiExtractingDoc === 'invoice'
                    ? 'الفاتورة النهائية (والفرونشيز)'
                    : aiExtractingDoc === 'proforma'
                    ? 'الفاتورة الشكلية'
                    : aiExtractingDoc === 'attachement'
                    ? 'الأتشمون'
                    : aiExtractingDoc === 'franchise'
                    ? 'الفرونشيز'
                    : aiExtractingDoc === 'ods'
                    ? 'أمر الـ ODS'
                    : 'المشروع'
                } واستخراج الأرقام والتواريخ بالذكاء الاصطناعي...`}
            </span>
          </div>
        )}

        {/* AI Extraction Notification */}
        {aiExtractMessage && !aiExtractingDoc && (
          <div className={`p-2.5 border-b flex items-center justify-between gap-2 text-xs flex-shrink-0 ${
            aiExtractMessage.includes('خطأ') || aiExtractMessage.includes('تعذر') || aiExtractMessage.includes('ضغطاً')
              ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
          }`}>
            <div className="flex items-center gap-2 min-w-0">
              {aiExtractMessage.includes('خطأ') || aiExtractMessage.includes('تعذر') || aiExtractMessage.includes('ضغطاً') ? (
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              )}
              <span className="break-words leading-relaxed font-medium">{aiExtractMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiExtractMessage(null)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-1.5 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Modal Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          
          {/* TAB 1: Stepper & Overview */}
          {activeTab === 'stepper' && (
            <div className="space-y-4">
              
              {/* ODS Key Metrics Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">تاريخ الاستلام (الداتور)</span>
                  <strong className="text-xs sm:text-sm font-mono text-slate-900 dark:text-white block">{project.receptionDate}</strong>
                  {project.odsDate && (
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 block mt-0.5">
                      تاريخ ODS: {project.odsDate}
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">المدة المحددة</span>
                  <strong className="text-xs sm:text-sm font-mono text-amber-600 dark:text-amber-300">{project.durationDays} يوماً</strong>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">تاريخ الانتهاء</span>
                  <strong className="text-xs sm:text-sm font-mono text-slate-900 dark:text-white">{project.calculatedEndDate}</strong>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">رقم بون كوموند</span>
                  <strong className="text-xs sm:text-sm font-mono text-sky-600 dark:text-sky-300">{project.bcNumber || 'غير محدد'}</strong>
                </div>
              </div>

              {/* Sequential Stage Alerts */}
              {franchiseDelay.isWarning && (
                <div className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                  franchiseDelay.isOverdue ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-500/50' : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/40'
                }`}>
                  <ShieldAlert className={`w-5 h-5 flex-shrink-0 mt-0.5 ${franchiseDelay.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">تنبيه مرحلة الفرونشيز (20 يوم إلى شهر):</h4>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">{franchiseDelay.text}</p>
                  </div>
                </div>
              )}

              {paymentDeadline.isWarning && (
                <div className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                  paymentDeadline.isOverdue ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-500/50' : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/40'
                }`}>
                  <Coins className={`w-5 h-5 flex-shrink-0 mt-0.5 ${paymentDeadline.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">تنبيه مهلة الدفع (أقصى أجل 45 يوماً):</h4>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">{paymentDeadline.text}</p>
                  </div>
                </div>
              )}

              {rgInfo.isMatured && !rgInfo.isRecovered && rgInfo.retenueAmount > 0 && (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-amber-50/70 to-white dark:from-amber-500/20 dark:via-amber-600/10 dark:to-slate-950 border border-amber-400 shadow-xl flex items-start gap-3 animate-in fade-in">
                  <Sparkles className="w-6 h-6 text-amber-500 dark:text-amber-400 flex-shrink-0 mt-0.5 animate-bounce" />
                  <div className="flex-1">
                    <h4 className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-200">
                      🌟 مرّ عام كامل على المشروع! استحقاق استرداد ضمان الـ 5% (Retenue de garantie)
                    </h4>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                      انقضت مدة سنة كاملة (365 يوماً) من تاريخ الفاتورة. يحق لك الآن المطالبة باسترداد مبلغ الضمان المقتطع وقدره <strong className="text-amber-700 dark:text-amber-300 font-mono font-black">{formatDZD(rgInfo.retenueAmount)}</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('garantie')}
                      className="mt-2.5 px-3 py-1.5 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-black text-xs transition shadow-md inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>الانتقال لاسترداد وتسجيل قبض الضمان</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Action prompts based on current stage */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-white to-slate-50 dark:from-amber-500/10 dark:via-slate-950 dark:to-slate-950 border border-amber-300 dark:border-amber-500/30 flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                <div className="space-y-1">
                  <div className="text-xs font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                    <span>المطلوب حالياً في هذا المشروع:</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {stageInfo.actionPrompt}
                  </p>
                </div>

                {project.currentStage === 'execution' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('attachement')}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-black text-xs transition shadow-md flex-shrink-0 cursor-pointer"
                  >
                    تسجيل الأتشمون والبروفورما ←
                  </button>
                )}

                {project.currentStage === 'attachement_proforma' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('attachement')}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-black text-xs transition shadow-md flex-shrink-0 cursor-pointer"
                  >
                    إرفاق الأتشمون والفاتورة ←
                  </button>
                )}

                {project.currentStage === 'waiting_franchise' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('franchise')}
                    className="px-3.5 py-2 rounded-xl bg-purple-600 dark:bg-purple-500 hover:bg-purple-500 dark:hover:bg-purple-400 text-white font-black text-xs transition shadow-md flex-shrink-0 cursor-pointer"
                  >
                    تسجيل وصول الفرونشيز 📥
                  </button>
                )}

                {project.currentStage === 'final_invoice' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('final_invoice')}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 dark:bg-indigo-500 hover:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-black text-xs transition shadow-md flex-shrink-0 cursor-pointer"
                  >
                    رفع الفاتورة النهائية وخصم 5% ←
                  </button>
                )}

                {project.currentStage === 'waiting_payment' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('payment')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition shadow-md flex-shrink-0 cursor-pointer"
                  >
                    تسجيل الدفع والتحصيل 💰
                  </button>
                )}
              </div>

              {/* Project Attached Documents Quick Preview Strip inside Detail Modal */}
              {(project.odsDocument || project.bcDocument || attachementDoc || proformaDoc || franchiseDoc || finalInvoiceDoc || paymentReceiptDoc || retenueGarantieReceiptDoc) && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                      <span>الوثائق والفواتير المرفقة في هذا المشروع (اضغط للمعاينة):</span>
                    </span>
                    {project.odsDocument && (
                      <button
                        type="button"
                        disabled={Boolean(aiExtractingDoc)}
                        onClick={() => scanStageDocumentWithAI(project.odsDocument!, project.odsDocument?.fileName, 'ods', true)}
                        className="px-2.5 py-1 rounded-xl bg-purple-50 dark:bg-purple-500/15 hover:bg-purple-100 dark:hover:bg-purple-500/25 border border-purple-200 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>إعادة قراءة الـ ODS بالـ AI ⚡</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {project.odsDocument && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(project.odsDocument!, `وثيقة ODS N° ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                        <span>وثيقة ODS</span>
                      </button>
                    )}
                    {project.bcDocument && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(project.bcDocument!, `بون كوموند BC N° ${project.bcNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                        <span>بون كوموند</span>
                      </button>
                    )}
                    {attachementDoc && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(attachementDoc, `محضر الأتشمون • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                        <span>محضر الأتشمون</span>
                      </button>
                    )}
                    {proformaDoc && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(proformaDoc, `الفاتورة الشكلية Proforma • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-200 font-bold transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                        <span>معاينة الفاتورة الشكلية</span>
                      </button>
                    )}
                    {franchiseDoc && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(franchiseDoc, `رخصة الفرونشيز • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                        <span>رخصة الفرونشيز</span>
                      </button>
                    )}
                    {finalInvoiceDoc && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(finalInvoiceDoc, `الفاتورة النهائية • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-200 font-bold transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>معاينة الفاتورة النهائية</span>
                      </button>
                    )}
                    {paymentReceiptDoc && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(paymentReceiptDoc, `وصل الدفع • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>وصل الدفع</span>
                      </button>
                    )}
                    {retenueGarantieReceiptDoc && (
                      <button
                        type="button"
                        onClick={() => onOpenDocViewer(retenueGarantieReceiptDoc, `وصل استرداد ضمان 5% • ODS ${project.odsNumber}`)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                        <span>وصل استرداد الضمان</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

            </div>
          )}

          {/* TAB 2: Attachement & Proforma */}
          {activeTab === 'attachement' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 space-y-1">
                <h4 className="text-xs font-black text-amber-800 dark:text-amber-300">المرحلة 2: الأتشمون والفاتورة الشكلية (المبالغ HT في الفواتير)</h4>
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  عند نهاية الأشغال أو اقتراب أجل الـ ODS، يتم إعداد محضر قياس الأشغال (الأتشمون بدون مبلغ مالي) واستخراج الفاتورة الشكلية بقيمتها <strong>HT (بدون احتساب TVA)</strong> وتقديمهما للمتعامل.
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h5 className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                    <span>وثيقة الأتشمون (Attachement)</span>
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                    كميات وأشغال (بدون مبلغ)
                  </span>
                </h5>

                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ إعداد / إيداع الأتشمون</label>
                    <input
                      type="date"
                      value={attachementDate}
                      onChange={(e) => setAttachementDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">نسخة الأتشمون المرفقة</label>
                    {attachementDoc ? (
                      <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                        <span className="text-xs text-slate-900 dark:text-white truncate font-mono">{attachementDoc.fileName || 'ملف الأتشمون'}</span>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {(attachementDoc.dataUrl || attachementDoc.blobRef) && (
                            <button
                              type="button"
                              disabled={aiExtractingDoc === 'attachement'}
                              onClick={() => scanStageDocumentWithAI(attachementDoc, attachementDoc.fileName, 'attachement', true)}
                              className="px-2 py-1 rounded-lg bg-purple-100 dark:bg-purple-950/70 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                              title="استخراج التاريخ بالذكاء الاصطناعي"
                            >
                              {aiExtractingDoc === 'attachement' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-amber-500 dark:text-amber-300" />}
                              <span>قراءة بالـ AI</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenDocViewer(attachementDoc, 'محضر الأتشمون')}
                            className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>معاينة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStageDoc('attachementDocument', setAttachementDoc)}
                            className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-white cursor-pointer"
                            title="حذف الوثيقة"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                        <Upload className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                        <span>رفع وثيقة الأتشمون (صورة / PDF) - استخراج آلي للمبلغ HT والتاريخ ⚡</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => handleGenericFileUpload(e, setAttachementDoc, 'محضر الأتشمون', 'attachement', 'attachementDocument')}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h5 className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                    <span>الفاتورة الشكلية (Facture Proforma - HT)</span>
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 font-mono">
                    استخراج HT بالـ AI ⚡
                  </span>
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">رقم الفاتورة الشكلية</label>
                    <input
                      type="text"
                      value={proformaNumber}
                      onChange={(e) => setProformaNumber(e.target.value)}
                      placeholder="مثال: PROF-2026/045"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ الفاتورة الشكلية</label>
                    <input
                      type="date"
                      value={proformaDate}
                      onChange={(e) => setProformaDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>المبلغ HT (د.ج بدون TVA)</span>
                      <span className="text-[10px] font-mono text-sky-600 dark:text-sky-300">HT</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={proformaAmount || ''}
                      onChange={(e) => setProformaAmount(parseFloat(e.target.value) || 0)}
                      placeholder="0.00 د.ج (HT)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">نسخة الفاتورة الشكلية المرفقة</label>
                    {proformaDoc ? (
                      <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                        <span className="text-xs text-slate-900 dark:text-white truncate font-mono">{proformaDoc.fileName || 'ملف الفاتورة الشكلية'}</span>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {(proformaDoc.dataUrl || proformaDoc.blobRef) && (
                            <button
                              type="button"
                              disabled={aiExtractingDoc === 'proforma'}
                              onClick={() => scanStageDocumentWithAI(proformaDoc, proformaDoc.fileName, 'proforma', true)}
                              className="px-2 py-1 rounded-lg bg-purple-100 dark:bg-purple-950/70 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                              title="استخراج الأرقام بالذكاء الاصطناعي"
                            >
                              {aiExtractingDoc === 'proforma' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-amber-500 dark:text-amber-300" />}
                              <span>قراءة بالـ AI</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenDocViewer(proformaDoc, 'الفاتورة الشكلية')}
                            className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>معاينة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStageDoc('proformaDocument', setProformaDoc)}
                            className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-white cursor-pointer"
                            title="حذف الفاتورة الشكلية"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                        <Upload className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                        <span>رفع نسخة الفاتورة الشكلية (PDF / صورة) - استخراج آلي للمبلغ والرقم</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => handleGenericFileUpload(e, setProformaDoc, 'الفاتورة الشكلية', 'proforma', 'proformaDocument')}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('stepper')}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
                >
                  العودة للمخطط
                </button>
                <button
                  type="button"
                  onClick={handleSaveStage2}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ ومتابعة المرحلة التالية (الفرونشيز)</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: Franchise */}
          {activeTab === 'franchise' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-500/10 border border-purple-300 dark:border-purple-500/30 space-y-1">
                <h4 className="text-xs font-black text-purple-800 dark:text-purple-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>المرحلة 3: رخصة الفرونشيز (En attente de la franchise)</span>
                </h4>
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  تصل رخصة الفرونشيز من الإدارة في مدة تتراوح بين <strong>20 يوماً إلى شهر</strong> من تاريخ إيداع الأتشمون.
                  يبقى الملف متوقفاً هنا حتى استلامها لإعداد الفاتورة النهائية.
                </p>
              </div>

              {/* Sequential Delay Alert for Franchise */}
              {franchiseDelay.isWarning && (
                <div className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                  franchiseDelay.isOverdue ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-500/50 text-rose-800 dark:text-rose-200' : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200'
                }`}>
                  <ShieldAlert className={`w-5 h-5 flex-shrink-0 mt-0.5 ${franchiseDelay.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
                  <div>
                    <h5 className="text-xs font-bold">تنبيه مهلة الفرونشيز (20 يوماً إلى شهر):</h5>
                    <p className="text-[11px] mt-0.5 leading-relaxed">{franchiseDelay.text}</p>
                  </div>
                </div>
              )}

              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setFranchiseStatus('waiting')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      franchiseStatus === 'waiting'
                        ? 'bg-purple-600 dark:bg-purple-500 text-white border-purple-600 dark:border-purple-500 shadow-md'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    ⏳ في انتظار الإرسال (En attente)
                  </button>

                  <button
                    type="button"
                    onClick={() => setFranchiseStatus('received')}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      franchiseStatus === 'received'
                        ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-md font-black'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    📥 رسلولي فرونشيز (Franchise reçue)
                  </button>
                </div>

                {franchiseStatus === 'received' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">رقم مقرر الفرونشيز</label>
                      <input
                        type="text"
                        value={franchiseNumber}
                        onChange={(e) => setFranchiseNumber(e.target.value)}
                        placeholder="مثال: N° 458/FR/2026"
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ استلام الفرونشيز</label>
                      <input
                        type="date"
                        value={franchiseDate}
                        onChange={(e) => setFranchiseDate(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                      />
                    </div>

                    <div className="sm:col-span-2 space-y-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">نسخة وثيقة الفرونشيز المرفقة</label>
                      {franchiseDoc ? (
                        <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 gap-2">
                          <span className="text-xs text-slate-900 dark:text-white truncate font-mono">{franchiseDoc.fileName || 'ملف الفرونشيز'}</span>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {(franchiseDoc.dataUrl || franchiseDoc.blobRef) && (
                              <button
                                type="button"
                                disabled={aiExtractingDoc === 'franchise'}
                                onClick={() => scanStageDocumentWithAI(franchiseDoc, franchiseDoc.fileName, 'franchise', true)}
                                className="px-2 py-1 rounded-lg bg-purple-100 dark:bg-purple-950/70 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                title="قراءة رقم وتاريخ الفرونشيز بالذكاء الاصطناعي"
                              >
                                {aiExtractingDoc === 'franchise' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-amber-500 dark:text-amber-300" />}
                                <span>قراءة بالـ AI</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenDocViewer(franchiseDoc, 'رخصة الفرونشيز')}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>معاينة</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveStageDoc('franchiseDocument', setFranchiseDoc)}
                              className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-white cursor-pointer"
                              title="حذف وثيقة الفرونشيز"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                          <Upload className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                          <span>رفع وثيقة الفرونشيز (صورة / PDF) - استخراج آلي</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={(e) => handleGenericFileUpload(e, setFranchiseDoc, 'رخصة الفرونشيز', 'franchise', 'franchiseDocument')}
                            className="hidden"
                          />
                        </label>
                      )}

                      {finalInvoiceDoc && (finalInvoiceDoc.dataUrl || finalInvoiceDoc.blobRef) && (
                        <button
                          type="button"
                          disabled={aiExtractingDoc === 'invoice'}
                          onClick={() => scanStageDocumentWithAI(finalInvoiceDoc, finalInvoiceDoc.fileName, 'invoice', true)}
                          className="w-full py-2 px-3 rounded-xl bg-purple-50 dark:bg-purple-500/15 hover:bg-purple-100 dark:hover:bg-purple-500/25 border border-purple-300 dark:border-purple-500/40 text-purple-800 dark:text-purple-200 text-[11px] font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          {aiExtractingDoc === 'invoice' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300" />
                          )}
                          <span>استخراج رقم وتاريخ الفرونشيز تلقائياً من الفاتورة النهائية ⚡</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('stepper')}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
                >
                  العودة للمخطط
                </button>
                <button
                  type="button"
                  onClick={handleSaveStage3}
                  className="px-5 py-2.5 rounded-xl bg-purple-600 dark:bg-purple-500 hover:bg-purple-500 dark:hover:bg-purple-400 text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>تحديث حالة الفرونشيز والمتابعة</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: Facture Définitive & 5% Retenue de Garantie */}
          {activeTab === 'final_invoice' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-300 dark:border-indigo-500/30 space-y-1">
                <h4 className="text-xs font-black text-indigo-800 dark:text-indigo-300">المرحلة 4: الفاتورة النهائية (HT) وخصم الضمان (5% Retenue de Garantie)</h4>
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  بعد استلام الفرونشيز، يتم إصدار الفاتورة النهائية للمشروع بمبلغ <strong>HT (بدون احتساب الرسم TVA)</strong> وتطبيق اقتطاع نسبة <strong>5% كضمان حسن التنفيذ</strong>، ليتم تسديد الصافي (95%) فوراً، واسترداد الـ 5% بعد مرور عام كامل (1 سنة).
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">رقم الفاتورة النهائية</label>
                    <input
                      type="text"
                      value={finalInvoiceNumber}
                      onChange={(e) => setFinalInvoiceNumber(e.target.value)}
                      placeholder="مثال: FAC-2026/088"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ الفاتورة النهائية</label>
                    <input
                      type="date"
                      value={finalInvoiceDate}
                      onChange={(e) => setFinalInvoiceDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>مبلغ الفاتورة HT (د.ج)</span>
                      <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-300">بدون TVA</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={finalInvoiceAmount || ''}
                      onChange={(e) => setFinalInvoiceAmount(parseFloat(e.target.value) || 0)}
                      placeholder="0.00 د.ج (HT)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* 5% Retenue de Garantie Configuration Box */}
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 space-y-2 mt-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={applyRetenueGarantie}
                        onChange={(e) => setApplyRetenueGarantie(e.target.checked)}
                        className="w-4 h-4 rounded text-amber-500 accent-amber-500"
                      />
                      <span className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <Percent className="w-3.5 h-3.5" />
                        <span>تطبيق خصم {retenueGarantieRate}% ضمان حسن التنفيذ (Retenue de garantie)</span>
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      {applyRetenueGarantie && (
                        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-0.5">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">النسبة:</span>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="50"
                            value={retenueGarantieRate}
                            onChange={(e) => setRetenueGarantieRate(Math.max(0, parseFloat(e.target.value) || 0))}
                            className="w-11 bg-transparent text-amber-700 dark:text-amber-300 font-mono font-bold text-xs text-center focus:outline-none"
                          />
                          <span className="text-[10px] text-amber-700 dark:text-amber-300 font-mono">%</span>
                        </div>
                      )}
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-200/70 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300 font-mono">
                        يُسترد بعد عام كامل (365 يوم)
                      </span>
                    </div>
                  </div>

                  {finalInvoiceAmount > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-amber-300 dark:border-amber-500/20 text-xs">
                      <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          {applyRetenueGarantie ? `خصم الضمان (${retenueGarantieRate}%):` : 'بدون خصم ضمان (0%):'}
                        </span>
                        <strong className={`${applyRetenueGarantie ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'} font-mono font-bold`}>
                          {applyRetenueGarantie
                            ? `- ${formatDZD(Math.round(finalInvoiceAmount * ((Number(retenueGarantieRate) || 0) / 100) * 100) / 100)}`
                            : '0 د.ج'}
                        </strong>
                      </div>

                      <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          {applyRetenueGarantie ? `الصافي للدفع فوراً (${Math.max(0, 100 - (Number(retenueGarantieRate) || 0))}%):` : 'المبلغ المستحق كاملاً (100%):'}
                        </span>
                        <strong className="text-emerald-600 dark:text-emerald-400 font-mono font-black">
                          {formatDZD(
                            applyRetenueGarantie
                              ? Math.max(0, Math.round((finalInvoiceAmount - Math.round(finalInvoiceAmount * ((Number(retenueGarantieRate) || 0) / 100) * 100) / 100) * 100) / 100)
                              : finalInvoiceAmount
                          )}
                        </strong>
                      </div>

                      <div className="p-2 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">تاريخ استحقاق الـ {retenueGarantieRate}% (بعد عام من الفاتورة):</span>
                        <strong className="text-amber-700 dark:text-amber-300 font-mono font-bold">
                          {applyRetenueGarantie ? (finalInvoiceDate ? calculateDatePlusDays(finalInvoiceDate, 365) : 'بانتظار تاريخ الفاتورة') : 'غير مطبق'}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">نسخة الفاتورة النهائية المرفقة</label>
                  {finalInvoiceDoc ? (
                    <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                      <span className="text-xs text-slate-900 dark:text-white truncate font-mono">{finalInvoiceDoc.fileName || 'ملف الفاتورة النهائية'}</span>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {(finalInvoiceDoc.dataUrl || finalInvoiceDoc.blobRef) && (
                          <button
                            type="button"
                            disabled={aiExtractingDoc === 'invoice'}
                            onClick={() => scanStageDocumentWithAI(finalInvoiceDoc, finalInvoiceDoc.fileName, 'invoice', true)}
                            className="px-2 py-1 rounded-lg bg-purple-100 dark:bg-purple-950/70 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-200 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                            title="استخراج الأرقام بالذكاء الاصطناعي"
                          >
                            {aiExtractingDoc === 'invoice' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-amber-500 dark:text-amber-300" />}
                            <span>قراءة بالـ AI</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDocViewer(finalInvoiceDoc, 'الفاتورة النهائية')}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveStageDoc('finalInvoiceDocument', setFinalInvoiceDoc)}
                          className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-white cursor-pointer"
                          title="حذف الفاتورة النهائية"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                      <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span>رفع وثيقة الفاتورة النهائية (PDF / صورة) - استخراج آلي للمبلغ HT مع السنتيم والرقم</span>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => handleGenericFileUpload(e, setFinalInvoiceDoc, 'الفاتورة النهائية', 'invoice', 'finalInvoiceDocument')}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('stepper')}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
                >
                  العودة للمخطط
                </button>
                <button
                  type="button"
                  onClick={handleSaveStage4}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 dark:bg-indigo-500 hover:bg-indigo-500 dark:hover:bg-indigo-400 text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ الفاتورة واحتساب خصم 5% والتحويل للدفع</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 5: Paiement (أجل 45 يوماً) */}
          {activeTab === 'payment' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 space-y-1">
                <h4 className="text-xs font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <Coins className="w-4 h-4" />
                  <span>المرحلة 5: التحصيل والدفع (أجل أقصاه 45 يوماً)</span>
                </h4>
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  تحديد حالة دفع الفاتورة وتسديد المستحقات من طرف المتعامل في مدة أقصاها <strong>45 يوماً</strong> من تاريخ الفاتورة، مع خصم 5% ضمان حسن التنفيذ تلقائياً.
                </p>
              </div>

              {/* 45 Days Deadline Warning Banner */}
              {paymentDeadline.isWarning && (
                <div className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                  paymentDeadline.isOverdue ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-500/50 text-rose-800 dark:text-rose-200' : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200'
                }`}>
                  <Coins className={`w-5 h-5 flex-shrink-0 mt-0.5 ${paymentDeadline.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400'}`} />
                  <div>
                    <h5 className="text-xs font-bold">تنبيه مهلة الـ 45 يوماً للدفع:</h5>
                    <p className="text-[11px] mt-0.5 leading-relaxed">{paymentDeadline.text}</p>
                    <span className="text-[10px] font-mono opacity-80 block mt-1">
                      أقصى تاريخ قانوني للدفع: {paymentDeadline.deadlineDate}
                    </span>
                  </div>
                </div>
              )}

              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">حالة الدفع الحالية (يمكنك التعديل والتراجع في أي وقت):</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentStatus('unpaid');
                      setPaidAmount(0);
                      setPaymentDate('');
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      paymentStatus === 'unpaid'
                        ? 'bg-rose-500 text-white border-rose-500 shadow-md font-black'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    غير مدفوعة ⏳
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentStatus('partial')}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      paymentStatus === 'partial'
                        ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-md font-black'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    مدفوعة جزئياً 🟡
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentStatus('paid');
                      if (paidAmount <= 0 || paymentStatus === 'unpaid') {
                        setPaidAmount(liveFin.netPayable);
                      }
                    }}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      paymentStatus === 'paid'
                        ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-md font-black'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    تم الدفع بالكامل 🟢
                  </button>
                </div>

                {/* Live 5% Retenue Summary in Payment Tab */}
                {liveFin.billed > 0 && (
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={applyRetenueGarantie}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setApplyRetenueGarantie(checked);
                            const newRetenue = checked ? Math.round(liveFin.billed * (retenueGarantieRate / 100) * 100) / 100 : 0;
                            const newNet = Math.max(0, Math.round((liveFin.billed - newRetenue) * 100) / 100);
                            if (paymentStatus === 'paid') {
                              setPaidAmount(newNet);
                            }
                          }}
                          className="w-4 h-4 rounded accent-amber-500"
                        />
                        <span className="font-bold text-amber-700 dark:text-amber-300">خصم ضمان {retenueGarantieRate}% (Retenue de garantie)</span>
                      </label>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        المبلغ HT: <strong className="text-slate-900 dark:text-white">{formatDZD(liveFin.billed)}</strong>
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-800/80">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[10px]">المقتطع للضمان ({applyRetenueGarantie ? `${retenueGarantieRate}%` : '0%'}):</span>
                        <strong className="text-amber-600 dark:text-amber-300 font-mono">{formatDZD(liveFin.retenueAmount)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[10px]">الصافي المطلوب دفعه:</span>
                        <strong className="text-emerald-600 dark:text-emerald-400 font-mono font-bold">{formatDZD(liveFin.netPayable)}</strong>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <span className="text-slate-500 dark:text-slate-400 block text-[10px]">المتبقي من الصافي:</span>
                        <strong className="text-rose-600 dark:text-rose-400 font-mono font-bold">{formatDZD(liveFin.remainingImmediate)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                      <span>المبلغ المحصل / المستلم HT (د.ج)</span>
                      {liveFin.netPayable > 0 && paymentStatus !== 'unpaid' && paidAmount !== liveFin.netPayable && (
                        <button
                          type="button"
                          onClick={() => setPaidAmount(liveFin.netPayable)}
                          className="text-[10px] text-amber-600 dark:text-amber-300 hover:underline font-mono cursor-pointer"
                        >
                          تعبئة الصافي ({formatDZD(liveFin.netPayable)})
                        </button>
                      )}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={paidAmount || ''}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        setPaidAmount(val);
                        if (val <= 0) {
                          setPaymentStatus('unpaid');
                        } else if (liveFin.netPayable > 0 && val >= liveFin.netPayable) {
                          setPaymentStatus('paid');
                        } else if (val > 0) {
                          setPaymentStatus('partial');
                        }
                      }}
                      placeholder="0.00 د.ج (HT)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ الدفع / التحصيل</label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">طريقة الدفع</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 cursor-pointer"
                    >
                      <option value="bank" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">تحويل بنكي (Virement bancaire)</option>
                      <option value="ccp" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">حوالة بريدية (CCP)</option>
                      <option value="cash" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">نقداً (كاش)</option>
                      <option value="other" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">شيك / أخرى</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">وصل الدفع أو الإشعار البنكي</label>
                    {paymentReceiptDoc ? (
                      <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                        <span className="text-xs text-slate-900 dark:text-white truncate font-mono">{paymentReceiptDoc.fileName || 'وصل الدفع'}</span>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenDocViewer(paymentReceiptDoc, 'وصل الدفع والتسديد')}
                            className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>معاينة</span>
                          </button>
                          {(paymentReceiptDoc.dataUrl || paymentReceiptDoc.blobRef) && (
                            <button
                              type="button"
                              onClick={() => scanStageDocumentWithAI(paymentReceiptDoc, paymentReceiptDoc.fileName, 'payment', true)}
                              className="p-1 text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-white cursor-pointer"
                              title="إعادة قراءة وصل الدفع بالذكاء الاصطناعي"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveStageDoc('paymentReceiptDocument', setPaymentReceiptDoc)}
                            className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-white cursor-pointer"
                            title="حذف وصل الدفع"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                        <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>رفع وصل التحويل أو الشيك (PDF / صورة) - استخراج آلي ⚡</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => handleGenericFileUpload(e, setPaymentReceiptDoc, 'وصل الدفع', 'payment', 'paymentReceiptDocument')}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('stepper')}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
                >
                  العودة للمخطط
                </button>
                <button
                  type="button"
                  onClick={handleSaveStage5}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>تأكيد وحفظ حالة الدفع</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 6: ضمان الـ 5% (Retenue de Garantie) وتنبيه مرور عام */}
          {activeTab === 'garantie' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 space-y-1">
                <h4 className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>ضمان حسن التنفيذ (Retenue de Garantie 5%) - استرداد بعد عام كامل</span>
                </h4>
                <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                  يقتطع المتعامل نسبة 5% من مبلغ الفاتورة النهائية (HT) لضمان الأشغال، ويتم استرداد هذا المبلغ بالكامل بعد مرور <strong>عام كامل (365 يوماً) من تاريخ الفاتورة النهائية</strong>.
                </p>
              </div>

              {/* 1-Year Maturity Banner */}
              {rgInfo.isMatured && !rgInfo.isRecovered ? (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 via-amber-50/80 to-white dark:from-amber-500/20 dark:via-amber-600/10 dark:to-slate-950 border-2 border-amber-400 shadow-xl space-y-2">
                  <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black text-xs sm:text-sm">
                    <Sparkles className="w-5 h-5 text-amber-500 dark:text-amber-400 animate-spin" />
                    <span>مرّ عام كامل على المشروع! استحقاق استرداد ضمان الـ 5% الآن</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    مرت أكثر من سنة ({rgInfo.daysPassedSinceInvoice} يوماً). حان الوقت لتقديم طلب استرداد مبلغ الضمان البالغ:
                    <span className="font-mono text-amber-700 dark:text-amber-400 font-black text-sm mr-2">{formatDZD(rgInfo.retenueAmount)}</span>
                  </p>
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span>العداد الزمني للعام:</span>
                  <span className={`px-2.5 py-1 rounded-xl border text-xs font-bold ${rgInfo.badgeClass}`}>
                    {rgInfo.text}
                  </span>
                </div>
              )}

              {/* Retenue Status Details */}
              <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={applyRetenueGarantie}
                      onChange={(e) => setApplyRetenueGarantie(e.target.checked)}
                      className="w-4 h-4 rounded accent-amber-500"
                    />
                    <span className="text-xs font-black text-amber-800 dark:text-amber-300">
                      تفعيل خصم الضمان ({retenueGarantieRate}%) على هذا المشروع
                    </span>
                  </label>
                  {applyRetenueGarantie && (
                    <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                      المبلغ المعتمد HT: <strong className="text-slate-900 dark:text-white">{formatDZD(rgInfo.finalAmount)}</strong>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">مبلغ الضمان المقتطع ({applyRetenueGarantie ? `${retenueGarantieRate}%` : '0%'})</span>
                    <strong className="text-sm font-mono text-amber-600 dark:text-amber-300 font-black">
                      {formatDZD(rgInfo.retenueAmount)}
                    </strong>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">تاريخ استحقاق الاسترداد (من تاريخ الفاتورة)</span>
                    <strong className="text-sm font-mono text-slate-900 dark:text-white">
                      {rgInfo.dueDate || 'بانتظار تاريخ الفاتورة النهائية'}
                    </strong>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5">الحالة الحالية للضمان</span>
                    <strong className={`text-xs block ${
                      !applyRetenueGarantie ? 'text-slate-500 dark:text-slate-400' :
                      retenueGarantieStatus === 'recovered' ? 'text-emerald-600 dark:text-emerald-400 font-black' :
                      rgInfo.isMatured ? 'text-amber-600 dark:text-amber-400 font-black' : 'text-slate-700 dark:text-slate-300'
                    }`}>
                      {!applyRetenueGarantie ? 'بدون خصم ضمان' :
                       retenueGarantieStatus === 'recovered' ? 'تم الاسترداد والقبض بنجاح ✓' :
                       rgInfo.isMatured ? 'مستحق للاسترداد فوراً 🔔' : 'قيد فترة الضمان (أقل من سنة)'}
                    </strong>
                  </div>
                </div>

                {/* Status Switcher Buttons */}
                <div className="pt-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">تحديث حالة قبض واسترداد الضمان (يمكن التراجع في أي وقت):</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRetenueGarantieStatus('pending');
                        setRetenueGarantieRecoveredDate('');
                      }}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        retenueGarantieStatus !== 'recovered'
                          ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-400 dark:border-amber-500/40 shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      ⏳ قيد الانتظار / لم يُسترد بعد
                    </button>

                    <button
                      type="button"
                      onClick={() => setRetenueGarantieStatus('recovered')}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        retenueGarantieStatus === 'recovered'
                          ? 'bg-emerald-500 text-slate-950 border-emerald-500 font-black shadow-md'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      ✓ تم استرداد وقبض الضمان ({retenueGarantieRate}%)
                    </button>
                  </div>
                </div>

                {retenueGarantieStatus === 'recovered' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ استرداد الضمان</label>
                      <input
                        type="date"
                        value={retenueGarantieRecoveredDate}
                        onChange={(e) => setRetenueGarantieRecoveredDate(e.target.value)}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">وصل أو وثيقة استرداد الضمان</label>
                      {retenueGarantieReceiptDoc ? (
                        <div className="flex items-center justify-between p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
                          <span className="text-xs text-slate-900 dark:text-white truncate font-mono">{retenueGarantieReceiptDoc.fileName || 'وصل استرداد الضمان'}</span>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <button
                              type="button"
                              onClick={() => onOpenDocViewer(retenueGarantieReceiptDoc, 'وصل استرداد الضمان')}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 dark:hover:text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>معاينة</span>
                            </button>
                            {(retenueGarantieReceiptDoc.dataUrl || retenueGarantieReceiptDoc.blobRef) && (
                              <button
                                type="button"
                                onClick={() => scanStageDocumentWithAI(retenueGarantieReceiptDoc, retenueGarantieReceiptDoc.fileName, 'garantie', true)}
                                className="p-1 text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-white cursor-pointer"
                                title="إعادة قراءة وصل استرداد الضمان بالذكاء الاصطناعي"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveStageDoc('retenueGarantieReceiptDoc', setRetenueGarantieReceiptDoc)}
                              className="p-1 text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-white cursor-pointer"
                              title="حذف وصل استرداد الضمان"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                          <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          <span>رفع وصل استرداد الضمان (صورة / PDF) - استخراج آلي ⚡</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            onChange={(e) => handleGenericFileUpload(e, setRetenueGarantieReceiptDoc, 'وصل استرداد الضمان', 'garantie', 'retenueGarantieReceiptDoc')}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-between items-center pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('stepper')}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
                >
                  العودة للمخطط
                </button>
                <button
                  type="button"
                  onClick={handleSaveGarantie}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>حفظ وتحديث حالة ضمان الـ 5%</span>
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="text-[11px]">نظام متابعة الـ ODS والصفقات • MKFIBER PRO</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold transition text-xs cursor-pointer"
          >
            إغلاق
          </button>
        </div>

      </div>
    </div>
  );
};
