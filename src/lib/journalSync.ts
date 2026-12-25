import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadString,
} from 'firebase/storage';
import {
  auth,
  buildFirestoreErrorInfo,
  enableNetwork,
  firestore,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import {
  buildFirestoreRestDocUrl,
  decodeFirestoreRestValue,
  fetchBlobFromCloud,
  isTransientTransportError,
  offloadBlobToUserCloud,
  writeDocWithResilience,
} from './cloudSync';
import { JournalAttachment, JournalEntry } from '../types';
import { compareJournalEntriesDesc } from '../utils/journalHelpers';

const STORAGE_UPLOAD_TIMEOUT_MS = 8_000;
const FIRESTORE_REST_LIST_TIMEOUT_MS = 12_000;

// In-memory local preview cache keyed by attachment ID or blobRef so newly added attachments render instantaneously
const journalAttachmentMemoryCache = new Map<string, string>();
let storageUnavailableForSession = false;

export function clearJournalCache(): void {
  journalAttachmentMemoryCache.clear();
  storageUnavailableForSession = false;
}

export function getJournalEntryDocRef(userUid: string, entryId: string) {
  return doc(firestore, 'users', userUid, 'journalEntries', entryId);
}

function sanitizeIdPart(raw: string): string {
  const cleaned = String(raw || '').replace(/[^a-zA-Z0-9_.:@-]/g, '_').slice(0, 120);
  return cleaned || `item_${Date.now()}`;
}

function normalizeJournalEntryFromRaw(raw: Record<string, any>): JournalEntry | null {
  if (!raw || !raw.id || !raw.worksiteId) return null;
  const rawAttachments = Array.isArray(raw.attachments) ? raw.attachments : [];
  const attachments: JournalAttachment[] = rawAttachments
    .filter((a: any) => a && typeof a === 'object' && a.id)
    .map((a: any) => ({
      id: String(a.id),
      name: String(a.name || a.fileName || 'مرفق'),
      fileName: a.fileName ? String(a.fileName) : undefined,
      fileType: a.fileType === 'pdf' ? 'pdf' : a.fileType === 'document' ? 'document' : 'image',
      mimeType: a.mimeType ? String(a.mimeType) : undefined,
      fileSize: typeof a.fileSize === 'number' ? a.fileSize : undefined,
      storageType:
        a.storageType === 'firebase_storage' || a.storageType === 'firestore_blob'
          ? a.storageType
          : 'inline',
      storagePath: a.storagePath ? String(a.storagePath) : undefined,
      downloadUrl: a.downloadUrl ? String(a.downloadUrl) : undefined,
      blobRef: a.blobRef ? String(a.blobRef) : undefined,
      dataUrl: a.dataUrl ? String(a.dataUrl) : journalAttachmentMemoryCache.get(String(a.id)),
      uploadedAt: String(a.uploadedAt || raw.createdAt || new Date().toISOString()),
    }));

  return {
    id: String(raw.id),
    worksiteId: String(raw.worksiteId),
    userId: String(raw.userId || ''),
    date: String(raw.date || ''),
    time: String(raw.time || '00:00'),
    title: String(raw.title || 'تسجيل في دفتر اليومية'),
    eventType: (raw.eventType || 'observations') as JournalEntry['eventType'],
    summary: String(raw.summary || ''),
    description: String(raw.description || ''),
    arabicText: raw.arabicText ? String(raw.arabicText) : undefined,
    frenchText: raw.frenchText ? String(raw.frenchText) : undefined,
    preferredLang: raw.preferredLang === 'fr' ? 'fr' : 'ar',
    observations: raw.observations ? String(raw.observations) : undefined,
    rawInputText: raw.rawInputText ? String(raw.rawInputText) : undefined,
    inputMethod: raw.inputMethod === 'voice' || raw.inputMethod === 'ai' ? raw.inputMethod : 'manual',
    attachments,
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || raw.createdAt || new Date().toISOString()),
    aiGenerated: Boolean(raw.aiGenerated),
  };
}

/**
 * Compresses large camera images cleanly before uploading to Firebase Storage / Firestore Blobs.
 */
