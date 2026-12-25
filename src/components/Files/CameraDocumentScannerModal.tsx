import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  X,
  RotateCw,
  Check,
  Plus,
  FileText,
  Sparkles,
  Trash2,
  Smartphone,
  RefreshCw,
  Crop,
  Loader2,
} from 'lucide-react';
import {
  QuadCorners,
  QuadPoint,
  ScanFilterMode,
  ScannedPageEntry,
  buildPdfFileFromScannedPages,
  detectPaperQuad,
  getFullFrameQuad,
  loadImageElement,
  normalizeCameraFileToDataUrl,
  renderEnhancedDocumentPage,
} from '../../utils/pdfDocumentBuilder';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onPdfReady: (pdfFile: File) => void;
  allowAddMoreInBatch?: boolean;
  onPdfReadyAndScanAnother?: (pdfFile: File) => void;
}

type ScannerStep = 'camera' | 'crop' | 'pages';
type CornerKey = 'tl' | 'tr' | 'br' | 'bl';
type DragHandle = CornerKey | 'move';

const FILTER_OPTIONS: { id: ScanFilterMode; label: string }[] = [
  { id: 'scan_color', label: 'ألوان واضحة ✨' },
  { id: 'scan_bw', label: 'سكانر أبيض وأسود 📄' },
  { id: 'original', label: 'الصورة الأصلية' },
];

