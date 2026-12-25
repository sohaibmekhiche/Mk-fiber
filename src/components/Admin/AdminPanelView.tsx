import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  KeyRound,
  LogOut,
  Megaphone,
  MonitorSmartphone,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  AccountStatus,
  ActiveSessionRecord,
  AdminAuditLogRecord,
  AdminMemberRecord,
  AppGlobalConfig,
  SubscriberRecord,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../../types';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  cleanupDuplicateAndStaleSessions,
  DEFAULT_APP_CONFIG,
  deleteSessionRecord,
  deleteSubscriberProfile,
  extendSubscriberSubscription,
  fetchActiveSessions,
  fetchAdmins,
  fetchAuditLogs,
  fetchSubscribers,
  getTodayIsoDate,
  isSubscriptionExpired,
  revokeActiveSession,
  saveAppGlobalConfig,
  setAdminRole,
  toDateFromFirestore,
  updateSubscriberAdmin,
} from '../../lib/adminService';

type AdminSectionTab = 'overview' | 'subscribers' | 'sessions' | 'app_control' | 'audit';
type SubscriberFilter = 'all' | 'active' | 'pending' | 'suspended' | 'expired';
type SessionFilter = 'all' | 'online' | 'offline' | 'kicked';

interface Props {
  onNavigateBack: () => void;
}

const PLAN_LABELS: Record<SubscriptionPlan, string> = {
  trial: 'تجريبي',
  monthly: 'شهري',
  yearly: 'سنوي',
  enterprise: 'مؤسسات',
  lifetime: 'مدى الحياة',
};

const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'نشط',
  pending: 'قيد الانتظار',
  suspended: 'موقوف مؤقتاً',
  banned: 'محظور',
};

const SUB_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  active: 'ساري',
  trial: 'فترة تجريبية',
  expired: 'منتهي',
  suspended: 'موقوف',
};

const VIEW_NAME_LABELS: Record<string, string> = {
  dashboard: 'الرئيسية',
  workers: 'العمال',
  files: 'الملفات وODS',
  expenses: 'المصاريف',
  settings: 'الإعدادات',
  attendance: 'الحضور',
  finances: 'المستحقات',
  project_finances: 'مالية المشاريع',
  admin: 'لوحة الإدارة',
};

