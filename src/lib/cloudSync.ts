import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  firestore,
  enableNetwork,
  buildFirestoreErrorInfo,
  handleFirestoreError,
  OperationType,
} from './firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { AppDatabase, AppFileRecord, ODSProject, ODSProjectAttachedDoc } from '../types';
import { createEmptyDatabase } from '../utils/storage';

export const LEGACY_SHARED_WORKSPACE_ID = 'mkfiber_shared';
export const CLOUD_STATE_DOC_ID = 'current';
const PRIMARY_OWNER_EMAIL = 'etp.mekhiche@gmail.com';

// Thresholds for automatic Firestore subcollection blob offloading
// Offloads ALL images & PDFs (>1KB) so users/{uid}/state/current stays tiny (<100KB)
// and NEVER hits Firestore's 1MB document size limit!
const OFFLOAD_THRESHOLD_CHARS = 1_024;
const CHUNK_SIZE_CHARS = 450_000;       // Smooth chunk size for LTE & safe under Firestore's 1MB limit
const CONCURRENT_BLOB_UPLOADS = 3;
const FIRESTORE_WRITE_TIMEOUT_MS = 14_000;

export type BlobFailureReason = 'unverified-email' | 'permission-denied' | 'offline' | 'not-found' | null;

const blobMemoryCache = new Map<string, string>();
const inFlightBlobFetches = new Map<string, Promise<string | undefined>>();
const uploadedBlobSet = new Set<string>();
const legacyMigrationStartedForUid = new Set<string>();
const dailyBackupSavedSet = new Set<string>();
const serverBaselineMap = new Map<string, { version: number; lastEditedAtMs: number; entityCount: number }>();
let lastBlobFailureReason: BlobFailureReason = null;

function computeEntityCount(data: Partial<AppDatabase> | Record<string, any> | null | undefined): number {
  if (!data) return 0;
  return (
    (Array.isArray(data.workers) ? data.workers.length : 0) +
    (Array.isArray(data.worksites) ? data.worksites.length : 0) +
    (Array.isArray(data.attendance) ? data.attendance.length : 0) +
    (Array.isArray(data.overtime) ? data.overtime.length : 0) +
    (Array.isArray(data.payments) ? data.payments.length : 0) +
    (Array.isArray(data.expenses) ? data.expenses.length : 0) +
    (Array.isArray(data.files) ? data.files.length : 0) +
    (Array.isArray(data.odsProjects) ? data.odsProjects.length : 0)
  );
}

function recordServerBaseline(userUid: string, data: Record<string, any> | AppDatabase): void {
  if (!userUid || !data) return;
  const version = Number((data as any).version) || 1;
  const lastEditedAtMs = Number((data as any).lastEditedAtMs) || 0;
  const entityCount = computeEntityCount(data);
  const prev = serverBaselineMap.get(userUid);
  serverBaselineMap.set(userUid, {
    version: Math.max(prev?.version || 0, version),
    lastEditedAtMs: Math.max(prev?.lastEditedAtMs || 0, lastEditedAtMs),
    entityCount: Math.max(prev?.entityCount || 0, entityCount),
  });
}

export function isPrimaryOwnerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === PRIMARY_OWNER_EMAIL;
}

export function getLastBlobFailureReason(): BlobFailureReason {
  return lastBlobFailureReason;
}

function getScopedCacheKey(userUid: string, blobId: string): string {
  return `${userUid}::${blobId}`;
}

export function clearBlobMemoryCache(): void {
  blobMemoryCache.clear();
  inFlightBlobFetches.clear();
  uploadedBlobSet.clear();
  legacyMigrationStartedForUid.clear();
  dailyBackupSavedSet.clear();
  serverBaselineMap.clear();
  lastBlobFailureReason = null;
}

/**
 * Private per-user Firestore state document reference.
 * Path: users/{userId}/state/current
 */
export function getUserStateDocRef(userId: string) {
  return doc(firestore, 'users', userId, 'state', CLOUD_STATE_DOC_ID);
}

/**
 * Private per-user Firestore blob document reference.
 * Path: users/{userId}/fileBlobs/{blobId}
 */
function getUserBlobDocRef(userId: string, blobId: string) {
  return doc(firestore, 'users', userId, 'fileBlobs', blobId);
}

/**
 * Legacy shared workspace references (read-only migration source for verified primary owner only).
 */
function getLegacySharedDatabaseDocRef() {
  return doc(firestore, 'workspaces', LEGACY_SHARED_WORKSPACE_ID, 'state', CLOUD_STATE_DOC_ID);
}

function getLegacySharedBlobDocRef(blobId: string) {
  return doc(firestore, 'workspaces', LEGACY_SHARED_WORKSPACE_ID, 'fileBlobs', blobId);
}

async function getDocPreferServer(ref: ReturnType<typeof doc>, forceServer: boolean) {
  if (!forceServer) {
    return getDoc(ref);
  }
  try {
    return await withWriteTimeout(getDocFromServer(ref), 'get_doc_server', 10_000);
  } catch (err) {
    if (isTransientTransportError(err)) {
      throw err;
    }
    return getDoc(ref);
  }
}

function sanitizeBlobId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_.:@-]/g, '_').slice(0, 200);
  return cleaned || `blob_${Date.now()}`;
}

function withWriteTimeout<T>(promise: Promise<T>, label: string, timeoutMs = FIRESTORE_WRITE_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`sync-timeout:${label}`)), timeoutMs)
    ),
  ]);
}

function extractCombinedErrorText(err: unknown): { code: string; message: string; combined: string } {
  const rawCode = String((err as any)?.code || '');
  let rawMessage = String((err as any)?.message || err || '');

  // Unwrap JSON produced by handleFirestoreError if present
  if (rawMessage.startsWith('{') && rawMessage.includes('"error"')) {
    try {
      const parsed = JSON.parse(rawMessage);
      if (parsed?.error) rawMessage = String(parsed.error);
    } catch {
      // keep rawMessage
    }
  }

  return {
    code: rawCode,
    message: rawMessage,
    combined: `${rawCode} ${rawMessage}`.toLowerCase(),
  };
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const { combined } = extractCombinedErrorText(err);
  return (
    combined.includes('quota exceeded') ||
    combined.includes('resource-exhausted') ||
    combined.includes('resource has been exhausted') ||
    combined.includes('too many requests') ||
    /\b(?:rest_|http[_:\s]*)?429\b/.test(combined)
  );
}

