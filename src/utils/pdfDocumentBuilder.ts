import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PreparedFileResult } from './aiDocumentScanner';

if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export type ScanFilterMode = 'scan_color' | 'scan_bw' | 'original';

export interface QuadPoint {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

export interface QuadCorners {
  tl: QuadPoint;
  tr: QuadPoint;
  br: QuadPoint;
  bl: QuadPoint;
}

export interface ScannedPageEntry {
  id: string;
  previewDataUrl: string;
  width: number;
  height: number;
}

/**
 * Loads an image File or DataURL cleanly into an HTMLImageElement.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر تحميل الصورة للمعالجة'));
    img.src = src;
  });
}

/**
 * Converts a File (e.g., from <input capture="environment">) into a properly EXIF-oriented JPEG dataUrl
 * clamped to at most 2048px for snappy crop/enhancement on mobile devices.
 */
export async function normalizeCameraFileToDataUrl(file: File): Promise<string> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const maxDim = 2048;
      let w = bitmap.width;
      let h = bitmap.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) {
          h = Math.max(1, Math.round((h * maxDim) / w));
          w = maxDim;
        } else {
          w = Math.max(1, Math.round((w * maxDim) / h));
          h = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(bitmap, 0, 0, w, h);
        return canvas.toDataURL('image/jpeg', 0.92);
      }
    } catch {
      // Fallback below
    } finally {
      bitmap?.close();
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة من الكاميرا'));
    reader.readAsDataURL(file);
  });
}

export function getFullFrameQuad(margin = 0.04): QuadCorners {
  return {
    tl: { x: margin, y: margin },
    tr: { x: 1 - margin, y: margin },
    br: { x: 1 - margin, y: 1 - margin },
    bl: { x: margin, y: 1 - margin },
  };
}

/**
 * Fast heuristic paper sheet detector: searches for the bright document region
 * surrounded by a darker desk/table surface, returning 4 independent corner points.
 */
export function detectPaperQuad(img: HTMLImageElement): QuadCorners {
  const fallback = getFullFrameQuad(0.05);
  try {
    const sampleW = 160;
    const sampleH = Math.max(40, Math.round((img.height / Math.max(1, img.width)) * sampleW));
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return fallback;

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

    const lum = new Float32Array(sampleW * sampleH);
    for (let i = 0; i < sampleW * sampleH; i++) {
      const idx = i * 4;
      lum[i] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }

    let centerSum = 0;
    let centerCount = 0;
    const cx0 = Math.floor(sampleW * 0.35);
    const cx1 = Math.floor(sampleW * 0.65);
    const cy0 = Math.floor(sampleH * 0.35);
    const cy1 = Math.floor(sampleH * 0.65);
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        centerSum += lum[y * sampleW + x];
        centerCount++;
      }
    }
    const centerMean = centerSum / Math.max(1, centerCount);
    const threshold = Math.max(95, Math.min(185, centerMean * 0.72));

    let minX = sampleW;
    let maxX = 0;
    let minY = sampleH;
    let maxY = 0;
    let paperPixels = 0;

    for (let y = 2; y < sampleH - 2; y++) {
      for (let x = 2; x < sampleW - 2; x++) {
        if (lum[y * sampleW + x] >= threshold) {
          paperPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const ratio = paperPixels / (sampleW * sampleH);
    if (ratio < 0.15 || ratio > 0.94 || maxX - minX < sampleW * 0.25 || maxY - minY < sampleH * 0.25) {
      return fallback;
    }

    const pad = 0.02;
    const left = Math.max(0.01, minX / sampleW - pad);
    const top = Math.max(0.01, minY / sampleH - pad);
    const right = Math.min(0.99, maxX / sampleW + pad);
    const bottom = Math.min(0.99, maxY / sampleH + pad);

    return {
      tl: { x: left, y: top },
      tr: { x: right, y: top },
      br: { x: right, y: bottom },
      bl: { x: left, y: bottom },
    };
  } catch {
    return fallback;
  }
}

/**
 * Orders any 4 arbitrary points into consistent [tl, tr, br, bl] clockwise winding
 * so perspective warping never twists or mirrors even if user drags corners freely.
 */
function orderQuadClockwise(quad: QuadCorners): [QuadPoint, QuadPoint, QuadPoint, QuadPoint] {
  const pts = [quad.tl, quad.tr, quad.br, quad.bl];
  // Compute centroid
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  // Sort clockwise by angle from centroid, then rotate so top-left (smallest x+y) comes first
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );
  // In screen coordinates (y downwards), atan2 from -PI to +PI goes clockwise starting at left (-PI):
  // Find corner with smallest (x + y) -> Top-Left
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const sum = sorted[i].x + sorted[i].y;
    if (sum < minSum) {
      minSum = sum;
      tlIdx = i;
    }
  }
  return [
    sorted[tlIdx],
    sorted[(tlIdx + 1) % 4],
    sorted[(tlIdx + 2) % 4],
    sorted[(tlIdx + 3) % 4],
  ];
}

