import React, { useEffect, useState } from 'react';
import { 
  X, 
  Download, 
  FileText, 
  Image as ImageIcon, 
  Calendar,
  Loader2,
  RefreshCw,
  AlertCircle
} from 'lucide-react';
import { ODSProjectAttachedDoc } from '../../types';
import { ZoomableFileViewer, triggerSmartDownload } from './ZoomableFileViewer';
import { resolveDocDataUrl, getLastBlobFailureReason, BlobFailureReason } from '../../lib/cloudSync';
import { sendVerificationEmail } from '../../lib/firebase';

interface Props {
  document: ODSProjectAttachedDoc | null;
  title?: string;
  onClose: () => void;
}

export const ODSDocViewerModal: React.FC<Props> = ({ document: doc, title, onClose }) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [resolvedDataUrl, setResolvedDataUrl] = useState<string | undefined>(doc?.dataUrl);
  const [isLoadingBlob, setIsLoadingBlob] = useState(false);
  const [blobError, setBlobError] = useState(false);
  const [failureReason, setFailureReason] = useState<BlobFailureReason>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setIsFullscreen(false);
    setBlobError(false);
    let cancelled = false;
    if (!doc) {
      setResolvedDataUrl(undefined);
      setIsLoadingBlob(false);
      return;
    }
    if (doc.dataUrl) {
      setResolvedDataUrl(doc.dataUrl);
      setIsLoadingBlob(false);
      return;
    }
    if (doc.blobRef) {
      setResolvedDataUrl(undefined);
      setIsLoadingBlob(true);
      resolveDocDataUrl(doc, retryCount > 0)
        .then((url) => {
          if (!cancelled) {
            setResolvedDataUrl(url);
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
      setResolvedDataUrl(undefined);
      setIsLoadingBlob(false);
    }
    return () => {
      cancelled = true;
    };
  }, [doc?.dataUrl, doc?.blobRef, doc?.fileName, doc?.uploadedAt, retryCount]);

  if (!doc) return null;

  const isImage = doc.fileType === 'image' || (resolvedDataUrl && resolvedDataUrl.startsWith('data:image/'));
  const isPdf = doc.fileType === 'pdf' || (resolvedDataUrl && resolvedDataUrl.startsWith('data:application/pdf'));

  const handleDownload = async () => {
    const url = resolvedDataUrl || (await resolveDocDataUrl(doc, true));
    if (!url) return;
    triggerSmartDownload(
      url,
      doc.fileName || doc.name || 'document',
      isPdf ? 'pdf' : isImage ? 'jpg' : 'bin'
    );
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 dark:bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200"
      dir="rtl"
      onClick={onClose}
    >
      <div 
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden text-right transition-all ${
          isFullscreen
            ? 'w-[98vw] h-[96vh] max-w-none rounded-2xl'
            : 'w-full max-w-4xl max-h-[92vh] rounded-3xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/60 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
              {isImage ? <ImageIcon className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {title || doc.name}
              </h3>
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                <span className="font-mono truncate max-w-[200px] sm:max-w-xs">{doc.fileName || doc.name}</span>
                {doc.uploadedAt && (
                  <>
                    <span>•</span>
                    <span className="flex items-center gap-1 font-mono">
                      <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                      {doc.uploadedAt.slice(0, 10)}
                    </span>
                  </>
                )}
                {doc.fileSize && (
                  <>
                    <span>•</span>
                    <span className="font-mono">
                      {Math.max(1, Math.round(doc.fileSize / 1024))} كيلوبايت
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {(resolvedDataUrl || doc.blobRef) && (
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-bold text-xs transition shadow-sm active:scale-95 cursor-pointer"
                title="تحميل الملف للجهاز"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="hidden sm:inline">تحميل</span>
              </button>
            )}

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

        {/* Universal Zoomable Content Area */}
        <div className="flex-1 overflow-hidden p-2 sm:p-4 bg-slate-100 dark:bg-slate-950/90 flex flex-col">
          {isLoadingBlob ? (
            <div className={`${isFullscreen ? 'h-[74vh] sm:h-[78vh]' : 'h-[58vh] sm:h-[66vh]'} flex flex-col items-center justify-center gap-2 text-xs text-slate-700 dark:text-slate-300`}>
              <Loader2 className="w-7 h-7 animate-spin text-amber-500 dark:text-amber-400" />
              <span>جاري تحميل الوثيقة من السحابة...</span>
            </div>
          ) : !resolvedDataUrl && doc.blobRef && blobError ? (
            <div className={`${isFullscreen ? 'h-[74vh] sm:h-[78vh]' : 'h-[58vh] sm:h-[66vh]'} flex flex-col items-center justify-center gap-3 text-xs text-slate-700 dark:text-slate-300 text-center p-6`}>
              <AlertCircle className="w-9 h-9 text-amber-500 dark:text-amber-400" />
              <div className="space-y-1.5 max-w-sm">
                <p className="font-bold text-slate-900 dark:text-white">
                  {failureReason === 'unverified-email'
                    ? 'يرجى تأكيد البريد الإلكتروني أو الدخول بحساب Google'
                    : failureReason === 'offline'
                    ? 'تعذر الاتصال بالسحابة (غير متصل بالإنترنت)'
                    : 'تعذر تحميل نسخة المعاينة من السحابة حالياً'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {failureReason === 'unverified-email'
                    ? 'لحماية وثائق الشركة، يتطلب استرجاع الوثائق القديمة تسجيل الدخول عبر زر Google أو تأكيد بريدك الإلكتروني.'
                    : failureReason === 'permission-denied'
                    ? 'لا يملك هذا الحساب صلاحية الوصول إلى هذه الوثيقة المحفوظة بحساب آخر.'
                    : 'قد يكون الملف لا يزال قيد المزامنة من الجهاز الذي رفعه أو غير موجود في هذه المساحة.'}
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
                  className="px-4 py-2 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 transition cursor-pointer shadow-md"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة التحميل من السحابة</span>
                </button>
              </div>
            </div>
          ) : (
            <ZoomableFileViewer
              key={resolvedDataUrl || doc.fileName || doc.name}
              dataUrl={resolvedDataUrl}
              fileName={doc.fileName}
              fileType={doc.fileType}
              title={title || doc.name}
              heightClass={isFullscreen ? 'h-[74vh] sm:h-[78vh]' : 'h-[58vh] sm:h-[66vh]'}
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((v) => !v)}
              onDownload={handleDownload}
            />
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 flex-shrink-0">
          <span>تطبيق MKFIBER • عارض الوثائق المعتمد</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition text-xs font-semibold cursor-pointer"
          >
            إغلاق المعاينة
          </button>
        </div>
      </div>
    </div>
  );
};
