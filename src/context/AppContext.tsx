import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { 
  AppDatabase, 
  AttendanceRecord, 
  AttendanceStatus, 
  ExpenseRecord, 
  OvertimeRecord, 
  PaymentRecord, 
  Worker, 
  Worksite,
  AppFileRecord,
  ODSProject,
  JournalEntry,
  SubscriberRecord,
  AppGlobalConfig,
} from '../types';
import { 
  exportDatabaseAsJSON, 
  generateInitialDatabase, 
  importDatabaseFromJSON, 
  createEmptyDatabase,
  clearLocalStorageData,
  deepCloneDatabase,
  smartMergeDatabases,
  LocalSnapshot
} from '../utils/storage';
import { 
  auth, 
  firestore,
  enableNetwork,
  signInWithEmail,
  resetUserPassword,
  signInWithGoogle, 
  checkRedirectResult,
  signOutUser 
} from '../lib/firebase';
import { 
  subscribeToLiveDatabase,
  saveLiveDatabase,
  fetchLiveDatabaseDetailed,
  clearBlobMemoryCache,
  translateSyncErrorMessage,
  isQuotaExceededError,
  listCloudBackupSnapshots,
  loadCloudBackupSnapshot,
  CloudBackupSummary,
} from '../lib/cloudSync';
import {
  clearJournalCache,
  deleteJournalEntryFromCloud,
  fetchJournalEntriesFromCloud,
  saveJournalEntryToCloud,
  subscribeToJournalEntries,
} from '../lib/journalSync';
import { compareJournalEntriesDesc } from '../utils/journalHelpers';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  syncWorksitesWithODSProjects,
  calculateODSEndDate,
  calculateProjectStartDateFromReception,
  findDuplicateODSProject,
  migrateInstallationAbonnesTitles,
} from '../utils/odsHelpers';
import { getTodayDateString } from '../utils/formatters';
import { OfflineNoticeModal } from '../components/OfflineNoticeModal';
import {
  checkIsAdmin,
  clearStoredSessionId,
  DEFAULT_APP_CONFIG,
  fetchAppGlobalConfig,
  getSubscriberAccessBlockReason,
  heartbeatSession,
  markSessionOffline,
  registerOrReuseActiveSession,
  subscribeAppGlobalConfig,
  subscribeOwnSession,
  subscribeOwnSubscriber,
  syncSubscriberOnLogin,
} from '../lib/adminService';

const QUOTA_COOLDOWN_KEY = 'mkfiber_quota_cooldown_until';
const QUOTA_COOLDOWN_MS = 2 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 600_000;
const NAV_HEARTBEAT_MIN_MS = 300_000;
const FALLBACK_POLL_INTERVAL_MS = 120_000;
const MAX_FALLBACK_POLLS = 6;
const MAX_RECONNECT_ATTEMPTS = 5;
const COMMIT_DEBOUNCE_MS = 1_200;

function readInitialQuotaCooldownUntil(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = Number(window.localStorage.getItem(QUOTA_COOLDOWN_KEY) || '0');
    if (!Number.isFinite(raw) || raw <= Date.now()) return 0;
    return Math.min(raw, Date.now() + QUOTA_COOLDOWN_MS);
  } catch {
    return 0;
  }
}

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'unauthenticated' | 'error';

interface AppContextType {
  db: AppDatabase;
  selectedWorksiteId: string;
  setSelectedWorksiteId: (id: string) => void;

  // Cloud & Auth
  currentUser: FirebaseUser | null;
  authLoading: boolean;
  isCloudDataLoading: boolean;
  syncEmail: string;
  updateSyncEmail: (email: string) => Promise<void>;
  syncStatus: SyncStatus;
  syncErrorMessage: string | null;
  loginWithEmail: (email: string, pass: string, rememberMe?: boolean) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  manualSyncToCloud: () => Promise<void>;

  // Admin, Subscriber & Global App Controls
  isAdmin: boolean;
  subscriberProfile: SubscriberRecord | null;
  appGlobalConfig: AppGlobalConfig;
  activeSessionId: string;
  currentViewName: string;
  setCurrentViewName: (view: string) => void;
  accessBlockState: {
    blocked: boolean;
    reason: 'maintenance' | 'banned' | 'suspended' | 'pending' | 'expired' | null;
    message: string;
  };
  refreshAccessStatus: () => Promise<void>;
  
  // Workers
  addWorker: (workerData: Omit<Worker, 'id' | 'createdAt'>) => Worker;
  updateWorker: (id: string, updates: Partial<Worker>) => void;
  archiveWorker: (id: string) => void;
  restoreWorker: (id: string) => void;
  deleteWorker: (id: string) => void;

  // Worksites
  addWorksite: (worksiteData: Omit<Worksite, 'id' | 'createdAt'>) => Worksite;
  updateWorksite: (id: string, updates: Partial<Worksite>) => void;
  deleteWorksite: (id: string) => void;

  // Attendance
  setAttendanceRecord: (record: {
    workerId: string;
    worksiteId: string;
    date: string;
    status: AttendanceStatus;
    notes?: string;
  }) => void;
  batchSetAttendance: (
    records: {
      workerId: string;
      worksiteId: string;
      date: string;
      status: AttendanceStatus;
      notes?: string;
    }[]
  ) => void;
  deleteAttendanceRecord: (id: string) => void;

  // Overtime
  addOvertimeRecord: (record: {
    workerId: string;
    worksiteId: string;
    date: string;
    hours: number;
    hourlyRate?: number;
    notes?: string;
  }) => void;
  updateOvertimeRecord: (id: string, updates: Partial<OvertimeRecord>) => void;
  deleteOvertimeRecord: (id: string) => void;

  // Payments / Advances
  addPaymentRecord: (record: Omit<PaymentRecord, 'id' | 'createdAt'>) => PaymentRecord;
  updatePaymentRecord: (id: string, updates: Partial<PaymentRecord>) => void;
  deletePaymentRecord: (id: string) => void;

  // Expenses
  addExpenseRecord: (record: Omit<ExpenseRecord, 'id' | 'createdAt'>) => void;
  updateExpenseRecord: (id: string, updates: Partial<ExpenseRecord>) => void;
  deleteExpenseRecord: (id: string) => void;

  // Files & Documents Management
  addFileRecord: (record: Omit<AppFileRecord, 'id' | 'createdAt'>) => AppFileRecord;
  updateFileRecord: (id: string, updates: Partial<AppFileRecord>) => void;
  deleteFileRecord: (id: string) => void;

  // ODS & Project Lifecycle Management
  addODSProject: (project: Omit<ODSProject, 'id' | 'createdAt'>) => ODSProject;
  updateODSProject: (id: string, updates: Partial<ODSProject>) => void;
  deleteODSProject: (id: string) => void;
  commitBulkDatabase: (updater: (prev: AppDatabase) => AppDatabase, toastMessage?: string) => Promise<void>;

  // Backup & Reset
  exportBackup: () => void;
  importBackup: (jsonString: string) => { success: boolean; error?: string };
  resetToDemoData: () => void;
  clearAllData: () => void;

  // Modal / Receipt state
  receiptToPrint: PaymentRecord | null;
  openReceiptModal: (record: PaymentRecord) => void;
  closeReceiptModal: () => void;

  // Worker detail sheet
  activeWorkerIdForDetail: string | null;
  openWorkerDetail: (id: string) => void;
  closeWorkerDetail: () => void;

  // Quick Action modal states
  activeQuickAction: 'attendance' | 'advance' | 'expense' | 'worker' | null;
  setActiveQuickAction: (action: 'attendance' | 'advance' | 'expense' | 'worker' | null) => void;

  // Toast
  toast: Toast | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;

