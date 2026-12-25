import { FileCategory, FileType, ODSProjectType, PaymentMethod } from '../types';
import { renderPdfDataUrlToJpeg } from './pdfDocumentBuilder';

export type DocumentRole =
  | 'ods'
  | 'bc'
  | 'attachement'
  | 'proforma'
  | 'franchise'
  | 'final_invoice'
  | 'payment_receipt'
  | 'retenue_receipt'
  | 'general_contract'
  | 'general_invoice'
  | 'general_admin'
  | 'other';

export interface FranchiseLineItem {
  amountHT: number;
  invoiceNumber?: string;
  bcNumber?: string;
  odsNumber?: string;
  label?: string;
}

export interface AIExtractedDocumentData {
  documentRole?: DocumentRole;
  documentTitle?: string;
  category?: FileCategory;
  detectedWorksiteName?: string;
  location?: string;
  documentDate?: string;
  referenceNumber?: string;
  supplierOrClient?: string;
  amount?: number;
  paymentDate?: string;
  paymentMethod?: PaymentMethod;
  objet?: string;
  title?: string;
  odsNumber?: string;
  odsDate?: string;
  receptionDate?: string;
  durationDays?: number;
  calculatedEndDate?: string;
  bcNumber?: string;
  bcDate?: string;
  clientName?: string;
  projectType?: ODSProjectType;
  proformaAmount?: number;
  proformaNumber?: string;
  proformaDate?: string;
  finalInvoiceAmount?: number;
  finalInvoiceNumber?: string;
  finalInvoiceDate?: string;
  attachementNumber?: string;
  attachementDate?: string;
  franchiseNumber?: string;
  franchiseDate?: string;
  franchiseItems?: FranchiseLineItem[];
  retenueRecoveredDate?: string;
  notes?: string;
  summary?: string;
}

export interface PreparedFileResult {
  dataUrl: string;
  fileName: string;
  fileType: FileType;
  fileSize: number;
  mimeType: string;
}

/**
 * Formats any technical/network error into clean, actionable Arabic text.
 */
export function formatAIError(raw: string): string {
  if (!raw) return 'حدث خطأ أثناء قراءة الوثيقة بالذكاء الاصطناعي.';
  const str = String(raw);

  if (str.includes('AbortError') || str.includes('TIMEOUT') || str.includes('استغرقت قراءة الوثيقة وقتاً')) {
    return 'استغرقت قراءة الوثيقة وقتاً طويلاً. تأكد أن الملف واضح أو قلل حجمه ثم أعد المحاولة.';
  }
  if (
    str.includes('503') ||
    str.includes('high demand') ||
    str.includes('UNAVAILABLE') ||
    str.includes('Spikes in demand') ||
    str.includes('ضغطاً مؤقتاً')
  ) {
    return 'خوادم الذكاء الاصطناعي تشهد ضغطاً مؤقتاً الآن. يرجى الضغط على "إعادة المحاولة الآن" ⚡';
  }
  if (str.includes('429') || str.includes('RESOURCE_EXHAUSTED')) {
    return 'تم بلوغ حد الطلبات السريعة مؤقتاً. انتظر ثوانٍ قليلة ثم أعد المحاولة.';
  }
  if (str.includes('Failed to fetch') || str.includes('NetworkError')) {
    return 'تعذر الاتصال بخادم الذكاء الاصطناعي. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.';
  }
  try {
    const clean = str.replace(/^error:\s*/, '');
    const parsed = JSON.parse(clean);
    if (parsed.message) return formatAIError(parsed.message);
    if (parsed.error?.message) return formatAIError(parsed.error.message);
  } catch {
    // ignore JSON parse failure
  }

  if (str.includes('{"') || str.includes('code":') || str.includes('status":')) {
    return 'تعذر معالجة الوثيقة حالياً. يرجى الضغط على "إعادة المحاولة الآن" ⚡';
  }
  return str;
}

