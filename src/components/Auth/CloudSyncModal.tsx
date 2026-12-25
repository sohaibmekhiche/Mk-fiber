import React, { useState, useEffect } from 'react';
import { 
  X, 
  Cloud, 
  RefreshCw, 
  LogOut, 
  ShieldCheck, 
  Smartphone, 
  CheckCircle2, 
  AlertTriangle,
  Sparkles,
  History,
  UploadCloud,
  DownloadCloud,
  ChevronDown,
  ChevronUp,
  Check,
  Mail,
  Edit2
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatArabicDate } from '../../utils/formatters';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const CloudSyncModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { 
    currentUser, 
    syncEmail,
    updateSyncEmail,
    syncStatus, 
    syncErrorMessage,
    loginWithGoogle, 
    logout, 
    manualSyncToCloud,
    db,
    purgeDemoDataFromApp,
    hasMixedDemo,
    cloudSnapshots,
    loadCloudSnapshots,
    restoreSnapshot,
    forcePushLocalToCloud,
    forcePullCloudToLocal
  } = useApp();

  const [showSnapshots, setShowSnapshots] = useState(false);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [showAdvancedTools, setShowAdvancedTools] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState(syncEmail || currentUser?.email || '');
  const [isEditingEmail, setIsEditingEmail] = useState(false);

  useEffect(() => {
    if (syncEmail || currentUser?.email) {
      setEmailInput(syncEmail || currentUser?.email || '');
    }
  }, [syncEmail, currentUser]);

  if (!isOpen) return null;

  const handleActionWithFeedback = async (action: () => Promise<any>, successMsg: string) => {
    setActionError(null);
    setActionSuccess(null);
    try {
      const result = await action();
      if (result === false) {
        setActionError(syncErrorMessage || 'تعذر إتمام العملية حالياً، يرجى التحقق من الاتصال والمحاولة مجدداً.');
        setTimeout(() => setActionError(null), 5000);
        return;
      }
      setActionSuccess(successMsg);
      setTimeout(() => setActionSuccess(null), 3500);
    } catch (err: any) {
      setActionError(err?.message || 'حدث خطأ أثناء تنفيذ العملية السحابية.');
      setTimeout(() => setActionError(null), 5000);
    }
  };

  const handleSaveEmail = async () => {
    if (!emailInput || !emailInput.includes('@')) {
      return;
    }
    await updateSyncEmail(emailInput);
    setIsEditingEmail(false);
    setActionSuccess('تم تعيين إيميل المزامنة بنجاح');
    setTimeout(() => setActionSuccess(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex sm:items-center items-start justify-center p-3 pt-6 sm:pt-4 pb-20 sm:pb-6 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div 
        className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl p-5 my-auto text-right animate-in fade-in zoom-in-95 duration-200"
        dir="rtl"
      >
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
            <Cloud className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">المزامنة السحابية الفورية (Live Sync)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">مزامنة تلقائية ولحظية بين جميع الهواتف والأجهزة المسجلة بنفس الحساب</p>
          </div>
        </div>

        {/* Action feedback alerts */}
        {actionSuccess && (
          <div className="mb-3 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-200 text-xs flex items-center gap-2 animate-in fade-in">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}
        {actionError && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        {/* CRITICAL: Demo Data Mixed Detection Banner */}
        {hasMixedDemo && (
          <div className="mb-4 p-3.5 rounded-xl bg-amber-50 dark:bg-gradient-to-r dark:from-amber-950/60 dark:to-slate-900 border-2 border-amber-300 dark:border-amber-500/60 shadow-sm dark:shadow-lg dark:shadow-amber-500/10 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 animate-pulse" />
              <span>تم رصد عمال وورشات تجريبية مدمجة مع حساباتك الحقيقية!</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
              عند فتح التطبيق في هاتف ثانٍ، قد توجد بيانات تجريبية افتراضية. يمكنك إزالتهم بضغطة زر للإبقاء فقط على حساباتك الحقيقية.
            </p>
            <button
              type="button"
              onClick={() => handleActionWithFeedback(purgeDemoDataFromApp, 'تم تنظيف البيانات التجريبية واستعادة حساباتك الحقيقية فقط')}
              className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-md transition active:scale-95"
            >
              <Sparkles className="w-4 h-4" />
              <span>تنظيف فوري: إزالة البيانات التجريبية والإبقاء على حساباتي فقط</span>
            </button>
          </div>
        )}

        <div className="space-y-4 text-xs">
          
          {/* Synchronized Email Workspace Card */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600 dark:text-slate-400 font-medium text-[11px] flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>البريد الإلكتروني المرتبط بالحساب:</span>
              </span>
              <span className={`flex items-center gap-1.5 text-[11px] font-bold ${
                syncStatus === 'syncing' ? 'text-amber-600 dark:text-amber-400' :
                syncStatus === 'offline' ? 'text-slate-500 dark:text-slate-400' :
                syncStatus === 'error' ? 'text-rose-600 dark:text-rose-400' :
                'text-emerald-600 dark:text-emerald-400'
              }`}>
                <span className={`w-2 h-2 rounded-full ${
                  syncStatus === 'syncing' ? 'bg-amber-400 animate-ping' :
                  syncStatus === 'offline' ? 'bg-slate-400' :
                  syncStatus === 'error' ? 'bg-rose-500' :
                  'bg-emerald-500 dark:bg-emerald-400 animate-pulse'
                }`}></span>
                <span>
                  {syncStatus === 'syncing' ? 'جارٍ المزامنة...' :
                   syncStatus === 'offline' ? 'غير متصل بالإنترنت' :
                   syncStatus === 'error' ? 'فشل الاتصال' :
                   'متصل بالسحابة ومتزامن لحظياً ⚡'}
                </span>
              </span>
            </div>

            {!isEditingEmail ? (
              <div className="flex items-center justify-between gap-2 pt-1 bg-white dark:bg-slate-900/80 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                <div className="min-w-0">
                  <p className="text-slate-900 dark:text-white font-mono font-bold text-xs sm:text-sm truncate">
                    {syncEmail || currentUser?.email || 'حساب نشط'}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    أي جهاز يسجل الدخول بهذا الحساب يزامن بياناته تلقائياً في نفس اللحظة
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingEmail(true)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-700 dark:text-amber-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 transition flex-shrink-0"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>تغيير</span>
                </button>
              </div>
            ) : (
              <div className="pt-1 space-y-2 bg-white dark:bg-slate-900/80 p-2.5 rounded-xl border border-amber-400 dark:border-amber-500/40">
                <label className="text-[10px] text-amber-700 dark:text-amber-300 font-bold block">
                  أدخل البريد الإلكتروني للمزامنة:
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="email"
                    dir="ltr"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-left"
                    placeholder="example@gmail.com"
                  />
                  <button
                    type="button"
                    onClick={handleSaveEmail}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition"
                  >
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailInput(syncEmail);
                      setIsEditingEmail(false);
                    }}
                    className="px-2 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs hover:text-slate-900 dark:hover:text-white"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Real-Time Live Sync Status Banner */}
          {syncStatus === 'error' ? (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-500/40 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              <div className="text-[11px]">
                <p className="text-rose-800 dark:text-rose-200 font-bold">توقفت المزامنة السحابية مؤقتاً</p>
                <p className="text-rose-700 dark:text-rose-300 mt-0.5">
                  {syncErrorMessage || 'حدث خطأ أثناء الاتصال بخوادم Firebase Firestore. اضغط على زر المزامنة بالأسفل لإعادة المحاولة.'}
                </p>
              </div>
            </div>
          ) : syncStatus === 'offline' ? (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/35 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <div className="text-[11px]">
                <p className="text-amber-800 dark:text-amber-200 font-bold">لا يوجد اتصال بالإنترنت</p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  تعديلاتك محفوظة محلياً بأمان وستتم مزامنتها تلقائياً مع السحابة بمجرد عودة الاتصال.
                </p>
              </div>
            </div>
          ) : syncStatus === 'syncing' ? (
            <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/30 flex items-center gap-2.5">
              <RefreshCw className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 animate-spin" />
              <div className="text-[11px]">
                <p className="text-amber-800 dark:text-amber-200 font-bold">جاري المزامنة السحابية...</p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">يتم الآن تحديث ومطابقة البيانات والملفات مع السحابة.</p>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              <div className="text-[11px]">
                <p className="text-emerald-800 dark:text-emerald-200 font-bold">المزامنة الفورية نشطة بين الهواتف</p>
                <p className="text-slate-600 dark:text-slate-300">أي تعديل (إضافة عامل، تسجيل حضور أو عطلة، تسبيقات، ساعات إضافية) يظهر فوراً في جميع الأجهزة دون الحاجة لتحديث الصفحة.</p>
              </div>
            </div>
          )}

          {/* Database Stats in Cloud */}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">العمال</span>
              <span className="text-sm font-bold text-amber-600 dark:text-amber-400 font-mono">{db.workers.length}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الورشات</span>
              <span className="text-sm font-bold text-sky-600 dark:text-sky-400 font-mono">{db.worksites.length}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">سجلات الحضور</span>
              <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 font-mono">{db.attendance.length}</span>
            </div>
          </div>

          {/* Multi-Device Synchronization & Force Tools */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>التحكم في مزامنة الأجهزة المتعددة</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowAdvancedTools(v => !v)}
                className="text-[11px] text-sky-600 dark:text-sky-400 hover:text-sky-500 dark:hover:text-sky-300 flex items-center gap-1 font-medium"
              >
                <span>{showAdvancedTools ? 'إخفاء الخيارات' : 'خيارات إضافية'}</span>
                {showAdvancedTools ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleActionWithFeedback(forcePullCloudToLocal, 'تم جلب أحدث نسخة سحابية وتطبيقها بنجاح')}
                className="p-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-gradient-to-r dark:from-emerald-950/60 dark:to-slate-900 dark:hover:from-emerald-900/60 dark:hover:to-slate-800 border-2 border-emerald-400 dark:border-emerald-500/60 text-emerald-800 dark:text-emerald-200 text-right transition flex items-start gap-2.5 active:scale-98 shadow-sm"
                title="تحديث هذا الجهاز بأحدث بيانات السحابة"
              >
                <DownloadCloud className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                <div className="text-[11px] min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white text-xs">جلب وتحديث من السحابة 🔄</p>
                  <p className="text-slate-600 dark:text-slate-300 text-[10px] mt-0.5 leading-snug">استيراد التعديلات من الهاتف الآخر فوراً وتطبيقها على هذا الجهاز</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleActionWithFeedback(forcePushLocalToCloud, 'تم رفع بيانات هذا الجهاز وتحديث السحابة بنجاح')}
                className="p-3 rounded-xl bg-white hover:bg-sky-50 dark:bg-slate-900 dark:hover:bg-slate-800 border border-sky-300 dark:border-sky-500/50 text-sky-800 dark:text-sky-200 text-right transition flex items-start gap-2.5 active:scale-98 shadow-sm"
                title="رفع بيانات هذا الجهاز لتكون هي النسخة المعتمدة"
              >
                <UploadCloud className="w-5 h-5 text-sky-600 dark:text-sky-400 flex-shrink-0 mt-0.5" />
                <div className="text-[11px] min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white text-xs">رفع بيانات هذا الجهاز ☁️</p>
                  <p className="text-slate-500 dark:text-slate-400 text-[10px] mt-0.5 leading-snug">اعتماد حسابات هذا الجهاز ورفعها للسحابة لتكون هي النسخة الرسمية لكل الأجهزة</p>
                </div>
              </button>
            </div>

            {showAdvancedTools && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 space-y-2">
                <button
                  type="button"
                  onClick={async () => {
                    const next = !showSnapshots;
                    setShowSnapshots(next);
                    if (next) {
                      setLoadingSnapshots(true);
                      try {
                        await loadCloudSnapshots();
                      } finally {
                        setLoadingSnapshots(false);
                      }
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 text-right text-[11px] text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-between transition"
                >
                  <span className="flex items-center gap-1.5 font-bold">
                    <History className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                    <span>سجل نقاط الأمان السحابية ({cloudSnapshots.length})</span>
                  </span>
                  {showSnapshots ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showSnapshots && (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {loadingSnapshots ? (
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-slate-400">
                        جاري جلب نقاط الأمان المحفوظة في السحابة...
                      </div>
                    ) : cloudSnapshots.length === 0 ? (
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        تُحفظ نقطة أمان يومية تلقائياً في السحابة عند أول تعديل لكل يوم لحماية بياناتك من أي استبدال خاطئ.
                      </div>
                    ) : (
                      cloudSnapshots.map((snap) => (
                        <div
                          key={snap.id}
                          className="p-2.5 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[10px]"
                        >
                          <div className="min-w-0">
                            <p className="text-slate-900 dark:text-white font-bold truncate">
                              {snap.label || `نسخة يوم ${formatArabicDate(snap.date)}`}
                            </p>
                            <p className="text-slate-500 dark:text-slate-400 font-mono truncate">
                              {snap.workersCount} عمال • {snap.worksitesCount} ورشات • {snap.odsCount} مشاريع ODS
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleActionWithFeedback(() => restoreSnapshot(snap.id), `تمت استعادة نسخة ${snap.date} بنجاح`)}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-500/30 font-bold border border-amber-300 dark:border-amber-500/30 flex-shrink-0"
                          >
                            استعادة
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quick Real-Time Sync Action */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={manualSyncToCloud}
              disabled={syncStatus === 'syncing'}
              className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              <span>{syncStatus === 'syncing' ? 'جاري المزامنة الآن...' : 'مزامنة وتحديث فوري مع السحابة ⚡'}</span>
            </button>

            {/* Optional Google Profile Section */}
            {currentUser ? (
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-amber-400 text-slate-950 font-bold flex items-center justify-center text-xs flex-shrink-0">
                    {(currentUser.displayName || currentUser.email || 'G')[0].toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-900 dark:text-white font-bold text-xs truncate">{currentUser.displayName || 'حساب Google'}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono truncate">{currentUser.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    onClose();
                  }}
                  className="text-[11px] text-rose-600 dark:text-rose-300 hover:text-rose-700 dark:hover:text-rose-200 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>خروج</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await loginWithGoogle();
                }}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium transition flex items-center justify-center gap-2 border border-slate-200 dark:border-slate-700 text-[11px]"
              >
                <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>ربط اختياري مع حساب Google الرسمي</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
