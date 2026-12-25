import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ThemeProvider } from './context/ThemeContext';
import { Header } from './components/Header';
import { BottomNav, MainTabType } from './components/BottomNav';
import { DashboardView } from './components/Dashboard/DashboardView';
import { AttendanceView } from './components/Attendance/AttendanceView';
import { WorkersView } from './components/Workers/WorkersView';
import { FinancesView } from './components/Finances/FinancesView';
import { MoreView } from './components/More/MoreView';
import { FilesView } from './components/Files/FilesView';
import { ExpensesView } from './components/Expenses/ExpensesView';
import { SettingsView } from './components/Settings/SettingsView';
import { ProjectFinancesView } from './components/Files/ProjectFinancesView';
import { AdminPanelView } from './components/Admin/AdminPanelView';

// Modals
import { WorkerModal } from './components/Workers/WorkerModal';
import { WorkerDetailModal } from './components/Workers/WorkerDetailModal';
import { WorksiteModal } from './components/Worksites/WorksiteModal';
import { PaymentModal } from './components/Finances/PaymentModal';
import { OvertimeModal } from './components/Overtime/OvertimeModal';
import { ExpenseModal } from './components/Expenses/ExpenseModal';
import { BackupModal } from './components/Backup/BackupModal';
import { ReceiptModal } from './components/ReceiptModal';
import { WageModal } from './components/Workers/WageModal';
import { LoginView } from './components/Auth/LoginView';
import { OvertimeRecord, PaymentRecord, PaymentType, Worker, Worksite } from './types';
import { CheckCircle2, AlertCircle, Info, RefreshCw, ShieldAlert, LogOut, Megaphone, X, MessageCircle } from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { ADMIN_WHATSAPP_URL } from './lib/adminService';

// Error Boundary to prevent any blank screen on unexpected runtime issues
interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('MKFIBER React ErrorBoundary Caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div 
          className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-6 text-center font-sans" 
          dir="rtl"
        >
          <BrandLogo size="hero" className="mb-4" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">تعذر تحميل الواجهة بالشكل المطلوب</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mb-5 leading-relaxed">
            حدث خطأ غير متوقع أثناء عرض الصفحة. يمكنك إعادة التحميل أو العودة إلى شاشة الدخول.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-xs">
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, error: null });
                window.location.reload();
              }}
              className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition shadow-lg shadow-amber-400/20 active:scale-95"
            >
              إعادة تحميل التطبيق 🔄
            </button>
            <button
              type="button"
              onClick={() => {
                try { localStorage.clear(); } catch { /* ignore */ }
                window.location.reload();
              }}
              className="w-full py-2.5 px-3 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-medium text-xs transition"
            >
              مسح الذاكرة المؤقتة وتسجيل الدخول
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * The full authenticated application dashboard and tabs.
 * All React hooks are defined unconditionally at the top level.
 */
