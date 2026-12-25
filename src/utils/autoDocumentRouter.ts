import {
  AppDatabase,
  AppFileRecord,
  FileCategory,
  ODSProject,
  ODSProjectAttachedDoc,
  ODSProjectType,
  Worksite,
} from '../types';
import { AIExtractedDocumentData, DocumentRole, FranchiseLineItem, PreparedFileResult } from './aiDocumentScanner';
import { formatDZD, getTodayDateString } from './formatters';
import {
  calculateDatePlusDays,
  calculateODSEndDate,
  calculateProjectStartDateFromReception,
  detectZoneFromTexts,
  findDuplicateODSProject,
  formatInstallationAbonnesTitle,
  getRecommendedODSStage,
  normalizeODSNumberKey,
  normalizeZoneName,
} from './odsHelpers';

export type ODSSlotField =
  | 'odsDocument'
  | 'bcDocument'
  | 'attachementDocument'
  | 'proformaDocument'
  | 'franchiseDocument'
  | 'finalInvoiceDocument'
  | 'paymentReceiptDocument'
  | 'retenueGarantieReceiptDoc';

export interface DocumentRoleMeta {
  role: DocumentRole;
  label: string;
  shortLabel: string;
  isODSRole: boolean;
  odsSlot?: ODSSlotField;
  odsSlotLabel?: string;
  archiveCategory: FileCategory;
  badgeClass: string;
  priority: number;
}

export const DOCUMENT_ROLE_META: Record<DocumentRole, DocumentRoleMeta> = {
  ods: {
    role: 'ods',
    label: 'أمر بداية الأشغال (ODS)',
    shortLabel: 'ODS',
    isODSRole: true,
    odsSlot: 'odsDocument',
    odsSlotLabel: 'وثيقة الـ ODS (المرحلة 1)',
    archiveCategory: 'worksites',
    badgeClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/35',
    priority: 1,
  },
  bc: {
    role: 'bc',
    label: 'سند الطلب (Bon de Commande)',
    shortLabel: 'BC',
    isODSRole: true,
    odsSlot: 'bcDocument',
    odsSlotLabel: 'وثيقة سند الطلب BC (المرحلة 1)',
    archiveCategory: 'contracts',
    badgeClass: 'bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/35',
    priority: 2,
  },
  attachement: {
    role: 'attachement',
    label: 'محضر الأشغال المنجزة (Attachement)',
    shortLabel: 'Attachement',
    isODSRole: true,
    odsSlot: 'attachementDocument',
    odsSlotLabel: 'وثيقة الأتشمون (المرحلة 2)',
    archiveCategory: 'worksites',
    badgeClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/35',
    priority: 3,
  },
  proforma: {
    role: 'proforma',
    label: 'فاتورة شكلية (Proforma HT)',
    shortLabel: 'Proforma',
    isODSRole: true,
    odsSlot: 'proformaDocument',
    odsSlotLabel: 'وثيقة الفاتورة الشكلية (المرحلة 2)',
    archiveCategory: 'invoices',
    badgeClass: 'bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-500/35',
    priority: 4,
  },
  franchise: {
    role: 'franchise',
    label: 'مقرر / رخصة الفرونشيز (Franchise)',
    shortLabel: 'Franchise',
    isODSRole: true,
    odsSlot: 'franchiseDocument',
    odsSlotLabel: 'وثيقة الفرونشيز (المرحلة 3)',
    archiveCategory: 'administrative',
    badgeClass: 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/35',
    priority: 5,
  },
  final_invoice: {
    role: 'final_invoice',
    label: 'الفاتورة النهائية (Facture Définitive HT)',
    shortLabel: 'فاتورة نهائية',
    isODSRole: true,
    odsSlot: 'finalInvoiceDocument',
    odsSlotLabel: 'وثيقة الفاتورة النهائية (المرحلة 4)',
    archiveCategory: 'invoices',
    badgeClass: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/35',
    priority: 6,
  },
  payment_receipt: {
    role: 'payment_receipt',
    label: 'وصل دفع / إشعار تحويل مشروع',
    shortLabel: 'وصل دفع',
    isODSRole: true,
    odsSlot: 'paymentReceiptDocument',
    odsSlotLabel: 'وثيقة وصل التحصيل (المرحلة 5)',
    archiveCategory: 'invoices',
    badgeClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35',
    priority: 7,
  },
  retenue_receipt: {
    role: 'retenue_receipt',
    label: 'وصل استرداد ضمان 5% (Retenue)',
    shortLabel: 'استرداد 5%',
    isODSRole: true,
    odsSlot: 'retenueGarantieReceiptDoc',
    odsSlotLabel: 'وثيقة استرداد الضمان 5% (المرحلة 6)',
    archiveCategory: 'invoices',
    badgeClass: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/35',
    priority: 8,
  },
  general_contract: {
    role: 'general_contract',
    label: 'أرشيف عام: عقد / اتفاقية',
    shortLabel: 'عقد عام',
    isODSRole: false,
    archiveCategory: 'contracts',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    priority: 9,
  },
  general_invoice: {
    role: 'general_invoice',
    label: 'أرشيف عام: فاتورة مشتريات / مورد',
    shortLabel: 'فاتورة عامة',
    isODSRole: false,
    archiveCategory: 'invoices',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    priority: 9,
  },
  general_admin: {
    role: 'general_admin',
    label: 'أرشيف عام: وثيقة إدارية / مخطط',
    shortLabel: 'وثيقة إدارية',
    isODSRole: false,
    archiveCategory: 'administrative',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    priority: 9,
  },
  other: {
    role: 'other',
    label: 'أرشيف عام: ملف آخر',
    shortLabel: 'ملف آخر',
    isODSRole: false,
    archiveCategory: 'other',
    badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700',
    priority: 10,
  },
};

export const ALL_DOCUMENT_ROLES: DocumentRole[] = [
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
];

/**
 * Normalizes reference numbers (BC, Invoice, Franchise, etc.) for reliable matching.
 */
