import React, { useState, useEffect } from 'react';
import { 
  X, 
  FileText, 
  Calendar, 
  Clock, 
  Building2, 
  Upload, 
  CheckCircle2, 
  AlertCircle,
  FileCheck,
  Tag,
  Hash,
  Eye,
  Trash2,
  HardHat,
  Network,
  Sparkles,
  Bot,
  Loader2,
  RefreshCw,
  Wand2,
  MapPin,
  Camera
} from 'lucide-react';
import { CameraDocumentScannerModal } from './CameraDocumentScannerModal';
import { useApp } from '../../context/AppContext';
import { ODSProject, ODSProjectAttachedDoc, ODSProjectType } from '../../types';
import { 
  calculateODSEndDate, 
  calculateDurationBetweenDates, 
  calculateProjectStartDateFromReception,
  wasStartDateShiftedForWeekend,
  getODSDaysRemaining, 
  getODSProjectTypeInfo,
  findDuplicateODSProject,
  formatInstallationAbonnesTitle,
  INSTALLATION_ABONNES_ZONES,
  detectZoneFromTexts,
  normalizeZoneName
} from '../../utils/odsHelpers';
import { formatArabicDate, getTodayDateString } from '../../utils/formatters';
import {
  extractDocumentWithAI,
  formatAIError,
  prepareUploadedFile,
} from '../../utils/aiDocumentScanner';
import { resolveDocDataUrl } from '../../lib/cloudSync';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  projectToEdit?: ODSProject | null;
  defaultWorksiteId?: string;
  onOpenDocViewer?: (doc: ODSProjectAttachedDoc, title: string) => void;
}