export function isTransientTransportError(err: unknown): boolean {
  if (isQuotaExceededError(err)) {
    return false;
  }
  const { combined } = extractCombinedErrorText(err);
  return (
    combined.includes('unavailable') ||
    combined.includes('deadline-exceeded') ||
    combined.includes('deadline exceeded') ||
    combined.includes('sync-timeout') ||
    combined.includes('timed out') ||
    combined.includes('timeout') ||
    combined.includes('aborted') ||
    combined.includes('cancelled') ||
    combined.includes('internal') ||
    combined.includes('unknown') ||
    combined.includes('load failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('networkerror') ||
    combined.includes('network') ||
    combined.includes('connection') ||
    combined.includes('socket') ||
    combined.includes('offline') ||
    combined.includes('failed-precondition') ||
    combined.includes('rest_401') ||
    combined.includes('rest_5') ||
    /\b(?:http[_:\s]*)?(?:500|502|503|504)\b/.test(combined)
  );
}

export function translateSyncErrorMessage(err: unknown): string {
  const { code, message, combined } = extractCombinedErrorText(err);
  if (
    combined.includes('quota exceeded') ||
    combined.includes('resource-exhausted') ||
    combined.includes('resource has been exhausted') ||
    combined.includes('too many requests') ||
    /\b(?:rest_|http[_:\s]*)?429\b/.test(combined)
  ) {
    return 'تم بلوغ الحد اليومي المجاني لقاعدة البيانات السحابية (Quota exceeded). سيتم إعادة التفعيل تلقائياً غداً.';
  }
  if (
    combined.includes('permission-denied') ||
    combined.includes('permission_denied') ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('rest_403')
  ) {
    return 'صلاحية الوصول السحابي مقيدة لهذا الحساب. جرب تسجيل الخروج ثم إعادة الدخول.';
  }
  if (
    combined.includes('unauthenticated') ||
    combined.includes('without an authenticated user') ||
    combined.includes('token-expired') ||
    combined.includes('id token') ||
    combined.includes('rest_401')
  ) {
    return 'انتهت جلسة الدخول السحابية. يرجى إعادة تسجيل الدخول لمواصلة المزامنة.';
  }
  if (
    combined.includes('exceeds the maximum allowed size') ||
    combined.includes('1048576') ||
    combined.includes('invalid-argument') ||
    combined.includes('unsupported field value') ||
    combined.includes('nested arrays')
  ) {
    return 'حجم أو تنسيق أحد المرفقات غير متوافق مع السحابة. أعد المحاولة الآن لتقسيم المرفقات تلقائياً.';
  }
  if (
    combined.includes('sync-timeout') ||
    combined.includes('timed out') ||
    combined.includes('deadline-exceeded') ||
    combined.includes('deadline exceeded') ||
    combined.includes('aborterror')
  ) {
    return 'انتهت مهلة الاتصال بالسحابة بسبب بطء الشبكة. اضغط إعادة المحاولة.';
  }
  if (combined.includes('failed-precondition') || combined.includes('indexeddb') || combined.includes('unimplemented')) {
    return 'تعارض مؤقت في ذاكرة المتصفح المؤقتة. أعد تحديث الصفحة أو اضغط إعادة المحاولة.';
  }
  if (
    combined.includes('offline') ||
    combined.includes('unavailable') ||
    combined.includes('network') ||
    combined.includes('load failed') ||
    combined.includes('failed to fetch') ||
    combined.includes('aborted') ||
    combined.includes('internal') ||
    combined.includes('unknown')
  ) {
    return 'تعذر الوصول إلى خوادم السحابة حالياً عبر الشبكة. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
  }

  const shortHint = (code || message).replace(/\s+/g, ' ').trim().slice(0, 48);
  return shortHint
    ? `توقفت المزامنة السحابية مؤقتاً (${shortHint}). اضغط تحديث لإعادة الاتصال.`
    : 'توقفت المزامنة السحابية مؤقتاً. اضغط تحديث لإعادة الاتصال.';
}

const REST_TIMESTAMP_SENTINEL = { __mkRestTimestamp: true } as const;

function encodeFirestoreRestValue(val: any): any {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'object' && (val as any).__mkRestTimestamp === true) {
    return { timestampValue: new Date().toISOString() };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { nullValue: null };
    if (Number.isInteger(val) && Math.abs(val) <= 2_147_483_647) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreRestValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreRestValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function decodeFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('bytesValue' in val) return String(val.bytesValue);
  if ('referenceValue' in val) return String(val.referenceValue);
  if ('arrayValue' in val) {
    const values = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return values.map(decodeFirestoreRestValue);
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return null;
}

export function buildFirestoreRestDocUrl(docPath: string): string | null {
  const projectId = firebaseConfig.projectId;
  const databaseId = (firebaseConfig as any).firestoreDatabaseId || '(default)';
  if (!projectId) return null;
  const encodedPath = docPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodedPath}`;
}

async function readFirestoreDocViaRest(
  docPath: string
): Promise<{ status: 'found' | 'empty'; data?: Record<string, any> } | null> {
  const user = auth.currentUser;
  if (!user || typeof fetch === 'undefined') return null;
  const url = buildFirestoreRestDocUrl(docPath);
  if (!url) return null;

  for (let attempt = 0; attempt < 2; attempt++) {
    const idToken = await user.getIdToken(attempt > 0);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 12_000) : null;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal: controller?.signal,
      });

      if (resp.status === 401 && attempt === 0) {
        continue;
      }
      if (resp.status === 404) {
        return { status: 'empty' };
      }
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        throw new Error(`REST_${resp.status}: ${errBody.slice(0, 180)}`);
      }

      const json = await resp.json();
      const fields = json?.fields || {};
      const decoded: Record<string, any> = {};
      for (const [k, v] of Object.entries(fields)) {
        decoded[k] = decodeFirestoreRestValue(v);
      }
      return { status: 'found', data: decoded };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return null;
}

export async function writeFirestoreDocViaRest(
  docPath: string,
  payloadObj: Record<string, any>
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('unauthenticated: Cannot write document without an authenticated user.');
  }
  if (typeof fetch === 'undefined') return false;
  const baseUrl = buildFirestoreRestDocUrl(docPath);
  if (!baseUrl) return false;

  const fields: Record<string, any> = {};
  const maskParams: string[] = [];
  for (const [k, v] of Object.entries(payloadObj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreRestValue(v);
      maskParams.push(`updateMask.fieldPaths=${encodeURIComponent(k)}`);
    }
  }

  const url = `${baseUrl}?${maskParams.join('&')}`;
  const serializedBody = JSON.stringify({ fields });

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const idToken = await user.getIdToken(attempt > 0);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), FIRESTORE_WRITE_TIMEOUT_MS) : null;
    try {
      const resp = await fetch(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: serializedBody,
        signal: controller?.signal,
      });

      if (resp.status === 401 && attempt === 0) {
        continue;
      }
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        const restErr = new Error(`REST_${resp.status}: ${errBody.slice(0, 180)}`);
        if (resp.status >= 500 && attempt === 0) {
          lastErr = restErr;
          await new Promise((r) => setTimeout(r, 450));
          continue;
        }
        throw restErr;
      }
      return true;
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && isTransientTransportError(err)) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr || new Error('REST_WRITE_FAILED');
}

export async function writeDocWithResilience(
  docRef: ReturnType<typeof doc>,
  docPath: string,
  sdkPayload: Record<string, any>,
  restPayload: Record<string, any>,
  label: string,
  preferRestFirst = false
): Promise<void> {
  if (preferRestFirst && typeof fetch !== 'undefined' && auth.currentUser) {
    try {
      const restOk = await writeFirestoreDocViaRest(docPath, restPayload);
      if (restOk) return;
    } catch (restErr) {
      if (!isTransientTransportError(restErr)) {
        throw restErr;
      }
      // Fall through to SDK write fallback
    }
  }

  try {
    await withWriteTimeout(setDoc(docRef, sdkPayload, { merge: true }), label, 12_000);
  } catch (error) {
    if (isTransientTransportError(error)) {
      try {
        await enableNetwork(firestore);
      } catch {
        // ignore
      }
      const restOk = await writeFirestoreDocViaRest(docPath, restPayload);
      if (restOk) return;
    }
    throw error;
  }
}

/**
 * Offloads a large base64 data string to the user's private `fileBlobs` subcollection (chunking cleanly for LTE).
 * Uses REST-first writes so large binary chunks never saturate Firestore SDK's live WebChannel/Long-Polling sync stream.
 */
export async function offloadBlobToUserCloud(userUid: string, rawBlobId: string, dataUrl: string): Promise<void> {
  const blobId = sanitizeBlobId(rawBlobId);
  const cacheKey = getScopedCacheKey(userUid, blobId);
  const prevCached = blobMemoryCache.get(cacheKey);
  blobMemoryCache.set(cacheKey, dataUrl);

  if (uploadedBlobSet.has(cacheKey) && prevCached === dataUrl) {
    return;
  }

  const blobPath = `users/${userUid}/fileBlobs/${blobId}`;
  try {
    if (dataUrl.length <= CHUNK_SIZE_CHARS) {
      await writeDocWithResilience(
        getUserBlobDocRef(userUid, blobId),
        blobPath,
        {
          dataUrl,
          chunkCount: 1,
          updatedAt: serverTimestamp(),
        },
        {
          dataUrl,
          chunkCount: 1,
          updatedAt: REST_TIMESTAMP_SENTINEL,
        },
        blobId,
        true
      );
    } else {
      const chunkCount = Math.ceil(dataUrl.length / CHUNK_SIZE_CHARS);
      for (let i = 0; i < chunkCount; i++) {
        const chunkData = dataUrl.slice(i * CHUNK_SIZE_CHARS, (i + 1) * CHUNK_SIZE_CHARS);
        const chunkId = sanitizeBlobId(`${blobId}_chunk_${i}`);
        const chunkPath = `users/${userUid}/fileBlobs/${chunkId}`;
        await writeDocWithResilience(
          getUserBlobDocRef(userUid, chunkId),
          chunkPath,
          { data: chunkData, index: i },
          { data: chunkData, index: i },
          chunkId,
          true
        );
      }
      await writeDocWithResilience(
        getUserBlobDocRef(userUid, blobId),
        blobPath,
        {
          chunkCount,
          updatedAt: serverTimestamp(),
        },
        {
          chunkCount,
          updatedAt: REST_TIMESTAMP_SENTINEL,
        },
        blobId,
        true
      );
    }
    uploadedBlobSet.add(cacheKey);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, blobPath);
  }
}

async function readDocDataWithRestFallback(
  getRef: (id: string) => ReturnType<typeof doc>,
  getPath: (id: string) => string,
  docId: string,
  forceServer: boolean
): Promise<Record<string, any> | undefined> {
  try {
    const snap = await getDocPreferServer(getRef(docId), forceServer);
    if (snap.exists()) return snap.data();
    // If cached miss while forceServer wasn't forced, check REST only when needed
    return undefined;
  } catch (err) {
    if (isTransientTransportError(err)) {
      const restRes = await readFirestoreDocViaRest(getPath(docId));
      if (restRes?.status === 'found') {
        return restRes.data;
      }
      return undefined;
    }
    throw err;
  }
}

async function readBlobFromDocRef(
  getRef: (id: string) => ReturnType<typeof doc>,
  getPath: (id: string) => string,
  blobId: string,
  forceServer = false
): Promise<string | undefined> {
  const data = await readDocDataWithRestFallback(getRef, getPath, blobId, forceServer);
  if (!data) return undefined;

  if (data.dataUrl && typeof data.dataUrl === 'string') {
    return data.dataUrl;
  }

  const chunkCount = Number(data.chunkCount) || 0;
  if (chunkCount > 1) {
    const chunkPromises = Array.from({ length: chunkCount }, (_, i) =>
      readDocDataWithRestFallback(getRef, getPath, `${blobId}_chunk_${i}`, forceServer)
    );
    const chunkDatas = await Promise.all(chunkPromises);
    const assembled = chunkDatas
      .map((cd) => (cd?.data ? String(cd.data) : ''))
      .join('');
    if (assembled) return assembled;
  }

  return undefined;
}

/**
 * Fetches an offloaded blob strictly from the signed-in user's private `fileBlobs` subcollection
 * (with read-only legacy fallback ONLY for the verified primary owner email).
 */
export async function fetchBlobFromCloud(blobId: string, forceRefresh = false): Promise<string | undefined> {
  const user = auth.currentUser;
  if (!blobId || !user) return undefined;

  const userUid = user.uid;
  const cacheKey = getScopedCacheKey(userUid, blobId);
  lastBlobFailureReason = null;

  if (!forceRefresh && blobMemoryCache.has(cacheKey)) {
    return blobMemoryCache.get(cacheKey);
  }
  const existing = !forceRefresh ? inFlightBlobFetches.get(cacheKey) : undefined;
  if (existing) {
    return existing;
  }

  const task = (async () => {
    let sawPermissionError = false;
    let sawOfflineError = false;

    // 1. Always check user's private fileBlobs first
    try {
      const privateBlob = await readBlobFromDocRef(
        (id) => getUserBlobDocRef(userUid, id),
        (id) => `users/${userUid}/fileBlobs/${id}`,
        blobId,
        forceRefresh
      );
      if (privateBlob) {
        blobMemoryCache.set(cacheKey, privateBlob);
        uploadedBlobSet.add(cacheKey);
        lastBlobFailureReason = null;
        return privateBlob;
      }
    } catch (err: any) {
      const msg = String(err?.code || err?.message || err);
      if (msg.includes('permission-denied') || msg.includes('REST_403')) sawPermissionError = true;
      if (msg.includes('offline') || msg.includes('unavailable')) sawOfflineError = true;
      console.warn(`Private blob fetch notice for ${blobId}:`, err);
    }

    // 2. For verified primary owner only, migrate legacy mkfiber_shared blob seamlessly on first access
    if (isPrimaryOwnerEmail(user.email)) {
      if (!user.emailVerified) {
        lastBlobFailureReason = 'unverified-email';
        return undefined;
      }
      try {
        const legacyBlob = await readBlobFromDocRef(
          (id) => getLegacySharedBlobDocRef(id),
          (id) => `workspaces/${LEGACY_SHARED_WORKSPACE_ID}/fileBlobs/${id}`,
          blobId,
          forceRefresh
        );
        if (legacyBlob) {
          blobMemoryCache.set(cacheKey, legacyBlob);
          lastBlobFailureReason = null;
          offloadBlobToUserCloud(userUid, blobId, legacyBlob).catch(() => {
            // ignore background migration failure
          });
          return legacyBlob;
        }
      } catch (err: any) {
        const msg = String(err?.code || err?.message || err);
        if (msg.includes('permission-denied')) sawPermissionError = true;
        if (msg.includes('offline') || msg.includes('unavailable')) sawOfflineError = true;
        console.warn(`Legacy blob fetch notice for ${blobId}:`, err);
      }
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      lastBlobFailureReason = 'offline';
    } else if (sawOfflineError) {
      lastBlobFailureReason = 'offline';
    } else if (sawPermissionError) {
      lastBlobFailureReason = 'permission-denied';
    } else {
      lastBlobFailureReason = 'not-found';
    }

    return undefined;
  })();

  inFlightBlobFetches.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightBlobFetches.delete(cacheKey);
  }
}

export async function resolveDocDataUrl(
  docObj?: { dataUrl?: string; blobRef?: string } | null,
  forceRefresh = false
): Promise<string | undefined> {
  if (!docObj) return undefined;
  if (docObj.dataUrl) return docObj.dataUrl;
  if (docObj.blobRef) return fetchBlobFromCloud(docObj.blobRef, forceRefresh);
  return undefined;
}

export async function resolveFileDataUrl(
  file?: { fileData?: string; blobRef?: string } | null,
  forceRefresh = false
): Promise<string | undefined> {
  if (!file) return undefined;
  if (file.fileData) return file.fileData;
  if (file.blobRef) return fetchBlobFromCloud(file.blobRef, forceRefresh);
  return undefined;
}

const ODS_DOC_KEYS: (keyof ODSProject)[] = [
  'odsDocument',
  'bcDocument',
  'attachementDocument',
  'proformaDocument',
  'franchiseDocument',
  'finalInvoiceDocument',
  'paymentReceiptDocument',
  'retenueGarantieReceiptDoc',
];

function collectAllBlobRefs(appDb: AppDatabase): string[] {
  const refs = new Set<string>();
  for (const f of appDb.files || []) {
    if (!f.fileData && f.blobRef) refs.add(f.blobRef);
  }
  for (const p of appDb.odsProjects || []) {
    for (const key of ODS_DOC_KEYS) {
      const docObj = p[key] as ODSProjectAttachedDoc | undefined;
      if (docObj && !docObj.dataUrl && docObj.blobRef) {
        refs.add(docObj.blobRef);
      }
    }
  }
  return Array.from(refs);
}

function computeBlobRefsSignature(refs: string[]): string {
  if (refs.length === 0) return '0';
  const sorted = [...refs].sort();
  return `${sorted.length}:${sorted[0]}:${sorted[sorted.length - 1]}`;
}

/**
 * Background migration for the verified primary owner:
 * copies any legacy mkfiber_shared fileBlobs into users/{uid}/fileBlobs so documents
 * remain available permanently inside the user's own private Firestore tree.
 */
async function scheduleLegacyBlobMigration(userUid: string, appDb: AppDatabase): Promise<void> {
  if (legacyMigrationStartedForUid.has(userUid)) return;
  const blobRefs = collectAllBlobRefs(appDb);
  if (blobRefs.length === 0) return;

  const signature = computeBlobRefsSignature(blobRefs);
  const doneKey = `mkfiber_legacy_blobs_done_${userUid}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage?.getItem(doneKey) === signature) {
      legacyMigrationStartedForUid.add(userUid);
      return;
    }
  } catch {
    // ignore storage access issues
  }

  legacyMigrationStartedForUid.add(userUid);

  try {
    let encounteredQuotaOrFailure = false;
    // Process in small batches of 2 so we never saturate Firestore or block UI
    for (let i = 0; i < blobRefs.length; i += 2) {
      if (auth.currentUser?.uid !== userUid || encounteredQuotaOrFailure) break;
      const batch = blobRefs.slice(i, i + 2);
      await Promise.all(
        batch.map(async (blobId) => {
          try {
            const privateSnap = await getDoc(getUserBlobDocRef(userUid, blobId));
            if (privateSnap.exists()) return;

            const legacyData = await readBlobFromDocRef(
              (id) => getLegacySharedBlobDocRef(id),
              (id) => `workspaces/${LEGACY_SHARED_WORKSPACE_ID}/fileBlobs/${id}`,
              blobId,
              false
            );
            if (legacyData) {
              blobMemoryCache.set(getScopedCacheKey(userUid, blobId), legacyData);
              await offloadBlobToUserCloud(userUid, blobId, legacyData);
            }
          } catch (err) {
            if (isQuotaExceededError(err)) {
              encounteredQuotaOrFailure = true;
            }
          }
        })
      );
    }

    if (!encounteredQuotaOrFailure && auth.currentUser?.uid === userUid) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(doneKey, signature);
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore background migration failure
  }
}

