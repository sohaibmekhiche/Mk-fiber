import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  getFirestore, 
  initializeFirestore,
  memoryLocalCache,
  doc, 
  getDocFromServer,
  enableNetwork
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);
export const storage = getStorage(app);

// Initialize Firestore:
// Always use memoryLocalCache (pure online source of truth) so stale browser IndexedDB caches
// from previous weeks/months can NEVER emit outdated data and overwrite newer cloud records.
function createFirestoreInstance() {
  const dbId = (firebaseConfig as any).firestoreDatabaseId;
  const mobileOrSafari = isMobileOrSafari();

  try {
    return initializeFirestore(app, {
      localCache: memoryLocalCache(),
      ...(mobileOrSafari
        ? { experimentalForceLongPolling: true }
        : { experimentalAutoDetectLongPolling: true }),
      ignoreUndefinedProperties: true,
    }, dbId);
  } catch {
    try {
      if (dbId) {
        return getFirestore(app, dbId);
      }
      return getFirestore(app);
    } catch (fallbackErr) {
      console.warn('Falling back to default getFirestore instance:', fallbackErr);
      return getFirestore(app);
    }
  }
}

export const firestore = createFirestoreInstance();
export { enableNetwork };

// Initialize Auth
export const auth = getAuth(app);

// Google Auth Provider
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account'
});

// Error handling according to Firebase Integration Skill
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errCode = (error as any)?.code ? String((error as any).code) : '';
  const errMsg = error instanceof Error ? error.message : String(error);
  return {
    error: errCode && !errMsg.includes(errCode) ? `[${errCode}] ${errMsg}` : errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Test Connection on initial boot as required by skill with graceful offline fallback
export async function testConnection(): Promise<boolean> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    console.warn('Firestore client is operating offline.');
    return false;
  }
  try {
    const pingPromise = getDocFromServer(doc(firestore, 'test', 'connection'));
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('the client is offline or timed out')), 5000)
    );
    await Promise.race([pingPromise, timeoutPromise]);
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('the client is offline') || error.message.includes('timed out'))
    ) {
      console.warn('Firestore client is operating offline.');
    }
    return false;
  }
}

// Initial connection test
testConnection();

// Auth helpers
export function translateAuthError(error: unknown): string {
  if (!error) return 'حدث خطأ غير معروف';
  const code = (error as any)?.code || (error instanceof Error ? error.message : String(error));
  
  if (code.includes('auth/invalid-credential') || code.includes('auth/wrong-password')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. يرجى التأكد من البيانات.';
  }
  if (code.includes('auth/user-not-found')) {
    return 'هذا الحساب غير مسجل في النظام. يُسمح فقط بدخول الحسابات المسجلة مسبقاً.';
  }
  if (code.includes('auth/invalid-email')) {
    return 'صيغة البريد الإلكتروني غير صالحة. يرجى كتابة بريد صحيح.';
  }
  if (code.includes('auth/user-disabled')) {
    return 'تم تعطيل هذا الحساب. يرجى الاتصال بالإدارة للمساعدة.';
  }
  if (code.includes('auth/too-many-requests')) {
    return 'تم حظر المحاولات مؤقتاً لتكرار محاولات الدخول الخاطئة. يرجى الانتظار دقيقة والمحاولة مجدداً.';
  }
  if (code.includes('auth/network-request-failed')) {
    return 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.';
  }
  if (code.includes('auth/popup-closed-by-user')) {
    return 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.';
  }
  if (code.includes('auth/operation-not-allowed')) {
    return 'طريقة تسجيل الدخول هذه غير مفعلة حالياً في إعدادات خادم Firebase.';
  }
  if (code.includes('safari-popup-blocked') || code.includes('auth/popup-blocked')) {
    return 'قام متصفح Safari بمنع النافذة المنبثقة لحساب Google. يرجى تسجيل الدخول بالبريد الإلكتروني وكلمة المرور مباشرة لتفادي أي حظر، أو تفعيل النوافذ المنبثقة من إعدادات Safari (الإعدادات > Safari > إيقاف منع النوافذ المنبثقة).';
  }
  if (code.includes('auth/cancelled-popup-request')) {
    return 'تم إلغاء طلب تسجيل الدخول. يمكنك استخدام البريد الإلكتروني وكلمة المرور.';
  }
  return 'تعذر إتمام العملية: ' + (error instanceof Error ? error.message : String(error));
}

export function isMobileOrSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isMobile = /android|iphone|ipad|ipod|mobile/.test(ua);
  return isIOS || isMobile;
}

export async function signInWithEmail(email: string, pass: string, rememberMe: boolean = true): Promise<FirebaseUser> {
  const cleanEmail = email.trim();
  try {
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  } catch (err) {
    console.warn('Persistence configuration warning:', err);
  }

  const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, pass);
  return userCredential.user;
}

export async function resetUserPassword(email: string): Promise<void> {
  const cleanEmail = email.trim();
  await sendPasswordResetEmail(auth, cleanEmail);
}

export async function checkRedirectResult(): Promise<FirebaseUser | null> {
  try {
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));
    const result = await Promise.race([
      getRedirectResult(auth),
      timeoutPromise
    ]);
    if (result && (result as any).user) {
      console.log('Successfully completed redirect sign-in for:', (result as any).user.email);
      try {
        if (typeof window !== 'undefined' && window.location.search) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } catch {
        // ignore
      }
      return (result as any).user;
    }
    return null;
  } catch (error) {
    console.warn('Redirect sign-in resolution notice:', error);
    try {
      if (typeof window !== 'undefined' && window.location.search) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch {
      // ignore
    }
    return null;
  }
}

export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  try {
    // On all platforms (desktop & mobile Safari), use popup.
    // Note: Never fall back to signInWithRedirect on Safari/iOS because
    // Apple ITP storage partitioning between *.ai.studio and *.firebaseapp.com
    // causes signInWithRedirect to hang forever on a blank screen.
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error: any) {
    console.error('Google Sign-In notice:', error);
    const code = error?.code || (error instanceof Error ? error.message : String(error));
    if (code.includes('auth/popup-blocked') || code.includes('auth/cancelled-popup-request')) {
      throw new Error('safari-popup-blocked');
    }
    throw error;
  }
}

export async function sendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('لا يوجد مستخدم مسجل حالياً.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}