/**
 * Applies free 4-corner perspective warp (homography) + document scanner filter
 * ('scan_color' | 'scan_bw' | 'original') and returns a crisp flat A4-ready JPEG dataUrl.
 */
export function renderEnhancedDocumentPage(
  img: HTMLImageElement,
  quad: QuadCorners,
  filterMode: ScanFilterMode
): { dataUrl: string; width: number; height: number } {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d')!;
  sCtx.fillStyle = '#ffffff';
  sCtx.fillRect(0, 0, srcW, srcH);
  sCtx.drawImage(img, 0, 0, srcW, srcH);

  const [tlN, trN, brN, blN] = orderQuadClockwise(quad);
  const x0 = tlN.x * srcW;
  const y0 = tlN.y * srcH;
  const x1 = trN.x * srcW;
  const y1 = trN.y * srcH;
  const x2 = brN.x * srcW;
  const y2 = brN.y * srcH;
  const x3 = blN.x * srcW;
  const y3 = blN.y * srcH;

  // Estimate natural output dimensions from opposite edge lengths
  const topW = Math.hypot(x1 - x0, y1 - y0);
  const botW = Math.hypot(x2 - x3, y2 - y3);
  const leftH = Math.hypot(x3 - x0, y3 - y0);
  const rightH = Math.hypot(x2 - x1, y2 - y1);

  let outW = Math.max(40, Math.round(Math.max(topW, botW)));
  let outH = Math.max(40, Math.round(Math.max(leftH, rightH)));

  // Cap max edge to 1500px for snappy warp + crisp PDF/OCR quality
  const maxDim = 1500;
  if (outW > maxDim || outH > maxDim) {
    if (outW > outH) {
      outH = Math.max(40, Math.round((outH * maxDim) / outW));
      outW = maxDim;
    } else {
      outW = Math.max(40, Math.round((outW * maxDim) / outH));
      outH = maxDim;
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext('2d')!;

  // Compute exact Heckbert projective mapping from unit square (u,v) -> quad (x0..x3, y0..y3)
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const sx = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;

  const isAffine = Math.abs(sx) < 1e-3 && Math.abs(sy) < 1e-3;
  const canProjective = Math.abs(det) > 1e-3;

  const srcImageData = sCtx.getImageData(0, 0, srcW, srcH);
  const srcPixels = srcImageData.data;
  const outImageData = ctx.createImageData(outW, outH);
  const dstPixels = outImageData.data;

  let g = 0;
  let h = 0;
  if (!isAffine && canProjective) {
    g = (sx * dy2 - dx2 * sy) / det;
    h = (dx1 * sy - sx * dy1) / det;
  }
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const c = x0;
  const dCoeff = y1 - y0 + g * y1;
  const eCoeff = y3 - y0 + h * y3;
  const f = y0;

  // Bilinear perspective pixel sampling
  for (let py = 0; py < outH; py++) {
    const v = py / Math.max(1, outH - 1);
    for (let px = 0; px < outW; px++) {
      const u = px / Math.max(1, outW - 1);
      const denom = g * u + h * v + 1;
      const sxFloat = (a * u + b * v + c) / denom;
      const syFloat = (dCoeff * u + eCoeff * v + f) / denom;

      const ix = Math.max(0, Math.min(srcW - 1.001, sxFloat));
      const iy = Math.max(0, Math.min(srcH - 1.001, syFloat));
      const xFloor = ix | 0;
      const yFloor = iy | 0;
      const fx = ix - xFloor;
      const fy = iy - yFloor;

      const i00 = (yFloor * srcW + xFloor) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const dstIdx = (py * outW + px) * 4;
      dstPixels[dstIdx] =
        srcPixels[i00] * w00 +
        srcPixels[i10] * w10 +
        srcPixels[i01] * w01 +
        srcPixels[i11] * w11;
      dstPixels[dstIdx + 1] =
        srcPixels[i00 + 1] * w00 +
        srcPixels[i10 + 1] * w10 +
        srcPixels[i01 + 1] * w01 +
        srcPixels[i11 + 1] * w11;
      dstPixels[dstIdx + 2] =
        srcPixels[i00 + 2] * w00 +
        srcPixels[i10 + 2] * w10 +
        srcPixels[i01 + 2] * w01 +
        srcPixels[i11 + 2] * w11;
      dstPixels[dstIdx + 3] = 255;
    }
  }

  if (filterMode !== 'original') {
    const d = dstPixels;
    let whiteRef = 225;
    let brightSum = 0;
    let brightCount = 0;
    for (let i = 0; i < d.length; i += 16) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > 175) {
        brightSum += lum;
        brightCount++;
      }
    }
    if (brightCount > 20) {
      whiteRef = Math.max(185, Math.min(245, brightSum / brightCount));
    }

    if (filterMode === 'scan_color') {
      const gain = 255 / whiteRef;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i] * gain;
        let gVal = d[i + 1] * gain;
        let bVal = d[i + 2] * gain;
        r = ((r / 255 - 0.5) * 1.18 + 0.5) * 255;
        gVal = ((gVal / 255 - 0.5) * 1.18 + 0.5) * 255;
        bVal = ((bVal / 255 - 0.5) * 1.18 + 0.5) * 255;
        d[i] = Math.max(0, Math.min(255, r));
        d[i + 1] = Math.max(0, Math.min(255, gVal));
        d[i + 2] = Math.max(0, Math.min(255, bVal));
      }
    } else if (filterMode === 'scan_bw') {
      const blackCut = whiteRef * 0.42;
      const whiteCut = whiteRef * 0.88;
      const span = Math.max(25, whiteCut - blackCut);
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const norm = Math.max(0, Math.min(255, ((lum - blackCut) / span) * 255));
        d[i] = norm;
        d[i + 1] = norm;
        d[i + 2] = norm;
      }
    }
  }

  ctx.putImageData(outImageData, 0, 0);

  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', 0.86),
    width: outW,
    height: outH,
  };
}