async function offloadDatabaseBlobs(
  userUid: string,
  files: AppFileRecord[],
  odsProjects: ODSProject[]
): Promise<{ files: AppFileRecord[]; odsProjects: ODSProject[] }> {
  const queuedBlobs = new Map<string, string>();

  const processedFiles = files.map((f) => {
    const copy = JSON.parse(JSON.stringify(f)) as AppFileRecord;
    if (copy.fileData && copy.fileData.length > OFFLOAD_THRESHOLD_CHARS) {
      const tailSig = copy.fileData.slice(-16).replace(/[^a-zA-Z0-9]/g, '') || '0';
      const safeId = String(copy.id || 'f').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'f';
      const expectedSuffix = `_${copy.fileData.length}_${tailSig}`;
      const blobId = sanitizeBlobId(
        copy.blobRef || `blob_file_${safeId}${expectedSuffix}`
      );
      const rawData = copy.fileData;
      const existingRef = copy.blobRef;
      copy.blobRef = blobId;
      delete copy.fileData;

      const cacheKey = getScopedCacheKey(userUid, blobId);
      const alreadyKnownInCloud =
        (uploadedBlobSet.has(cacheKey) && blobMemoryCache.get(cacheKey) === rawData) ||
        (existingRef ? existingRef.endsWith(expectedSuffix) : false);

      if (!alreadyKnownInCloud) {
        queuedBlobs.set(blobId, rawData);
      } else {
        blobMemoryCache.set(cacheKey, rawData);
        uploadedBlobSet.add(cacheKey);
      }
    } else if (copy.blobRef && copy.fileData && copy.fileData.length === 0) {
      delete copy.fileData;
    }
    return copy;
  });

  const processedODS = odsProjects.map((p) => {
    const copy = JSON.parse(JSON.stringify(p)) as ODSProject;
    for (const key of ODS_DOC_KEYS) {
      const docObj = copy[key] as ODSProjectAttachedDoc | undefined;
      if (docObj && docObj.dataUrl && docObj.dataUrl.length > OFFLOAD_THRESHOLD_CHARS) {
        const tailSig = docObj.dataUrl.slice(-16).replace(/[^a-zA-Z0-9]/g, '') || '0';
        const safeId = String(copy.id || 'ods').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'ods';
        const expectedSuffix = `_${docObj.dataUrl.length}_${tailSig}`;
        const blobId = sanitizeBlobId(
          docObj.blobRef || `blob_ods_${safeId}_${String(key)}${expectedSuffix}`
        );
        const rawData = docObj.dataUrl;
        const existingRef = docObj.blobRef;
        docObj.blobRef = blobId;
        delete docObj.dataUrl;

        const cacheKey = getScopedCacheKey(userUid, blobId);
        const alreadyKnownInCloud =
          (uploadedBlobSet.has(cacheKey) && blobMemoryCache.get(cacheKey) === rawData) ||
          (existingRef ? existingRef.endsWith(expectedSuffix) : false);

        if (!alreadyKnownInCloud) {
          queuedBlobs.set(blobId, rawData);
        } else {
          blobMemoryCache.set(cacheKey, rawData);
          uploadedBlobSet.add(cacheKey);
        }
      }
    }
    return copy;
  });

  const entries = Array.from(queuedBlobs.entries());
  for (let i = 0; i < entries.length; i += CONCURRENT_BLOB_UPLOADS) {
    const batch = entries.slice(i, i + CONCURRENT_BLOB_UPLOADS);
    await Promise.all(batch.map(([blobId, rawData]) => offloadBlobToUserCloud(userUid, blobId, rawData)));
  }

  return { files: processedFiles, odsProjects: processedODS };
}