export const ODSProjectModal: React.FC<Props> = ({
  isOpen,
  onClose,
  projectToEdit,
  defaultWorksiteId,
  onOpenDocViewer,
}) => {
  const { db, addODSProject, updateODSProject } = useApp();
  const safeWorksites = db?.worksites || [];

  const todayStr = getTodayDateString();

  // Form State
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [projectType, setProjectType] = useState<ODSProjectType>('odn_canalisation');
  const [worksiteId, setWorksiteId] = useState<string>('');
  const [clientName, setClientName] = useState('اتصالات الجزائر');
  
  // Stage 1 Fields
  const [odsNumber, setOdsNumber] = useState('');
  const [odsDate, setOdsDate] = useState(todayStr);
  const [bcNumber, setBcNumber] = useState('');
  const [bcDate, setBcDate] = useState(todayStr);
  const [receptionDate, setReceptionDate] = useState(todayStr);
  const [durationDays, setDurationDays] = useState<number | ''>(30);
  const [calculatedEndDate, setCalculatedEndDate] = useState<string>(() => calculateODSEndDate(todayStr, 30));
  const [notes, setNotes] = useState('');

  // Attached files
  const [odsDocument, setOdsDocument] = useState<ODSProjectAttachedDoc | undefined>(undefined);
  const [bcDocument, setBcDocument] = useState<ODSProjectAttachedDoc | undefined>(undefined);

  // AI Document Reading State
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [aiScanMessage, setAiScanMessage] = useState<string | null>(null);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Live Auto-Calculated Remaining Days Info
  const daysInfo = getODSDaysRemaining(calculatedEndDate);
  const duplicateODS = React.useMemo(
    () => findDuplicateODSProject(db?.odsProjects || [], odsNumber, projectToEdit?.id),
    [db?.odsProjects, odsNumber, projectToEdit?.id]
  );

  useEffect(() => {
    if (projectToEdit) {
      const editType = projectToEdit.projectType || 'odn_canalisation';
      const linkedWs = projectToEdit.worksiteId
        ? safeWorksites.find((w) => w.id === projectToEdit.worksiteId)
        : undefined;
      const rawLoc = projectToEdit.location || linkedWs?.location || '';
      const resolvedZone =
        editType === 'installation_abonnes'
          ? detectZoneFromTexts(
              rawLoc,
              projectToEdit.title,
              projectToEdit.notes,
              projectToEdit.odsDocument?.fileName
            ) || normalizeZoneName(rawLoc)
          : '';
      const initialLoc = resolvedZone || (rawLoc === 'غير محدد' ? '' : rawLoc);
      const initialTitle =
        editType === 'installation_abonnes'
          ? formatInstallationAbonnesTitle(projectToEdit.odsNumber, initialLoc) || projectToEdit.title || ''
          : projectToEdit.title || '';

      setTitle(initialTitle);
      setLocation(initialLoc);
      setProjectType(editType);
      setWorksiteId(projectToEdit.worksiteId || '');
      setClientName(projectToEdit.clientName || 'اتصالات الجزائر');
      setOdsNumber(projectToEdit.odsNumber || '');
      setOdsDate(projectToEdit.odsDate || todayStr);
      setBcNumber(projectToEdit.bcNumber || '');
      setBcDate(projectToEdit.bcDate || todayStr);
      const recDate = projectToEdit.receptionDate || todayStr;
      const dur = projectToEdit.durationDays || 30;
      setReceptionDate(recDate);
      setDurationDays(dur);
      setCalculatedEndDate(projectToEdit.calculatedEndDate || calculateODSEndDate(recDate, dur));
      setNotes(projectToEdit.notes || '');
      setOdsDocument(projectToEdit.odsDocument);
      setBcDocument(projectToEdit.bcDocument);
    } else {
      setTitle('');
      setLocation('');
      setProjectType('odn_canalisation');
      // Always default new ODS to '' so saving automatically opens a dedicated worksite with the ODS name & location
      setWorksiteId('');
      setClientName('اتصالات الجزائر (Algérie Télécom)');
      setOdsNumber('');
      setOdsDate(todayStr);
      setBcNumber('');
      setBcDate(todayStr);
      setReceptionDate(todayStr);
      setDurationDays(30);
      setCalculatedEndDate(calculateODSEndDate(todayStr, 30));
      setNotes('');
      setOdsDocument(undefined);
      setBcDocument(undefined);
    }
    setAiScanMessage(null);
    setErrorMessage(null);
  }, [projectToEdit, isOpen, defaultWorksiteId, todayStr]);

  // Keep title automatically formatted as "ODS Number - Zone" whenever projectType is 'installation_abonnes'
  useEffect(() => {
    if (projectType === 'installation_abonnes') {
      const formatted = formatInstallationAbonnesTitle(odsNumber, location);
      if (formatted) {
        setTitle(formatted);
      }
    }
  }, [projectType, odsNumber, location]);

  if (!isOpen) return null;

  const needsOdsFill = Boolean(
    projectToEdit &&
      odsDocument &&
      (odsDocument.dataUrl || odsDocument.blobRef) &&
      (!odsDate || !receptionDate || !bcNumber || receptionDate === odsDate)
  );

  const effectiveProjectStartDate = receptionDate
    ? calculateProjectStartDateFromReception(receptionDate)
    : '';
  const isStartShiftedForWeekend = wasStartDateShiftedForWeekend(receptionDate);

  // Smart Calculation Handler: When reception date changes
  const handleReceptionDateChange = (newDate: string) => {
    setReceptionDate(newDate);
    if (durationDays !== '' && Number(durationDays) > 0) {
      setCalculatedEndDate(calculateODSEndDate(newDate, Number(durationDays)));
    } else if (calculatedEndDate) {
      const startFromRec = calculateProjectStartDateFromReception(newDate);
      const dur = calculateDurationBetweenDates(startFromRec, calculatedEndDate);
      if (dur > 0) setDurationDays(dur);
    }
  };

  // Smart Calculation Handler: When duration (days) changes
  const handleDurationChange = (valStr: string) => {
    if (valStr === '') {
      setDurationDays('');
      return;
    }
    const num = parseInt(valStr, 10);
    if (isNaN(num)) return;
    setDurationDays(num);
    if (num > 0 && receptionDate) {
      setCalculatedEndDate(calculateODSEndDate(receptionDate, num));
    }
  };

  // Smart Calculation Handler: When user clicks duration presets
  const handlePresetDuration = (days: number) => {
    setDurationDays(days);
    if (receptionDate) {
      setCalculatedEndDate(calculateODSEndDate(receptionDate, days));
    }
  };

  // Smart Calculation Handler: When user picks or changes the calculated end date directly
  const handleEndDateChange = (newEndDate: string) => {
    setCalculatedEndDate(newEndDate);
    if (receptionDate && newEndDate) {
      const startFromRec = calculateProjectStartDateFromReception(receptionDate);
      const dur = calculateDurationBetweenDates(startFromRec, newEndDate);
      if (dur >= 0) {
        setDurationDays(dur);
      }
    }
  };

  const formatFriendlyError = (raw: string): string => formatAIError(raw);

  /**
   * AI Document Scanner: Multi-pass extraction separating top header odsDate from bottom Dateur receptionDate
   */
  const scanDocumentWithAI = async (
    dataUrlOrDoc: string | ODSProjectAttachedDoc,
    fileName?: string,
    isAutoBackfill = false,
    allowDeepRetry = false
  ) => {
    setIsAiScanning(true);
    setAiScanMessage(isAutoBackfill ? 'جاري فحص وثيقة الـ ODS لإكمال التواريخ والأرقام الناقصة...' : null);
    setErrorMessage(null);

    try {
      const resolvedUrl =
        typeof dataUrlOrDoc === 'string' ? dataUrlOrDoc : await resolveDocDataUrl(dataUrlOrDoc);
      if (!resolvedUrl) {
        if (!isAutoBackfill) {
          setErrorMessage('تعذر تحميل الوثيقة للقراءة. يرجى المحاولة مرة أخرى.');
        }
        return;
      }
      const data = await extractDocumentWithAI(resolvedUrl, fileName, 'ODS', {
        maxDeepRetries: allowDeepRetry ? 1 : 0,
        onProgress: (msg) => setAiScanMessage(msg),
      });
      const filled: string[] = [];

      const extractedOdsNumber = (data.odsNumber || data.referenceNumber || '').trim();
      if (extractedOdsNumber) {
        if (!isAutoBackfill || !odsNumber) {
          setOdsNumber(extractedOdsNumber);
          filled.push(`رقم الـ ODS (${extractedOdsNumber})`);
        }
        const dup = findDuplicateODSProject(db?.odsProjects || [], extractedOdsNumber, projectToEdit?.id);
        if (dup) {
          setErrorMessage(`ممنوع تكرار نفس الـ ODS! الرقم "${extractedOdsNumber}" مسجل مسبقاً للمشروع "${dup.title}".`);
        }
      }
      const resolvedType = (data.projectType as ODSProjectType) || projectType;
      const effectiveOdsNum = extractedOdsNumber || odsNumber;
      const detectedZone =
        detectZoneFromTexts(
          data.location,
          data.detectedWorksiteName,
          data.objet,
          data.title,
          data.notes,
          data.summary,
          fileName
        ) || normalizeZoneName(data.location || data.detectedWorksiteName);

      if (resolvedType === 'installation_abonnes') {
        const effectiveZone = detectedZone || location;
        const autoTitle = formatInstallationAbonnesTitle(effectiveOdsNum, effectiveZone);
        if (autoTitle) {
          setTitle(autoTitle);
          filled.push('الاسم (رقم ODS والزون)');
        }
      } else {
        const extractedTitle = (data.objet || data.title || data.documentTitle || '').trim();
        if (extractedTitle && (!title || title.trim() === '' || (!projectToEdit && Boolean(data.objet || data.title)))) {
          setTitle(extractedTitle);
          filled.push('اسم المشروع (Objet)');
        }
      }

      // Strictly separate top-header odsDate from bottom rubber-stamp Dateur receptionDate!
      const cleanedOdsDate = (data.odsDate || data.documentDate || '').trim();
      const cleanedRecDate = (data.receptionDate || '').trim();

      if (cleanedOdsDate && (!isAutoBackfill || !odsDate || odsDate === todayStr)) {
        setOdsDate(cleanedOdsDate);
        filled.push(`تاريخ الـ ODS (${cleanedOdsDate})`);
      }
      if (
        cleanedRecDate &&
        (!isAutoBackfill || !receptionDate || receptionDate === todayStr || (odsDate && receptionDate === odsDate && cleanedRecDate !== odsDate))
      ) {
        setReceptionDate(cleanedRecDate);
        filled.push(`تاريخ الاستلام بالداتور (${cleanedRecDate})`);
      }

      const effectiveRecDate = cleanedRecDate || receptionDate;

      // Always calculate project end date starting from receptionDate (bottom dateur stamp)
      const extractedDays = Number(data.durationDays);
      if (extractedDays > 0 && (!isAutoBackfill || !durationDays)) {
        setDurationDays(extractedDays);
        if (effectiveRecDate) {
          setCalculatedEndDate(calculateODSEndDate(effectiveRecDate, extractedDays));
        }
        filled.push(`المدة (${extractedDays} يوماً)`);
      } else if (data.calculatedEndDate) {
        if (!isAutoBackfill || !calculatedEndDate) {
          setCalculatedEndDate(data.calculatedEndDate);
        }
        const effectiveStart = effectiveRecDate
          ? calculateProjectStartDateFromReception(effectiveRecDate)
          : '';
        const dur = calculateDurationBetweenDates(effectiveStart || effectiveRecDate, data.calculatedEndDate);
        if (dur > 0) {
          setDurationDays(dur);
          filled.push(`تاريخ الانتهاء والمدة (${dur} يوماً)`);
        }
      } else if (cleanedRecDate && Number(durationDays) > 0) {
        setCalculatedEndDate(calculateODSEndDate(cleanedRecDate, Number(durationDays)));
      }

      if (data.bcNumber && (!isAutoBackfill || !bcNumber)) {
        setBcNumber(data.bcNumber);
        filled.push(`رقم بون كوموند (${data.bcNumber})`);
      }
      if (data.bcDate && (!isAutoBackfill || !bcDate || bcDate === todayStr)) {
        setBcDate(data.bcDate);
      }
      if (data.clientName || data.supplierOrClient) {
        if (!isAutoBackfill || !clientName) {
          setClientName((data.clientName || data.supplierOrClient)!.trim());
        }
      }
      if (data.projectType && (!isAutoBackfill || !projectType)) {
        setProjectType(data.projectType as ODSProjectType);
        filled.push('نوع المشروع');
      }
      const extractedLoc = detectedZone || (data.location || data.detectedWorksiteName || '').trim();
      if (extractedLoc && (!isAutoBackfill || !location)) {
        setLocation(extractedLoc);
        filled.push(`الزون / المكان (${extractedLoc})`);
      }
      if (!isAutoBackfill && (data.notes || data.summary)) {
        const summaryNote = (data.notes || data.summary || '').trim();
        if (summaryNote) {
          setNotes((prev) => (prev ? `${prev}\n${summaryNote}` : summaryNote));
        }
      }

      if (filled.length > 0) {
        setAiScanMessage(
          `تم استخراج البيانات بنجاح بواسطة الذكاء الاصطناعي: ${filled.join(' • ')}${!cleanedRecDate ? ' (يرجى التأكد من ختم الداتور أسفل الورقة)' : ' ✨'}`
        );
      } else if (!isAutoBackfill) {
        setAiScanMessage('تم فحص الوثيقة بالذكاء الاصطناعي بنجاح.');
      } else {
        setAiScanMessage(null);
      }
    } catch (err: any) {
      console.error('AI Scan Error:', err);
      if (!isAutoBackfill) {
        setErrorMessage(formatAIError(err?.message || 'حدث خطأ أثناء قراءة الوثيقة بواسطة الذكاء الاصطناعي.'));
      } else {
        setAiScanMessage(null);
      }
    } finally {
      setIsAiScanning(false);
    }
  };

  // File upload handler with unified compression & AI extraction
  const processSelectedODSFile = async (file: File) => {
    setErrorMessage(null);
    setAiScanMessage(null);
    setIsAiScanning(true);

    try {
      const prepared = await prepareUploadedFile(file);
      const docObj: ODSProjectAttachedDoc = {
        name: `وثيقة أمر الـ ODS ${odsNumber || prepared.fileName}`,
        dataUrl: prepared.dataUrl,
        fileName: prepared.fileName,
        fileType: prepared.fileType === 'pdf' ? 'pdf' : prepared.fileType === 'image' ? 'image' : 'document',
        fileSize: prepared.fileSize,
        uploadedAt: new Date().toISOString(),
      };

      setOdsDocument(docObj);
      await scanDocumentWithAI(prepared.dataUrl, prepared.fileName);
    } catch (err: any) {
      setIsAiScanning(false);
      setErrorMessage(formatAIError(err?.message || 'تعذر قراءة الملف المرفق.'));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedODSFile(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanOdsNumber = odsNumber.trim();
    if (!cleanOdsNumber) {
      setErrorMessage('يرجى إدخال رقم أمر بداية الأشغال (ODS).');
      return;
    }
    if (duplicateODS) {
      setErrorMessage(`ممنوع تكرار نفس الـ ODS! الرقم "${cleanOdsNumber}" مسجل مسبقاً للمشروع "${duplicateODS.title}".`);
      return;
    }
    if (!receptionDate) {
      setErrorMessage('يرجى تحديد تاريخ استلام الـ ODS.');
      return;
    }

    const finalDuration = Number(durationDays) || calculateDurationBetweenDates(receptionDate, calculatedEndDate) || 30;
    const finalEndDate = calculatedEndDate || calculateODSEndDate(receptionDate, finalDuration);
    const resolvedLocation =
      projectType === 'installation_abonnes'
        ? normalizeZoneName(location) || location.trim()
        : location.trim();
    const resolvedTitle =
      projectType === 'installation_abonnes'
        ? formatInstallationAbonnesTitle(cleanOdsNumber, resolvedLocation) || cleanOdsNumber
        : title.trim() || `مشروع ODS ${cleanOdsNumber}`;

    const resolvedWorksiteId = worksiteId || undefined;

    setIsSubmitting(true);
    try {
      if (projectToEdit) {
        updateODSProject(projectToEdit.id, {
          title: resolvedTitle,
          location: resolvedLocation || undefined,
          projectType: projectType || 'odn_canalisation',
          worksiteId: resolvedWorksiteId,
          clientName: clientName.trim(),
          odsNumber: cleanOdsNumber,
          odsDate,
          bcNumber: bcNumber.trim(),
          bcDate,
          receptionDate,
          durationDays: finalDuration,
          calculatedEndDate: finalEndDate,
          odsDocument,
          bcDocument,
          notes: notes.trim(),
        });
      } else {
        addODSProject({
          title: resolvedTitle,
          location: resolvedLocation || undefined,
          projectType: projectType || 'odn_canalisation',
          worksiteId: resolvedWorksiteId,
          clientName: clientName.trim(),
          odsNumber: cleanOdsNumber,
          odsDate,
          bcNumber: bcNumber.trim(),
          bcDate,
          receptionDate,
          durationDays: finalDuration,
          calculatedEndDate: finalEndDate,
          odsDocument,
          bcDocument,
          franchiseStatus: 'waiting',
          paymentStatus: 'unpaid',
          applyRetenueGarantie: true,
          retenueGarantieRate: 5,
          retenueGarantieStatus: 'pending',
          currentStage: 'execution',
          notes: notes.trim(),
        });
      }
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'حدث خطأ أثناء حفظ المشروع.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 dark:bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
    >
      <div 
        className="w-full max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-right"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/95 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 dark:bg-amber-400/15 border border-amber-500/30 dark:border-amber-400/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shadow-md">
              <FileCheck className="w-6 h-6 stroke-[2.3]" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>{projectToEdit ? 'تعديل مشروع الـ ODS' : 'إضافة مشروع جديد (بأمر بداية الأشغال ODS)'}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-300 dark:border-emerald-500/30">
                  سحابي ومباشر ⚡
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                أدخل وثيقة الـ ODS، واملأ بيانات المشروع وسند الطلب وفترة الإنجاز المحددة
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-200 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* On-Demand Missing ODS Fields AI Fill Banner */}
        {needsOdsFill && !isAiScanning && odsDocument && (
          <div className="px-4 py-2.5 bg-purple-50/90 dark:bg-purple-950/40 border-b border-purple-200 dark:border-purple-500/30 flex items-center justify-between gap-2 flex-wrap text-xs">
            <span className="font-bold text-purple-900 dark:text-purple-200 break-words leading-relaxed">
              توجد حقول ناقصة أو تاريخ الداتور بحاجة للتحقق في وثيقة الـ ODS
            </span>
            <button
              type="button"
              onClick={() => scanDocumentWithAI(odsDocument, odsDocument.fileName, true, true)}
              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-[11px] shadow flex items-center gap-1.5 cursor-pointer flex-shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>فحص وإكمال بالـ AI ⚡</span>
            </button>
          </div>
        )}

        {/* AI Scanning Status Banner */}
        {isAiScanning && (
          <div className="p-3 bg-gradient-to-r from-purple-50 via-white to-indigo-50 dark:from-purple-950/80 dark:via-slate-900 dark:to-indigo-950/80 border-b border-purple-300 dark:border-purple-500/30 flex items-center gap-3 animate-pulse">
            <div className="w-8 h-8 rounded-xl bg-purple-100 dark:bg-purple-500/20 text-purple-600 dark:text-purple-300 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-4 h-4 animate-spin" />
            </div>
            <div className="text-xs min-w-0">
              <p className="font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                <span>{aiScanMessage || 'جاري قراءة وتحليل الوثيقة بالذكاء الاصطناعي...'}</span>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600 dark:text-purple-400 flex-shrink-0" />
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">يتم استخراج رقم الـ ODS، تاريخ الأعلى وختم الداتور بالأسفل، المدة المحددة، وبون كوموند تلقائياً.</p>
            </div>
          </div>
        )}

        {/* AI Scan Success Banner */}
        {aiScanMessage && !isAiScanning && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-300 dark:border-emerald-500/40 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="font-medium break-words leading-relaxed">{aiScanMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiScanMessage(null)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs px-1.5 py-0.5 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Error Alert with Smart Retry & Clean Arabic */}
        {errorMessage && (
          <div className="p-3.5 bg-gradient-to-r from-rose-50 via-white to-rose-50 dark:from-rose-950/80 dark:via-slate-900 dark:to-rose-950/80 border-b border-rose-300 dark:border-rose-500/40 text-xs flex flex-wrap items-center justify-between gap-2.5 shadow-lg">
            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 min-w-0 flex-1">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              <span className="leading-relaxed font-medium">{formatFriendlyError(errorMessage)}</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {(odsDocument?.dataUrl || odsDocument?.blobRef) && (
                <button
                  type="button"
                  disabled={isAiScanning}
                  onClick={() => scanDocumentWithAI(odsDocument, odsDocument.fileName, false, true)}
                  className="px-3 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white rounded-xl font-bold flex items-center gap-1.5 shadow transition-all active:scale-95 disabled:opacity-50 text-xs cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>إعادة المحاولة الآن ⚡</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg text-xs cursor-pointer"
                title="إغلاق التنبيه"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          
          {/* Section 1: Basic Information */}
          <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-3.5">
            <h3 className="text-xs font-black text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              <span>معلومات وتصنيف المشروع</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  {projectType === 'installation_abonnes'
                    ? 'اسم المشروع (ربط المشتركين: رقم الـ ODS والزون فقط)'
                    : 'اسم المشروع (من خانة Objet في الـ ODS)'}{' '}
                  <span className="text-amber-500 dark:text-amber-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  readOnly={projectType === 'installation_abonnes'}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    projectType === 'installation_abonnes'
                      ? 'يُضبط تلقائياً من رقم ODS والزون (مثال: 280/2026 - مسيلة)'
                      : 'يُملأ تلقائياً من خانة Objet / الموضوع داخل وثيقة الـ ODS'
                  }
                  className={`w-full border rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition ${
                    projectType === 'installation_abonnes'
                      ? 'bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 font-bold cursor-default'
                      : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400'
                  }`}
                />
              </div>

              {/* Project / Worksite Location (Zone) */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  <span>
                    {projectType === 'installation_abonnes'
                      ? 'الزون / المنطقة (تُضاف تلقائياً بعد رقم ODS)'
                      : 'مكان المشروع / الورشة (الزون / البلدية / الحي)'}
                  </span>
                </label>
                {projectType === 'installation_abonnes' && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {INSTALLATION_ABONNES_ZONES.map((zone) => {
                      const isSelected = normalizeZoneName(location) === zone;
                      return (
                        <button
                          key={zone}
                          type="button"
                          onClick={() => setLocation(zone)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500 dark:bg-amber-400 text-slate-950 border-amber-500 dark:border-amber-400 shadow-sm'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          {zone}
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={
                    projectType === 'installation_abonnes'
                      ? 'اختر الزون أعلاه أو اكتب: مسيلة، سيدي عيسى، بوسعادة، مسيلة 2'
                      : 'مثال: مسيلة / سيدي عيسى / بوسعادة / مسيلة 2'
                  }
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
                />
              </div>

              {/* Project Type */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  نوع مشروع الألياف البصرية <span className="text-amber-500 dark:text-amber-400">*</span>
                </label>
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as ODSProjectType)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none transition font-sans cursor-pointer"
                >
                  <option value="odn_canalisation" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">🚜 ODN Canalisation (قنوات ومسارات الأنابيب)</option>
                  <option value="odn" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">🌐 ODN (شبكة التوزيع وكوابل الألياف)</option>
                  <option value="installation_abonnes" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">🔌 Installation les abonnés (ربط المشتركين)</option>
                  <option value="other" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">📁 أشغال أو خدمات أخرى</option>
                </select>
              </div>

              {/* Client Name */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  الهيئة أو المتعامل (صاحب المشروع)
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="مثال: اتصالات الجزائر (Algérie Télécom)"
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
                />
              </div>

              {/* Link with Worksite (All ODS project types auto-open or link to a worksite) */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  ورشة العمل المرتبطة
                </label>
                <select
                  value={worksiteId}
                  onChange={(e) => setWorksiteId(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none transition font-sans cursor-pointer"
                >
                  <option value="" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">✨ فتح ورشة عمل جديدة تلقائياً باسم الـ ODS ومكانها</option>
                  {safeWorksites.map((ws) => (
                    <option key={ws.id} value={ws.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      ورشة موجودة: {ws.name} {ws.code ? `(${ws.code})` : ''} - {ws.location || ''}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-emerald-700 dark:text-emerald-300/90 mt-1">
                  عند حفظ أي ODS جديد (بما في ذلك FTTH Abonnés) سيتم فتح ورشة عمل تلقائياً باسم المشروع ومكانه لمتابعة العمال والمصاريف
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Stage 1 - ODS & Bon de commande details */}
          <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-3.5">
            <h3 className="text-xs font-black text-amber-600 dark:text-amber-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                <span>بيانات أمر بداية الأشغال (ODS) وسند الطلب (BC)</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 font-mono">
                المرحلة 1
              </span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              
              {/* ODS Number */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  رقم أمر بداية الأشغال (N° ODS) <span className="text-amber-500 dark:text-amber-400">*</span>
                </label>
                <div className="relative">
                  <Hash className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={odsNumber}
                    onChange={(e) => setOdsNumber(e.target.value)}
                    placeholder="مثال: ODS N° 05/2024 أو 142/DOT/2024"
                    className={`w-full bg-white dark:bg-slate-900 border rounded-xl px-3 py-2 pl-9 text-xs text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition ${
                      duplicateODS
                        ? 'border-rose-500 focus:border-rose-400'
                        : 'border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400'
                    }`}
                  />
                </div>
                {duplicateODS && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 font-bold mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>ممنوع التكرار: هذا الـ ODS مسجل مسبقاً ({duplicateODS.title})</span>
                  </p>
                )}
              </div>

              {/* ODS Date */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  تاريخ تحرير الـ ODS
                </label>
                <input
                  type="date"
                  value={odsDate}
                  onChange={(e) => setOdsDate(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none transition"
                />
              </div>

              {/* Bon de commande Number */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  رقم سند الطلب (N° Bon de Commande / Marché)
                </label>
                <div className="relative">
                  <Hash className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="text"
                    value={bcNumber}
                    onChange={(e) => setBcNumber(e.target.value)}
                    placeholder="مثال: BC N° 2024/089"
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 pl-9 text-xs text-slate-900 dark:text-white font-mono placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
                  />
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">مذكور داخل وثيقة الـ ODS</p>
              </div>

              {/* Bon de commande Date */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  تاريخ سند الطلب (Date BC)
                </label>
                <input
                  type="date"
                  value={bcDate}
                  onChange={(e) => setBcDate(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Smart Duration & Date Calculation (الحساب الذكي ثنائي الاتجاه) */}
          <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-amber-300 dark:border-amber-500/40 space-y-3.5 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-black text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>المدة وتاريخ الانتهاء (الحساب الذكي ⚡)</span>
              </h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 font-mono font-bold">
                حساب متزامن ثنائي الاتجاه
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              
              {/* Reception Date */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  تاريخ استلام الـ ODS (بالداتور أسفل الورقة) <span className="text-amber-500 dark:text-amber-400">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={receptionDate}
                  onChange={(e) => handleReceptionDateChange(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none transition"
                />
                <p className="text-[10px] text-amber-700 dark:text-amber-300/90 mt-1">
                  تاريخ الختم/الداتور أسفل الورقة — يبدأ المشروع في يوم العمل الموالي (وإذا صادف الجمعة أو السبت يرحل للأحد)
                </p>
              </div>

              {/* Duration in Days */}
              <div>
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  المدة المحددة للإنجاز (بالأيام) <span className="text-amber-500 dark:text-amber-400">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    required
                    value={durationDays}
                    onChange={(e) => handleDurationChange(e.target.value)}
                    placeholder="عدد الأيام"
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none transition"
                  />
                  <div className="flex gap-1 flex-shrink-0">
                    {[15, 30, 45, 60, 90].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handlePresetDuration(preset)}
                        className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                          durationDays === preset 
                            ? 'bg-amber-500 dark:bg-amber-400 text-slate-950 border-amber-500 dark:border-amber-400 shadow-sm' 
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {preset}ي
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">أدخل عدد الأيام أو اضغط على الأزرار السريعة</p>
              </div>

              {/* End Date Input & Picker */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-800 dark:text-white mb-1">
                  تاريخ انتهاء المدة المحدد (Date d'expiration / Fin de délai)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={calculatedEndDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none transition"
                  />
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  يُحسب تلقائياً بدءاً من تاريخ بداية المشروع الفعلي + المدة، أو يمكنك تحديده مباشرة ليتم حساب عدد الأيام تلقائياً
                </p>
              </div>
            </div>

            {/* Calculated Output Banner */}
            <div className="p-3 rounded-xl bg-white dark:bg-slate-900/90 border border-amber-300 dark:border-amber-500/30 space-y-2">
              {effectiveProjectStartDate && (
                <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-slate-600 dark:text-slate-300 font-bold">تاريخ بداية المشروع الفعلي:</span>
                    <strong className="font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30">
                      {effectiveProjectStartDate}
                    </strong>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      ({formatArabicDate(effectiveProjectStartDate, true)})
                    </span>
                  </div>
                  {isStartShiftedForWeekend && (
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      تم الترحيل للأحد (بعد عطلة الجمعة والسبت)
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                  <span className="text-xs text-slate-600 dark:text-slate-300">أجل الإنجاز المعتمد:</span>
                  <strong className="text-xs sm:text-sm font-mono text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800">
                    {calculatedEndDate}
                  </strong>
                  <span className="text-xs text-amber-600 dark:text-amber-300 font-mono">({durationDays || 0} يوماً)</span>
                </div>

                <div className={`text-xs px-2.5 py-1 rounded-lg border font-bold ${daysInfo.badgeClass}`}>
                  {daysInfo.text}
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Document Attachment & AI Scanner (نسخة أمر الـ ODS مع القراءة بالذكاء الاصطناعي) */}
          <div className="bg-slate-50 dark:bg-slate-950/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800/80 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-xs font-black text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                <span>إرفاق وثيقة أمر بداية الأشغال (ODS) وقراءتها آلياً</span>
              </h3>
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                (صورة واضحة أو PDF)
              </span>
            </div>

            {/* ODS Document Upload Card */}
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 font-bold">
                <span>نسخة أمر الـ ODS (مرفق)</span>
                {(odsDocument?.dataUrl || odsDocument?.blobRef) && (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-normal">تم إرفاق الوثيقة بنجاح ✓</span>
                )}
              </div>

              {(odsDocument?.dataUrl || odsDocument?.blobRef) ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCheck className="w-4 h-4 text-amber-500 dark:text-amber-400 flex-shrink-0" />
                      <span className="text-xs text-slate-800 dark:text-slate-200 truncate font-mono">
                        {odsDocument.fileName || `وثيقة ODS ${odsNumber}`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {onOpenDocViewer && (
                        <button
                          type="button"
                          onClick={() => onOpenDocViewer(odsDocument, `أمر بداية الأشغال ${odsNumber}`)}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-transparent text-xs font-medium flex items-center gap-1 transition cursor-pointer"
                          title="معاينة الوثيقة"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setOdsDocument(undefined);
                          setAiScanMessage(null);
                        }}
                        className="p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-slate-800 text-rose-600 dark:text-rose-400 transition cursor-pointer"
                        title="حذف الملف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Manual AI Re-Scan Button */}
                  <button
                    type="button"
                    disabled={isAiScanning}
                    onClick={() => scanDocumentWithAI(odsDocument!, odsDocument!.fileName, false, true)}
                    className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 dark:from-purple-900/60 dark:to-indigo-900/60 dark:hover:from-purple-800 dark:hover:to-indigo-800 border border-purple-400/50 dark:border-purple-500/40 text-white dark:text-purple-200 dark:hover:text-white font-bold text-xs flex items-center justify-center gap-2 transition active:scale-98 shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isAiScanning ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>جاري قراءة واستخراج البيانات بالذكاء الاصطناعي...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-amber-200 dark:text-amber-300" />
                        <span>إعادة قراءة الوثيقة واستخراج الخانات بالذكاء الاصطناعي ⚡</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col items-center justify-center p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400/60 transition cursor-pointer bg-slate-50 dark:bg-slate-950/50 group text-center">
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/10 dark:bg-amber-400/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2 group-hover:scale-110 transition">
                      <Upload className="w-5 h-5" />
                    </div>
                    <span className="text-xs text-slate-900 dark:text-white font-bold">
                      1. رفع وثيقة ODS من الجهاز
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                      صورة أو PDF جاهز (مع قراءة AI ⚡)
                    </span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setIsCameraScannerOpen(true)}
                    className="flex flex-col items-center justify-center p-5 rounded-xl border border-dashed border-sky-300 dark:border-sky-500/40 hover:border-sky-500 transition cursor-pointer bg-sky-50/50 dark:bg-sky-950/20 group text-center"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center mb-2 group-hover:scale-110 transition">
                      <Camera className="w-5 h-5" />
                    </div>
                    <span className="text-xs text-slate-900 dark:text-white font-bold">
                      2. مسح بالكاميرا ← PDF 📷
                    </span>
                    <span className="text-[10px] text-sky-700 dark:text-sky-300 mt-1">
                      تصوير الورقة وتحويلها إلى PDF ثم قراءتها
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Section 5: Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              ملاحظات إضافية حول المشروع
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: شروط الاتفاق، مكان انطلاق الكابلات، اتصالات المسؤول التقني..."
              className="w-full bg-white dark:bg-slate-950/60 border border-slate-300 dark:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition resize-none"
            />
          </div>

          {/* Submit Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs flex items-center gap-1.5 transition active:scale-95 shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'جاري الحفظ...' : projectToEdit ? 'حفظ التعديلات' : 'تأكيد وحفظ مشروع الـ ODS'}</span>
            </button>
          </div>

        </form>

      </div>

      <CameraDocumentScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onPdfReady={(pdfFile) => {
          processSelectedODSFile(pdfFile);
        }}
      />
    </div>
  );
};
