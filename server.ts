import express from 'express';
import http from 'http';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

// Cooldown map for overloaded/quota-limited models so requests route directly to the healthy model
const modelCooldownUntil = new Map<string, number>();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Allow up to 25MB for base64 PDF and document image uploads
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));

// Lazily initialize GoogleGenAI SDK so server startup stays clean even before env injection
let aiClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || '',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

/**
 * Health check endpoint
 */
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

/**
 * Helper to parse JSON cleanly even if wrapped in markdown fences
 */
function parseJsonResponse(text: string): Record<string, any> | null {
  if (!text || !text.trim()) return null;
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function parseNumericField(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return undefined;
  const cleaned = val
    .replace(/[^\d.,-]/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return undefined;
  // Handle European/Algerian decimal comma (e.g., "125000,50") vs thousands separators
  const normalized =
    cleaned.includes(',') && !cleaned.includes('.')
      ? cleaned.replace(',', '.')
      : cleaned.replace(/,/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : undefined;
}

function cleanStringField(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const s = val.trim();
  if (!s || s === 'null' || s === 'N/A' || s === 'غير موجود') return undefined;
  return s;
}

const FRENCH_MONTH_MAP: Record<string, string> = {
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

function normalizeDateField(val: unknown): string | undefined {
  const cleaned = cleanStringField(val);
  if (!cleaned) return undefined;

  const ascii = cleaned
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();

  // Already YYYY-MM-DD (or YYYY/MM/DD)
  const isoMatch = ascii.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1990 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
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

  // French/English stamped date e.g. "15 OCT 2025", "03 FEV. 2026"
  const textMatch = ascii.toLowerCase().match(/^(\d{1,2})\s+([a-zàâäéèêëîïôöùûüç.]+)\s+(\d{2,4})$/i);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const rawMonth = textMatch[2].replace(/\./g, '');
    const mStr = FRENCH_MONTH_MAP[rawMonth] || FRENCH_MONTH_MAP[rawMonth.slice(0, 3)];
    let y = Number(textMatch[3]);
    if (y < 100) y += 2000;
    if (mStr && y >= 1990 && y <= 2099 && d >= 1 && d <= 31) {
      return `${y}-${mStr}-${String(d).padStart(2, '0')}`;
    }
  }

  return cleaned;
}

const DATE_KEYS = new Set([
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
]);

const VALID_ROLES = new Set([
  'ods',
  'bc',
  'attachement',
  'proforma',
  'franchise',
  'final_invoice',
  'payment_receipt',
  'retenue_receipt',
  'general_contract',
  'general_invoice',
  'general_admin',
  'other',
]);
const VALID_CATEGORIES = new Set(['worksites', 'contracts', 'invoices', 'administrative', 'other']);
const VALID_PROJECT_TYPES = new Set(['odn_canalisation', 'odn', 'installation_abonnes', 'other']);
const VALID_PAYMENT_METHODS = new Set(['cash', 'baridimob', 'ccp', 'bank', 'other']);

function sanitizeExtractedDocument(raw: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  const strKeys = [
    'documentTitle',
    'detectedWorksiteName',
    'location',
    'documentDate',
    'referenceNumber',
    'supplierOrClient',
    'paymentDate',
    'objet',
    'title',
    'odsNumber',
    'odsDate',
    'receptionDate',
    'calculatedEndDate',
    'bcNumber',
    'bcDate',
    'clientName',
    'proformaNumber',
    'proformaDate',
    'finalInvoiceNumber',
    'finalInvoiceDate',
    'attachementNumber',
    'attachementDate',
    'franchiseNumber',
    'franchiseDate',
    'retenueRecoveredDate',
    'notes',
    'summary',
  ];
  for (const key of strKeys) {
    const cleaned = DATE_KEYS.has(key) ? normalizeDateField(raw[key]) : cleanStringField(raw[key]);
    if (cleaned) out[key] = cleaned;
  }

  const numKeys = ['amount', 'proformaAmount', 'finalInvoiceAmount'];
  for (const key of numKeys) {
    const parsedNum = parseNumericField(raw[key]);
    if (parsedNum !== undefined && parsedNum >= 0) out[key] = parsedNum;
  }

  const dur = parseNumericField(raw.durationDays);
  if (dur !== undefined && dur > 0) {
    out.durationDays = Math.round(dur);
  }

  const role = cleanStringField(raw.documentRole);
  if (role && VALID_ROLES.has(role)) out.documentRole = role;

  const cat = cleanStringField(raw.category);
  if (cat && VALID_CATEGORIES.has(cat)) out.category = cat;

  const pType = cleanStringField(raw.projectType);
  if (pType && VALID_PROJECT_TYPES.has(pType)) out.projectType = pType;

  const payMethod = cleanStringField(raw.paymentMethod);
  if (payMethod && VALID_PAYMENT_METHODS.has(payMethod)) out.paymentMethod = payMethod;

  if (Array.isArray(raw.franchiseItems)) {
    const normalizedItems: Array<Record<string, any>> = [];
    for (const entry of raw.franchiseItems) {
      if (!entry || typeof entry !== 'object') continue;
      const amountHT = parseNumericField(
        entry.amountHT ?? entry.montantHT ?? entry.ht ?? entry.amount
      );
      const invoiceNumber = cleanStringField(
        entry.invoiceNumber ?? entry.proformaNumber ?? entry.factureNumber
      );
      const bcNumber = cleanStringField(entry.bcNumber);
      const odsNumber = cleanStringField(entry.odsNumber);
      const label = cleanStringField(entry.label ?? entry.objet ?? entry.description);

      if ((amountHT !== undefined && amountHT > 0) || invoiceNumber || bcNumber || odsNumber) {
        normalizedItems.push({
          amountHT: amountHT !== undefined && amountHT > 0 ? Math.round(amountHT * 100) / 100 : 0,
          ...(invoiceNumber ? { invoiceNumber } : {}),
          ...(bcNumber ? { bcNumber } : {}),
          ...(odsNumber ? { odsNumber } : {}),
          ...(label ? { label } : {}),
        });
      }
    }
    if (normalizedItems.length > 0) {
      out.franchiseItems = normalizedItems;
      if (out.amount === undefined && normalizedItems.length === 1 && normalizedItems[0].amountHT > 0) {
        out.amount = normalizedItems[0].amountHT;
      }
    }
  }

  return out;
}

/**
 * Extract structured information from ANY uploaded document (ODS, Invoice, Attachement, Contract, Permit, Receipt).
 * Uses gemini-3.1-flash-lite in schema-less JSON mode (~1.5-2.5s latency) with server normalization and cooldown-aware fallback.
 */
app.post('/api/gemini/extract-document', async (req, res) => {
  try {
    const {
      fileDataUrl,
      mimeType,
      fileName,
      documentCategory,
      deepRetry,
      missingFields,
      previousData,
    } = req.body;

    if (!fileDataUrl || typeof fileDataUrl !== 'string') {
      res.status(400).json({
        success: false,
        isRetryable: false,
        error: 'لم يتم توفير ملف صحيح للقراءة.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        success: false,
        isRetryable: false,
        error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى التأكد من إعداد المفتاح في إعدادات التطبيق.',
      });
      return;
    }

    // Parse data URL format: "data:<mimeType>;base64,<data>"
    let resolvedMimeType = mimeType || 'image/jpeg';
    let base64Data = fileDataUrl;

    if (fileDataUrl.includes(';base64,')) {
      const parts = fileDataUrl.split(';base64,');
      const meta = parts[0].replace('data:', '').trim();
      if (meta) resolvedMimeType = meta;
      base64Data = parts[1] || '';
    }

    // Clean any whitespace/newlines inside base64
    base64Data = base64Data.replace(/\s+/g, '');

    if (!base64Data || base64Data.length < 20) {
      res.status(400).json({
        success: false,
        isRetryable: false,
        error: 'محتوى الملف فارغ أو غير صالح للقراءة.',
      });
      return;
    }

    // Reject excessively large inline payloads (>16MB base64 ~ 12MB raw)
    if (base64Data.length > 16 * 1024 * 1024) {
      res.status(400).json({
        success: false,
        isRetryable: false,
        error: 'حجم الملف كبير جداً على المعالجة الفورية. يرجى ضغط الملف أو تقليل حجمه دون 10 ميغابايت.',
      });
      return;
    }

    // Normalize MIME type to Gemini-supported inlineData types
    const supportedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
      'application/pdf',
    ];

    resolvedMimeType = resolvedMimeType.toLowerCase();
    if (!supportedTypes.includes(resolvedMimeType)) {
      if (resolvedMimeType === 'image/jpg') {
        resolvedMimeType = 'image/jpeg';
      } else if (resolvedMimeType.startsWith('image/')) {
        resolvedMimeType = 'image/jpeg';
      } else if (fileName && fileName.toLowerCase().endsWith('.pdf')) {
        resolvedMimeType = 'application/pdf';
      } else {
        res.status(400).json({
          success: false,
          isRetryable: false,
          error: 'صيغة الملف غير مدعومة للقراءة بالذكاء الاصطناعي. يرجى رفع صورة (JPG/PNG/WEBP) أو ملف PDF.',
        });
        return;
      }
    }

    const isOdsScan = String(documentCategory || '').toUpperCase() === 'ODS';
    const isDeepRetry = Boolean(deepRetry);
    const missingList = Array.isArray(missingFields)
      ? missingFields.filter((f: unknown) => typeof f === 'string' && f.trim().length > 0).slice(0, 12)
      : [];

    const systemInstruction = `أنت خبير استخراج بيانات وثائق مقاولات الاتصالات والأشغال العمومية بالجزائر (ODS، BC، Attachement، Proforma، Franchise، Facture Définitive، وصولات الدفع، ضمان 5%).

أرجع JSON object فقط (بدون أي شرح أو نص خارج JSON) واحذف أي مفتاح قيمته غير موجودة أو غير مقروءة في الوثيقة.
قواعد صارمة:
1. استخرج فقط النص والأرقام الظاهرة والمقروءة فعلياً داخل الصورة/الملف (بما في ذلك الأختام المائلة أو الحبر الباهت أو الداتور المطبوع)؛ يمنع تماماً تخمين أو اختراع أرقام أو تواريخ غير مكتوبة في الوثيقة.
2. documentRole: "ods" | "bc" | "attachement" | "proforma" | "franchise" | "final_invoice" | "payment_receipt" | "retenue_receipt" | "general_contract" | "general_invoice" | "general_admin" | "other".
   استخرج دائماً odsNumber و bcNumber و proformaNumber و objet و location إن وجدت كمرجع في أي مكان في الوثيقة.
3. objet و title: انقل نص خانة (Objet / الموضوع) حرفياً كما هو. documentTitle: عنوان عربي موجز (3-6 كلمات).
4. التواريخ بصيغة YYYY-MM-DD حصراً (حوّل التواريخ مثل 15 OCT 2025 أو 12/03/2026 إلى YYYY-MM-DD).
   - قاعدة حاسمة لوثيقة ODS:
     * odsDate = التاريخ المطبوع أعلى الورقة (ترويسة الوثيقة / Date d'établissement).
     * receptionDate = تاريخ ختم الداتور (الحبر / المربع أسفل الورقة بجانب استلام المقاول / Reçu le / Notifié le / L'entrepreneur). لا تنسخ تاريخ أعلى الورقة إلى receptionDate إلا إذا كان ختم الداتور في الأسفل يحمل نفس التاريخ فعلاً، وإلا ابحث بدقة عن ختم الداتور أسفل الصفحة!
     * calculatedEndDate = receptionDate + durationDays. durationDays: عدد صحيح.
5. المبالغ (amount, proformaAmount, finalInvoiceAmount, franchiseItems): أرقام تمثل **Total HT / Montant HT (بدون TVA)** حصراً، وتجاهل TTC و TVA (والأتشمون بدون مبلغ).
6. في الفاتورة النهائية (documentRole="final_invoice" / Facture Définitive):
   - ابحث بدقة واستخرج دائماً **رقم الفرونشيز (franchiseNumber)** و**تاريخ الفرونشيز (franchiseDate)** المذكورين داخل الفاتورة (مثل: "Franchise N° ... du ...", "Décision de franchise N° ... du ...", "Attestation d'exonération / Franchise TVA N° ... du ...") بالإضافة إلى finalInvoiceNumber و finalInvoiceDate و finalInvoiceAmount (HT) و odsNumber و bcNumber و proformaNumber.
7. في وثائق الفرونشيز (documentRole="franchise"): استخرج franchiseNumber و franchiseDate، وغالباً يُذكر السعر HT أو جدول يحمل عدة فواتير/بروفورما ومبالغها HT. استخرج في مصفوفة franchiseItems كل فاتورة/سطر بمبلغها الفردي HT بالشكل [{"amountHT": رقم_HT, "invoiceNumber": "إن وجد", "bcNumber": "إن وجد", "label": "البيان إن وجد"}] ولا تضع سطر المجموع الكلي Total إذا وُجدت عدة فواتير؛ وإذا كان مبلغاً واحداً HT فضعه أيضاً في amount.
8. category: "worksites" | "contracts" | "invoices" | "administrative" | "other".
9. projectType: "odn_canalisation" (حفر/قنوات) | "odn" (كوابل/شبكة توزيع) | "installation_abonnes" (ربط المشتركين/أبوني/Installation abonnés/Branchement FTTH) | "other".
10. location: في مشاريع Installation abonnés (أو وثائق اتصالات الجزائر المسيلة)، استخرج اسم المنطقة/الزون بدقة من موضوع أو موقع الأشغال (مثل: "مسيلة"، "مسيلة 2"، "سيدي عيسى"، "بوسعادة") مع عدم الاكتفاء بترويسة DOT M'Sila إذا ذُكرت منطقة محددة مثل سيدي عيسى أو بوسعادة أو مسيلة 2.
11. paymentMethod: "cash" | "baridimob" | "ccp" | "bank" | "other".`;

    const focusedRetryNote =
      isDeepRetry && missingList.length > 0
        ? `\n\nتنبيه إعادة القراءة المكثفة: هذه محاولة مراجعة معمقة لأن الحقول التالية بقيت فارغة أو تحتاج تدقيقاً إضافياً: [${missingList.join(', ')}]. افحص الترويسة، الهوامش، الجداول، سطور المراجع (BC / ODS / Franchise N° du ...)، وختم الداتور في أسفل الورقة بدقة متناهية لاستخراج التواريخ والأرقام الناقصة إن كانت مكتوبة في الصورة${
            previousData && typeof previousData === 'object'
              ? `. البيانات المستخرجة سابقاً: ${JSON.stringify(previousData).slice(0, 500)}`
              : ''
          }.`
        : '';

    const userPrompt = (
      isOdsScan
        ? `استخرج من وثيقة ODS ${fileName ? `(${fileName})` : ''} فقط الحقول المقروءة فعلياً كـ JSON من هذه المفاتيح: objet, title, odsNumber, odsDate, receptionDate, durationDays, calculatedEndDate, bcNumber, bcDate, clientName, location, detectedWorksiteName, projectType, documentTitle, notes, summary. احذف أي مفتاح غير موجود في الوثيقة.`
        : `استخرج من الوثيقة ${fileName ? `(${fileName})` : ''} فقط الحقول المقروءة فعلياً كـ JSON من هذه المفاتيح: documentRole, documentTitle, category, detectedWorksiteName, location, documentDate, referenceNumber, supplierOrClient, amount, paymentDate, paymentMethod, objet, title, odsNumber, odsDate, receptionDate, durationDays, calculatedEndDate, bcNumber, bcDate, clientName, projectType, proformaAmount, proformaNumber, proformaDate, finalInvoiceAmount, finalInvoiceNumber, finalInvoiceDate, attachementNumber, attachementDate, franchiseNumber, franchiseDate, franchiseItems, retenueRecoveredDate, notes, summary. احذف أي مفتاح غير موجود؛ وإذا كانت الصورة فارغة أرجع {"documentRole":"other"}.`
    ) + focusedRetryNote;

    // Select model order:
    // - Pass 1: gemini-3.1-flash-lite (~1.5-2.5s) -> fallback to gemini-4-hydrogen
    // - deepRetry: gemini-4-hydrogen (ThinkingLevel.MEDIUM, high OCR precision) -> fallback to gemini-3.1-flash-lite (ThinkingLevel.LOW)
    const now = Date.now();
    const isLiteCooledDown = (modelCooldownUntil.get('gemini-3.1-flash-lite') || 0) > now;
    const isHydrogenCooledDown = (modelCooldownUntil.get('gemini-4-hydrogen') || 0) > now;

    const candidateAttempts: { name: string; timeoutMs: number; thinkingLevel: ThinkingLevel }[] = [];
    if (isDeepRetry) {
      if (!isHydrogenCooledDown) {
        candidateAttempts.push({
          name: 'gemini-4-hydrogen',
          timeoutMs: 18000,
          thinkingLevel: ThinkingLevel.MEDIUM,
        });
      }
      if (!isLiteCooledDown) {
        candidateAttempts.push({
          name: 'gemini-3.1-flash-lite',
          timeoutMs: 16000,
          thinkingLevel: ThinkingLevel.LOW,
        });
      }
      if (candidateAttempts.length === 0) {
        candidateAttempts.push({
          name: 'gemini-4-hydrogen',
          timeoutMs: 18000,
          thinkingLevel: ThinkingLevel.LOW,
        });
      }
    } else {
      if (!isLiteCooledDown) {
        candidateAttempts.push({
          name: 'gemini-3.1-flash-lite',
          timeoutMs: 13000,
          thinkingLevel: ThinkingLevel.MINIMAL,
        });
      }
      if (!isHydrogenCooledDown) {
        candidateAttempts.push({
          name: 'gemini-4-hydrogen',
          timeoutMs: 14000,
          thinkingLevel: ThinkingLevel.LOW,
        });
      }
      candidateAttempts.push({
        name: 'gemini-3.1-flash-lite',
        timeoutMs: 16000,
        thinkingLevel: ThinkingLevel.MINIMAL,
      });
    }

    let extractedData: Record<string, any> | null = null;
    let lastError: any = null;

    for (let i = 0; i < candidateAttempts.length; i++) {
      const { name: modelName, timeoutMs, thinkingLevel } = candidateAttempts[i];
      const modelStart = Date.now();
      const abortController = new AbortController();
      let didTimeout = false;
      const timerId = setTimeout(() => {
        didTimeout = true;
        abortController.abort();
      }, timeoutMs);

      try {
        console.log(
          `[MKFIBER AI Scan] Attempt ${i + 1}/${candidateAttempts.length}: ${modelName} (${resolvedMimeType}, ${Math.round(base64Data.length / 1024)}KB base64, timeout=${timeoutMs}ms)...`
        );

        const timeoutPromise = new Promise<never>((_, reject) => {
          abortController.signal.addEventListener(
            'abort',
            () => reject(new Error('TIMEOUT: استغرقت قراءة الوثيقة وقتاً أطول من المتوقع.')),
            { once: true }
          );
        });

        const generatePromise = getAiClient().models.generateContent({
          model: modelName,
          contents: [
            {
              inlineData: {
                mimeType: resolvedMimeType,
                data: base64Data,
              },
            },
            {
              text: userPrompt,
            },
          ],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            abortSignal: abortController.signal,
            thinkingConfig: { thinkingLevel },
          },
        });

        const response = await Promise.race([generatePromise, timeoutPromise]);
        const textOutput = response.text || '';
        const parsed = parseJsonResponse(textOutput);

        if (!parsed) {
          throw new Error('INVALID_JSON_OUTPUT: تعذر تحليل استجابة الذكاء الاصطناعي.');
        }

        extractedData = sanitizeExtractedDocument(parsed);
        const okMs = Date.now() - modelStart;
        console.log(
          `[MKFIBER AI Scan] Successfully extracted data with ${modelName} in ${okMs}ms!`
        );
        break;
      } catch (err: any) {
        const elapsedMs = Date.now() - modelStart;
        const normalizedErr =
          didTimeout || err?.name === 'AbortError'
            ? new Error('TIMEOUT: استغرقت قراءة الوثيقة وقتاً أطول من المتوقع.')
            : err;
        lastError = normalizedErr;
        const msg = normalizedErr?.message || String(normalizedErr);
        console.warn(`[MKFIBER AI Scan] Model ${modelName} failed in ${elapsedMs}ms:`, msg);

        const isQuotaExhausted = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
        const isTransientOverload =
          isQuotaExhausted ||
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('Spikes in demand');

        if (isQuotaExhausted && (msg.includes('PerDay') || msg.includes('limit: 20'))) {
          // Daily quota exhausted on this model -> cool down for 10 minutes so we don't waste calls
          modelCooldownUntil.set(modelName, Date.now() + 10 * 60 * 1000);
        } else if (isTransientOverload || msg.includes('TIMEOUT')) {
          modelCooldownUntil.set(modelName, Date.now() + 45 * 1000);
        }

        // If client sent a bad/corrupted document (400 INVALID_ARGUMENT), do not waste time retrying
        if (msg.includes('INVALID_ARGUMENT') || (msg.includes('400') && !msg.includes('503'))) {
          break;
        }

        if (i < candidateAttempts.length - 1) {
          const baseDelay = isQuotaExhausted ? 120 : isTransientOverload ? 450 : 250;
          await new Promise((r) => setTimeout(r, baseDelay));
        }
      } finally {
        clearTimeout(timerId);
      }
    }

    if (!extractedData) {
      throw lastError || new Error('تعذر معالجة الوثيقة عبر نماذج الذكاء الاصطناعي.');
    }

    res.json({
      success: true,
      data: extractedData,
    });
  } catch (error: any) {
    console.error('Gemini document extraction final error:', error);

    const rawMsg = String(error?.message || error || '');
    let userFriendlyError = 'حدث خطأ أثناء قراءة الوثيقة بالذكاء الاصطناعي. يرجى المحاولة مرة أخرى.';
    let isRetryable = false;
    let statusCode = 500;

    if (
      rawMsg.includes('503') ||
      rawMsg.includes('high demand') ||
      rawMsg.includes('UNAVAILABLE') ||
      rawMsg.includes('Spikes in demand')
    ) {
      userFriendlyError = 'خوادم الذكاء الاصطناعي تشهد ضغطاً مؤقتاً الآن. يرجى الضغط على "إعادة المحاولة الآن" ⚡';
      isRetryable = true;
    } else if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
      userFriendlyError = 'تم بلوغ حد الطلبات السريعة مؤقتاً. انتظر ثوانٍ قليلة ثم أعد المحاولة.';
      isRetryable = true;
    } else if (rawMsg.includes('TIMEOUT') || rawMsg.includes('مهلة زمنية') || rawMsg.includes('ETIMEDOUT')) {
      userFriendlyError = 'استغرقت قراءة الوثيقة وقتاً طويلاً أثناء الازدحام. أعد المحاولة الآن ⚡';
      isRetryable = true;
    } else if (rawMsg.includes('INVALID_ARGUMENT') || rawMsg.includes('Base64 decoding') || rawMsg.includes('Unable to process input image') || rawMsg.includes('400')) {
      userFriendlyError = 'تعذر قراءة هذا الملف؛ تأكد أن الصورة واضحة أو أن ملف الـ PDF سليم وغير محمي بكلمة مرور.';
      isRetryable = false;
      statusCode = 400;
    } else if (rawMsg.includes('API_KEY') || rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED')) {
      userFriendlyError = 'تعذر التحقق من صلاحية خدمة الذكاء الاصطناعي على الخادم.';
      isRetryable = false;
    } else if (rawMsg.includes('INVALID_JSON_OUTPUT')) {
      userFriendlyError = 'لم تكتمل قراءة الوثيقة بشكل سليم. يرجى الضغط على "إعادة المحاولة الآن" ⚡';
      isRetryable = true;
    }

    res.status(statusCode).json({
      success: false,
      isRetryable,
      error: userFriendlyError,
    });
  }
});

