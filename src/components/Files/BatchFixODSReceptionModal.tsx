import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Calendar,
  FileCheck2,
  StopCircle,
  Hash,
  ArrowUpRight,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ODSProject, ODSProjectAttachedDoc } from '../../types';
import { resolveDocDataUrl } from '../../lib/cloudSync';
import {
  AIExtractedDocumentData,
  extractDocumentWithAI,
  formatAIError,
} from '../../utils/aiDocumentScanner';
import {
  calculateDatePlusDays,
  calculateODSEndDate,
  calculateProjectStartDateFromReception,
  compareODSProjectsOldestFirst,
  getRecommendedODSStage,
  migrateInstallationAbonnesTitles,
} from '../../utils/odsHelpers';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onOpenProject?: (project: ODSProject) => void;
}

type FixFilterMode = 'needs_fix' | 'all_with_docs';

interface ProjectFixRow {
  projectId: string;
  odsNumber: string;
  title: string;
  hasOdsDoc: boolean;
  hasFinalInvoiceDoc: boolean;
  missingBadges: string[];
  scanStatus: 'pending' | 'scanning' | 'done' | 'error';
  scanNote?: string;
  error?: string;
  selected: boolean;
  hasChanges: boolean;
  // Original values for comparison
  origOdsDate: string;
  origReceptionDate: string;
  origDurationDays: number;
  origBcNumber: string;
  origFranchiseNumber: string;
  origFranchiseDate: string;
  // Proposed editable values
  odsNumberNew: string;
  odsDate: string;
  receptionDate: string;
  durationDays: number;
  calculatedEndDate: string;
  bcNumber: string;
  bcDate: string;
  franchiseNumber: string;
  franchiseDate: string;
  attachementDate: string;
  proformaNumber: string;
  proformaDate: string;
  proformaAmount: number;
  finalInvoiceNumber: string;
  finalInvoiceDate: string;
  finalInvoiceAmount: number;
  paymentDate: string;
  retenueGarantieRecoveredDate: string;
}

function getMissingBadgesForProject(p: ODSProject): string[] {
  const badges: string[] = [];
  if (p.odsDocument && (p.odsDocument.dataUrl || p.odsDocument.blobRef)) {
    if (!p.receptionDate) {
      badges.push('تاريخ الاستلام (الداتور)');
    } else if (p.odsDate && p.receptionDate === p.odsDate) {
      badges.push('فصل الداتور أسفل الورقة عن تاريخ الأعلى');
    }
    if (!p.odsDate) badges.push('تاريخ ODS أعلى الورقة');
    if (!p.bcNumber) badges.push('رقم BC');
    if (!(Number(p.durationDays) > 0)) badges.push('مدة المشروع');
    if (/^(?:AUTO|BC|PF|FAC)-/i.test(p.odsNumber || '')) badges.push('رقم ODS الحقيقي');
  }
  if (p.finalInvoiceDocument && (p.finalInvoiceDocument.dataUrl || p.finalInvoiceDocument.blobRef)) {
    if (!p.franchiseNumber) badges.push('رقم الفرونشيز من الفاتورة النهائية');
    if (!p.franchiseDate) badges.push('تاريخ الفرونشيز من الفاتورة النهائية');
    if (!p.finalInvoiceNumber) badges.push('رقم الفاتورة النهائية');
    if (!p.finalInvoiceDate) badges.push('تاريخ الفاتورة النهائية');
    if (!(Number(p.finalInvoiceAmount) > 0)) badges.push('مبلغ الفاتورة HT');
  }
  if (p.attachementDocument && (p.attachementDocument.dataUrl || p.attachementDocument.blobRef) && !p.attachementDate) {
    badges.push('تاريخ الأتشمون');
  }
  if (
    p.proformaDocument &&
    (p.proformaDocument.dataUrl || p.proformaDocument.blobRef) &&
    (!p.proformaNumber || !p.proformaDate || !(Number(p.proformaAmount) > 0))
  ) {
    badges.push('بيانات البروفورما');
  }
  if (
    p.franchiseDocument &&
    (p.franchiseDocument.dataUrl || p.franchiseDocument.blobRef) &&
    (!p.franchiseNumber || !p.franchiseDate)
  ) {
    badges.push('رقم/تاريخ رخصة الفرونشيز');
  }
  if (
    p.paymentReceiptDocument &&
    (p.paymentReceiptDocument.dataUrl || p.paymentReceiptDocument.blobRef) &&
    !p.paymentDate
  ) {
    badges.push('تاريخ الدفع');
  }
  if (
    p.retenueGarantieReceiptDoc &&
    (p.retenueGarantieReceiptDoc.dataUrl || p.retenueGarantieReceiptDoc.blobRef) &&
    !p.retenueGarantieRecoveredDate
  ) {
    badges.push('تاريخ استرداد ضمان 5%');
  }
  return badges;
}