export async function compressJournalImageDataUrl(dataUrl: string, maxDim = 1400, quality = 0.8): Promise<string> {
  if (typeof window === 'undefined' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  if (dataUrl.length <= 280_000) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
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
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Uploads a journal attachment primarily to Firebase Storage, with automatic seamless fallback
 * to chunked Firestore `users/{uid}/fileBlobs` if Storage rules/CORS/timeout prevent direct Storage writes.
 */
async function uploadJournalAttachment(
  userUid: string,
  worksiteId: string,
  entryId: string,
  att: JournalAttachment
): Promise<JournalAttachment> {
  if (att.dataUrl) {
    journalAttachmentMemoryCache.set(att.id, att.dataUrl);
  }

  // Already persisted in cloud without pending local dataUrl replacement
  if ((att.storageType === 'firebase_storage' && att.downloadUrl) || (att.storageType === 'firestore_blob' && att.blobRef && !att.dataUrl)) {
    const stripped = { ...att };
    delete stripped.dataUrl;
    return stripped;
  }

  if (!att.dataUrl) {
    return att;
  }

  const optimizedDataUrl =
    att.fileType === 'image' ? await compressJournalImageDataUrl(att.dataUrl) : att.dataUrl;
  journalAttachmentMemoryCache.set(att.id, optimizedDataUrl);

  const safeWorksite = sanitizeIdPart(worksiteId);
  const safeEntry = sanitizeIdPart(entryId);
  const safeAttId = sanitizeIdPart(att.id);

  // Attempt 1: Firebase Storage (when available & permitted)
  if (!storageUnavailableForSession) {
    const storagePath = `users/${userUid}/journalAttachments/${safeWorksite}/${safeEntry}/${safeAttId}`;
    try {
      const objRef = storageRef(storage, storagePath);
      const uploadTask = (async () => {
        await uploadString(objRef, optimizedDataUrl, 'data_url', {
          contentType: att.mimeType || (att.fileType === 'pdf' ? 'application/pdf' : 'image/jpeg'),
        });
        return await getDownloadURL(objRef);
      })();

      const timeoutTask = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('storage-timeout')), STORAGE_UPLOAD_TIMEOUT_MS)
      );

      const downloadUrl = await Promise.race([uploadTask, timeoutTask]);
      const result: JournalAttachment = {
        id: att.id,
        name: att.name,
        fileName: att.fileName,
        fileType: att.fileType,
        mimeType: att.mimeType,
        fileSize: att.fileSize,
        storageType: 'firebase_storage',
        storagePath,
        downloadUrl,
        uploadedAt: att.uploadedAt || new Date().toISOString(),
      };
      return result;
    } catch (storageErr: any) {
      const msg = String(storageErr?.code || storageErr?.message || storageErr).toLowerCase();
      if (msg.includes('unauthorized') || msg.includes('forbidden') || msg.includes('403') || msg.includes('cors')) {
        storageUnavailableForSession = true;
      }
      console.warn('Firebase Storage attachment upload falling back to Firestore Blob:', msg);
    }
  }

  // Attempt 2: Guaranteed user-scoped Firestore chunked blob storage (`users/{uid}/fileBlobs/{blobId}`)
  const blobRef = sanitizeIdPart(`jrn_${safeWorksite}_${safeEntry}_${safeAttId}`);
  await offloadBlobToUserCloud(userUid, blobRef, optimizedDataUrl);
  journalAttachmentMemoryCache.set(blobRef, optimizedDataUrl);

  return {
    id: att.id,
    name: att.name,
    fileName: att.fileName,
    fileType: att.fileType,
    mimeType: att.mimeType,
    fileSize: att.fileSize,
    storageType: 'firestore_blob',
    blobRef,
    uploadedAt: att.uploadedAt || new Date().toISOString(),
  };
}

/**
 * Resolves a journal attachment URL across memory cache, Firebase Storage downloadUrl, or Firestore Blob.
 */
