import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AccountStatus,
  ActiveSessionRecord,
  AdminAuditLogRecord,
  AdminMemberRecord,
  AppGlobalConfig,
  SubscriberRecord,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../types';
import {
  buildFirestoreErrorInfo,
  firestore,
  handleFirestoreError,
  OperationType,
} from './firebase';

export const BOOTSTRAP_ADMIN_EMAIL = 'sohaib.mekhiche@gmail.com';
export const ADMIN_WHATSAPP_URL = 'https://wa.me/213662340797?s=p';

export const DEFAULT_APP_CONFIG: AppGlobalConfig = {
  id: 'settings',
  maintenanceMode: false,
  maintenanceMessage: 'التطبيق في وضع الصيانة الدورية حالياً لتحسين الأداء. يرجى المحاولة لاحقاً.',
  allowNewRegistrations: true,
  requireAdminApproval: false,
  defaultTrialDays: 14,
  announcementEnabled: false,
  announcementText: '',
  announcementType: 'info',
  featureAiScannerEnabled: true,
  featureJournalEnabled: true,
  featureCloudSyncEnabled: true,
};

export function isBootstrapAdminUser(
  user: { email?: string | null; emailVerified?: boolean } | null | undefined
): boolean {
  if (!user?.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIsoDate(baseIso: string, days: number): string {
  const parsed = baseIso && /^\d{4}-\d{2}-\d{2}$/.test(baseIso)
    ? new Date(`${baseIso}T12:00:00`)
    : new Date();
  parsed.setDate(parsed.getDate() + days);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toDateFromFirestore(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  if (typeof (value as any)?.toDate === 'function') {
    try {
      return (value as any).toDate();
    } catch {
      return null;
    }
  }
  if (typeof (value as any)?.seconds === 'number') {
    return new Date((value as any).seconds * 1000);
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const dt = new Date(value);
    return isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

export function getDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  let os = 'Web';
  if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipad/i.test(ua)) os = 'iPad';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/macintosh|mac os x/i.test(ua)) os = 'Mac';
  else if (/linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/edg/i.test(ua)) browser = 'Edge';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) browser = 'Safari';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';

  return `${os} · ${browser}`.slice(0, 150);
}

const DEVICE_ID_STORAGE_KEY = 'mkfiber_device_id';
const SESSION_ID_STORAGE_PREFIX = 'mkfiber_active_sid_';
let inMemoryDeviceId = '';
const inMemorySessionIds = new Map<string, string>();

export function getOrCreateDeviceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && /^[a-zA-Z0-9_-]{6,32}$/.test(existing)) {
        return existing;
      }
      const created = `d_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
      return created;
    }
  } catch {
    // fallback if storage is blocked
  }
  if (!inMemoryDeviceId) {
    inMemoryDeviceId = `d_${Math.random().toString(36).slice(2, 10)}`;
  }
  return inMemoryDeviceId;
}

export function getStoredSessionId(uid: string): string {
  if (!uid) return '';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const val = window.localStorage.getItem(`${SESSION_ID_STORAGE_PREFIX}${uid}`);
      if (val && /^[a-zA-Z0-9_.-]{8,128}$/.test(val)) return val;
    }
  } catch {
    // ignore
  }
  return inMemorySessionIds.get(uid) || '';
}

export function setStoredSessionId(uid: string, sessionId: string): void {
  if (!uid || !sessionId) return;
  inMemorySessionIds.set(uid, sessionId);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${SESSION_ID_STORAGE_PREFIX}${uid}`, sessionId);
    }
  } catch {
    // ignore
  }
}

export function clearStoredSessionId(uid: string): void {
  if (!uid) return;
  inMemorySessionIds.delete(uid);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(`${SESSION_ID_STORAGE_PREFIX}${uid}`);
    }
  } catch {
    // ignore
  }
}

