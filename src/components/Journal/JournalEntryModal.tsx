import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  PenLine,
  Mic,
  Square,
  Sparkles,
  Loader2,
  Calendar,
  Clock,
  Paperclip,
  Camera,
  Trash2,
  FileText,
  Image as ImageIcon,
  AlertCircle,
  HelpCircle,
  Check,
  Languages,
} from 'lucide-react';
import {
  JournalAttachment,
  JournalEntry,
  JournalEventType,
  JournalLanguagePreference,
  Worksite,
} from '../../types';
import { useApp } from '../../context/AppContext';
import {
  getCurrentLocalDateString,
  getCurrentLocalTimeString,
  JOURNAL_EVENT_TYPES,
} from '../../utils/journalHelpers';
import { processJournalInputWithAI } from '../../utils/journalAI';
import { prepareUploadedFile } from '../../utils/aiDocumentScanner';
import { CameraDocumentScannerModal } from '../Files/CameraDocumentScannerModal';
import { resolveJournalAttachmentUrl } from '../../lib/journalSync';

interface Props {
  isOpen: boolean;
  worksite: Worksite;
  entryToEdit?: JournalEntry | null;
  defaultDate?: string;
  onClose: () => void;
}

type InputMode = 'manual' | 'voice' | 'ai';

function getSupportedRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