export async function resolveJournalAttachmentUrl(att: JournalAttachment): Promise<string | undefined> {
  if (att.dataUrl) return att.dataUrl;
  const cachedById = journalAttachmentMemoryCache.get(att.id);
  if (cachedById) return cachedById;

  if (att.downloadUrl) {
    return att.downloadUrl;
  }

  if (att.blobRef) {
    const cachedByBlob = journalAttachmentMemoryCache.get(att.blobRef);
    if (cachedByBlob) return cachedByBlob;
    const fetched = await fetchBlobFromCloud(att.blobRef);
    if (fetched) {
      journalAttachmentMemoryCache.set(att.id, fetched);
      journalAttachmentMemoryCache.set(att.blobRef, fetched);
      return fetched;
    }
  }

  if (att.storagePath) {
    try {
      const url = await getDownloadURL(storageRef(storage, att.storagePath));
      return url;
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function buildSanitizedFirestoreEntryPayload(userUid: string, entry: JournalEntry, uploadedAttachments: JournalAttachment[]): Record<string, any> {
  const cleanAttachments = uploadedAttachments.slice(0, 20).map((att) => {
    const out: Record<string, any> = {
      id: att.id,
      name: (att.name || 'مرفق').slice(0, 200),
      fileType: att.fileType,
      storageType: att.storageType,
      uploadedAt: att.uploadedAt || new Date().toISOString(),
    };
    if (att.fileName) out.fileName = att.fileName.slice(0, 200);
    if (att.mimeType) out.mimeType = att.mimeType.slice(0, 120);
    if (typeof att.fileSize === 'number') out.fileSize = att.fileSize;
    if (att.storagePath) out.storagePath = att.storagePath;
    if (att.downloadUrl) out.downloadUrl = att.downloadUrl;
    if (att.blobRef) out.blobRef = att.blobRef;
    return out;
  });

  const payload: Record<string, any> = {
    id: entry.id,
    worksiteId: entry.worksiteId,
    userId: userUid,
    date: entry.date.slice(0, 10),
    time: entry.time.slice(0, 10),
    title: entry.title.trim().slice(0, 300),
    eventType: entry.eventType,
    summary: (entry.summary || '').trim().slice(0, 1500),
    description: (entry.description || '').trim().slice(0, 20000),
    attachments: cleanAttachments,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt || new Date().toISOString(),
  };

  if (entry.arabicText !== undefined) payload.arabicText = entry.arabicText.slice(0, 20000);
  if (entry.frenchText !== undefined) payload.frenchText = entry.frenchText.slice(0, 20000);
  if (entry.preferredLang) payload.preferredLang = entry.preferredLang;
  if (entry.observations !== undefined) payload.observations = entry.observations.slice(0, 5000);
  if (entry.rawInputText !== undefined) payload.rawInputText = entry.rawInputText.slice(0, 20000);
  if (entry.inputMethod) payload.inputMethod = entry.inputMethod;
  if (typeof entry.aiGenerated === 'boolean') payload.aiGenerated = entry.aiGenerated;

  return payload;
}

/**
 * Saves (create or update) a JournalEntry in `users/{uid}/journalEntries/{entryId}` using resilient
 * Storage/Blob attachment offloading and Firestore REST+SDK fallback.
 */
export async function saveJournalEntryToCloud(userUid: string, entry: JournalEntry): Promise<JournalEntry> {
  if (!userUid) {
    throw new Error('Cannot save journal entry without an authenticated user.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      await enableNetwork(firestore);
    } catch {
      // ignore
    }
  }

  // Upload attachments sequentially/in small batches so nothing fails on slow LTE
  const uploadedAttachments: JournalAttachment[] = [];
  for (const att of entry.attachments || []) {
    const persisted = await uploadJournalAttachment(userUid, entry.worksiteId, entry.id, att);
    uploadedAttachments.push(persisted);
  }

  const normalizedEntry: JournalEntry = {
    ...entry,
    userId: userUid,
    attachments: uploadedAttachments,
    updatedAt: entry.updatedAt || new Date().toISOString(),
  };

  const docPath = `users/${userUid}/journalEntries/${entry.id}`;
  const docRef = getJournalEntryDocRef(userUid, entry.id);
  const payload = buildSanitizedFirestoreEntryPayload(userUid, normalizedEntry, uploadedAttachments);

  try {
    await writeDocWithResilience(docRef, docPath, payload, payload, `journal_${entry.id}`, false);
    return normalizedEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

async function deleteFirestoreDocViaRest(docPath: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || typeof fetch === 'undefined') return false;
  const url = buildFirestoreRestDocUrl(docPath);
  if (!url) return false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const idToken = await user.getIdToken(attempt > 0);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 10_000) : null;
    try {
      const resp = await fetch(url, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        signal: controller?.signal,
      });
      if (resp.status === 401 && attempt === 0) continue;
      if (resp.status === 404 || resp.ok) return true;
      const body = await resp.text().catch(() => '');
      throw new Error(`REST_${resp.status}: ${body.slice(0, 150)}`);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return false;
}

/**
 * Deletes a JournalEntry document and cleans up Firebase Storage objects (best effort).
 */
export async function deleteJournalEntryFromCloud(
  userUid: string,
  entryId: string,
  entrySnapshot?: JournalEntry
): Promise<void> {
  if (!userUid || !entryId) return;
  const docPath = `users/${userUid}/journalEntries/${entryId}`;
  const docRef = getJournalEntryDocRef(userUid, entryId);

  try {
    await deleteDoc(docRef);
  } catch (error) {
    if (isTransientTransportError(error)) {
      const restDeleted = await deleteFirestoreDocViaRest(docPath);
      if (!restDeleted) {
        handleFirestoreError(error, OperationType.DELETE, docPath);
      }
    } else {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  }

  // Best-effort cleanup of Firebase Storage files if any
  if (entrySnapshot?.attachments?.length) {
    for (const att of entrySnapshot.attachments) {
      if (att.storageType === 'firebase_storage' && att.storagePath) {
        deleteObject(storageRef(storage, att.storagePath)).catch(() => {
          // ignore cleanup failure
        });
      }
    }
  }
}

/**
 * Fetches all journal entries for a user via Firestore REST API (used as fallback when WebChannel stalls).
 */
export async function fetchJournalEntriesFromCloud(userUid: string): Promise<JournalEntry[]> {
  const path = `users/${userUid}/journalEntries`;
  try {
    const colRef = collection(firestore, 'users', userUid, 'journalEntries');
    const snap = await Promise.race([
      getDocsFromServer(colRef),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('sync-timeout:journal_list')), 9000)),
    ]);
    const list: JournalEntry[] = [];
    snap.forEach((docSnap) => {
      const normalized = normalizeJournalEntryFromRaw(docSnap.data());
      if (normalized) list.push(normalized);
    });
    return list.sort(compareJournalEntriesDesc);
  } catch (err) {
    if (!isTransientTransportError(err)) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }

  // REST collection fallback
  const user = auth.currentUser;
  const baseUrl = buildFirestoreRestDocUrl(path);
  if (!user || !baseUrl || typeof fetch === 'undefined') return [];

  try {
    const idToken = await user.getIdToken();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), FIRESTORE_REST_LIST_TIMEOUT_MS) : null;
    try {
      const resp = await fetch(`${baseUrl}?pageSize=500`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
        signal: controller?.signal,
      });
      if (!resp.ok) return [];
      const json = await resp.json();
      const docs = Array.isArray(json?.documents) ? json.documents : [];
      const list: JournalEntry[] = [];
      for (const docItem of docs) {
        const fields = docItem?.fields || {};
        const decoded: Record<string, any> = {};
        for (const [k, v] of Object.entries(fields)) {
          decoded[k] = decodeFirestoreRestValue(v);
        }
        const normalized = normalizeJournalEntryFromRaw(decoded);
        if (normalized) list.push(normalized);
      }
      return list.sort(compareJournalEntriesDesc);
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return [];
  }
}

