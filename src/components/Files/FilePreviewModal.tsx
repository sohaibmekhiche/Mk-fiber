import React, { useState, useEffect } from 'react';
import { X, Download, FileText, Image, Calendar, Building2, Tag, Trash2, Hash, Coins, UserCheck, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import { AppFileRecord } from '../../types';
import { formatArabicDate, formatDZD } from '../../utils/formatters';
import { ZoomableFileViewer, triggerSmartDownload } from './ZoomableFileViewer';
import { resolveFileDataUrl, getLastBlobFailureReason, BlobFailureReason } from '../../lib/cloudSync';
import { sendVerificationEmail } from '../../lib/firebase';

interface Props {
  file: AppFileRecord | null;
  worksiteName?: string;
  onClose: () => void;
  onDelete?: (id: string) => void;
}

export const FilePreviewModal: React.FC<Props> = ({
  file,
  worksiteName,
  onClose,
  onDelete,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [resolvedFileData, setResolvedFileData] = useState<string | undefined>(file?.fileData);
  const [isLoadingBlob, setIsLoadingBlob] = useState(false);
  const [blobError, setBlobError] = useState(false);
  const [failureReason, setFailureReason] = useState<BlobFailureReason>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setIsFullscreen(false);
    setBlobError(false);
    let cancelled = false;
    if (!file) {
      setResolvedFileData(undefined);
      setIsLoadingBlob(false);
      return;
    }
    if (file.fileData) {
      setResolvedFileData(file.fileData);
      setIsLoadingBlob(false);
      return;
    }
    if (file.blobRef) {
      setResolvedFileData(undefined);
      setIsLoadingBlob(true);
      resolveFileDataUrl(file, retryCount > 0)
        .then((url) => {
          if (!cancelled) {
            setResolvedFileData(url);
            setBlobError(!url);
            setFailureReason(!url ? getLastBlobFailureReason() : null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setBlobError(true);
            setFailureReason(getLastBlobFailureReason());
          }
        })
        .finally(() => {
          if (!cancelled) setIsLoadingBlob(false);
        });
    } else {
      setResolvedFileData(undefined);
      setIsLoadingBlob(false);
    }
    return () => {
      cancelled = true;
    };
  }, [file?.id, file?.fileData, file?.blobRef, retryCount]);

  if (!file) return null;

  const getCategoryLabel = (cat: string) => {
    switch (cat) {
      case 'worksites': return 'ملفات الورشات والشونطيات';
      case 'contracts': return 'العقود والاتفاقيات';
      case 'invoices': return 'الفواتير';
      case 'administrative': return 'الوثائق الإدارية';
      default: return 'ملفات أخرى';
    }
  };

  const handleDownload = async () => {
    const data = resolvedFileData || (await resolveFileDataUrl(file, true));
    if (!data) return;
    triggerSmartDownload(
      data,
      file.fileName || file.name,
      file.fileType === 'pdf' ? 'pdf' : file.fileType === 'image' ? 'jpg' : 'bin'
    );
  };

  const formattedDate = file.createdAt ? formatArabicDate(file.createdAt.slice(0, 10)) : '';

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 dark:bg-black/85 backdrop-blur-md overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className={`relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden text-right flex flex-col animate-in fade-in zoom-in-95 duration-200 transition-all ${
          isFullscreen
            ? 'w-[98vw] h-[96vh] max-w-none rounded-2xl'
            : 'w-full max-w-4xl max-h-[92vh] rounded-3xl'
        }`}
      >
        
        {/* Modal Top Bar */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
              {file.fileType === 'image' ? <Image className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">{file.name}</h3>
              <p className="text-[11px] text-amber-600 dark:text-amber-400/90 font-medium truncate">
                {getCategoryLabel(file.category)}
                {file.fileSize ? ` • ${Math.max(1, Math.round(file.fileSize / 1024))} KB` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {(resolvedFileData || file.blobRef) && (
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition active:scale-95 cursor-pointer"
                title="تنزيل الملف"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">تحميل</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Preview & Metadata */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4">
          
          {/* Universal Zoomable File Viewer (Images, PDFs, Text, Documents) */}
          {isLoadingBlob ? (
            <div className={`${isFullscreen ? 'h-[72vh] sm:h-[76vh]' : 'h-[48vh] sm:h-[58vh]'} rounded-2xl bg-slate-100 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-2 text-xs text-slate-700 dark:text-slate-300`}>
              <Loader2 className="w-7 h-7 animate-spin text-amber-500 dark:text-amber-400" />
              <span>جاري تحميل الملف من السحابة...</span>
            </div>
          ) : !resolvedFileData && file.blobRef && blobError ? (
            <div className={`${isFullscreen ? 'h-[72vh] sm:h-[76vh]' : 'h-[48vh] sm:h-[58vh]'} rounded-2xl bg-slate-100 dark:bg-slate-950/90 border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-3 text-xs text-slate-700 dark:text-slate-300 text-center p-6`}>
              <AlertCircle className="w-9 h-9 text-amber-500 dark:text-amber-400" />
              <div className="space-y-1.5 max-w-sm">
                <p className="font-bold text-slate-900 dark:text-white">
                  {failureReason === 'unverified-email'
                    ? 'يرجى تأكيد البريد الإلكتروني أو الدخول بحساب Google'
                    : failureReason === 'offline'
                    ? 'تعذر الاتصال بالسحابة (غير متصل بالإنترنت)'
                    : 'تعذر تحميل الملف من السحابة حالياً'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {failureReason === 'unverified-email'
                    ? 'لحماية وثائق الشركة، يتطلب استرجاع الوثائق القديمة تسجيل الدخول عبر زر Google أو تأكيد بريدك الإلكتروني.'
                    : failureReason === 'permission-denied'
                    ? 'لا يملك هذا الحساب صلاحية الوصول إلى هذا الملف المحفوظ بحساب آخر.'
                    : 'اضغط لإعادة المحاولة وتحميل الملف.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {failureReason === 'unverified-email' && !verificationSent && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await sendVerificationEmail();
                        setVerificationSent(true);
                      } catch {
                        // ignore
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 transition cursor-pointer shadow-md"
                  >
                    <span>إرسال رابط تأكيد البريد</span>
                  </button>
                )}
                {verificationSent && (
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    ✓ تم إرسال رابط التأكيد إلى بريدك الإلكتروني
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 transition cursor-pointer shadow-md"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة التحميل من السحابة</span>
                </button>
              </div>
            </div>
          ) : (
            <ZoomableFileViewer
              key={`${file.id}_${resolvedFileData ? 'ready' : 'empty'}`}
              dataUrl={resolvedFileData}
              fileName={file.fileName}
              fileType={file.fileType}
              mimeType={file.mimeType}
              title={file.name}
              heightClass={isFullscreen ? 'h-[72vh] sm:h-[76vh]' : 'h-[48vh] sm:h-[58vh]'}
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((v) => !v)}
              onDownload={handleDownload}
            />
          )}

          {/* Details Meta Cards */}
          {!isFullscreen && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                    <Tag className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                    <span>التصنيف:</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white truncate block">{getCategoryLabel(file.category)}</span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                    <Building2 className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    <span>الورشة:</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white truncate block">{worksiteName || 'عام (كافة الورشات)'}</span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60 col-span-2 sm:col-span-1">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                    <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span>{file.documentDate ? 'تاريخ الوثيقة:' : 'تاريخ التسجيل:'}</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white truncate block font-mono">{file.documentDate || formattedDate || file.createdAt?.slice(0, 10)}</span>
                </div>

                {file.referenceNumber && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                      <Hash className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                      <span>الرقم المرجعي:</span>
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white truncate block font-mono">{file.referenceNumber}</span>
                  </div>
                )}

                {file.supplierOrClient && (
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/60">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-1">
                      <UserCheck className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                      <span>الجهة / المتعامل:</span>
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white truncate block">{file.supplierOrClient}</span>
                  </div>
                )}

                {file.amount && file.amount > 0 && (
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30">
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1 mb-1">
                      <Coins className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span>المبلغ (HT):</span>
                    </span>
                    <span className="font-black text-emerald-700 dark:text-emerald-300 truncate block font-mono">{formatDZD(file.amount)} HT</span>
                  </div>
                )}
              </div>

              {/* Notes if present */}
              {file.notes && (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 block">ملاحظات الملف:</span>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-wrap">{file.notes}</p>
                </div>
              )}
            </>
          )}

        </div>

        {/* Modal Bottom Actions */}
        <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-between gap-2 flex-shrink-0">
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete(file.id);
                onClose();
              }}
              className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف الملف</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold mr-auto transition cursor-pointer"
          >
            إغلاق
          </button>
        </div>

      </div>
    </div>
  );
};
