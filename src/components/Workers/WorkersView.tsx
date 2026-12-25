import React, { useState, useMemo } from 'react';
import { 
  Users, 
  Search, 
  Plus, 
  Phone, 
  Building2, 
  Coins, 
  Clock, 
  Edit3, 
  Archive, 
  RotateCcw, 
  FileText, 
  Coins as AdvanceIcon,
  Trash2,
  ChevronLeft
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Worker, WorkerStatus } from '../../types';
import { calculateWorkerSummary } from '../../utils/calculations';
import { formatDZD, getWorkerStatusInfo } from '../../utils/formatters';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

import { AttendanceView } from '../Attendance/AttendanceView';
import { FinancesView } from '../Finances/FinancesView';
import { PaymentRecord, OvertimeRecord, PaymentType } from '../../types';

interface Props {
  onOpenAddWorker: () => void;
  onEditWorker: (worker: Worker) => void;
  onOpenWorkerDetail: (workerId: string) => void;
  onOpenAddAdvanceForWorker: (workerId: string) => void;
  onEditWage?: (worker: Worker) => void;
  onOpenAddPayment?: (type?: PaymentType, workerId?: string) => void;
  onOpenAddOvertime?: (workerId?: string) => void;
  onEditPayment?: (payment: PaymentRecord) => void;
  onEditOvertime?: (overtime: OvertimeRecord) => void;
}