/**
 * Generates a real A4 multi-page PDF File from scanned paper pages using jsPDF.
 */
export function buildPdfFileFromScannedPages(
  pages: ScannedPageEntry[],
  baseName?: string
): File {
  if (!pages || pages.length === 0) {
    throw new Error('لا توجد صفحات ممسوحة لتحويلها إلى PDF.');
  }

  const first = pages[0];
  const firstOrientation = first.width > first.height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({
    orientation: firstOrientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((page, index) => {
    const isLandscape = page.width > page.height;
    const orientation = isLandscape ? 'landscape' : 'portrait';
    if (index > 0) {
      pdf.addPage('a4', orientation);
    }

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 4; // subtle 4mm print margin
    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;

    const imgRatio = page.width / Math.max(1, page.height);
    let drawW = maxW;
    let drawH = drawW / imgRatio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * imgRatio;
    }

    const offsetX = (pageW - drawW) / 2;
    const offsetY = (pageH - drawH) / 2;
    pdf.addImage(page.previewDataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');
  });

  const pdfBlob = pdf.output('blob');
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const safeBase = (baseName || `Scan-${timestamp}`).replace(/\.[^.]+$/, '');
  return new File([pdfBlob], `${safeBase}.pdf`, { type: 'application/pdf' });
}

const pdfBytesCache = new WeakMap<File, Promise<Uint8Array>>();

function getPdfBytes(file: File): Promise<Uint8Array> {
  let cached = pdfBytesCache.get(file);
  if (!cached) {
    cached = file.arrayBuffer().then((buf) => new Uint8Array(buf));
    pdfBytesCache.set(file, cached);
  }
  return cached;
}

/**
 * Reads a PDF File's total page count safely using pdfjs-dist.
 */
export async function inspectPdfPageCount(file: File): Promise<number> {
  const bytes = await getPdfBytes(file);
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const pdfDoc = await loadingTask.promise;
  try {
    return pdfDoc.numPages || 1;
  } finally {
    await pdfDoc.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}

/**
 * Renders a PDF page directly to a compact JPEG (~120-190KB) without wrapping in jsPDF.
 */
export async function renderPdfPageJpeg(
  file: File,
  pageNumber = 1,
  targetLongEdge = 1280
): Promise<string> {
  const bytes = await getPdfBytes(file);
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const pdfDoc = await loadingTask.promise;

  try {
    const page = await pdfDoc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const maxBaseDim = Math.max(baseViewport.width, baseViewport.height, 1);

    const scale = Math.min(2.6, Math.max(1.0, targetLongEdge / maxBaseDim));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر تهيئة محرك معالجة صفحة الـ PDF.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const qualitySteps = [0.78, 0.68, 0.56];
    const maxLen = targetLongEdge >= 1500 ? 260_000 : 190_000;
    let jpegDataUrl = canvas.toDataURL('image/jpeg', qualitySteps[0]);
    for (let i = 1; i < qualitySteps.length && jpegDataUrl.length > maxLen; i++) {
      jpegDataUrl = canvas.toDataURL('image/jpeg', qualitySteps[i]);
    }
    return jpegDataUrl;
  } finally {
    await pdfDoc.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}

/**
 * Renders a page from a saved base64 PDF DataURL into a crisp high-contrast JPEG DataURL
 * so Gemini Vision reads faded Dateur ink stamps and small numbers reliably.
 */
export async function renderPdfDataUrlToJpeg(
  dataUrl: string,
  pageNumber = 1,
  targetLongEdge = 1650
): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const commaIdx = dataUrl.indexOf(';base64,');
  if (commaIdx < 0) return null;

  try {
    const base64 = dataUrl.slice(commaIdx + ';base64,'.length).replace(/\s+/g, '');
    const binaryString = window.atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const loadingTask = pdfjsLib.getDocument({ data: bytes });
    const pdfDoc = await loadingTask.promise;

    try {
      const safePage = Math.min(Math.max(1, pageNumber), pdfDoc.numPages || 1);
      const page = await pdfDoc.getPage(safePage);
      const baseViewport = page.getViewport({ scale: 1 });
      const maxBaseDim = Math.max(baseViewport.width, baseViewport.height, 1);

      const scale = Math.min(2.6, Math.max(1.1, targetLongEdge / maxBaseDim));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      }).promise;

      const qualitySteps = [0.80, 0.70, 0.60];
      let jpegDataUrl = canvas.toDataURL('image/jpeg', qualitySteps[0]);
      for (let i = 1; i < qualitySteps.length && jpegDataUrl.length > 260_000; i++) {
        jpegDataUrl = canvas.toDataURL('image/jpeg', qualitySteps[i]);
      }
      return jpegDataUrl;
    } finally {
      await pdfDoc.cleanup().catch(() => {});
      await loadingTask.destroy().catch(() => {});
    }
  } catch (err) {
    console.warn('renderPdfDataUrlToJpeg notice:', err);
    return null;
  }
}

/**
 * Renders a single page from a multi-page PDF into:
 * 1) A fast compact JPEG (~120-190KB) for instant LTE upload & Gemini Vision OCR + thumbnail preview
 * 2) A clean standalone 1-page PDF DataURL for storing in the matched ODS project / Archive
 */
export async function renderPdfPageAsSingleDoc(
  file: File,
  pageNumber: number
): Promise<{
  prepared: PreparedFileResult;
  aiScanDataUrl: string;
  thumbnailDataUrl: string;
}> {
  const bytes = await getPdfBytes(file);
  const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
  const pdfDoc = await loadingTask.promise;

  try {
    const page = await pdfDoc.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const maxBaseDim = Math.max(baseViewport.width, baseViewport.height, 1);

    const targetLongEdge = 1280;
    const scale = Math.min(2.2, Math.max(1.0, targetLongEdge / maxBaseDim));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر تهيئة محرك معالجة صفحة الـ PDF.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    const qualitySteps = [0.74, 0.64, 0.54];
    let jpegDataUrl = canvas.toDataURL('image/jpeg', qualitySteps[0]);
    for (let i = 1; i < qualitySteps.length && jpegDataUrl.length > 190_000; i++) {
      jpegDataUrl = canvas.toDataURL('image/jpeg', qualitySteps[i]);
    }

    // Wrap this single page in a clean standalone 1-page PDF (compress: false avoids slow redundant zlib on JPEG bytes)
    const isLandscape = canvas.width > canvas.height;
    const wMm = isLandscape ? 297 : 210;
    const hMm = Math.max(40, Math.round((wMm * canvas.height) / Math.max(1, canvas.width)));
    const singlePdf = new jsPDF({
      orientation: isLandscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: [wMm, hMm],
      compress: false,
    });
    singlePdf.addImage(jpegDataUrl, 'JPEG', 0, 0, wMm, hMm, undefined, 'FAST');

    const rawPdfUri = singlePdf.output('datauristring');
    const commaIdx = rawPdfUri.indexOf(',');
    const cleanPdfDataUrl =
      commaIdx >= 0 ? `data:application/pdf;base64,${rawPdfUri.slice(commaIdx + 1)}` : rawPdfUri;

    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
    const pageFileName = `${baseName}_صفحة_${pageNumber}.pdf`;

    return {
      prepared: {
        dataUrl: cleanPdfDataUrl,
        fileName: pageFileName,
        fileType: 'pdf',
        fileSize: Math.round(cleanPdfDataUrl.length * 0.75),
        mimeType: 'application/pdf',
      },
      aiScanDataUrl: jpegDataUrl,
      thumbnailDataUrl: jpegDataUrl,
    };
  } finally {
    await pdfDoc.cleanup().catch(() => {});
    await loadingTask.destroy().catch(() => {});
  }
}