/**
 * Compresses an HTMLCanvasElement down to a compact JPEG dataUrl within target length.
 */
function exportCompactJpegFromSource(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  initialMaxDim = 1220,
  initialQuality = 0.72
): string | null {
  const attempts = [
    { maxDim: initialMaxDim, quality: initialQuality },
    { maxDim: 1050, quality: 0.62 },
    { maxDim: 920, quality: 0.54 },
  ];

  let lastResult: string | null = null;

  for (let i = 0; i < attempts.length; i++) {
    const { maxDim, quality } = attempts[i];
    let width = srcWidth;
    let height = srcHeight;

    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.max(1, Math.round((height * maxDim) / width));
        width = maxDim;
      } else {
        width = Math.max(1, Math.round((width * maxDim) / height));
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return lastResult;

    // White background handles transparent PNG scans cleanly before JPEG export
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    lastResult = dataUrl;

    // Target <= ~220KB base64 (~165KB binary) for ultra-fast mobile LTE uploads & fast Gemini Vision OCR
    if (dataUrl.length <= 220_000) {
      return dataUrl;
    }
  }

  return lastResult;
}

/**
 * Loads an image Blob/File efficiently via createImageBitmap (EXIF-aware, low memory on iOS)
 * with ObjectURL + <img> fallback, and compresses it to a sharp compact JPEG.
 */
async function compressImageFile(file: File): Promise<string> {
  // Fast low-memory path (respects iPhone EXIF rotation automatically)
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const compressed = exportCompactJpegFromSource(bitmap, bitmap.width, bitmap.height);
      if (compressed) return compressed;
    } catch {
      // Fallback to <img> element below
    } finally {
      bitmap?.close();
    }
  }

  // Fallback path via ObjectURL + window.Image (avoids huge base64 FileReader intermediate string)
  const objectUrl = URL.createObjectURL(file);
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const img = new window.Image();
      img.onload = () => {
        const compressed = exportCompactJpegFromSource(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height
        );
        if (compressed) {
          resolve(compressed);
        } else {
          reject(new Error('CANVAS_UNAVAILABLE'));
        }
      };
      img.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
      img.src = objectUrl;
    });
    return dataUrl;
  } catch {
    // Only fall back to raw data URL if size is safe for mobile upload (< 3.5MB)
    if (file.size <= 3.5 * 1024 * 1024) {
      return readFileAsDataUrl(file);
    }
    throw new Error('حجم الصورة كبير جداً وتعذر ضغطها على الجهاز. يرجى اختيار صورة أوضح أو أقل من 3.5 ميغابايت.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Ensures already-attached oversized image data URLs are compressed before retrying AI extraction.
 */
async function shrinkImageDataUrlIfNeeded(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || dataUrl.length <= 260_000) {
    return dataUrl;
  }
  return new Promise<string>((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const compressed = exportCompactJpegFromSource(
        img,
        img.naturalWidth || img.width,
        img.naturalHeight || img.height
      );
      resolve(compressed && compressed.length < dataUrl.length ? compressed : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('تعذر قراءة الملف من الجهاز.'));
    reader.readAsDataURL(file);
  });
}

function extractMimeFromDataUrl(dataUrl: string, fallback: string): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/i);
  return match?.[1]?.toLowerCase() || fallback;
}

/**
 * Validates, normalizes, and compresses any uploaded image or PDF for both AI extraction and cloud storage.
 */
