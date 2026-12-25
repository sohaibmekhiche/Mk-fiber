import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  FileText,
  Image as ImageIcon,
  FolderPlus,
  ArrowUpRight,
  Trash2,
  Layers,
  Building2,
  Plus,
  Send,
  Camera,
  Eye,
} from 'lucide-react';
import { CameraDocumentScannerModal } from './CameraDocumentScannerModal';
import { ZoomableFileViewer } from './ZoomableFileViewer';
import {
  inspectPdfPageCount,
  renderPdfPageAsSingleDoc,
  renderPdfPageJpeg,
} from '../../utils/pdfDocumentBuilder';
import { useApp } from '../../context/AppContext';
import { ODSProject } from '../../types';
import { formatDZD } from '../../utils/formatters';
import {
  AIExtractedDocumentData,
  DocumentRole,
  PreparedFileResult,
  extractDocumentWithAI,
  findMissingCriticalFields,
  formatAIError,
  prepareUploadedFile,
} from '../../utils/aiDocumentScanner';
import {
  ALL_DOCUMENT_ROLES,
  BatchApplySummary,
  DOCUMENT_ROLE_META,
  RoutedPlanItem,
  applyBatchRoutingPlan,
  buildBatchRoutingPlan,
} from '../../utils/autoDocumentRouter';
import { INSTALLATION_ABONNES_ZONES, compareODSProjectsOldestFirst } from '../../utils/odsHelpers';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onOpenProject?: (project: ODSProject) => void;
}

type QueueItemStatus = 'queued' | 'preparing' | 'scanning' | 'ready' | 'error';

interface ScanQueueItem {
  id: string;
  file: File;
  pageNumber?: number;
  totalPages?: number;
  status: QueueItemStatus;
  scanNote?: string;
  error?: string;
  prepared?: PreparedFileResult;
  aiScanDataUrl?: string;
  thumbnailDataUrl?: string;
  extracted?: AIExtractedDocumentData;
  overrideRole?: DocumentRole;
  overrideOdsNumber?: string;
  overrideZone?: string;
  overrideTargetMode?: 'auto' | 'existing' | 'new_project' | 'archive';
  overrideProjectId?: string;
  overrideMultiProjectIds?: string[];
  forceDeepRetry?: boolean;
}

const DEFAULT_CONCURRENT_SCANS = 3;