function hasAnyAttachedDoc(p: ODSProject): boolean {
  const docs: Array<ODSProjectAttachedDoc | undefined> = [
    p.odsDocument,
    p.attachementDocument,
    p.proformaDocument,
    p.franchiseDocument,
    p.finalInvoiceDocument,
    p.paymentReceiptDocument,
    p.retenueGarantieReceiptDoc,
  ];
  return docs.some((d) => Boolean(d && (d.dataUrl || d.blobRef)));
}

function buildInitialRow(p: ODSProject): ProjectFixRow {
  const badges = getMissingBadgesForProject(p);
  return {
    projectId: p.id,
    odsNumber: p.odsNumber || '',
    title: p.title || p.odsNumber || '',
    hasOdsDoc: Boolean(p.odsDocument && (p.odsDocument.dataUrl || p.odsDocument.blobRef)),
    hasFinalInvoiceDoc: Boolean(
      p.finalInvoiceDocument && (p.finalInvoiceDocument.dataUrl || p.finalInvoiceDocument.blobRef)
    ),
    missingBadges: badges,
    scanStatus: 'pending',
    selected: false,
    hasChanges: false,
    origOdsDate: p.odsDate || '',
    origReceptionDate: p.receptionDate || '',
    origDurationDays: Number(p.durationDays) || 0,
    origBcNumber: p.bcNumber || '',
    origFranchiseNumber: p.franchiseNumber || '',
    origFranchiseDate: p.franchiseDate || '',
    odsNumberNew: p.odsNumber || '',
    odsDate: p.odsDate || '',
    receptionDate: p.receptionDate || '',
    durationDays: Number(p.durationDays) || 0,
    calculatedEndDate: p.calculatedEndDate || '',
    bcNumber: p.bcNumber || '',
    bcDate: p.bcDate || '',
    franchiseNumber: p.franchiseNumber || '',
    franchiseDate: p.franchiseDate || '',
    attachementDate: p.attachementDate || '',
    proformaNumber: p.proformaNumber || '',
    proformaDate: p.proformaDate || '',
    proformaAmount: Number(p.proformaAmount) || 0,
    finalInvoiceNumber: p.finalInvoiceNumber || '',
    finalInvoiceDate: p.finalInvoiceDate || '',
    finalInvoiceAmount: Number(p.finalInvoiceAmount) || 0,
    paymentDate: p.paymentDate || '',
    retenueGarantieRecoveredDate: p.retenueGarantieRecoveredDate || '',
  };
}

function computeRowChanges(row: ProjectFixRow): boolean {
  return (
    row.odsNumberNew !== row.odsNumber ||
    row.odsDate !== row.origOdsDate ||
    row.receptionDate !== row.origReceptionDate ||
    row.durationDays !== row.origDurationDays ||
    row.bcNumber !== row.origBcNumber ||
    row.franchiseNumber !== row.origFranchiseNumber ||
    row.franchiseDate !== row.origFranchiseDate
  );
}