const AuthenticatedApp: React.FC = () => {
  const { 
    db, 
    isAdmin,
    appGlobalConfig,
    accessBlockState,
    refreshAccessStatus,
    currentUser,
    logout,
    setCurrentViewName,
    receiptToPrint, 
    closeReceiptModal, 
    activeWorkerIdForDetail, 
    openWorkerDetail, 
    closeWorkerDetail, 
    toast 
  } = useApp();

  const [activeTab, setActiveTab] = useState<MainTabType>('dashboard');
  const [bannerDismissedText, setBannerDismissedText] = useState<string>('');
  const [filesInitialSection, setFilesInitialSection] = useState<'ods' | 'general' | 'journal'>('ods');
  const [filesInitialWorksiteId, setFilesInitialWorksiteId] = useState<string | undefined>(undefined);
  const [filesNavNonce, setFilesNavNonce] = useState(0);

  React.useEffect(() => {
    setCurrentViewName(activeTab);
  }, [activeTab, setCurrentViewName]);

  // Modal states
  const [isWorkerModalOpen, setIsWorkerModalOpen] = useState(false);
  const [workerToEdit, setWorkerToEdit] = useState<Worker | null>(null);

  const [isWorksiteModalOpen, setIsWorksiteModalOpen] = useState(false);
  const [worksiteToEdit, setWorksiteToEdit] = useState<Worksite | null>(null);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentType, setPaymentType] = useState<PaymentType>('advance');
  const [paymentWorkerId, setPaymentWorkerId] = useState<string | undefined>(undefined);
  const [paymentToEdit, setPaymentToEdit] = useState<PaymentRecord | null>(null);

  const [isOvertimeModalOpen, setIsOvertimeModalOpen] = useState(false);
  const [overtimeWorkerId, setOvertimeWorkerId] = useState<string | undefined>(undefined);
  const [overtimeToEdit, setOvertimeToEdit] = useState<OvertimeRecord | null>(null);

  const [isWageModalOpen, setIsWageModalOpen] = useState(false);
  const [workerToEditWage, setWorkerToEditWage] = useState<Worker | null>(null);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);

  // Handlers
  const handleOpenAddWorker = () => {
    setWorkerToEdit(null);
    setIsWorkerModalOpen(true);
  };

  const handleEditWorker = (worker: Worker) => {
    setWorkerToEdit(worker);
    setIsWorkerModalOpen(true);
  };

  const handleOpenAddWorksite = () => {
    setWorksiteToEdit(null);
    setIsWorksiteModalOpen(true);
  };

  const handleEditWorksite = (worksite: Worksite) => {
    setWorksiteToEdit(worksite);
    setIsWorksiteModalOpen(true);
  };

  const handleOpenPayment = (type: PaymentType = 'advance', workerId?: string) => {
    setPaymentToEdit(null);
    setPaymentType(type);
    setPaymentWorkerId(workerId);
    setIsPaymentModalOpen(true);
  };

  const handleEditPayment = (payment: PaymentRecord) => {
    setPaymentToEdit(payment);
    setPaymentType(payment.type);
    setPaymentWorkerId(payment.workerId);
    setIsPaymentModalOpen(true);
  };

  const handleOpenOvertime = (workerId?: string) => {
    setOvertimeToEdit(null);
    setOvertimeWorkerId(workerId);
    setIsOvertimeModalOpen(true);
  };

  const handleEditOvertime = (overtime: OvertimeRecord) => {
    setOvertimeToEdit(overtime);
    setOvertimeWorkerId(overtime.workerId);
    setIsOvertimeModalOpen(true);
  };

  const handleEditWage = (worker: Worker) => {
    setWorkerToEditWage(worker);
    setIsWageModalOpen(true);
  };

  const handleOpenExpense = () => {
    setIsExpenseModalOpen(true);
  };

  const handleOpenWorksiteJournal = (worksiteId: string) => {
    setFilesInitialWorksiteId(worksiteId);
    setFilesInitialSection('journal');
    setFilesNavNonce((n) => n + 1);
    setActiveTab('files');
  };

  // Workers with unsettled active status
  const safeWorkers = db?.workers || [];
  const unsettledCount = safeWorkers.filter(w => w.status === 'active').length;

  // Access Gate: Maintenance Mode / Suspended / Banned / Pending Approval / Expired Subscription
  if (accessBlockState.blocked) {
    return (
      <div
        className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-5 text-center"
        dir="rtl"
      >
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xl space-y-4">
          <BrandLogo size="hero" className="mx-auto" />
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            {accessBlockState.reason === 'maintenance'
              ? 'التطبيق في وضع الصيانة حالياً'
              : accessBlockState.reason === 'pending'
              ? 'الحساب في انتظار موافقة الإدارة'
              : accessBlockState.reason === 'expired'
              ? 'انتهت صلاحية الاشتراك'
              : 'تم تقييد الوصول إلى الحساب'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {accessBlockState.message}
          </p>
          {currentUser?.email && (
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {currentUser.email}
            </p>
          )}
          <div className="pt-2 space-y-2.5">
            <a
              href={ADMIN_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm transition cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>تفعيل الحساب — تواصل مباشر عبر واتساب</span>
            </a>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={refreshAccessStatus}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>إعادة التحقق</span>
              </button>
              <button
                type="button"
                onClick={logout}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const showGlobalAnnouncement =
    appGlobalConfig.announcementEnabled &&
    appGlobalConfig.announcementText.trim().length > 0 &&
    bannerDismissedText !== appGlobalConfig.announcementText;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-amber-400 selection:text-slate-950 transition-colors duration-200">
      
      {/* Top Mobile-First Header with Top Navigation */}
      <Header 
        onOpenBackupModal={() => setIsBackupModalOpen(true)} 
        onNavigateHome={() => setActiveTab('dashboard')}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
      />

      {/* Global Admin Announcement Banner */}
      {showGlobalAnnouncement && (
        <div className="max-w-5xl w-full mx-auto px-3.5 sm:px-6 pt-2">
          <div
            className={`rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2 text-xs font-semibold ${
              appGlobalConfig.announcementType === 'urgent'
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
                : appGlobalConfig.announcementType === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-200'
                : 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-500/40 text-sky-800 dark:text-sky-200'
            }`}
            dir="rtl"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="w-4 h-4 flex-shrink-0" />
              <span className="leading-relaxed break-words">{appGlobalConfig.announcementText}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerDismissedText(appGlobalConfig.announcementText)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex-shrink-0 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-3.5 pt-3.5 sm:px-6 pb-20 sm:pb-24">
        {activeTab === 'dashboard' && (
          <DashboardView onNavigateTab={setActiveTab} />
        )}

        {activeTab === 'workers' && (
          <WorkersView
            onOpenAddWorker={handleOpenAddWorker}
            onEditWorker={handleEditWorker}
            onOpenWorkerDetail={openWorkerDetail}
            onOpenAddAdvanceForWorker={(id) => handleOpenPayment('advance', id)}
            onEditWage={handleEditWage}
            onOpenAddPayment={(type, id) => handleOpenPayment(type, id)}
            onOpenAddOvertime={(id) => handleOpenOvertime(id)}
            onEditPayment={handleEditPayment}
            onEditOvertime={handleEditOvertime}
          />
        )}

        {activeTab === 'files' && (
          <FilesView
            onNavigateToFinances={() => setActiveTab('project_finances')}
            initialSection={filesInitialSection}
            initialWorksiteId={filesInitialWorksiteId}
            sectionRequestKey={filesNavNonce}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesView
            onOpenAddExpense={handleOpenExpense}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            onOpenAddWorksite={handleOpenAddWorksite}
            onEditWorksite={handleEditWorksite}
            onOpenBackupModal={() => setIsBackupModalOpen(true)}
            onOpenWorksiteJournal={handleOpenWorksiteJournal}
            onOpenAdminPanel={isAdmin ? () => setActiveTab('admin') : undefined}
          />
        )}

        {activeTab === 'admin' && isAdmin && (
          <AdminPanelView onNavigateBack={() => setActiveTab('dashboard')} />
        )}

        {/* Support direct deep-linking from dashboard quick actions */}
        {activeTab === 'attendance' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-bold flex items-center gap-1 mb-2"
            >
              <span>← العودة إلى الرئيسية</span>
            </button>
            <AttendanceView />
          </div>
        )}

        {activeTab === 'finances' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-bold flex items-center gap-1 mb-2"
            >
              <span>← العودة إلى الرئيسية</span>
            </button>
            <FinancesView
              onOpenAddPayment={(type) => handleOpenPayment(type)}
              onOpenAddOvertime={() => handleOpenOvertime()}
              onOpenWorkerDetail={openWorkerDetail}
              onEditPayment={handleEditPayment}
              onEditOvertime={handleEditOvertime}
              onEditWorkerWage={handleEditWage}
            />
          </div>
        )}

        {activeTab === 'project_finances' && (
          <ProjectFinancesView
            onNavigateBack={() => setActiveTab('files')}
            onOpenAddODS={() => setActiveTab('files')}
          />
        )}

        {activeTab === 'more' && (
          <SettingsView
            onOpenAddWorksite={handleOpenAddWorksite}
            onEditWorksite={handleEditWorksite}
            onOpenBackupModal={() => setIsBackupModalOpen(true)}
            onOpenWorksiteJournal={handleOpenWorksiteJournal}
            onOpenAdminPanel={isAdmin ? () => setActiveTab('admin') : undefined}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        unsettledWorkersCount={unsettledCount}
      />

      {/* ================= MODALS ================= */}
      
      {/* Worker Modal (Add/Edit) */}
      <WorkerModal
        isOpen={isWorkerModalOpen}
        onClose={() => {
          setIsWorkerModalOpen(false);
          setWorkerToEdit(null);
        }}
        workerToEdit={workerToEdit}
      />

      {/* Worker Detail Profile & Statement Modal */}
      <WorkerDetailModal
        workerId={activeWorkerIdForDetail}
        onClose={closeWorkerDetail}
        onOpenAddPaymentForWorker={(workerId, type) => handleOpenPayment(type, workerId)}
        onOpenAddOvertimeForWorker={(workerId) => handleOpenOvertime(workerId)}
        onEditPayment={handleEditPayment}
        onEditOvertime={handleEditOvertime}
        onEditWorkerWage={handleEditWage}
      />

      {/* Worksite Modal */}
      <WorksiteModal
        isOpen={isWorksiteModalOpen}
        onClose={() => {
          setIsWorksiteModalOpen(false);
          setWorksiteToEdit(null);
        }}
        worksiteToEdit={worksiteToEdit}
      />

      {/* Payment / Advance Modal */}
      <PaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPaymentWorkerId(undefined);
          setPaymentToEdit(null);
        }}
        preselectedWorkerId={paymentWorkerId}
        defaultType={paymentType}
        paymentToEdit={paymentToEdit}
      />

      {/* Overtime Modal */}
      <OvertimeModal
        isOpen={isOvertimeModalOpen}
        onClose={() => {
          setIsOvertimeModalOpen(false);
          setOvertimeWorkerId(undefined);
          setOvertimeToEdit(null);
        }}
        preselectedWorkerId={overtimeWorkerId}
        overtimeToEdit={overtimeToEdit}
      />

      {/* Wage Modal (Quick Edit Worker Daily Wage & Overtime Rate) */}
      <WageModal
        isOpen={isWageModalOpen}
        onClose={() => {
          setIsWageModalOpen(false);
          setWorkerToEditWage(null);
        }}
        worker={workerToEditWage}
      />

      {/* Expense Modal */}
      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
      />

      {/* Backup Modal */}
      <BackupModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
      />

      {/* Printable Receipt Modal */}
      <ReceiptModal
        record={receiptToPrint}
        onClose={closeReceiptModal}
      />

      {/* Global Toast Notification */}
      {toast && (
        <div 
          className="fixed left-1/2 -translate-x-1/2 z-50 max-w-sm w-[90%] pointer-events-none animate-in fade-in slide-in-from-top-4 duration-200"
          style={{ top: 'calc(max(env(safe-area-inset-top, 0px), 0px) + 3.75rem)' }}
        >
          <div className={`p-3 rounded-2xl shadow-2xl border flex items-center gap-2.5 text-xs font-semibold ${
            toast.type === 'success'
              ? 'bg-emerald-50/95 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-500/40 backdrop-blur-md'
              : toast.type === 'error'
              ? 'bg-rose-50/95 dark:bg-rose-950/90 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-500/40 backdrop-blur-md'
              : 'bg-white/95 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 backdrop-blur-md'
          }`}>
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0" />
            )}
            <span className="break-words leading-relaxed">{toast.message}</span>
          </div>
        </div>
      )}

    </div>
  );
};