const VALID_JOURNAL_EVENT_TYPES = new Set([
  'travaux_realises',
  'travaux_arretes',
  'difficultes',
  'reunions',
  'instructions',
  'interventions',
  'main_oeuvre',
  'materiel_pannes',
  'meteo',
  'observations',
  'autres',
]);

function normalizeAudioMimeType(raw?: string): string {
  const base = String(raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/aac' ||
    base === 'audio/ogg' ||
    base === 'audio/wav' ||
    base === 'audio/mpeg' ||
    base === 'audio/mp3'
  ) {
    return base;
  }
  return 'audio/webm';
}

function buildUserFriendlyAiError(error: any): { error: string; isRetryable: boolean; statusCode: number } {
  const rawMsg = String(error?.message || error || '');
  if (
    rawMsg.includes('503') ||
    rawMsg.includes('high demand') ||
    rawMsg.includes('UNAVAILABLE') ||
    rawMsg.includes('Spikes in demand')
  ) {
    return {
      error: 'خوادم الذكاء الاصطناعي تشهد ضغطاً مؤقتاً الآن. يرجى الضغط على "إعادة المحاولة الآن" ⚡',
      isRetryable: true,
      statusCode: 503,
    };
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      error: 'تم بلوغ حد الطلبات السريعة مؤقتاً. انتظر ثوانٍ قليلة ثم أعد المحاولة.',
      isRetryable: true,
      statusCode: 429,
    };
  }
  if (rawMsg.includes('TIMEOUT') || rawMsg.includes('AbortError') || rawMsg.includes('ETIMEDOUT')) {
    return {
      error: 'استغرقت المعالجة وقتاً أطول من المتوقع. يرجى المحاولة مرة أخرى.',
      isRetryable: true,
      statusCode: 504,
    };
  }
  if (rawMsg.includes('API_KEY') || rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED')) {
    return {
      error: 'تعذر التحقق من صلاحية خدمة الذكاء الاصطناعي على الخادم.',
      isRetryable: false,
      statusCode: 500,
    };
  }
  return {
    error: 'تعذر إتمام المعالجة بالذكاء الاصطناعي حالياً. يرجى المحاولة مرة أخرى.',
    isRetryable: true,
    statusCode: 500,
  };
}