export async function prepareUploadedFile(file: File): Promise<PreparedFileResult> {
  const maxAllowedBytes = 12 * 1024 * 1024; // 12MB max before compression
  if (file.size > maxAllowedBytes) {
    throw new Error('حجم الملف كبير جداً. الحد الأقصى المسموح به هو 12 ميغابايت.');
  }

  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  const isImage =
    file.type.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|heic|heif)$/i.test(lowerName);

  if (!isPdf && !isImage) {
    throw new Error('صيغة الملف غير مدعومة. يرجى رفع صورة (JPG, PNG, WEBP) أو ملف PDF.');
  }

  if (isImage) {
    const compressedDataUrl = await compressImageFile(file);
    return {
      dataUrl: compressedDataUrl,
      fileName: file.name,
      fileType: 'image',
      fileSize: Math.round(compressedDataUrl.length * 0.75),
      mimeType: extractMimeFromDataUrl(compressedDataUrl, file.type || 'image/jpeg'),
    };
  }

  const pdfDataUrl = await readFileAsDataUrl(file);
  // Normalize MIME prefix if browser omitted application/pdf (e.g. some mobile browsers)
  const normalizedDataUrl = pdfDataUrl.startsWith('data:application/octet-stream')
    ? pdfDataUrl.replace('data:application/octet-stream', 'data:application/pdf')
    : pdfDataUrl;

  return {
    dataUrl: normalizedDataUrl,
    fileName: file.name,
    fileType: 'pdf',
    fileSize: file.size,
    mimeType: 'application/pdf',
  };
}

const CLIENT_FRENCH_MONTHS: Record<string, string> = {
  jan: '01', janv: '01', janvier: '01', january: '01',
  fev: '02', 'fév': '02', fevr: '02', 'févr': '02', fevrier: '02', 'février': '02', feb: '02', february: '02',
  mar: '03', mars: '03', march: '03',
  avr: '04', avril: '04', apr: '04', april: '04',
  mai: '05', may: '05',
  jun: '06', juin: '06', june: '06',
  jul: '07', juil: '07', juillet: '07', july: '07',
  aou: '08', 'aoû': '08', aout: '08', 'août': '08', aug: '08', august: '08',
  sep: '09', sept: '09', septembre: '09', september: '09',
  oct: '10', octobre: '10', october: '10',
  nov: '11', novembre: '11', november: '11',
  dec: '12', 'déc': '12', decembre: '12', 'décembre': '12', december: '12',
};

/**
 * Normalizes French/Arabic/slash/dash date stamps into YYYY-MM-DD cleanly.
 */
export function normalizeExtractedDateString(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
  if (!ascii || ascii === 'null' || ascii === 'N/A' || ascii === 'غير موجود') return '';

  const isoMatch = ascii.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1990 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const dmyMatch = ascii.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (y >= 1990 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const textMatch = ascii.toLowerCase().match(/^(\d{1,2})\s+([a-zàâäéèêëîïôöùûüç.]+)\s+(\d{2,4})$/i);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const rawMonth = textMatch[2].replace(/\./g, '');
    const mStr = CLIENT_FRENCH_MONTHS[rawMonth] || CLIENT_FRENCH_MONTHS[rawMonth.slice(0, 3)];
    let y = Number(textMatch[3]);
    if (y < 100) y += 2000;
    if (mStr && y >= 1990 && y <= 2099 && d >= 1 && d <= 31) {
      return `${y}-${mStr}-${String(d).padStart(2, '0')}`;
    }
  }

  return ascii;
}

const DATE_FIELDS: (keyof AIExtractedDocumentData)[] = [
  'documentDate',
  'paymentDate',
  'odsDate',
  'receptionDate',
  'calculatedEndDate',
  'bcDate',
  'proformaDate',
  'finalInvoiceDate',
  'attachementDate',
  'franchiseDate',
  'retenueRecoveredDate',
];

export function sanitizeAIExtractedData(data: AIExtractedDocumentData): AIExtractedDocumentData {
  const copy: AIExtractedDocumentData = { ...data };
  for (const field of DATE_FIELDS) {
    const val = copy[field];
    if (typeof val === 'string') {
      const normalized = normalizeExtractedDateString(val);
      if (normalized) {
        (copy as any)[field] = normalized;
      } else {
        delete (copy as any)[field];
      }
    }
  }
  return copy;
}

/**
 * Checks whether critical dates or reference numbers are missing (or receptionDate looks copied from header odsDate on pass 0).
 */