export const CameraDocumentScannerModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onPdfReady,
  allowAddMoreInBatch = false,
  onPdfReadyAndScanAnother,
}) => {
  const [step, setStep] = useState<ScannerStep>('camera');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState(false);

  // Current captured image being cropped/enhanced
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<ScanFilterMode>('scan_color');
  const [quad, setQuad] = useState<QuadCorners>(() => getFullFrameQuad(0.05));
  const [activeHandle, setActiveHandle] = useState<DragHandle | null>(null);
  const [isProcessingPage, setIsProcessingPage] = useState(false);

  // Accumulated pages for this PDF
  const [pages, setPages] = useState<ScannedPageEntry[]>([]);
  const [pdfTitle, setPdfTitle] = useState<string>('');
  const [isBuildingPdf, setIsBuildingPdf] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const cropStageRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    handle: DragHandle;
    startClientX: number;
    startClientY: number;
    startQuad: QuadCorners;
  } | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startLiveCamera = useCallback(async () => {
    stopCameraStream();
    setCameraError(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        'الكاميرا المباشرة داخل المتصفح غير متاحة هنا. استخدم زر "فتح كاميرا الهاتف" أدناه لالتقاط الورقة.'
      );
      return;
    }

    setIsStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError(
        'لم يتم تفعيل الكاميرا المباشرة داخل المتصفح. يمكنك استخدام زر "فتح كاميرا الهاتف مباشرة" أدناه.'
      );
    } finally {
      setIsStartingCamera(false);
    }
  }, [stopCameraStream]);

  // Reset modal cleanly on open/close
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setStep('camera');
      setRawImageSrc(null);
      setFilterMode('scan_color');
      setPages([]);
      setPdfTitle('');
      setCameraError(null);
      setIsProcessingPage(false);
      setIsBuildingPdf(false);
      return;
    }
    setStep('camera');
    startLiveCamera();
    return () => {
      stopCameraStream();
    };
  }, [isOpen, startLiveCamera, stopCameraStream]);

  // Restart stream whenever returning to camera step
  useEffect(() => {
    if (isOpen && step === 'camera') {
      startLiveCamera();
    } else if (step !== 'camera') {
      stopCameraStream();
    }
  }, [isOpen, step, startLiveCamera, stopCameraStream]);

  const enterCropEditorWithImage = async (dataUrl: string) => {
    setRawImageSrc(dataUrl);
    setFilterMode('scan_color');
    try {
      const img = await loadImageElement(dataUrl);
      setQuad(detectPaperQuad(img));
    } catch {
      setQuad(getFullFrameQuad(0.05));
    }
    setStep('crop');
  };

  const handleRotate90Degrees = async () => {
    if (!rawImageSrc || isProcessingPage) return;
    try {
      const img = await loadImageElement(rawImageSrc);
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = srcH;
      canvas.height = srcW;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, srcH, srcW);
      ctx.translate(srcH / 2, srcW / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);
      const rotatedUrl = canvas.toDataURL('image/jpeg', 0.92);
      setRawImageSrc(rotatedUrl);
      // Rotate all 4 corner points clockwise 90°: (x, y) -> (1 - y, x)
      const rotatePt = (p: QuadPoint): QuadPoint => ({
        x: Math.max(0, Math.min(1, 1 - p.y)),
        y: Math.max(0, Math.min(1, p.x)),
      });
      setQuad((prev) => ({
        tl: rotatePt(prev.bl),
        tr: rotatePt(prev.tl),
        br: rotatePt(prev.tr),
        bl: rotatePt(prev.br),
      }));
    } catch {
      // ignore
    }
  };

  const handleCaptureFromLiveVideo = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCameraStream();
    await enterCropEditorWithImage(dataUrl);
  };

  const handleNativeCameraInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      stopCameraStream();
      const dataUrl = await normalizeCameraFileToDataUrl(file);
      await enterCropEditorWithImage(dataUrl);
    } catch {
      setCameraError('تعذر قراءة الصورة الملتقطة من الكاميرا.');
    }
  };

  // Drag any of the 4 yellow corner circles freely anywhere, or shift the whole polygon
  const startCropDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragStateRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startQuad: {
        tl: { ...quad.tl },
        tr: { ...quad.tr },
        br: { ...quad.br },
        bl: { ...quad.bl },
      },
    };
    setActiveHandle(handle);
  };

  useEffect(() => {
    if (!activeHandle) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      const stage = cropStageRef.current;
      if (!drag || !stage) return;

      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

      if (drag.handle === 'move') {
        const s = drag.startQuad;
        const pts = [s.tl, s.tr, s.br, s.bl];
        const minX = Math.min(...pts.map((p) => p.x));
        const maxX = Math.max(...pts.map((p) => p.x));
        const minY = Math.min(...pts.map((p) => p.y));
        const maxY = Math.max(...pts.map((p) => p.y));

        const rawDx = (e.clientX - drag.startClientX) / rect.width;
        const rawDy = (e.clientY - drag.startClientY) / rect.height;
        const dx = Math.max(-minX, Math.min(1 - maxX, rawDx));
        const dy = Math.max(-minY, Math.min(1 - maxY, rawDy));

        setQuad({
          tl: { x: s.tl.x + dx, y: s.tl.y + dy },
          tr: { x: s.tr.x + dx, y: s.tr.y + dy },
          br: { x: s.br.x + dx, y: s.br.y + dy },
          bl: { x: s.bl.x + dx, y: s.bl.y + dy },
        });
      } else {
        const corner = drag.handle;
        const nx = clamp01((e.clientX - rect.left) / rect.width);
        const ny = clamp01((e.clientY - rect.top) / rect.height);
        setQuad((prev) => ({
          ...prev,
          [corner]: { x: nx, y: ny },
        }));
      }
    };

    const handlePointerEnd = () => {
      dragStateRef.current = null;
      setActiveHandle(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [activeHandle]);

  const processCurrentCroppedPage = async (): Promise<ScannedPageEntry | null> => {
    if (!rawImageSrc) return null;
    setIsProcessingPage(true);
    try {
      const img = await loadImageElement(rawImageSrc);
      const rendered = renderEnhancedDocumentPage(img, quad, filterMode);
      return {
        id: `pg-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 5)}`,
        previewDataUrl: rendered.dataUrl,
        width: rendered.width,
        height: rendered.height,
      };
    } finally {
      setIsProcessingPage(false);
    }
  };

  const handleConfirmPageAndAddMore = async () => {
    const page = await processCurrentCroppedPage();
    if (!page) return;
    setPages((prev) => [...prev, page]);
    setRawImageSrc(null);
    setStep('camera');
  };

  const finalizePagesToPdf = async (finalPages: ScannedPageEntry[], continueBatch: boolean) => {
    if (finalPages.length === 0) return;
    setIsBuildingPdf(true);
    try {
      const pdfFile = buildPdfFileFromScannedPages(finalPages, pdfTitle.trim() || undefined);
      if (continueBatch && onPdfReadyAndScanAnother) {
        onPdfReadyAndScanAnother(pdfFile);
        setPages([]);
        setRawImageSrc(null);
        setPdfTitle('');
        setStep('camera');
      } else {
        onPdfReady(pdfFile);
        onClose();
      }
    } finally {
      setIsBuildingPdf(false);
    }
  };

  const handleConfirmPageAndExportPdf = async (continueBatch = false) => {
    const page = await processCurrentCroppedPage();
    if (!page) return;
    const allPages = [...pages, page];
    setPages(allPages);
    await finalizePagesToPdf(allPages, continueBatch);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
      dir="rtl"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh] my-auto">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-sky-500 text-slate-950 flex items-center justify-center flex-shrink-0 shadow-md shadow-sky-500/20">
              <Camera className="w-5 h-5 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                ماسح الوثائق بالكاميرا إلى PDF
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {step === 'camera' && 'التقط صورة الورقة وسنقصّها ونحوّلها إلى PDF جاهز تلقائياً'}
                {step === 'crop' && 'اضبط حواف الورقة واختر درجة الوضوح ثم حوّل إلى PDF'}
                {step === 'pages' && `عدد الصفحات الجاهزة: ${pages.length}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pages.length > 0 && step !== 'pages' && (
              <button
                type="button"
                onClick={() => setStep('pages')}
                className="px-3 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/35 text-xs font-black cursor-pointer"
              >
                الصفحات ({pages.length})
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Native phone camera capture input */}
        <input
          ref={nativeCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleNativeCameraInput}
          className="hidden"
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {step === 'camera' && (
            <div className="space-y-3.5">
              {/* Live Video Viewfinder */}
              <div className="relative rounded-3xl overflow-hidden bg-slate-950 border border-slate-800 aspect-[3/4] sm:aspect-[4/3] max-h-[54vh] mx-auto flex items-center justify-center">
                {!cameraError ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                    {isStartingCamera && (
                      <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2 text-white text-xs font-bold">
                        <Loader2 className="w-7 h-7 animate-spin text-sky-400" />
                        <span>جاري تشغيل الكاميرا الخلفية...</span>
                      </div>
                    )}
                    {/* Paper Alignment Frame Overlay */}
                    <div className="absolute inset-5 sm:inset-8 border-2 border-dashed border-amber-400/80 rounded-2xl pointer-events-none">
                      <div className="w-5 h-5 border-t-4 border-r-4 border-amber-400 absolute -top-1 -right-1 rounded-tr-md" />
                      <div className="w-5 h-5 border-t-4 border-l-4 border-amber-400 absolute -top-1 -left-1 rounded-tl-md" />
                      <div className="w-5 h-5 border-b-4 border-r-4 border-amber-400 absolute -bottom-1 -right-1 rounded-br-md" />
                      <div className="w-5 h-5 border-b-4 border-l-4 border-amber-400 absolute -bottom-1 -left-1 rounded-bl-md" />
                      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-slate-950/80 text-amber-300 text-[11px] font-bold px-3 py-1 rounded-xl whitespace-nowrap">
                        ضع الورقة داخل الإطار
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-3 max-w-sm">
                    <div className="w-14 h-14 rounded-3xl bg-sky-500/20 text-sky-400 flex items-center justify-center mx-auto">
                      <Smartphone className="w-7 h-7" />
                    </div>
                    <p className="text-xs font-bold text-slate-200 leading-relaxed">
                      {cameraError}
                    </p>
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="px-5 py-3 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs shadow-lg transition inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>فتح كاميرا الهاتف الآن</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Capture Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
                {!cameraError && (
                  <button
                    type="button"
                    onClick={handleCaptureFromLiveVideo}
                    disabled={isStartingCamera}
                    className="flex-1 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-sky-400 via-sky-500 to-sky-600 hover:brightness-105 text-slate-950 font-black text-sm shadow-lg shadow-sky-500/25 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition disabled:opacity-50"
                  >
                    <Camera className="w-5 h-5 stroke-[2.3]" />
                    <span>التقاط الورقة الآن</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => nativeCameraInputRef.current?.click()}
                  className="py-3.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-700 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <Smartphone className="w-4 h-4 text-amber-500" />
                  <span>فتح كاميرا الهاتف مباشرة</span>
                </button>
              </div>
            </div>
          )}

          {step === 'crop' && rawImageSrc && (
            <div className="space-y-3.5">
              {/* Toolbar: Rotate + Reset Crop + Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-2xl p-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRotate90Degrees}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer hover:border-sky-400"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-sky-500" />
                    <span>تدوير 90°</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setQuad(getFullFrameQuad(0.01))}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer hover:border-amber-400"
                  >
                    <Crop className="w-3.5 h-3.5 text-amber-500" />
                    <span>كامل الورقة</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {FILTER_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterMode(f.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                        filterMode === f.id
                          ? 'bg-sky-500 text-slate-950 shadow-sm font-black'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive Free 4-Corner Paper Crop Stage (no clipping on edge handles!) */}
              <div className="bg-slate-950 rounded-2xl p-5 flex items-center justify-center">
                <div
                  ref={cropStageRef}
                  className="relative inline-block select-none touch-none max-h-[48vh]"
                >
                  <img
                    src={rawImageSrc}
                    alt="الورقة الملتقطة"
                    draggable={false}
                    className="max-h-[46vh] max-w-full w-auto h-auto object-contain block pointer-events-none rounded-md"
                  />

                  {/* SVG Polygon Mask + Quad Outline */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <path
                      d={`M0,0 H100 V100 H0 Z M${quad.tl.x * 100},${quad.tl.y * 100} L${quad.tr.x * 100},${quad.tr.y * 100} L${quad.br.x * 100},${quad.br.y * 100} L${quad.bl.x * 100},${quad.bl.y * 100} Z`}
                      fill="rgba(2, 6, 23, 0.52)"
                      fillRule="evenodd"
                    />
                    <polygon
                      points={`${quad.tl.x * 100},${quad.tl.y * 100} ${quad.tr.x * 100},${quad.tr.y * 100} ${quad.br.x * 100},${quad.br.y * 100} ${quad.bl.x * 100},${quad.bl.y * 100}`}
                      fill="rgba(56, 189, 248, 0.08)"
                      stroke="#fbbf24"
                      strokeWidth="2.5"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>

                  {/* Interactive Drag Surface Inside Polygon (to shift entire paper frame) */}
                  <svg
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <polygon
                      points={`${quad.tl.x * 100},${quad.tl.y * 100} ${quad.tr.x * 100},${quad.tr.y * 100} ${quad.br.x * 100},${quad.br.y * 100} ${quad.bl.x * 100},${quad.bl.y * 100}`}
                      fill="transparent"
                      className="pointer-events-auto cursor-move touch-none"
                      onPointerDown={(e) => startCropDrag('move', e)}
                    />
                  </svg>

                  {/* 4 Free-Moving Yellow Corner Circles (move anywhere independently!) */}
                  {(['tl', 'tr', 'br', 'bl'] as CornerKey[]).map((key) => {
                    const pt = quad[key];
                    const isActive = activeHandle === key;
                    return (
                      <div
                        key={key}
                        onPointerDown={(e) => startCropDrag(key, e)}
                        style={{
                          left: `${pt.x * 100}%`,
                          top: `${pt.y * 100}%`,
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none z-10"
                      >
                        <span
                          className={`rounded-full border-2 border-slate-950 shadow-lg transition-transform ${
                            isActive
                              ? 'w-6 h-6 bg-amber-300 ring-4 ring-amber-400/50 scale-110'
                              : 'w-5 h-5 bg-amber-400 hover:scale-110'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                اسحب الدوائر الصفراء لضبط حواف الورقة بدقة، ثم حوّلها إلى ملف PDF نظيف.
              </p>

              {/* Crop Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRawImageSrc(null);
                    setStep('camera');
                  }}
                  disabled={isProcessingPage || isBuildingPdf}
                  className="py-2.5 px-3 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>إعادة التصوير</span>
                </button>

                <button
                  type="button"
                  onClick={handleConfirmPageAndAddMore}
                  disabled={isProcessingPage || isBuildingPdf}
                  className="py-2.5 px-3 rounded-2xl bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/35 text-sky-800 dark:text-sky-300 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>تثبيت + تصوير صفحة أخرى</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleConfirmPageAndExportPdf(false)}
                  disabled={isProcessingPage || isBuildingPdf}
                  className="py-2.5 px-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:brightness-105 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isProcessingPage || isBuildingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري التحويل لـ PDF...</span>
                    </>
                  ) : (
                    <>
                      <FileText className="w-4 h-4" />
                      <span>تحويل إلى PDF وإرساله ({pages.length + 1})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {step === 'pages' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {pages.map((pg, idx) => (
                  <div
                    key={pg.id}
                    className="relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 overflow-hidden group"
                  >
                    <img
                      src={pg.previewDataUrl}
                      alt={`صفحة ${idx + 1}`}
                      className="w-full h-40 object-contain bg-white"
                    />
                    <div className="px-2.5 py-1.5 flex items-center justify-between bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
                      <span className="text-[11px] font-black text-slate-700 dark:text-slate-200">
                        صفحة {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPages((prev) => prev.filter((p) => p.id !== pg.id))}
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                        title="حذف الصفحة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => setStep('camera')}
                  className="h-48 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-400 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300 text-xs font-bold cursor-pointer bg-slate-50 dark:bg-slate-950/40"
                >
                  <Plus className="w-6 h-6 text-sky-500" />
                  <span>تصوير صفحة إضافية</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  اسم ملف الـ PDF (اختياري):
                </label>
                <input
                  type="text"
                  value={pdfTitle}
                  onChange={(e) => setPdfTitle(e.target.value)}
                  placeholder="مثال: ODS-2026-014 (يترك فارغاً للتسمية التلقائية)"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                {allowAddMoreInBatch && onPdfReadyAndScanAnother && (
                  <button
                    type="button"
                    disabled={pages.length === 0 || isBuildingPdf}
                    onClick={() => finalizePagesToPdf(pages, true)}
                    className="py-2.5 px-4 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>حفظ كـ PDF + مسح وثيقة أخرى</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={pages.length === 0 || isBuildingPdf}
                  onClick={() => finalizePagesToPdf(pages, false)}
                  className="py-2.5 px-5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-600 hover:brightness-105 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isBuildingPdf ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري إنشاء ملف PDF...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>إنهاء وتحويل لـ PDF ({pages.length} صفحة)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