/**
 * Transcribes voice audio (Algerian Darja, Arabic, French) and/or formats raw field notes
 * into structured Arabic & French Journal de Chantier drafts without hallucinating any missing facts.
 */
app.post('/api/gemini/journal-process', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: 'مفتاح GEMINI_API_KEY غير مهيأ على الخادم.',
      });
    }

    const { audioBase64, audioMimeType, rawText, worksiteName, targetDate, targetTime } = req.body || {};

    let workingTranscript = typeof rawText === 'string' ? rawText.trim() : '';

    // Step 1: Transcribe audio if provided
    if (typeof audioBase64 === 'string' && audioBase64.trim().length > 0) {
      const cleanAudioB64 = audioBase64.includes(';base64,')
        ? audioBase64.split(';base64,')[1].replace(/\s+/g, '')
        : audioBase64.replace(/\s+/g, '');
      const cleanMime = normalizeAudioMimeType(audioMimeType);

      const transcribeModels = ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let transcribedText = '';
      let transcribeErr: any = null;

      for (const modelName of transcribeModels) {
        const cooldown = modelCooldownUntil.get(modelName) || 0;
        if (cooldown > Date.now() && modelName !== transcribeModels[transcribeModels.length - 1]) {
          continue;
        }
        const abortCtrl = new AbortController();
        const timer = setTimeout(() => abortCtrl.abort(), 20_000);
        try {
          const resp = await getAiClient().models.generateContent({
            model: modelName,
            contents: [
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: cleanAudioB64,
                },
              },
              {
                text:
                  'قم بتفريغ هذا التسجيل الصوتي حرفياً وبأعلى دقة. المتحدث قد يتكلم بالدارجة الجزائرية أو العربية الفصحى أو الفرنسية أو مزيجاً بينها حول أشغال ورشة بناء وألياف بصرية (مثل: حفر، قناوة، كابل، سُوداج، لاصودور، أونبان، PBO، L2T، فرونشيز، أمطار...). احتفظ بجميع الأرقام والساعات والأسماء كما نطقها المتحدث دون أي إضافة أو تخمين. أعد نص التفريغ فقط.',
              },
            ],
            config: {
              abortSignal: abortCtrl.signal,
              ...(modelName !== 'gemini-3.5-transcribe'
                ? { thinkingConfig: { thinkingLevel: modelName === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL } }
                : {}),
            },
          });
          const candidate = (resp.text || '').trim();
          if (candidate) {
            transcribedText = candidate;
            break;
          }
        } catch (err: any) {
          transcribeErr = err;
          const msg = String(err?.message || err);
          if (msg.includes('429') || msg.includes('503') || msg.includes('UNAVAILABLE')) {
            modelCooldownUntil.set(modelName, Date.now() + 45_000);
          }
        } finally {
          clearTimeout(timer);
        }
      }

      if (!transcribedText) {
        throw transcribeErr || new Error('تعذر تفريغ التسجيل الصوتي. حاول التسجيل بصوت أوضح.');
      }

      workingTranscript = workingTranscript
        ? `${workingTranscript}\n${transcribedText}`
        : transcribedText;
    }

    if (!workingTranscript) {
      return res.status(400).json({
        success: false,
        error: 'يرجى إدخال وصف الحدث أو تسجيل مقطع صوتي أولاً.',
      });
    }

    // Step 2: Structure & draft into professional Arabic & French Journal de Chantier JSON
    const systemInstruction = `أنت مساعد هندسي وإداري محترف متخصص في تحرير "دفتر يومية الورشة" (Journal de Chantier) لمشاريع شبكات الألياف البصرية والأشغال العمومية في الجزائر (MKFIBER).

قواعد صارمة لا تقبل الاستثناء:
1. افهم ما كتبه أو قاله المستخدم بدقة دون تغيير المعنى أو الوقائع.
2. صحح الأخطاء الإملائية واللغوية فقط، وحول الكلام العامي/الدارجة الجزائرية إلى صياغة مهنية واضحة.
3. ممنوع منعاً باتاً اختراع أي معلومة لم يذكرها المستخدم (لا تخترع أرقام أمتار، لا تخترع ساعات، لا تخترع أسماء عمال أو أسباب توقف غير مذكورة).
4. إذا كانت معلومات جوهرية ناقصة أو غير واضحة (مثلاً: ذكر المستخدم توقف الأشغال دون ذكر السبب أو التوقيت، أو ذكر حدثاً مبهماً جداً)، ضع clarificationNeeded: true واكتب أسئلة قصيرة وواضحة في clarificationQuestions لطلب التوضيح من المستخدم بدلاً من التخمين.
5. اختر أنسب تصنيف من القائمة الحصرية لـ eventType:
   - "travaux_realises": الأشغال المنجزة (Travaux réalisés)
   - "travaux_arretes": الأشغال المتوقفة (Travaux arrêtés)
   - "difficultes": العراقيل والمشاكل (Difficultés et obstacles)
   - "reunions": الاجتماعات (Réunions)
   - "instructions": التعليمات (Instructions)
   - "interventions": تدخلات المصالح الخارجية (Interventions)
   - "main_oeuvre": العمال والحضور (Main-d'œuvre)
   - "materiel_pannes": المعدات والأعطال (Matériel et pannes)
   - "meteo": الظروف الجوية (Conditions météorologiques)
   - "observations": ملاحظات عامة (Observations)
   - "autres": أحداث أخرى (Autres)
6. أنتج دائماً صياغتين متطابقتين في الوقائع والأرقام:
   - arabicProfessional: فقرة مهنية منظمة باللغة العربية.
   - frenchProfessional: فقرة مهنية منظمة باللغة الفرنسية (style Journal de Chantier BTP/Fibre Optique).
7. أعد JSON صالحاً فقط مطابقاً للبنية المطلوبة.`;

    const promptText = `الورشة: ${worksiteName || 'ورشة العمل'}
التاريخ المسجل: ${targetDate || 'غير محدد'} | الساعة الحالية: ${targetTime || 'غير محدد'}
النص الأصلي من المستخدم (صوتي مفرّغ أو كتابة يدوية):
"""
${workingTranscript}
"""

أعد كائن JSON يحتوي على المفاتيح التالية فقط:
{
  "transcript": "النص المفرغ أو المنقح محافظاً على كل تفاصيل المستخدم",
  "title": "عنوان مهني مختصر وواضح للحدث بالعربية",
  "eventType": "أحد القيم الإحدى عشرة المسموح بها فقط",
  "summary": "ملخص قصير من جملة أو جملتين لبطاقة الجدول الزمني",
  "arabicProfessional": "تقرير الحدث بصياغة عربية مهنية منظمة بدقة",
  "frenchProfessional": "Rapport professionnel rédigé en français (Journal de Chantier) reprenant exactement les mêmes faits",
  "suggestedObservations": "ملاحظات تنظيمية إضافية إن كانت مستنتجة مباشرة من النص وإلا سلسلة فارغة",
  "clarificationNeeded": false,
  "clarificationQuestions": []
}`;

    const formatModels: { name: string; thinkingLevel: ThinkingLevel; timeoutMs: number }[] = [
      { name: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 18_000 },
      { name: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 16_000 },
    ];

    let parsedResult: Record<string, any> | null = null;
    let lastErr: any = null;

    for (const candidate of formatModels) {
      const abortCtrl = new AbortController();
      const timer = setTimeout(() => abortCtrl.abort(), candidate.timeoutMs);
      try {
        const resp = await getAiClient().models.generateContent({
          model: candidate.name,
          contents: [{ text: promptText }],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            abortSignal: abortCtrl.signal,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          },
        });
        const parsed = parseJsonResponse(resp.text || '');
        if (parsed) {
          parsedResult = parsed;
          break;
        }
      } catch (err: any) {
        lastErr = err;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!parsedResult) {
      throw lastErr || new Error('INVALID_JSON_OUTPUT');
    }

    const safeEventType = VALID_JOURNAL_EVENT_TYPES.has(String(parsedResult.eventType))
      ? String(parsedResult.eventType)
      : 'observations';

    const questions = Array.isArray(parsedResult.clarificationQuestions)
      ? parsedResult.clarificationQuestions.map((q: any) => String(q || '').trim()).filter(Boolean).slice(0, 5)
      : [];

    res.json({
      success: true,
      data: {
        transcript: cleanStringField(parsedResult.transcript) || workingTranscript,
        title: cleanStringField(parsedResult.title) || 'تسجيل ميداني في الورشة',
        eventType: safeEventType,
        summary: cleanStringField(parsedResult.summary) || workingTranscript.slice(0, 140),
        arabicProfessional: cleanStringField(parsedResult.arabicProfessional) || workingTranscript,
        frenchProfessional: cleanStringField(parsedResult.frenchProfessional) || workingTranscript,
        suggestedObservations: cleanStringField(parsedResult.suggestedObservations) || '',
        clarificationNeeded: Boolean(parsedResult.clarificationNeeded) && questions.length > 0,
        clarificationQuestions: questions,
      },
    });
  } catch (error: any) {
    console.error('Gemini journal-process error:', error);
    const friendly = buildUserFriendlyAiError(error);
    res.status(friendly.statusCode).json({
      success: false,
      isRetryable: friendly.isRetryable,
      error: friendly.error,
    });
  }
});