export const BatchFixODSReceptionModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { db, commitBulkDatabase, showToast } = useApp();

  const [filterMode, setFilterMode] = useState<FixFilterMode>('all_with_docs');
  const [rows, setRows] = useState<ProjectFixRow[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [appliedCount, setAppliedCount] = useState<number | null>(null);

  const stopRequestedRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const eligibleProjects = useMemo(() => {
    const all = [...(db?.odsProjects || [])].sort(compareODSProjectsOldestFirst);
    return all.filter((p) => {
      if (!hasAnyAttachedDoc(p)) return false;
      if (filterMode === 'needs_fix') {
        return getMissingBadgesForProject(p).length > 0;
      }
      return true;
    });
  }, [db?.odsProjects, filterMode]);

  // Rebuild list when modal opens or filter changes while not running
  useEffect(() => {
    if (!isOpen) {
      stopRequestedRef.current = true;
      setIsRunning(false);
      setIsApplying(false);
      setApplyError(null);
      setAppliedCount(null);
      return;
    }
    if (!isRunning) {
      setRows(eligibleProjects.map(buildInitialRow));
      setApplyError(null);
      setAppliedCount(null);
    }
  }, [isOpen, eligibleProjects]);

  if (!isOpen) return null;

  const updateRow = (projectId: string, patch: Partial<ProjectFixRow>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.projectId !== projectId) return r;
        const merged = { ...r, ...patch };
        if (merged.receptionDate && merged.durationDays > 0) {
          merged.calculatedEndDate = calculateODSEndDate(merged.receptionDate, merged.durationDays);
        }
        const changed =
          computeRowChanges(merged) ||
          Boolean(
            patch.attachementDate ||
              patch.proformaNumber ||
              patch.proformaDate ||
              patch.proformaAmount ||
              patch.finalInvoiceNumber ||
              patch.finalInvoiceDate ||
              patch.finalInvoiceAmount ||
              patch.paymentDate ||
              patch.retenueGarantieRecoveredDate
          );
        return {
          ...merged,
          hasChanges: r.hasChanges || changed,
        };
      })
    );
  };

  const scanSingleProject = async (project: ODSProject) => {
    updateRow(project.id, {
      scanStatus: 'scanning',
      scanNote: 'جاري تحميل الوثائق المرفقة للقراءة...',
      error: undefined,
    });

    try {
      let nextOdsNumber = project.odsNumber || '';
      let nextOdsDate = project.odsDate || '';
      let nextReceptionDate = project.receptionDate || '';
      let nextDurationDays = Number(project.durationDays) || 0;
      let nextBcNumber = project.bcNumber || '';
      let nextBcDate = project.bcDate || '';
      let nextFranchiseNumber = project.franchiseNumber || '';
      let nextFranchiseDate = project.franchiseDate || '';
      let nextAttDate = project.attachementDate || '';
      let nextPfNum = project.proformaNumber || '';
      let nextPfDate = project.proformaDate || '';
      let nextPfAmt = Number(project.proformaAmount) || 0;
      let nextInvNum = project.finalInvoiceNumber || '';
      let nextInvDate = project.finalInvoiceDate || '';
      let nextInvAmt = Number(project.finalInvoiceAmount) || 0;
      let nextPayDate = project.paymentDate || '';
      let nextRgDate = project.retenueGarantieRecoveredDate || '';
      let foundAnyChange = false;

      const safeExtract = async (
        doc: ODSProjectAttachedDoc | undefined,
        hint: string,
        label: string
      ): Promise<AIExtractedDocumentData | null> => {
        if (!doc || (!doc.dataUrl && !doc.blobRef)) return null;
        if (isMountedRef.current) {
          updateRow(project.id, { scanNote: `جاري قراءة ${label} بالـ AI...` });
        }
        const url = await resolveDocDataUrl(doc);
        if (!url) return null;
        return extractDocumentWithAI(url, doc.fileName, hint, {
          maxDeepRetries: 1,
          onProgress: (msg) => {
            if (isMountedRef.current) {
              updateRow(project.id, { scanNote: `${label}: ${msg}` });
            }
          },
        });
      };

      // 1. Always verify ODS document when present to separate top-header odsDate from bottom Dateur receptionDate
      if (project.odsDocument && (project.odsDocument.dataUrl || project.odsDocument.blobRef)) {
        const odsData = await safeExtract(project.odsDocument, 'ODS', 'وثيقة الـ ODS (والداتور أسفل الورقة)');
        if (odsData) {
          if (odsData.odsNumber?.trim() && /^(?:AUTO|BC|PF|FAC|ODS-WS)-/i.test(nextOdsNumber)) {
            nextOdsNumber = odsData.odsNumber.trim();
            foundAnyChange = true;
          }
          const extractedOdsDate = (odsData.odsDate || odsData.documentDate || '').trim();
          if (extractedOdsDate && extractedOdsDate !== nextOdsDate) {
            nextOdsDate = extractedOdsDate;
            foundAnyChange = true;
          }
          const extractedRecDate = (odsData.receptionDate || '').trim();
          if (extractedRecDate && extractedRecDate !== nextReceptionDate) {
            nextReceptionDate = extractedRecDate;
            foundAnyChange = true;
          }
          if (odsData.durationDays && odsData.durationDays > 0 && odsData.durationDays !== nextDurationDays) {
            nextDurationDays = Number(odsData.durationDays);
            foundAnyChange = true;
          }
          if (odsData.bcNumber?.trim() && !nextBcNumber) {
            nextBcNumber = odsData.bcNumber.trim();
            foundAnyChange = true;
          }
          if (odsData.bcDate?.trim() && !nextBcDate) {
            nextBcDate = odsData.bcDate.trim();
            foundAnyChange = true;
          }
        }
      }

      // 2. Final Invoice: extract invoice fields + Franchise N° and Franchise Date!
      if (
        project.finalInvoiceDocument &&
        (project.finalInvoiceDocument.dataUrl || project.finalInvoiceDocument.blobRef) &&
        (!nextInvNum || !nextInvDate || !(nextInvAmt > 0) || !nextFranchiseNumber || !nextFranchiseDate)
      ) {
        const invData = await safeExtract(
          project.finalInvoiceDocument,
          'final_invoice',
          'الفاتورة النهائية (واستخراج الفرونشيز)'
        );
        if (invData) {
          const iNum = (invData.finalInvoiceNumber || invData.referenceNumber || '').trim();
          const iDate = (invData.finalInvoiceDate || invData.documentDate || '').trim();
          const iAmt = Number(invData.finalInvoiceAmount || invData.amount || 0);
          if (iNum && !nextInvNum) {
            nextInvNum = iNum;
            foundAnyChange = true;
          }
          if (iDate && !nextInvDate) {
            nextInvDate = iDate;
            foundAnyChange = true;
          }
          if (iAmt > 0 && !(nextInvAmt > 0)) {
            nextInvAmt = iAmt;
            foundAnyChange = true;
          }
          if (invData.franchiseNumber?.trim() && !nextFranchiseNumber) {
            nextFranchiseNumber = invData.franchiseNumber.trim();
            foundAnyChange = true;
          }
          if (invData.franchiseDate?.trim() && !nextFranchiseDate) {
            nextFranchiseDate = invData.franchiseDate.trim();
            foundAnyChange = true;
          }
        }
      }

      // 3. Franchise Document (if still missing Franchise N° or Date)
      if (
        project.franchiseDocument &&
        (project.franchiseDocument.dataUrl || project.franchiseDocument.blobRef) &&
        (!nextFranchiseNumber || !nextFranchiseDate)
      ) {
        const frData = await safeExtract(project.franchiseDocument, 'franchise', 'رخصة الفرونشيز');
        if (frData) {
          const fNum = (frData.franchiseNumber || frData.referenceNumber || '').trim();
          const fDate = (frData.franchiseDate || frData.documentDate || '').trim();
          if (fNum && !nextFranchiseNumber) {
            nextFranchiseNumber = fNum;
            foundAnyChange = true;
          }
          if (fDate && !nextFranchiseDate) {
            nextFranchiseDate = fDate;
            foundAnyChange = true;
          }
        }
      }

      // 4. Attachement Document (if missing date)
      if (
        project.attachementDocument &&
        (project.attachementDocument.dataUrl || project.attachementDocument.blobRef) &&
        !nextAttDate
      ) {
        const attData = await safeExtract(project.attachementDocument, 'attachement', 'محضر الأتشمون');
        const aDate = (attData?.attachementDate || attData?.documentDate || '').trim();
        if (aDate) {
          nextAttDate = aDate;
          foundAnyChange = true;
        }
      }

      // 5. Proforma Document (if missing number/date/amount)
      if (
        project.proformaDocument &&
        (project.proformaDocument.dataUrl || project.proformaDocument.blobRef) &&
        (!nextPfNum || !nextPfDate || !(nextPfAmt > 0))
      ) {
        const pfData = await safeExtract(project.proformaDocument, 'proforma', 'الفاتورة الشكلية');
        if (pfData) {
          const pNum = (pfData.proformaNumber || pfData.referenceNumber || '').trim();
          const pDate = (pfData.proformaDate || pfData.documentDate || '').trim();
          const pAmt = Number(pfData.proformaAmount || pfData.amount || 0);
          if (pNum && !nextPfNum) {
            nextPfNum = pNum;
            foundAnyChange = true;
          }
          if (pDate && !nextPfDate) {
            nextPfDate = pDate;
            foundAnyChange = true;
          }
          if (pAmt > 0 && !(nextPfAmt > 0)) {
            nextPfAmt = pAmt;
            foundAnyChange = true;
          }
        }
      }

      // 6. Payment Receipt & Garantie Receipt (if missing dates)
      if (
        project.paymentReceiptDocument &&
        (project.paymentReceiptDocument.dataUrl || project.paymentReceiptDocument.blobRef) &&
        !nextPayDate
      ) {
        const payData = await safeExtract(project.paymentReceiptDocument, 'payment_receipt', 'وصل الدفع');
        const pDate = (payData?.paymentDate || payData?.documentDate || '').trim();
        if (pDate) {
          nextPayDate = pDate;
          foundAnyChange = true;
        }
      }

      if (
        project.retenueGarantieReceiptDoc &&
        (project.retenueGarantieReceiptDoc.dataUrl || project.retenueGarantieReceiptDoc.blobRef) &&
        !nextRgDate
      ) {
        const rgData = await safeExtract(
          project.retenueGarantieReceiptDoc,
          'retenue_receipt',
          'وصل استرداد الضمان'
        );
        const rDate = (rgData?.retenueRecoveredDate || rgData?.documentDate || '').trim();
        if (rDate) {
          nextRgDate = rDate;
          foundAnyChange = true;
        }
      }

      const nextCalcEnd =
        nextReceptionDate && nextDurationDays > 0
          ? calculateODSEndDate(nextReceptionDate, nextDurationDays)
          : project.calculatedEndDate || '';

      if (isMountedRef.current) {
        updateRow(project.id, {
          scanStatus: 'done',
          scanNote: foundAnyChange
            ? 'تم استخراج/تصحيح التواريخ والأرقام بنجاح ✓'
            : 'البيانات الحالية مطابقة للوثيقة ✓',
          odsNumberNew: nextOdsNumber,
          odsDate: nextOdsDate,
          receptionDate: nextReceptionDate,
          durationDays: nextDurationDays,
          calculatedEndDate: nextCalcEnd,
          bcNumber: nextBcNumber,
          bcDate: nextBcDate,
          franchiseNumber: nextFranchiseNumber,
          franchiseDate: nextFranchiseDate,
          attachementDate: nextAttDate,
          proformaNumber: nextPfNum,
          proformaDate: nextPfDate,
          proformaAmount: nextPfAmt,
          finalInvoiceNumber: nextInvNum,
          finalInvoiceDate: nextInvDate,
          finalInvoiceAmount: nextInvAmt,
          paymentDate: nextPayDate,
          retenueGarantieRecoveredDate: nextRgDate,
          hasChanges: foundAnyChange,
          selected: foundAnyChange,
        });
      }
    } catch (err: any) {
      if (isMountedRef.current) {
        updateRow(project.id, {
          scanStatus: 'error',
          scanNote: undefined,
          error: formatAIError(err?.message || 'تعذر قراءة وثائق هذا المشروع'),
          selected: false,
        });
      }
    }
  };

  const handleRunAllScans = async () => {
    if (isRunning || rows.length === 0) return;
    stopRequestedRef.current = false;
    setIsRunning(true);
    setApplyError(null);
    setAppliedCount(null);

    const projectMap = new Map((db?.odsProjects || []).map((p) => [p.id, p]));
    const targetIds = rows.map((r) => r.projectId);

    for (const pid of targetIds) {
      if (stopRequestedRef.current || !isMountedRef.current) break;
      const proj = projectMap.get(pid);
      if (!proj) continue;
      await scanSingleProject(proj);
      // Small breath between projects on LTE / API rate limiter
      await new Promise((r) => setTimeout(r, 300));
    }

    if (isMountedRef.current) {
      setIsRunning(false);
    }
  };

  const handleRescanOne = async (projectId: string) => {
    if (isRunning || isApplying) return;
    const proj = (db?.odsProjects || []).find((p) => p.id === projectId);
    if (!proj) return;
    await scanSingleProject(proj);
  };

  const handleCommitSelected = async () => {
    const selectedRows = rows.filter((r) => r.selected);
    if (selectedRows.length === 0 || isApplying) return;

    setIsApplying(true);
    setApplyError(null);

    try {
      const updatesMap = new Map(selectedRows.map((r) => [r.projectId, r]));

      await commitBulkDatabase((prev) => {
        const updatedODS = (prev.odsProjects || []).map((proj) => {
          const row = updatesMap.get(proj.id);
          if (!row) return proj;

          const nextRecDate = row.receptionDate || proj.receptionDate;
          const nextDuration = row.durationDays > 0 ? row.durationDays : proj.durationDays;
          const nextCalcEnd =
            nextRecDate && nextDuration > 0
              ? calculateODSEndDate(nextRecDate, nextDuration)
              : proj.calculatedEndDate;

          const nextInvAmt = row.finalInvoiceAmount > 0 ? row.finalInvoiceAmount : proj.finalInvoiceAmount;
          const nextInvDate = row.finalInvoiceDate || proj.finalInvoiceDate;
          const applyRg = proj.applyRetenueGarantie ?? true;
          const rgRate = Number(proj.retenueGarantieRate ?? 5);
          const nextRgAmt =
            applyRg && (nextInvAmt || 0) > 0
              ? Math.round((nextInvAmt || 0) * (rgRate / 100) * 100) / 100
              : proj.retenueGarantieAmount;
          const nextNetPayable =
            (nextInvAmt || 0) > 0
              ? Math.max(0, Math.round(((nextInvAmt || 0) - (nextRgAmt || 0)) * 100) / 100)
              : proj.netPayableAmount;
          const nextRgDueDate =
            applyRg && nextInvDate ? calculateDatePlusDays(nextInvDate, 365) : proj.retenueGarantieDueDate;

          const hasFranchise = Boolean(row.franchiseNumber || row.franchiseDate);

          const mergedProj: ODSProject = {
            ...proj,
            odsNumber: row.odsNumberNew || proj.odsNumber,
            odsDate: row.odsDate || proj.odsDate,
            receptionDate: nextRecDate,
            durationDays: nextDuration,
            calculatedEndDate: nextCalcEnd,
            bcNumber: row.bcNumber || proj.bcNumber,
            bcDate: row.bcDate || proj.bcDate,
            attachementDate: row.attachementDate || proj.attachementDate,
            proformaNumber: row.proformaNumber || proj.proformaNumber,
            proformaDate: row.proformaDate || proj.proformaDate,
            proformaAmount: row.proformaAmount > 0 ? row.proformaAmount : proj.proformaAmount,
            franchiseNumber: row.franchiseNumber || proj.franchiseNumber,
            franchiseDate: row.franchiseDate || proj.franchiseDate,
            franchiseStatus: hasFranchise ? 'received' : proj.franchiseStatus,
            finalInvoiceNumber: row.finalInvoiceNumber || proj.finalInvoiceNumber,
            finalInvoiceDate: nextInvDate,
            finalInvoiceAmount: nextInvAmt,
            retenueGarantieAmount: nextRgAmt,
            netPayableAmount: nextNetPayable,
            retenueGarantieDueDate: nextRgDueDate,
            paymentDate: row.paymentDate || proj.paymentDate,
            retenueGarantieRecoveredDate:
              row.retenueGarantieRecoveredDate || proj.retenueGarantieRecoveredDate,
            updatedAt: new Date().toISOString(),
          };

          return {
            ...mergedProj,
            currentStage: getRecommendedODSStage(mergedProj),
          };
        });

        // Sync linked worksite startDate / code where receptionDate or odsNumber updated
        const updatedWorksites = (prev.worksites || []).map((ws) => {
          const linkedProj = updatedODS.find((p) => p.worksiteId === ws.id && updatesMap.has(p.id));
          if (!linkedProj) return ws;
          const baseRec = linkedProj.receptionDate || linkedProj.odsDate;
          return {
            ...ws,
            code: linkedProj.odsNumber || ws.code,
            startDate: baseRec ? calculateProjectStartDateFromReception(baseRec) : ws.startDate,
          };
        });

        const { database: migrated } = migrateInstallationAbonnesTitles({
          ...prev,
          odsProjects: updatedODS,
          worksites: updatedWorksites,
        });

        return migrated;
      }, `تم تصحيح وحفظ (${selectedRows.length}) مشاريع ODS سحابياً بنجاح ✓`);

      setAppliedCount(selectedRows.length);
      showToast(`تم تحديث تواريخ الداتور والنواقص لـ (${selectedRows.length}) مشاريع ODS ✓`, 'success');
    } catch (err: any) {
      setApplyError(
        err?.message || 'تعذر حفظ التعديلات في السحابة. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.'
      );
    } finally {
      if (isMountedRef.current) {
        setIsApplying(false);
      }
    }
  };

  const scannedCount = rows.filter((r) => r.scanStatus === 'done' || r.scanStatus === 'error').length;
  const selectedCount = rows.filter((r) => r.selected).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-right">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-l from-amber-50 via-white to-sky-50 dark:from-amber-500/10 dark:via-slate-950 dark:to-slate-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/20 flex-shrink-0">
              <Calendar className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
                تصحيح جميع مشاريع الـ ODS بالداتور وإكمال النواقص بالـ AI ⚡
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                يعيد قراءة كل وثيقة ODS لفصل <strong>تاريخ الاستلام (ختم الداتور أسفل الورقة)</strong> عن <strong>تاريخ الـ ODS (أعلى الورقة)</strong>، ويجبد رقم وتاريخ <strong>الفرونشيز</strong> من الفاتورة النهائية تلقائياً.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition flex-shrink-0 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              disabled={isRunning || isApplying}
              onClick={() => setFilterMode('all_with_docs')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer disabled:opacity-50 ${
                filterMode === 'all_with_docs'
                  ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              جميع المشاريع المرفقة ({(db?.odsProjects || []).filter(hasAnyAttachedDoc).length})
            </button>
            <button
              type="button"
              disabled={isRunning || isApplying}
              onClick={() => setFilterMode('needs_fix')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition border cursor-pointer disabled:opacity-50 ${
                filterMode === 'needs_fix'
                  ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              التي بها نواقص واضحة ({(db?.odsProjects || []).filter((p) => getMissingBadgesForProject(p).length > 0).length})
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isRunning ? (
              <button
                type="button"
                onClick={() => {
                  stopRequestedRef.current = true;
                }}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs shadow flex items-center gap-1.5 cursor-pointer"
              >
                <StopCircle className="w-4 h-4" />
                <span>إيقاف مؤقت ({scannedCount}/{rows.length})</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={rows.length === 0 || isApplying}
                onClick={handleRunAllScans}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-xs shadow-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>بدء فحص وتصحيح الكل بالـ AI ({rows.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Apply Error / Success Alerts */}
        {applyError && (
          <div className="mx-4 mt-3 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <span className="break-words leading-relaxed font-medium">{applyError}</span>
          </div>
        )}

        {appliedCount !== null && !applyError && (
          <div className="mx-4 mt-3 p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span className="break-words leading-relaxed font-bold">
              تم اعتماد وحفظ التعديلات في السحابة لـ ({appliedCount}) مشاريع بنجاح ✓
            </span>
          </div>
        )}

        {/* List Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {rows.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 text-xs leading-relaxed">
              لا توجد مشاريع ODS مطابقة تحتوي على وثائق مرفقة حالياً.
            </div>
          ) : (
            rows.map((row) => (
              <div
                key={row.projectId}
                className={`p-3.5 sm:p-4 rounded-2xl border transition space-y-3 ${
                  row.scanStatus === 'error'
                    ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-300 dark:border-rose-500/40'
                    : row.selected
                    ? 'bg-amber-50/50 dark:bg-amber-500/5 border-amber-400 dark:border-amber-500/50'
                    : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Row Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) => updateRow(row.projectId, { selected: e.target.checked })}
                      className="w-4 h-4 rounded accent-amber-500 cursor-pointer flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30">
                          {row.odsNumberNew || row.odsNumber}
                        </span>
                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white break-words">
                          {row.title}
                        </span>
                      </div>

                      {row.missingBadges.length > 0 && row.scanStatus === 'pending' && (
                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                          {row.missingBadges.map((b, i) => (
                            <span
                              key={i}
                              className="text-[10px] px-2 py-0.5 rounded-lg bg-amber-100/70 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-300/70 dark:border-amber-500/30 font-bold"
                            >
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {row.scanStatus === 'scanning' && (
                      <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>جاري القراءة...</span>
                      </span>
                    )}
                    {row.scanStatus === 'done' && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${
                          row.hasChanges
                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {row.hasChanges ? 'تم العثور على تعديلات ✓' : 'مكتمل ومطابق'}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isRunning || isApplying || row.scanStatus === 'scanning'}
                      onClick={() => handleRescanOne(row.projectId)}
                      className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className="w-3 h-3 text-purple-500" />
                      <span>فحص</span>
                    </button>
                  </div>
                </div>

                {/* Live AI Progress / Error */}
                {row.scanNote && (
                  <p className="text-[11px] text-purple-700 dark:text-purple-300 font-bold break-words leading-relaxed">
                    {row.scanNote}
                  </p>
                )}
                {row.error && (
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium break-words leading-relaxed">
                    ⚠️ {row.error}
                  </p>
                )}

                {/* Comparison & Editable Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {/* Bottom Dateur Reception Date */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                        تاريخ الاستلام (الداتور أسفل الورقة)
                      </span>
                      {row.origReceptionDate && row.receptionDate && row.origReceptionDate !== row.receptionDate && (
                        <span className="text-[9px] font-mono text-rose-500 line-through">
                          {row.origReceptionDate}
                        </span>
                      )}
                    </div>
                    <input
                      type="date"
                      value={row.receptionDate}
                      onChange={(e) =>
                        updateRow(row.projectId, {
                          receptionDate: e.target.value,
                          selected: true,
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  {/* Top Header ODS Date */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
                        تاريخ الـ ODS (أعلى الورقة)
                      </span>
                      {row.origOdsDate && row.odsDate && row.origOdsDate !== row.odsDate && (
                        <span className="text-[9px] font-mono text-rose-500 line-through">
                          {row.origOdsDate}
                        </span>
                      )}
                    </div>
                    <input
                      type="date"
                      value={row.odsDate}
                      onChange={(e) =>
                        updateRow(row.projectId, {
                          odsDate: e.target.value,
                          selected: true,
                        })
                      }
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>

                  {/* Duration & BC */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                        المدة (يوم)
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={row.durationDays || ''}
                        onChange={(e) =>
                          updateRow(row.projectId, {
                            durationDays: Number(e.target.value) || 0,
                            selected: true,
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                        رقم BC
                      </span>
                      <input
                        type="text"
                        value={row.bcNumber}
                        onChange={(e) =>
                          updateRow(row.projectId, {
                            bcNumber: e.target.value,
                            selected: true,
                          })
                        }
                        placeholder="BC"
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Franchise N° & Date (also pulled from Final Invoice) */}
                  <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1.5">
                    <div>
                      <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 block mb-1">
                        رقم الفرونشيز
                      </span>
                      <input
                        type="text"
                        value={row.franchiseNumber}
                        onChange={(e) =>
                          updateRow(row.projectId, {
                            franchiseNumber: e.target.value,
                            selected: true,
                          })
                        }
                        placeholder="رقم..."
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 block mb-1">
                        تاريخ الفرونشيز
                      </span>
                      <input
                        type="date"
                        value={row.franchiseDate}
                        onChange={(e) =>
                          updateRow(row.projectId, {
                            franchiseDate: e.target.value,
                            selected: true,
                          })
                        }
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Secondary quick line showing calculated end date + invoice ref if updated */}
                {(row.calculatedEndDate || row.finalInvoiceNumber) && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                    {row.calculatedEndDate && (
                      <span className="font-mono flex items-center gap-1">
                        <FileCheck2 className="w-3.5 h-3.5 text-emerald-500" />
                        تاريخ الانتهاء المحسوب: <strong className="text-slate-900 dark:text-white">{row.calculatedEndDate}</strong>
                      </span>
                    )}
                    {row.finalInvoiceNumber && (
                      <span className="font-mono flex items-center gap-1">
                        <Hash className="w-3.5 h-3.5 text-indigo-500" />
                        فاتورة نهائية: <strong className="text-slate-900 dark:text-white">{row.finalInvoiceNumber}</strong>
                        {row.finalInvoiceDate ? ` (${row.finalInvoiceDate})` : ''}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
            <span>المحدد للاعتماد:</span>
            <strong className="font-mono text-slate-900 dark:text-white">{selectedCount}</strong>
            <span>من {rows.length}</span>
            {rows.some((r) => r.hasChanges) && (
              <button
                type="button"
                onClick={() =>
                  setRows((prev) =>
                    prev.map((r) => (r.hasChanges ? { ...r, selected: !prev.every((x) => !x.hasChanges || x.selected) } : r))
                  )
                }
                className="text-[11px] text-amber-700 dark:text-amber-300 font-bold hover:underline cursor-pointer"
              >
                تحديد/إلغاء المعدّلة
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-2xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
            >
              إغلاق
            </button>
            <button
              type="button"
              disabled={selectedCount === 0 || isRunning || isApplying}
              onClick={handleCommitSelected}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:brightness-105 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isApplying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الحفظ والمزامنة...</span>
                </>
              ) : (
                <>
                  <ArrowUpRight className="w-4 h-4 stroke-[2.5]" />
                  <span>اعتماد وحفظ التعديلات ({selectedCount}) ☁️</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