/**
 * Root Controller that guards the app before sign-in and handles splash/sync screens.
 * ZERO conditional hooks exist inside this component.
 */
/**
 * Root Controller that guards the app before sign-in.
 * Immediately renders the centered 3-card home page upon authentication without any blocking loader.
 */
const AppContent: React.FC = () => {
  const { 
    currentUser,
    authLoading,
    toast 
  } = useApp();

  // 1. Minimal instant splash screen only while checking initial Firebase session (<400ms)
  if (authLoading) {
    return (
      <div 
        className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 text-center selection:bg-amber-400 selection:text-slate-950"
        dir="rtl"
      >
        <div className="relative mb-4">
          <BrandLogo size="hero" className="shadow-2xl shadow-amber-500/20 ring-2 ring-amber-400/40" />
          <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white dark:bg-slate-900 border-2 border-amber-400 flex items-center justify-center text-amber-500 dark:text-amber-400 shadow-md">
            <RefreshCw className="w-3 h-3 animate-spin" />
          </div>
        </div>

        <div className="flex items-center gap-1.5 mb-1.5 font-mono">
          <span className="font-black text-xl tracking-tight text-slate-900 dark:text-white">MK<span className="text-amber-500 dark:text-amber-400">FIBER</span></span>
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-400/30">PRO DZ</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">جاري التحقق من جلسة العمل...</p>
      </div>
    );
  }

  // 2. If user is NOT logged in: Render ONLY the independent Login Page!
  if (!currentUser) {
    return (
      <>
        <LoginView />
        {toast && (
          <div 
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[90%] pointer-events-none animate-in fade-in slide-in-from-top-4 duration-200"
          >
            <div className={`p-3 rounded-2xl shadow-2xl border flex items-center gap-2.5 text-xs font-semibold ${
              toast.type === 'success'
                ? 'bg-emerald-50/95 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-500/40 backdrop-blur-md'
                : toast.type === 'error'
                ? 'bg-rose-50/95 dark:bg-rose-950/90 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-500/40 backdrop-blur-md'
                : 'bg-white/95 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 backdrop-blur-md'
            }`}>
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
              ) : toast.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 flex-shrink-0" />
              )}
              <span className="break-words leading-relaxed">{toast.message}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  // 3. Render the Full Authenticated Application immediately with the 3 centered cards
  return <AuthenticatedApp />;
};

export default function App() {
  return (
    <ThemeProvider>
      <AppErrorBoundary>
        <AppProvider>
          <AppContent />
        </AppProvider>
      </AppErrorBoundary>
    </ThemeProvider>
  );
}
