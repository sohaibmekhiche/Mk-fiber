import React, { useEffect, useState } from 'react';
import {
  X,
  Calendar,
  Clock,
  Edit3,
  Trash2,
  Download,
  FileText,
  Languages,
  Eye,
  Loader2,
  Paperclip,
  Lock,
} from 'lucide-react';
import { JournalAttachment, JournalEntry, Worksite } from '../../types';
import { getEntryDisplayText, getJournalEventMeta } from '../../utils/journalHelpers';
import { formatArabicDate } from '../../utils/formatters';
import { resolveJournalAttachmentUrl } from '../../lib/journalSync';
import { triggerSmartDownload, ZoomableFileViewer } from '../Files/ZoomableFileViewer';

interface Props {
  entry: JournalEntry | null;
  worksite: Worksite;
  dayNumber?: number | null;
  canModify?: boolean;
  isClosed?: boolean;
  onClose: () => void;
  onEdit: (entry: JournalEntry) => void;
  onDelete: (entry: JournalEntry) => void;
}

export const JournalDetailModal: React.FC<Props> = ({
  entry,
  worksite,
  dayNumber = null,
  canModify = true,
  isClosed = false,
  onClose,
  onEdit,
  onDelete,
}) => {
  const [displayLang, setDisplayLang] = useState<'ar' | 'fr'>('ar');
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [loadingUrls, setLoadingUrls] = useState(false);
  const [activePreviewAtt, setActivePreviewAtt] = useState<JournalAttachment | null>(null);

  useEffect(() => {
    if (!entry) return;
    setDisplayLang(entry.preferredLang || 'ar');
    setActivePreviewAtt(null);

    if (!entry.attachments || entry.attachments.length === 0) {
      setResolvedUrls({});
      return;
    }

    let cancelled = false;
    setLoadingUrls(true);
    (async () => {
      const next: Record<string, string> = {};
      for (const att of entry.attachments) {
        const url = await resolveJournalAttachmentUrl(att);
        if (url && !cancelled) {
          next[att.id] = url;
        }
      }
      if (!cancelled) {
        setResolvedUrls(next);
        setLoadingUrls(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [entry]);

  if (!entry) return null;

  const meta = getJournalEventMeta(entry.eventType);
  const bodyText = getEntryDisplayText(entry, displayLang);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
              <span className={`w-2.5 h-2.5 rounded-full ${meta.dotColorClass}`} />
              <span className={meta.accentTextClass}>{meta.labelAr}</span>
              {dayNumber !== null && (
                <>
                  <span>·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-black">
                    اليوم {dayNumber}
                  </span>
                </>
              )}
              <span>·</span>
              <span className="truncate">{worksite.name}</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1 leading-snug">
              {entry.title}
            </h2>
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-amber-500" />
                {entry.date} ({formatArabicDate(entry.date, false)})
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-sky-500" />
                {entry.time}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {/* Language Switcher if bilingual drafts exist */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
              <Languages className="w-4 h-4 text-amber-500" />
              <span>لغة العرض</span>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDisplayLang('ar')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  displayLang === 'ar'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                العربية
              </button>
              <button
                type="button"
                onClick={() => setDisplayLang('fr')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  displayLang === 'fr'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Français
              </button>
            </div>
          </div>

          {/* Main Report Body */}
          <div
            dir={displayLang === 'fr' ? 'ltr' : 'rtl'}
            className={`p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-wrap ${
              displayLang === 'fr' ? 'text-left' : 'text-right'
            }`}
          >
            {bodyText}
          </div>

          {/* Observations */}
          {entry.observations && (
            <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <strong className="block mb-1">ملاحظات إضافية:</strong>
              <span>{entry.observations}</span>
            </div>
          )}

          {/* Raw Transcript / Original Note if different */}
          {entry.rawInputText && entry.rawInputText.trim() !== bodyText.trim() && (
            <details className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 text-xs">
              <summary className="cursor-pointer font-bold text-slate-600 dark:text-slate-400">
                النص الأصلي المدخل قبل الصياغة المهنية
              </summary>
              <p className="mt-2 text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                {entry.rawInputText}
              </p>
            </details>
          )}

          {/* Attachments Gallery */}
          {entry.attachments && entry.attachments.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Paperclip className="w-4 h-4 text-sky-500" />
                  <span>المرفقات والصور ({entry.attachments.length})</span>
                </h3>
                {loadingUrls && <Loader2 className="w-4 h-4 animate-spin text-amber-500" />}
              </div>

              {activePreviewAtt && resolvedUrls[activePreviewAtt.id] && (
                <div className="rounded-2xl border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-950">
                  <div className="flex items-center justify-between px-3 py-2 bg-slate-900 text-white text-xs">
                    <span className="truncate font-bold">{activePreviewAtt.name}</span>
                    <button
                      type="button"
                      onClick={() => setActivePreviewAtt(null)}
                      className="text-slate-300 hover:text-white px-2 py-0.5"
                    >
                      إغلاق المعاينة
                    </button>
                  </div>
                  <ZoomableFileViewer
                    dataUrl={resolvedUrls[activePreviewAtt.id]}
                    fileName={activePreviewAtt.fileName || activePreviewAtt.name}
                    fileType={activePreviewAtt.fileType}
                    mimeType={activePreviewAtt.mimeType}
                    title={activePreviewAtt.name}
                    heightClass="h-[340px]"
                    onDownload={() =>
                      triggerSmartDownload(
                        resolvedUrls[activePreviewAtt.id],
                        activePreviewAtt.fileName || activePreviewAtt.name,
                        activePreviewAtt.fileType === 'pdf' ? 'pdf' : 'jpg'
                      )
                    }
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {entry.attachments.map((att) => {
                  const url = resolvedUrls[att.id];
                  return (
                    <div
                      key={att.id}
                      className="p-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {att.fileType === 'image' && url ? (
                          <img
                            src={url}
                            alt={att.name}
                            onClick={() => setActivePreviewAtt(att)}
                            className="w-12 h-12 rounded-xl object-cover cursor-pointer border border-slate-200 dark:border-slate-700 flex-shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center flex-shrink-0">
                            <FileText className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {att.name}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono uppercase">
                            {att.fileType}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        {url && (
                          <>
                            <button
                              type="button"
                              onClick={() => setActivePreviewAtt(att)}
                              className="min-h-[38px] min-w-[38px] rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center"
                              title="معاينة"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                triggerSmartDownload(
                                  url,
                                  att.fileName || att.name,
                                  att.fileType === 'pdf' ? 'pdf' : 'jpg'
                                )
                              }
                              className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center"
                              title="تحميل"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2">
            {canModify ? (
              <>
                <button
                  type="button"
                  onClick={() => onEdit(entry)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>تعديل</span>
                </button>

                <button
                  type="button"
                  onClick={() => onDelete(entry)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/35 text-rose-700 dark:text-rose-300 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف</span>
                </button>
              </>
            ) : (
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-2">
                <Lock className="w-4 h-4 text-amber-500" />
                <span>{isClosed ? 'محفوظ في الأرشيف المغلق (للقراءة فقط)' : 'للقراءة فقط'}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
