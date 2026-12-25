import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  FileText,
  Image,
  AlertCircle,
  Building2,
  Check,
  Sparkles,
  Loader2,
  Hash,
  Calendar,
  Coins,
  UserCheck,
  Camera,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { FileCategory, FileType } from '../../types';
import { formatDZD } from '../../utils/formatters';
import {
  extractDocumentWithAI,
  formatAIError,
  prepareUploadedFile,
} from '../../utils/aiDocumentScanner';
import { CameraDocumentScannerModal } from './CameraDocumentScannerModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  preselectedWorksiteId?: string;
}

const CATEGORIES: { id: FileCategory; label: string; icon: string }[] = [
  { id: 'worksites', label: 'ملفات الورشات والشونطيات', icon: '🏗️' },
  { id: 'contracts', label: 'العقود والاتفاقيات', icon: '📜' },
  { id: 'invoices', label: 'الفواتير والوصولات', icon: '🧾' },
  { id: 'administrative', label: 'الوثائق الإدارية', icon: '📋' },
  { id: 'other', label: 'ملفات أخرى', icon: '📁' },
];

export const FileModal: React.FC<Props> = ({
  isOpen,
  onClose,
  preselectedWorksiteId,
}) => {
  const { db, selectedWorksiteId, addFileRecord } = useApp();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<FileCategory>('worksites');
  const [worksiteId, setWorksiteId] = useState<string>(
    preselectedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : '')
  );

  // Structured AI-extracted metadata fields
  const [referenceNumber, setReferenceNumber] = useState('');
  const [documentDate, setDocumentDate] = useState('');
  const [supplierOrClient, setSupplierOrClient] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [notes, setNotes] = useState('');

  // File upload state
  const [fileData, setFileData] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [fileType, setFileType] = useState<FileType>('image');
  const [fileSize, setFileSize] = useState<number>(0);
  const [mimeType, setMimeType] = useState<string>('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // AI Scanning state
  const [isAiScanning, setIsAiScanning] = useState(false);
  const [aiProgressNote, setAiProgressNote] = useState<string | null>(null);
  const [aiScanMessage, setAiScanMessage] = useState<string | null>(null);
  const [aiExtractedFields, setAiExtractedFields] = useState<string[]>([]);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName('');
      setCategory('worksites');
      setWorksiteId(preselectedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : ''));
      setReferenceNumber('');
      setDocumentDate('');
      setSupplierOrClient('');
      setAmount('');
      setNotes('');
      setFileData('');
      setFileName('');
      setFileType('image');
      setFileSize(0);
      setMimeType('');
      setIsCompressing(false);
      setError(null);
      setIsAiScanning(false);
      setAiScanMessage(null);
      setAiExtractedFields([]);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [isOpen, preselectedWorksiteId, selectedWorksiteId]);

  if (!isOpen) return null;

  /**
   * Reads ANY uploaded file via centralized Gemini scanner and populates all form fields.
   */
  const scanDocumentWithAI = async (
    dataUrl: string,
    uploadedFileName?: string,
    allowDeepRetry = false
  ) => {
    setIsAiScanning(true);
    setAiProgressNote(null);
    setAiScanMessage(null);
    setError(null);
    setAiExtractedFields([]);

    try {
      const data = await extractDocumentWithAI(dataUrl, uploadedFileName, category, {
        maxDeepRetries: allowDeepRetry ? 1 : 0,
        onProgress: (msg) => setAiProgressNote(msg),
      });
      const filled: string[] = [];

      // 1. Document Name
      const extractedTitle = data.documentTitle || data.title;
      if (extractedTitle && extractedTitle.trim()) {
        setName(extractedTitle.trim());
        filled.push('الاسم');
      } else if (uploadedFileName) {
        const cleanOriginal = uploadedFileName.substring(0, uploadedFileName.lastIndexOf('.')) || uploadedFileName;
        setName((prev) => prev || cleanOriginal);
      }

      // 2. Category
      if (data.category && ['worksites', 'contracts', 'invoices', 'administrative', 'other'].includes(data.category)) {
        setCategory(data.category);
        const catLabel = CATEGORIES.find((c) => c.id === data.category)?.label || data.category;
        filled.push(`التصنيف (${catLabel})`);
      }

      // 3. Worksite Matching
      if (data.detectedWorksiteName || data.clientName) {
        const searchStr = `${data.detectedWorksiteName || ''} ${data.clientName || ''}`.toLowerCase().trim();
        const matched = db.worksites.find((w) => {
          const wName = w.name.toLowerCase();
          const wLoc = (w.location || '').toLowerCase();
          return (
            (wName && searchStr.includes(wName)) ||
            (wLoc && searchStr.includes(wLoc)) ||
            (searchStr.length >= 3 && wName.includes(searchStr))
          );
        });
        if (matched) {
          setWorksiteId(matched.id);
          filled.push(`الورشة (${matched.name})`);
        }
      }

      // 4. Structured Metadata Fields
      const refNum = data.referenceNumber || data.finalInvoiceNumber || data.proformaNumber || data.odsNumber || data.bcNumber;
      if (refNum) {
        setReferenceNumber(String(refNum).trim());
        filled.push('المرجع');
      }

      const docDate = data.documentDate || data.finalInvoiceDate || data.proformaDate || data.odsDate || data.paymentDate;
      if (docDate) {
        setDocumentDate(String(docDate).trim());
        filled.push('التاريخ');
      }

      const party = data.supplierOrClient || data.clientName;
      if (party) {
        setSupplierOrClient(String(party).trim());
        filled.push('الجهة');
      }

      const amtValue = Number(data.amount ?? data.finalInvoiceAmount ?? data.proformaAmount ?? 0);
      if (amtValue > 0 && !isNaN(amtValue)) {
        setAmount(amtValue.toFixed(Math.abs(amtValue % 1) >= 0.005 ? 2 : 0));
        filled.push(`المبلغ HT (${formatDZD(amtValue)})`);
      }

      // 5. Concise Notes / Summary
      const summaryText = data.notes || data.summary || '';
      if (summaryText.trim()) {
        setNotes(summaryText.trim());
        filled.push('الملاحظات');
      }

      setAiExtractedFields(filled);
      setAiScanMessage(
        filled.length > 0
          ? `تمت قراءة الوثيقة وتعبئة الخانات تلقائياً: ${filled.join(' • ')} ✨`
          : 'تم فحص الوثيقة بنجاح.'
      );
    } catch (err: any) {
      console.error('AI File Scan Error:', err);
      setError(formatAIError(err?.message || 'حدث خطأ أثناء قراءة الوثيقة بالذكاء الاصطناعي.'));
    } finally {
      setIsAiScanning(false);
      setAiProgressNote(null);
    }
  };

  const processSelectedFile = async (file: File) => {
    setError(null);
    setAiScanMessage(null);
    setIsCompressing(true);
    try {
      const prepared = await prepareUploadedFile(file);
      setFileData(prepared.dataUrl);
      setFileName(prepared.fileName);
      setFileType(prepared.fileType);
      setFileSize(prepared.fileSize);
      setMimeType(prepared.mimeType);
      setIsCompressing(false);

      // Immediately start AI extraction
      await scanDocumentWithAI(prepared.dataUrl, prepared.fileName);
    } catch (err: any) {
      setIsCompressing(false);
      setError(formatAIError(err?.message || 'تعذر قراءة الملف المختار.'));
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so picking the same file again triggers onChange
    e.target.value = '';
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setError('يرجى إدخال اسم الملف أو الوثيقة');
      return;
    }

    if (!fileData) {
      setError('يرجى اختيار ملف (صورة أو PDF) لتحميله');
      return;
    }

    const parsedAmount = amount.trim() !== '' ? Number(amount) : undefined;

    addFileRecord({
      name: cleanName,
      category,
      worksiteId: worksiteId || undefined,
      fileType,
      fileData,
      fileName,
      fileSize,
      mimeType: mimeType || undefined,
      documentDate: documentDate.trim() || undefined,
      referenceNumber: referenceNumber.trim() || undefined,
      supplierOrClient: supplierOrClient.trim() || undefined,
      amount: parsedAmount && !isNaN(parsedAmount) && parsedAmount > 0 ? parsedAmount : undefined,
      aiExtracted: aiExtractedFields.length > 0,
      notes: notes.trim() || undefined,
    });

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex sm:items-center items-start justify-center p-3 pt-6 sm:pt-4 pb-20 sm:pb-6 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto"
      dir="rtl"
    >
      <div className="relative w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-3xl shadow-2xl p-5 sm:p-6 my-auto text-right animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500/20 to-purple-500/20 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0 shadow-md">
            <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-black text-slate-900 dark:text-white">إضافة وقراءة وثيقة جديدة</h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30 font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                <span>قراءة آلية بالـ AI ⚡</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ارفع أي وثيقة (عقد، فاتورة، رخصة، مخطط، وصل) ليتم قراءتها وتعبئة خاناتها فوراً
            </p>
          </div>
        </div>

        {/* AI Scanning Status Banner */}
        {isAiScanning && (
          <div className="mb-4 p-3 bg-gradient-to-r from-purple-50 via-white to-indigo-50 dark:from-purple-950/90 dark:via-slate-900 dark:to-indigo-950/90 border border-purple-300 dark:border-purple-500/40 rounded-2xl flex items-center gap-3 animate-pulse shadow-lg text-xs">
            <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-700 dark:text-purple-300 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-4 h-4 animate-spin text-purple-600 dark:text-purple-300" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-purple-800 dark:text-purple-200 flex items-center gap-1.5">
                <span>جاري قراءة الوثيقة بالذكاء الاصطناعي...</span>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600 dark:text-purple-400" />
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 break-words leading-relaxed">
                {aiProgressNote || 'يتم استخراج الاسم، التصنيف، الرقم المرجعي، التاريخ، الجهة، والمبلغ بالسنتيم تلقائياً.'}
              </p>
            </div>
          </div>
        )}

        {/* AI Scan Success Banner */}
        {aiScanMessage && !isAiScanning && (
          <div className="mb-4 p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-500/50 rounded-2xl flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-300 shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <span className="font-bold break-words leading-relaxed">{aiScanMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setAiScanMessage(null)}
              className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs px-1.5 py-0.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-slate-800"
            >
              ✕
            </button>
          </div>
        )}

        {/* Error Alert Banner with Instant Retry */}
        {error && (
          <div className="mb-4 p-3.5 bg-gradient-to-r from-rose-50 via-white to-rose-50 dark:from-rose-950/80 dark:via-slate-900 dark:to-rose-950/80 border border-rose-300 dark:border-rose-500/40 rounded-2xl text-rose-800 dark:text-rose-200 text-xs flex flex-wrap items-center justify-between gap-2.5 shadow-lg">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              <span className="break-words leading-relaxed font-medium">{error}</span>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {fileData && (
                <button
                  type="button"
                  disabled={isAiScanning}
                  onClick={() => scanDocumentWithAI(fileData, fileName, true)}
                  className="px-3 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 text-white rounded-xl font-bold flex items-center gap-1.5 shadow transition active:scale-95 disabled:opacity-50 text-xs cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>إعادة المحاولة الآن ⚡</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setError(null)}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg text-xs"
                title="إغلاق التنبيه"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* File Picker Box */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1.5 flex items-center justify-between">
              <span>
                الملف المرفق (صورة أو PDF) <span className="text-amber-600 dark:text-amber-400">*</span>
              </span>
              {fileData && !isAiScanning && (
                <button
                  type="button"
                  onClick={() => scanDocumentWithAI(fileData, fileName, true)}
                  className="text-[11px] text-purple-700 dark:text-purple-300 hover:text-purple-800 dark:hover:text-purple-200 font-bold flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                  <span>إعادة قراءة الوثيقة بالذكاء الاصطناعي ⚡</span>
                </button>
              )}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />

            {isCompressing ? (
              <div className="w-full p-5 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-center gap-2 text-amber-600 dark:text-amber-400 font-bold">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري تحضير وضغط الملف للقراءة السريعة...</span>
              </div>
            ) : fileData ? (
              <div className="w-full p-3.5 rounded-2xl border-2 border-emerald-400 dark:border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/20 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                    {fileType === 'image' ? <Image className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                  </div>
                  <div className="text-right min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white text-xs truncate max-w-[200px]">{fileName}</p>
                    <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                      {fileType === 'image' ? 'صورة محسّنة وجاهزة' : 'مستند PDF جاهز'} ({Math.max(1, Math.round(fileSize / 1024))} KB)
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsCameraScannerOpen(true)}
                    className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>كاميرا ← PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 font-bold text-[11px] cursor-pointer"
                  >
                    تغيير
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-4 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 dark:hover:border-amber-400/60 bg-slate-50 dark:bg-slate-950/60 hover:bg-amber-50/40 dark:hover:bg-slate-950 transition text-center flex flex-col items-center justify-center gap-2 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-200">1. رفع ملف من الجهاز</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">صورة أو PDF موجود مسبقاً</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setIsCameraScannerOpen(true)}
                  className="p-4 rounded-2xl border-2 border-dashed border-sky-300 dark:border-sky-500/40 hover:border-sky-500 bg-sky-50/50 dark:bg-sky-950/20 hover:bg-sky-50 dark:hover:bg-sky-950/35 transition text-center flex flex-col items-center justify-center gap-2 cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                    <Camera className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-800 dark:text-slate-200">2. مسح بالكاميرا ← PDF 📷</p>
                    <p className="text-[10px] text-sky-700 dark:text-sky-300 mt-0.5">التقاط الورقة وتحويلها إلى PDF</p>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* File Name */}
          <div className="space-y-1">
            <label className="block text-slate-700 dark:text-slate-300 font-bold flex items-center justify-between">
              <span>
                اسم الملف / الوثيقة <span className="text-amber-600 dark:text-amber-400">*</span>
              </span>
              {aiExtractedFields.includes('الاسم') && (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" /> مستخرج بالـ AI
                </span>
              )}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: فاتورة شراء كوابل، عقد ورشة وهران، رخصة حفر..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-1 focus:ring-amber-500/20 dark:focus:ring-amber-400/20 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
            />
          </div>

          {/* Category Select (5 Strict Categories) */}
          <div className="space-y-1.5">
            <label className="block text-slate-700 dark:text-slate-300 font-bold flex items-center justify-between">
              <span>
                تصنيف الملف <span className="text-amber-600 dark:text-amber-400">*</span>
              </span>
              {aiExtractedFields.some((f) => f.includes('التصنيف')) && (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" /> تصنيف تلقائي بالـ AI
                </span>
              )}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`p-2.5 rounded-2xl text-right transition border text-xs flex items-center justify-between cursor-pointer ${
                    category === cat.id
                      ? 'bg-amber-50 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border-amber-400 dark:border-amber-400/50 font-bold shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                  </span>
                  {category === cat.id && <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 flex-shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          {/* Structured AI-compatible document metadata fields */}
          <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800/90 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>بيانات الوثيقة (تتعبأ آلياً بالذكاء الاصطناعي)</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <Hash className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                  <span>الرقم المرجعي / رقم الفاتورة</span>
                </label>
                <input
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="مثال: FAC-2026/014"
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none transition"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>تاريخ الوثيقة</span>
                </label>
                <input
                  type="date"
                  value={documentDate}
                  onChange={(e) => setDocumentDate(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none transition"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <UserCheck className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                  <span>الجهة / المتعامل / المورد</span>
                </label>
                <input
                  type="text"
                  value={supplierOrClient}
                  onChange={(e) => setSupplierOrClient(e.target.value)}
                  placeholder="مثال: اتصالات الجزائر / مورد"
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 font-semibold mb-1 flex items-center gap-1">
                  <Coins className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                  <span>المبلغ HT (د.ج بدون TVA)</span>
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="مثال: 125400.75 (HT)"
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 focus:border-amber-500 dark:focus:border-amber-400 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none transition"
                />
              </div>
            </div>
          </div>

          {/* Worksite Link (Optional) */}
          <div className="space-y-1">
            <label className="block text-slate-700 dark:text-slate-300 font-bold flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>ربط الملف بورشة عمل محددة (اختياري)</span>
              </span>
              {aiExtractedFields.some((f) => f.includes('الورشة')) && (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" /> ربط تلقائي
                </span>
              )}
            </label>
            <select
              value={worksiteId}
              onChange={(e) => setWorksiteId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none transition cursor-pointer"
            >
              <option value="" className="bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                عام (غير مرتبط بورشة محددة)
              </option>
              {db.worksites.map((ws) => (
                <option key={ws.id} value={ws.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {ws.name} ({ws.location})
                </option>
              ))}
            </select>
          </div>

          {/* Notes / Details */}
          <div className="space-y-1">
            <label className="block text-slate-700 dark:text-slate-300 font-bold flex items-center justify-between">
              <span>ملاحظات وملخص الوثيقة</span>
              {aiExtractedFields.includes('الملاحظات') && (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-bold flex items-center gap-1">
                  <Check className="w-3 h-3" /> مستخرج بالـ AI
                </span>
              )}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملخص محتوى الوثيقة أو أي تفاصيل إضافية..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-amber-500 dark:focus:border-amber-400 rounded-2xl px-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none transition resize-none leading-relaxed font-sans"
            />
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isCompressing || isAiScanning}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
            >
              {isAiScanning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>جاري القراءة...</span>
                </>
              ) : (
                <span>حفظ الملف في السحابة 📁</span>
              )}
            </button>
          </div>
        </form>
      </div>

      <CameraDocumentScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        onPdfReady={(pdfFile) => {
          processSelectedFile(pdfFile);
        }}
      />
    </div>
  );
};