/**
 * Answers user questions strictly from the selected worksite's saved Journal de Chantier entries.
 */
app.post('/api/gemini/journal-ask', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        success: false,
        error: 'مفتاح GEMINI_API_KEY غير مهيأ على الخادم.',
      });
    }

    const { question, worksiteName, worksiteMeta, entries } = req.body || {};
    const cleanQuestion = typeof question === 'string' ? question.trim() : '';
    if (!cleanQuestion) {
      return res.status(400).json({
        success: false,
        error: 'يرجى كتابة سؤالك أولاً.',
      });
    }

    const safeEntries = Array.isArray(entries)
      ? [...entries]
          .sort((a: any, b: any) => {
            const dCmp = String(a?.date || '').localeCompare(String(b?.date || ''));
            if (dCmp !== 0) return dCmp;
            return String(a?.time || '00:00').localeCompare(String(b?.time || '00:00'));
          })
          .slice(0, 600)
      : [];

    if (safeEntries.length === 0) {
      return res.json({
        success: true,
        data: {
          answer: `لا توجد أي تسجيلات محفوظة بعد في دفتر يومية الورشة "${worksiteName || ''}" للإجابة على هذا السؤال.`,
          referencedEntryIds: [],
        },
      });
    }

    const useCompactFormat = safeEntries.length > 220;
    const compactJournalContext = safeEntries.map((e: any) => ({
      id: String(e.id || ''),
      ...(e.dayNumber !== undefined && e.dayNumber !== null ? { dayNumber: Number(e.dayNumber) } : {}),
      date: String(e.date || ''),
      time: String(e.time || ''),
      eventType: String(e.eventType || ''),
      title: String(e.title || ''),
      summary: String(e.summary || ''),
      ...(useCompactFormat
        ? { text: String(e.arabicText || e.description || e.summary || '').slice(0, 260) }
        : {
            arabicText: String(e.arabicText || e.description || ''),
            frenchText: String(e.frenchText || ''),
            observations: String(e.observations || ''),
          }),
      attachmentsCount: Number(e.attachmentsCount || 0),
    }));

    const systemInstruction = `أنت محلل ذكي لدفتر يومية الورشة (Journal de Chantier) في تطبيق MKFIBER، ولديك السجل الزمني الكامل للمشروع من اليوم الأول إلى آخر يوم مسجل.
قاعدة ذهبية: اعتمد حصرياً وفقط على سجلات دفتر اليومية وبيانات المشروع المرفقة لهذه الورشة المحددة.
- ممنوع تماماً اختراع أي أحداث أو تواريخ أو أرقام غير موجودة في السجلات المرفقة.
- السجلات مرتبة زمنياً من أقدم يوم (اليوم الأول) إلى أحدث يوم؛ استعمل حقل dayNumber والتواريخ الدقيقة عند سرد التسلسل الزمني أو ملخص المشروع من البداية أو أحداث اليوم الأول أو حصر العراقيل والتوقفات أو استخراج التقرير الشامل.
- إذا لم تجد معلومة تجيب عن السؤال داخل السجلات المرفقة، قل بوضوح إنها غير مسجلة في دفتر هذه الورشة.
- أعد JSON فقط بالشكل:
{
  "answer": "إجابة منظمة وواضحة ومباشرة تعتمد فقط على السجلات مع التواريخ والساعات والترتيب الزمني",
  "referencedEntryIds": ["قائمة بمعرفات id للتسجيلات التي استندت إليها الإجابة فقط"]
}`;

    const metaBlock = worksiteMeta && typeof worksiteMeta === 'object'
      ? `\nبيانات دورة حياة الورشة:\n${JSON.stringify(worksiteMeta)}\n`
      : '';

    const promptText = `اسم الورشة المحددة: ${worksiteName || 'ورشة العمل'}${metaBlock}
سؤال المستخدم: ${cleanQuestion}

السجل الزمني الكامل لدفتر اليومية من البداية إلى النهاية (${compactJournalContext.length} تسجيل مرتبة من الأول إلى الأخير):
${JSON.stringify(compactJournalContext)}`;

    const askModels: { name: string; thinkingLevel: ThinkingLevel; timeoutMs: number }[] = [
      { name: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 25_000 },
      { name: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 20_000 },
    ];

    let parsedResult: Record<string, any> | null = null;
    let lastErr: any = null;

    for (const candidate of askModels) {
      const abortCtrl = new AbortController();
      const timer = setTimeout(() => abortCtrl.abort(), candidate.timeoutMs);
      try {
        const resp = await getAiClient().models.generateContent({
          model: candidate.name,
          contents: [{ text: promptText }],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            abortSignal: abortCtrl.signal,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          },
        });
        const parsed = parseJsonResponse(resp.text || '');
        if (parsed && typeof parsed.answer === 'string') {
          parsedResult = parsed;
          break;
        }
      } catch (err: any) {
        lastErr = err;
      } finally {
        clearTimeout(timer);
      }
    }

    if (!parsedResult) {
      throw lastErr || new Error('INVALID_JSON_OUTPUT');
    }

    const validIds = new Set(compactJournalContext.map((c) => c.id));
    const referencedEntryIds = Array.isArray(parsedResult.referencedEntryIds)
      ? parsedResult.referencedEntryIds.map((id: any) => String(id)).filter((id: string) => validIds.has(id))
      : [];

    res.json({
      success: true,
      data: {
        answer: parsedResult.answer.trim(),
        referencedEntryIds,
      },
    });
  } catch (error: any) {
    console.error('Gemini journal-ask error:', error);
    const friendly = buildUserFriendlyAiError(error);
    res.status(friendly.statusCode).json({
      success: false,
      isRetryable: friendly.isRetryable,
      error: friendly.error,
    });
  }
});

// Configure Vite in development or static serving in production
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MKFIBER server running on port ${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
