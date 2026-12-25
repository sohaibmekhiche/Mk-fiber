import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  RotateCcw,
  Maximize2,
  Minimize2,
  Download,
  FileText,
  Loader2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';

// Configure pdf.js worker locally via Vite asset bundling (works offline & on mobile PWA)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ZoomableFileViewerProps {
  dataUrl?: string;
  fileName?: string;
  fileType?: 'image' | 'pdf' | 'document' | string;
  mimeType?: string;
  title?: string;
  heightClass?: string;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onDownload?: () => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.0;
const ZOOM_STEP = 0.25;

function clampZoom(val: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(val * 100) / 100));
}

/**
 * Decodes a base64 data URL into Uint8Array safely.
 */
function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    const base64Part = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const clean = base64Part.replace(/\s+/g, '');
    const binary = atob(clean);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Reliable file download across iPhone Safari/PWA, Android Chrome, and Desktop browsers.
 */
export function triggerSmartDownload(dataUrl: string, fileName: string, defaultExt = 'bin'): void {
  if (!dataUrl) return;
  try {
    const safeName = fileName && fileName.includes('.') ? fileName : `${fileName || 'document'}.${defaultExt}`;
    if (dataUrl.startsWith('data:')) {
      const bytes = dataUrlToBytes(dataUrl);
      const mimeMatch = dataUrl.match(/^data:([^;]+);/i);
      const mime = mimeMatch?.[1] || 'application/octet-stream';
      if (bytes) {
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = safeName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
        return;
      }
    }

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = safeName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    console.warn('Download error:', err);
  }
}

interface RenderedPdfPageProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  totalPages: number;
  displayWidth: number;
  rotation: number;
}

const RenderedPdfPage: React.FC<RenderedPdfPageProps> = ({
  pdfDoc,
  pageNumber,
  totalPages,
  displayWidth,
  rotation,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [aspectRatio, setAspectRatio] = useState<number>(1.414); // default A4
  const [rendering, setRendering] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        setRendering(true);
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1, rotation });
        const ratio = baseViewport.height / Math.max(1, baseViewport.width);
        setAspectRatio(ratio);

        const canvas = canvasRef.current;
        if (!canvas) return;

        // Render at high internal resolution so zooming up to 400% stays crisp
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const targetPixelWidth = Math.max(900, Math.min(2400, displayWidth * dpr));
        const renderScale = targetPixelWidth / Math.max(1, baseViewport.width);
        const viewport = page.getViewport({ scale: renderScale, rotation });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          console.warn(`PDF page ${pageNumber} render error:`, err);
          setRendering(false);
        }
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageNumber, rotation, Math.round(displayWidth / 300)]);

  const displayHeight = Math.max(120, Math.round(displayWidth * aspectRatio));

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className="relative bg-white rounded-xl shadow-2xl overflow-hidden border border-slate-300 dark:border-slate-700/80"
        style={{
          width: `${Math.round(displayWidth)}px`,
          height: `${displayHeight}px`,
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
          }}
        />
        {rendering && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/20 dark:bg-slate-900/40 backdrop-blur-[1px]">
            <Loader2 className="w-6 h-6 text-amber-500 dark:text-amber-400 animate-spin" />
          </div>
        )}
      </div>
      {totalPages > 1 && (
        <span className="text-[10px] font-mono text-slate-600 dark:text-slate-400 bg-white/90 dark:bg-slate-900/80 px-2.5 py-0.5 rounded-full border border-slate-300 dark:border-slate-800">
          صفحة {pageNumber} من {totalPages}
        </span>
      )}
    </div>
  );
};