export function findMissingCriticalFields(
  data: AIExtractedDocumentData,
  categoryHint?: string,
  passIndex = 0
): string[] {
  const missing: string[] = [];
  const roleHint = String(data.documentRole || '').toLowerCase();
  const catHint = String(categoryHint || '').toLowerCase();

  let effectiveType = roleHint;
  if (!effectiveType || effectiveType === 'other') {
    if (catHint === 'ods' || catHint === 'worksites') effectiveType = 'ods';
    else if (catHint === 'bc') effectiveType = 'bc';
    else if (catHint === 'attachement') effectiveType = 'attachement';
    else if (catHint === 'proforma') effectiveType = 'proforma';
    else if (catHint === 'franchise') effectiveType = 'franchise';
    else if (catHint === 'final_invoice' || catHint === 'invoice') effectiveType = 'final_invoice';
    else if (catHint === 'payment' || catHint === 'payment_receipt') effectiveType = 'payment_receipt';
    else if (catHint === 'retenue' || catHint === 'retenue_receipt') effectiveType = 'retenue_receipt';
    else if (catHint === 'general') effectiveType = 'general';
  }

  const hasStr = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
  const hasPosNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;

  if (effectiveType === 'ods') {
    if (!hasStr(data.odsNumber)) missing.push('odsNumber');
    if (!hasStr(data.odsDate)) missing.push('odsDate (تاريخ أعلى الورقة)');
    if (!hasStr(data.receptionDate)) {
      missing.push('receptionDate (ختم الداتور أسفل الورقة)');
    } else if (
      passIndex === 0 &&
      hasStr(data.odsDate) &&
      normalizeExtractedDateString(data.receptionDate) === normalizeExtractedDateString(data.odsDate)
    ) {
      missing.push('receptionDate (تحقق بدقة من ختم الداتور أسفل الورقة المستقل عن تاريخ الأعلى)');
    }
    if (!hasPosNum(data.durationDays)) missing.push('durationDays');
    if (!hasStr(data.bcNumber)) missing.push('bcNumber');
  } else if (effectiveType === 'bc') {
    if (!hasStr(data.bcNumber)) missing.push('bcNumber');
    if (!hasStr(data.bcDate) && !hasStr(data.documentDate)) missing.push('bcDate');
    if (!hasStr(data.odsNumber)) missing.push('odsNumber');
  } else if (effectiveType === 'attachement') {
    if (!hasStr(data.attachementDate) && !hasStr(data.documentDate)) missing.push('attachementDate');
    if (!hasStr(data.odsNumber)) missing.push('odsNumber');
  } else if (effectiveType === 'proforma') {
    if (!hasStr(data.proformaNumber) && !hasStr(data.referenceNumber)) missing.push('proformaNumber');
    if (!hasStr(data.proformaDate) && !hasStr(data.documentDate)) missing.push('proformaDate');
    if (!hasPosNum(data.proformaAmount) && !hasPosNum(data.amount)) missing.push('proformaAmount (HT)');
  } else if (effectiveType === 'franchise') {
    if (!hasStr(data.franchiseNumber) && !hasStr(data.referenceNumber)) missing.push('franchiseNumber');
    if (!hasStr(data.franchiseDate) && !hasStr(data.documentDate)) missing.push('franchiseDate');
  } else if (effectiveType === 'final_invoice') {
    if (!hasStr(data.finalInvoiceNumber) && !hasStr(data.referenceNumber)) missing.push('finalInvoiceNumber');
    if (!hasStr(data.finalInvoiceDate) && !hasStr(data.documentDate)) missing.push('finalInvoiceDate');
    if (!hasPosNum(data.finalInvoiceAmount) && !hasPosNum(data.amount)) missing.push('finalInvoiceAmount (HT)');
    if (!hasStr(data.franchiseNumber)) missing.push('franchiseNumber (رقم الفرونشيز المذكور في الفاتورة)');
    if (!hasStr(data.franchiseDate)) missing.push('franchiseDate (تاريخ الفرونشيز المذكور في الفاتورة)');
  } else if (effectiveType === 'payment_receipt') {
    if (!hasStr(data.paymentDate) && !hasStr(data.documentDate)) missing.push('paymentDate');
    if (!hasPosNum(data.amount)) missing.push('amount');
  } else if (effectiveType === 'retenue_receipt') {
    if (!hasStr(data.retenueRecoveredDate) && !hasStr(data.documentDate)) missing.push('retenueRecoveredDate');
  } else if (effectiveType === 'general' || effectiveType === 'general_contract' || effectiveType === 'general_invoice' || effectiveType === 'general_admin') {
    if (!hasStr(data.documentDate)) missing.push('documentDate');
    if (!hasStr(data.referenceNumber)) missing.push('referenceNumber');
  }

  return missing;
}