export function normalizeRefKey(value?: string): string {
  if (!value) return '';
  return value
    .trim()
    .toLowerCase()
    .replace(/^(?:ods|bc|bon\s*de\s*commande|fac|facture|pf|proforma|att|franchise|n°|no|num|رقم|#|\s|:|\.)+/gi, '')
    .replace(/[\s\-_/\\.]+/g, '');
}

const GENERIC_TOKENS = new Set([
  'travaux',
  'projet',
  'realisation',
  'réalisation',
  'ods',
  'odn',
  'ftth',
  'algerie',
  'algérie',
  'telecom',
  'télécom',
  'canalisation',
  'extension',
  'reseau',
  'réseau',
  'fibre',
  'optique',
  'abonnes',
  'abonnés',
  'installation',
  'facture',
  'proforma',
  'definitive',
  'définitive',
  'attachement',
  'franchise',
  'commande',
  'pour',
  'dans',
  'avec',
  'les',
  'des',
  'une',
  'أشغال',
  'مشروع',
  'إنجاز',
  'تمديد',
  'ربط',
  'اتصالات',
  'الجزائر',
  'الألياف',
  'البصرية',
  'شبكة',
  'فاتورة',
  'ورشة',
]);

function extractDistinctiveTokens(text?: string): string[] {
  if (!text) return [];
  const cleaned = text
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim();
  if (!cleaned) return [];
  return Array.from(
    new Set(
      cleaned
        .split(/\s+/)
        .filter((tok) => tok.length >= 2 && !GENERIC_TOKENS.has(tok))
    )
  );
}

function normalizePhrase(text?: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

/**
 * Resolves the effective document role from AI classification + smart field/filename fallbacks.
 */
export function detectEffectiveRole(
  extracted: AIExtractedDocumentData,
  fileName?: string
): DocumentRole {
  const aiRole = extracted.documentRole;
  if (aiRole && aiRole in DOCUMENT_ROLE_META && aiRole !== 'other') {
    return aiRole;
  }

  const lowerName = (fileName || '').toLowerCase();
  const titleHint = `${extracted.documentTitle || ''} ${extracted.summary || ''} ${extracted.notes || ''}`.toLowerCase();

  if (extracted.retenueRecoveredDate || /retenue|garantie|mainlev|استرداد\s*الضمان|5%/.test(`${lowerName} ${titleHint}`)) {
    return 'retenue_receipt';
  }
  if (extracted.finalInvoiceNumber || extracted.finalInvoiceAmount || /definitiv|نهائية/.test(`${lowerName} ${titleHint}`)) {
    return 'final_invoice';
  }
  if (extracted.proformaNumber || extracted.proformaAmount || /proforma|شكلية|بروفورما/.test(`${lowerName} ${titleHint}`)) {
    return 'proforma';
  }
  if (extracted.franchiseNumber || extracted.franchiseDate || (extracted.franchiseItems && extracted.franchiseItems.length > 0) || /franchise|فرونشيز|فرنشيز/.test(`${lowerName} ${titleHint}`)) {
    return 'franchise';
  }
  if (extracted.attachementNumber || extracted.attachementDate || /attachement|اتشمون|أتشمون/.test(`${lowerName} ${titleHint}`)) {
    return 'attachement';
  }
  if ((extracted.odsNumber && (extracted.receptionDate || extracted.odsDate || extracted.durationDays)) || /\bods\b|ordre\s*de\s*service|بداية\s*الأشغال/.test(`${lowerName} ${titleHint}`)) {
    return 'ods';
  }
  if (extracted.bcNumber || /\bbc\b|bon\s*de\s*commande|سند\s*الطلب/.test(`${lowerName} ${titleHint}`)) {
    return 'bc';
  }
  if (extracted.paymentDate || /virement|cheque|chèque|paiement|تحويل|دفع/.test(`${lowerName} ${titleHint}`)) {
    return 'payment_receipt';
  }

  if (extracted.category === 'contracts') return 'general_contract';
  if (extracted.category === 'invoices') return 'general_invoice';
  if (extracted.category === 'administrative') return 'general_admin';

  return 'other';
}

export type ODSExistenceStatus =
  | 'matched_existing_db'
  | 'matched_same_batch'
  | 'not_found_new_project'
  | 'matched_by_other_ref'
  | 'no_ods_number';

export interface ProjectMatchResult {
  project: ODSProject;
  matchReason: string;
  matchedBy: 'ods_number' | 'ht_amount' | 'other_ref';
}

export interface MatchedProjectTarget {
  projectId: string;
  projectTitle: string;
  odsNumber: string;
  matchedHT?: number;
  matchReason: string;
  willReplaceExistingDoc: boolean;
  isVirtualBatchProject: boolean;
}

/**
 * Resolves the effective ODS number from user override, extracted field, or explicit ODS tag in referenceNumber.
 */
export function resolveEffectiveODSNumber(
  extracted: AIExtractedDocumentData,
  overrideOdsNumber?: string
): string {
  if (overrideOdsNumber !== undefined) {
    return overrideOdsNumber.trim();
  }
  if (extracted.odsNumber && extracted.odsNumber.trim()) {
    return extracted.odsNumber.trim();
  }
  const ref = extracted.referenceNumber?.trim();
  if (ref) {
    const explicitOdsMatch = ref.match(/(?:ods|ordre\s*de\s*service)\s*(?:n°|num|no|:|-|#)?\s*([a-z0-9/\-٠-٩]+)/i);
    if (explicitOdsMatch?.[1]) {
      return explicitOdsMatch[1].trim();
    }
    if (extracted.documentRole === 'ods') {
      return ref;
    }
  }
  return '';
}

/**
 * Checks strictly whether a given ODS number already exists in the provided ODS projects list.
 */
export function findProjectByODSNumber(
  odsNumber: string | undefined,
  projects: ODSProject[],
  worksites: Worksite[]
): ODSProject | undefined {
  const odsKey = normalizeODSNumberKey(odsNumber);
  if (!odsKey || odsKey.startsWith('auto')) return undefined;

  const directMatch = projects.find((p) => {
    const pKey = normalizeODSNumberKey(p.odsNumber);
    return pKey && pKey === odsKey;
  });
  if (directMatch) return directMatch;

  // Secondary check: worksite code match ONLY when the linked project has no real ODS or uses AUTO-* placeholder
  return projects.find((p) => {
    const ws = worksites.find((w) => w.id === p.worksiteId);
    if (!ws?.code) return false;
    const isRealProjectOds = p.odsNumber && !/^(?:AUTO|BC|PF|FAC)-/i.test(p.odsNumber);
    if (isRealProjectOds) return false;
    return normalizeODSNumberKey(ws.code) === odsKey;
  });
}

/**
 * Matches extracted AI fields against existing (or batch-created) ODS projects.
 */
export function matchODSProjectForExtraction(
  extracted: AIExtractedDocumentData,
  projects: ODSProject[],
  worksites: Worksite[],
  overrideOdsNumber?: string
): ProjectMatchResult | null {
  if (!projects || projects.length === 0) return null;

  // 1. Primary strict check by ODS Number
  const effectiveOds = resolveEffectiveODSNumber(extracted, overrideOdsNumber);
  const odsKey = normalizeODSNumberKey(effectiveOds);
  if (odsKey && !odsKey.startsWith('auto')) {
    const found = findProjectByODSNumber(effectiveOds, projects, worksites);
    if (found) {
      return {
        project: found,
        matchReason: `التحقق برقم ODS (${found.odsNumber}): موجود مسبقاً ✓`,
        matchedBy: 'ods_number',
      };
    }
    // Crucial: when the document carries an explicit ODS number that does NOT exist,
    // NEVER fall back to BC/Objet text similarity and attach it to a different ODS project!
    return null;
  }

  // 2. Fallback when no ODS number was printed on the document: Exact BC Number match
  const bcKey = normalizeRefKey(extracted.bcNumber);
  if (bcKey && bcKey.length >= 2) {
    const found = projects.find((p) => {
      const pBcKey = normalizeRefKey(p.bcNumber);
      return pBcKey && pBcKey === bcKey;
    });
    if (found) {
      return {
        project: found,
        matchReason: `تطابق رقم سند الطلب BC (${found.bcNumber})`,
        matchedBy: 'other_ref',
      };
    }
  }

  // 3. Exact Proforma / Final Invoice / Franchise / Generic Reference match
  const proKey = normalizeRefKey(extracted.proformaNumber);
  if (proKey && proKey.length >= 2) {
    const found = projects.find((p) => normalizeRefKey(p.proformaNumber) === proKey);
    if (found) {
      return {
        project: found,
        matchReason: `تطابق رقم البروفورما (${found.proformaNumber})`,
        matchedBy: 'other_ref',
      };
    }
  }

  const finalKey = normalizeRefKey(extracted.finalInvoiceNumber);
  if (finalKey && finalKey.length >= 2) {
    const found = projects.find((p) => normalizeRefKey(p.finalInvoiceNumber) === finalKey);
    if (found) {
      return {
        project: found,
        matchReason: `تطابق رقم الفاتورة النهائية (${found.finalInvoiceNumber})`,
        matchedBy: 'other_ref',
      };
    }
  }

  const franKey = normalizeRefKey(extracted.franchiseNumber);
  if (franKey && franKey.length >= 2) {
    const found = projects.find((p) => normalizeRefKey(p.franchiseNumber) === franKey);
    if (found) {
      return {
        project: found,
        matchReason: `تطابق رقم الفرونشيز (${found.franchiseNumber})`,
        matchedBy: 'other_ref',
      };
    }
  }

  const genericRefKey = normalizeRefKey(extracted.referenceNumber);
  if (genericRefKey && genericRefKey.length >= 3) {
    const found = projects.find(
      (p) =>
        normalizeODSNumberKey(p.odsNumber) === normalizeODSNumberKey(extracted.referenceNumber) ||
        normalizeRefKey(p.bcNumber) === genericRefKey ||
        normalizeRefKey(p.finalInvoiceNumber) === genericRefKey ||
        normalizeRefKey(p.proformaNumber) === genericRefKey
    );
    if (found) {
      return {
        project: found,
        matchReason: `تطابق الرقم المرجعي (${extracted.referenceNumber})`,
        matchedBy: 'other_ref',
      };
    }
  }

  // 4. High-confidence Title / Objet / Worksite match
  const candidateTexts = [
    extracted.objet,
    extracted.title,
    extracted.detectedWorksiteName,
  ].filter((t): t is string => Boolean(t && t.trim()));

  for (const cand of candidateTexts) {
    const candPhrase = normalizePhrase(cand);
    const candTokens = extractDistinctiveTokens(cand);

    if (candPhrase.length >= 6) {
      const exactTitle = projects.find((p) => {
        const ws = worksites.find((w) => w.id === p.worksiteId);
        return (
          normalizePhrase(p.title) === candPhrase ||
          (ws ? normalizePhrase(ws.name) === candPhrase : false)
        );
      });
      if (exactTitle) {
        return {
          project: exactTitle,
          matchReason: `تطابق اسم المشروع (${exactTitle.title})`,
          matchedBy: 'other_ref',
        };
      }
    }

    if (candTokens.length >= 2) {
      let bestProject: ODSProject | null = null;
      let bestScore = 0;

      for (const p of projects) {
        const ws = worksites.find((w) => w.id === p.worksiteId);
        const pTokens = new Set([
          ...extractDistinctiveTokens(p.title),
          ...extractDistinctiveTokens(p.location),
          ...(ws ? extractDistinctiveTokens(ws.name) : []),
        ]);
        if (pTokens.size === 0) continue;

        let shared = 0;
        for (const t of candTokens) {
          if (pTokens.has(t)) shared++;
        }

        const overlapRatio = shared / Math.min(candTokens.length, pTokens.size);
        if (shared >= 2 && overlapRatio >= 0.7 && shared > bestScore) {
          bestScore = shared;
          bestProject = p;
        }
      }

      if (bestProject) {
        return {
          project: bestProject,
          matchReason: `تطابق موضوع المشروع والورشة (${bestProject.title})`,
          matchedBy: 'other_ref',
        };
      }
    }
  }

  // 5. HT Amount match (especially for Franchise documents that lack ODS numbers)
  const shouldMatchByHT =
    extracted.documentRole === 'franchise' ||
    !effectiveOds ||
    Boolean(extracted.franchiseItems && extracted.franchiseItems.length > 0);
  if (shouldMatchByHT) {
    const candidateHT =
      Number(extracted.proformaAmount ?? extracted.amount ?? extracted.franchiseItems?.[0]?.amountHT) || 0;
    if (candidateHT > 0) {
      const htMatch = findProjectByHTAmount(candidateHT, projects, worksites, {
        invoiceNumber: extracted.proformaNumber || extracted.finalInvoiceNumber || extracted.franchiseItems?.[0]?.invoiceNumber,
        bcNumber: extracted.bcNumber || extracted.franchiseItems?.[0]?.bcNumber,
        locationHint: extracted.location,
        labelHint: `${extracted.objet || ''} ${extracted.title || ''} ${extracted.franchiseItems?.[0]?.label || ''}`,
      });
      if (htMatch) {
        return {
          project: htMatch.project,
          matchReason: `تطابق السعر HT (${formatDZD(candidateHT)} — ODS ${htMatch.project.odsNumber})`,
          matchedBy: 'ht_amount',
        };
      }
    }
  }

  return null;
}

/**
 * Finds the best ODS project matching a given Montant HT (preferring Proforma HT and waiting projects).
 */
export function findProjectByHTAmount(
  targetHT: number,
  projects: ODSProject[],
  worksites: Worksite[],
  hints?: {
    invoiceNumber?: string;
    bcNumber?: string;
    locationHint?: string;
    labelHint?: string;
    excludeProjectIds?: Set<string>;
  }
): { project: ODSProject; matchedHT: number; sourceField: 'proformaAmount' | 'finalInvoiceAmount'; exact: boolean } | null {
  const cleanTarget = Math.round(Number(targetHT) * 100) / 100;
  if (!Number.isFinite(cleanTarget) || cleanTarget <= 0 || projects.length === 0) {
    return null;
  }

  const hintZone = normalizeZoneName(hints?.locationHint || hints?.labelHint);
  const hintTokens = extractDistinctiveTokens(hints?.labelHint);
  const invKey = normalizeRefKey(hints?.invoiceNumber);
  const bcKey = normalizeRefKey(hints?.bcNumber);

  interface ScoredCandidate {
    project: ODSProject;
    matchedHT: number;
    sourceField: 'proformaAmount' | 'finalInvoiceAmount';
    exact: boolean;
    score: number;
  }

  const evaluatePool = (pool: ODSProject[]): ScoredCandidate | null => {
    const scored: ScoredCandidate[] = [];

    for (const p of pool) {
      const checks: Array<{ field: 'proformaAmount' | 'finalInvoiceAmount'; val: number; baseWeight: number }> = [];
      const pfAmt = Number(p.proformaAmount) || 0;
      const finAmt = Number(p.finalInvoiceAmount) || 0;
      if (pfAmt > 0) checks.push({ field: 'proformaAmount', val: pfAmt, baseWeight: 20 });
      if (finAmt > 0) checks.push({ field: 'finalInvoiceAmount', val: finAmt, baseWeight: 10 });

      for (const chk of checks) {
        const diff = Math.abs(chk.val - cleanTarget);
        if (diff > 1.0) continue;

        const exact = diff <= 0.05;
        let score = (exact ? 100 : 40) + chk.baseWeight;

        // Strongly prefer projects that have not received their Franchise yet
        if (!p.franchiseDocument && p.franchiseStatus !== 'received') {
          score += 50;
        }
        if (p.currentStage === 'waiting_franchise') {
          score += 35;
        }

        if (
          invKey &&
          (normalizeRefKey(p.proformaNumber) === invKey ||
            normalizeRefKey(p.finalInvoiceNumber) === invKey)
        ) {
          score += 65;
        }
        if (bcKey && normalizeRefKey(p.bcNumber) === bcKey) {
          score += 65;
        }

        const ws = worksites.find((w) => w.id === p.worksiteId);
        if (hintZone && (normalizeZoneName(p.location) === hintZone || normalizeZoneName(ws?.location) === hintZone)) {
          score += 25;
        }
        if (hintTokens.length > 0) {
          const pTokens = new Set([
            ...extractDistinctiveTokens(p.title),
            ...extractDistinctiveTokens(p.location),
            ...(ws ? extractDistinctiveTokens(ws.name) : []),
          ]);
          for (const t of hintTokens) {
            if (pTokens.has(t)) score += 8;
          }
        }

        scored.push({
          project: p,
          matchedHT: chk.val,
          sourceField: chk.field,
          exact,
          score,
        });
      }
    }

    if (scored.length === 0) return null;
    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.project.createdAt || '').localeCompare(a.project.createdAt || '');
    });
    return scored[0];
  };

  if (hints?.excludeProjectIds && hints.excludeProjectIds.size > 0) {
    const unclaimed = projects.filter((p) => !hints.excludeProjectIds!.has(p.id));
    const res = evaluatePool(unclaimed);
    if (res) return res;
  }

  return evaluatePool(projects);
}

/**
 * Resolves ALL ODS projects referenced inside a single Franchise document (via ODS, invoice/BC ref, or Montant HT).
 * Supports multi-invoice Franchises by returning every matched project so a copy is sent to all of them.
 */
function resolveFranchiseMultiMatches(
  extracted: AIExtractedDocumentData,
  workingProjects: ODSProject[],
  workingWorksites: Worksite[],
  effectiveOds: string,
  slot: ODSSlotField,
  virtualProjectIds: Set<string>,
  existingProjectIds: Set<string>
): MatchedProjectTarget[] {
  const candidates: FranchiseLineItem[] = [];

  if (extracted.franchiseItems && extracted.franchiseItems.length > 0) {
    for (const item of extracted.franchiseItems) {
      if (
        (item.amountHT && item.amountHT > 0) ||
        item.invoiceNumber ||
        item.bcNumber ||
        item.odsNumber
      ) {
        candidates.push(item);
      }
    }
  }

  const singleHT = Number(extracted.proformaAmount ?? extracted.amount) || 0;
  if (candidates.length === 0 && (singleHT > 0 || effectiveOds || extracted.bcNumber || extracted.proformaNumber || extracted.finalInvoiceNumber)) {
    candidates.push({
      amountHT: singleHT,
      invoiceNumber: extracted.proformaNumber || extracted.finalInvoiceNumber,
      bcNumber: extracted.bcNumber,
      odsNumber: effectiveOds || undefined,
      label: extracted.objet || extracted.title,
    });
  }

  const matchedTargets: MatchedProjectTarget[] = [];
  const claimedIds = new Set<string>();

  const addMatch = (
    proj: ODSProject,
    reason: string,
    matchedHT?: number
  ) => {
    if (claimedIds.has(proj.id)) return;
    claimedIds.add(proj.id);
    const isBatchVirtual = virtualProjectIds.has(proj.id) && !existingProjectIds.has(proj.id);
    matchedTargets.push({
      projectId: proj.id,
      projectTitle: proj.title,
      odsNumber: proj.odsNumber,
      matchedHT,
      matchReason: isBatchVirtual ? `${reason} (مشروع جديد في هذه الدفعة)` : reason,
      willReplaceExistingDoc: Boolean(proj[slot]),
      isVirtualBatchProject: isBatchVirtual,
    });
  };

  for (const line of candidates) {
    const lineOds = (line.odsNumber || effectiveOds || '').trim();
    if (lineOds && normalizeODSNumberKey(lineOds) && !normalizeODSNumberKey(lineOds).startsWith('auto')) {
      const byOds = findProjectByODSNumber(lineOds, workingProjects, workingWorksites);
      if (byOds && !claimedIds.has(byOds.id)) {
        addMatch(byOds, `التحقق برقم ODS (${byOds.odsNumber})`, line.amountHT || undefined);
        continue;
      }
    }

    const lineInvKey = normalizeRefKey(line.invoiceNumber);
    if (lineInvKey && lineInvKey.length >= 2) {
      const byInv = workingProjects.find(
        (p) =>
          !claimedIds.has(p.id) &&
          (normalizeRefKey(p.proformaNumber) === lineInvKey ||
            normalizeRefKey(p.finalInvoiceNumber) === lineInvKey)
      );
      if (byInv) {
        addMatch(byInv, `تطابق رقم الفاتورة (${line.invoiceNumber})`, line.amountHT || undefined);
        continue;
      }
    }

    const lineBcKey = normalizeRefKey(line.bcNumber);
    if (lineBcKey && lineBcKey.length >= 2) {
      const byBc = workingProjects.find(
        (p) => !claimedIds.has(p.id) && normalizeRefKey(p.bcNumber) === lineBcKey
      );
      if (byBc) {
        addMatch(byBc, `تطابق رقم BC (${line.bcNumber})`, line.amountHT || undefined);
        continue;
      }
    }

    if (line.amountHT > 0) {
      const byHT = findProjectByHTAmount(line.amountHT, workingProjects, workingWorksites, {
        invoiceNumber: line.invoiceNumber,
        bcNumber: line.bcNumber,
        locationHint: extracted.location,
        labelHint: line.label || extracted.objet || extracted.title,
        excludeProjectIds: claimedIds,
      });
      if (byHT && !claimedIds.has(byHT.project.id)) {
        addMatch(
          byHT.project,
          `تطابق السعر HT (${formatDZD(line.amountHT)} — ODS ${byHT.project.odsNumber})`,
          line.amountHT
        );
      }
    }
  }

  // Fallback: if extracted.franchiseItems didn't match anything, try single amount if not yet tried
  if (matchedTargets.length === 0 && singleHT > 0 && extracted.franchiseItems && extracted.franchiseItems.length > 0) {
    const byHT = findProjectByHTAmount(singleHT, workingProjects, workingWorksites, {
      invoiceNumber: extracted.proformaNumber || extracted.finalInvoiceNumber,
      bcNumber: extracted.bcNumber,
      locationHint: extracted.location,
      labelHint: extracted.objet || extracted.title,
    });
    if (byHT) {
      addMatch(
        byHT.project,
        `تطابق السعر HT (${formatDZD(singleHT)} — ODS ${byHT.project.odsNumber})`,
        singleHT
      );
    }
  }

  return matchedTargets;
}

/**
 * Matches a worksite for general archive files, prioritizing ODS number verification first.
 */
function matchWorksiteForGeneralDoc(
  extracted: AIExtractedDocumentData,
  worksites: Worksite[],
  projects: ODSProject[],
  fallbackWorksiteId?: string,
  effectiveOdsNumber?: string
): { worksiteId?: string; matchedOdsProject?: ODSProject } {
  const odsNum = effectiveOdsNumber || extracted.odsNumber;
  const odsKey = normalizeODSNumberKey(odsNum);
  if (odsKey && !odsKey.startsWith('auto')) {
    const byProject = findProjectByODSNumber(odsNum, projects, worksites);
    if (byProject) {
      return { worksiteId: byProject.worksiteId || fallbackWorksiteId, matchedOdsProject: byProject };
    }
    const byCode = worksites.find((w) => normalizeODSNumberKey(w.code) === odsKey);
    if (byCode) return { worksiteId: byCode.id };
  }

  const hintTexts = [extracted.detectedWorksiteName, extracted.objet, extracted.title, extracted.location].filter(
    (s): s is string => Boolean(s && s.trim())
  );

  for (const hint of hintTexts) {
    const hp = normalizePhrase(hint);
    if (hp.length >= 4) {
      const exactWs = worksites.find((w) => normalizePhrase(w.name) === hp);
      if (exactWs) return { worksiteId: exactWs.id };
    }
  }

  return {
    worksiteId: fallbackWorksiteId && fallbackWorksiteId !== 'all' ? fallbackWorksiteId : undefined,
  };
}

export interface BatchScanInputItem {
  id: string;
  prepared: PreparedFileResult;
  extracted: AIExtractedDocumentData;
  overrideRole?: DocumentRole;
  overrideOdsNumber?: string;
  overrideZone?: string;
  overrideTargetMode?: 'auto' | 'existing' | 'new_project' | 'archive';
  overrideProjectId?: string;
  overrideMultiProjectIds?: string[];
}

export interface RoutedPlanItem {
  id: string;
  prepared: PreparedFileResult;
  extracted: AIExtractedDocumentData;
  effectiveRole: DocumentRole;
  effectiveOdsNumber: string;
  effectiveZone: string;
  hasOverrideZone: boolean;
  inferredProjectType: ODSProjectType;
  odsCheckStatus: ODSExistenceStatus;
  roleMeta: DocumentRoleMeta;
  destinationType: 'existing_project' | 'new_project' | 'general_archive';
  targetProjectId?: string;
  targetProjectIds?: string[];
  matchedTargets?: MatchedProjectTarget[];
  targetProjectTitle: string;
  targetProjectOdsNumber?: string;
  targetSlot?: ODSSlotField;
  archiveCategory: FileCategory;
  targetWorksiteId?: string;
  matchReason: string;
  willReplaceExistingDoc: boolean;
  isVirtualBatchProject: boolean;
}

function buildUniqueAutoODSNumber(
  extracted: AIExtractedDocumentData,
  existingProjects: ODSProject[],
  batchCounter: number
): string {
  const rawOds = extracted.odsNumber?.trim();
  if (rawOds && !findDuplicateODSProject(existingProjects, rawOds)) {
    return rawOds;
  }

  const rawBc = extracted.bcNumber?.trim();
  if (rawBc && !findDuplicateODSProject(existingProjects, `BC-${rawBc}`)) {
    return `BC-${rawBc}`;
  }

  const rawPf = extracted.proformaNumber?.trim();
  if (rawPf && !findDuplicateODSProject(existingProjects, `PF-${rawPf}`)) {
    return `PF-${rawPf}`;
  }

  const rawFac = extracted.finalInvoiceNumber?.trim();
  if (rawFac && !findDuplicateODSProject(existingProjects, `FAC-${rawFac}`)) {
    return `FAC-${rawFac}`;
  }

  const dateTag = getTodayDateString().replace(/-/g, '').slice(2);
  let seq = batchCounter;
  let candidate = `AUTO-${dateTag}-${seq}`;
  while (findDuplicateODSProject(existingProjects, candidate)) {
    seq++;
    candidate = `AUTO-${dateTag}-${seq}`;
  }
  return candidate;
}

function resolveEffectiveZone(
  extracted: AIExtractedDocumentData,
  fileName?: string,
  overrideZone?: string
): string {
  if (overrideZone !== undefined && overrideZone.trim()) {
    return normalizeZoneName(overrideZone);
  }
  const canonical = detectZoneFromTexts(
    extracted.location,
    extracted.detectedWorksiteName,
    extracted.objet,
    extracted.title,
    extracted.notes,
    extracted.summary,
    fileName
  );
  if (canonical) return canonical;
  return normalizeZoneName(extracted.location || extracted.detectedWorksiteName);
}

function deriveProjectTitle(
  extracted: AIExtractedDocumentData,
  odsNumber: string,
  fileName: string,
  projectType?: ODSProjectType,
  zone?: string
): string {
  if (projectType === 'installation_abonnes') {
    return formatInstallationAbonnesTitle(odsNumber, zone) || odsNumber;
  }
  const cleanTitle =
    extracted.objet?.trim() ||
    extracted.title?.trim() ||
    extracted.detectedWorksiteName?.trim() ||
    extracted.documentTitle?.trim();
  if (cleanTitle) return cleanTitle;
  const baseFile = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return baseFile ? `${baseFile} (${odsNumber})` : `مشروع ${odsNumber}`;
}

function inferProjectType(extracted: AIExtractedDocumentData): ODSProjectType {
  if (extracted.projectType) return extracted.projectType;
  const text = `${extracted.objet || ''} ${extracted.title || ''} ${extracted.documentTitle || ''}`.toLowerCase();
  if (/canalisation|génie civil|tranchée|حفر|قنوات/.test(text)) return 'odn_canalisation';
  if (/abonn|installation\s+des\s+abonn|raccordement.*abonn|branchement|pto|مشترك/.test(text)) return 'installation_abonnes';
  if (/odn|câbl|tirage|soudure|كوابل|ألياف/.test(text)) return 'odn';
  return 'odn_canalisation';
}

function buildAttachedDoc(prepared: PreparedFileResult, displayName: string): ODSProjectAttachedDoc {
  return {
    name: displayName,
    dataUrl: prepared.dataUrl,
    fileName: prepared.fileName,
    fileType: prepared.fileType === 'pdf' ? 'pdf' : prepared.fileType === 'image' ? 'image' : 'document',
    fileSize: prepared.fileSize,
    uploadedAt: new Date().toISOString(),
  };
}

/**
 * Computes a complete, conflict-free routing plan for an entire batch of AI-scanned documents.
 * Processes ODS/BC documents first so downstream documents in the same batch attach to the exact same project!
 */
export function buildBatchRoutingPlan(
  items: BatchScanInputItem[],
  db: AppDatabase,
  defaultWorksiteId?: string
): RoutedPlanItem[] {
  const existingProjects = db.odsProjects || [];
  const existingWorksites = db.worksites || [];

  // Working simulation copies so items in the same batch see newly opened projects
  const workingProjects: ODSProject[] = existingProjects.map((p) => ({ ...p }));
  const workingWorksites: Worksite[] = existingWorksites.map((w) => ({ ...w }));
  const virtualProjectIds = new Set<string>();
  const existingProjectIds = new Set(existingProjects.map((p) => p.id));

  // Sort items cleanly by role priority so ODS & BC go first
  const decorated = items.map((item, idx) => {
    const effectiveRole = item.overrideRole || detectEffectiveRole(item.extracted, item.prepared.fileName);
    const meta = DOCUMENT_ROLE_META[effectiveRole];
    return { item, idx, effectiveRole, meta };
  });

  const sortedForPlanning = [...decorated].sort((a, b) => {
    if (a.meta.priority !== b.meta.priority) {
      return a.meta.priority - b.meta.priority;
    }
    return a.idx - b.idx;
  });

  const planById = new Map<string, RoutedPlanItem>();
  let batchSeq = 1;

  for (const entry of sortedForPlanning) {
    const { item, effectiveRole, meta } = entry;
    const { prepared } = item;
    const effectiveOds = resolveEffectiveODSNumber(item.extracted, item.overrideOdsNumber);
    const hasOverrideZone = Boolean(item.overrideZone !== undefined && item.overrideZone.trim());
    const effectiveZone = resolveEffectiveZone(item.extracted, prepared.fileName, item.overrideZone);
    const inferredType = inferProjectType(item.extracted);
    const hasExplicitOds = Boolean(
      effectiveOds &&
        normalizeODSNumberKey(effectiveOds) &&
        !normalizeODSNumberKey(effectiveOds).startsWith('auto')
    );
    const extracted: AIExtractedDocumentData = {
      ...item.extracted,
      odsNumber: effectiveOds || undefined,
      location: effectiveZone || item.extracted.location,
    };
    const forceMode = item.overrideTargetMode || 'auto';

    // Route to General Archive if non-ODS role OR explicitly forced to archive
    if (!meta.isODSRole || forceMode === 'archive') {
      const archiveCat: FileCategory = meta.isODSRole
        ? meta.archiveCategory
        : extracted.category || meta.archiveCategory;
      const wsMatch = matchWorksiteForGeneralDoc(
        extracted,
        workingWorksites,
        workingProjects,
        defaultWorksiteId,
        effectiveOds
      );
      const matchedOdsProj = wsMatch.matchedOdsProject;
      const isBatchMatch = Boolean(
        matchedOdsProj &&
          virtualProjectIds.has(matchedOdsProj.id) &&
          !existingProjectIds.has(matchedOdsProj.id)
      );
      const odsCheckStatus: ODSExistenceStatus = matchedOdsProj
        ? isBatchMatch
          ? 'matched_same_batch'
          : 'matched_existing_db'
        : hasExplicitOds
        ? 'not_found_new_project'
        : 'no_ods_number';

      planById.set(item.id, {
        id: item.id,
        prepared,
        extracted,
        effectiveRole,
        effectiveOdsNumber: effectiveOds,
        effectiveZone,
        hasOverrideZone,
        inferredProjectType: inferredType,
        odsCheckStatus,
        roleMeta: meta,
        destinationType: 'general_archive',
        targetProjectId: matchedOdsProj?.id,
        targetProjectTitle: 'الأرشيف والملفات العامة',
        targetProjectOdsNumber: matchedOdsProj?.odsNumber || (hasExplicitOds ? effectiveOds : undefined),
        archiveCategory: archiveCat,
        targetWorksiteId: wsMatch.worksiteId,
        matchReason:
          forceMode === 'archive'
            ? 'تحويل يدوي إلى الأرشيف العام'
            : matchedOdsProj
            ? `التحقق برقم ODS (${matchedOdsProj.odsNumber}): موجود — ربط بالورشة في الأرشيف`
            : hasExplicitOds
            ? `رقم ODS (${effectiveOds}) غير موجود في المشاريع — حفظ في الأرشيف العام`
            : `تصنيف تلقائي: ${meta.label}`,
        willReplaceExistingDoc: false,
        isVirtualBatchProject: false,
      });
      continue;
    }

    // Attempt strict ODS-first + Franchise HT/Multi-Invoice resolution
    const slot = meta.odsSlot!;
    let multiTargets: MatchedProjectTarget[] = [];
    let matchedProject: ODSProject | undefined;
    let matchReason = '';
    let matchedBy: 'ods_number' | 'ht_amount' | 'other_ref' = 'other_ref';

    if (item.overrideMultiProjectIds && item.overrideMultiProjectIds.length > 0 && forceMode !== 'new_project') {
      for (const pid of item.overrideMultiProjectIds) {
        const proj = workingProjects.find((p) => p.id === pid);
        if (!proj) continue;
        const isBatchVirtual = virtualProjectIds.has(proj.id) && !existingProjectIds.has(proj.id);
        multiTargets.push({
          projectId: proj.id,
          projectTitle: proj.title,
          odsNumber: proj.odsNumber,
          matchedHT: proj.proformaAmount || proj.finalInvoiceAmount,
          matchReason: `اختيار مباشر للمشروع (${proj.odsNumber})`,
          willReplaceExistingDoc: Boolean(proj[slot]),
          isVirtualBatchProject: isBatchVirtual,
        });
      }
      if (multiTargets.length > 0) {
        matchedProject = workingProjects.find((p) => p.id === multiTargets[0].projectId);
        matchReason =
          multiTargets.length > 1
            ? `إرسال نسخة من الفرونشيز إلى ${multiTargets.length} مشاريع محددة`
            : multiTargets[0].matchReason;
        matchedBy = 'other_ref';
      }
    } else if (forceMode === 'existing' && item.overrideProjectId) {
      matchedProject = workingProjects.find((p) => p.id === item.overrideProjectId);
      if (matchedProject) {
        matchReason = `اختيار مباشر للمشروع (${matchedProject.odsNumber})`;
        matchedBy =
          hasExplicitOds &&
          normalizeODSNumberKey(matchedProject.odsNumber) === normalizeODSNumberKey(effectiveOds)
            ? 'ods_number'
            : 'other_ref';
      }
    } else if (forceMode !== 'new_project') {
      if (effectiveRole === 'franchise') {
        multiTargets = resolveFranchiseMultiMatches(
          extracted,
          workingProjects,
          workingWorksites,
          effectiveOds,
          slot,
          virtualProjectIds,
          existingProjectIds
        );
        if (multiTargets.length > 0) {
          matchedProject = workingProjects.find((p) => p.id === multiTargets[0].projectId);
          matchReason =
            multiTargets.length > 1
              ? `فرونشيز متعددة الفواتير: تطابق السعر HT مع ${multiTargets.length} مشاريع (${multiTargets.map((t) => t.odsNumber).join('، ')})`
              : multiTargets[0].matchReason;
          matchedBy =
            hasExplicitOds &&
            matchedProject &&
            normalizeODSNumberKey(matchedProject.odsNumber) === normalizeODSNumberKey(effectiveOds)
              ? 'ods_number'
              : 'ht_amount';
        }
      } else {
        const match = matchODSProjectForExtraction(
          extracted,
          workingProjects,
          workingWorksites,
          effectiveOds
        );
        if (match) {
          matchedProject = match.project;
          matchReason = match.matchReason;
          matchedBy = match.matchedBy;
        }
      }
    }

    if (matchedProject) {
      const targetsToUpdate: MatchedProjectTarget[] =
        multiTargets.length > 0
          ? multiTargets
          : [
              {
                projectId: matchedProject.id,
                projectTitle: matchedProject.title,
                odsNumber: matchedProject.odsNumber,
                matchReason,
                willReplaceExistingDoc: Boolean(matchedProject[slot]),
                isVirtualBatchProject:
                  virtualProjectIds.has(matchedProject.id) && !existingProjectIds.has(matchedProject.id),
              },
            ];

      for (const tgt of targetsToUpdate) {
        const proj = workingProjects.find((p) => p.id === tgt.projectId);
        if (!proj) continue;

        // Update working metadata so later files in same batch benefit from newly extracted refs & HT amounts
        if (extracted.odsNumber?.trim() && (!proj.odsNumber || /^(?:AUTO|BC|PF|FAC)-/i.test(proj.odsNumber))) {
          const dup = findDuplicateODSProject(workingProjects, extracted.odsNumber, proj.id);
          if (!dup) {
            proj.odsNumber = extracted.odsNumber.trim();
          }
        }
        if (extracted.bcNumber?.trim() && !proj.bcNumber) {
          proj.bcNumber = extracted.bcNumber.trim();
        }
        if (extracted.proformaNumber?.trim() && !proj.proformaNumber) {
          proj.proformaNumber = extracted.proformaNumber.trim();
        }
        if (extracted.finalInvoiceNumber?.trim() && !proj.finalInvoiceNumber) {
          proj.finalInvoiceNumber = extracted.finalInvoiceNumber.trim();
        }
        if (effectiveRole === 'proforma') {
          const pfAmt = Number(extracted.proformaAmount ?? extracted.amount) || 0;
          if (pfAmt > 0) proj.proformaAmount = Math.round(pfAmt * 100) / 100;
        }
        if (effectiveRole === 'final_invoice') {
          const finAmt = Number(extracted.finalInvoiceAmount ?? extracted.amount) || 0;
          if (finAmt > 0) proj.finalInvoiceAmount = Math.round(finAmt * 100) / 100;
          if (extracted.franchiseNumber?.trim() && !proj.franchiseNumber) {
            proj.franchiseNumber = extracted.franchiseNumber.trim();
            proj.franchiseStatus = 'received';
          }
          if (extracted.franchiseDate?.trim() && !proj.franchiseDate) {
            proj.franchiseDate = extracted.franchiseDate.trim();
            proj.franchiseStatus = 'received';
          }
        }
        if (effectiveRole === 'franchise') {
          proj.franchiseStatus = 'received';
          if (extracted.franchiseNumber?.trim() && !proj.franchiseNumber) {
            proj.franchiseNumber = extracted.franchiseNumber.trim();
          }
          if (extracted.franchiseDate?.trim() && !proj.franchiseDate) {
            proj.franchiseDate = extracted.franchiseDate.trim();
          }
        }
        // Mark slot occupied on working project for duplicate-batch awareness
        proj[slot] = buildAttachedDoc(prepared, extracted.documentTitle || prepared.fileName);
      }

      const alreadyHasDoc = targetsToUpdate.some((t) => t.willReplaceExistingDoc);
      const isBatchVirtual = targetsToUpdate.every((t) => t.isVirtualBatchProject);
      const odsCheckStatus: ODSExistenceStatus =
        matchedBy === 'ods_number'
          ? isBatchVirtual
            ? 'matched_same_batch'
            : 'matched_existing_db'
          : 'matched_by_other_ref';

      const displayZone =
        hasOverrideZone
          ? effectiveZone
          : effectiveZone || normalizeZoneName(matchedProject.location);
      const displayTitle =
        targetsToUpdate.length > 1
          ? `${targetsToUpdate.length} مشاريع (${targetsToUpdate.map((t) => t.odsNumber).join('، ')})`
          : matchedProject.projectType === 'installation_abonnes'
          ? formatInstallationAbonnesTitle(matchedProject.odsNumber, displayZone) || matchedProject.title
          : matchedProject.title;

      planById.set(item.id, {
        id: item.id,
        prepared,
        extracted,
        effectiveRole,
        effectiveOdsNumber: effectiveOds,
        effectiveZone: displayZone,
        hasOverrideZone,
        inferredProjectType: matchedProject.projectType || inferredType,
        odsCheckStatus,
        roleMeta: meta,
        destinationType: 'existing_project',
        targetProjectId: matchedProject.id,
        targetProjectIds: targetsToUpdate.map((t) => t.projectId),
        matchedTargets: targetsToUpdate,
        targetProjectTitle: displayTitle,
        targetProjectOdsNumber:
          targetsToUpdate.length > 1
            ? targetsToUpdate.map((t) => t.odsNumber).join('، ')
            : matchedProject.odsNumber,
        targetSlot: slot,
        archiveCategory: meta.archiveCategory,
        targetWorksiteId: matchedProject.worksiteId,
        matchReason:
          targetsToUpdate.length === 1 && isBatchVirtual && !matchReason.includes('دفعة')
            ? `${matchReason} (مشروع جديد في هذه الدفعة)`
            : matchReason,
        willReplaceExistingDoc: alreadyHasDoc,
        isVirtualBatchProject: isBatchVirtual,
      });
    } else {
      // Auto-create a brand new ODS Project + Worksite!
      const newOdsNumber = buildUniqueAutoODSNumber(extracted, workingProjects, batchSeq++);
      const today = getTodayDateString();
      const reception =
        extracted.receptionDate ||
        extracted.odsDate ||
        extracted.bcDate ||
        extracted.documentDate ||
        today;
      const effectiveOdsDate = extracted.odsDate || reception;
      const newTitle = deriveProjectTitle(extracted, newOdsNumber, prepared.fileName, inferredType, effectiveZone);
      const duration = extracted.durationDays && extracted.durationDays > 0 ? extracted.durationDays : 30;
      const calculatedEnd = extracted.calculatedEndDate || calculateODSEndDate(reception, duration);

      const batchSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
      const newWsId = `ws-ai-${batchSuffix}`;
      const newProjId = `ods-ai-${batchSuffix}`;

      const resolvedLoc = effectiveZone || extracted.location?.trim() || extracted.detectedWorksiteName?.trim() || 'غير محدد';

      const virtualWs: Worksite = {
        id: newWsId,
        name: newTitle,
        code: newOdsNumber,
        location: resolvedLoc,
        supervisor: 'المشرف العام',
        startDate: calculateProjectStartDateFromReception(reception),
        status: 'active',
        createdAt: new Date().toISOString(),
      };

      const virtualProj: ODSProject = {
        id: newProjId,
        title: newTitle,
        location: virtualWs.location,
        projectType: inferredType,
        worksiteId: newWsId,
        clientName: extracted.clientName?.trim() || 'اتصالات الجزائر (Algérie Télécom)',
        odsNumber: newOdsNumber,
        odsDate: effectiveOdsDate,
        bcNumber: extracted.bcNumber?.trim() || '',
        bcDate: extracted.bcDate || extracted.odsDate || reception,
        receptionDate: reception,
        durationDays: duration,
        calculatedEndDate: calculatedEnd,
        proformaNumber: extracted.proformaNumber?.trim(),
        proformaAmount:
          effectiveRole === 'proforma'
            ? Number(extracted.proformaAmount ?? extracted.amount) || undefined
            : undefined,
        finalInvoiceNumber: extracted.finalInvoiceNumber?.trim(),
        finalInvoiceAmount:
          effectiveRole === 'final_invoice'
            ? Number(extracted.finalInvoiceAmount ?? extracted.amount) || undefined
            : undefined,
        franchiseStatus: effectiveRole === 'franchise' ? 'received' : 'waiting',
        paymentStatus: 'unpaid',
        applyRetenueGarantie: true,
        retenueGarantieRate: 5,
        retenueGarantieStatus: 'pending',
        currentStage: 'execution',
        createdAt: new Date().toISOString(),
      };
      virtualProj[slot] = buildAttachedDoc(prepared, extracted.documentTitle || prepared.fileName);

      workingWorksites.unshift(virtualWs);
      workingProjects.unshift(virtualProj);
      virtualProjectIds.add(newProjId);

      planById.set(item.id, {
        id: item.id,
        prepared,
        extracted,
        effectiveRole,
        effectiveOdsNumber: effectiveOds,
        effectiveZone,
        hasOverrideZone,
        inferredProjectType: inferredType,
        odsCheckStatus: hasExplicitOds ? 'not_found_new_project' : 'no_ods_number',
        roleMeta: meta,
        destinationType: 'new_project',
        targetProjectId: newProjId,
        targetProjectIds: [newProjId],
        targetProjectTitle: newTitle,
        targetProjectOdsNumber: newOdsNumber,
        targetSlot: slot,
        archiveCategory: meta.archiveCategory,
        targetWorksiteId: newWsId,
        matchReason:
          forceMode === 'new_project'
            ? 'إنشاء مشروع ODS + ورشة جديدة يدوياً'
            : effectiveRole === 'franchise'
            ? 'لم يطابق السعر HT أي مشروع حالي — اختر المشاريع من الأسفل أو تأكد من وجود مبلغ Proforma HT'
            : hasExplicitOds
            ? `التحقق برقم ODS (${effectiveOds}): غير موجود — سيتم فتح مشروع ODS وورشة جديدة تلقائياً`
            : 'لم يُعثر على رقم ODS أو مشروع مطابق — سيتم فتح مشروع ODS وورشة جديدة تلقائياً',
        willReplaceExistingDoc: false,
        isVirtualBatchProject: true,
      });
    }
  }

  // Return in original UI order for predictable display
  return items.map((it) => planById.get(it.id)!);
}

/**
 * Applies role-specific extracted metadata + attachment onto an ODSProject cleanly,
 * respecting HT amounts, zero-amount attachements, and 5% Retenue starting strictly from finalInvoiceDate.
 */
function mergeExtractionIntoProject(
  project: ODSProject,
  item: RoutedPlanItem,
  allProjects: ODSProject[]
): ODSProject {
  const { extracted, effectiveRole, prepared, targetSlot } = item;
  const nowIso = new Date().toISOString();
  const next: ODSProject = { ...project, updatedAt: nowIso };

  if (targetSlot) {
    const docLabel =
      extracted.documentTitle?.trim() ||
      `${item.roleMeta.shortLabel} - ${next.odsNumber || prepared.fileName}`;
    next[targetSlot] = buildAttachedDoc(prepared, docLabel);
  }

  const isMultiTargetFranchise =
    effectiveRole === 'franchise' &&
    ((item.matchedTargets?.length ?? 0) > 1 || (item.targetProjectIds?.length ?? 0) > 1);

  // Enrich common identifiers carefully without clobbering richer existing values unless upgrading AUTO-*
  const isPlaceholderOds = /^(?:AUTO|BC|PF|FAC)-/i.test(next.odsNumber || '');
  if (!isMultiTargetFranchise && extracted.odsNumber?.trim() && (!next.odsNumber || isPlaceholderOds)) {
    const dup = findDuplicateODSProject(allProjects, extracted.odsNumber, next.id);
    if (!dup) {
      next.odsNumber = extracted.odsNumber.trim();
    }
  }

  if (!isMultiTargetFranchise && extracted.bcNumber?.trim() && (!next.bcNumber || effectiveRole === 'bc')) {
    next.bcNumber = extracted.bcNumber.trim();
  }
  if (!isMultiTargetFranchise && extracted.bcDate && (!next.bcDate || effectiveRole === 'bc')) {
    next.bcDate = extracted.bcDate;
  }
  if (extracted.clientName?.trim() && (!next.clientName || next.clientName.includes('اتصالات الجزائر'))) {
    next.clientName = extracted.clientName.trim();
  }
  const normalizedItemZone = normalizeZoneName(item.effectiveZone || extracted.location);
  if (
    normalizedItemZone &&
    (item.hasOverrideZone || (!isMultiTargetFranchise && (!next.location || next.location === 'غير محدد')))
  ) {
    next.location = normalizedItemZone;
  }
  if (effectiveRole === 'ods') {
    if (extracted.odsDate) next.odsDate = extracted.odsDate;
    if (extracted.receptionDate) next.receptionDate = extracted.receptionDate;
    if (extracted.durationDays && extracted.durationDays > 0) {
      next.durationDays = extracted.durationDays;
    }
    const baseRec = next.receptionDate || next.odsDate;
    if (extracted.calculatedEndDate) {
      next.calculatedEndDate = extracted.calculatedEndDate;
    } else if (baseRec && next.durationDays) {
      next.calculatedEndDate = calculateODSEndDate(baseRec, next.durationDays);
    }
    if (extracted.projectType) {
      next.projectType = extracted.projectType;
    }
    if (next.projectType === 'installation_abonnes') {
      const resolvedZone = resolveEffectiveZone(
        { ...extracted, location: next.location },
        prepared.fileName,
        item.hasOverrideZone ? item.effectiveZone : undefined
      );
      if (resolvedZone) {
        next.location = resolvedZone;
      }
      next.title =
        formatInstallationAbonnesTitle(next.odsNumber, resolvedZone || next.location) ||
        next.odsNumber;
    } else {
      const realObjet = extracted.objet?.trim() || extracted.title?.trim();
      if (realObjet) next.title = realObjet;
    }
  } else if (next.projectType === 'installation_abonnes' && !isMultiTargetFranchise) {
    const resolvedZone = resolveEffectiveZone(
      { ...extracted, location: next.location },
      prepared.fileName,
      item.hasOverrideZone ? item.effectiveZone : undefined
    );
    if (resolvedZone) {
      if (item.hasOverrideZone || !next.location || next.location === 'غير محدد') {
        next.location = resolvedZone;
      }
      next.title =
        formatInstallationAbonnesTitle(next.odsNumber, item.hasOverrideZone ? resolvedZone : next.location || resolvedZone) ||
        next.title;
    }
  }

  if (effectiveRole === 'attachement') {
    if (extracted.attachementDate || extracted.documentDate) {
      next.attachementDate = extracted.attachementDate || extracted.documentDate;
    }
    // Note: Attachement carries no monetary amount!
  }

  if (effectiveRole === 'proforma') {
    if (extracted.proformaNumber || extracted.referenceNumber) {
      next.proformaNumber = extracted.proformaNumber || extracted.referenceNumber;
    }
    if (extracted.proformaDate || extracted.documentDate) {
      next.proformaDate = extracted.proformaDate || extracted.documentDate;
    }
    const htAmount = Number(extracted.proformaAmount ?? extracted.amount) || 0;
    if (htAmount > 0) {
      next.proformaAmount = Math.round(htAmount * 100) / 100;
    }
  }

  if (effectiveRole === 'franchise') {
    next.franchiseStatus = 'received';
    if (extracted.franchiseNumber || extracted.referenceNumber) {
      next.franchiseNumber = extracted.franchiseNumber || extracted.referenceNumber;
    }
    if (extracted.franchiseDate || extracted.documentDate) {
      next.franchiseDate = extracted.franchiseDate || extracted.documentDate;
    }
  }

  if (effectiveRole === 'final_invoice') {
    if (extracted.finalInvoiceNumber || extracted.referenceNumber) {
      next.finalInvoiceNumber = extracted.finalInvoiceNumber || extracted.referenceNumber;
    }
    if (extracted.finalInvoiceDate || extracted.documentDate) {
      next.finalInvoiceDate = extracted.finalInvoiceDate || extracted.documentDate;
    }
    const htAmount = Number(extracted.finalInvoiceAmount ?? extracted.amount) || 0;
    if (htAmount > 0) {
      const cleanHT = Math.round(htAmount * 100) / 100;
      next.finalInvoiceAmount = cleanHT;
      const apply = next.applyRetenueGarantie ?? true;
      const rate = Number(next.retenueGarantieRate ?? 5);
      const retenue = apply ? Math.round(cleanHT * (rate / 100) * 100) / 100 : 0;
      next.retenueGarantieAmount = retenue;
      next.netPayableAmount = Math.max(0, Math.round((cleanHT - retenue) * 100) / 100);
    }
    // Extract Franchise number & date directly from Facture Définitive when present
    if (extracted.franchiseNumber?.trim()) {
      next.franchiseNumber = extracted.franchiseNumber.trim();
      next.franchiseStatus = 'received';
    }
    if (extracted.franchiseDate?.trim()) {
      next.franchiseDate = extracted.franchiseDate.trim();
      next.franchiseStatus = 'received';
    }
    // Crucial: 1-year Retenue maturity date is computed strictly from finalInvoiceDate!
    if (next.finalInvoiceDate) {
      next.retenueGarantieDueDate = calculateDatePlusDays(next.finalInvoiceDate, 365);
    }
  }

  if (effectiveRole === 'payment_receipt') {
    const payDate = extracted.paymentDate || extracted.documentDate || getTodayDateString();
    next.paymentDate = payDate;
    if (extracted.paymentMethod) {
      next.paymentMethod = extracted.paymentMethod;
    }
    const payAmt = Number(extracted.amount) || 0;
    const referenceTotal = Number(next.netPayableAmount) || Number(next.finalInvoiceAmount) || Number(next.proformaAmount) || 0;
    if (payAmt > 0) {
      next.paidAmount = Math.round(payAmt * 100) / 100;
      next.paymentStatus = referenceTotal > 0 && payAmt < referenceTotal * 0.94 ? 'partial' : 'paid';
    } else {
      next.paymentStatus = 'paid';
      if (!next.paidAmount && referenceTotal > 0) {
        next.paidAmount = referenceTotal;
      }
    }
  }

  if (effectiveRole === 'retenue_receipt') {
    next.retenueGarantieStatus = 'recovered';
    next.retenueGarantieRecoveredDate =
      extracted.retenueRecoveredDate || extracted.paymentDate || extracted.documentDate || getTodayDateString();
  }

  next.currentStage = getRecommendedODSStage(next);
  return next;
}

export interface BatchApplySummary {
  createdProjectsCount: number;
  updatedProjectsCount: number;
  archiveFilesCount: number;
  createdProjectIds: string[];
  updatedProjectIds: string[];
}

/**
 * Pure database reducer that executes the entire routing plan in a single atomic state update.
 */
export function applyBatchRoutingPlan(
  planItems: RoutedPlanItem[],
  prevDb: AppDatabase,
  supervisorName = 'المشرف العام'
): { nextDb: AppDatabase; summary: BatchApplySummary } {
  const nextWorksites = [...(prevDb.worksites || [])];
  const nextODS = [...(prevDb.odsProjects || [])];
  const nextFiles = [...(prevDb.files || [])];

  const createdProjectIds = new Set<string>();
  const updatedProjectIds = new Set<string>();
  let archiveFilesCount = 0;

  // Execute new_project items first (ordered by role priority), then existing_project, then general_archive
  const destOrder = (t: RoutedPlanItem['destinationType']) =>
    t === 'new_project' ? 0 : t === 'existing_project' ? 1 : 2;
  const sortedPlan = [...planItems].sort((a, b) => {
    const da = destOrder(a.destinationType);
    const db = destOrder(b.destinationType);
    if (da !== db) return da - db;
    return a.roleMeta.priority - b.roleMeta.priority;
  });

  for (const item of sortedPlan) {
    if (item.destinationType === 'general_archive') {
      const fileRecord: AppFileRecord = {
        id: `file-ai-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
        name:
          item.extracted.documentTitle?.trim() ||
          item.prepared.fileName.replace(/\.[^.]+$/, '') ||
          'وثيقة ممسوحة',
        category: item.archiveCategory,
        worksiteId: item.targetWorksiteId,
        fileType: item.prepared.fileType,
        fileData: item.prepared.dataUrl,
        fileName: item.prepared.fileName,
        fileSize: item.prepared.fileSize,
        mimeType: item.prepared.mimeType,
        documentDate: item.extracted.documentDate || item.extracted.odsDate || getTodayDateString(),
        referenceNumber: item.extracted.referenceNumber || item.extracted.bcNumber || item.extracted.odsNumber,
        supplierOrClient: item.extracted.supplierOrClient || item.extracted.clientName,
        amount:
          item.extracted.amount && Number(item.extracted.amount) > 0
            ? Math.round(Number(item.extracted.amount) * 100) / 100
            : undefined,
        aiExtracted: true,
        notes: item.extracted.notes || item.extracted.summary,
        createdAt: new Date().toISOString(),
      };
      nextFiles.unshift(fileRecord);
      archiveFilesCount++;
      continue;
    }

    if (item.destinationType === 'new_project' && item.targetProjectId) {
      // Check if another item with same virtual project ID wasn't already inserted (should only be one per new project ID)
      const existingIdx = nextODS.findIndex((p) => p.id === item.targetProjectId);
      if (existingIdx === -1) {
        const wsId = item.targetWorksiteId || `ws-ai-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
        const today = getTodayDateString();
        const reception =
          item.extracted.receptionDate ||
          item.extracted.odsDate ||
          item.extracted.bcDate ||
          item.extracted.documentDate ||
          today;
        const duration = item.extracted.durationDays && item.extracted.durationDays > 0 ? item.extracted.durationDays : 30;
        const calcEnd = item.extracted.calculatedEndDate || calculateODSEndDate(reception, duration);
        const odsNum = item.targetProjectOdsNumber || buildUniqueAutoODSNumber(item.extracted, nextODS, nextODS.length + 1);

        const newWs: Worksite = {
          id: wsId,
          name: item.targetProjectTitle,
          code: odsNum,
          location: item.effectiveZone || item.extracted.location?.trim() || item.extracted.detectedWorksiteName?.trim() || 'غير محدد',
          supervisor: supervisorName,
          startDate: calculateProjectStartDateFromReception(reception),
          status: 'active',
          description: item.extracted.notes || `ورشة مفتوحة تلقائياً عند المسح الذكي (${odsNum})`,
          createdAt: new Date().toISOString(),
        };

        let newProject: ODSProject = {
          id: item.targetProjectId,
          title: item.targetProjectTitle,
          location: newWs.location,
          projectType: item.inferredProjectType || inferProjectType(item.extracted),
          worksiteId: wsId,
          clientName: item.extracted.clientName?.trim() || 'اتصالات الجزائر (Algérie Télécom)',
          odsNumber: odsNum,
          odsDate: item.extracted.odsDate || reception,
          bcNumber: item.extracted.bcNumber?.trim() || '',
          bcDate: item.extracted.bcDate || item.extracted.odsDate || reception,
          receptionDate: reception,
          durationDays: duration,
          calculatedEndDate: calcEnd,
          franchiseStatus: 'waiting',
          paymentStatus: 'unpaid',
          applyRetenueGarantie: true,
          retenueGarantieRate: 5,
          retenueGarantieStatus: 'pending',
          currentStage: 'execution',
          notes: item.extracted.notes || item.extracted.summary,
          createdAt: new Date().toISOString(),
        };

        newProject = mergeExtractionIntoProject(newProject, item, nextODS);
        newWs.name = newProject.title;
        newWs.code = newProject.odsNumber;
        if (newProject.location) newWs.location = newProject.location;
        if (newProject.receptionDate || newProject.odsDate) {
          newWs.startDate = calculateProjectStartDateFromReception(newProject.receptionDate || newProject.odsDate);
        }

        nextWorksites.unshift(newWs);
        nextODS.unshift(newProject);
        createdProjectIds.add(newProject.id);
      }
      continue;
    }

    if (item.destinationType === 'existing_project') {
      const targetIds =
        item.targetProjectIds && item.targetProjectIds.length > 0
          ? item.targetProjectIds
          : item.targetProjectId
          ? [item.targetProjectId]
          : [];

      for (const targetProjId of targetIds) {
        const idx = nextODS.findIndex((p) => p.id === targetProjId);
        if (idx >= 0) {
          const merged = mergeExtractionIntoProject(nextODS[idx], item, nextODS);
          nextODS[idx] = merged;

          // Sync linked worksite metadata if improved
          if (merged.worksiteId) {
            const wsIdx = nextWorksites.findIndex((w) => w.id === merged.worksiteId);
            if (wsIdx >= 0) {
              const effectiveRec = merged.receptionDate || merged.odsDate;
              nextWorksites[wsIdx] = {
                ...nextWorksites[wsIdx],
                name: merged.title || nextWorksites[wsIdx].name,
                code: merged.odsNumber || nextWorksites[wsIdx].code,
                location: merged.location?.trim() || nextWorksites[wsIdx].location,
                startDate:
                  item.effectiveRole === 'ods' && effectiveRec
                    ? calculateProjectStartDateFromReception(effectiveRec)
                    : nextWorksites[wsIdx].startDate,
                updatedAt: new Date().toISOString(),
              };
            }
          }

          if (!createdProjectIds.has(merged.id)) {
            updatedProjectIds.add(merged.id);
          }
        }
      }
    }
  }

  return {
    nextDb: {
      ...prevDb,
      worksites: nextWorksites,
      odsProjects: nextODS,
      files: nextFiles,
    },
    summary: {
      createdProjectsCount: createdProjectIds.size,
      updatedProjectsCount: updatedProjectIds.size,
      archiveFilesCount,
      createdProjectIds: Array.from(createdProjectIds),
      updatedProjectIds: Array.from(updatedProjectIds),
    },
  };
}