export function generateSessionId(uid: string, deviceId?: string): string {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'user';
  const safeDev = (deviceId || getOrCreateDeviceId()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'dev';
  const rand = Math.random().toString(36).slice(2, 7);
  return `${safeUid}_${safeDev}_${Date.now().toString(36)}_${rand}`.slice(0, 120);
}

export function isSubscriptionExpired(sub: SubscriberRecord | null | undefined): boolean {
  if (!sub) return false;
  if (sub.role === 'admin' || sub.subscriptionPlan === 'lifetime') return false;
  if (sub.subscriptionStatus === 'expired' || sub.subscriptionStatus === 'suspended') return true;
  if (!sub.subscriptionExpiresAt) return false;
  const today = getTodayIsoDate();
  return sub.subscriptionExpiresAt < today;
}

export function getSubscriberAccessBlockReason(
  sub: SubscriberRecord | null,
  config: AppGlobalConfig,
  isAdminUser: boolean
): { blocked: boolean; reason: 'maintenance' | 'banned' | 'suspended' | 'pending' | 'expired' | null; message: string } {
  if (isAdminUser) {
    return { blocked: false, reason: null, message: '' };
  }
  if (config.maintenanceMode) {
    return {
      blocked: true,
      reason: 'maintenance',
      message: config.maintenanceMessage || DEFAULT_APP_CONFIG.maintenanceMessage,
    };
  }
  if (!sub) {
    return { blocked: false, reason: null, message: '' };
  }
  if (sub.accountStatus === 'banned') {
    return {
      blocked: true,
      reason: 'banned',
      message: 'تم حظر هذا الحساب نهائياً من قبل إدارة التطبيق. يرجى التواصل مع الإدارة للمزيد من المعلومات.',
    };
  }
  if (sub.accountStatus === 'suspended' || sub.subscriptionStatus === 'suspended') {
    return {
      blocked: true,
      reason: 'suspended',
      message: 'تم إيقاف هذا الحساب مؤقتاً من قبل الإدارة. يرجى التواصل مع مسؤول النظام لتفعيل الوصول.',
    };
  }
  if (sub.accountStatus === 'pending') {
    return {
      blocked: true,
      reason: 'pending',
      message: 'حسابك قيد المراجعة وفي انتظار موافقة الإدارة قبل التمكن من استخدام التطبيق.',
    };
  }
  if (isSubscriptionExpired(sub)) {
    return {
      blocked: true,
      reason: 'expired',
      message: `انتهت صلاحية اشتراكك بتاريخ ${sub.subscriptionExpiresAt || '—'}. يرجى تجديد الاشتراك لدى الإدارة لاستعادة الوصول الكامل.`,
    };
  }
  return { blocked: false, reason: null, message: '' };
}

export async function checkIsAdmin(user: FirebaseUser | null): Promise<boolean> {
  if (!user) return false;
  if (isBootstrapAdminUser(user)) return true;
  try {
    const snap = await getDoc(doc(firestore, 'admins', user.uid));
    return snap.exists();
  } catch (error) {
    console.warn('Admin status check warning:', buildFirestoreErrorInfo(error, OperationType.GET, `admins/${user.uid}`));
    return false;
  }
}

export async function fetchAppGlobalConfig(): Promise<AppGlobalConfig> {
  try {
    const snap = await getDoc(doc(firestore, 'appConfig', 'settings'));
    if (!snap.exists()) return { ...DEFAULT_APP_CONFIG };
    return { ...DEFAULT_APP_CONFIG, ...(snap.data() as Partial<AppGlobalConfig>), id: 'settings' };
  } catch (error) {
    console.warn('AppConfig fetch warning:', buildFirestoreErrorInfo(error, OperationType.GET, 'appConfig/settings'));
    return { ...DEFAULT_APP_CONFIG };
  }
}

export function subscribeAppGlobalConfig(
  onData: (config: AppGlobalConfig) => void
): () => void {
  const ref = doc(firestore, 'appConfig', 'settings');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_APP_CONFIG });
        return;
      }
      onData({ ...DEFAULT_APP_CONFIG, ...(snap.data() as Partial<AppGlobalConfig>), id: 'settings' });
    },
    (error) => {
      console.warn('AppConfig snapshot notice:', buildFirestoreErrorInfo(error, OperationType.GET, 'appConfig/settings'));
    }
  );
}