export interface ExtractDocumentOptions {
  retryCount?: number;
  onProgress?: (statusText: string) => void;
  maxDeepRetries?: number;
  skipDeepRetry?: boolean;
}

function mergeAIExtractionPass(
  base: AIExtractedDocumentData,
  recovered: AIExtractedDocumentData
): { merged: AIExtractedDocumentData; newlyFilled: number } {
  const merged: AIExtractedDocumentData = { ...base };
  let newlyFilled = 0;

  const isEmpty = (v: unknown) =>
    v === undefined ||
    v === null ||
    (typeof v === 'string' && v.trim() === '') ||
    (typeof v === 'number' && (!Number.isFinite(v) || v <= 0));

  for (const [k, v] of Object.entries(recovered)) {
    const key = k as keyof AIExtractedDocumentData;
    if (key === 'franchiseItems') {
      if ((!merged.franchiseItems || merged.franchiseItems.length === 0) && Array.isArray(v) && v.length > 0) {
        merged.franchiseItems = v;
        newlyFilled += 1;
      }
      continue;
    }

    if (isEmpty(merged[key]) && !isEmpty(v)) {
      (merged as any)[key] = v;
      newlyFilled += 1;
    } else if (
      key === 'receptionDate' &&
      typeof v === 'string' &&
      v.trim() !== '' &&
      merged.odsDate &&
      merged.receptionDate === merged.odsDate &&
      v !== merged.odsDate
    ) {
      // Bottom ink Dateur differed from top header date — accept refined reading!
      merged.receptionDate = v;
      newlyFilled += 1;
    }
  }

  return { merged, newlyFilled };
}