export const WorkersView: React.FC<Props> = ({
  onOpenAddWorker,
  onEditWorker,
  onOpenWorkerDetail,
  onOpenAddAdvanceForWorker,
  onEditWage,
  onOpenAddPayment,
  onOpenAddOvertime,
  onEditPayment,
  onEditOvertime,
}) => {
  const { db, selectedWorksiteId, archiveWorker, restoreWorker, deleteWorker } = useApp();
  
  // Sub-tab inside Workers Management
  const [activeSubTab, setActiveSubTab] = useState<'list' | 'attendance' | 'finances'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all' | 'suspended' | 'archived'>('active');
  const [workerToDelete, setWorkerToDelete] = useState<Worker | null>(null);

  const filteredWorkers = useMemo(() => {
    return db.workers.filter(worker => {
      // Worksite filter
      if (selectedWorksiteId !== 'all' && worker.assignedWorksiteId && worker.assignedWorksiteId !== selectedWorksiteId) {
        return false;
      }

      // Status filter
      if (statusFilter !== 'all' && worker.status !== statusFilter) {
        return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchName = worker.name.toLowerCase().includes(query);
        const matchJob = worker.jobTitle.toLowerCase().includes(query);
        const matchPhone = worker.phone?.toLowerCase().includes(query);
        if (!matchName && !matchJob && !matchPhone) return false;
      }

      return true;
    });
  }, [db.workers, selectedWorksiteId, statusFilter, searchQuery]);

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300">
      
      {/* Top Worker Section Heading */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <span>تنظيم العمال 👷</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            إدارة شاملة للعمال، الحضور والغياب، الأجور اليومية، الساعات الإضافية والتسبيقات
          </p>
        </div>

        {activeSubTab === 'list' && (
          <button
            onClick={onOpenAddWorker}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 active:scale-95 transition flex-shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>عامل جديد</span>
          </button>
        )}
      </div>

      {/* Sub-tab Navigation (قائمة العمال | تسجيل الحضور | الأجور والتسبيقات) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-1.5 flex gap-1 shadow-sm dark:shadow-md">
        <button
          type="button"
          onClick={() => setActiveSubTab('list')}
          className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === 'list'
              ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>قائمة العمال ({db.workers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('attendance')}
          className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === 'attendance'
              ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <span>تسجيل الحضور 📅</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('finances')}
          className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activeSubTab === 'finances'
              ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-400/20'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <span>الأجور والتسبيقات 💵</span>
        </button>
      </div>

      {/* Sub-view: Attendance */}
      {activeSubTab === 'attendance' && (
        <div className="pt-1">
          <AttendanceView />
        </div>
      )}

      {/* Sub-view: Finances (Wages, Advances, Overtime) */}
      {activeSubTab === 'finances' && (
        <div className="pt-1">
          <FinancesView
            onOpenAddPayment={onOpenAddPayment || ((type) => onOpenAddAdvanceForWorker(''))}
            onOpenAddOvertime={onOpenAddOvertime || (() => {})}
            onOpenWorkerDetail={onOpenWorkerDetail}
            onEditPayment={onEditPayment || (() => {})}
            onEditOvertime={onEditOvertime || (() => {})}
            onEditWorkerWage={onEditWage}
          />
        </div>
      )}

      {/* Sub-view: Worker List */}
      {activeSubTab === 'list' && (
        <div className="space-y-4">

      {/* Search Input */}
      <div className="relative">
        <input
          type="text"
          placeholder="ابحث بالاسم، المسمى الوظيفي، أو رقم الهاتف..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="w-full bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700/80 rounded-2xl py-2.5 pr-10 pl-4 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 transition shadow-sm"
        />
        <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
      </div>

      {/* Status Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          onClick={() => setStatusFilter('active')}
          className={`px-3 py-1.5 rounded-xl font-medium transition flex-shrink-0 ${
            statusFilter === 'active'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          النشطون ({db.workers.filter(w => w.status === 'active').length})
        </button>

        <button
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1.5 rounded-xl font-medium transition flex-shrink-0 ${
            statusFilter === 'all'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          الكل ({db.workers.length})
        </button>

        <button
          onClick={() => setStatusFilter('suspended')}
          className={`px-3 py-1.5 rounded-xl font-medium transition flex-shrink-0 ${
            statusFilter === 'suspended'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          متوقفون ({db.workers.filter(w => w.status === 'suspended').length})
        </button>

        <button
          onClick={() => setStatusFilter('archived')}
          className={`px-3 py-1.5 rounded-xl font-medium transition flex-shrink-0 ${
            statusFilter === 'archived'
              ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          المؤرشفون ({db.workers.filter(w => w.status === 'archived').length})
        </button>
      </div>

      {/* Workers Cards List */}
      {filteredWorkers.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <Users className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">لا يوجد عمال يطابقون البحث</p>
          <p className="text-xs text-slate-500 mt-1">يمكنك إضافة عامل جديد أو تغيير خيارات التصفية</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredWorkers.map(worker => {
            const summary = calculateWorkerSummary(
              worker,
              db.attendance,
              db.overtime,
              db.payments
            );
            const statusInfo = getWorkerStatusInfo(worker.status);
            const worksite = db.worksites.find(w => w.id === worker.assignedWorksiteId);

            return (
              <div 
                key={worker.id}
                className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600 rounded-2xl p-4 shadow-sm dark:shadow-lg transition flex flex-col justify-between"
              >
                <div>
                  {/* Top Bar: Name, Job, Status Badge */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 
                          onClick={() => onOpenWorkerDetail(worker.id)}
                          className="font-bold text-slate-900 dark:text-white text-sm sm:text-base hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer truncate"
                        >
                          {worker.name}
                        </h3>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${statusInfo.badgeClass}`}>
                          {statusInfo.label}
                        </span>
                      </div>
                      <p className="text-xs text-amber-600 dark:text-amber-300/90 font-medium truncate mt-0.5">
                        {worker.jobTitle}
                      </p>
                    </div>

                    {/* Phone button */}
                    {worker.phone && (
                      <a
                        href={`tel:${worker.phone}`}
                        className="p-2 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-white transition flex-shrink-0"
                        title="اتصال بالعامل"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>

                  {/* Worksite & Wage Badges */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 my-2.5">
                    <button
                      type="button"
                      onClick={() => onEditWage?.(worker)}
                      className="bg-slate-50 dark:bg-slate-900/80 hover:bg-amber-50 dark:hover:bg-amber-500/20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700/50 hover:border-amber-400/50 flex items-center gap-1 font-mono transition text-slate-700 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
                      title="انقر لتعديل الأجر اليومي"
                    >
                      <Coins className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                      <span>{formatDZD(worker.dailyWage)}/يوم</span>
                      <Edit3 className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500 hover:text-amber-500 dark:hover:text-amber-300 mr-0.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditWage?.(worker)}
                      className="bg-slate-50 dark:bg-slate-900/80 hover:bg-purple-50 dark:hover:bg-purple-500/20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700/50 hover:border-purple-400/50 flex items-center gap-1 font-mono transition text-slate-700 dark:text-slate-300 hover:text-purple-700 dark:hover:text-purple-300 cursor-pointer"
                      title="انقر لتعديل سعر الساعة الإضافية"
                    >
                      <Clock className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                      <span>{formatDZD(worker.overtimeHourlyRate)}/ساعة</span>
                      <Edit3 className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500 hover:text-purple-600 dark:hover:text-purple-300 mr-0.5" />
                    </button>

                    {worksite && (
                      <div className="bg-slate-50 dark:bg-slate-900/80 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700/50 flex items-center gap-1 truncate max-w-[170px] text-slate-700 dark:text-slate-300">
                        <Building2 className="w-3 h-3 text-slate-500 dark:text-slate-400 flex-shrink-0" />
                        <span className="truncate">{worksite.name}</span>
                      </div>
                    )}
                  </div>

                  {/* Financial Balance Strip */}
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between text-xs mb-3">
                    <div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 block">صافي الرصيد المستحق</span>
                      <span className={`font-mono font-black text-sm ${
                        summary.outstandingBalance > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {formatDZD(summary.outstandingBalance)}
                      </span>
                    </div>

                    <div className="text-left text-[11px] text-slate-500 dark:text-slate-400">
                      <div>أيام العمل: <strong className="text-slate-900 dark:text-white font-mono">{summary.payableDays}</strong></div>
                      <div>تسبيقات: <strong className="text-rose-600 dark:text-rose-300 font-mono">{formatDZD(summary.totalAdvances)}</strong></div>
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-700/50 text-xs">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onOpenWorkerDetail(worker.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-white font-medium flex items-center gap-1 text-[11px] transition"
                    >
                      <FileText className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>كشف الحساب</span>
                    </button>

                    <button
                      onClick={() => onOpenAddAdvanceForWorker(worker.id)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 font-medium flex items-center gap-1 text-[11px] transition"
                    >
                      <AdvanceIcon className="w-3 h-3" />
                      <span>صرف تسبيق</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {onEditWage && (
                      <button
                        onClick={() => onEditWage(worker)}
                        className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 transition"
                        title="تعديل الأجر (اليومية والساعة)"
                      >
                        <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      </button>
                    )}

                    <button
                      onClick={() => onEditWorker(worker)}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                      title="تعديل بيانات العامل"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {worker.status !== 'archived' ? (
                      <button
                        onClick={() => archiveWorker(worker.id)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700/60 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition"
                        title="أرشفة العامل"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        onClick={() => restoreWorker(worker.id)}
                        className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/30 transition"
                        title="استعادة العامل"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      onClick={() => setWorkerToDelete(worker)}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-700/60 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                      title="حذف العامل نهائياً"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      )}
        </div>
      )}

      {/* Confirmation Modal for Worker Deletion */}
      <ConfirmDeleteModal
        isOpen={!!workerToDelete}
        title="تأكيد حذف العامل نهائياً"
        message="هل أنت متأكد من رغبتك في حذف هذا العامل؟ سيتم مسح بياناته وجميع سجلات الحضور والساعات الإضافية والدفعات والتسبيقات المرتبطة به من قاعدة البيانات."
        itemDetails={workerToDelete ? `${workerToDelete.name} (${workerToDelete.jobTitle})` : undefined}
        confirmLabel="نعم، حذف العامل"
        onConfirm={() => {
          if (workerToDelete) {
            deleteWorker(workerToDelete.id);
            setWorkerToDelete(null);
          }
        }}
        onClose={() => setWorkerToDelete(null)}
      />

    </div>
  );
};