export const JournalEntryModal: React.FC<Props> = ({
  isOpen,
  worksite,
  entryToEdit,
  defaultDate,
  onClose,
}) => {
  const { addJournalEntry, updateJournalEntry, showToast } = useApp();

  const [mode, setMode] = useState<InputMode>('manual');
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<JournalEventType>('travaux_realises');
  const [date, setDate] = useState(getCurrentLocalDateString());
  const [time, setTime] = useState(getCurrentLocalTimeString());
  const [rawInputText, setRawInputText] = useState('');
  const [arabicText, setArabicText] = useState('');
  const [frenchText, setFrenchText] = useState('');
  const [summary, setSummary] = useState('');
  const [observations, setObservations] = useState('');
  const [preferredLang, setPreferredLang] = useState<JournalLanguagePreference>('ar');
  const [aiGenerated, setAiGenerated] = useState(false);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);

  // AI Processing & Clarification state
  const [isAiProcessing, setIsAiProcessing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [clarificationQuestions, setClarificationQuestions] = useState<string[]>([]);
  const [hasReviewedAiDraft, setHasReviewedAiDraft] = useState(false);

  // Attachments
  const [attachments, setAttachments] = useState<JournalAttachment[]>([]);
  const [attachmentPreviewMap, setAttachmentPreviewMap] = useState<Record<string, string>>({});
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Save state
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const stopMediaResources = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsRecording(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopMediaResources();
      return;
    }

    if (entryToEdit) {
      setMode(entryToEdit.inputMethod || 'manual');
      setTitle(entryToEdit.title || '');
      setEventType(entryToEdit.eventType || 'travaux_realises');
      setDate(entryToEdit.date || getCurrentLocalDateString());
      setTime(entryToEdit.time || getCurrentLocalTimeString());
      setRawInputText(entryToEdit.rawInputText || '');
      setArabicText(entryToEdit.arabicText || entryToEdit.description || '');
      setFrenchText(entryToEdit.frenchText || '');
      setSummary(entryToEdit.summary || '');
      setObservations(entryToEdit.observations || '');
      setPreferredLang(entryToEdit.preferredLang || 'ar');
      setAiGenerated(Boolean(entryToEdit.aiGenerated));
      setAttachments(entryToEdit.attachments || []);
      setHasReviewedAiDraft(true);
    } else {
      setMode('manual');
      setTitle('');
      setEventType('travaux_realises');
      setDate(defaultDate && /^\d{4}-\d{2}-\d{2}$/.test(defaultDate) ? defaultDate : getCurrentLocalDateString());
      setTime(getCurrentLocalTimeString());
      setRawInputText('');
      setArabicText('');
      setFrenchText('');
      setSummary('');
      setObservations('');
      setPreferredLang('ar');
      setAiGenerated(false);
      setAttachments([]);
      setHasReviewedAiDraft(false);
    }

    setRecordedAudioBlob(null);
    setRecordedAudioUrl(null);
    setRecordingSeconds(0);
    setAiError(null);
    setClarificationQuestions([]);
    setFormError(null);

    return () => {
      stopMediaResources();
    };
  }, [isOpen, entryToEdit, defaultDate]);

  // Cleanup audio object URL
  useEffect(() => {
    return () => {
      if (recordedAudioUrl) {
        URL.revokeObjectURL(recordedAudioUrl);
      }
    };
  }, [recordedAudioUrl]);

  // Resolve existing image attachment thumbnails on edit
  useEffect(() => {
    if (!isOpen || attachments.length === 0) return;
    let cancelled = false;
    (async () => {
      const updates: Record<string, string> = {};
      for (const att of attachments) {
        if (att.fileType !== 'image') continue;
        if (att.dataUrl) {
          updates[att.id] = att.dataUrl;
          continue;
        }
        const resolved = await resolveJournalAttachmentUrl(att);
        if (resolved && !cancelled) {
          updates[att.id] = resolved;
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setAttachmentPreviewMap((prev) => ({ ...prev, ...updates }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, attachments]);

  if (!isOpen) return null;

  const startVoiceRecording = async () => {
    setAiError(null);
    setFormError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setAiError('المتصفح لا يدعم التسجيل الصوتي المباشر. يمكنك الكتابة أو استخدام لوحة مفاتيح الصوت في الهاتف.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordingChunksRef.current = [];

      const mimeType = getSupportedRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordingChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(recordingChunksRef.current, { type: finalType });
        if (blob.size > 0) {
          setRecordedAudioBlob(blob);
          const url = URL.createObjectURL(blob);
          setRecordedAudioUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
      };

      recorder.start(300);
      setIsRecording(true);
      setRecordingSeconds(0);
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      const msg = String(err?.name || err?.message || err);
      if (msg.includes('NotAllowedError') || msg.includes('Permission')) {
        setAiError('يرجى السماح بصلاحية الميكروفون من إعدادات المتصفح لبدء التسجيل الصوتي.');
      } else {
        setAiError('تعذر تشغيل الميكروفون على هذا الجهاز.');
      }
    }
  };

  const stopVoiceRecording = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleProcessWithAI = async (useAudio: boolean) => {
    setAiError(null);
    setClarificationQuestions([]);

    const sourceText =
      rawInputText.trim() ||
      (preferredLang === 'fr' ? frenchText.trim() : arabicText.trim());

    if (useAudio && !recordedAudioBlob && !sourceText) {
      setAiError('يرجى تسجيل مقطع صوتي أولاً قبل المعالجة.');
      return;
    }
    if (!useAudio && !sourceText) {
      setAiError('يرجى كتابة وصف الحدث أو الملاحظات الميدانية أولاً.');
      return;
    }

    setIsAiProcessing(true);
    try {
      const result = await processJournalInputWithAI({
        audioBlob: useAudio ? recordedAudioBlob : null,
        rawText: sourceText,
        worksiteName: worksite.name,
        targetDate: date,
        targetTime: time,
      });

      // Populate editable fields for user review — NEVER auto-save!
      setRawInputText(result.transcript);
      setTitle(result.title);
      setEventType(result.eventType);
      setSummary(result.summary);
      setArabicText(result.arabicProfessional);
      setFrenchText(result.frenchProfessional);
      if (result.suggestedObservations) {
        setObservations(result.suggestedObservations);
      }
      setAiGenerated(true);
      setHasReviewedAiDraft(true);

      if (result.clarificationNeeded && result.clarificationQuestions.length > 0) {
        setClarificationQuestions(result.clarificationQuestions);
        showToast('قام المساعد بتنظيم النص وطلب توضيحاً لنقاط ناقصة قبل الحفظ', 'info');
      } else {
        showToast('تم تنظيم الحدث بصياغة عربية وفرنسية — راجع النص ثم اضغط حفظ', 'success');
      }
    } catch (err: any) {
      setAiError(err?.message || 'تعذر تنظيم النص بالذكاء الاصطناعي.');
    } finally {
      setIsAiProcessing(false);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    setIsUploadingFiles(true);
    setFormError(null);
    try {
      const added: JournalAttachment[] = [];
      const previews: Record<string, string> = {};

      for (const file of Array.from(fileList)) {
        const prepared = await prepareUploadedFile(file);
        const attId = `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const mappedType: JournalAttachment['fileType'] =
          prepared.fileType === 'pdf'
            ? 'pdf'
            : prepared.fileType === 'image'
            ? 'image'
            : 'document';

        added.push({
          id: attId,
          name: prepared.fileName || file.name,
          fileName: prepared.fileName || file.name,
          fileType: mappedType,
          mimeType: prepared.mimeType,
          fileSize: prepared.fileSize,
          storageType: 'inline',
          dataUrl: prepared.dataUrl,
          uploadedAt: new Date().toISOString(),
        });

        if (mappedType === 'image') {
          previews[attId] = prepared.dataUrl;
        }
      }

      setAttachments((prev) => [...prev, ...added].slice(0, 20));
      setAttachmentPreviewMap((prev) => ({ ...prev, ...previews }));
    } catch (err: any) {
      setFormError(err?.message || 'تعذر تجهيز بعض المرفقات.');
    } finally {
      setIsUploadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCameraPdfCreated = async (pdfFile: File) => {
    setIsCameraScannerOpen(false);
    setIsUploadingFiles(true);
    try {
      const prepared = await prepareUploadedFile(pdfFile);
      const attId = `att-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      setAttachments((prev) =>
        [
          ...prev,
          {
            id: attId,
            name: prepared.fileName,
            fileName: prepared.fileName,
            fileType: 'pdf' as const,
            mimeType: 'application/pdf',
            fileSize: prepared.fileSize,
            storageType: 'inline' as const,
            dataUrl: prepared.dataUrl,
            uploadedAt: new Date().toISOString(),
          },
        ].slice(0, 20)
      );
      showToast('تم إرفاق مستند PDF المصور بنجاح', 'success');
    } catch (err: any) {
      setFormError(err?.message || 'تعذر معالجة ملف الكاميرا.');
    } finally {
      setIsUploadingFiles(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const activeBody =
      preferredLang === 'fr'
        ? frenchText.trim() || arabicText.trim()
        : arabicText.trim() || frenchText.trim();

    if (!title.trim()) {
      setFormError('يرجى إدخال عنوان للحدث.');
      return;
    }
    if (!activeBody && !rawInputText.trim()) {
      setFormError('يرجى إدخال وصف الحدث قبل الحفظ.');
      return;
    }
    if (!date) {
      setFormError('يرجى تحديد تاريخ الحدث.');
      return;
    }

    const finalDescription = activeBody || rawInputText.trim();
    const finalSummary =
      summary.trim() ||
      finalDescription.replace(/\s+/g, ' ').slice(0, 150) + (finalDescription.length > 150 ? '...' : '');

    setIsSaving(true);
    try {
      const payload = {
        worksiteId: worksite.id,
        date,
        time: time || '08:00',
        title: title.trim(),
        eventType,
        summary: finalSummary,
        description: finalDescription,
        arabicText: arabicText.trim() || (preferredLang === 'ar' ? finalDescription : ''),
        frenchText: frenchText.trim() || (preferredLang === 'fr' ? finalDescription : ''),
        preferredLang,
        observations: observations.trim(),
        rawInputText: rawInputText.trim(),
        inputMethod: mode,
        attachments,
        aiGenerated,
      };

      if (entryToEdit) {
        await updateJournalEntry(entryToEdit.id, payload);
      } else {
        await addJournalEntry(payload);
      }
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'تعذر حفظ التسجيل حالياً.');
    } finally {
      setIsSaving(false);
    }
  };

  const formattedRecTime = `${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(
    recordingSeconds % 60
  ).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[94vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              {entryToEdit ? 'تعديل تسجيل في دفتر اليومية' : 'إضافة تسجيل جديد — دفتر يومية الورشة'}
            </h2>
            <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold truncate mt-0.5">
              الورشة: {worksite.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopMediaResources();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800/80 flex-shrink-0">
          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-950 p-1 rounded-2xl border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-amber-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <PenLine className="w-4 h-4" />
              <span>كتابة يدوية</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('voice')}
              className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'voice'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Mic className="w-4 h-4" />
              <span>تسجيل صوتي</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('ai')}
              className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'ai'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>مساعد الذكاء</span>
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {/* Voice Recorder Panel */}
          {mode === 'voice' && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    التسجيل الصوتي (دارجة جزائرية · عربية · فرنسية)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    تحدث بشكل طبيعي، ثم اضغط تحويل وتنظيم لتتمكن من مراجعة النص قبل الحفظ.
                  </p>
                </div>
                <span className="font-mono text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums">
                  {formattedRecTime}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="min-h-[46px] flex-1 py-2.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition active:scale-98 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>{recordedAudioBlob ? 'إعادة التسجيل الصوتي' : 'ابدأ التسجيل الصوتي'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="min-h-[46px] flex-1 py-2.5 px-4 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md animate-pulse cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>إيقاف التسجيل ({formattedRecTime})</span>
                  </button>
                )}

                {recordedAudioBlob && !isRecording && (
                  <button
                    type="button"
                    disabled={isAiProcessing}
                    onClick={() => handleProcessWithAI(true)}
                    className="min-h-[46px] flex-1 py-2.5 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition disabled:opacity-50 cursor-pointer"
                  >
                    {isAiProcessing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>تفريغ وتنظيم الكلام بالـ AI</span>
                  </button>
                )}
              </div>

              {recordedAudioUrl && !isRecording && (
                <audio controls src={recordedAudioUrl} className="w-full h-10" />
              )}
            </div>
          )}

          {/* AI Assistant Raw Input Box */}
          {(mode === 'ai' || mode === 'voice') && (
            <div className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-500/5 border border-amber-200 dark:border-amber-500/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800 dark:text-amber-200">
                  {mode === 'voice'
                    ? 'النص المفرّغ / مسودة الملاحظات (قابل للتعديل قبل التنظيم)'
                    : 'اكتب وصفاً حراً لما حدث (بالدارجة أو العربية أو الفرنسية)'}
                </label>
                {hasReviewedAiDraft && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>جاهز للمراجعة</span>
                  </span>
                )}
              </div>

              <textarea
                rows={3}
                value={rawInputText}
                onChange={(e) => setRawInputText(e.target.value)}
                placeholder="مثال: اليوم بدينا الحفر على الساعة الثامنة، وخدمنا حوالي 150 متر، وتوقفنا مع منتصف النهار بسبب الأمطار."
                className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              />

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  لا يخترع الذكاء الاصطناعي أي أرقام أو تواريخ — يُعدّ صياغة عربية وفرنسية لتراجعها قبل الحفظ.
                </span>
                <button
                  type="button"
                  disabled={isAiProcessing || (!rawInputText.trim() && !recordedAudioBlob)}
                  onClick={() => handleProcessWithAI(Boolean(recordedAudioBlob && !rawInputText.trim()))}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {isAiProcessing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>تنظيم وصياغة مهنية بالـ AI</span>
                </button>
              </div>
            </div>
          )}

          {/* AI Error Notice */}
          {aiError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          )}

          {/* Missing Information Clarification Requests */}
          {clarificationQuestions.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-500/35 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-black text-sky-800 dark:text-sky-200">
                <HelpCircle className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>نقاط يُنصح بتوضيحها قبل الاعتماد (لم يتم تخمينها):</span>
              </div>
              <ul className="list-disc list-inside text-xs text-sky-900 dark:text-sky-200 space-y-1">
                {clarificationQuestions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Date, Time & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                تاريخ الحدث
              </label>
              <div className="relative">
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                الساعة
              </label>
              <div className="relative">
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                نوع الحدث
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as JournalEventType)}
                className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              >
                {JOURNAL_EVENT_TYPES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.labelAr} ({cat.labelFr})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Event Title */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              عنوان الحدث *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: إنجاز 150 متر حفر وتوقف الأشغال بسبب الأمطار"
              required
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Bilingual Professional Draft Selector & Editable Text */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Languages className="w-4 h-4 text-amber-500" />
                <span>نص وتفاصيل الحدث (تأكد من مراجعته قبل الحفظ)</span>
              </label>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreferredLang('ar')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    preferredLang === 'ar'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  صياغة عربية
                </button>
                <button
                  type="button"
                  onClick={() => setPreferredLang('fr')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    preferredLang === 'fr'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Français pro
                </button>
              </div>
            </div>

            {preferredLang === 'ar' ? (
              <textarea
                rows={4}
                value={arabicText}
                onChange={(e) => setArabicText(e.target.value)}
                placeholder="وصف تفصيلي للأشغال المنجزة، التوقفات، الملاحظات التقنية أو العمال الحاضرين..."
                dir="rtl"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 leading-relaxed"
              />
            ) : (
              <textarea
                rows={4}
                value={frenchText}
                onChange={(e) => setFrenchText(e.target.value)}
                placeholder="Rédaction professionnelle en français (Journal de Chantier)..."
                dir="ltr"
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 leading-relaxed text-left"
              />
            )}

            {(arabicText && frenchText) && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                ✓ تتوفر الصياغتان (العربية والفرنسية) وسيتم حفظهما معاً في هذا التسجيل.
              </p>
            )}
          </div>

          {/* Optional Observations */}
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              ملاحظات إضافية (اختياري)
            </label>
            <input
              type="text"
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="توصيات، احتياجات الغد، أو تنبيهات للفريق..."
              className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Photos & Document Attachments */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                الصور والمرفقات ({attachments.length}/20)
              </label>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx"
                  multiple
                  onChange={handleFilesSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingFiles}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  {isUploadingFiles ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Paperclip className="w-4 h-4 text-sky-500" />
                  )}
                  <span>إرفاق صور / PDF</span>
                </button>

                <button
                  type="button"
                  disabled={isUploadingFiles}
                  onClick={() => setIsCameraScannerOpen(true)}
                  className="min-h-[42px] px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>سكان بالكاميرا</span>
                </button>
              </div>
            </div>

            {attachments.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {attachments.map((att) => {
                  const thumb = attachmentPreviewMap[att.id] || att.dataUrl || att.downloadUrl;
                  return (
                    <div
                      key={att.id}
                      className="relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 flex flex-col gap-1.5"
                    >
                      {att.fileType === 'image' && thumb ? (
                        <img
                          src={thumb}
                          alt={att.name}
                          className="w-full h-24 object-cover rounded-xl bg-slate-200 dark:bg-slate-800"
                        />
                      ) : (
                        <div className="w-full h-24 rounded-xl bg-slate-100 dark:bg-slate-900 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400">
                          {att.fileType === 'image' ? (
                            <ImageIcon className="w-7 h-7" />
                          ) : (
                            <FileText className="w-7 h-7 text-sky-500" />
                          )}
                          <span className="text-[10px] font-mono uppercase mt-1">{att.fileType}</span>
                        </div>
                      )}
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate">
                        {att.name}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white flex items-center justify-center shadow"
                        title="إزالة المرفق"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Modal Footer Actions */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5 sticky bottom-0 bg-white dark:bg-slate-900 pb-1">
            <button
              type="submit"
              disabled={isSaving || isUploadingFiles || isRecording}
              className="flex-1 min-h-[48px] py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition active:scale-98 disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4 stroke-[2.5]" />}
              <span>{entryToEdit ? 'حفظ التعديلات' : 'اعتماد وحفظ في دفتر اليومية'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopMediaResources();
                onClose();
              }}
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs transition cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>

      {/* Camera Scanner Modal */}
      <CameraDocumentScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onPdfReady={(pdfFile) => {
          void handleCameraPdfCreated(pdfFile);
        }}
      />
    </div>
  );
};