/**
 * Synchronously attaches any user-scoped blobs already present in memory cache (0 network latency).
 */
function attachCachedBlobsSync(
  userUid: string,
  files: AppFileRecord[],
  odsProjects: ODSProject[]
): { files: AppFileRecord[]; odsProjects: ODSProject[] } {
  const hydratedFiles = files.map((f) => {
    const copy = { ...f };
    if (!copy.fileData && copy.blobRef) {
      const cached = blobMemoryCache.get(getScopedCacheKey(userUid, copy.blobRef));
      if (cached) copy.fileData = cached;
    }
    return copy;
  });

  const hydratedODS = odsProjects.map((p) => {
    const copy = { ...p };
    for (const key of ODS_DOC_KEYS) {
      const docObj = copy[key] as ODSProjectAttachedDoc | undefined;
      if (docObj && !docObj.dataUrl && docObj.blobRef) {
        const cached = blobMemoryCache.get(getScopedCacheKey(userUid, docObj.blobRef));
        if (cached) {
          (copy as any)[key] = { ...docObj, dataUrl: cached };
        }
      }
    }
    return copy;
  });

  return { files: hydratedFiles, odsProjects: hydratedODS };
}

function hydrateDbFromSnapshotData(userUid: string, data: Record<string, any>): AppDatabase {
  const rawFiles = Array.isArray(data.files) ? (data.files as AppFileRecord[]) : [];
  const rawODS = Array.isArray(data.odsProjects) ? (data.odsProjects as ODSProject[]) : [];
  const fastAttached = attachCachedBlobsSync(userUid, rawFiles, rawODS);

  return {
    version: Number(data.version) || 1,
    lastBackupDate: data.lastSyncedAt || new Date().toISOString(),
    workers: Array.isArray(data.workers) ? data.workers : [],
    worksites: Array.isArray(data.worksites) ? data.worksites : [],
    attendance: Array.isArray(data.attendance) ? data.attendance : [],
    overtime: Array.isArray(data.overtime) ? data.overtime : [],
    payments: Array.isArray(data.payments) ? data.payments : [],
    expenses: Array.isArray(data.expenses) ? data.expenses : [],
    files: fastAttached.files,
    odsProjects: fastAttached.odsProjects,
  };
}

