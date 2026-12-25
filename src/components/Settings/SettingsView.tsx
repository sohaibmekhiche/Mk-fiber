import React, { useState } from 'react';
import { 
  Settings, 
  LogOut, 
  Building2, 
  Download, 
  Cloud, 
  RefreshCw, 
  ShieldCheck, 
  Plus, 
  AlertTriangle, 
  Edit3, 
  Trash2, 
  MapPin,
  Sun,
  Moon,
  BookOpen,
  MessageCircle,
  KeyRound,
  Smartphone
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useTheme } from '../../context/ThemeContext';
import { Worksite } from '../../types';
import { getWorksiteStatusInfo } from '../../utils/formatters';
import { CloudSyncModal } from '../Auth/CloudSyncModal';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';
import { ADMIN_WHATSAPP_URL } from '../../lib/adminService';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { PWAInstallGuideModal } from '../PWAInstallGuideModal';

interface Props {
  onOpenAddWorksite: () => void;
  onEditWorksite: (worksite: Worksite) => void;
  onOpenBackupModal: () => void;
  onOpenWorksiteJournal?: (worksiteId: string) => void;
  onOpenAdminPanel?: () => void;
}

export const SettingsView: React.FC<Props> = ({
  onOpenAddWorksite,
  onEditWorksite,
  onOpenBackupModal,
  onOpenWorksiteJournal,
  onOpenAdminPanel,
}) => {
  const { 
    currentUser, 
    isAdmin,
    subscriberProfile,
    syncEmail, 
    syncStatus, 
    syncErrorMessage,
    logout, 
    manualSyncToCloud,
    db, 
    deleteWorksite,
    setSelectedWorksiteId,
    journalEntries,
    purgeDemoDataFromApp,
    hasMixedDemo
  } = useApp();
  const { theme, setTheme } = useTheme();

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showCloudModal, setShowCloudModal] = useState(false);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [worksiteToDelete, setWorksiteToDelete] = useState<Worksite | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const safeWorksites = db?.worksites || [];

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300" dir="rtl">
      
      {/* Header */}
      <div className="bg-white dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800 dark:bg-gradient-to-tr dark:from-slate-700 dark:via-slate-600 dark:to-slate-500 text-white flex items-center justify-center shadow-lg font-black flex-shrink-0">
              <Settings className="w-6 h-6 stroke-[2.3]" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">إعدادات التطبيق والحساب</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                إدارة المظهر، الورشات، المزامنة السحابية، النسخ الاحتياطي وتسجيل الخروج
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* User Profile Card */}
      <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 shadow-sm dark:shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-400 via-amber-500 to-amber-600 text-slate-950 font-black text-xl flex items-center justify-center flex-shrink-0 shadow-md">
            {(currentUser?.displayName || currentUser?.email || 'M')[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {currentUser?.displayName || 'حساب MKFIBER المعتمد'}
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>حساب موثق</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
              {currentUser?.email || syncEmail || 'بدون بريد إلكتروني'}
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono truncate">
              UID: {currentUser?.uid || '—'}
            </p>
          </div>
        </div>

        {/* PROMINENT LOGOUT BUTTON */}
        <button
          type="button"
          onClick={() => setShowLogoutConfirm(true)}
          className="self-start sm:self-auto flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-600 dark:bg-rose-600/20 dark:hover:bg-rose-600 border border-rose-200 dark:border-rose-500/40 text-rose-600 dark:text-rose-300 hover:text-white font-bold text-xs transition active:scale-95 shadow-sm flex-shrink-0"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج من التطبيق</span>
        </button>
      </div>

      {/* Admin Control Panel Card (Strictly for Administrators) */}
      {isAdmin && onOpenAdminPanel && (
        <div className="bg-slate-900 dark:bg-slate-900 border border-slate-800 dark:border-amber-400/30 rounded-3xl p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="font-black text-sm sm:text-base text-white">لوحة تحكم الإدارة والمشتركين</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                إدارة المشتركين، الاشتراكات، الجلسات النشطة، وضع الصيانة، والإعلانات العامة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdminPanel}
            className="min-h-[42px] px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs transition cursor-pointer flex-shrink-0"
          >
            فتح لوحة الإدارة
          </button>
        </div>
      )}

      {/* Subscription Activation & Direct WhatsApp Contact Card */}
      <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
              تفعيل الاشتراك والتواصل مع الإدارة
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {subscriberProfile
                ? `الخطة: ${
                    subscriberProfile.subscriptionPlan === 'lifetime'
                      ? 'مدى الحياة'
                      : subscriberProfile.subscriptionPlan === 'yearly'
                      ? 'سنوي'
                      : subscriberProfile.subscriptionPlan === 'monthly'
                      ? 'شهري'
                      : subscriberProfile.subscriptionPlan === 'enterprise'
                      ? 'مؤسسات'
                      : 'تجريبي'
                  } · ${
                    subscriberProfile.subscriptionPlan === 'lifetime'
                      ? 'صلاحية دائمة'
                      : `الانتهاء: ${subscriberProfile.subscriptionExpiresAt || '—'}`
                  }`
                : 'تواصل مباشرة مع الإدارة لتفعيل أو تجديد اشتراكك'}
            </p>
          </div>
        </div>
        <a
          href={ADMIN_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[42px] px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 transition shadow-sm flex-shrink-0 cursor-pointer"
        >
          <MessageCircle className="w-4 h-4" />
          <span>تواصل عبر واتساب لتفعيل الاشتراك</span>
        </a>
      </div>

      {/* Install as Android & iPhone App Card */}
      {!isInstalled && (
        <div className="bg-white dark:bg-slate-800/80 border border-amber-200 dark:border-amber-500/30 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                تثبيت التطبيق على أندرويد وآيفون
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                أضف أيقونة MKFIBER إلى الشاشة الرئيسية لتشغيله كتطبيق مستقل بملء الشاشة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                install();
              } else {
                setShowInstallModal(true);
              }
            }}
            className="min-h-[42px] px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2 transition shadow-sm flex-shrink-0 cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            <span>{isInstallable ? 'تثبيت التطبيق الآن' : 'طريقة التثبيت على الهاتف'}</span>
          </button>
        </div>
      )}

      <PWAInstallGuideModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        onNativeInstall={install}
        isInstallable={isInstallable}
        isIOS={isIOS}
      />

      {/* Theme Appearance Card (Day / Night Mode) */}
      <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
              theme === 'dark'
                ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                : 'bg-amber-50 text-amber-600 border border-amber-200'
            }`}>
              {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">مظهر التطبيق (الوضع الليلي والنهاري)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                اختر المظهر المريح للعين أثناء العمل في الميدان أو المكتب
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-2xl border font-bold text-xs transition active:scale-98 cursor-pointer ${
              theme === 'dark'
                ? 'bg-slate-900 text-amber-300 border-amber-400/70 ring-2 ring-amber-400/25 shadow-md'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            <Moon className={`w-4 h-4 ${theme === 'dark' ? 'text-amber-400' : 'text-slate-400'}`} />
            <span>الوضع الليلي</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-2xl border font-bold text-xs transition active:scale-98 cursor-pointer ${
              theme === 'light'
                ? 'bg-amber-400 text-slate-950 border-amber-500 ring-2 ring-amber-400/35 shadow-md'
                : 'bg-slate-900/70 hover:bg-slate-900 text-slate-300 border-slate-700'
            }`}
          >
            <Sun className={`w-4 h-4 ${theme === 'light' ? 'text-slate-950' : 'text-amber-400'}`} />
            <span>الوضع النهاري</span>
          </button>
        </div>
      </div>

      {/* Live Cloud Sync Banner */}
      <div className={`border rounded-3xl p-4 shadow-sm dark:shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        syncStatus === 'error'
          ? 'bg-rose-50/80 dark:bg-gradient-to-r dark:from-rose-950/40 dark:via-slate-900 dark:to-slate-900 border-rose-200 dark:border-rose-500/40'
          : syncStatus === 'offline'
            ? 'bg-amber-50/70 dark:bg-gradient-to-r dark:from-amber-950/35 dark:via-slate-900 dark:to-slate-900 border-amber-200 dark:border-amber-500/35'
            : 'bg-emerald-50/70 dark:bg-gradient-to-r dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-900 border-emerald-200 dark:border-emerald-500/35'
      }`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
            syncStatus === 'error'
              ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
              : syncStatus === 'offline'
                ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
          }`}>
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-slate-900 dark:text-white">المزامنة السحابية اللحظية (Cloud Sync)</span>
              <span className={`w-2 h-2 rounded-full ${
                syncStatus === 'syncing' ? 'bg-amber-400 animate-ping' :
                syncStatus === 'offline' ? 'bg-amber-500' :
                syncStatus === 'error' ? 'bg-rose-500 animate-pulse' :
                'bg-emerald-500 dark:bg-emerald-400 animate-pulse'
              }`}></span>
            </div>
            <p className={`text-xs mt-0.5 ${
              syncStatus === 'error'
                ? 'text-rose-700 dark:text-rose-300 font-medium'
                : syncStatus === 'offline'
                  ? 'text-amber-800 dark:text-amber-300 font-medium'
                  : 'text-slate-600 dark:text-slate-400'
            }`}>
              {syncStatus === 'error'
                ? (syncErrorMessage || 'توقفت المزامنة السحابية مؤقتاً. اضغط تحديث للمحاولة مجدداً.')
                : syncStatus === 'offline'
                  ? 'غير متصل بالإنترنت — تعديلاتك محفوظة محلياً وستُرفع تلقائياً عند عودة الشبكة.'
                  : syncStatus === 'syncing'
                    ? 'جاري مزامنة البيانات مع خوادم Firebase Firestore...'
                    : 'تتم المزامنة تلقائياً وفورياً مع خوادم Firebase Firestore لجميع أجهزتك'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => manualSyncToCloud()}
            disabled={syncStatus === 'syncing'}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs border transition active:scale-95 disabled:opacity-50 ${
              syncStatus === 'error'
                ? 'bg-rose-600 hover:bg-rose-500 dark:bg-rose-500/25 dark:hover:bg-rose-500/35 text-white dark:text-rose-200 border-rose-600 dark:border-rose-500/40'
                : syncStatus === 'offline'
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-500'
                  : 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 text-white dark:text-emerald-300 border-emerald-600 dark:border-emerald-500/40'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{syncStatus === 'error' || syncStatus === 'offline' ? 'إعادة المحاولة الآن' : 'تحديث السحابة الآن'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCloudModal(true)}
            className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs border border-slate-200 dark:border-slate-700 transition"
          >
            خيارات إضافية
          </button>
        </div>
      </div>

      {/* Mixed Demo Data Warning / Purge */}
      {hasMixedDemo && (
        <div className="p-4 rounded-3xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm dark:shadow-lg">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
            <div>
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300">يوجد عمال وورشات تجريبية مدمجة مع بياناتك</p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">يمكنك تنظيفها بضغطة زر للإبقاء على حساباتك الحقيقية فقط</p>
            </div>
          </div>
          <button
            type="button"
            onClick={purgeDemoDataFromApp}
            className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition active:scale-95 flex-shrink-0 self-start sm:self-auto"
          >
            تنظيف البيانات التجريبية 🧹
          </button>
        </div>
      )}

      {/* Worksites Management Section */}
      <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Building2 className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">إدارة الورشات والشونطيات</h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-slate-900 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-slate-700">
              {safeWorksites.length} ورشة
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenWorksiteJournal && safeWorksites.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const firstId = safeWorksites[0]?.id;
                  if (firstId) {
                    setSelectedWorksiteId(firstId);
                    onOpenWorksiteJournal(firstId);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-bold text-xs transition active:scale-95 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>📒 دفتر يومية الورشة</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAddWorksite}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>إنشاء ورشة جديدة</span>
            </button>
          </div>
        </div>

        {safeWorksites.length === 0 ? (
          <div className="p-6 text-center rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700/50 text-slate-500 dark:text-slate-400 text-xs">
            لا توجد ورشات مسجلة حالياً. اضغط على الزر أعلاه لإضافة أول ورشة عمل.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {safeWorksites.map(ws => {
              const wsJournalCount = journalEntries.filter(e => e.worksiteId === ws.id).length;
              return (
              <div
                key={ws.id}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600 transition flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{ws.name}</span>
                      {(() => {
                        const linkedODS = (db.odsProjects || []).find(p => p.worksiteId === ws.id);
                        if (linkedODS) {
                          return (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30 flex items-center gap-1">
                              <span>ODS:</span>
                              <span className="font-bold">{linkedODS.odsNumber}</span>
                            </span>
                          );
                        }
                        return null;
                      })()}
                      {(() => {
                        const statusInfo = getWorksiteStatusInfo(ws.status);
                        return (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium border ${statusInfo.badgeClass}`}>
                            {statusInfo.label}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1 truncate">
                      <MapPin className="w-3 h-3 text-amber-500 dark:text-amber-400 flex-shrink-0" />
                      <span>{ws.location}</span>
                      {ws.startDate && <span className="font-mono">• {ws.startDate}{ws.endDate ? ` ← ${ws.endDate}` : ''}</span>}
                      {ws.supervisor && <span>• المشرف: {ws.supervisor}</span>}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditWorksite(ws)}
                      className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex items-center justify-center"
                      title="تعديل الورشة"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorksiteToDelete(ws)}
                      className="min-h-[36px] min-w-[36px] p-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/20 border border-slate-200 dark:border-transparent text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition flex items-center justify-center"
                      title="حذف الورشة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {onOpenWorksiteJournal && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWorksiteId(ws.id);
                      onOpenWorksiteJournal(ws.id);
                    }}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-between transition active:scale-[0.99] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>فتح دفتر يومية الورشة</span>
                    </span>
                    <span className="text-[10px] font-mono bg-white/80 dark:bg-slate-900/70 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30">
                      {wsJournalCount} تسجيل
                    </span>
                  </button>
                )}
              </div>
            );
            })}
          </div>
        )}
      </div>

      {/* Backup and Data Storage Section */}
      <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl space-y-3">
        <div className="flex items-center gap-2">
          <Download className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">النسخ الاحتياطي وتصدير البيانات</h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          يمكنك تصدير قاعدة بيانات التطبيق كاملة كملف JSON آمن لحفظها على هاتفك، أو استيراد نسخة سابقة في أي وقت.
        </p>

        <div className="pt-1 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onOpenBackupModal}
            className="px-4 py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md transition active:scale-95 flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>نافذة النسخ الاحتياطي والاستعادة</span>
          </button>
        </div>
      </div>

      {/* App Version Info */}
      <div className="text-center text-xs text-slate-500 pt-2 space-y-1">
        <p className="font-bold text-slate-600 dark:text-slate-400">نظام MKFIBER PRO DZ • الإصدار 2.5</p>
        <p className="text-[11px] text-slate-500 dark:text-slate-600">
          محمي بتقنيات Cloud Firestore وFirebase Authentication • مشفر ومحدث لحظياً
        </p>
      </div>

      {/* Cloud Sync Modal */}
      <CloudSyncModal
        isOpen={showCloudModal}
        onClose={() => setShowCloudModal(false)}
      />

      {/* Delete Worksite Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!worksiteToDelete}
        title="تأكيد حذف الورشة"
        message="هل أنت متأكد من رغبتك في حذف هذه الورشة؟ سيتم إزالتها وسجلاتها المرتبطة من التطبيق والسحابة."
        itemDetails={worksiteToDelete ? `${worksiteToDelete.name} (${worksiteToDelete.location})` : undefined}
        confirmLabel="نعم، حذف الورشة"
        cancelLabel="إلغاء"
        onConfirm={() => {
          if (worksiteToDelete) {
            deleteWorksite(worksiteToDelete.id);
            setWorksiteToDelete(null);
          }
        }}
        onClose={() => setWorksiteToDelete(null)}
      />

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
          dir="rtl"
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-2xl text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
              <LogOut className="w-6 h-6 stroke-[2.2]" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">تسجيل الخروج من التطبيق</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              هل أنت متأكد من رغبتك في تسجيل الخروج؟ ستبقى كافة بياناتك السحابية محفوظة بأمان في Firestore.
            </p>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  setShowLogoutConfirm(false);
                  await logout();
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition active:scale-95 shadow-lg shadow-rose-600/20"
              >
                تأكيد الخروج
              </button>
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs transition"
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