export async function syncSubscriberOnLogin(
  user: FirebaseUser,
  isAdminUser: boolean,
  activeView: string,
  appConfig?: AppGlobalConfig,
  incrementLoginCount: boolean = true
): Promise<SubscriberRecord | null> {
  const ref = doc(firestore, 'subscribers', user.uid);
  const deviceLabel = getDeviceLabel();
  const cleanEmail = (user.email || '').trim().slice(0, 320);
  const cleanName = (user.displayName || cleanEmail.split('@')[0] || 'مستخدم MKFIBER').trim().slice(0, 150);
  const cleanPhoto = user.photoURL && user.photoURL.length <= 1000 ? user.photoURL : undefined;
  const cleanView = (activeView || 'dashboard').slice(0, 64);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const effectiveConfig = appConfig || (await fetchAppGlobalConfig());
      const todayIso = getTodayIsoDate();
      const trialDays = Math.max(1, Math.min(365, effectiveConfig.defaultTrialDays || 14));
      const newSub: Record<string, unknown> = {
        uid: user.uid,
        email: cleanEmail,
        displayName: cleanName,
        ...(cleanPhoto ? { photoURL: cleanPhoto } : {}),
        role: isAdminUser ? 'admin' : 'subscriber',
        accountStatus: isAdminUser ? 'active' : (effectiveConfig.requireAdminApproval ? 'pending' : 'active'),
        subscriptionPlan: isAdminUser ? 'lifetime' : 'trial',
        subscriptionStatus: isAdminUser ? 'active' : 'trial',
        subscriptionStartAt: todayIso,
        subscriptionExpiresAt: isAdminUser ? '' : addDaysToIsoDate(todayIso, trialDays),
        maxWorksites: isAdminUser ? 100 : 5,
        notes: '',
        loginCount: 1,
        isCurrentlyOnline: true,
        lastDevice: deviceLabel,
        lastActiveView: cleanView,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      };
      await setDoc(ref, newSub);
      return {
        ...(newSub as unknown as SubscriberRecord),
        createdAt: new Date(),
        updatedAt: new Date(),
        lastLoginAt: new Date(),
        lastSeenAt: new Date(),
      };
    }

    const existing = snap.data() as SubscriberRecord;
    const needsAdminPromotion = isAdminUser && existing.role !== 'admin';
    const lastSeenDt = toDateFromFirestore(existing.lastSeenAt);
    const seenStale = !lastSeenDt || Date.now() - lastSeenDt.getTime() > 10 * 60 * 1000;
    const needsDeviceOrStatusSync =
      !existing.isCurrentlyOnline ||
      existing.lastDevice !== deviceLabel ||
      needsAdminPromotion ||
      seenStale;

    if (!incrementLoginCount && !needsDeviceOrStatusSync) {
      return existing;
    }

    const baseCount = typeof existing.loginCount === 'number' ? existing.loginCount : 0;
    const nextLoginCount = incrementLoginCount ? baseCount + 1 : baseCount;

    const patch: Record<string, unknown> = {
      email: cleanEmail || existing.email,
      displayName: cleanName || existing.displayName,
      ...(cleanPhoto ? { photoURL: cleanPhoto } : {}),
      isCurrentlyOnline: true,
      lastDevice: deviceLabel,
      lastActiveView: cleanView,
      loginCount: nextLoginCount,
      ...(incrementLoginCount ? { lastLoginAt: serverTimestamp() } : {}),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (needsAdminPromotion) {
      patch.role = 'admin';
      patch.accountStatus = 'active';
      patch.subscriptionPlan = 'lifetime';
      patch.subscriptionStatus = 'active';
    }

    await updateDoc(ref, patch);
    return {
      ...existing,
      ...patch,
      loginCount: nextLoginCount,
      lastLoginAt: incrementLoginCount ? new Date() : existing.lastLoginAt,
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    } as SubscriberRecord;
  } catch (error) {
    console.warn('Subscriber login sync notice:', buildFirestoreErrorInfo(error, OperationType.WRITE, `subscribers/${user.uid}`));
    return null;
  }
}

export function subscribeOwnSubscriber(
  uid: string,
  onData: (sub: SubscriberRecord | null) => void
): () => void {
  const ref = doc(firestore, 'subscribers', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as SubscriberRecord);
    },
    (error) => {
      console.warn('Subscriber snapshot notice:', buildFirestoreErrorInfo(error, OperationType.GET, `subscribers/${uid}`));
    }
  );
}