/**
 * Subscribes strictly to the signed-in user's private Firestore document (`users/{uid}/state/current`).
 * Each email / Google account has completely isolated cloud storage.
 * Verified primary owner (`sohaib.mekhiche@gmail.com`) seamlessly retains/migrates legacy `mkfiber_shared` data and blobs.
 */
export function subscribeToLiveDatabase(
  userUid: string,
  userEmail: string | undefined,
  onRemoteUpdate: (cloudDb: AppDatabase) => void,
  onError?: (err: unknown) => void
): () => void {
  const userDocRef = getUserStateDocRef(userUid);
  let isCancelled = false;
  let hasInitialized = false;
  let checkedLegacySync = false;

  const canUseLegacyOwnerMigration =
    isPrimaryOwnerEmail(userEmail) && Boolean(auth.currentUser?.emailVerified);

  const unsubscribe = onSnapshot(
    userDocRef,
    async (snapshot) => {
      if (isCancelled) return;

      // Never treat an unverified local cache snapshot as initial authoritative cloud state
      if (snapshot.metadata?.fromCache && !hasInitialized) {
        return;
      }

      if (snapshot.exists()) {
        const data = snapshot.data();
        if (!data) return;

        // If the user's private state/current already exists on Firestore, NEVER overwrite it from legacy mkfiber_shared
        checkedLegacySync = true;
        hasInitialized = true;
        recordServerBaseline(userUid, data);

        if (!isCancelled) {
          const loadedDb = hydrateDbFromSnapshotData(userUid, data);
          onRemoteUpdate(loadedDb);
          if (canUseLegacyOwnerMigration) {
            scheduleLegacyBlobMigration(userUid, loadedDb);
          }
        }
      } else if (!hasInitialized) {
        // NEVER initialize an empty workspace from an unverified local cache miss!
        if (snapshot.metadata?.fromCache) {
          return;
        }
        hasInitialized = true;
        checkedLegacySync = true;
        try {
          // Double-check live server via REST before assuming workspace is truly brand new
          try {
            const restCheck = await readFirestoreDocViaRest(`users/${userUid}/state/${CLOUD_STATE_DOC_ID}`);
            if (!isCancelled && restCheck?.status === 'found' && restCheck.data) {
              const recoveredDb = hydrateDbFromSnapshotData(userUid, restCheck.data);
              onRemoteUpdate(recoveredDb);
              return;
            }
          } catch {
            // proceed carefully only if server truly has no document
          }

          let initialData: AppDatabase | null = null;

          // Only verified primary owner inherits legacy mkfiber_shared company data
          if (canUseLegacyOwnerMigration) {
            try {
              const legacySnap = await getDoc(getLegacySharedDatabaseDocRef());
              if (legacySnap.exists() && legacySnap.data()) {
                initialData = hydrateDbFromSnapshotData(userUid, legacySnap.data()!);
              }
            } catch {
              // ignore legacy fallback error
            }
          }

          // Any other email starts cleanly with its own completely empty isolated workspace
          if (!initialData) {
            initialData = createEmptyDatabase();
          }

          await saveLiveDatabase(initialData, userUid, userEmail);
          if (!isCancelled) {
            onRemoteUpdate(initialData);
            if (canUseLegacyOwnerMigration) {
              scheduleLegacyBlobMigration(userUid, initialData);
            }
          }
        } catch (initErr) {
          hasInitialized = false;
          console.warn('Initial private database setup notice:', initErr);
          if (!isCancelled && onError) onError(initErr);
        }
      }
    },
    (err) => {
      const path = `users/${userUid}/state/${CLOUD_STATE_DOC_ID}`;
      const errInfo = buildFirestoreErrorInfo(err, OperationType.GET, path);
      console.warn('Live Firestore onSnapshot listener notice:', JSON.stringify(errInfo));
      if (!isCancelled && onError) onError(err);
    }
  );

  return () => {
    isCancelled = true;
    try {
      unsubscribe();
    } catch {
      // ignore cleanup errors
    }
  };
}