function formatDateTimeShort(val: unknown): string {
  const dt = toDateFromFirestore(val);
  if (!dt) return '—';
  return dt.toLocaleString('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getDaysRemainingLabel(expiresAt?: string, plan?: SubscriptionPlan): string {
  if (plan === 'lifetime') return 'دائم';
  if (!expiresAt) return 'غير محدد';
  const today = getTodayIsoDate();
  const startMs = new Date(`${today}T00:00:00`).getTime();
  const endMs = new Date(`${expiresAt}T00:00:00`).getTime();
  if (isNaN(endMs)) return expiresAt;
  const diffDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return `منتهي منذ ${Math.abs(diffDays)} يوم`;
  if (diffDays === 0) return 'ينتهي اليوم';
  return `متبقي ${diffDays} يوم`;
}

function isSessionLive(session: ActiveSessionRecord): boolean {
  if (session.status !== 'online' || session.revokedByAdmin) return false;
  const lastSeen = toDateFromFirestore(session.lastSeenAt);
  if (!lastSeen) return true;
  // Consider online if heartbeat occurred within last 20 minutes
  return Date.now() - lastSeen.getTime() <= 20 * 60 * 1000;
}

export const AdminPanelView: React.FC<Props> = ({ onNavigateBack }) => {
  const { currentUser, isAdmin, appGlobalConfig, activeSessionId, showToast } = useApp();

  const [section, setSection] = useState<AdminSectionTab>('overview');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [admins, setAdmins] = useState<AdminMemberRecord[]>([]);
  const [sessions, setSessions] = useState<ActiveSessionRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);

  // Filters
  const [subSearch, setSubSearch] = useState('');
  const [subFilter, setSubFilter] = useState<SubscriberFilter>('all');
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all');

  // Editable App Config state
  const [configDraft, setConfigDraft] = useState<AppGlobalConfig>(appGlobalConfig || DEFAULT_APP_CONFIG);

  // Modals
  const [editingSub, setEditingSub] = useState<SubscriberRecord | null>(null);
  const [editAccountStatus, setEditAccountStatus] = useState<AccountStatus>('active');
  const [editPlan, setEditPlan] = useState<SubscriptionPlan>('monthly');
  const [editSubStatus, setEditSubStatus] = useState<SubscriptionStatus>('active');
  const [editExpiresAt, setEditExpiresAt] = useState<string>('');
  const [editMaxWorksites, setEditMaxWorksites] = useState<number>(15);
  const [editPhone, setEditPhone] = useState<string>('');
  const [editCompany, setEditCompany] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');

  const [sessionToKick, setSessionToKick] = useState<ActiveSessionRecord | null>(null);
  const [kickReason, setKickReason] = useState<string>('تم إنهاء الجلسة من طرف إدارة التطبيق.');

  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  useEffect(() => {
    setConfigDraft(appGlobalConfig);
  }, [appGlobalConfig]);

  const loadAllAdminData = useCallback(async () => {
    if (!currentUser || !isAdmin) return;
    setIsLoading(true);
    try {
      const [subsRes, adminsRes, sessRes, logsRes] = await Promise.all([
        fetchSubscribers(150),
        fetchAdmins(),
        fetchActiveSessions(150),
        fetchAuditLogs(100),
      ]);
      setSubscribers(subsRes);
      setAdmins(adminsRes);
      setSessions(sessRes);
      setAuditLogs(logsRes);
    } catch (err: any) {
      console.error('Admin fetch error:', err);
      showToast('تعذر جلب بيانات لوحة الإدارة. تحقق من صلاحيات الحساب والاتصال.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, isAdmin, showToast]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  // Metrics
  const stats = useMemo(() => {
    const totalSubs = subscribers.length;
    const activeSubs = subscribers.filter(
      (s) => s.accountStatus === 'active' && !isSubscriptionExpired(s)
    ).length;
    const pendingSubs = subscribers.filter((s) => s.accountStatus === 'pending').length;
    const suspendedSubs = subscribers.filter(
      (s) => s.accountStatus === 'suspended' || s.accountStatus === 'banned'
    ).length;
    const expiredSubs = subscribers.filter((s) => isSubscriptionExpired(s)).length;
    const trialSubs = subscribers.filter((s) => s.subscriptionPlan === 'trial').length;
    const liveSessionsCount = sessions.filter((s) => isSessionLive(s)).length;
    const adminCount = Math.max(
      admins.length,
      subscribers.filter((s) => s.role === 'admin').length
    );

    const seenKeys = new Set<string>();
    let duplicateLiveCount = 0;
    let offlineCount = 0;
    for (const s of sessions) {
      const key = `${s.uid}::${s.deviceLabel}`;
      if (s.status === 'online' && !s.revokedByAdmin) {
        if (seenKeys.has(key) && s.sessionId !== activeSessionId) {
          duplicateLiveCount += 1;
        } else {
          seenKeys.add(key);
        }
      } else if (s.status === 'offline' && s.sessionId !== activeSessionId) {
        offlineCount += 1;
      }
    }

    return {
      totalSubs,
      activeSubs,
      pendingSubs,
      suspendedSubs,
      expiredSubs,
      trialSubs,
      liveSessionsCount,
      totalSessions: sessions.length,
      adminCount,
      duplicateLiveCount,
      cleanableSessionsCount: duplicateLiveCount + offlineCount,
    };
  }, [subscribers, sessions, admins, activeSessionId]);

  const filteredSubscribers = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    return subscribers.filter((sub) => {
      if (subFilter === 'active' && (sub.accountStatus !== 'active' || isSubscriptionExpired(sub))) {
        return false;
      }
      if (subFilter === 'pending' && sub.accountStatus !== 'pending') return false;
      if (subFilter === 'suspended' && sub.accountStatus !== 'suspended' && sub.accountStatus !== 'banned') {
        return false;
      }
      if (subFilter === 'expired' && !isSubscriptionExpired(sub)) return false;

      if (!q) return true;
      return (
        (sub.displayName || '').toLowerCase().includes(q) ||
        (sub.email || '').toLowerCase().includes(q) ||
        (sub.uid || '').toLowerCase().includes(q) ||
        (sub.companyName || '').toLowerCase().includes(q) ||
        (sub.phone || '').toLowerCase().includes(q)
      );
    });
  }, [subscribers, subSearch, subFilter]);

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return sessions.filter((sess) => {
      const live = isSessionLive(sess);
      if (sessionFilter === 'online' && !live) return false;
      if (sessionFilter === 'offline' && (live || sess.revokedByAdmin)) return false;
      if (sessionFilter === 'kicked' && !sess.revokedByAdmin && sess.status !== 'kicked') return false;

      if (!q) return true;
      return (
        (sess.displayName || '').toLowerCase().includes(q) ||
        (sess.email || '').toLowerCase().includes(q) ||
        (sess.deviceLabel || '').toLowerCase().includes(q) ||
        (sess.uid || '').toLowerCase().includes(q)
      );
    });
  }, [sessions, sessionSearch, sessionFilter]);

  const openEditSubscriber = (sub: SubscriberRecord) => {
    setEditingSub(sub);
    setEditAccountStatus(sub.accountStatus);
    setEditPlan(sub.subscriptionPlan);
    setEditSubStatus(sub.subscriptionStatus);
    setEditExpiresAt(sub.subscriptionExpiresAt || '');
    setEditMaxWorksites(sub.maxWorksites || 5);
    setEditPhone(sub.phone || '');
    setEditCompany(sub.companyName || '');
    setEditNotes(sub.notes || '');
  };

  const handleSaveSubscriberModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !editingSub) return;
    setIsBusy(true);
    try {
      await updateSubscriberAdmin(
        editingSub.uid,
        {
          accountStatus: editAccountStatus,
          subscriptionPlan: editPlan,
          subscriptionStatus: editSubStatus,
          subscriptionExpiresAt: editPlan === 'lifetime' ? '' : editExpiresAt,
          maxWorksites: editMaxWorksites,
          phone: editPhone,
          companyName: editCompany,
          notes: editNotes,
        },
        editingSub.email,
        currentUser,
        `تعديل ملف المشترك ${editingSub.email}: الحالة=${ACCOUNT_STATUS_LABELS[editAccountStatus]}، الخطة=${PLAN_LABELS[editPlan]}`
      );
      showToast('تم حفظ تحديثات المشترك والاشتراك بنجاح', 'success');
      setEditingSub(null);
      await loadAllAdminData();
    } catch (err: any) {
      showToast(err?.message || 'تعذر حفظ بيانات المشترك', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleQuickExtend = async (sub: SubscriberRecord, plan: SubscriptionPlan, days: number) => {
    if (!currentUser) return;
    setIsBusy(true);
    try {
      const nextExp = await extendSubscriberSubscription(sub, plan, days, currentUser);
      showToast(
        plan === 'lifetime'
          ? `تم تفعيل اشتراك مدى الحياة للحساب ${sub.email}`
          : `تم تمديد اشتراك ${sub.email} حتى ${nextExp}`,
        'success'
      );
      await loadAllAdminData();
    } catch (err: any) {
      showToast(err?.message || 'فشل تمديد الاشتراك', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleAccountStatus = async (sub: SubscriberRecord, nextStatus: AccountStatus) => {
    if (!currentUser) return;
    if (sub.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && nextStatus !== 'active') {
      showToast('لا يمكن تعليق أو حظر حساب المدير الرئيسي للنظام.', 'error');
      return;
    }
    setIsBusy(true);
    try {
      await updateSubscriberAdmin(
        sub.uid,
        {
          accountStatus: nextStatus,
          subscriptionStatus:
            nextStatus === 'active'
              ? sub.subscriptionPlan === 'trial'
                ? 'trial'
                : 'active'
              : 'suspended',
        },
        sub.email,
        currentUser,
        `تغيير حالة الحساب ${sub.email} إلى ${ACCOUNT_STATUS_LABELS[nextStatus]}`
      );
      showToast(`تم تغيير حالة الحساب إلى ${ACCOUNT_STATUS_LABELS[nextStatus]}`, 'success');
      await loadAllAdminData();
    } catch (err: any) {
      showToast(err?.message || 'تعذر تغيير حالة الحساب', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveGlobalConfig = async (override?: AppGlobalConfig) => {
    if (!currentUser) return;
    setIsBusy(true);
    try {
      const payload = override || configDraft;
      await saveAppGlobalConfig(payload, currentUser);
      showToast('تم حفظ إعدادات التطبيق العامة وتطبيقها فوراً على الجميع', 'success');
      await loadAllAdminData();
    } catch (err: any) {
      showToast(err?.message || 'تعذر حفظ إعدادات التطبيق', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center space-y-3" dir="rtl">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 dark:text-white">صلاحية مقيدة للإدارة فقط</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          هذه اللوحة مخصصة لمديري تطبيق MKFIBER المعتمدين فقط.
        </p>
        <button
          type="button"
          onClick={onNavigateBack}
          className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 font-bold text-xs"
        >
          العودة إلى الرئيسية
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-200" dir="rtl">
      {/* Top Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                لوحة تحكم الإدارة والمشتركين
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5 font-mono">
                {currentUser?.email || BOOTSTRAP_ADMIN_EMAIL}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={loadAllAdminData}
              disabled={isLoading || isBusy}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
            <button
              type="button"
              onClick={onNavigateBack}
              className="min-h-[40px] px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition cursor-pointer"
            >
              العودة للتطبيق
            </button>
          </div>
        </div>

        {/* Navigation Sub-tabs */}
        <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'overview', label: 'نظرة عامة', icon: Activity },
              { id: 'subscribers', label: `المشتركين (${stats.totalSubs})`, icon: Users },
              { id: 'sessions', label: `الجلسات النشطة (${stats.liveSessionsCount})`, icon: MonitorSmartphone },
              { id: 'app_control', label: 'التحكم في التطبيق', icon: Sliders },
              { id: 'audit', label: 'سجل الإدارة', icon: History },
            ] as { id: AdminSectionTab; label: string; icon: React.FC<{ className?: string }> }[]
          ).map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SECTION 1: OVERVIEW */}
      {section === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <span>إجمالي المشتركين</span>
                <Users className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums mt-2">
                {stats.totalSubs}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                {stats.activeSubs} نشط · {stats.pendingSubs} قيد الانتظار
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <span>المتصلون الآن</span>
                <MonitorSmartphone className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono tabular-nums mt-2">
                {stats.liveSessionsCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                {stats.totalSessions} إجمالي الجلسات المسجلة
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <span>التجريبي والمنتهي</span>
                <Clock className="w-4 h-4 text-sky-500" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums mt-2">
                {stats.trialSubs}
              </p>
              <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 font-mono tabular-nums">
                {stats.expiredSubs} اشتراك منتهي · {stats.suspendedSubs} موقوف
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-semibold">
                <span>مشرفو النظام</span>
                <Shield className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-white font-mono tabular-nums mt-2">
                {stats.adminCount}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                {appGlobalConfig.maintenanceMode ? 'وضع الصيانة مفعل' : 'النظام يعمل بشكل طبيعي'}
              </p>
            </div>
          </div>

          {/* Quick System Controls */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-amber-500" />
                <span>تحكم سريع في حالة التطبيق</span>
              </h2>
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">وضع الصيانة العام</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    إيقاف وصول المشتركين مؤقتاً مع إبقاء الإدارة متصلة
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    const next = { ...configDraft, maintenanceMode: !configDraft.maintenanceMode };
                    setConfigDraft(next);
                    handleSaveGlobalConfig(next);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    configDraft.maintenanceMode
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600 text-white'
                  }`}
                >
                  {configDraft.maintenanceMode ? 'مفعل (اضغط للإيقاف)' : 'معطل (التطبيق مفتوح)'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">موافقة الإدارة للتسجيل الجديد</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    تجميد الحسابات الجديدة في وضع الانتظار حتى تفعيلها يدوياً
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    const next = { ...configDraft, requireAdminApproval: !configDraft.requireAdminApproval };
                    setConfigDraft(next);
                    handleSaveGlobalConfig(next);
                  }}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    configDraft.requireAdminApproval
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {configDraft.requireAdminApproval ? 'يتطلب موافقة' : 'تفعيل تلقائي'}
                </button>
              </div>
            </div>

            {/* Latest Live Logins */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MonitorSmartphone className="w-4 h-4 text-emerald-500" />
                  <span>أحدث الجلسات المسجلة</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setSection('sessions')}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  عرض الكل
                </button>
              </div>
              {sessions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  لا توجد جلسات مسجلة حتى الآن.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sessions.slice(0, 4).map((sess) => {
                    const live = isSessionLive(sess);
                    return (
                      <div key={sess.sessionId} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {sess.displayName || sess.email}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                            {sess.deviceLabel} · {VIEW_NAME_LABELS[sess.activeView] || sess.activeView}
                          </p>
                        </div>
                        <div className="text-left flex-shrink-0">
                          <span className={`text-[11px] font-bold ${
                            sess.revokedByAdmin
                              ? 'text-rose-500'
                              : live
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}>
                            {sess.revokedByAdmin ? 'مطرود' : live ? 'متصل الآن' : 'منتهية'}
                          </span>
                          <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                            {formatDateTimeShort(sess.lastSeenAt)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: SUBSCRIBERS & SUBSCRIPTIONS */}
      {section === 'subscribers' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder="بحث بالاسم، البريد، الشركة، الهاتف أو UID..."
                  className="w-full min-h-[42px] pr-9 pl-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'active', label: 'نشط' },
                    { id: 'pending', label: 'قيد الانتظار' },
                    { id: 'expired', label: 'منتهي' },
                    { id: 'suspended', label: 'موقوف/محظور' },
                  ] as { id: SubscriberFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSubFilter(f.id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      subFilter === f.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredSubscribers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              لا يوجد مشتركون مطابقون لمعايير البحث الحالية.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSubscribers.map((sub) => {
                const expired = isSubscriptionExpired(sub);
                const isBootstrap = sub.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
                const isSelf = sub.uid === currentUser?.uid;
                return (
                  <div
                    key={sub.uid}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {sub.displayName || 'مستخدم بدون اسم'}
                          </h3>
                          <span className={`text-[11px] font-bold ${
                            sub.role === 'admin'
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}>
                            {sub.role === 'admin' ? 'مدير نظام' : 'مشترك'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className={`text-[11px] font-bold ${
                            sub.accountStatus === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : sub.accountStatus === 'pending'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}>
                            {ACCOUNT_STATUS_LABELS[sub.accountStatus]}
                          </span>
                          {sub.isCurrentlyOnline && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700">·</span>
                              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                متصل
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
                          {sub.email}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>الخطة: {PLAN_LABELS[sub.subscriptionPlan]}</span>
                          <span>·</span>
                          <span className={expired ? 'text-rose-600 dark:text-rose-400 font-bold' : ''}>
                            الانتهاء: {sub.subscriptionPlan === 'lifetime' ? 'دائم' : (sub.subscriptionExpiresAt || 'غير محدد')} ({getDaysRemainingLabel(sub.subscriptionExpiresAt, sub.subscriptionPlan)})
                          </span>
                          <span>·</span>
                          <span>الحد: {sub.maxWorksites} ورشة</span>
                          <span>·</span>
                          <span>الدخول: {sub.loginCount || 0}</span>
                        </p>
                        {Boolean(sub.lastDevice || sub.lastSeenAt) && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                            آخر نشاط: {formatDateTimeShort(sub.lastSeenAt)} · {sub.lastDevice || '—'} · {VIEW_NAME_LABELS[sub.lastActiveView || ''] || sub.lastActiveView || '—'}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
                        {sub.accountStatus === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleAccountStatus(sub, 'active')}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>اعتماد وتفعيل</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickExtend(sub, 'monthly', 30)}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          title="تجديد شهر (+30 يوم)"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>+30 يوم</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditSubscriber(sub)}
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>إدارة</span>
                        </button>

                        {!isBootstrap && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleToggleAccountStatus(
                                  sub,
                                  sub.accountStatus === 'active' ? 'suspended' : 'active'
                                )
                              }
                              className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 border cursor-pointer ${
                                sub.accountStatus === 'active'
                                  ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                                  : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {sub.accountStatus === 'active' ? (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>إيقاف</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>تفعيل</span>
                                </>
                              )}
                            </button>

                            {!isSelf && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  const granting = sub.role !== 'admin';
                                  setConfirmModal({
                                    title: granting ? 'منح صلاحيات مدير التطبيق' : 'سحب صلاحيات الإدارة',
                                    message: granting
                                      ? `هل تريد ترقية ${sub.email} ليصبح مديراً يملك صلاحية الوصول للوحة التحكم؟`
                                      : `هل تريد سحب صلاحيات الإدارة من ${sub.email} وإرجاعه كمشترك عادي؟`,
                                    confirmLabel: granting ? 'نعم، ترقية لمدير' : 'سحب الصلاحية',
                                    danger: !granting,
                                    onConfirm: async () => {
                                      setIsBusy(true);
                                      try {
                                        await setAdminRole(sub, granting, currentUser!);
                                        showToast(
                                          granting
                                            ? `تم منح صلاحيات الإدارة لـ ${sub.email}`
                                            : `تم سحب صلاحيات الإدارة من ${sub.email}`,
                                          'success'
                                        );
                                        await loadAllAdminData();
                                      } catch (err: any) {
                                        showToast(err?.message || 'تعذر تعديل الصلاحية', 'error');
                                      } finally {
                                        setIsBusy(false);
                                      }
                                    },
                                  });
                                }}
                                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                                title={sub.role === 'admin' ? 'سحب صلاحية الإدارة' : 'منح صلاحية الإدارة'}
                              >
                                <KeyRound className="w-3.5 h-3.5" />
                                <span>{sub.role === 'admin' ? 'سحب الإدارة' : 'ترقية لمدير'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setConfirmModal({
                                  title: 'حذف بطاقة المشترك',
                                  message: `سيتم حذف بطاقة المشترك ${sub.email} من لوحة الإدارة. ملاحظة: بياناته السحابية المعزولة لن تُمس ما لم يقم بحذفها.`,
                                  confirmLabel: 'حذف البطاقة',
                                  danger: true,
                                  onConfirm: async () => {
                                    setIsBusy(true);
                                    try {
                                      await deleteSubscriberProfile(sub, currentUser!);
                                      showToast('تم حذف بطاقة المشترك من السجل', 'success');
                                      await loadAllAdminData();
                                    } catch (err: any) {
                                      showToast(err?.message || 'فشل الحذف', 'error');
                                    } finally {
                                      setIsBusy(false);
                                    }
                                  },
                                })
                              }
                              className="min-h-[38px] min-w-[38px] p-2 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 flex items-center justify-center cursor-pointer"
                              title="حذف من سجل الإدارة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: ACTIVE SESSIONS & LOGGED-IN USERS */}
      {section === 'sessions' && (
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  placeholder="بحث بالبريد، الاسم، الجهاز أو UID..."
                  className="w-full min-h-[42px] pr-9 pl-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'online', label: 'متصل الآن' },
                    { id: 'offline', label: 'منتهية' },
                    { id: 'kicked', label: 'تم إخراجها' },
                  ] as { id: SessionFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSessionFilter(f.id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      sessionFilter === f.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {stats.cleanableSessionsCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  {stats.duplicateLiveCount > 0
                    ? `يوجد ${stats.duplicateLiveCount} جلسات مكررة لنفس الجهاز و${stats.cleanableSessionsCount} سجل قابل للتنظيف`
                    : `يوجد ${stats.cleanableSessionsCount} جلسات منتهية يمكن تنظيفها`}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    setConfirmModal({
                      title: 'تنظيف الجلسات المكررة والمنتهية',
                      message: `سيتم حذف ${stats.cleanableSessionsCount} سجل جلسة مكررة أو منتهية مع الإبقاء على أحدث جلسة نشطة لكل جهاز.`,
                      confirmLabel: 'تنظيف الآن',
                      danger: false,
                      onConfirm: async () => {
                        setIsBusy(true);
                        try {
                          const removed = await cleanupDuplicateAndStaleSessions(
                            sessions,
                            activeSessionId,
                            currentUser!
                          );
                          showToast(`تم تنظيف ${removed} سجل جلسة مكررة/منتهية بنجاح`, 'success');
                          await loadAllAdminData();
                        } catch (err: any) {
                          showToast(err?.message || 'تعذر تنظيف الجلسات', 'error');
                        } finally {
                          setIsBusy(false);
                        }
                      },
                    })
                  }
                  className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>تنظيف المكررة والمنتهية ({stats.cleanableSessionsCount})</span>
                </button>
              </div>
            )}
          </div>

          {filteredSessions.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد جلسات مطابقة للتصفية الحالية.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSessions.map((sess) => {
                const live = isSessionLive(sess);
                const isCurrentOwnSession = sess.sessionId === activeSessionId;
                return (
                  <div
                    key={sess.sessionId}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {sess.displayName || sess.email}
                        </span>
                        {isCurrentOwnSession && (
                          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                            جلستك الحالية
                          </span>
                        )}
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className={`text-[11px] font-bold ${
                          sess.revokedByAdmin || sess.status === 'kicked'
                            ? 'text-rose-600 dark:text-rose-400'
                            : live
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}>
                          {sess.revokedByAdmin || sess.status === 'kicked'
                            ? 'تم إنهاء الجلسة قسرياً'
                            : live
                            ? 'متصل الآن'
                            : 'جلسة منتهية'}
                        </span>
                      </div>

                      <p className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
                        {sess.email}
                      </p>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap gap-x-2">
                        <span>الجهاز: {sess.deviceLabel}</span>
                        <span>·</span>
                        <span>القسم: {VIEW_NAME_LABELS[sess.activeView] || sess.activeView}</span>
                        <span>·</span>
                        <span>الدخول: {formatDateTimeShort(sess.loginAt)}</span>
                        <span>·</span>
                        <span>آخر نبض: {formatDateTimeShort(sess.lastSeenAt)}</span>
                      </p>
                      {sess.revokedReason && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          السبب: {sess.revokedReason}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {!sess.revokedByAdmin && sess.status === 'online' && !isCurrentOwnSession && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setKickReason('تم إنهاء الجلسة من طرف إدارة التطبيق.');
                            setSessionToKick(sess);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>إخراج فوري</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy || isCurrentOwnSession}
                        onClick={() =>
                          setConfirmModal({
                            title: 'حذف سجل الجلسة',
                            message: `هل تريد حذف سجل الجلسة الخاصة بـ ${sess.email} (${sess.deviceLabel})؟`,
                            confirmLabel: 'حذف السجل',
                            danger: true,
                            onConfirm: async () => {
                              setIsBusy(true);
                              try {
                                await deleteSessionRecord(sess, currentUser!);
                                showToast('تم حذف سجل الجلسة', 'success');
                                await loadAllAdminData();
                              } catch (err: any) {
                                showToast(err?.message || 'فشل الحذف', 'error');
                              } finally {
                                setIsBusy(false);
                              }
                            },
                          })
                        }
                        className="min-h-[38px] min-w-[38px] p-2 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                        title="حذف السجل"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: APP-WIDE CONTROL SETTINGS */}
      {section === 'app_control' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-5">
          {/* Maintenance */}
          <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-500" />
                  <span>وضع الصيانة وإغلاق التطبيق مؤقتاً</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  يمنع غير الإداريين من الدخول للنظام مع إظهار رسالة الصيانة أدناه
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={configDraft.maintenanceMode}
                  onChange={(e) => setConfigDraft({ ...configDraft, maintenanceMode: e.target.checked })}
                  className="w-4 h-4 accent-rose-600"
                />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  تفعيل وضع الصيانة
                </span>
              </label>
            </div>
            <textarea
              rows={2}
              value={configDraft.maintenanceMessage}
              onChange={(e) => setConfigDraft({ ...configDraft, maintenanceMessage: e.target.value })}
              placeholder="رسالة الصيانة التي ستظهر للمستخدمين..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Registration & Approval */}
          <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserCog className="w-4 h-4 text-amber-500" />
              <span>سياسة التسجيل والاشتراك التجريبي</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  السماح بمشتركين جدد
                </span>
                <input
                  type="checkbox"
                  checked={configDraft.allowNewRegistrations}
                  onChange={(e) => setConfigDraft({ ...configDraft, allowNewRegistrations: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  يتطلب موافقة الإدارة
                </span>
                <input
                  type="checkbox"
                  checked={configDraft.requireAdminApproval}
                  onChange={(e) => setConfigDraft({ ...configDraft, requireAdminApproval: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>

              <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  أيام التجربة الافتراضية
                </span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={configDraft.defaultTrialDays}
                  onChange={(e) =>
                    setConfigDraft({
                      ...configDraft,
                      defaultTrialDays: Math.max(1, Math.min(365, Number(e.target.value) || 14)),
                    })
                  }
                  className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono text-center text-slate-900 dark:text-white"
                />
              </div>
            </div>
          </div>

          {/* Global Announcement Banner */}
          <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-sky-500" />
                  <span>إعلان عام أعلى التطبيق</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  يظهر شريط تنبيه فوري لجميع المشتركين داخل التطبيق
                </p>
              </div>
              <div className="flex items-center gap-3">
                <select
                  value={configDraft.announcementType}
                  onChange={(e) =>
                    setConfigDraft({
                      ...configDraft,
                      announcementType: e.target.value as 'info' | 'warning' | 'urgent',
                    })
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200"
                >
                  <option value="info">معلوماتي</option>
                  <option value="warning">تنبيه مهم</option>
                  <option value="urgent">عاجل</option>
                </select>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={configDraft.announcementEnabled}
                    onChange={(e) => setConfigDraft({ ...configDraft, announcementEnabled: e.target.checked })}
                    className="w-4 h-4 accent-sky-600"
                  />
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">إظهار الإعلان</span>
                </label>
              </div>
            </div>
            <input
              type="text"
              value={configDraft.announcementText}
              onChange={(e) => setConfigDraft({ ...configDraft, announcementText: e.target.value })}
              placeholder="اكتب نص الإعلان الموجه لجميع المشتركين..."
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Module Toggles */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">التحكم في وحدات وميزات التطبيق</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  ماسح الوثائق بالذكاء الاصطناعي
                </span>
                <input
                  type="checkbox"
                  checked={configDraft.featureAiScannerEnabled}
                  onChange={(e) => setConfigDraft({ ...configDraft, featureAiScannerEnabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  دفتر يومية الورشة (Journal)
                </span>
                <input
                  type="checkbox"
                  checked={configDraft.featureJournalEnabled}
                  onChange={(e) => setConfigDraft({ ...configDraft, featureJournalEnabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 cursor-pointer">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  المزامنة السحابية الفورية
                </span>
                <input
                  type="checkbox"
                  checked={configDraft.featureCloudSyncEnabled}
                  onChange={(e) => setConfigDraft({ ...configDraft, featureCloudSyncEnabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleSaveGlobalConfig()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>حفظ وتطبيق إعدادات التطبيق</span>
            </button>
          </div>
        </div>
      )}

      {/* SECTION 5: ADMIN AUDIT LOG */}
      {section === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-amber-500" />
            <span>سجل إجراءات الإدارة (غير قابل للتعديل)</span>
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              لا توجد إجراءات مسجلة بعد في سجل الإدارة.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white break-words">{log.details}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      بواسطة: {log.performedByEmail}
                      {log.targetEmail ? ` · الهدف: ${log.targetEmail}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums flex-shrink-0">
                    {formatDateTimeShort(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* EDIT SUBSCRIBER MODAL */}
      {editingSub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm" dir="rtl">
          <form
            onSubmit={handleSaveSubscriberModal}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                  إدارة المشترك والاشتراك
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                  {editingSub.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSub(null)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">حالة الحساب</label>
                <select
                  value={editAccountStatus}
                  onChange={(e) => setEditAccountStatus(e.target.value as AccountStatus)}
                  disabled={editingSub.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  <option value="active">نشط</option>
                  <option value="pending">قيد الانتظار (Pending)</option>
                  <option value="suspended">موقوف مؤقتاً</option>
                  <option value="banned">محظور نهائياً</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">خطة الاشتراك</label>
                <select
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value as SubscriptionPlan)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  <option value="trial">تجريبي (Trial)</option>
                  <option value="monthly">شهري (Monthly)</option>
                  <option value="yearly">سنوي (Yearly)</option>
                  <option value="enterprise">مؤسسات (Enterprise)</option>
                  <option value="lifetime">مدى الحياة (Lifetime)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">حالة الاشتراك</label>
                <select
                  value={editSubStatus}
                  onChange={(e) => setEditSubStatus(e.target.value as SubscriptionStatus)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  <option value="active">ساري (Active)</option>
                  <option value="trial">تجريبي (Trial)</option>
                  <option value="expired">منتهي (Expired)</option>
                  <option value="suspended">موقوف (Suspended)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تاريخ انتهاء الاشتراك</label>
                <input
                  type="date"
                  value={editPlan === 'lifetime' ? '' : editExpiresAt}
                  disabled={editPlan === 'lifetime'}
                  onChange={(e) => setEditExpiresAt(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">الحد الأقصى للورشات</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={editMaxWorksites}
                  onChange={(e) => setEditMaxWorksites(Math.max(1, Math.min(500, Number(e.target.value) || 5)))}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">رقم الهاتف</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="05/06/07..."
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">اسم المؤسسة / المقاولة</label>
              <input
                type="text"
                value={editCompany}
                onChange={(e) => setEditCompany(e.target.value)}
                placeholder="اسم الشركة أو المقاول..."
                className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">ملاحظات الإدارة</label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="ملاحظات داخلية عن هذا المشترك..."
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={isBusy}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition cursor-pointer disabled:opacity-50"
              >
                حفظ التغييرات
              </button>
              <button
                type="button"
                onClick={() => setEditingSub(null)}
                className="min-h-[42px] py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FORCE KICK SESSION MODAL */}
      {sessionToKick && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm" dir="rtl">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <LogOut className="w-5 h-5 text-rose-500" />
              <span>تأكيد الإخراج الفوري للجلسة</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              سيتم تسجيل خروج <span className="font-mono font-bold text-slate-900 dark:text-white">{sessionToKick.email}</span> فوراً من جهاز ({sessionToKick.deviceLabel}).
            </p>
            <input
              type="text"
              value={kickReason}
              onChange={(e) => setKickReason(e.target.value)}
              placeholder="سبب إنهاء الجلسة..."
              className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  if (!currentUser) return;
                  setIsBusy(true);
                  try {
                    await revokeActiveSession(sessionToKick, kickReason, currentUser);
                    showToast(`تم إنهاء جلسة ${sessionToKick.email} فوراً`, 'success');
                    setSessionToKick(null);
                    await loadAllAdminData();
                  } catch (err: any) {
                    showToast(err?.message || 'تعذر إنهاء الجلسة', 'error');
                  } finally {
                    setIsBusy(false);
                  }
                }}
                className="flex-1 min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
              >
                تأكيد الإخراج الفوري
              </button>
              <button
                type="button"
                onClick={() => setSessionToKick(null)}
                className="flex-1 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GENERIC CONFIRM MODAL */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm" dir="rtl">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl space-y-3 text-center">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{confirmModal.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{confirmModal.message}</p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  await fn();
                }}
                className={`flex-1 min-h-[40px] rounded-xl font-bold text-xs cursor-pointer ${
                  confirmModal.danger
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                }`}
              >
                {confirmModal.confirmLabel}
              </button>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="flex-1 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