  // Journal de Chantier (دفتر يومية الورشة) - isolated per-user subcollection
  journalEntries: JournalEntry[];
  journalSyncStatus: 'synced' | 'syncing' | 'offline' | 'error';
  addJournalEntry: (entry: Omit<JournalEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<JournalEntry>;
  updateJournalEntry: (id: string, updates: Partial<JournalEntry>) => Promise<void>;
  deleteJournalEntry: (id: string) => Promise<void>;
  retryJournalSync: () => Promise<void>;

  // Multi-Device & Cloud Status
  purgeDemoDataFromApp: () => Promise<void>;
  hasMixedDemo: boolean;
  availableSnapshots: LocalSnapshot[];
  cloudSnapshots: CloudBackupSummary[];
  loadCloudSnapshots: () => Promise<CloudBackupSummary[]>;
  restoreSnapshot: (id: string) => Promise<boolean>;
  forcePushLocalToCloud: () => Promise<void>;
  forcePullCloudToLocal: () => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Pure Online-Only In-Memory Database State (No LocalStorage, No IndexedDB)
  const [db, setDb] = useState<AppDatabase>(() => createEmptyDatabase());
  const [selectedWorksiteId, setSelectedWorksiteId] = useState<string>('all');
  const [receiptToPrint, setReceiptToPrint] = useState<PaymentRecord | null>(null);
  const [activeWorkerIdForDetail, setActiveWorkerIdForDetail] = useState<string | null>(null);
  const [activeQuickAction, setActiveQuickAction] = useState<'attendance' | 'advance' | 'expense' | 'worker' | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  // Cloud & Auth states
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isCloudDataLoading, setIsCloudDataLoading] = useState<boolean>(false);
  const [syncEmail, setSyncEmail] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('unauthenticated');
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);

  // Admin, Subscriber & Live Session states
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [subscriberProfile, setSubscriberProfile] = useState<SubscriberRecord | null>(null);
  const [appGlobalConfig, setAppGlobalConfig] = useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [currentViewName, setCurrentViewName] = useState<string>('dashboard');

  // Isolated Journal de Chantier state & offline queue
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [journalSyncStatus, setJournalSyncStatus] = useState<'synced' | 'syncing' | 'offline' | 'error'>('synced');

  // Network connection state
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  // Mutable references to prevent stale closures & serialize Firestore writes
  const dbRef = useRef<AppDatabase>(db);
  const journalEntriesRef = useRef<JournalEntry[]>(journalEntries);
  const pendingJournalOpsRef = useRef<
    Map<string, { type: 'upsert'; entry: JournalEntry } | { type: 'delete'; entryId: string; snapshot?: JournalEntry }>
  >(new Map());
  const isFlushingJournalRef = useRef<boolean>(false);
  const currentUserRef = useRef<FirebaseUser | null>(null);
  const activeSessionIdRef = useRef<string>('');
  const currentViewRef = useRef<string>('dashboard');
  const lastHeartbeatAtRef = useRef<number>(0);
  const kickedHandledRef = useRef<boolean>(false);
  const autoMigratedUsersRef = useRef<Set<string>>(new Set());
  const pendingCloudPushRef = useRef<boolean>(false);
  const isPushingRef = useRef<boolean>(false);
  const needsFollowUpPushRef = useRef<boolean>(false);
  const activePushPromiseRef = useRef<Promise<boolean> | null>(null);
  const lastSyncErrorRef = useRef<string | null>(null);
  const hasInitialSnapshotRef = useRef<boolean>(false);
  const allowDestructiveOverwriteRef = useRef<boolean>(false);
  const listenerHealthyRef = useRef<boolean>(false);
  const syncStatusRef = useRef<SyncStatus>(syncStatus);
  const attachListenerRef = useRef<((user: FirebaseUser) => void) | null>(null);
  const clearAllSyncTimersRef = useRef<(() => void) | null>(null);
  const quotaCooldownUntilRef = useRef<number>(readInitialQuotaCooldownUntil());
  const commitDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cloudSnapshots, setCloudSnapshots] = useState<CloudBackupSummary[]>([]);

  const isQuotaCooldownActive = (): boolean => Date.now() < quotaCooldownUntilRef.current;

  const activateQuotaCooldown = () => {
    const until = Date.now() + QUOTA_COOLDOWN_MS;
    quotaCooldownUntilRef.current = until;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(QUOTA_COOLDOWN_KEY, String(until));
      }
    } catch {
      // ignore
    }
    if (commitDebounceTimerRef.current) {
      clearTimeout(commitDebounceTimerRef.current);
      commitDebounceTimerRef.current = null;
    }
    clearAllSyncTimersRef.current?.();
  };

  const clearQuotaCooldown = () => {
    quotaCooldownUntilRef.current = 0;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(QUOTA_COOLDOWN_KEY);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    currentViewRef.current = currentViewName;
    const activeUser = currentUserRef.current;
    const sid = activeSessionIdRef.current;
    if (!activeUser || !sid || isQuotaCooldownActive()) return;
    const now = Date.now();
    if (now - lastHeartbeatAtRef.current >= NAV_HEARTBEAT_MIN_MS) {
      lastHeartbeatAtRef.current = now;
      heartbeatSession(activeUser, sid, currentViewName, false);
    }
  }, [currentViewName]);

  useEffect(() => {
    journalEntriesRef.current = journalEntries;
  }, [journalEntries]);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    syncStatusRef.current = syncStatus;
  }, [syncStatus]);

  // Clean any old local storage remnants on first mount to ensure total online-only discipline
  useEffect(() => {
    clearLocalStorageData();
  }, []);

  // Toast notification helper
  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToast({ id, message, type });
    setTimeout(() => {
      setToast(current => (current?.id === id ? null : current));
    }, 3500);
  };

  // Serialized cloud flush loop: prevents concurrent write races and preserves pending edits on error
  const flushCloudPush = async (showErrorToast = true): Promise<boolean> => {
    if (commitDebounceTimerRef.current) {
      clearTimeout(commitDebounceTimerRef.current);
      commitDebounceTimerRef.current = null;
    }

    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return false;

    if (isQuotaCooldownActive()) {
      pendingCloudPushRef.current = true;
      return false;
    }

    if (isPushingRef.current && activePushPromiseRef.current) {
      needsFollowUpPushRef.current = true;
      return await activePushPromiseRef.current;
    }

    const pushTask = (async () => {
      isPushingRef.current = true;
      setSyncStatus('syncing');
      let ok = true;

      try {
        // CRITICAL SAFETY GUARD: Never overwrite Firestore before verifying existing server state!
        if (!hasInitialSnapshotRef.current && !allowDestructiveOverwriteRef.current) {
          const checkRes = await fetchLiveDatabaseDetailed(activeUser.uid, activeUser.email || undefined, true);
          if (checkRes.status === 'error') {
            ok = false;
            pendingCloudPushRef.current = true;
            const translated = translateSyncErrorMessage(checkRes.error);
            lastSyncErrorRef.current = translated;
            setSyncErrorMessage(translated);
            if (isQuotaExceededError(checkRes.error)) {
              activateQuotaCooldown();
            }
            setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
            if (showErrorToast) {
              showToast(translated, 'error');
            }
            return false;
          }
          if (checkRes.status === 'found' && checkRes.db) {
            const merged = smartMergeDatabases(dbRef.current, checkRes.db);
            const { database: synced } = syncWorksitesWithODSProjects(merged);
            const { database: migrated } = migrateInstallationAbonnesTitles(synced);
            const cloned = deepCloneDatabase(migrated);
            dbRef.current = cloned;
            setDb(cloned);
          }
          hasInitialSnapshotRef.current = true;
        }

        const allowOverwrite = allowDestructiveOverwriteRef.current;
        allowDestructiveOverwriteRef.current = false;

        do {
          needsFollowUpPushRef.current = false;
          const snapshotToSave = dbRef.current;
          await saveLiveDatabase(snapshotToSave, activeUser.uid, activeUser.email || undefined, {
            allowDestructiveOverwrite: allowOverwrite,
          });
        } while (needsFollowUpPushRef.current);

        pendingCloudPushRef.current = false;
        lastSyncErrorRef.current = null;
        setSyncErrorMessage(null);
        setSyncStatus('synced');
      } catch (err) {
        ok = false;
        pendingCloudPushRef.current = true;
        console.warn('Live save error:', err);
        const translated = translateSyncErrorMessage(err);
        lastSyncErrorRef.current = translated;
        setSyncErrorMessage(translated);
        if (isQuotaExceededError(err)) {
          activateQuotaCooldown();
        }
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setSyncStatus('offline');
          setIsOnline(false);
        } else {
          setSyncStatus('error');
          if (showErrorToast) {
            showToast(translated, 'error');
          }
        }
      } finally {
        allowDestructiveOverwriteRef.current = false;
        isPushingRef.current = false;
        activePushPromiseRef.current = null;
      }

      return ok;
    })();

    activePushPromiseRef.current = pushTask;
    return await pushTask;
  };

  // Monitor network connection & app foregrounding: flush pending edits and heal listener
  useEffect(() => {
    const recoverCloudSync = async (announceToast: boolean) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      setIsOnline(true);

      if (isQuotaCooldownActive()) {
        return;
      }

      const activeUser = currentUserRef.current || auth.currentUser;
      if (!activeUser) return;

      const wasErrored = syncStatusRef.current === 'error' || syncStatusRef.current === 'offline';
      const needsReconnect = !listenerHealthyRef.current || wasErrored;
      const hasPendingWork = pendingCloudPushRef.current || pendingJournalOpsRef.current.size > 0;

      // On routine foreground/visibility return with a healthy listener and no queued edits, skip extra Firestore reads
      if (!announceToast && !needsReconnect && !hasPendingWork) {
        return;
      }

      try {
        await enableNetwork(firestore);
      } catch {
        // ignore
      }

      try {
        await activeUser.getIdToken();
      } catch {
        // ignore token check
      }

      if (needsReconnect && attachListenerRef.current) {
        attachListenerRef.current(activeUser);
      }

      if (pendingCloudPushRef.current) {
        const pushed = await flushCloudPush(false);
        if (pushed && announceToast) {
          showToast('تم استعادة الاتصال ومزامنة تعديلاتك مع السحابة ⚡', 'success');
        }
      }

      if (pendingJournalOpsRef.current.size > 0) {
        await flushPendingJournalOps(false);
      } else if ((wasErrored || announceToast) && !listenerHealthyRef.current) {
        const checkRes = await fetchLiveDatabaseDetailed(activeUser.uid, activeUser.email || undefined, true);
        if (checkRes.status === 'error' && isQuotaExceededError(checkRes.error)) {
          activateQuotaCooldown();
          const translated = translateSyncErrorMessage(checkRes.error);
          lastSyncErrorRef.current = translated;
          setSyncErrorMessage(translated);
          setSyncStatus('error');
          return;
        }
        if (checkRes.status === 'found' && checkRes.db) {
          const { database: synced } = syncWorksitesWithODSProjects(checkRes.db);
          const { database: migrated } = migrateInstallationAbonnesTitles(synced);
          const cloned = deepCloneDatabase(migrated);
          dbRef.current = cloned;
          setDb(cloned);
          hasInitialSnapshotRef.current = true;
          setSyncErrorMessage(null);
          setSyncStatus('synced');
          if (announceToast) {
            showToast('تم استعادة الاتصال بالإنترنت وقاعدة البيانات السحابية ⚡', 'success');
          }
        } else if (checkRes.status === 'empty') {
          setSyncErrorMessage(null);
          setSyncStatus('synced');
          if (announceToast) {
            showToast('تم استعادة الاتصال بالإنترنت وقاعدة البيانات السحابية ⚡', 'success');
          }
        }
      }
    };

    const handleOnline = () => {
      recoverCloudSync(true);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setSyncStatus('offline');
      setSyncErrorMessage('الجهاز غير متصل بالإنترنت حالياً.');
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        if (commitDebounceTimerRef.current && pendingCloudPushRef.current && !isQuotaCooldownActive()) {
          void flushCloudPush(false);
        }
        return;
      }
      if (document.visibilityState === 'visible') {
        recoverCloudSync(false);
      }
    };

    const handlePageHide = () => {
      if (commitDebounceTimerRef.current && pendingCloudPushRef.current && !isQuotaCooldownActive()) {
        void flushCloudPush(false);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Direct Live Mutation Helper: Updates memory immediately and batches rapid writes cleanly to Cloud Firestore
  const commitDatabase = async (
    updater: (prev: AppDatabase) => AppDatabase,
    immediate = false
  ): Promise<boolean> => {
    const nextDb = updater(dbRef.current);
    const { database: syncedDb } = syncWorksitesWithODSProjects(nextDb);
    const { database: migratedDb } = migrateInstallationAbonnesTitles(syncedDb);
    const cloned = deepCloneDatabase(migratedDb);

    // 1. Immediate optimistic memory update (<0ms)
    dbRef.current = cloned;
    setDb(cloned);

    // 2. Serialized live write to Firebase Cloud Firestore (debounced for rapid taps unless immediate)
    const activeUser = currentUserRef.current || auth.currentUser;
    if (activeUser) {
      pendingCloudPushRef.current = true;
      if (immediate) {
        return await flushCloudPush(true);
      }
      if (commitDebounceTimerRef.current) {
        clearTimeout(commitDebounceTimerRef.current);
      }
      commitDebounceTimerRef.current = setTimeout(() => {
        commitDebounceTimerRef.current = null;
        void flushCloudPush(true);
      }, COMMIT_DEBOUNCE_MS);
    }
    return true;
  };

  // Merge remote journal snapshot with any pending un-flushed offline mutations (zero loss & zero duplication)
  const applyRemoteJournalWithPending = (remoteEntries: JournalEntry[]) => {
    const mergedMap = new Map<string, JournalEntry>();
    for (const item of remoteEntries) {
      mergedMap.set(item.id, item);
    }
    for (const [entryId, op] of pendingJournalOpsRef.current.entries()) {
      if (op.type === 'delete') {
        mergedMap.delete(entryId);
      } else if (op.type === 'upsert') {
        mergedMap.set(entryId, op.entry);
      }
    }
    const sorted = Array.from(mergedMap.values()).sort(compareJournalEntriesDesc);
    journalEntriesRef.current = sorted;
    setJournalEntries(sorted);
  };

  const flushPendingJournalOps = async (showErrorToast = true): Promise<boolean> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return false;
    if (isFlushingJournalRef.current) return false;
    if (isQuotaCooldownActive()) return false;
    if (pendingJournalOpsRef.current.size === 0) {
      setJournalSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced');
      return true;
    }

    isFlushingJournalRef.current = true;
    setJournalSyncStatus('syncing');
    let allOk = true;

    try {
      const entries = Array.from(pendingJournalOpsRef.current.entries());
      for (const [entryId, op] of entries) {
        try {
          if (op.type === 'upsert') {
            const persisted = await saveJournalEntryToCloud(activeUser.uid, op.entry);
            pendingJournalOpsRef.current.delete(entryId);
            // Update in-memory entry with storage/blob refs cleanly
            const updatedList = journalEntriesRef.current
              .map((item) => (item.id === entryId ? { ...item, ...persisted, attachments: persisted.attachments.map((att, idx) => ({ ...att, dataUrl: op.entry.attachments[idx]?.dataUrl || att.dataUrl })) } : item))
              .sort(compareJournalEntriesDesc);
            journalEntriesRef.current = updatedList;
            setJournalEntries(updatedList);
          } else if (op.type === 'delete') {
            await deleteJournalEntryFromCloud(activeUser.uid, entryId, op.snapshot);
            pendingJournalOpsRef.current.delete(entryId);
          }
        } catch (err) {
          allOk = false;
          console.warn('Journal sync operation queued for retry:', entryId, err);
          if (isQuotaExceededError(err)) {
            activateQuotaCooldown();
            setJournalSyncStatus('error');
            setSyncErrorMessage(translateSyncErrorMessage(err));
            setSyncStatus('error');
            if (showErrorToast) {
              showToast(translateSyncErrorMessage(err), 'error');
            }
            break;
          }
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setJournalSyncStatus('offline');
          } else {
            setJournalSyncStatus('error');
            if (showErrorToast) {
              showToast(translateSyncErrorMessage(err), 'error');
            }
          }
        }
      }

      if (allOk && pendingJournalOpsRef.current.size === 0) {
        setJournalSyncStatus('synced');
      }
    } finally {
      isFlushingJournalRef.current = false;
    }
    return allOk;
  };

  // Auth State Listener & Self-Healing Live Real-Time onSnapshot Connection
  useEffect(() => {
    let unsubscribeLive: (() => void) | null = null;
    let unsubscribeJournal: (() => void) | null = null;
    let unsubscribeAppConfig: (() => void) | null = null;
    let unsubscribeSubscriber: (() => void) | null = null;
    let unsubscribeOwnSession: (() => void) | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let loadSafetyTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    let sessionHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let fallbackPollCount = 0;
    let lastJournalFallbackAt = 0;
    let reconnectAttempt = 0;
    let authFlowSeq = 0;
    let isDisposed = false;

    const clearAdminAndSessionWatchers = () => {
      if (unsubscribeAppConfig) {
        unsubscribeAppConfig();
        unsubscribeAppConfig = null;
      }
      if (unsubscribeSubscriber) {
        unsubscribeSubscriber();
        unsubscribeSubscriber = null;
      }
      if (unsubscribeOwnSession) {
        unsubscribeOwnSession();
        unsubscribeOwnSession = null;
      }
      if (sessionHeartbeatTimer) {
        clearInterval(sessionHeartbeatTimer);
        sessionHeartbeatTimer = null;
      }
    };

    const clearTimers = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (loadSafetyTimer) {
        clearTimeout(loadSafetyTimer);
        loadSafetyTimer = null;
      }
      if (fallbackPollTimer) {
        clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
      if (sessionHeartbeatTimer) {
        clearInterval(sessionHeartbeatTimer);
        sessionHeartbeatTimer = null;
      }
    };

    clearAllSyncTimersRef.current = clearTimers;

    const startFallbackPoll = (user: FirebaseUser) => {
      if (fallbackPollTimer || isDisposed || isQuotaCooldownActive()) return;
      fallbackPollCount = 0;
      fallbackPollTimer = setInterval(async () => {
        if (isDisposed || currentUserRef.current?.uid !== user.uid || isQuotaCooldownActive()) {
          if (fallbackPollTimer) {
            clearInterval(fallbackPollTimer);
            fallbackPollTimer = null;
          }
          return;
        }
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        if (fallbackPollCount >= MAX_FALLBACK_POLLS) {
          clearInterval(fallbackPollTimer!);
          fallbackPollTimer = null;
          return;
        }
        fallbackPollCount += 1;

        if (pendingCloudPushRef.current) {
          await flushCloudPush(false);
          return;
        }
        const pollRes = await fetchLiveDatabaseDetailed(user.uid, user.email || undefined, true);
        if (isDisposed || currentUserRef.current?.uid !== user.uid) return;
        if (pollRes.status === 'error' && isQuotaExceededError(pollRes.error)) {
          activateQuotaCooldown();
          const translated = translateSyncErrorMessage(pollRes.error);
          lastSyncErrorRef.current = translated;
          setSyncErrorMessage(translated);
          setSyncStatus('error');
          return;
        }
        if (pollRes.status === 'found' && pollRes.db && !pendingCloudPushRef.current) {
          const { database: synced } = syncWorksitesWithODSProjects(pollRes.db);
          const { database: migrated } = migrateInstallationAbonnesTitles(synced);
          const cloned = deepCloneDatabase(migrated);
          dbRef.current = cloned;
          setDb(cloned);
          hasInitialSnapshotRef.current = true;
          setSyncErrorMessage(null);
          setSyncStatus('synced');
        }
      }, FALLBACK_POLL_INTERVAL_MS);
    };

    const attachJournalListener = (user: FirebaseUser) => {
      if (isDisposed || isQuotaCooldownActive()) return;
      if (unsubscribeJournal) {
        unsubscribeJournal();
        unsubscribeJournal = null;
      }
      unsubscribeJournal = subscribeToJournalEntries(
        user.uid,
        (remoteEntries) => {
          if (isDisposed) return;
          applyRemoteJournalWithPending(remoteEntries);
          if (pendingJournalOpsRef.current.size === 0) {
            setJournalSyncStatus('synced');
          }
        },
        async (err) => {
          if (isDisposed) return;
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setJournalSyncStatus('offline');
            return;
          }
          if (isQuotaExceededError(err)) {
            activateQuotaCooldown();
            const translated = translateSyncErrorMessage(err);
            lastSyncErrorRef.current = translated;
            setSyncErrorMessage(translated);
            setSyncStatus('error');
            setJournalSyncStatus('error');
            return;
          }
          const msg = `${(err as any)?.code || ''} ${(err as any)?.message || err || ''}`.toLowerCase();
          if (msg.includes('permission-denied') || msg.includes('unauthenticated')) {
            setJournalSyncStatus('error');
            return;
          }
          const now = Date.now();
          if (now - lastJournalFallbackAt < 60_000) {
            return;
          }
          lastJournalFallbackAt = now;
          try {
            const fallbackEntries = await fetchJournalEntriesFromCloud(user.uid);
            if (!isDisposed) {
              applyRemoteJournalWithPending(fallbackEntries);
            }
          } catch (fbErr) {
            if (isQuotaExceededError(fbErr)) {
              activateQuotaCooldown();
              setJournalSyncStatus('error');
              setSyncErrorMessage(translateSyncErrorMessage(fbErr));
              setSyncStatus('error');
            }
          }
        }
      );
    };

    const attachLiveListener = (user: FirebaseUser) => {
      if (isDisposed || isQuotaCooldownActive()) return;
      if (unsubscribeLive) {
        unsubscribeLive();
        unsubscribeLive = null;
      }
      if (!unsubscribeJournal) {
        attachJournalListener(user);
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }

      const userEmail = user.email || '';
      listenerHealthyRef.current = true;

      unsubscribeLive = subscribeToLiveDatabase(
        user.uid,
        userEmail || undefined,
        (cloudDb) => {
          if (isDisposed) return;
          if (loadSafetyTimer) {
            clearTimeout(loadSafetyTimer);
            loadSafetyTimer = null;
          }
          if (fallbackPollTimer) {
            clearInterval(fallbackPollTimer);
            fallbackPollTimer = null;
          }
          reconnectAttempt = 0;
          listenerHealthyRef.current = true;

          // Do not overwrite newer unsaved local edits while a pending push is waiting to flush
          if (pendingCloudPushRef.current && hasInitialSnapshotRef.current) {
            setIsCloudDataLoading(false);
            return;
          }

          hasInitialSnapshotRef.current = true;
          const { database: synced } = syncWorksitesWithODSProjects(cloudDb);
          const { database: migrated, updatedCount } = migrateInstallationAbonnesTitles(synced);
          const cloned = deepCloneDatabase(migrated);
          dbRef.current = cloned;
          setDb(cloned);
          setIsCloudDataLoading(false);
          setSyncErrorMessage(null);
          setSyncStatus('synced');

          if (updatedCount > 0 && !autoMigratedUsersRef.current.has(user.uid)) {
            autoMigratedUsersRef.current.add(user.uid);
            pendingCloudPushRef.current = true;
            flushCloudPush(false).catch((err) => {
              console.warn('Installation abonnés title migration persist notice:', err);
            });
          }
        },
        async (err) => {
          if (isDisposed) return;
          if (currentUserRef.current?.uid && currentUserRef.current.uid !== user.uid) return;
          console.warn('Real-time listener notice:', err);
          listenerHealthyRef.current = false;
          if (loadSafetyTimer) {
            clearTimeout(loadSafetyTimer);
            loadSafetyTimer = null;
          }
          setIsCloudDataLoading(false);

          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setSyncStatus('offline');
            setIsOnline(false);
            setSyncErrorMessage('الجهاز غير متصل بالإنترنت حالياً.');
            return;
          }

          const combinedMsg = `${(err as any)?.code || ''} ${(err as any)?.message || err || ''}`.toLowerCase();
          const isQuota = isQuotaExceededError(err);
          const isFatalRuleOrQuota =
            isQuota ||
            combinedMsg.includes('permission-denied') ||
            combinedMsg.includes('missing or insufficient permissions') ||
            combinedMsg.includes('unauthenticated');

          if (isFatalRuleOrQuota) {
            if (isQuota) {
              activateQuotaCooldown();
            }
            const translated = translateSyncErrorMessage(err);
            lastSyncErrorRef.current = translated;
            setSyncErrorMessage(translated);
            setSyncStatus('error');
            return;
          }

          if (isPushingRef.current) {
            // Upload in progress via REST/SDK — let the push decide final sync status
            return;
          }

          // Transient stream drop (common on cellular LTE / Safari): verify reachability via HTTPS REST before raising error
          const verifyRes = await fetchLiveDatabaseDetailed(user.uid, userEmail || undefined, true);
          if (isDisposed || currentUserRef.current?.uid !== user.uid) return;

          if (verifyRes.status === 'error' && isQuotaExceededError(verifyRes.error)) {
            activateQuotaCooldown();
            const translated = translateSyncErrorMessage(verifyRes.error);
            lastSyncErrorRef.current = translated;
            setSyncErrorMessage(translated);
            setSyncStatus('error');
            return;
          }

          if (verifyRes.status === 'found' || verifyRes.status === 'empty') {
            if (verifyRes.status === 'found' && verifyRes.db && !pendingCloudPushRef.current) {
              const { database: synced } = syncWorksitesWithODSProjects(verifyRes.db);
              const { database: migrated } = migrateInstallationAbonnesTitles(synced);
              const cloned = deepCloneDatabase(migrated);
              dbRef.current = cloned;
              setDb(cloned);
              hasInitialSnapshotRef.current = true;
            }
            if (pendingCloudPushRef.current) {
              await flushCloudPush(false);
            } else {
              lastSyncErrorRef.current = null;
              setSyncErrorMessage(null);
              setSyncStatus('synced');
            }
            startFallbackPoll(user);
          } else {
            const translated = translateSyncErrorMessage(verifyRes.error || err);
            lastSyncErrorRef.current = translated;
            setSyncErrorMessage(translated);
            setSyncStatus('error');
          }

          if (
            !isQuotaCooldownActive() &&
            reconnectAttempt < MAX_RECONNECT_ATTEMPTS &&
            (currentUserRef.current?.uid === user.uid || auth.currentUser?.uid === user.uid)
          ) {
            const delayMs = Math.min(120_000, 10_000 * Math.pow(2, reconnectAttempt));
            reconnectAttempt += 1;
            reconnectTimer = setTimeout(() => {
              if (
                !isDisposed &&
                !isQuotaCooldownActive() &&
                (currentUserRef.current?.uid === user.uid || auth.currentUser?.uid === user.uid)
              ) {
                enableNetwork(firestore).catch(() => {});
                attachLiveListener(user);
              }
            }, delayMs);
          }
        }
      );
    };

    attachListenerRef.current = attachLiveListener;

    const authSafetyTimer = setTimeout(() => {
      setAuthLoading(false);
    }, 1800);

    // Resolve any pending redirect sign-ins
    checkRedirectResult()
      .catch(err => console.warn('Redirect check notice:', err));

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      authFlowSeq += 1;
      const mySeq = authFlowSeq;
      clearTimeout(authSafetyTimer);
      setAuthLoading(false);
      clearTimers();

      if (!user) {
        // User logged out: clear memory database & blob cache
        if (commitDebounceTimerRef.current) {
          clearTimeout(commitDebounceTimerRef.current);
          commitDebounceTimerRef.current = null;
        }
        if (unsubscribeLive) {
          unsubscribeLive();
          unsubscribeLive = null;
        }
        if (unsubscribeJournal) {
          unsubscribeJournal();
          unsubscribeJournal = null;
        }
        clearAdminAndSessionWatchers();
        listenerHealthyRef.current = false;
        hasInitialSnapshotRef.current = false;
        pendingCloudPushRef.current = false;
        pendingJournalOpsRef.current.clear();
        clearBlobMemoryCache();
        clearJournalCache();
        currentUserRef.current = null;
        activeSessionIdRef.current = '';
        kickedHandledRef.current = false;
        setCurrentUser(null);
        setIsAdmin(false);
        setSubscriberProfile(null);
        setActiveSessionId('');
        setAppGlobalConfig(DEFAULT_APP_CONFIG);
        setSyncEmail('');
        setDb(createEmptyDatabase());
        setJournalEntries([]);
        setSelectedWorksiteId('all');
        setActiveWorkerIdForDetail(null);
        setReceiptToPrint(null);
        setSyncErrorMessage(null);
        setSyncStatus('unauthenticated');
        setJournalSyncStatus('synced');
        setIsCloudDataLoading(false);
        return;
      }

      // Clean up any previous listener & reset memory before attaching new user's stream
      if (commitDebounceTimerRef.current) {
        clearTimeout(commitDebounceTimerRef.current);
        commitDebounceTimerRef.current = null;
      }
      if (unsubscribeLive) {
        unsubscribeLive();
        unsubscribeLive = null;
      }
      if (unsubscribeJournal) {
        unsubscribeJournal();
        unsubscribeJournal = null;
      }
      clearAdminAndSessionWatchers();
      hasInitialSnapshotRef.current = false;
      pendingCloudPushRef.current = false;
      pendingJournalOpsRef.current.clear();
      reconnectAttempt = 0;
      kickedHandledRef.current = false;
      clearBlobMemoryCache();
      clearJournalCache();
      setDb(createEmptyDatabase());
      setJournalEntries([]);
      setSelectedWorksiteId('all');

      // User logged in
      currentUserRef.current = user;
      setCurrentUser(user);
      const userEmail = user.email || '';
      if (userEmail) {
        setSyncEmail(userEmail);
      }

      if (isQuotaCooldownActive()) {
        setIsCloudDataLoading(false);
        setSyncStatus('error');
        setSyncErrorMessage(translateSyncErrorMessage(new Error('quota exceeded')));
        return;
      }

      // Initialize Admin status, Global App Config, Subscriber Profile & Live Session
      (async () => {
        const adminResult = await checkIsAdmin(user);
        if (isDisposed || mySeq !== authFlowSeq || currentUserRef.current?.uid !== user.uid) return;

        setIsAdmin(adminResult);

        unsubscribeAppConfig = subscribeAppGlobalConfig((cfg) => {
          if (!isDisposed) setAppGlobalConfig(cfg);
        });

        const { sessionId: sid, isFreshLogin } = await registerOrReuseActiveSession(
          user,
          currentViewRef.current
        );
        if (isDisposed || mySeq !== authFlowSeq || currentUserRef.current?.uid !== user.uid) return;

        if (isFreshLogin) {
          setDoc(doc(firestore, 'users', user.uid), {
            uid: user.uid,
            email: userEmail,
            displayName: user.displayName || '',
            lastLoginAt: serverTimestamp(),
          }, { merge: true }).catch(() => {
            // ignore profile ping
          });
        }

        activeSessionIdRef.current = sid;
        setActiveSessionId(sid);
        lastHeartbeatAtRef.current = Date.now();

        const syncedSub = await syncSubscriberOnLogin(
          user,
          adminResult,
          currentViewRef.current,
          undefined,
          isFreshLogin
        );
        if (isDisposed || mySeq !== authFlowSeq || currentUserRef.current?.uid !== user.uid) return;
        if (syncedSub) {
          setSubscriberProfile(syncedSub);
        }

        unsubscribeSubscriber = subscribeOwnSubscriber(user.uid, (sub) => {
          if (!isDisposed) setSubscriberProfile(sub);
        });

        unsubscribeOwnSession = subscribeOwnSession(sid, async (reason) => {
          if (isDisposed || kickedHandledRef.current) return;
          kickedHandledRef.current = true;
          clearStoredSessionId(user.uid);
          activeSessionIdRef.current = '';
          setActiveSessionId('');
          try {
            await signOutUser();
          } catch {
            // ignore
          }
          showToast(reason || 'تم إنهاء جلستك من طرف إدارة التطبيق.', 'error');
        });

        sessionHeartbeatTimer = setInterval(() => {
          if (isDisposed || mySeq !== authFlowSeq || currentUserRef.current?.uid !== user.uid) return;
          if (isQuotaCooldownActive()) return;
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
          lastHeartbeatAtRef.current = Date.now();
          heartbeatSession(user, sid, currentViewRef.current, false);
        }, HEARTBEAT_INTERVAL_MS);
      })().catch((err) => {
        console.warn('Admin/session bootstrap notice:', err);
      });

      setIsCloudDataLoading(true);
      setSyncErrorMessage(null);
      setSyncStatus('syncing');

      // Safety timeout so loader never gets stuck
      loadSafetyTimer = setTimeout(() => {
        setIsCloudDataLoading(false);
      }, 3000);

      attachLiveListener(user);
    });

    const handleVisibilityHeartbeat = () => {
      if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      if (isQuotaCooldownActive()) return;
      const activeUser = currentUserRef.current;
      const sid = activeSessionIdRef.current;
      if (!activeUser || !sid) return;
      const now = Date.now();
      if (now - lastHeartbeatAtRef.current >= NAV_HEARTBEAT_MIN_MS) {
        lastHeartbeatAtRef.current = now;
        heartbeatSession(activeUser, sid, currentViewRef.current, false);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityHeartbeat);
    }

    return () => {
      isDisposed = true;
      clearTimeout(authSafetyTimer);
      clearTimers();
      clearAdminAndSessionWatchers();
      clearAllSyncTimersRef.current = null;
      if (commitDebounceTimerRef.current) {
        clearTimeout(commitDebounceTimerRef.current);
        commitDebounceTimerRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityHeartbeat);
      }
      attachListenerRef.current = null;
      unsubscribeAuth();
      if (unsubscribeLive) {
        unsubscribeLive();
      }
      if (unsubscribeJournal) {
        unsubscribeJournal();
      }
    };
  }, []);

  const updateSyncEmail = async (newEmail: string): Promise<void> => {
    const clean = (newEmail || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      showToast('يرجى إدخال بريد إلكتروني صحيح', 'error');
      return;
    }
    setSyncEmail(clean);
    showToast(`حساب المزامنة: ${clean} ☁️`, 'success');
  };

  const loginWithEmail = async (email: string, pass: string, rememberMe: boolean = true) => {
    setSyncStatus('syncing');
    setSyncErrorMessage(null);
    await signInWithEmail(email, pass, rememberMe);
  };

  const loginWithGoogle = async () => {
    setSyncStatus('syncing');
    setSyncErrorMessage(null);
    await signInWithGoogle();
  };

  const resetPassword = async (email: string) => {
    await resetUserPassword(email);
  };

  const logout = async () => {
    try {
      clearQuotaCooldown();
      if (commitDebounceTimerRef.current) {
        clearTimeout(commitDebounceTimerRef.current);
        commitDebounceTimerRef.current = null;
      }
      const activeUid = currentUserRef.current?.uid;
      const activeSid = activeSessionIdRef.current;
      if (activeUid && activeSid) {
        await markSessionOffline(activeUid, activeSid);
      }
      await signOutUser();
      clearBlobMemoryCache();
      clearJournalCache();
      currentUserRef.current = null;
      activeSessionIdRef.current = '';
      kickedHandledRef.current = false;
      pendingCloudPushRef.current = false;
      pendingJournalOpsRef.current.clear();
      hasInitialSnapshotRef.current = false;
      listenerHealthyRef.current = false;
      setCurrentUser(null);
      setIsAdmin(false);
      setSubscriberProfile(null);
      setActiveSessionId('');
      setSyncEmail('');
      setDb(createEmptyDatabase());
      setJournalEntries([]);
      setSelectedWorksiteId('all');
      setActiveWorkerIdForDetail(null);
      setReceiptToPrint(null);
      setActiveQuickAction(null);
      setSyncErrorMessage(null);
      setSyncStatus('unauthenticated');
      setJournalSyncStatus('synced');
      if (!kickedHandledRef.current) {
        showToast('تم تسجيل الخروج بنجاح والعودة لشاشة الدخول', 'info');
      }
    } catch {
      showToast('فشل تسجيل الخروج', 'error');
    }
  };

  const refreshAccessStatus = async () => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return;
    const [adminResult, cfg] = await Promise.all([
      checkIsAdmin(activeUser),
      fetchAppGlobalConfig(),
    ]);
    setIsAdmin(adminResult);
    setAppGlobalConfig(cfg);
    const sub = await syncSubscriberOnLogin(activeUser, adminResult, currentViewRef.current, cfg);
    if (sub) setSubscriberProfile(sub);
    showToast('تم تحديث حالة الحساب والاشتراك', 'info');
  };

  const accessBlockState = getSubscriberAccessBlockReason(subscriberProfile, appGlobalConfig, isAdmin);

  const manualSyncToCloud = async () => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsOnline(false);
      setSyncStatus('offline');
      setSyncErrorMessage('الجهاز غير متصل بالإنترنت حالياً.');
      showToast('لا يوجد اتصال بالإنترنت حالياً.', 'error');
      return;
    }

    clearQuotaCooldown();
    setSyncStatus('syncing');
    setSyncErrorMessage(null);

    try {
      await Promise.race([
        activeUser.getIdToken(),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    } catch {
      // ignore if cached token still valid
    }

    try {
      await enableNetwork(firestore);
    } catch {
      // ignore
    }

    if ((!listenerHealthyRef.current || syncStatusRef.current === 'error') && attachListenerRef.current) {
      attachListenerRef.current(activeUser);
    }

    // Flush pending journal mutations too
    if (pendingJournalOpsRef.current.size > 0) {
      await flushPendingJournalOps(false);
    }

    // If local edits failed to reach cloud earlier, push them first!
    if (pendingCloudPushRef.current) {
      const pushed = await flushCloudPush(true);
      if (pushed) {
        showToast('تمت مزامنة تعديلاتك مع السحابة بنجاح ✓', 'success');
      }
      return;
    }

    // Otherwise pull fresh state from server so edits from other phones appear immediately
    const res = await fetchLiveDatabaseDetailed(activeUser.uid, activeUser.email || undefined, true);
    if (res.status === 'error') {
      if (isQuotaExceededError(res.error)) {
        activateQuotaCooldown();
      }
      const translated = translateSyncErrorMessage(res.error);
      setSyncErrorMessage(translated);
      setSyncStatus('error');
      showToast(translated, 'error');
      return;
    }

    if (res.status === 'found' && res.db) {
      const { database: synced } = syncWorksitesWithODSProjects(res.db);
      const { database: migrated } = migrateInstallationAbonnesTitles(synced);
      const cloned = deepCloneDatabase(migrated);
      dbRef.current = cloned;
      setDb(cloned);
      hasInitialSnapshotRef.current = true;
      setSyncErrorMessage(null);
      setSyncStatus('synced');
      showToast('البيانات متصلة ومحدثة بأحدث نسخة من السحابة ✓', 'success');
      return;
    }

    // Empty cloud workspace: push local database to initialize cloud
    const ok = await flushCloudPush(true);
    if (ok) {
      showToast('تمت مزامنة البيانات مع السحابة بنجاح ✓', 'success');
    }
  };

  // --- CRUD: Workers ---
  const addWorker = (workerData: Omit<Worker, 'id' | 'createdAt'>): Worker => {
    const newWorker: Worker = {
      ...workerData,
      id: `w-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    commitDatabase(prev => ({
      ...prev,
      workers: [newWorker, ...(prev.workers || [])],
    }));
    showToast(`تمت إضافة العامل "${newWorker.name}" وحفظه سحابياً ✓`);
    return newWorker;
  };

  const updateWorker = (id: string, updates: Partial<Worker>) => {
    commitDatabase(prev => ({
      ...prev,
      workers: (prev.workers || []).map(w => (w.id === id ? { ...w, ...updates } : w)),
    }));
    showToast('تم تحديث بيانات العامل بنجاح ✓');
  };

  const archiveWorker = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      workers: (prev.workers || []).map(w => (w.id === id ? { ...w, status: 'archived' } : w)),
    }));
    showToast('تمت أرشفة العامل بنجاح');
  };

  const restoreWorker = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      workers: (prev.workers || []).map(w => (w.id === id ? { ...w, status: 'active' } : w)),
    }));
    showToast('تمت استعادة العامل إلى القائمة النشطة');
  };

  const deleteWorker = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      workers: (prev.workers || []).filter(w => w.id !== id),
      attendance: (prev.attendance || []).filter(a => a.workerId !== id),
      overtime: (prev.overtime || []).filter(o => o.workerId !== id),
      payments: (prev.payments || []).filter(p => p.workerId !== id),
    }));
    if (activeWorkerIdForDetail === id) {
      setActiveWorkerIdForDetail(null);
    }
    showToast('تم حذف العامل وسجلاته نهائياً من السحابة');
  };

  // --- CRUD: Worksites ---
  const addWorksite = (worksiteData: Omit<Worksite, 'id' | 'createdAt'>): Worksite => {
    const today = getTodayDateString();
    const resolvedStartDate = worksiteData.startDate || today;
    const newWsId = `ws-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newWorksite: Worksite = {
      ...worksiteData,
      startDate: resolvedStartDate,
      id: newWsId,
      createdAt: new Date().toISOString(),
    };

    // Auto-create matching ODS project
    const reception = resolvedStartDate;
    const duration = 30;
    const calculatedEnd = calculateODSEndDate(reception, duration);

    const matchingODS: ODSProject = {
      id: `ods-ws-${newWsId}`,
      title: worksiteData.name,
      worksiteId: newWsId,
      clientName: 'اتصالات الجزائر (Algérie Télécom)',
      projectType: 'odn_canalisation',
      odsNumber: worksiteData.code ? `ODS-${worksiteData.code}` : `ODS-${worksiteData.name.replace(/\s+/g, '-')}`,
      odsDate: reception,
      bcNumber: '',
      bcDate: reception,
      receptionDate: reception,
      durationDays: duration,
      calculatedEndDate: calculatedEnd,
      franchiseStatus: 'waiting',
      paymentStatus: 'unpaid',
      applyRetenueGarantie: true,
      retenueGarantieRate: 5,
      retenueGarantieStatus: 'pending',
      currentStage: 'execution',
      notes: worksiteData.description ? `${worksiteData.description} (بانتظار تعبئة رقم الـ ODS والوثائق)` : `ورشة عمل تم فتحها (${worksiteData.name}) - جاهزة لتعبئة رقم الـ ODS وسند الطلب والمراحل.`,
      createdAt: new Date().toISOString(),
    };

    commitDatabase(prev => ({
      ...prev,
      worksites: [newWorksite, ...(prev.worksites || [])],
      odsProjects: [matchingODS, ...(prev.odsProjects || [])],
    }));

    // Auto-open Day 1 Journal de Chantier starting at worksite startDate
    const activeUser = currentUserRef.current || auth.currentUser;
    const nowIso = new Date().toISOString();
    const nowDt = new Date();
    const openTime = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
    const locationPartAr = newWorksite.location ? ` في موقع ${newWorksite.location}` : '';
    const supervisorPartAr = newWorksite.supervisor ? ` تحت إشراف ${newWorksite.supervisor}` : '';
    const locationPartFr = newWorksite.location ? ` à ${newWorksite.location}` : '';
    const supervisorPartFr = newWorksite.supervisor ? ` sous la supervision de ${newWorksite.supervisor}` : '';

    const openingJournalEntry: JournalEntry = {
      id: `jrn-open-${newWsId}`,
      worksiteId: newWsId,
      userId: activeUser?.uid || 'local',
      date: resolvedStartDate,
      time: openTime,
      title: 'افتتاح دفتر يومية الورشة وبداية الأشغال',
      eventType: 'travaux_realises',
      summary: `افتتاح دفتر اليومية وانطلاق مشروع "${newWorksite.name}" بتاريخ ${resolvedStartDate}.`,
      description: `تم افتتاح دفتر يومية الورشة رسمياً وبداية متابعة مشروع "${newWorksite.name}"${locationPartAr}${supervisorPartAr} ابتداءً من تاريخ ${resolvedStartDate}.`,
      arabicText: `تم افتتاح دفتر يومية الورشة رسمياً وبداية متابعة مشروع "${newWorksite.name}"${locationPartAr}${supervisorPartAr} ابتداءً من تاريخ ${resolvedStartDate}.`,
      frenchText: `Ouverture officielle du journal de chantier pour le projet « ${newWorksite.name} »${locationPartFr}${supervisorPartFr} à compter du ${resolvedStartDate}.`,
      preferredLang: 'ar',
      observations: newWorksite.description ? `وصف المشروع: ${newWorksite.description}` : '',
      inputMethod: 'manual',
      attachments: [],
      createdAt: nowIso,
      updatedAt: nowIso,
      aiGenerated: false,
    };

    const nextJournalList = [
      openingJournalEntry,
      ...journalEntriesRef.current.filter((e) => e.id !== openingJournalEntry.id),
    ].sort(compareJournalEntriesDesc);
    journalEntriesRef.current = nextJournalList;
    setJournalEntries(nextJournalList);

    if (activeUser) {
      pendingJournalOpsRef.current.set(openingJournalEntry.id, {
        type: 'upsert',
        entry: openingJournalEntry,
      });
      void flushPendingJournalOps(true);
    }

    showToast(`تم إنشاء الورشة وافتتاح دفتر اليومية ومشروع الـ ODS "${newWorksite.name}" بنجاح 📑`, 'success');
    return newWorksite;
  };

  const updateWorksite = (id: string, updates: Partial<Worksite>) => {
    const today = getTodayDateString();
    commitDatabase(prev => {
      const updatedWorksites = (prev.worksites || []).map(ws => {
        if (ws.id !== id) return ws;
        const nextStatus = updates.status ?? ws.status;
        let nextEndDate = updates.endDate !== undefined ? updates.endDate : ws.endDate;
        if ((nextStatus === 'completed' || nextStatus === 'archived') && !nextEndDate) {
          nextEndDate = today;
        }
        return {
          ...ws,
          ...updates,
          endDate: nextEndDate || undefined,
          updatedAt: new Date().toISOString(),
        };
      });
      const updatedODS = (prev.odsProjects || []).map(p => {
        if (p.worksiteId === id) {
          return {
            ...p,
            title: updates.name !== undefined ? updates.name : p.title,
            updatedAt: new Date().toISOString(),
          };
        }
        return p;
      });
      return {
        ...prev,
        worksites: updatedWorksites,
        odsProjects: updatedODS,
      };
    });
    showToast('تم تحديث بيانات الورشة ومشروع الـ ODS بنجاح');
  };

  const deleteWorksite = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      worksites: (prev.worksites || []).filter(ws => ws.id !== id),
      workers: (prev.workers || []).map(w => w.assignedWorksiteId === id ? { ...w, assignedWorksiteId: undefined } : w),
      attendance: (prev.attendance || []).filter(a => a.worksiteId !== id),
      overtime: (prev.overtime || []).filter(o => o.worksiteId !== id),
      expenses: (prev.expenses || []).filter(e => e.worksiteId !== id),
      odsProjects: (prev.odsProjects || []).filter(p => p.worksiteId !== id),
    }));
    if (selectedWorksiteId === id) {
      setSelectedWorksiteId('all');
    }
    showToast('تم حذف الورشة وسجلاتها ومشروعها بنجاح');
  };

  // --- CRUD: Attendance ---
  const setAttendanceRecord = (record: {
    workerId: string;
    worksiteId: string;
    date: string;
    status: AttendanceStatus;
    notes?: string;
  }) => {
    const worker = dbRef.current.workers.find(w => w.id === record.workerId);
    const wageSnapshot = worker ? worker.dailyWage : 0;

    commitDatabase(prev => {
      const existingIndex = prev.attendance.findIndex(
        a => a.workerId === record.workerId && a.date === record.date
      );

      if (existingIndex >= 0) {
        const updated = [...prev.attendance];
        updated[existingIndex] = {
          ...updated[existingIndex],
          worksiteId: record.worksiteId,
          status: record.status,
          notes: record.notes,
          dailyWageSnapshot: updated[existingIndex].dailyWageSnapshot || wageSnapshot,
          updatedAt: new Date().toISOString(),
        };
        return { ...prev, attendance: updated };
      } else {
        const newRecord: AttendanceRecord = {
          id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          workerId: record.workerId,
          worksiteId: record.worksiteId,
          date: record.date,
          status: record.status,
          dailyWageSnapshot: wageSnapshot,
          notes: record.notes,
          updatedAt: new Date().toISOString(),
        };
        return { ...prev, attendance: [newRecord, ...prev.attendance] };
      }
    });
  };

  const batchSetAttendance = (
    records: {
      workerId: string;
      worksiteId: string;
      date: string;
      status: AttendanceStatus;
      notes?: string;
    }[]
  ) => {
    commitDatabase(prev => {
      const currentAttendance = [...prev.attendance];

      for (const rec of records) {
        const worker = prev.workers.find(w => w.id === rec.workerId);
        const wageSnapshot = worker ? worker.dailyWage : 0;

        const idx = currentAttendance.findIndex(
          a => a.workerId === rec.workerId && a.date === rec.date
        );

        if (idx >= 0) {
          currentAttendance[idx] = {
            ...currentAttendance[idx],
            worksiteId: rec.worksiteId,
            status: rec.status,
            notes: rec.notes !== undefined ? rec.notes : currentAttendance[idx].notes,
            dailyWageSnapshot: currentAttendance[idx].dailyWageSnapshot || wageSnapshot,
            updatedAt: new Date().toISOString(),
          };
        } else {
          currentAttendance.push({
            id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            workerId: rec.workerId,
            worksiteId: rec.worksiteId,
            date: rec.date,
            status: rec.status,
            dailyWageSnapshot: wageSnapshot,
            notes: rec.notes,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      return { ...prev, attendance: currentAttendance };
    });
    showToast('تم تسجيل الحضور وحفظه مباشرة في السحابة ✓');
  };

  const deleteAttendanceRecord = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      attendance: prev.attendance.filter(a => a.id !== id),
    }));
    showToast('تم إلغاء الحالة وإعادة العامل لغير مسجل', 'info');
  };

  // --- CRUD: Overtime ---
  const addOvertimeRecord = (record: {
    workerId: string;
    worksiteId: string;
    date: string;
    hours: number;
    hourlyRate?: number;
    notes?: string;
  }) => {
    const worker = dbRef.current.workers.find(w => w.id === record.workerId);
    const hourlyRateSnapshot = record.hourlyRate || (worker ? worker.overtimeHourlyRate : 0);
    const totalAmount = record.hours * hourlyRateSnapshot;

    const newOvertime: OvertimeRecord = {
      id: `ot-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      workerId: record.workerId,
      worksiteId: record.worksiteId,
      date: record.date,
      hours: record.hours,
      hourlyRateSnapshot,
      totalAmount,
      notes: record.notes,
      createdAt: new Date().toISOString(),
    };

    commitDatabase(prev => ({
      ...prev,
      overtime: [newOvertime, ...prev.overtime],
    }));
    showToast(`تم تسجيل ${record.hours} ساعة إضافية بنجاح`);
  };

  const updateOvertimeRecord = (id: string, updates: Partial<OvertimeRecord>) => {
    commitDatabase(prev => {
      const updated = prev.overtime.map(ot => {
        if (ot.id !== id) return ot;
        const newHours = updates.hours !== undefined ? updates.hours : ot.hours;
        const newRate = updates.hourlyRateSnapshot !== undefined ? updates.hourlyRateSnapshot : ot.hourlyRateSnapshot;
        const totalAmount = Math.round(Number(newHours) * Number(newRate));
        return {
          ...ot,
          ...updates,
          hours: newHours,
          hourlyRateSnapshot: newRate,
          totalAmount,
        };
      });
      return { ...prev, overtime: updated };
    });
    showToast('تم تعديل سجل الساعات الإضافية بنجاح');
  };

  const deleteOvertimeRecord = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      overtime: prev.overtime.filter(o => o.id !== id),
    }));
    showToast('تم حذف سجل الساعات الإضافية');
  };

  // --- CRUD: Payments & Advances ---
  const addPaymentRecord = (recordData: Omit<PaymentRecord, 'id' | 'createdAt'>): PaymentRecord => {
    const newRecord: PaymentRecord = {
      ...recordData,
      id: `pay-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    commitDatabase(prev => ({
      ...prev,
      payments: [newRecord, ...prev.payments],
    }));

    const typeName = 
      newRecord.type === 'advance' ? 'التسبيق' : 
      newRecord.type === 'wage_payment' ? 'دفعة الأجر' : 'المكافأة';

    showToast(`تم تسجيل ${typeName} بمبلغ ${newRecord.amount} د.ج بنجاح`);
    return newRecord;
  };

  const updatePaymentRecord = (id: string, updates: Partial<PaymentRecord>) => {
    commitDatabase(prev => ({
      ...prev,
      payments: prev.payments.map(p => (p.id === id ? { ...p, ...updates } : p)),
    }));
    showToast('تم تعديل سجل المعاملة المالية بنجاح');
  };

  const deletePaymentRecord = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      payments: prev.payments.filter(p => p.id !== id),
    }));
    showToast('تم حذف سجل الدفع');
  };

  // --- CRUD: Expenses ---
  const addExpenseRecord = (recordData: Omit<ExpenseRecord, 'id' | 'createdAt'>) => {
    const newRecord: ExpenseRecord = {
      ...recordData,
      id: `exp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    commitDatabase(prev => ({
      ...prev,
      expenses: [newRecord, ...prev.expenses],
    }));
    showToast(`تم تسجيل المصروف "${newRecord.name || ''}" بمبلغ ${newRecord.amount} د.ج`);
  };

  const updateExpenseRecord = (id: string, updates: Partial<ExpenseRecord>) => {
    commitDatabase(prev => ({
      ...prev,
      expenses: prev.expenses.map(e => (e.id === id ? { ...e, ...updates, updatedAt: new Date().toISOString() } : e)),
    }));
    showToast('تم تعديل سجل المصروف بنجاح');
  };

  const deleteExpenseRecord = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      expenses: prev.expenses.filter(e => e.id !== id),
    }));
    showToast('تم حذف سجل المصروف');
  };

  // --- CRUD: Files & Documents ---
  const addFileRecord = (fileData: Omit<AppFileRecord, 'id' | 'createdAt'>): AppFileRecord => {
    const newRecord: AppFileRecord = {
      ...fileData,
      id: `file-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    commitDatabase(prev => ({
      ...prev,
      files: [newRecord, ...(prev.files || [])],
    }), true);
    showToast(`تم حفظ الملف "${newRecord.name}" سحابياً بنجاح 📁`);
    return newRecord;
  };

  const updateFileRecord = (id: string, updates: Partial<AppFileRecord>) => {
    commitDatabase(prev => ({
      ...prev,
      files: (prev.files || []).map(f => (f.id === id ? { ...f, ...updates, updatedAt: new Date().toISOString() } : f)),
    }), true);
    showToast('تم تحديث بيانات الملف بنجاح');
  };

  const deleteFileRecord = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      files: (prev.files || []).filter(f => f.id !== id),
    }));
    showToast('تم حذف الملف بنجاح');
  };

  // --- CRUD: ODS Projects ---
  const addODSProject = (projectData: Omit<ODSProject, 'id' | 'createdAt'>): ODSProject => {
    const duplicate = findDuplicateODSProject(dbRef.current.odsProjects || [], projectData.odsNumber);
    if (duplicate) {
      const msg = `ممنوع تكرار نفس الـ ODS! الرقم "${projectData.odsNumber}" مسجل مسبقاً للمشروع "${duplicate.title}".`;
      showToast(msg, 'error');
      throw new Error(msg);
    }

    let targetWorksiteId = projectData.worksiteId;
    let newWorksiteCreated: Worksite | null = null;

    const existingWorksite = targetWorksiteId ? dbRef.current.worksites.find(ws => ws.id === targetWorksiteId) : null;

    if (!existingWorksite) {
      const generatedWsId = `ws-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const effectiveReception = projectData.receptionDate || projectData.odsDate || getTodayDateString();
      const computedStartDate = calculateProjectStartDateFromReception(effectiveReception);
      newWorksiteCreated = {
        id: generatedWsId,
        name: projectData.title?.trim() || `ODS ${projectData.odsNumber}`,
        code: projectData.odsNumber || `WS-${Math.floor(100 + Math.random() * 900)}`,
        location: projectData.location?.trim() || 'غير محدد',
        supervisor: currentUser?.displayName || 'المشرف العام',
        startDate: computedStartDate,
        status: 'active',
        description: projectData.notes || `ورشة عمل مفتوحة تلقائياً لمشروع الـ ODS رقم ${projectData.odsNumber}`,
        createdAt: new Date().toISOString(),
      };
      targetWorksiteId = generatedWsId;
    }

    const newProject: ODSProject = {
      ...projectData,
      worksiteId: targetWorksiteId,
      id: `ods-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      createdAt: new Date().toISOString(),
    };

    commitDatabase(prev => ({
      ...prev,
      worksites: newWorksiteCreated ? [newWorksiteCreated, ...prev.worksites] : prev.worksites,
      odsProjects: [newProject, ...(prev.odsProjects || [])],
    }), true);

    if (newWorksiteCreated) {
      // Auto-open Day 1 Journal entry starting on the official Project Start Date
      const activeUser = currentUserRef.current || auth.currentUser;
      const nowIso = new Date().toISOString();
      const nowDt = new Date();
      const openTime = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
      const openingEntry: JournalEntry = {
        id: `jrn-open-${newWorksiteCreated.id}`,
        worksiteId: newWorksiteCreated.id,
        userId: activeUser?.uid || 'local',
        date: newWorksiteCreated.startDate,
        time: openTime,
        title: 'افتتاح دفتر يومية الورشة وبداية الأشغال',
        eventType: 'travaux_realises',
        summary: `بداية المشروع "${newWorksiteCreated.name}" بتاريخ ${newWorksiteCreated.startDate} (اليوم الموالي لاستلام ODS ${newProject.odsNumber}).`,
        description: `تم افتتاح دفتر يومية الورشة رسمياً لمتابعة مشروع "${newWorksiteCreated.name}" (${newProject.odsNumber}) ابتداءً من تاريخ بداية الأشغال ${newWorksiteCreated.startDate}.`,
        arabicText: `تم افتتاح دفتر يومية الورشة رسمياً لمتابعة مشروع "${newWorksiteCreated.name}" (${newProject.odsNumber}) ابتداءً من تاريخ بداية الأشغال ${newWorksiteCreated.startDate}.`,
        frenchText: `Ouverture officielle du journal de chantier pour le projet « ${newWorksiteCreated.name} » (ODS ${newProject.odsNumber}) à compter du ${newWorksiteCreated.startDate}.`,
        preferredLang: 'ar',
        observations: `تاريخ استلام ODS: ${newProject.receptionDate || newProject.odsDate}`,
        inputMethod: 'manual',
        attachments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
        aiGenerated: false,
      };
      const nextJournalList = [
        openingEntry,
        ...journalEntriesRef.current.filter((e) => e.id !== openingEntry.id),
      ].sort(compareJournalEntriesDesc);
      journalEntriesRef.current = nextJournalList;
      setJournalEntries(nextJournalList);
      if (activeUser) {
        pendingJournalOpsRef.current.set(openingEntry.id, { type: 'upsert', entry: openingEntry });
        void flushPendingJournalOps(true);
      }

      showToast(`تم فتح مشروع الـ ODS وإنشاء ورشة العمل "${newWorksiteCreated.name}" (${newWorksiteCreated.location}) تلقائياً 📑`, 'success');
    } else {
      showToast(`تم فتح مشروع الـ ODS "${newProject.title}" بنجاح 📑`, 'success');
    }
    return newProject;
  };

  const updateODSProject = (id: string, updates: Partial<ODSProject>) => {
    if (updates.odsNumber !== undefined) {
      const duplicate = findDuplicateODSProject(dbRef.current.odsProjects || [], updates.odsNumber, id);
      if (duplicate) {
        const msg = `ممنوع تكرار نفس الـ ODS! الرقم "${updates.odsNumber}" مسجل مسبقاً للمشروع "${duplicate.title}".`;
        showToast(msg, 'error');
        throw new Error(msg);
      }
    }

    commitDatabase(prev => {
      const targetProject = (prev.odsProjects || []).find(p => p.id === id);
      const worksiteId = updates.worksiteId ?? targetProject?.worksiteId;

      const updatedODS = (prev.odsProjects || []).map(p => 
        p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
      );
      const savedProj = updatedODS.find(p => p.id === id);
      const shouldSyncStart = updates.receptionDate !== undefined || updates.odsDate !== undefined;
      const effectiveRec = savedProj?.receptionDate || savedProj?.odsDate;
      const syncedStartDate = shouldSyncStart && effectiveRec ? calculateProjectStartDateFromReception(effectiveRec) : undefined;

      const updatedWorksites = prev.worksites.map(ws => {
        if (ws.id === worksiteId) {
          return {
            ...ws,
            name: updates.title !== undefined ? updates.title : ws.name,
            code: updates.odsNumber !== undefined ? updates.odsNumber : ws.code,
            location: updates.location !== undefined ? (updates.location.trim() || ws.location) : ws.location,
            startDate: syncedStartDate || ws.startDate,
          };
        }
        return ws;
      });

      return {
        ...prev,
        worksites: updatedWorksites,
        odsProjects: updatedODS,
      };
    }, true);
    showToast('تم تحديث مشروع الـ ODS والورشة بنجاح ⚡', 'success');
  };

  const deleteODSProject = (id: string) => {
    commitDatabase(prev => ({
      ...prev,
      odsProjects: (prev.odsProjects || []).filter(p => p.id !== id),
    }));
    showToast('تم حذف مشروع الـ ODS بنجاح', 'info');
  };

  const commitBulkDatabase = async (
    updater: (prev: AppDatabase) => AppDatabase,
    toastMessage?: string
  ): Promise<void> => {
    const ok = await commitDatabase(updater, true);
    if (!ok) {
      throw new Error(
        lastSyncErrorRef.current ||
          'تعذر رفع التعديلات إلى السحابة حالياً. يرجى التحقق من الشبكة والمحاولة مجدداً.'
      );
    }
    if (toastMessage) {
      showToast(toastMessage, 'success');
    }
  };

  // --- CRUD: Journal de Chantier (دفتر يومية الورشة) ---
  const addJournalEntry = async (
    entryData: Omit<JournalEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ): Promise<JournalEntry> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    const nowIso = new Date().toISOString();
    const newEntry: JournalEntry = {
      ...entryData,
      id: `jrn-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userId: activeUser?.uid || 'local',
      attachments: entryData.attachments || [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextList = [newEntry, ...journalEntriesRef.current.filter((e) => e.id !== newEntry.id)].sort(
      compareJournalEntriesDesc
    );
    journalEntriesRef.current = nextList;
    setJournalEntries(nextList);

    if (activeUser) {
      pendingJournalOpsRef.current.set(newEntry.id, { type: 'upsert', entry: newEntry });
      const ok = await flushPendingJournalOps(true);
      if (ok) {
        showToast('تم حفظ التسجيل في دفتر يومية الورشة ومزامنته سحابياً ✓', 'success');
      } else {
        showToast('تم حفظ التسجيل مؤقتاً وسيتم رفعه تلقائياً عند عودة الاتصال', 'info');
      }
    }
    return newEntry;
  };

  const updateJournalEntry = async (id: string, updates: Partial<JournalEntry>): Promise<void> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    const existing = journalEntriesRef.current.find((e) => e.id === id);
    if (!existing) return;

    const updatedEntry: JournalEntry = {
      ...existing,
      ...updates,
      id: existing.id,
      worksiteId: existing.worksiteId,
      userId: activeUser?.uid || existing.userId,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    };

    const nextList = journalEntriesRef.current
      .map((e) => (e.id === id ? updatedEntry : e))
      .sort(compareJournalEntriesDesc);
    journalEntriesRef.current = nextList;
    setJournalEntries(nextList);

    if (activeUser) {
      pendingJournalOpsRef.current.set(updatedEntry.id, { type: 'upsert', entry: updatedEntry });
      const ok = await flushPendingJournalOps(true);
      if (ok) {
        showToast('تم تعديل التسجيل في دفتر اليومية ومزامنته ✓', 'success');
      } else {
        showToast('تم حفظ التعديل مؤقتاً وستتم مزامنته عند عودة الشبكة', 'info');
      }
    }
  };

  const deleteJournalEntry = async (id: string): Promise<void> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    const target = journalEntriesRef.current.find((e) => e.id === id);

    const nextList = journalEntriesRef.current.filter((e) => e.id !== id);
    journalEntriesRef.current = nextList;
    setJournalEntries(nextList);

    if (activeUser) {
      pendingJournalOpsRef.current.set(id, { type: 'delete', entryId: id, snapshot: target });
      const ok = await flushPendingJournalOps(true);
      if (ok) {
        showToast('تم حذف التسجيل من دفتر اليومية نهائياً', 'info');
      }
    }
  };

  const retryJournalSync = async (): Promise<void> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return;
    if (pendingJournalOpsRef.current.size > 0) {
      const ok = await flushPendingJournalOps(true);
      if (ok) {
        showToast('تمت مزامنة دفتر اليومية مع السحابة ✓', 'success');
      }
    } else {
      setJournalSyncStatus('syncing');
      try {
        const remote = await fetchJournalEntriesFromCloud(activeUser.uid);
        applyRemoteJournalWithPending(remote);
        setJournalSyncStatus('synced');
        showToast('تم تحديث دفتر اليومية من السحابة ✓', 'success');
      } catch (err) {
        setJournalSyncStatus('error');
        showToast(translateSyncErrorMessage(err), 'error');
      }
    }
  };

  // --- Backup & Data Controls ---
  const exportBackup = () => {
    exportDatabaseAsJSON(dbRef.current);
    showToast('تم تصدير النسخة الاحتياطية بنجاح 💾');
  };

  const importBackup = (jsonString: string) => {
    const result = importDatabaseFromJSON(jsonString);
    if (result.success && result.data) {
      allowDestructiveOverwriteRef.current = true;
      commitDatabase(() => result.data!, true);
      showToast('تم استيراد البيانات ورفعها مباشرة إلى السحابة بنجاح ☁️');
      return { success: true };
    }
    return { success: false, error: result.error };
  };

  const resetToDemoData = () => {
    const initial = generateInitialDatabase();
    setSelectedWorksiteId('all');
    setActiveWorkerIdForDetail(null);
    setReceiptToPrint(null);
    setActiveQuickAction(null);
    allowDestructiveOverwriteRef.current = true;
    commitDatabase(() => initial, true);
    showToast('تمت استعادة البيانات النموذجية ورفعها إلى السحابة بنجاح', 'success');
  };

  const clearAllData = () => {
    const emptyDb: AppDatabase = {
      version: 1,
      lastBackupDate: new Date().toISOString(),
      workers: [],
      worksites: [],
      attendance: [],
      overtime: [],
      payments: [],
      expenses: [],
      files: [],
      odsProjects: [],
    };
    setSelectedWorksiteId('all');
    setActiveWorkerIdForDetail(null);
    setReceiptToPrint(null);
    setActiveQuickAction(null);
    allowDestructiveOverwriteRef.current = true;
    commitDatabase(() => emptyDb, true);
    showToast('تم مسح جميع البيانات بنجاح والبدء من الصفر', 'success');
  };

  // Compatibility helpers
  const purgeDemoDataFromApp = async () => {
    const cleanDb: AppDatabase = {
      ...dbRef.current,
      workers: (dbRef.current.workers || []).filter(w => !['w-1', 'w-2', 'w-3', 'w-4', 'w-5', 'w-6'].includes(w.id)),
      worksites: (dbRef.current.worksites || []).filter(ws => !['ws-1', 'ws-2', 'ws-3'].includes(ws.id)),
    };
    await commitDatabase(() => cleanDb, true);
    showToast('تم تنظيف البيانات التجريبية وحفظ الحسابات الحقيقية فقط ✓', 'success');
  };

  const forcePushLocalToCloud = async () => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return;
    const localSnapshot = dbRef.current;
    const hasAnyLocalData =
      (localSnapshot.workers?.length || 0) > 0 ||
      (localSnapshot.worksites?.length || 0) > 0 ||
      (localSnapshot.odsProjects?.length || 0) > 0 ||
      (localSnapshot.attendance?.length || 0) > 0 ||
      (localSnapshot.payments?.length || 0) > 0 ||
      (localSnapshot.expenses?.length || 0) > 0 ||
      (localSnapshot.files?.length || 0) > 0;
    if (!hasAnyLocalData) {
      showToast('بيانات هذا الجهاز فارغة حالياً — تم إيقاف الرفع لحماية بيانات السحابة.', 'error');
      return;
    }
    clearQuotaCooldown();
    pendingCloudPushRef.current = true;
    const ok = await flushCloudPush(true);
    if (ok) {
      showToast('تم اعتماد البيانات وتحديثها في السحابة لجميع أجهزتك ☁️', 'success');
    }
  };

  const forcePullCloudToLocal = async () => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return;

    clearQuotaCooldown();
    setSyncStatus('syncing');
    setSyncErrorMessage(null);
    const res = await fetchLiveDatabaseDetailed(activeUser.uid, activeUser.email || undefined, true);
    if (res.status === 'error') {
      if (isQuotaExceededError(res.error)) {
        activateQuotaCooldown();
      }
      const translated = translateSyncErrorMessage(res.error);
      setSyncErrorMessage(translated);
      setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      showToast(translated, 'error');
      throw new Error(translated);
    }

    if (res.status === 'found' && res.db) {
      pendingCloudPushRef.current = false;
      const { database: synced } = syncWorksitesWithODSProjects(res.db);
      const { database: migrated } = migrateInstallationAbonnesTitles(synced);
      const cloned = deepCloneDatabase(migrated);
      dbRef.current = cloned;
      setDb(cloned);
      hasInitialSnapshotRef.current = true;
      setSyncErrorMessage(null);
      setSyncStatus('synced');
      showToast('تم استيراد نسخة السحابة وتطبيقها بنجاح ☁️', 'success');
      return;
    }

    setSyncStatus('synced');
    showToast('لا توجد نسخة أحدث في السحابة — البيانات الحالية محدثة ☁️', 'info');
  };

  const loadCloudSnapshots = async (): Promise<CloudBackupSummary[]> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return [];
    const list = await listCloudBackupSnapshots(activeUser.uid);
    setCloudSnapshots(list);
    return list;
  };

  const restoreSnapshot = async (snapshotDocId: string): Promise<boolean> => {
    const activeUser = currentUserRef.current || auth.currentUser;
    if (!activeUser) return false;
    const loaded = await loadCloudBackupSnapshot(snapshotDocId, activeUser.uid);
    if (!loaded) {
      showToast('تعذر تحميل نسخة الأمان المختارة من السحابة', 'error');
      return false;
    }
    allowDestructiveOverwriteRef.current = true;
    const ok = await commitDatabase(() => loaded, true);
    if (ok) {
      showToast('تمت استعادة نقطة الأمان السحابية واعتمادها بنجاح ☁️', 'success');
    }
    return ok;
  };

  return (
    <AppContext.Provider
      value={{
        db,
        selectedWorksiteId,
        setSelectedWorksiteId,
        currentUser,
        authLoading,
        isCloudDataLoading,
        syncEmail,
        updateSyncEmail,
        syncStatus,
        syncErrorMessage,
        loginWithEmail,
        loginWithGoogle,
        resetPassword,
        logout,
        manualSyncToCloud,
        isAdmin,
        subscriberProfile,
        appGlobalConfig,
        activeSessionId,
        currentViewName,
        setCurrentViewName,
        accessBlockState,
        refreshAccessStatus,
        addWorker,
        updateWorker,
        archiveWorker,
        restoreWorker,
        deleteWorker,
        addWorksite,
        updateWorksite,
        deleteWorksite,
        setAttendanceRecord,
        batchSetAttendance,
        deleteAttendanceRecord,
        addOvertimeRecord,
        updateOvertimeRecord,
        deleteOvertimeRecord,
        addPaymentRecord,
        updatePaymentRecord,
        deletePaymentRecord,
        addExpenseRecord,
        updateExpenseRecord,
        deleteExpenseRecord,
        addFileRecord,
        updateFileRecord,
        deleteFileRecord,
        addODSProject,
        updateODSProject,
        deleteODSProject,
        commitBulkDatabase,
        exportBackup,
        importBackup,
        resetToDemoData,
        clearAllData,
        receiptToPrint,
        openReceiptModal: (rec) => setReceiptToPrint(rec),
        closeReceiptModal: () => setReceiptToPrint(null),
        activeWorkerIdForDetail,
        openWorkerDetail: (id) => setActiveWorkerIdForDetail(id),
        closeWorkerDetail: () => setActiveWorkerIdForDetail(null),
        activeQuickAction,
        setActiveQuickAction,
        toast,
        showToast,
        purgeDemoDataFromApp,
        hasMixedDemo: false,
        availableSnapshots: [],
        cloudSnapshots,
        loadCloudSnapshots,
        restoreSnapshot,
        forcePushLocalToCloud,
        forcePullCloudToLocal,
        journalEntries,
        journalSyncStatus,
        addJournalEntry,
        updateJournalEntry,
        deleteJournalEntry,
        retryJournalSync,
      }}
    >
      {children}
      
      {/* Offline Barrier Modal: Displays immediately when internet is disconnected */}
      <OfflineNoticeModal 
        isOnline={isOnline} 
        onRetry={async () => {
          if (typeof navigator !== 'undefined' && navigator.onLine) {
            setIsOnline(true);
            await manualSyncToCloud();
          } else {
            showToast('لا يزال جهازك غير متصل بالإنترنت. يرجى تفعيل Wi-Fi أو بيانات الهاتف.', 'error');
          }
        }} 
      />
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
