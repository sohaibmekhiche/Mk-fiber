import React, { useState } from 'react';
import { 
  Building2, 
  Calendar, 
  ChevronDown,
  Clock,
  Download, 
  Smartphone, 
  WifiOff, 
  LogOut,
  Coins,
  Sun,
  Moon,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTheme } from '../context/ThemeContext';
import { formatArabicDate, getTodayDateString } from '../utils/formatters';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallGuideModal } from './PWAInstallGuideModal';
import { BrandLogo } from './BrandLogo';
import { MainTabType } from './BottomNav';

interface Props {
  onOpenBackupModal: () => void;
  onNavigateHome?: () => void;
  activeTab?: MainTabType;
  onChangeTab?: (tab: MainTabType) => void;
}

export const Header: React.FC<Props> = ({ 
  onOpenBackupModal, 
  onNavigateHome,
  activeTab,
  onChangeTab 
}) => {
  const { 
    db, 
    selectedWorksiteId, 
    setSelectedWorksiteId,
    currentUser,
    isAdmin,
    logout
  } = useApp();
  const { isDark, toggleTheme } = useTheme();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showPWAInstruction, setShowPWAInstruction] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [currentTime, setCurrentTime] = useState(() => new Date());

  React.useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const timer = window.setInterval(() => setCurrentTime(new Date()), 15000);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(timer);
    };
  }, []);

  const todayStr = getTodayDateString();
  const formattedToday = formatArabicDate(todayStr, true);
  const formattedTime = currentTime.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const safeWorksites = db?.worksites || [];
  const selectedWorksiteName =
    selectedWorksiteId === 'all'
      ? `كل الورشات (${safeWorksites.length})`
      : safeWorksites.find((ws) => ws.id === selectedWorksiteId)?.name || `كل الورشات (${safeWorksites.length})`;

  return (
    <>
      <header 
        className="fixed top-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white safe-area-header shadow-sm dark:shadow-md transition-colors duration-200"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-3 pt-2 pb-2 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            
            {/* Brand Logo & Name */}
            <div 
              onClick={onNavigateHome}
              className={`flex items-center gap-2.5 min-w-0 flex-shrink-0 ${onNavigateHome ? 'cursor-pointer active:scale-98 transition' : ''}`}
              title="العودة إلى الرئيسية"
            >
              <BrandLogo size="header" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-black text-xl sm:text-2xl tracking-tight text-slate-900 dark:text-white font-mono leading-none">
                    MK<span className="text-amber-500 dark:text-amber-400">FIBER</span>
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30 hidden sm:inline-block">
                    PRO DZ
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-300 font-medium truncate mt-0.5">إدارة العمال والورشات</p>
              </div>
            </div>

            {/* Top Bar Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink min-w-0">

              {/* Top Navigation: Project Finances Button (قائمة العليا - الحساب المالي للمشاريع) */}
              {onChangeTab && (
                <button
                  type="button"
                  onClick={() => onChangeTab('project_finances')}
                  className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border transition text-xs font-bold flex-shrink-0 cursor-pointer ${
                    activeTab === 'project_finances'
                      ? 'bg-amber-400 text-slate-950 border-amber-400 shadow-md shadow-amber-400/25 ring-2 ring-amber-400/40'
                      : 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25'
                  }`}
                  title="الحساب المالي الشامل للمشاريع"
                >
                  <Coins className={`w-3.5 h-3.5 stroke-[2.3] ${activeTab === 'project_finances' ? 'text-slate-950' : 'text-amber-600 dark:text-amber-400'}`} />
                  <span className="hidden sm:inline">مالية المشاريع</span>
                  <span className="sm:hidden text-[11px]">المالية 💰</span>
                </button>
              )}

              {/* Admin Panel Button (Visible strictly to Administrators) */}
              {isAdmin && onChangeTab && (
                <button
                  type="button"
                  onClick={() => onChangeTab('admin')}
                  className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl border transition text-xs font-bold flex-shrink-0 cursor-pointer ${
                    activeTab === 'admin'
                      ? 'bg-slate-900 dark:bg-amber-400 text-amber-400 dark:text-slate-950 border-slate-900 dark:border-amber-400 shadow-md'
                      : 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/35 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-500/25'
                  }`}
                  title="لوحة تحكم الإدارة والمشتركين"
                >
                  <ShieldCheck className="w-3.5 h-3.5 stroke-[2.3]" />
                  <span className="hidden sm:inline">الإدارة</span>
                </button>
              )}

              {/* Day / Night Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center justify-center gap-1 p-1.5 sm:p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-amber-400/60 text-slate-700 dark:text-amber-300 transition text-xs flex-shrink-0 cursor-pointer active:scale-95"
                title={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
                aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              >
                {isDark ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                )}
              </button>

              {/* Install PWA Button (Hidden if already in standalone) */}
              {!isInstalled && (
                <button
                  onClick={() => {
                    if (isInstallable) {
                      install();
                    } else {
                      setShowPWAInstruction(true);
                    }
                  }}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25 transition text-xs font-semibold flex-shrink-0"
                  title="تثبيت التطبيق على الشاشة الرئيسية"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">تثبيت التطبيق</span>
                </button>
              )}

              {/* Backup quick button */}
              <button
                onClick={onOpenBackupModal}
                className="flex items-center gap-1 p-1.5 sm:p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition text-xs flex-shrink-0"
                title="النسخ الاحتياطي والبيانات"
              >
                <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span className="hidden lg:inline text-slate-700 dark:text-slate-300">نسخ احتياطي</span>
              </button>

              {/* Logout button */}
              {currentUser && (
                <button
                  onClick={() => setShowLogoutConfirm(true)}
                  className="flex items-center gap-1 p-1.5 sm:p-2 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 hover:border-rose-500/50 text-slate-700 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 transition text-xs flex-shrink-0"
                  title="تسجيل الخروج"
                >
                  <LogOut className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                  <span className="hidden xl:inline text-rose-600 dark:text-rose-300">خروج</span>
                </button>
              )}

              {/* Offline/Online badge */}
              {!isOnline && (
                <div className="flex items-center gap-1 px-1.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 text-[10px] flex-shrink-0">
                  <WifiOff className="w-3 h-3 text-rose-500 dark:text-rose-400" />
                  <span className="hidden sm:inline">أوفلاين</span>
                </div>
              )}
            </div>

          </div>

          {/* Sub-bar: Current Date & Time + Worksite Switcher */}
          <div className="mt-1.5 pt-1.5 border-t border-slate-200/80 dark:border-slate-800/60 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <div className="flex items-center gap-1 min-w-0">
                <Calendar className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 flex-shrink-0" />
                <span className="truncate font-medium text-[11px] sm:text-xs">{formattedToday}</span>
              </div>
              <div className="flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 px-1.5 sm:px-2 py-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700/70 flex-shrink-0">
                <Clock className="w-3 h-3 text-amber-500 dark:text-amber-400 flex-shrink-0" />
                <span>{formattedTime}</span>
              </div>
            </div>

            {/* Worksite Switcher Pill aligned with Date & Time Bar */}
            <div
              className={`relative flex items-center gap-1.5 rounded-xl px-2.5 py-1 border transition flex-shrink-0 ${
                selectedWorksiteId !== 'all'
                  ? 'bg-amber-50 dark:bg-amber-400/10 border-amber-300 dark:border-amber-400/40 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-100 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 hover:border-amber-500/50 text-slate-800 dark:text-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 flex-shrink-0 pointer-events-none" />
              <span className="font-semibold text-[11px] sm:text-xs max-w-[125px] sm:max-w-[200px] truncate pointer-events-none">
                {selectedWorksiteName}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-500 dark:text-slate-400 flex-shrink-0 pointer-events-none" />
              <select
                value={selectedWorksiteId}
                onChange={(e) => setSelectedWorksiteId(e.target.value)}
                aria-label="تبديل الورشة"
                title="تبديل الورشة"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              >
                <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                  كل الورشات ({safeWorksites.length})
                </option>
                {safeWorksites.map(ws => (
                  <option key={ws.id} value={ws.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100">
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </header>

      {/* Spacer to keep main content exactly positioned under the fixed header */}
      <div 
        aria-hidden="true" 
        className="invisible pointer-events-none select-none safe-area-header"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-3 pt-2 pb-2 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <div className="w-12 h-12 sm:w-14 sm:h-14"></div>
          </div>
          <div className="mt-1.5 pt-1.5 border-t border-transparent flex items-center text-[11px]">
            <div className="py-1">&nbsp;</div>
          </div>
        </div>
      </div>

      <PWAInstallGuideModal
        isOpen={showPWAInstruction}
        onClose={() => setShowPWAInstruction(false)}
        onNativeInstall={install}
        isInstallable={isInstallable}
        isIOS={isIOS}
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
              هل أنت متأكد من رغبتك في تسجيل الخروج؟ ستبقى كافة بياناتك السحابية محفوظة في Firestore.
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
    </>
  );
};