async function closeDuplicateSameDeviceSessions(
  uid: string,
  activeSessionId: string,
  deviceLabel: string
): Promise<void> {
  try {
    const q = query(collection(firestore, 'activeSessions'), where('uid', '==', uid), limit(25));
    const snap = await getDocs(q);
    const ops: Promise<void>[] = [];
    snap.forEach((docSnap) => {
      if (docSnap.id === activeSessionId) return;
      const data = docSnap.data() as ActiveSessionRecord;
      if (data.revokedByAdmin) return;
      if (data.status === 'online' && data.deviceLabel === deviceLabel) {
        ops.push(
          deleteDoc(doc(firestore, 'activeSessions', docSnap.id)).catch(() =>
            updateDoc(doc(firestore, 'activeSessions', docSnap.id), {
              status: 'offline',
              endedAt: serverTimestamp(),
              lastSeenAt: serverTimestamp(),
            }).catch(() => undefined)
          )
        );
      }
    });
    if (ops.length > 0) {
      await Promise.all(ops);
    }
  } catch {
    // Non-blocking cleanup
  }
}

export async function registerOrReuseActiveSession(
  user: FirebaseUser,
  activeView: string
): Promise<{ sessionId: string; isFreshLogin: boolean }> {
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceLabel();
  const cleanView = (activeView || 'dashboard').slice(0, 64);
  const storedSid = getStoredSessionId(user.uid);

  if (storedSid) {
    try {
      const existingSnap = await getDoc(doc(firestore, 'activeSessions', storedSid));
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as ActiveSessionRecord;
        if (existingData.uid === user.uid && !existingData.revokedByAdmin && existingData.status !== 'kicked') {
          const lastSeenDt = toDateFromFirestore(existingData.lastSeenAt);
          const needsRefresh =
            existingData.status !== 'online' ||
            existingData.activeView !== cleanView ||
            existingData.deviceLabel !== deviceLabel ||
            !lastSeenDt ||
            Date.now() - lastSeenDt.getTime() > 2 * 60 * 1000;
          if (needsRefresh) {
            await updateDoc(doc(firestore, 'activeSessions', storedSid), {
              status: 'online',
              activeView: cleanView,
              deviceLabel,
              lastSeenAt: serverTimestamp(),
            });
          }
          return { sessionId: storedSid, isFreshLogin: false };
        }
      }
    } catch {
      // Fall through to create a clean session
    }
  }

  const newSessionId = generateSessionId(user.uid, deviceId);
  setStoredSessionId(user.uid, newSessionId);

  const ref = doc(firestore, 'activeSessions', newSessionId);
  const payload = {
    sessionId: newSessionId,
    uid: user.uid,
    email: (user.email || '').trim().slice(0, 320),
    displayName: (user.displayName || user.email?.split('@')[0] || 'مستخدم').trim().slice(0, 150),
    deviceLabel,
    userAgent: (typeof navigator !== 'undefined' ? navigator.userAgent : 'web').slice(0, 500),
    platform: (typeof navigator !== 'undefined' ? navigator.platform || 'web' : 'web').slice(0, 90),
    status: 'online',
    activeView: cleanView,
    revokedByAdmin: false,
    loginAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    await closeDuplicateSameDeviceSessions(user.uid, newSessionId, deviceLabel);
  } catch (error) {
    console.warn('Register session notice:', buildFirestoreErrorInfo(error, OperationType.CREATE, `activeSessions/${newSessionId}`));
  }

  return { sessionId: newSessionId, isFreshLogin: true };
}