export const ZoomableFileViewer: React.FC<ZoomableFileViewerProps> = ({
  dataUrl,
  fileName,
  fileType,
  mimeType,
  title,
  heightClass = 'h-[58vh] sm:h-[64vh]',
  isFullscreen = false,
  onToggleFullscreen,
  onDownload,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);

  const [zoom, setZoom] = useState<number>(1);
  const zoomRef = useRef<number>(1);
  zoomRef.current = zoom;
  const [rotation, setRotation] = useState<number>(0);
  const [containerWidth, setContainerWidth] = useState<number>(560);

  // Image natural dimensions
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [imgError, setImgError] = useState<boolean>(false);

  // PDF document state
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [pdfLoading, setPdfLoading] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfFallbackBlobUrl, setPdfFallbackBlobUrl] = useState<string | null>(null);

  // Pinch-to-zoom & drag-to-pan refs
  const pinchStateRef = useRef<{ initialDist: number; initialZoom: number } | null>(null);
  const dragStateRef = useRef<{
    isDragging: boolean;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const lastTapRef = useRef<number>(0);
  const [isDragging, setIsDragging] = useState(false);

  // Reset zoom/rotation when switching files
  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setImgSize(null);
    setImgError(false);
  }, [dataUrl, fileName]);

  // Measure viewport width dynamically for crisp fit-to-width baseline
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const updateSize = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isFullscreen]);

  // Determine normalized file category
  const detectedKind = useMemo(() => {
    const lowerName = (fileName || '').toLowerCase();
    const lowerMime = (mimeType || '').toLowerCase();
    const url = dataUrl || '';

    const isImg =
      fileType === 'image' ||
      lowerMime.startsWith('image/') ||
      url.startsWith('data:image/') ||
      /\.(jpg|jpeg|png|webp|gif|bmp|svg|heic|heif)$/i.test(lowerName);

    const isPdfDoc =
      !isImg &&
      (fileType === 'pdf' ||
        lowerMime === 'application/pdf' ||
        url.startsWith('data:application/pdf') ||
        (url.startsWith('data:application/octet-stream') && lowerName.endsWith('.pdf')) ||
        lowerName.endsWith('.pdf'));

    const isTextDoc =
      !isImg &&
      !isPdfDoc &&
      (lowerMime.startsWith('text/') ||
        lowerMime === 'application/json' ||
        url.startsWith('data:text/') ||
        url.startsWith('data:application/json') ||
        /\.(txt|csv|json|md|log|xml)$/i.test(lowerName));

    return { isImg, isPdfDoc, isTextDoc };
  }, [dataUrl, fileName, fileType, mimeType]);

  // Decode text content if applicable
  const decodedTextContent = useMemo(() => {
    if (!detectedKind.isTextDoc || !dataUrl) return null;
    try {
      if (dataUrl.startsWith('data:')) {
        const bytes = dataUrlToBytes(dataUrl);
        if (bytes) {
          return new TextDecoder('utf-8').decode(bytes);
        }
      }
    } catch {
      return null;
    }
    return null;
  }, [detectedKind.isTextDoc, dataUrl]);

  // Load PDF document with pdfjs-dist
  useEffect(() => {
    if (!detectedKind.isPdfDoc || !dataUrl) {
      setPdfDoc(null);
      setPdfPageCount(0);
      setPdfLoading(false);
      setPdfError(null);
      return;
    }

    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activeBlobUrl: string | null = null;

    const loadPdf = async () => {
      setPdfLoading(true);
      setPdfError(null);
      setPdfDoc(null);
      setPdfPageCount(0);

      try {
        let bytes: Uint8Array | null = null;
        if (dataUrl.startsWith('data:')) {
          bytes = dataUrlToBytes(dataUrl);
        } else {
          const res = await fetch(dataUrl);
          const buf = await res.arrayBuffer();
          bytes = new Uint8Array(buf);
        }

        if (!bytes || bytes.length === 0) {
          throw new Error('تعذر فك ترميز ملف الـ PDF.');
        }

        // Prepare Blob URL fallback in case canvas PDF fails on an exotic encoding
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
        activeBlobUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setPdfFallbackBlobUrl(activeBlobUrl);
        }

        loadingTask = pdfjsLib.getDocument({ data: bytes });
        const doc = await loadingTask.promise;
        if (cancelled) {
          await doc.cleanup();
          return;
        }
        setPdfDoc(doc);
        setPdfPageCount(doc.numPages);
        setPdfLoading(false);
      } catch (err: any) {
        if (!cancelled) {
          console.warn('PDF.js load warning:', err);
          setPdfError(err?.message || 'تعذر عرض صفحات الـ PDF مباشرة.');
          setPdfLoading(false);
        }
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      try {
        loadingTask?.destroy();
      } catch {
        // ignore
      }
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
      }
    };
  }, [detectedKind.isPdfDoc, dataUrl]);

  // Non-passive touch & wheel listeners on the scroll viewport for smooth 2-finger pinch & Ctrl+Wheel zoom
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0) {
          pinchStateRef.current = { initialDist: dist, initialZoom: zoomRef.current };
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStateRef.current) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const factor = dist / pinchStateRef.current.initialDist;
        setZoom(clampZoom(pinchStateRef.current.initialZoom * factor));
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStateRef.current = null;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.15 : -0.15;
        setZoom((z) => clampZoom(z + delta));
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('wheel', handleWheel);
    };
  }, []);

  // Double-tap / double-click to toggle 100% <-> 200%
  const handleDoubleTapOrClick = () => {
    setZoom((z) => (z > 1.15 ? 1 : 2));
  };

  const handleTouchTapCheck = (e: React.TouchEvent) => {
    if (e.touches.length > 0) return;
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      handleDoubleTapOrClick();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  // Mouse drag-to-pan when zoomed in on desktop
  const handleMouseDown = (e: React.MouseEvent) => {
    const el = viewportRef.current;
    if (!el || zoom <= 1) return;
    if (e.button !== 0) return;
    dragStateRef.current = {
      isDragging: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
    setIsDragging(true);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const el = viewportRef.current;
    const state = dragStateRef.current;
    if (!el || !state || !state.isDragging) return;
    e.preventDefault();
    const dx = e.clientX - state.startX;
    const dy = e.clientY - state.startY;
    el.scrollLeft = state.scrollLeft - dx;
    el.scrollTop = state.scrollTop - dy;
  };

  const handleMouseUp = () => {
    dragStateRef.current = null;
    setIsDragging(false);
  };

  const baseDisplayWidth = Math.max(240, containerWidth - 28);
  const zoomedWidth = Math.round(baseDisplayWidth * zoom);

  // Compute exact layout dimensions for rotated images so all 4 edges stay scrollable without clipping
  const imageLayout = useMemo(() => {
    const natW = imgSize?.w || 800;
    const natH = imgSize?.h || 1000;
    const isSwapped = rotation % 180 !== 0;

    if (!isSwapped) {
      const w = zoomedWidth;
      const h = Math.max(120, Math.round((w * natH) / Math.max(1, natW)));
      return { boxW: w, boxH: h, imgW: w, imgH: h };
    }
    // Rotated 90° or 270°: rotated visual width equals zoomedWidth
    const visualW = zoomedWidth;
    const visualH = Math.max(120, Math.round((visualW * natW) / Math.max(1, natH)));
    return { boxW: visualW, boxH: visualH, imgW: visualH, imgH: visualW };
  }, [imgSize, zoomedWidth, rotation]);

  const handleInternalDownload = () => {
    if (onDownload) {
      onDownload();
      return;
    }
    if (dataUrl) {
      triggerSmartDownload(
        dataUrl,
        fileName || title || 'document',
        detectedKind.isPdfDoc ? 'pdf' : detectedKind.isImg ? 'jpg' : 'bin'
      );
    }
  };

  if (!dataUrl) {
    return (
      <div className="w-full min-h-[220px] bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center p-6 text-slate-500 dark:text-slate-400 text-xs gap-2">
        <FileText className="w-10 h-10 text-slate-400 dark:text-slate-600" />
        <span>لا تتوفر بيانات معاينة لهذا الملف</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 overflow-hidden shadow-inner">
      {/* Universal Zoom / Rotate / Fullscreen Toolbar (Works for ALL file types) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 text-xs select-none"
        dir="rtl"
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
            disabled={zoom <= MIN_ZOOM}
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35 transition cursor-pointer active:scale-95"
            title="تصغير (-)"
            aria-label="تصغير"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setRotation(0);
            }}
            className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-950 hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700/80 text-amber-600 dark:text-amber-300 font-mono font-bold text-[11px] transition cursor-pointer min-w-[54px] text-center"
            title="إعادة الحجم الطبيعي (100%)"
          >
            {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
            disabled={zoom >= MAX_ZOOM}
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35 transition cursor-pointer active:scale-95"
            title="تكبير (+)"
            aria-label="تكبير"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <div className="w-px h-5 bg-slate-200 dark:bg-slate-800 mx-0.5" />

          <button
            type="button"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition cursor-pointer active:scale-95"
            title="تدوير 90°"
            aria-label="تدوير"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          {(zoom !== 1 || rotation !== 0) && (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setRotation(0);
              }}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-[11px] transition cursor-pointer"
              title="إعادة ضبط العرض"
            >
              <RotateCcw className="w-3 h-3" />
              <span>إعادة ضبط</span>
            </button>
          )}
        </div>

        {/* Quick zoom presets & fullscreen toggle */}
        <div className="flex items-center gap-1.5">
          <div className="hidden md:flex items-center gap-1">
            {[0.75, 1, 1.5, 2, 3].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setZoom(preset)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold border transition cursor-pointer ${
                  Math.abs(zoom - preset) < 0.05
                    ? 'bg-amber-500 dark:bg-amber-400 text-slate-950 border-amber-500 dark:border-amber-400'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {Math.round(preset * 100)}%
              </button>
            ))}
          </div>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sky-600 dark:text-sky-300 transition cursor-pointer active:scale-95"
              title={isFullscreen ? 'تصغير النافذة' : 'ملء الشاشة'}
              aria-label={isFullscreen ? 'تصغير النافذة' : 'ملء الشاشة'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Scrollable, Pinchable, Pannable Viewport */}
      <div
        ref={viewportRef}
        dir="ltr"
        onDoubleClick={handleDoubleTapOrClick}
        onTouchEnd={handleTouchTapCheck}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        style={{
          touchAction: 'pan-x pan-y',
          WebkitOverflowScrolling: 'touch',
        }}
        className={`w-full overflow-auto bg-slate-100 dark:bg-slate-950/95 p-3 relative select-none ${heightClass} ${
          zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div className="min-w-full min-h-full flex">
          <div className="m-auto flex flex-col items-center justify-center gap-4">
            {/* 1. IMAGE PREVIEW */}
            {detectedKind.isImg && !imgError && (
              <div
                style={{
                  width: `${imageLayout.boxW}px`,
                  height: `${imageLayout.boxH}px`,
                }}
                className="relative flex items-center justify-center overflow-hidden rounded-xl shadow-2xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/40"
              >
                <img
                  src={dataUrl}
                  alt={title || fileName || 'صورة'}
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    if (img.naturalWidth && img.naturalHeight) {
                      setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
                    }
                  }}
                  onError={() => setImgError(true)}
                  style={{
                    width: `${imageLayout.imgW}px`,
                    height: `${imageLayout.imgH}px`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                    transform: `rotate(${rotation}deg)`,
                    transition: 'transform 0.15s ease-out',
                  }}
                  className="object-contain select-none pointer-events-none"
                />
              </div>
            )}

            {/* 2. PDF PREVIEW (Multi-page crisp canvas via pdf.js -> zoomable on iPhone/Android/Desktop) */}
            {detectedKind.isPdfDoc && (
              <div className="flex flex-col items-center gap-4">
                {pdfLoading && (
                  <div className="flex flex-col items-center justify-center gap-2.5 p-8 text-amber-600 dark:text-amber-300 text-xs">
                    <Loader2 className="w-8 h-8 animate-spin" />
                    <span className="font-bold">جاري تجهيز معاينة صفحات الـ PDF...</span>
                  </div>
                )}

                {!pdfLoading && pdfDoc && pdfPageCount > 0 && (
                  <div className="flex flex-col items-center gap-4">
                    {Array.from({ length: pdfPageCount }, (_, idx) => (
                      <RenderedPdfPage
                        key={`pdf-page-${idx + 1}-${rotation}`}
                        pdfDoc={pdfDoc}
                        pageNumber={idx + 1}
                        totalPages={pdfPageCount}
                        displayWidth={zoomedWidth}
                        rotation={rotation}
                      />
                    ))}
                  </div>
                )}

                {!pdfLoading && pdfError && (
                  <div className="flex flex-col items-center gap-3 p-4 text-center max-w-md" dir="rtl">
                    <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 text-xs bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/30 px-3 py-2 rounded-xl">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{pdfError}</span>
                    </div>

                    {pdfFallbackBlobUrl && (
                      <div
                        style={{
                          width: `${zoomedWidth}px`,
                          height: `${Math.round(zoomedWidth * 1.25)}px`,
                          transform: rotation ? `rotate(${rotation}deg)` : undefined,
                        }}
                        className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white"
                      >
                        <iframe
                          src={pdfFallbackBlobUrl}
                          title={title || fileName || 'PDF'}
                          className="w-full h-full border-none"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {pdfFallbackBlobUrl && (
                        <a
                          href={pdfFallbackBlobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>فتح في متصفح الجهاز</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={handleInternalDownload}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>تحميل الـ PDF</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. TEXT / JSON / CSV PREVIEW */}
            {detectedKind.isTextDoc && decodedTextContent !== null && (
              <div
                dir="auto"
                style={{
                  width: `${zoomedWidth}px`,
                  fontSize: `${Math.round(12 * zoom)}px`,
                  transform: rotation ? `rotate(${rotation}deg)` : undefined,
                }}
                className="p-4 sm:p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-mono whitespace-pre-wrap break-words leading-relaxed shadow-xl text-left"
              >
                {decodedTextContent || 'ملف نصي فارغ'}
              </div>
            )}

            {/* 4. OTHER / FALLBACK FILE TYPES (Still zoomable & downloadable) */}
            {((detectedKind.isImg && imgError) ||
              (!detectedKind.isImg &&
                !detectedKind.isPdfDoc &&
                !(detectedKind.isTextDoc && decodedTextContent !== null))) && (
              <div
                dir="rtl"
                style={{
                  width: `${Math.max(260, Math.round(340 * zoom))}px`,
                  transform: rotation ? `rotate(${rotation}deg)` : undefined,
                }}
                className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-center space-y-3 shadow-xl transition-transform"
              >
                <div
                  style={{
                    width: `${Math.round(56 * zoom)}px`,
                    height: `${Math.round(56 * zoom)}px`,
                  }}
                  className="rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto"
                >
                  <FileText className="w-1/2 h-1/2" />
                </div>
                <div style={{ fontSize: `${Math.round(13 * Math.min(zoom, 2))}px` }}>
                  <p className="font-bold text-slate-900 dark:text-white break-words">{title || fileName || 'ملف مرفق'}</p>
                  <p className="text-slate-500 dark:text-slate-400 mt-1 text-[0.85em]">
                    {imgError
                      ? 'تعذر عرض هذه الصيغة كصورة مباشرة في المتصفح (مثل HEIC)، يمكنك تحميل الملف أو فتحه على جهازك.'
                      : 'هذا النوع من الملفات جاهز للتحميل والفتح على جهازك.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleInternalDownload}
                  className="px-4 py-2 rounded-xl bg-amber-500 dark:bg-amber-400 hover:bg-amber-400 dark:hover:bg-amber-300 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>تحميل وفتح الملف</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Gesture Hint Bar */}
      <div
        className="px-3 py-1.5 bg-white dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800/80 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400"
        dir="rtl"
      >
        <span>
          {detectedKind.isPdfDoc && pdfPageCount > 0
            ? `مستند PDF • ${pdfPageCount} ${pdfPageCount === 1 ? 'صفحة' : 'صفحات'}`
            : detectedKind.isImg
            ? 'معاينة صورة عالية الوضوح'
            : 'معاينة ملف'}
        </span>
        <span className="hidden sm:inline">اضغط مرتين أو اسحب بإصبعين للتكبير والتصغير</span>
        <span className="sm:hidden">اسحب بإصبعين أو انقر مرتين للتكبير</span>
      </div>
    </div>
  );
};