function getLocalBackupDateKey(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Saves database updates strictly to the signed-in user's private Firestore tree (`users/{uid}/state/current`).
 * Includes a safety guard preventing accidental empty/stale overwrites and stores at most 1 daily backup snapshot.
 */
export async function saveLiveDatabase(
  appDb: AppDatabase,
  userUid?: string,
  userEmail?: string,
  options?: { allowDestructiveOverwrite?: boolean }
): Promise<void> {
  const effectiveUid = userUid || auth.currentUser?.uid;
  if (!effectiveUid) {
    throw new Error('Cannot save database without an authenticated user.');
  }

  const incomingEntityCount = computeEntityCount(appDb);
  const baseline = serverBaselineMap.get(effectiveUid);
  if (
    baseline &&
    baseline.entityCount >= 3 &&
    incomingEntityCount === 0 &&
    !options?.allowDestructiveOverwrite
  ) {
    throw new Error('destructive-overwrite-blocked: تم إيقاف الحفظ التلقائي لحماية بياناتك السحابية من المسح بنسخة فارغة.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      await enableNetwork(firestore);
    } catch {
      // ignore if already enabled
    }
  }

  const targetDocRef = getUserStateDocRef(effectiveUid);
  const path = `users/${effectiveUid}/state/${CLOUD_STATE_DOC_ID}`;

  const cleanWorkers = (appDb.workers || []).map((w) => JSON.parse(JSON.stringify(w)));
  const cleanWorksites = (appDb.worksites || []).map((ws) => JSON.parse(JSON.stringify(ws)));
  const cleanAttendance = (appDb.attendance || []).map((a) => JSON.parse(JSON.stringify(a)));
  const cleanOvertime = (appDb.overtime || []).map((o) => JSON.parse(JSON.stringify(o)));
  const cleanPayments = (appDb.payments || []).map((p) => JSON.parse(JSON.stringify(p)));
  const cleanExpenses = (appDb.expenses || []).map((e) => JSON.parse(JSON.stringify(e)));

  const { files: offloadedFiles, odsProjects: offloadedODS } = await offloadDatabaseBlobs(
    effectiveUid,
    appDb.files || [],
    appDb.odsProjects || []
  );

  const now = Date.now();
  const minNextVersion = Math.max(appDb.version || 1, baseline?.version || 1) + 1;
  const basePayload = {
    updatedByUid: effectiveUid,
    updatedByEmail: userEmail || auth.currentUser?.email || '',
    version: minNextVersion,
    lastSyncedAt: new Date(now).toISOString(),
    lastEditedAtMs: now,
    workers: cleanWorkers,
    worksites: cleanWorksites,
    attendance: cleanAttendance,
    overtime: cleanOvertime,
    payments: cleanPayments,
    expenses: cleanExpenses,
    files: offloadedFiles,
    odsProjects: offloadedODS,
  };

  try {
    await writeDocWithResilience(
      targetDocRef,
      path,
      { ...basePayload, updatedAt: serverTimestamp() },
      { ...basePayload, updatedAt: REST_TIMESTAMP_SENTINEL },
      'state_current'
    );

    serverBaselineMap.set(effectiveUid, {
      version: minNextVersion,
      lastEditedAtMs: now,
      entityCount: incomingEntityCount,
    });

    // Save at most 1 non-blocking daily safety snapshot in users/{uid}/state/backup_YYYY-MM-DD
    if (incomingEntityCount > 0) {
      const todayKey = getLocalBackupDateKey();
      const memKey = `${effectiveUid}::${todayKey}`;
      const storageKey = `mkfiber_daily_backup_${effectiveUid}`;
      let alreadyBackedUpToday = dailyBackupSavedSet.has(memKey);
      if (!alreadyBackedUpToday) {
        try {
          alreadyBackedUpToday =
            typeof window !== 'undefined' && window.localStorage?.getItem(storageKey) === todayKey;
        } catch {
          alreadyBackedUpToday = false;
        }
      }
      if (!alreadyBackedUpToday) {
        dailyBackupSavedSet.add(memKey);
        const backupDocId = `backup_${todayKey}`;
        const backupPath = `users/${effectiveUid}/state/${backupDocId}`;
        writeDocWithResilience(
          doc(firestore, 'users', effectiveUid, 'state', backupDocId),
          backupPath,
          { ...basePayload, backupDate: todayKey, updatedAt: serverTimestamp() },
          { ...basePayload, backupDate: todayKey, updatedAt: REST_TIMESTAMP_SENTINEL },
          backupDocId
        )
          .then(() => {
            try {
              if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem(storageKey, todayKey);
              }
            } catch {
              // ignore
            }
          })
          .catch(() => {
            dailyBackupSavedSet.delete(memKey);
          });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CloudBackupSummary {
  id: string;
  label?: string;
  date: string;
  version: number;
  lastSyncedAt: string;
  workersCount: number;
  worksitesCount: number;
  odsCount: number;
  attendanceCount?: number;
}

/**
 * Lists all cloud snapshots stored under `users/{uid}/state/*` (and legacy shared state for verified primary owner).
 * Called strictly on demand when the user opens Cloud Safety Snapshots.
 */
export async function listCloudBackupSnapshots(userUid?: string): Promise<CloudBackupSummary[]> {
  const user = auth.currentUser;
  const effectiveUid = userUid || user?.uid;
  if (!effectiveUid) return [];
  const colRef = collection(firestore, 'users', effectiveUid, 'state');
  const list: CloudBackupSummary[] = [];

  try {
    const snap = await getDocs(query(colRef, limit(50)));
    snap.forEach((docSnap) => {
      if (docSnap.id === CLOUD_STATE_DOC_ID) return;
      const d = docSnap.data() || {};
      const dateStr = String(
        d.backupDate ||
          (docSnap.id.startsWith('backup_') ? docSnap.id.replace(/^backup_/, '') : '') ||
          String(d.lastSyncedAt || '').slice(0, 10) ||
          docSnap.id
      );
      list.push({
        id: docSnap.id,
        label: docSnap.id.startsWith('backup_') ? undefined : docSnap.id,
        date: dateStr,
        version: Number(d.version) || 1,
        lastSyncedAt: String(d.lastSyncedAt || ''),
        workersCount: Array.isArray(d.workers) ? d.workers.length : 0,
        worksitesCount: Array.isArray(d.worksites) ? d.worksites.length : 0,
        odsCount: Array.isArray(d.odsProjects) ? d.odsProjects.length : 0,
        attendanceCount: Array.isArray(d.attendance) ? d.attendance.length : 0,
      });
    });
  } catch (error) {
    console.warn('List cloud backup snapshots notice:', error);
  }

  // Also check legacy shared workspace if verified primary owner
  if (user && isPrimaryOwnerEmail(user.email) && user.emailVerified) {
    try {
      const legSnap = await getDocPreferServer(getLegacySharedDatabaseDocRef(), true);
      if (legSnap.exists() && legSnap.data()) {
        const d = legSnap.data()!;
        const syncedStr = String(d.lastSyncedAt || '');
        list.push({
          id: '__legacy_shared__',
          label: 'المساحة المشتركة السابقة (mkfiber_shared)',
          date: syncedStr.slice(0, 10) || '—',
          version: Number(d.version) || 1,
          lastSyncedAt: syncedStr,
          workersCount: Array.isArray(d.workers) ? d.workers.length : 0,
          worksitesCount: Array.isArray(d.worksites) ? d.worksites.length : 0,
          odsCount: Array.isArray(d.odsProjects) ? d.odsProjects.length : 0,
          attendanceCount: Array.isArray(d.attendance) ? d.attendance.length : 0,
        });
      }
    } catch {
      // ignore if unavailable
    }
  }

  return list.sort((a, b) => (b.lastSyncedAt || b.date).localeCompare(a.lastSyncedAt || a.date));
}

/**
 * Loads a specific cloud safety snapshot from `users/{uid}/state/{backupDocId}` or legacy shared workspace.
 */
export async function loadCloudBackupSnapshot(
  backupDocId: string,
  userUid?: string
): Promise<AppDatabase | null> {
  const user = auth.currentUser;
  const effectiveUid = userUid || user?.uid;
  if (!effectiveUid || !backupDocId) return null;

  if (backupDocId === '__legacy_shared__') {
    if (!user || !isPrimaryOwnerEmail(user.email) || !user.emailVerified) return null;
    try {
      const legSnap = await getDocPreferServer(getLegacySharedDatabaseDocRef(), true);
      if (!legSnap.exists() || !legSnap.data()) return null;
      return hydrateDbFromSnapshotData(effectiveUid, legSnap.data()!);
    } catch {
      return null;
    }
  }

  const ref = doc(firestore, 'users', effectiveUid, 'state', backupDocId);
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists() || !snap.data()) return null;
    return hydrateDbFromSnapshotData(effectiveUid, snap.data()!);
  } catch {
    const snap = await getDoc(ref);
    if (!snap.exists() || !snap.data()) return null;
    return hydrateDbFromSnapshotData(effectiveUid, snap.data()!);
  }
}

export interface LiveFetchResult {
  status: 'found' | 'empty' | 'error';
  db: AppDatabase | null;
  version?: number;
  lastEditedAtMs?: number;
  error?: unknown;
}

/**
 * Fetches live database from Firestore (preferring server when forceServer = true)
 * and distinguishes empty cloud workspace vs connection/permission error.
 */
export async function fetchLiveDatabaseDetailed(
  userUid?: string,
  userEmail?: string,
  forceServer = true
): Promise<LiveFetchResult> {
  const effectiveUid = userUid || auth.currentUser?.uid;
  if (!effectiveUid) {
    return { status: 'error', db: null, error: new Error('unauthenticated') };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      await enableNetwork(firestore);
    } catch {
      // ignore
    }
    try {
      await auth.currentUser?.getIdToken();
    } catch {
      // ignore
    }
  }

  const targetDocRef = getUserStateDocRef(effectiveUid);
  const path = `users/${effectiveUid}/state/${CLOUD_STATE_DOC_ID}`;
  try {
    let snapshot;
    try {
      snapshot = forceServer
        ? await withWriteTimeout(getDocFromServer(targetDocRef), 'fetch_server_state', 10_000)
        : await getDoc(targetDocRef);
    } catch (firstErr) {
      if (forceServer && isTransientTransportError(firstErr)) {
        await new Promise((r) => setTimeout(r, 400));
        try {
          await enableNetwork(firestore);
        } catch {
          // ignore
        }
        try {
          snapshot = await withWriteTimeout(getDocFromServer(targetDocRef), 'fetch_server_state_retry', 10_000);
        } catch (retryErr) {
          // Fallback to authenticated Firestore REST GET if WebChannel/SDK stream stalls on mobile LTE
          if (isTransientTransportError(retryErr)) {
            const restRes = await readFirestoreDocViaRest(path);
            if (restRes) {
              if (restRes.status === 'found' && restRes.data) {
                recordServerBaseline(effectiveUid, restRes.data);
                return {
                  status: 'found',
                  db: hydrateDbFromSnapshotData(effectiveUid, restRes.data),
                  version: Number(restRes.data.version) || 1,
                  lastEditedAtMs: Number(restRes.data.lastEditedAtMs) || 0,
                };
              }
              return { status: 'empty', db: null };
            }
          }
          throw retryErr;
        }
      } else {
        throw firstErr;
      }
    }

    if (snapshot.exists() && snapshot.data()) {
      const data = snapshot.data()!;
      recordServerBaseline(effectiveUid, data);
      return {
        status: 'found',
        db: hydrateDbFromSnapshotData(effectiveUid, data),
        version: Number(data.version) || 1,
        lastEditedAtMs: Number(data.lastEditedAtMs) || 0,
      };
    }

    const effectiveEmail = userEmail || auth.currentUser?.email;
    if (isPrimaryOwnerEmail(effectiveEmail) && auth.currentUser?.emailVerified) {
      const legacySnap = await getDocPreferServer(getLegacySharedDatabaseDocRef(), forceServer);
      if (legacySnap.exists() && legacySnap.data()) {
        const legacyData = legacySnap.data()!;
        return {
          status: 'found',
          db: hydrateDbFromSnapshotData(effectiveUid, legacyData),
          version: Number(legacyData.version) || 1,
          lastEditedAtMs: Number(legacyData.lastEditedAtMs) || 0,
        };
      }
    }

    return { status: 'empty', db: null };
  } catch (error) {
    const errInfo = buildFirestoreErrorInfo(error, OperationType.GET, path);
    console.warn('Cloud fetch notice:', JSON.stringify(errInfo));
    return { status: 'error', db: null, error };
  }
}

/**
 * Fetches the current live database once for the signed-in user (`users/{uid}/state/current`).
 */
export async function fetchLiveDatabase(
  userUid?: string,
  userEmail?: string,
  forceServer = false
): Promise<AppDatabase | null> {
  const result = await fetchLiveDatabaseDetailed(userUid, userEmail, forceServer);
  return result.db;
}