export async function heartbeatSession(
  user: FirebaseUser,
  sessionId: string,
  activeView: string,
  alsoUpdateSubscriber: boolean
): Promise<void> {
  const cleanView = (activeView || 'dashboard').slice(0, 64);
  const deviceLabel = getDeviceLabel();
  try {
    await updateDoc(doc(firestore, 'activeSessions', sessionId), {
      status: 'online',
      activeView: cleanView,
      deviceLabel,
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Ignore if session was revoked or offline
  }

  if (alsoUpdateSubscriber) {
    try {
      await updateDoc(doc(firestore, 'subscribers', user.uid), {
        isCurrentlyOnline: true,
        lastDevice: deviceLabel,
        lastActiveView: cleanView,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore transient offline error
    }
  }
}

export async function markSessionOffline(uid: string, sessionId: string): Promise<void> {
  clearStoredSessionId(uid);
  if (!uid || !sessionId) return;
  try {
    await updateDoc(doc(firestore, 'activeSessions', sessionId), {
      status: 'offline',
      endedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp(),
    });
  } catch {
    // Ignore if already revoked or deleted
  }
  try {
    await updateDoc(doc(firestore, 'subscribers', uid), {
      isCurrentlyOnline: false,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore
  }
}

export function subscribeOwnSession(
  sessionId: string,
  onRevoked: (reason?: string) => void
): () => void {
  const ref = doc(firestore, 'activeSessions', sessionId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as ActiveSessionRecord;
      if (data.revokedByAdmin || data.status === 'kicked') {
        onRevoked(data.revokedReason);
      }
    },
    (error) => {
      console.warn('Own session watch notice:', buildFirestoreErrorInfo(error, OperationType.GET, `activeSessions/${sessionId}`));
    }
  );
}

// ==========================================
// ADMIN PANEL OPERATIONS
// ==========================================

export async function logAdminAction(params: {
  action: string;
  targetType: AdminAuditLogRecord['targetType'];
  targetId: string;
  targetEmail?: string;
  details: string;
  adminUser: FirebaseUser;
}): Promise<void> {
  const id = `log_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `adminAuditLogs/${id}`;
  try {
    await setDoc(doc(firestore, 'adminAuditLogs', id), {
      id,
      action: params.action.slice(0, 100),
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      ...(params.targetEmail ? { targetEmail: params.targetEmail.slice(0, 320) } : {}),
      details: params.details.slice(0, 1500),
      performedByUid: params.adminUser.uid,
      performedByEmail: (params.adminUser.email || '').slice(0, 320),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log write notice:', buildFirestoreErrorInfo(error, OperationType.CREATE, path));
  }
}

export async function fetchSubscribers(limitCount = 150): Promise<SubscriberRecord[]> {
  const path = 'subscribers';
  try {
    const q = query(collection(firestore, 'subscribers'), orderBy('updatedAt', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SubscriberRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdmins(): Promise<AdminMemberRecord[]> {
  const path = 'admins';
  try {
    const q = query(collection(firestore, 'admins'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminMemberRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchActiveSessions(limitCount = 150): Promise<ActiveSessionRecord[]> {
  const path = 'activeSessions';
  try {
    const q = query(collection(firestore, 'activeSessions'), orderBy('lastSeenAt', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ActiveSessionRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAuditLogs(limitCount = 100): Promise<AdminAuditLogRecord[]> {
  const path = 'adminAuditLogs';
  try {
    const q = query(collection(firestore, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AdminAuditLogRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateSubscriberAdmin(
  uid: string,
  updates: {
    accountStatus?: AccountStatus;
    subscriptionPlan?: SubscriptionPlan;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionStartAt?: string;
    subscriptionExpiresAt?: string;
    maxWorksites?: number;
    notes?: string;
    phone?: string;
    companyName?: string;
  },
  targetEmail: string,
  adminUser: FirebaseUser,
  auditSummary: string
): Promise<void> {
  const path = `subscribers/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.accountStatus !== undefined) payload.accountStatus = updates.accountStatus;
    if (updates.subscriptionPlan !== undefined) payload.subscriptionPlan = updates.subscriptionPlan;
    if (updates.subscriptionStatus !== undefined) payload.subscriptionStatus = updates.subscriptionStatus;
    if (updates.subscriptionStartAt !== undefined) payload.subscriptionStartAt = updates.subscriptionStartAt.slice(0, 64);
    if (updates.subscriptionExpiresAt !== undefined) payload.subscriptionExpiresAt = updates.subscriptionExpiresAt.slice(0, 64);
    if (updates.maxWorksites !== undefined) {
      payload.maxWorksites = Math.max(1, Math.min(500, Math.round(updates.maxWorksites)));
    }
    if (updates.notes !== undefined) payload.notes = updates.notes.slice(0, 2000);
    if (updates.phone !== undefined) payload.phone = updates.phone.slice(0, 40);
    if (updates.companyName !== undefined) payload.companyName = updates.companyName.slice(0, 150);

    await updateDoc(doc(firestore, 'subscribers', uid), payload);
    await logAdminAction({
      action: 'update_subscriber',
      targetType: 'subscriber',
      targetId: uid,
      targetEmail,
      details: auditSummary,
      adminUser,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function extendSubscriberSubscription(
  subscriber: SubscriberRecord,
  plan: SubscriptionPlan,
  daysToAdd: number,
  adminUser: FirebaseUser
): Promise<string> {
  const today = getTodayIsoDate();
  let newExpiresAt = '';

  if (plan !== 'lifetime') {
    const baseDate =
      subscriber.subscriptionExpiresAt && subscriber.subscriptionExpiresAt > today
        ? subscriber.subscriptionExpiresAt
        : today;
    newExpiresAt = addDaysToIsoDate(baseDate, daysToAdd);
  }

  const nextSubStatus: SubscriptionStatus = plan === 'trial' ? 'trial' : 'active';
  const maxWorksites =
    plan === 'enterprise' || plan === 'lifetime'
      ? Math.max(subscriber.maxWorksites || 5, 100)
      : plan === 'yearly'
      ? Math.max(subscriber.maxWorksites || 5, 30)
      : plan === 'monthly'
      ? Math.max(subscriber.maxWorksites || 5, 15)
      : Math.max(subscriber.maxWorksites || 5, 5);

  await updateSubscriberAdmin(
    subscriber.uid,
    {
      accountStatus: 'active',
      subscriptionPlan: plan,
      subscriptionStatus: nextSubStatus,
      subscriptionStartAt: subscriber.subscriptionStartAt || today,
      subscriptionExpiresAt: newExpiresAt,
      maxWorksites,
    },
    subscriber.email,
    adminUser,
    plan === 'lifetime'
      ? `تفعيل اشتراك مدى الحياة للمشترك ${subscriber.email}`
      : `تمديد الاشتراك (${plan}) بمقدار ${daysToAdd} يوماً حتى ${newExpiresAt}`
  );

  return newExpiresAt;
}

export async function setAdminRole(
  target: SubscriberRecord,
  grant: boolean,
  adminUser: FirebaseUser
): Promise<void> {
  if (target.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('لا يمكن تعديل صلاحيات المدير الرئيسي للنظام.');
  }
  if (!grant && target.uid === adminUser.uid) {
    throw new Error('لا يمكنك سحب صلاحية الإدارة من حسابك الحالي.');
  }

  const adminDocPath = `admins/${target.uid}`;
  const subDocPath = `subscribers/${target.uid}`;

  if (grant) {
    try {
      await setDoc(doc(firestore, 'admins', target.uid), {
        uid: target.uid,
        email: target.email.slice(0, 320),
        displayName: (target.displayName || target.email).slice(0, 150),
        grantedByUid: adminUser.uid,
        grantedByEmail: (adminUser.email || '').slice(0, 320),
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, adminDocPath);
    }
    try {
      await updateDoc(doc(firestore, 'subscribers', target.uid), {
        role: 'admin',
        accountStatus: 'active',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, subDocPath);
    }
    await logAdminAction({
      action: 'grant_admin',
      targetType: 'admin',
      targetId: target.uid,
      targetEmail: target.email,
      details: `منح صلاحيات مدير التطبيق للحساب ${target.email}`,
      adminUser,
    });
  } else {
    try {
      await deleteDoc(doc(firestore, 'admins', target.uid));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, adminDocPath);
    }
    try {
      await updateDoc(doc(firestore, 'subscribers', target.uid), {
        role: 'subscriber',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, subDocPath);
    }
    await logAdminAction({
      action: 'revoke_admin',
      targetType: 'admin',
      targetId: target.uid,
      targetEmail: target.email,
      details: `سحب صلاحيات الإدارة من الحساب ${target.email}`,
      adminUser,
    });
  }
}

export async function revokeActiveSession(
  session: ActiveSessionRecord,
  reason: string,
  adminUser: FirebaseUser
): Promise<void> {
  const path = `activeSessions/${session.sessionId}`;
  try {
    await updateDoc(doc(firestore, 'activeSessions', session.sessionId), {
      status: 'kicked',
      revokedByAdmin: true,
      revokedReason: (reason || 'تم إنهاء الجلسة من طرف إدارة التطبيق.').slice(0, 300),
      revokedByUid: adminUser.uid,
      endedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  try {
    await updateDoc(doc(firestore, 'subscribers', session.uid), {
      isCurrentlyOnline: false,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking status sync
  }

  await logAdminAction({
    action: 'revoke_session',
    targetType: 'session',
    targetId: session.sessionId,
    targetEmail: session.email,
    details: `إخراج فوري للجلسة (${session.deviceLabel}) الخاصة بالحساب ${session.email}`,
    adminUser,
  });
}

export async function deleteSessionRecord(
  session: ActiveSessionRecord,
  adminUser: FirebaseUser
): Promise<void> {
  const path = `activeSessions/${session.sessionId}`;
  try {
    await deleteDoc(doc(firestore, 'activeSessions', session.sessionId));
    await logAdminAction({
      action: 'delete_session',
      targetType: 'session',
      targetId: session.sessionId,
      targetEmail: session.email,
      details: `حذف سجل الجلسة (${session.deviceLabel}) للحساب ${session.email}`,
      adminUser,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cleanupDuplicateAndStaleSessions(
  sessions: ActiveSessionRecord[],
  currentOwnSessionId: string,
  adminUser: FirebaseUser
): Promise<number> {
  const seenLiveKeys = new Set<string>();
  const ownSess = sessions.find((s) => s.sessionId === currentOwnSessionId);
  if (ownSess && ownSess.status === 'online' && !ownSess.revokedByAdmin) {
    seenLiveKeys.add(`${ownSess.uid}::${ownSess.deviceLabel}`);
  }

  const toDelete: ActiveSessionRecord[] = [];

  for (const sess of sessions) {
    if (sess.sessionId === currentOwnSessionId) {
      continue;
    }

    const isOnlineActive = sess.status === 'online' && !sess.revokedByAdmin;
    const key = `${sess.uid}::${sess.deviceLabel}`;

    if (isOnlineActive) {
      if (seenLiveKeys.has(key)) {
        toDelete.push(sess);
      } else {
        seenLiveKeys.add(key);
      }
    } else if (sess.status === 'offline') {
      toDelete.push(sess);
    }
  }

  if (toDelete.length === 0) return 0;

  await Promise.all(
    toDelete.map((sess) =>
      deleteDoc(doc(firestore, 'activeSessions', sess.sessionId)).catch(() => undefined)
    )
  );

  await logAdminAction({
    action: 'cleanup_sessions',
    targetType: 'session',
    targetId: 'bulk_cleanup',
    details: `تنظيف ${toDelete.length} سجل جلسة مكررة ومنتهية`,
    adminUser,
  });

  return toDelete.length;
}

export async function deleteSubscriberProfile(
  subscriber: SubscriberRecord,
  adminUser: FirebaseUser
): Promise<void> {
  if (subscriber.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('لا يمكن حذف سجل المدير الرئيسي للنظام.');
  }
  const path = `subscribers/${subscriber.uid}`;
  try {
    await deleteDoc(doc(firestore, 'subscribers', subscriber.uid));
    await logAdminAction({
      action: 'delete_subscriber',
      targetType: 'subscriber',
      targetId: subscriber.uid,
      targetEmail: subscriber.email,
      details: `حذف بطاقة المشترك ${subscriber.email} من سجل الإدارة`,
      adminUser,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveAppGlobalConfig(
  config: AppGlobalConfig,
  adminUser: FirebaseUser
): Promise<void> {
  const path = 'appConfig/settings';
  try {
    await setDoc(doc(firestore, 'appConfig', 'settings'), {
      id: 'settings',
      maintenanceMode: Boolean(config.maintenanceMode),
      maintenanceMessage: (config.maintenanceMessage || '').slice(0, 1000),
      allowNewRegistrations: Boolean(config.allowNewRegistrations),
      requireAdminApproval: Boolean(config.requireAdminApproval),
      defaultTrialDays: Math.max(1, Math.min(365, Math.round(config.defaultTrialDays || 14))),
      announcementEnabled: Boolean(config.announcementEnabled),
      announcementText: (config.announcementText || '').slice(0, 1000),
      announcementType: config.announcementType || 'info',
      featureAiScannerEnabled: Boolean(config.featureAiScannerEnabled),
      featureJournalEnabled: Boolean(config.featureJournalEnabled),
      featureCloudSyncEnabled: Boolean(config.featureCloudSyncEnabled),
      updatedAt: serverTimestamp(),
      updatedByUid: adminUser.uid,
      updatedByEmail: (adminUser.email || '').slice(0, 320),
    });

    await logAdminAction({
      action: 'update_app_config',
      targetType: 'appConfig',
      targetId: 'settings',
      details: `تحديث إعدادات التطبيق العامة (الصيانة: ${config.maintenanceMode ? 'مفعلة' : 'معطلة'}، الإعلان: ${config.announcementEnabled ? 'مفعل' : 'معطل'})`,
      adminUser,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