async function callExtractEndpoint(
  payload: {
    fileDataUrl: string;
    fileName?: string;
    documentCategory?: string;
    deepRetry?: boolean;
    missingFields?: string[];
    previousData?: AIExtractedDocumentData;
  },
  retryCount = 0
): Promise<AIExtractedDocumentData> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), payload.deepRetry ? 42000 : 35000);
  const maxRetries = 1;

  try {
    const res = await fetch('/api/gemini/extract-document', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if ((res.status === 502 || res.status === 503 || res.status === 504 || res.status === 429) && retryCount < maxRetries) {
        clearTimeout(timeoutId);
        await new Promise((r) => setTimeout(r, 700 * (retryCount + 1)));
        return callExtractEndpoint(payload, retryCount + 1);
      }
      throw new Error('تعذر التواصل السليم مع خادم الذكاء الاصطناعي.');
    }

    const result = await res.json();
    if (!res.ok || !result.success || !result.data) {
      const shouldRetry =
        (result.isRetryable || res.status === 503 || res.status === 429 || res.status === 504) &&
        retryCount < maxRetries;
      if (shouldRetry) {
        clearTimeout(timeoutId);
        await new Promise((r) => setTimeout(r, 700 * (retryCount + 1)));
        return callExtractEndpoint(payload, retryCount + 1);
      }
      throw new Error(result.error || 'لم يتمكن الذكاء الاصطناعي من استخراج البيانات من الوثيقة.');
    }

    return sanitizeAIExtractedData(result.data as AIExtractedDocumentData);
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    const isTransient =
      err?.name === 'AbortError' ||
      msg.includes('Failed to fetch') ||
      msg.includes('NetworkError') ||
      msg.includes('TIMEOUT');

    if (isTransient && retryCount < maxRetries) {
      clearTimeout(timeoutId);
      await new Promise((r) => setTimeout(r, 800 * (retryCount + 1)));
      return callExtractEndpoint(payload, retryCount + 1);
    }

    if (err?.name === 'AbortError') {
      throw new Error('TIMEOUT: استغرقت قراءة الوثيقة وقتاً أطول من المتوقع. يرجى المحاولة مرة أخرى.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Extracts structured document fields automatically with:
 * - Sharp JPEG rasterization for PDFs & compression for images
 * - Automatic multi-pass deepRetry when any critical date or reference number comes back empty
 */
export async function extractDocumentWithAI(
  fileDataUrl: string,
  fileName?: string,
  documentCategory?: string,
  retryCountOrOptions?: number | ExtractDocumentOptions
): Promise<AIExtractedDocumentData> {
  const options: ExtractDocumentOptions =
    typeof retryCountOrOptions === 'number'
      ? { retryCount: retryCountOrOptions }
      : retryCountOrOptions || {};

  const isPdfInput =
    fileDataUrl.startsWith('data:application/pdf') ||
    (fileDataUrl.startsWith('data:application/octet-stream') && Boolean(fileName?.toLowerCase().endsWith('.pdf')));

  let pass1DataUrl = fileDataUrl;
  if (isPdfInput) {
    const rasterized = await renderPdfDataUrlToJpeg(fileDataUrl, 1, 1650);
    if (rasterized) {
      pass1DataUrl = rasterized;
    }
  } else {
    pass1DataUrl = await shrinkImageDataUrlIfNeeded(fileDataUrl);
  }

  let currentData = await callExtractEndpoint(
    {
      fileDataUrl: pass1DataUrl,
      fileName,
      documentCategory,
    },
    options.retryCount || 0
  );

  if (options.skipDeepRetry) {
    return currentData;
  }

  const maxDeepRetries = options.maxDeepRetries ?? 0;
  let missing = maxDeepRetries > 0 ? findMissingCriticalFields(currentData, documentCategory, 0) : [];

  for (let pass = 1; pass <= maxDeepRetries && missing.length > 0; pass++) {
    options.onProgress?.(
      `بعض التواريخ أو الأرقام ناقصة (${missing.length}) — جاري إعادة القراءة بدقة أعلى (${pass}/${maxDeepRetries})...`
    );

    // On deepRetry pass 1 for PDFs under 3.5MB, try full raw PDF (captures multi-page / vector stamps), else high-res 1850px JPEG
    let deepDataUrl = pass1DataUrl;
    if (isPdfInput) {
      if (pass === 1 && fileDataUrl.length <= 3_500_000) {
        deepDataUrl = fileDataUrl;
      } else {
        const sharperJpeg = await renderPdfDataUrlToJpeg(fileDataUrl, 1, 1880);
        if (sharperJpeg) deepDataUrl = sharperJpeg;
      }
    }

    try {
      const recovered = await callExtractEndpoint({
        fileDataUrl: deepDataUrl,
        fileName,
        documentCategory,
        deepRetry: true,
        missingFields: missing,
        previousData: currentData,
      });

      const { merged, newlyFilled } = mergeAIExtractionPass(currentData, recovered);
      currentData = merged;

      if (newlyFilled === 0) {
        break;
      }
      missing = findMissingCriticalFields(currentData, documentCategory, pass);
    } catch (deepErr) {
      // Never discard a valid Pass 1 extraction if deep retry hits transient overload
      console.warn(`AI deepRetry pass ${pass} notice:`, deepErr);
      break;
    }
  }

  return currentData;
}