/**
 * Real-time listener strictly scoped to the signed-in user's `users/{uid}/journalEntries` subcollection.
 * Uses handleFirestoreError-compatible JSON context on permission errors.
 */
export function subscribeToJournalEntries(
  userUid: string,
  onUpdate: (entries: JournalEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `users/${userUid}/journalEntries`;
  const colRef = collection(firestore, 'users', userUid, 'journalEntries');
  let isCancelled = false;

  const unsubscribe = onSnapshot(
    colRef,
    (snapshot) => {
      if (isCancelled) return;
      const entriesMap = new Map<string, JournalEntry>();
      snapshot.forEach((docSnap) => {
        const parsed = normalizeJournalEntryFromRaw(docSnap.data());
        if (parsed && !entriesMap.has(parsed.id)) {
          entriesMap.set(parsed.id, parsed);
        }
      });
      onUpdate(Array.from(entriesMap.values()).sort(compareJournalEntriesDesc));
    },
    (err) => {
      const errInfo = buildFirestoreErrorInfo(err, OperationType.LIST, path);
      console.warn('Journal Firestore listener notice:', JSON.stringify(errInfo));
      if (!isCancelled && onError) {
        onError(err);
      }
    }
  );

  // Also ensure `setDoc` stays used without unused import warning if needed
  void setDoc;

  return () => {
    isCancelled = true;
    try {
      unsubscribe();
    } catch {
      // ignore
    }
  };
}
