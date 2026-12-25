import React, { useState } from 'react';
import { 
  X, 
  Phone, 
  Calendar, 
  Coins, 
  Clock, 
  Building2, 
  CreditCard, 
  Receipt, 
  Plus, 
  Scale, 
  CalendarCheck2, 
  FileText, 
  Printer, 
  ChevronLeft, 
  Trash2, 
  Edit3 
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OvertimeRecord, PaymentRecord, Worker } from '../../types';
import { calculateWorkerSummary } from '../../utils/calculations';
import { 
  formatArabicDate, 
  formatDZD, 
  getAttendanceStatusInfo, 
  getPaymentTypeInfo, 
  getWorkerStatusInfo 
} from '../../utils/formatters';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

interface Props {
  workerId: string | null;
  onClose: () => void;
  onOpenAddPaymentForWorker: (workerId: string, type: 'advance' | 'wage_payment') => void;
  onOpenAddOvertimeForWorker: (workerId: string) => void;
  onEditPayment?: (payment: PaymentRecord) => void;
  onEditOvertime?: (overtime: OvertimeRecord) => void;
  onEditWorkerWage?: (worker: Worker) => void;
}

export const WorkerDetailModal: React.FC<Props> = ({
  workerId,
  onClose,
  onOpenAddPaymentForWorker,
  onOpenAddOvertimeForWorker,
  onEditPayment,
  onEditOvertime,
  onEditWorkerWage,
}) => {
  const { db, openReceiptModal, deleteWorker } = useApp();
  const [activeTab, setActiveTab] = useState<'summary' | 'attendance' | 'overtime' | 'payments'>('summary');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  if (!workerId) return null;

  const worker = db.workers.find(w => w.id === workerId);
  if (!worker) return null;

  const summary = calculateWorkerSummary(
    worker,
    db.attendance,
    db.overtime,
    db.payments
  );

  const statusInfo = getWorkerStatusInfo(worker.status);
  const worksite = db.worksites.find(ws => ws.id === worker.assignedWorksiteId);

  // Worker records sorted by date descending
  const workerAttendance = (db?.attendance || [])
    .filter(a => a.workerId === worker.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const workerOvertime = (db?.overtime || [])
    .filter(o => o.workerId === worker.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const workerPayments = (db?.payments || [])
    .filter(p => p.workerId === worker.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div 
        className="relative w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 rounded-2xl shadow-2xl p-4 sm:p-6 my-6 text-right max-h-[90vh] flex flex-col"
        dir="rtl"
      >
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-lg">
              {worker.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">{worker.name}</h3>
                <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${statusInfo.badgeClass}`}>
                  {statusInfo.label}
                </span>
              </div>
              <p className="text-xs text-amber-600 dark:text-amber-300 font-medium">{worker.jobTitle}</p>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {worker.phone && (
                  <a 
                    href={`tel:${worker.phone}`} 
                    className="flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                    dir="ltr"
                  >
                    <Phone className="w-3 h-3" />
                    <span>{worker.phone}</span>
                  </a>
                )}
                {worksite && (
                  <span className="flex items-center gap-1">
                    <Building2 className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                    <span>{worksite.name}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition"
              title="حذف العامل نهائياً"
            >
              <Trash2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Action Buttons */}
        <div className="grid grid-cols-3 gap-2 my-3">
          <button
            onClick={() => onOpenAddPaymentForWorker(worker.id, 'advance')}
            className="py-2 px-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/25 active:scale-95 transition text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>صرف تسبيق</span>
          </button>

          <button
            onClick={() => onOpenAddPaymentForWorker(worker.id, 'wage_payment')}
            className="py-2 px-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-500/25 active:scale-95 transition text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>تسديد دفعة</span>
          </button>

          <button
            onClick={() => onOpenAddOvertimeForWorker(worker.id)}
            className="py-2 px-2.5 rounded-xl bg-purple-50 dark:bg-purple-500/15 border border-purple-200 dark:border-purple-500/30 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-500/25 active:scale-95 transition text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>إضافة ساعات</span>
          </button>
        </div>

        {/* Net Outstanding Balance Banner */}
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-slate-100 to-slate-50 dark:from-slate-800 dark:to-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 mb-3">
          <div>
            <span className="text-xs text-slate-600 dark:text-slate-400 block">صافي الرصيد المتبقي للعامل</span>
            <span className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 font-mono">
              {formatDZD(summary.outstandingBalance)}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-left text-xs text-slate-600 dark:text-slate-400">
              <div>اليومية: <strong className="text-slate-900 dark:text-white font-mono">{formatDZD(worker.dailyWage)}</strong></div>
              <div>الساعة الإضافية: <strong className="text-purple-700 dark:text-purple-300 font-mono">{formatDZD(worker.overtimeHourlyRate)}</strong></div>
            </div>
            {onEditWorkerWage && (
              <button
                type="button"
                onClick={() => onEditWorkerWage(worker)}
                className="p-2 rounded-xl bg-white dark:bg-slate-700/80 hover:bg-amber-50 dark:hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300 border border-slate-300 dark:border-slate-600/60 hover:border-amber-400/50 transition flex flex-col items-center gap-0.5"
                title="تعديل أجر العامل (اليومية والساعة)"
              >
                <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span className="text-[9px] font-bold">تعديل الأجر</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 mb-3 text-xs">
          <button
            onClick={() => setActiveTab('summary')}
            className={`pb-2 px-3 font-semibold transition border-b-2 ${
              activeTab === 'summary'
                ? 'border-amber-500 dark:border-amber-400 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            كشف الحساب
          </button>
          <button
            onClick={() => setActiveTab('attendance')}
            className={`pb-2 px-3 font-semibold transition border-b-2 ${
              activeTab === 'attendance'
                ? 'border-amber-500 dark:border-amber-400 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            الحضور ({summary.payableDays} يوم)
          </button>
          <button
            onClick={() => setActiveTab('overtime')}
            className={`pb-2 px-3 font-semibold transition border-b-2 ${
              activeTab === 'overtime'
                ? 'border-amber-500 dark:border-amber-400 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            الإضافي ({summary.overtimeHours} س)
          </button>
          <button
            onClick={() => setActiveTab('payments')}
            className={`pb-2 px-3 font-semibold transition border-b-2 ${
              activeTab === 'payments'
                ? 'border-amber-500 dark:border-amber-400 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            الدفعات ({workerPayments.length})
          </button>
        </div>

        {/* Tab Content (Scrollable) */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-3 text-xs">
          
          {/* TAB 1: Financial Statement */}
          {activeTab === 'summary' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">أيام العمل المحتسبة</span>
                  <span className="text-base font-bold text-slate-900 dark:text-white font-mono">{summary.payableDays} يوم</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">بقيمة: {formatDZD(summary.dailyWagesEarned)}</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">ساعات العمل الإضافية</span>
                  <span className="text-base font-bold text-purple-700 dark:text-purple-300 font-mono">{summary.overtimeHours} ساعة</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">بقيمة: {formatDZD(summary.overtimePay)}</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">إجمالي التسبيقات المسحوبة</span>
                  <span className="text-base font-bold text-amber-600 dark:text-amber-400 font-mono">{formatDZD(summary.totalAdvances)}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">تُخصم من الأجر</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">الدفعات المسددة سلفاً</span>
                  <span className="text-base font-bold text-blue-600 dark:text-blue-400 font-mono">{formatDZD(summary.totalPayments)}</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">دفعات أجر رسمية</span>
                </div>
              </div>

              {/* Detailed Math calculation card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between items-center text-slate-700 dark:text-slate-300">
                  <span>+ إجمالي أجور العمل (اليوميات):</span>
                  <span className="font-mono">{formatDZD(summary.dailyWagesEarned)}</span>
                </div>
                <div className="flex justify-between items-center text-purple-700 dark:text-purple-300">
                  <span>+ إجمالي الساعات الإضافية (OT):</span>
                  <span className="font-mono">{formatDZD(summary.overtimePay)}</span>
                </div>
                {summary.bonuses > 0 && (
                  <div className="flex justify-between items-center text-emerald-700 dark:text-emerald-400">
                    <span>+ المكافآت والحوافز:</span>
                    <span className="font-mono">{formatDZD(summary.bonuses)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700/60 flex justify-between items-center font-bold text-slate-900 dark:text-white">
                  <span>= مجموع المستحقات الإجمالية:</span>
                  <span className="font-mono text-amber-600 dark:text-amber-300">{formatDZD(summary.totalGrossEarnings)}</span>
                </div>
                <div className="flex justify-between items-center text-rose-600 dark:text-rose-400">
                  <span>- مجموع التسبيقات والدفعات المستلمة:</span>
                  <span className="font-mono">({formatDZD(summary.totalReceived)})</span>
                </div>
                <div className="pt-2 border-t border-amber-500/40 flex justify-between items-center font-black text-sm text-amber-600 dark:text-amber-400">
                  <span>= صافي الرصيد المتبقي (الباقي):</span>
                  <span className="font-mono text-base">{formatDZD(summary.outstandingBalance)}</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Attendance records */}
          {activeTab === 'attendance' && (
            <div className="space-y-2">
              {workerAttendance.length === 0 ? (
                <p className="text-center py-6 text-slate-500">لا يوجد سجل حضور مسجل لهذا العامل</p>
              ) : (
                workerAttendance.map(att => {
                  const statusInfo = getAttendanceStatusInfo(att.status);
                  const isPresent = att.status === 'present';
                  const isLeave = att.status === 'paid_leave' || att.status === 'unpaid_leave';
                  const isAbsent = att.status === 'absent';
                  return (
                    <div 
                      key={att.id} 
                      className={`p-3 rounded-xl border flex items-center justify-between transition ${
                        isPresent ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-500/30' :
                        isLeave ? 'bg-sky-50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-500/30' :
                        isAbsent ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-500/30' :
                        'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-500/30'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-xs flex items-center gap-2">
                          <span className="font-mono">{formatArabicDate(att.date, true)}</span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${statusInfo.badgeClass}`}>
                            {statusInfo.label}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 block">
                          {att.notes ? `ملاحظة: ${att.notes}` : isLeave ? 'عطلة غير مدفوعة الأجر' : isAbsent ? 'غياب' : 'حضور مسجل'}
                        </span>
                      </div>
                      <div className="text-left font-mono">
                        <div className={`text-xs font-bold ${
                          isPresent ? 'text-emerald-700 dark:text-emerald-400' : isLeave ? 'text-sky-700 dark:text-sky-400' : isAbsent ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-amber-700 dark:text-amber-400'
                        }`}>
                          {formatDZD((att.dailyWageSnapshot || worker.dailyWage) * statusInfo.days)}
                        </div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {isPresent ? 'مكتسب' : isLeave ? 'غير مدفوعة' : 'مخصوم'}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: Overtime records */}
          {activeTab === 'overtime' && (
            <div className="space-y-2">
              {workerOvertime.length === 0 ? (
                <p className="text-center py-6 text-slate-500">لا توجد ساعات إضافية مسجلة</p>
              ) : (
                workerOvertime.map(ot => (
                  <div key={ot.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{ot.date}</div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">{ot.notes || 'عمل إضافي بالورشة'}</p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <div className="text-left font-mono">
                        <span className="text-purple-700 dark:text-purple-300 font-bold block">{ot.hours} ساعة</span>
                        <span className="text-[10px] text-emerald-700 dark:text-emerald-400">{formatDZD(ot.totalAmount)}</span>
                      </div>
                      {onEditOvertime && (
                        <button
                          type="button"
                          onClick={() => onEditOvertime(ot)}
                          className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-purple-100 dark:hover:bg-purple-500/20 text-slate-700 dark:text-slate-300 hover:text-purple-700 dark:hover:text-purple-300 transition"
                          title="تعديل الساعات الإضافية"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: Payments & Advances */}
          {activeTab === 'payments' && (
            <div className="space-y-2">
              {workerPayments.length === 0 ? (
                <p className="text-center py-6 text-slate-500">لا توجد تسبيقات أو دفعات مسجلة</p>
              ) : (
                workerPayments.map(p => {
                  const typeInfo = getPaymentTypeInfo(p.type);
                  return (
                    <div key={p.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${typeInfo.badgeClass}`}>
                            {typeInfo.label}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white text-xs">{p.date}</span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {p.notes || 'بدون ملاحظات'} {p.referenceNumber ? `• ${p.referenceNumber}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                          {formatDZD(p.amount)}
                        </span>
                        <button
                          onClick={() => openReceiptModal(p)}
                          className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white"
                          title="طباعة وصل"
                        >
                          <Receipt className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        </button>
                        {onEditPayment && (
                          <button
                            type="button"
                            onClick={() => onEditPayment(p)}
                            className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/20 transition"
                            title="تعديل المعاملة المالية"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

        </div>

      </div>

      <ConfirmDeleteModal
        isOpen={showDeleteConfirm}
        title="تأكيد حذف العامل"
        message={`هل أنت متأكد من رغبتك في حذف العامل "${worker.name}"؟ سيتم حذف جميع سجلاته المالية وسجلات الحضور نهائياً.`}
        itemDetails={`${worker.name} - ${worker.jobTitle}`}
        confirmLabel="نعم، حذف العامل"
        onConfirm={() => {
          deleteWorker(worker.id);
          setShowDeleteConfirm(false);
          onClose();
        }}
        onClose={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
};