export const BulkSmartScanModal: React.FC<Props> = ({ isOpen, onClose, onOpenProject }) => {
  const { db, selectedWorksiteId, currentUser, commitBulkDatabase, showToast } = useApp();

  const [queue, setQueue] = useState<ScanQueueItem[]>([]);
  const [isApplying, setIsApplying] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [completedSummary, setCompletedSummary] = useState<{
    stats: BatchApplySummary;
    affectedProjects: ODSProject[];
  } | null>(null);
  const [isCameraScannerOpen, setIsCameraScannerOpen] = useState(false);
  const [isSplittingPdfs, setIsSplittingPdfs] = useState(false);
  const [previewItem, setPreviewItem] = useState<ScanQueueItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeWorkersRef = useRef<number>(0);
  const maxConcurrencyRef = useRef<number>(DEFAULT_CONCURRENT_SCANS);
  const claimedIdsRef = useRef<Set<string>>(new Set());
  const preRenderCacheRef = useRef<
    Map<
      string,
      Promise<{
        prepared: PreparedFileResult;
        aiScanDataUrl: string;
        thumbnailDataUrl?: string;
      }>
    >
  >(new Map());
  const queueRef = useRef<ScanQueueItem[]>(queue);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Reset state cleanly when modal closes
  useEffect(() => {
    if (!isOpen) {
      setQueue([]);
      setIsApplying(false);
      setIsDragging(false);
      setCompletedSummary(null);
      setIsSplittingPdfs(false);
      setPreviewItem(null);
      activeWorkersRef.current = 0;
      maxConcurrencyRef.current = DEFAULT_CONCURRENT_SCANS;
      claimedIdsRef.current.clear();
      preRenderCacheRef.current.clear();
    }
  }, [isOpen]);

  const prepareItemPayload = (item: ScanQueueItem) => {
    if (item.prepared && item.aiScanDataUrl) {
      return Promise.resolve({
        prepared: item.prepared,
        aiScanDataUrl: item.aiScanDataUrl,
        thumbnailDataUrl: item.thumbnailDataUrl,
      });
    }

    const existingPromise = preRenderCacheRef.current.get(item.id);
    if (existingPromise) return existingPromise;

    const promise = (async () => {
      if (item.pageNumber && item.totalPages && item.totalPages > 1) {
        const rendered = await renderPdfPageAsSingleDoc(item.file, item.pageNumber);
        return {
          prepared: rendered.prepared,
          aiScanDataUrl: rendered.aiScanDataUrl,
          thumbnailDataUrl: rendered.thumbnailDataUrl,
        };
      }
      const isSinglePagePdf =
        item.file.type === 'application/pdf' || item.file.name.toLowerCase().endsWith('.pdf');
      if (isSinglePagePdf) {
        const [prepared, jpegPreview] = await Promise.all([
          prepareUploadedFile(item.file),
          renderPdfPageJpeg(item.file, 1, 1600).catch(() => null),
        ]);
        return {
          prepared,
          aiScanDataUrl: jpegPreview || prepared.dataUrl,
          thumbnailDataUrl: jpegPreview || undefined,
        };
      }
      const prepared = await prepareUploadedFile(item.file);
      return {
        prepared,
        aiScanDataUrl: prepared.dataUrl,
        thumbnailDataUrl: prepared.fileType === 'image' ? prepared.dataUrl : undefined,
      };
    })();

    preRenderCacheRef.current.set(item.id, promise);
    return promise;
  };

  // Worker scheduler: adaptive parallel AI scanning + lookahead pre-rendering of next page
  const processNextInQueue = async () => {
    if (!isMountedRef.current) return;
    if (activeWorkersRef.current >= maxConcurrencyRef.current) return;

    const nextItem = queueRef.current.find(
      (it) => it.status === 'queued' && !claimedIdsRef.current.has(it.id)
    );
    if (!nextItem) return;

    claimedIdsRef.current.add(nextItem.id);
    activeWorkersRef.current++;

    const updateItem = (id: string, patch: Partial<ScanQueueItem>) => {
      if (!isMountedRef.current) return;
      queueRef.current = queueRef.current.map((it) => (it.id === id ? { ...it, ...patch } : it));
      setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    };

    try {
      updateItem(nextItem.id, { status: 'preparing', error: undefined });

      const { prepared, aiScanDataUrl, thumbnailDataUrl } = await prepareItemPayload(nextItem);
      preRenderCacheRef.current.delete(nextItem.id);

      if (!isMountedRef.current) return;

      updateItem(nextItem.id, {
        status: 'scanning',
        scanNote: undefined,
        prepared,
        aiScanDataUrl,
        thumbnailDataUrl,
      });

      // Overlap CPU preparation of the upcoming queued page while AI request is in flight!
      const upcoming = queueRef.current.find(
        (it) =>
          it.status === 'queued' &&
          !claimedIdsRef.current.has(it.id) &&
          !preRenderCacheRef.current.has(it.id)
      );
      if (upcoming) {
        void prepareItemPayload(upcoming).catch(() => {
          preRenderCacheRef.current.delete(upcoming.id);
        });
      }

      const extracted = await extractDocumentWithAI(
        aiScanDataUrl,
        prepared.fileName,
        'SMART_AUTO_ROUTE',
        {
          maxDeepRetries: nextItem.forceDeepRetry ? 1 : 0,
          onProgress: (msg) => updateItem(nextItem.id, { scanNote: msg }),
        }
      );
      if (!isMountedRef.current) return;

      updateItem(nextItem.id, {
        status: 'ready',
        scanNote: undefined,
        prepared,
        aiScanDataUrl,
        thumbnailDataUrl,
        extracted,
        error: undefined,
      });
      if (maxConcurrencyRef.current < 2) {
        maxConcurrencyRef.current = 2;
      }
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const errMsg = String(err?.message || err || '');
      if (
        errMsg.includes('503') ||
        errMsg.includes('429') ||
        errMsg.includes('ضغطاً') ||
        errMsg.includes('حد الطلبات')
      ) {
        // Automatically step down to sequential mode if upstream is congested
        maxConcurrencyRef.current = 1;
      }
      updateItem(nextItem.id, {
        status: 'error',
        scanNote: undefined,
        error: formatAIError(errMsg),
      });
    } finally {
      claimedIdsRef.current.delete(nextItem.id);
      activeWorkersRef.current = Math.max(0, activeWorkersRef.current - 1);
      const nextDelay = maxConcurrencyRef.current === 1 ? 180 : 40;
      setTimeout(() => {
        processNextInQueue();
      }, nextDelay);
    }
  };

  // Trigger queue workers whenever queued items appear
  useEffect(() => {
    if (!isOpen) return;
    const queuedCount = queue.filter(
      (it) => it.status === 'queued' && !claimedIdsRef.current.has(it.id)
    ).length;
    if (queuedCount > 0) {
      const slotsToStart = Math.min(maxConcurrencyRef.current - activeWorkersRef.current, queuedCount);
      for (let i = 0; i < slotsToStart; i++) {
        processNextInQueue();
      }
    }
  }, [queue, isOpen]);

  const enqueueFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    if (completedSummary) {
      setCompletedSummary(null);
    }

    const hasPdf = files.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (hasPdf) {
      setIsSplittingPdfs(true);
    }

    const newItems: ScanQueueItem[] = [];
    const batchBase = Date.now().toString(36);

    try {
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const lowerName = file.name.toLowerCase();
        const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');

        if (isPdf) {
          if (file.size > 60 * 1024 * 1024) {
            newItems.push({
              id: `scan-${batchBase}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
              file,
              status: 'error',
              error: 'حجم ملف الـ PDF كبير جداً (الحد الأقصى 60 ميغابايت).',
            });
            continue;
          }

          try {
            const totalPages = await inspectPdfPageCount(file);
            if (!isMountedRef.current) return;

            if (totalPages > 1) {
              for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
                newItems.push({
                  id: `scan-${batchBase}-${idx}-p${pageNum}-${Math.random().toString(36).substring(2, 6)}`,
                  file,
                  pageNumber: pageNum,
                  totalPages,
                  status: 'queued',
                });
              }
              showToast(
                `تم تقسيم "${file.name}" تلقائياً إلى ${totalPages} صفحة لقراءة كل وثيقة على حدة 📄`,
                'info'
              );
            } else {
              newItems.push({
                id: `scan-${batchBase}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
                file,
                pageNumber: 1,
                totalPages: 1,
                status: 'queued',
              });
            }
          } catch {
            newItems.push({
              id: `scan-${batchBase}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
              file,
              status: 'error',
              error: 'تعذر قراءة صفحات ملف الـ PDF؛ تأكد أنه سليم وغير محمي بكلمة مرور.',
            });
          }
        } else {
          newItems.push({
            id: `scan-${batchBase}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
            file,
            status: 'queued',
          });
        }
      }

      if (isMountedRef.current && newItems.length > 0) {
        setQueue((prev) => [...prev, ...newItems]);
      }
    } finally {
      if (isMountedRef.current) {
        setIsSplittingPdfs(false);
      }
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  const handleRetryItem = (id: string, withDeepRetry = false) => {
    claimedIdsRef.current.delete(id);
    setQueue((prev) =>
      prev.map((it) =>
        it.id === id
          ? { ...it, status: 'queued', error: undefined, forceDeepRetry: withDeepRetry }
          : it
      )
    );
  };

  const handleRetryAllFailed = () => {
    setQueue((prev) =>
      prev.map((it) => {
        if (it.status === 'error') {
          claimedIdsRef.current.delete(it.id);
          return { ...it, status: 'queued', error: undefined };
        }
        return it;
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    claimedIdsRef.current.delete(id);
    preRenderCacheRef.current.delete(id);
    setQueue((prev) => prev.filter((it) => it.id !== id));
  };

  const readyItems = useMemo(
    () =>
      queue
        .filter((it) => it.status === 'ready' && it.prepared && it.extracted)
        .map((it) => ({
          id: it.id,
          prepared: it.prepared!,
          extracted: it.extracted!,
          overrideRole: it.overrideRole,
          overrideOdsNumber: it.overrideOdsNumber,
          overrideZone: it.overrideZone,
          overrideTargetMode: it.overrideTargetMode,
          overrideProjectId: it.overrideProjectId,
          overrideMultiProjectIds: it.overrideMultiProjectIds,
        })),
    [queue]
  );

  // Live auto-routing plan computed over all successfully scanned items
  const routingPlan = useMemo<RoutedPlanItem[]>(() => {
    if (readyItems.length === 0) return [];
    return buildBatchRoutingPlan(
      readyItems,
      db,
      selectedWorksiteId !== 'all' ? selectedWorksiteId : undefined
    );
  }, [readyItems, db, selectedWorksiteId]);

  const planById = useMemo(() => {
    const map = new Map<string, RoutedPlanItem>();
    for (const p of routingPlan) {
      map.set(p.id, p);
    }
    return map;
  }, [routingPlan]);

  const counts = useMemo(() => {
    const total = queue.length;
    const processing = queue.filter(
      (i) => i.status === 'queued' || i.status === 'preparing' || i.status === 'scanning'
    ).length;
    const ready = routingPlan.length;
    const failed = queue.filter((i) => i.status === 'error').length;
    const newProjects = routingPlan.filter((p) => p.destinationType === 'new_project').length;
    const existingMatched = routingPlan.filter((p) => p.destinationType === 'existing_project').length;
    const archive = routingPlan.filter((p) => p.destinationType === 'general_archive').length;
    return { total, processing, ready, failed, newProjects, existingMatched, archive };
  }, [queue, routingPlan]);

  const existingODSProjects = useMemo(
    () => [...(db?.odsProjects || [])].sort(compareODSProjectsOldestFirst),
    [db?.odsProjects]
  );

  const handleApplyAll = async () => {
    if (routingPlan.length === 0 || isApplying) return;

    setIsApplying(true);
    try {
      let appliedSummary: BatchApplySummary | null = null;
      let resultingProjects: ODSProject[] = [];
      const supervisorName = currentUser?.displayName || 'المشرف العام';

      await commitBulkDatabase((prevDb) => {
        const result = applyBatchRoutingPlan(routingPlan, prevDb, supervisorName);
        appliedSummary = result.summary;
        const targetIds = new Set([
          ...result.summary.createdProjectIds,
          ...result.summary.updatedProjectIds,
        ]);
        resultingProjects = (result.nextDb.odsProjects || []).filter((p) => targetIds.has(p.id));
        return result.nextDb;
      });

      const finalStats = appliedSummary || {
        createdProjectsCount: counts.newProjects,
        updatedProjectsCount: counts.existingMatched,
        archiveFilesCount: counts.archive,
        createdProjectIds: [],
        updatedProjectIds: [],
      };

      showToast(
        `تم توزيع وحفظ ${routingPlan.length} وثيقة في أماكنها تلقائياً ✓`,
        'success'
      );

      setCompletedSummary({
        stats: finalStats,
        affectedProjects: resultingProjects,
      });
    } catch (err: any) {
      showToast(err?.message || 'حدث خطأ أثناء حفظ الوثائق في السحابة', 'error');
    } finally {
      setIsApplying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-l from-amber-50/80 via-white to-sky-50/80 dark:from-amber-500/10 dark:via-slate-900 dark:to-sky-500/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/20 flex-shrink-0">
              <Sparkles className="w-6 h-6 stroke-[2.2]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                المسح والتوجيه التلقائي للوثائق بالذكاء الاصطناعي
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                ارفع ملفاتك دفعة واحدة (يقرأ ملفات PDF صفحة بصفحة إذا احتوت عدة وثائق) ويرسل كل صفحة لمشروعها المناسب تلقائياً
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isApplying}
            className="p-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer disabled:opacity-50"
            title="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden multi-file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,application/pdf"
          onChange={handleFileInputChange}
          className="hidden"
        />

        {/* Main Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {completedSummary ? (
            /* ============================================================ */
            /* COMPLETION SUMMARY VIEW                                      */
            /* ============================================================ */
            <div className="py-4 space-y-5 text-center">
              <div className="w-16 h-16 rounded-3xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto border border-emerald-200 dark:border-emerald-500/30 shadow-lg shadow-emerald-500/10">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  تم توزيع وحفظ الوثائق بنجاح في أماكنها!
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  تم رفع جميع الملفات وتحديث المشاريع وحسابات HT وضمان الـ 5% ومزامنتها مع السحابة.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-right">
                <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-3.5">
                  <div className="text-2xl font-black font-mono text-amber-700 dark:text-amber-300">
                    {completedSummary.stats.createdProjectsCount}
                  </div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mt-0.5">
                    مشاريع ODS + ورشات مفتوحة تلقائياً
                  </div>
                </div>
                <div className="bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 rounded-2xl p-3.5">
                  <div className="text-2xl font-black font-mono text-sky-700 dark:text-sky-300">
                    {completedSummary.stats.updatedProjectsCount}
                  </div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mt-0.5">
                    مشاريع موجودة تم ربط وثائق بها
                  </div>
                </div>
                <div className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5">
                  <div className="text-2xl font-black font-mono text-slate-800 dark:text-white">
                    {completedSummary.stats.archiveFilesCount}
                  </div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mt-0.5">
                    ملفات محفوظة في الأرشيف العام
                  </div>
                </div>
              </div>

              {completedSummary.affectedProjects.length > 0 && (
                <div className="max-w-2xl mx-auto text-right space-y-2">
                  <div className="text-xs font-black text-slate-600 dark:text-slate-300">
                    المشاريع التي تم فتحها أو تحديثها:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {completedSummary.affectedProjects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProject?.(proj);
                        }}
                        className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 hover:bg-amber-50 dark:hover:bg-amber-500/10 border border-slate-200 dark:border-slate-700 hover:border-amber-400 transition text-right cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-amber-700 dark:text-amber-300 font-mono">
                            ODS {proj.odsNumber}
                          </div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {proj.title}
                          </div>
                        </div>
                        <ArrowUpRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompletedSummary(null);
                    setQueue([]);
                    setTimeout(() => fileInputRef.current?.click(), 50);
                  }}
                  className="px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>مسح دفعة وثائق أخرى</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs transition cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          ) : queue.length === 0 ? (
            /* ============================================================ */
            /* INITIAL 2-OPTION SELECTOR: UPLOAD FILES OR CAMERA-TO-PDF     */
            /* ============================================================ */
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-3xl p-5 sm:p-8 text-center transition space-y-5 ${
                isDragging
                  ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-500/10'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50'
              }`}
            >
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  اختر طريقة إضافة الوثائق (يدعم القراءة صفحة بصفحة لملفات PDF)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                  عند رفع ملف PDF يحتوي على عدة وثائق مختلفة، يقوم النظام بفصله تلقائياً صفحة بصفحة وقراءة كل صفحة وتوجيهها لمكانها المناسب.
                </p>
              </div>

              {isSplittingPdfs && (
                <div className="max-w-md mx-auto rounded-2xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 px-4 py-3 flex items-center justify-center gap-2 text-xs font-bold text-sky-800 dark:text-sky-300">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
                  <span>جاري فحص وتقسيم صفحات ملف PDF للقراءة صفحة بصفحة...</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-w-2xl mx-auto text-right">
                {/* Option 1: Pick / Drop Files */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-5 rounded-3xl bg-white dark:bg-slate-900 border-2 border-amber-300/80 dark:border-amber-500/35 hover:border-amber-500 shadow-md hover:shadow-xl transition flex flex-col items-center text-center gap-3 cursor-pointer group active:scale-[0.98]"
                >
                  <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center group-hover:scale-105 transition">
                    <Upload className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      1. رفع ملفات من الجهاز
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      صور أو ملفات PDF متعددة الصفحات (تُقرأ وتُفرز كل صفحة على حدة تلقائياً)
                    </p>
                  </div>
                  <span className="mt-auto px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-black text-xs">
                    اختيار ملفات دفعة واحدة
                  </span>
                </button>

                {/* Option 2: Scan via Phone Camera -> Convert to PDF */}
                <button
                  type="button"
                  onClick={() => setIsCameraScannerOpen(true)}
                  className="p-5 rounded-3xl bg-white dark:bg-slate-900 border-2 border-sky-300/80 dark:border-sky-500/35 hover:border-sky-500 shadow-md hover:shadow-xl transition flex flex-col items-center text-center gap-3 cursor-pointer group active:scale-[0.98]"
                >
                  <div className="w-14 h-14 rounded-2xl bg-sky-100 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center group-hover:scale-105 transition">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      2. مسح بكاميرا الهاتف ← PDF
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      تصوير الورقة بالكاميرا، قص الحواف وتوضيح الكتابة، وتحويلها إلى ملف PDF تلقائياً
                    </p>
                  </div>
                  <span className="mt-auto px-4 py-2 rounded-xl bg-sky-500 text-slate-950 font-black text-xs">
                    فتح الكاميرا وتصوير ورقة 📷
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* ============================================================ */
            /* ACTIVE QUEUE & ROUTING PREVIEW                               */
            /* ============================================================ */
            <div className="space-y-4">
              {/* Progress & Summary Bar */}
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
                    {counts.processing > 0 ? (
                      <>
                        <Loader2 className="w-4 h-4 text-amber-500 animate-spin" />
                        <span>
                          جاري قراءة وتصنيف الوثائق... ({counts.ready + counts.failed} / {counts.total})
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        <span>اكتملت قراءة {counts.total} وثيقة وجاهزة للتوجيه</span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsCameraScannerOpen(true)}
                      disabled={isApplying}
                      className="px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 hover:border-sky-400 text-xs font-bold text-sky-800 dark:text-sky-300 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>مسح بالكاميرا ← PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isApplying}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-amber-400 text-xs font-bold text-slate-800 dark:text-slate-200 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-500" />
                      <span>رفع ملفات</span>
                    </button>
                  </div>
                </div>

                {isSplittingPdfs && (
                  <div className="rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/35 px-3 py-2 flex items-center gap-2 text-xs font-bold text-sky-800 dark:text-sky-300">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
                    <span>جاري تقسيم صفحات ملف PDF الجديد لإضافتها صفحة بصفحة...</span>
                  </div>
                )}

                {/* Progress bar */}
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-amber-400 to-emerald-500 transition-all duration-300"
                    style={{
                      width: `${
                        counts.total > 0
                          ? Math.round(((counts.ready + counts.failed) / counts.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {/* Breakdown stats */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100/80 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                    مشاريع ODS جديدة ستُفتح تلقائياً: {counts.newProjects}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-sky-100/80 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-500/30">
                    وثائق تُربط بمشاريع: {counts.existingMatched}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                    أرشيف عام: {counts.archive}
                  </span>
                  {counts.failed > 0 && (
                    <button
                      type="button"
                      onClick={handleRetryAllFailed}
                      disabled={isApplying}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white border border-rose-700 flex items-center gap-1 cursor-pointer transition shadow-sm"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>إعادة الكل الفاشلة ({counts.failed})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Per-file / Per-page cards */}
              <div className="space-y-3">
                {queue.map((item, idx) => {
                  const plan = planById.get(item.id);
                  const ext = item.extracted;
                  const thumbSrc =
                    item.thumbnailDataUrl ||
                    (item.prepared?.fileType === 'image' ? item.prepared.dataUrl : undefined);
                  const canPreview = Boolean(thumbSrc || item.prepared?.dataUrl);
                  const isMultiPageSplit = Boolean(item.totalPages && item.totalPages > 1);

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-3.5 transition ${
                        item.status === 'error'
                          ? 'bg-rose-50/60 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30'
                          : item.status === 'ready'
                          ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-sm'
                          : 'bg-slate-50/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {/* Top row: File/Page info + Status + Preview/Remove */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => canPreview && setPreviewItem(item)}
                            disabled={!canPreview}
                            title={canPreview ? 'معاينة الصفحة' : undefined}
                            className={`w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center flex-shrink-0 overflow-hidden relative group ${
                              canPreview ? 'cursor-pointer hover:border-amber-400' : 'cursor-default'
                            }`}
                          >
                            {thumbSrc ? (
                              <>
                                <img
                                  src={thumbSrc}
                                  alt={item.file.name}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                                  <Eye className="w-4 h-4 text-white" />
                                </span>
                              </>
                            ) : item.file.type === 'application/pdf' || item.file.name.toLowerCase().endsWith('.pdf') ? (
                              <FileText className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                            ) : (
                              <ImageIcon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                            )}
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-mono text-slate-400">#{idx + 1}</span>
                              {isMultiPageSplit && (
                                <span className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35 text-[10px] font-black">
                                  صفحة {item.pageNumber} / {item.totalPages}
                                </span>
                              )}
                              <span className="text-xs font-black text-slate-900 dark:text-white truncate max-w-[220px] sm:max-w-[340px]">
                                {item.file.name}
                              </span>
                            </div>

                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                              {item.status === 'queued' && <span>في الانتظار...</span>}
                              {item.status === 'preparing' && (
                                <span className="text-sky-600 dark:text-sky-400 flex items-center gap-1">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  {isMultiPageSplit
                                    ? `جاري استخراج الصفحة ${item.pageNumber} من ${item.totalPages}...`
                                    : 'جاري تحضير وضغط الملف...'}
                                </span>
                              )}
                              {item.status === 'scanning' && (
                                <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1 break-words leading-relaxed">
                                  <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
                                  <span>{item.scanNote || 'جاري القراءة والتعرف التلقائي بالـ AI...'}</span>
                                </span>
                              )}
                              {item.status === 'ready' && ext && (
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold truncate">
                                  {ext.documentTitle || ext.title || ext.objet || 'تمت القراءة بنجاح ✓'}
                                </span>
                              )}
                              {item.status === 'error' && (
                                <span className="text-rose-600 dark:text-rose-400 font-bold break-words">
                                  {item.error || 'فشلت القراءة'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {canPreview && (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-sky-500/20 text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 transition cursor-pointer"
                              title="معاينة الوثيقة"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {item.status === 'ready' &&
                            ext &&
                            plan &&
                            findMissingCriticalFields(ext, plan.effectiveRole, 1).length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRetryItem(item.id, true)}
                                disabled={isApplying}
                                className="px-2 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
                                title="إعادة قراءة الحقول أو التواريخ الناقصة بالذكاء الاصطناعي"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>إكمال النواقص</span>
                              </button>
                            )}
                          {item.status === 'error' && (
                            <button
                              type="button"
                              onClick={() => handleRetryItem(item.id)}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>إعادة</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            disabled={isApplying}
                            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer disabled:opacity-50"
                            title="إزالة من الدفعة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Routing details & Quick Overrides when Ready */}
                      {item.status === 'ready' && plan && ext && (
                        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                          {/* Extracted Highlights */}
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                            <span className={`px-2 py-0.5 rounded-lg border ${plan.roleMeta.badgeClass}`}>
                              {plan.roleMeta.label}
                            </span>

                            {(() => {
                              const displayOds = plan.effectiveOdsNumber || plan.targetProjectOdsNumber;
                              if (plan.effectiveRole === 'franchise' && plan.destinationType === 'existing_project' && plan.matchedTargets && plan.matchedTargets.length > 0) {
                                return (
                                  <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                    ✓ مطابقة بالسعر HT ← {plan.matchedTargets.length > 1 ? `${plan.matchedTargets.length} مشاريع (نسخة للجميع)` : `ODS ${plan.matchedTargets[0].odsNumber}`}
                                  </span>
                                );
                              }
                              if (plan.odsCheckStatus === 'matched_existing_db') {
                                return (
                                  <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-mono">
                                    ✓ ODS {displayOds} (موجود في المشاريع)
                                  </span>
                                );
                              }
                              if (plan.odsCheckStatus === 'matched_same_batch') {
                                return (
                                  <span className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-500/15 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 font-mono">
                                    ✓ ODS {displayOds} (موجود ضمن الدفعة)
                                  </span>
                                );
                              }
                              if (plan.odsCheckStatus === 'not_found_new_project' && plan.effectiveOdsNumber) {
                                return (
                                  <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 font-mono">
                                    ! ODS {plan.effectiveOdsNumber} (غير موجود{plan.destinationType === 'new_project' ? ' — مشروع جديد' : ''})
                                  </span>
                                );
                              }
                              if (plan.effectiveRole === 'franchise' && plan.destinationType === 'new_project') {
                                return (
                                  <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300">
                                    ! لم يُطابق السعر HT أي مشروع حالي
                                  </span>
                                );
                              }
                              if (displayOds) {
                                return (
                                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-300 font-mono">
                                    ODS: {displayOds}
                                  </span>
                                );
                              }
                              return (
                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                                  لم يُكتشف رقم ODS
                                </span>
                              );
                            })()}

                            {ext.bcNumber && (
                              <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sky-700 dark:text-sky-300 font-mono">
                                BC: {ext.bcNumber}
                              </span>
                            )}

                            {plan.effectiveRole === 'franchise' && ext.franchiseItems && ext.franchiseItems.length > 0 ? (
                              ext.franchiseItems.map((fi, fIdx) =>
                                fi.amountHT > 0 ? (
                                  <span
                                    key={fIdx}
                                    className="px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/35 text-purple-700 dark:text-purple-300 font-mono"
                                  >
                                    {fi.invoiceNumber ? `${fi.invoiceNumber}: ` : ''}
                                    {formatDZD(Number(fi.amountHT))} HT
                                  </span>
                                ) : null
                              )
                            ) : (
                              (() => {
                                const ht =
                                  plan.effectiveRole === 'final_invoice'
                                    ? ext.finalInvoiceAmount ?? ext.amount
                                    : plan.effectiveRole === 'proforma'
                                    ? ext.proformaAmount ?? ext.amount
                                    : plan.effectiveRole === 'attachement'
                                    ? 0
                                    : ext.amount;
                                return ht && Number(ht) > 0 ? (
                                  <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-mono">
                                    {formatDZD(Number(ht))} HT
                                  </span>
                                ) : null;
                              })()
                            )}

                            {(ext.finalInvoiceDate || ext.proformaDate || ext.attachementDate || ext.franchiseDate || ext.receptionDate || ext.odsDate || ext.paymentDate || ext.documentDate) && (
                              <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-mono">
                                {ext.finalInvoiceDate ||
                                  ext.proformaDate ||
                                  ext.attachementDate ||
                                  ext.franchiseDate ||
                                  ext.receptionDate ||
                                  ext.odsDate ||
                                  ext.paymentDate ||
                                  ext.documentDate}
                              </span>
                            )}

                            {plan.effectiveRole === 'final_invoice' && (ext.franchiseNumber || ext.franchiseDate) && (
                              <span className="px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/35 text-purple-700 dark:text-purple-300 font-mono">
                                فرونشيز: {ext.franchiseNumber || '—'}{ext.franchiseDate ? ` (${ext.franchiseDate})` : ''}
                              </span>
                            )}
                          </div>

                          {/* Destination Box */}
                          <div
                            className={`rounded-xl p-2.5 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                              plan.destinationType === 'new_project'
                                ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
                                : plan.destinationType === 'existing_project'
                                ? 'bg-sky-50/70 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/30'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              {plan.destinationType === 'new_project' ? (
                                <FolderPlus className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                              ) : plan.destinationType === 'existing_project' ? (
                                <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
                              ) : (
                                <Building2 className="w-4 h-4 text-slate-500 flex-shrink-0 mt-0.5" />
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="font-black text-slate-900 dark:text-white truncate">
                                  {plan.destinationType === 'new_project' && (
                                    <span className="text-amber-700 dark:text-amber-300">
                                      فتح مشروع ODS + ورشة جديدة تلقائياً: {plan.targetProjectTitle} ({plan.targetProjectOdsNumber})
                                    </span>
                                  )}
                                  {plan.destinationType === 'existing_project' && (
                                    <span className="text-sky-800 dark:text-sky-300">
                                      {plan.matchedTargets && plan.matchedTargets.length > 1
                                        ? `توجيه وإرسال نسخة للجميع (${plan.matchedTargets.length} مشاريع ODS)`
                                        : `توجيه إلى: ${plan.targetProjectTitle} (ODS ${plan.targetProjectOdsNumber})`}
                                    </span>
                                  )}
                                  {plan.destinationType === 'general_archive' && (
                                    <span>حفظ في الأرشيف العام</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                  {plan.roleMeta.odsSlotLabel ? `${plan.roleMeta.odsSlotLabel} • ` : ''}
                                  {plan.matchReason}
                                </div>
                                {plan.effectiveRole === 'franchise' &&
                                  plan.destinationType === 'existing_project' &&
                                  plan.matchedTargets &&
                                  plan.matchedTargets.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                      {plan.matchedTargets.map((tgt) => (
                                        <span
                                          key={tgt.projectId}
                                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-500/40 text-[11px] font-bold text-slate-800 dark:text-slate-200"
                                        >
                                          <span className="font-mono text-sky-700 dark:text-sky-300">ODS {tgt.odsNumber}</span>
                                          <span>({tgt.projectTitle})</span>
                                          {tgt.matchedHT && tgt.matchedHT > 0 ? (
                                            <span className="font-mono text-emerald-700 dark:text-emerald-300">
                                              • {formatDZD(tgt.matchedHT)} HT
                                            </span>
                                          ) : null}
                                          <button
                                            type="button"
                                            disabled={isApplying}
                                            title="إزالة هذا المشروع من قائمة الفرونشيز"
                                            onClick={() => {
                                              const currentIds = (
                                                item.overrideMultiProjectIds ||
                                                plan.matchedTargets?.map((m) => m.projectId) ||
                                                []
                                              ).filter((id) => id !== tgt.projectId);
                                              setQueue((prev) =>
                                                prev.map((it) =>
                                                  it.id === item.id
                                                    ? {
                                                        ...it,
                                                        overrideMultiProjectIds:
                                                          currentIds.length > 0 ? currentIds : undefined,
                                                        overrideTargetMode:
                                                          currentIds.length === 0 ? 'auto' : it.overrideTargetMode,
                                                      }
                                                    : it
                                                )
                                              );
                                            }}
                                            className="text-slate-400 hover:text-rose-500 font-bold px-0.5 cursor-pointer"
                                          >
                                            ×
                                          </button>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                {plan.willReplaceExistingDoc && (
                                  <div className="text-[11px] text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1 mt-1">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>ملاحظة: توجد وثيقة مرفقة مسبقاً في هذه الخانة — سيتم تحديثها بهذه النسخة</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Editable Quick Adjustments (ODS Number, Zone for Abonnés, Role & Target Project) */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                رقم ODS (للتحقق من وجوده):
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                value={item.overrideOdsNumber ?? plan.effectiveOdsNumber}
                                disabled={isApplying}
                                placeholder="مثال: 280/2026"
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setQueue((prev) =>
                                    prev.map((it) =>
                                      it.id === item.id ? { ...it, overrideOdsNumber: val } : it
                                    )
                                  );
                                }}
                                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                نوع الوثيقة المكتشف (قابل للتعديل):
                              </label>
                              <select
                                value={plan.effectiveRole}
                                disabled={isApplying}
                                onChange={(e) => {
                                  const newRole = e.target.value as DocumentRole;
                                  setQueue((prev) =>
                                    prev.map((it) =>
                                      it.id === item.id ? { ...it, overrideRole: newRole } : it
                                    )
                                  );
                                }}
                                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                              >
                                {ALL_DOCUMENT_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {DOCUMENT_ROLE_META[r].label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                الوجهة (توجيه تلقائي أو اختر مشروعاً محدداً):
                              </label>
                              <select
                                value={
                                  item.overrideTargetMode === 'existing' && item.overrideProjectId
                                    ? `proj:${item.overrideProjectId}`
                                    : item.overrideTargetMode || 'auto'
                                }
                                disabled={isApplying}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setQueue((prev) =>
                                    prev.map((it) => {
                                      if (it.id !== item.id) return it;
                                      if (val === 'auto') {
                                        return { ...it, overrideTargetMode: 'auto', overrideProjectId: undefined, overrideMultiProjectIds: undefined };
                                      }
                                      if (val === 'new_project') {
                                        return { ...it, overrideTargetMode: 'new_project', overrideProjectId: undefined, overrideMultiProjectIds: undefined };
                                      }
                                      if (val === 'archive') {
                                        return { ...it, overrideTargetMode: 'archive', overrideProjectId: undefined, overrideMultiProjectIds: undefined };
                                      }
                                      if (val.startsWith('proj:')) {
                                        return {
                                          ...it,
                                          overrideTargetMode: 'existing',
                                          overrideProjectId: val.slice(5),
                                          overrideMultiProjectIds: undefined,
                                        };
                                      }
                                      return it;
                                    })
                                  );
                                }}
                                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                              >
                                <option value="auto">🤖 التوجيه التلقائي الذكي (موصى به)</option>
                                <option value="new_project">✨ فتح مشروع ODS + ورشة جديدة لهذا الملف</option>
                                <option value="archive">📁 إرسال إلى الأرشيف العام</option>
                                {existingODSProjects.length > 0 && (
                                  <optgroup label="مشاريع ODS الحالية">
                                    {existingODSProjects.map((p) => (
                                      <option key={p.id} value={`proj:${p.id}`}>
                                        ODS {p.odsNumber} — {p.title}{p.proformaAmount ? ` (${formatDZD(p.proformaAmount)} HT)` : ''}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                              </select>
                            </div>
                          </div>

                          {plan.effectiveRole === 'franchise' && plan.destinationType !== 'general_archive' && existingODSProjects.length > 0 && (
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                              <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 flex-shrink-0">
                                إرسال نسخة من الفرونشيز لعدة مشاريع:
                              </span>
                              <select
                                value=""
                                disabled={isApplying}
                                onChange={(e) => {
                                  const pid = e.target.value;
                                  if (!pid) return;
                                  const currentTargets =
                                    item.overrideMultiProjectIds && item.overrideMultiProjectIds.length > 0
                                      ? item.overrideMultiProjectIds
                                      : plan.destinationType === 'existing_project'
                                      ? plan.targetProjectIds || (plan.targetProjectId ? [plan.targetProjectId] : [])
                                      : [];
                                  if (!currentTargets.includes(pid)) {
                                    const nextTargets = [...currentTargets, pid];
                                    setQueue((prev) =>
                                      prev.map((it) =>
                                        it.id === item.id
                                          ? {
                                              ...it,
                                              overrideTargetMode: 'auto',
                                              overrideMultiProjectIds: nextTargets,
                                            }
                                          : it
                                      )
                                    );
                                  }
                                }}
                                className="flex-1 bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-500/35 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-purple-400"
                              >
                                <option value="">+ أضف مشروع ODS لتصله نسخة من هذه الفرونشيز...</option>
                                {existingODSProjects
                                  .filter(
                                    (p) =>
                                      !(
                                        item.overrideMultiProjectIds ||
                                        (plan.destinationType === 'existing_project' ? plan.targetProjectIds : []) ||
                                        []
                                      ).includes(p.id)
                                  )
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      ODS {p.odsNumber} — {p.title}{p.proformaAmount ? ` • ${formatDZD(p.proformaAmount)} HT` : ''}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}

                          {plan.inferredProjectType === 'installation_abonnes' && plan.destinationType !== 'general_archive' && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 ml-1">
                                الزون (للاسم):
                              </span>
                              {INSTALLATION_ABONNES_ZONES.map((zone) => {
                                const isActive = (item.overrideZone ?? plan.effectiveZone) === zone;
                                return (
                                  <button
                                    key={zone}
                                    type="button"
                                    disabled={isApplying}
                                    onClick={() =>
                                      setQueue((prev) =>
                                        prev.map((it) =>
                                          it.id === item.id ? { ...it, overrideZone: zone } : it
                                        )
                                      )
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                                      isActive
                                        ? 'bg-amber-500 dark:bg-amber-400 text-slate-950 border-amber-500 dark:border-amber-400 shadow-sm'
                                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                    }`}
                                  >
                                    {zone}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        {!completedSummary && queue.length > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {counts.processing > 0
                ? 'يرجى الانتظار ريثما تكتمل قراءة بقية الوثائق أو يمكنك حفظ الوثائق الجاهزة.'
                : 'راجع الوجهات أعلاه ثم اضغط تأكيد لحفظ وتوزيع كل الوثائق سحابياً دفعة واحدة.'}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isApplying}
                className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={handleApplyAll}
                disabled={routingPlan.length === 0 || isApplying || counts.processing > 0}
                className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:brightness-105 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isApplying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري الحفظ والتوزيع في السحابة...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>تأكيد وإرسال الوثائق إلى أماكنها ({routingPlan.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* CamScanner-style Phone Camera -> PDF Converter Modal */}
      <CameraDocumentScannerModal
        isOpen={isCameraScannerOpen}
        onClose={() => setIsCameraScannerOpen(false)}
        allowAddMoreInBatch={true}
        onPdfReady={(pdfFile) => {
          enqueueFiles([pdfFile]);
          showToast('تم تحويل الورقة إلى PDF وإضافتها للمسح والتوجيه التلقائي ✓', 'success');
        }}
        onPdfReadyAndScanAnother={(pdfFile) => {
          enqueueFiles([pdfFile]);
          showToast('تم تحويل الورقة إلى PDF — التقط الوثيقة التالية 📷', 'success');
        }}
      />

      {/* Quick Page / Document Lightbox Preview */}
      {previewItem && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          dir="rtl"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                {previewItem.totalPages && previewItem.totalPages > 1 && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] font-black flex-shrink-0">
                    صفحة {previewItem.pageNumber} / {previewItem.totalPages}
                  </span>
                )}
                <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                  {previewItem.extracted?.documentTitle || previewItem.prepared?.fileName || previewItem.file.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-slate-950 flex-1 overflow-hidden">
              <ZoomableFileViewer
                dataUrl={previewItem.thumbnailDataUrl || previewItem.prepared?.dataUrl}
                fileName={previewItem.prepared?.fileName || previewItem.file.name}
                fileType={previewItem.thumbnailDataUrl ? 'image' : previewItem.prepared?.fileType}
                mimeType={previewItem.thumbnailDataUrl ? 'image/jpeg' : previewItem.prepared?.mimeType}
                heightClass="h-[72vh]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
