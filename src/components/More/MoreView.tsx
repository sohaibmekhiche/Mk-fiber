import React, { useState } from 'react';
import { 
  Building2, 
  Receipt, 
  FileSpreadsheet, 
  Database, 
  Info, 
  ChevronLeft,
  Smartphone,
  CheckCircle2,
  HardHat,
  Cloud,
  LogOut,
  User,
  ShieldCheck
} from 'lucide-react';
import { WorksitesView } from '../Worksites/WorksitesView';
import { ExpensesView } from '../Expenses/ExpensesView';
import { ReportsView } from '../Reports/ReportsView';
import { CloudSyncModal } from '../Auth/CloudSyncModal';
import { useApp } from '../../context/AppContext';
import { Worksite } from '../../types';

interface Props {
  onOpenAddWorksite: () => void;
  onEditWorksite: (worksite: Worksite) => void;
  onOpenAddExpense: () => void;
  onOpenBackupModal: () => void;
  onOpenWorksiteJournal?: (worksiteId: string) => void;
}

export const MoreView: React.FC<Props> = ({
  onOpenAddWorksite,
  onEditWorksite,
  onOpenAddExpense,
  onOpenBackupModal,
  onOpenWorksiteJournal,
}) => {
  const { currentUser, syncEmail, logout } = useApp();
  const [activeSection, setActiveSection] = useState<'worksites' | 'expenses' | 'reports'>('worksites');
  const [showCloudModal, setShowCloudModal] = useState(false);
  const [isConfirmingLogout, setIsConfirmingLogout] = useState(false);

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300">
      
      {/* Top Segmented Navigation */}
      <div className="bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-1.5 flex gap-1 shadow-sm dark:shadow-md">
        <button
          onClick={() => setActiveSection('worksites')}
          className={`flex-1 py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            activeSection === 'worksites'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>الورشات</span>
        </button>

        <button
          onClick={() => setActiveSection('expenses')}
          className={`flex-1 py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            activeSection === 'expenses'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>المصاريف</span>
        </button>

        <button
          onClick={() => setActiveSection('reports')}
          className={`flex-1 py-2 px-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
            activeSection === 'reports'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>التقارير</span>
        </button>
      </div>

      {/* Render active section */}
      {activeSection === 'worksites' && (
        <WorksitesView
          onOpenAddWorksite={onOpenAddWorksite}
          onEditWorksite={onEditWorksite}
          onOpenWorksiteJournal={onOpenWorksiteJournal}
        />
      )}

      {activeSection === 'expenses' && (
        <ExpensesView onOpenAddExpense={onOpenAddExpense} />
      )}

      {activeSection === 'reports' && (
        <ReportsView />
      )}

      {/* Cloud Sync Quick Shortcut Card */}
      <div className="p-3.5 rounded-2xl border flex items-center justify-between gap-3 shadow-sm dark:shadow-lg bg-emerald-50/70 dark:bg-gradient-to-r dark:from-emerald-950/40 dark:to-slate-900 border-emerald-200 dark:border-emerald-500/35">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <Cloud className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
              <span>المزامنة السحابية الفورية (Live Sync)</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse flex-shrink-0"></span>
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
              متزامن لحظياً مع: <strong className="font-mono text-emerald-700 dark:text-emerald-300">{syncEmail || currentUser?.email || 'الحساب المتصل'}</strong>
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowCloudModal(true)}
          className="px-3 py-1.5 rounded-xl font-bold text-xs transition active:scale-95 flex-shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20"
        >
          إدارة المزامنة
        </button>
      </div>

      {/* Backup Quick Shortcut Card at bottom of More view */}
      <div className="p-3.5 rounded-2xl bg-white dark:bg-gradient-to-r dark:from-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-3 shadow-sm dark:shadow-lg">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-slate-700/60 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">إدارة النسخ الاحتياطي (JSON)</h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">تنزيل نسخة احتياطية أو استعادة البيانات المحلية</p>
          </div>
        </div>

        <button
          onClick={onOpenBackupModal}
          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 font-bold text-xs transition active:scale-95 flex-shrink-0"
        >
          فتح النسخ
        </button>
      </div>

      {/* Account Profile & Sign Out Section (Requirement 6) */}
      <div className="p-4 rounded-2xl bg-white dark:bg-gradient-to-r dark:from-slate-900 dark:to-slate-950 border border-slate-200 dark:border-slate-800 space-y-3.5 shadow-sm dark:shadow-xl">
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                <span>حساب المستخدم النشط</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-mono">
                  موثق
                </span>
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono truncate">
                {currentUser?.email || 'مستخدم مسجل'}
              </p>
            </div>
          </div>

          <div className="text-left hidden sm:block">
            <span className="text-[10px] text-slate-400 dark:text-slate-500 block font-mono">UID</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{currentUser?.uid.slice(0, 10)}...</span>
          </div>
        </div>

        {/* Logout action */}
        {!isConfirmingLogout ? (
          <button
            type="button"
            onClick={() => setIsConfirmingLogout(true)}
            className="w-full py-3 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-500/30 hover:border-rose-400 dark:hover:border-rose-500/60 text-rose-700 dark:text-rose-300 font-bold text-xs transition flex items-center justify-center gap-2 shadow-sm active:scale-98 cursor-pointer"
          >
            <LogOut className="w-4 h-4 stroke-[2.2]" />
            <span>تسجيل الخروج من الحساب</span>
          </button>
        ) : (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/80 border-2 border-rose-300 dark:border-rose-500/60 space-y-2.5 animate-in fade-in duration-200">
            <p className="text-xs font-bold text-rose-800 dark:text-rose-200 text-center">
              هل أنت متأكد من رغبتك في تسجيل الخروج؟
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 text-center leading-relaxed">
              ستبقى كافة بياناتك السحابية محفوظة في Firestore، وستتم العودة إلى واجهة تسجيل الدخول.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  setIsConfirmingLogout(false);
                }}
                className="flex-1 py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition shadow-md active:scale-95"
              >
                تأكيد الخروج
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmingLogout(false)}
                className="flex-1 py-2 px-3 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent font-medium text-xs transition"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}
      </div>

      <CloudSyncModal
        isOpen={showCloudModal}
        onClose={() => setShowCloudModal(false)}
      />

    </div>
  );
};
