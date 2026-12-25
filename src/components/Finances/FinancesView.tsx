import React, { useState, useMemo } from 'react';
import { 
  WalletCards, 
  Coins, 
  CreditCard, 
  Clock, 
  Plus, 
  Receipt, 
  FileText, 
  AlertCircle, 
  Search, 
  ArrowDownLeft, 
  CheckCircle2, 
  Trash2,
  Filter,
  Edit3
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PaymentRecord, PaymentType, OvertimeRecord, Worker } from '../../types';
import { calculateWorkerSummary } from '../../utils/calculations';
import { 
  formatArabicDate, 
  formatDZD, 
  getPaymentMethodLabel, 
  getPaymentTypeInfo 
} from '../../utils/formatters';

interface Props {
  onOpenAddPayment: (type: PaymentType) => void;
  onOpenAddOvertime: () => void;
  onOpenWorkerDetail: (workerId: string) => void;
  onEditPayment?: (payment: PaymentRecord) => void;
  onEditOvertime?: (overtime: OvertimeRecord) => void;
  onEditWorkerWage?: (worker: Worker) => void;
}

export const FinancesView: React.FC<Props> = ({
  onOpenAddPayment,
  onOpenAddOvertime,
  onOpenWorkerDetail,
  onEditPayment,
  onEditOvertime,
  onEditWorkerWage,
}) => {
  const { db, selectedWorksiteId, openReceiptModal, deletePaymentRecord, deleteOvertimeRecord } = useApp();

  const [subTab, setSubTab] = useState<'balances' | 'advances' | 'payments' | 'overtime'>('balances');
  const [searchQuery, setSearchQuery] = useState('');

  // Workers summaries filtered by worksite
  const workerSummaries = useMemo(() => {
    return db.workers
      .filter(w => {
        if (w.status === 'archived') return false;
        if (selectedWorksiteId !== 'all' && w.assignedWorksiteId && w.assignedWorksiteId !== selectedWorksiteId) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return w.name.toLowerCase().includes(q) || w.jobTitle.toLowerCase().includes(q);
        }
        return true;
      })
      .map(worker => calculateWorkerSummary(worker, db.attendance, db.overtime, db.payments, selectedWorksiteId))
      .sort((a, b) => b.outstandingBalance - a.outstandingBalance); // highest outstanding first
  }, [db.workers, db.attendance, db.overtime, db.payments, selectedWorksiteId, searchQuery]);

  // Overall financial totals
  const totals = useMemo(() => {
    let gross = 0;
    let advances = 0;
    let payments = 0;
    let outstanding = 0;
    let otHours = 0;
    let otPay = 0;

    for (const s of workerSummaries) {
      gross += s.totalGrossEarnings;
      advances += s.totalAdvances;
      payments += s.totalPayments;
      outstanding += s.outstandingBalance;
      otHours += s.overtimeHours;
      otPay += s.overtimePay;
    }

    return { gross, advances, payments, outstanding, otHours, otPay };
  }, [workerSummaries]);

  // Advances records
  const advanceRecords = useMemo(() => {
    return (db?.payments || [])
      .filter(p => {
        if (p.type !== 'advance') return false;
        if (selectedWorksiteId !== 'all' && p.worksiteId && p.worksiteId !== selectedWorksiteId) return false;
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [db.payments, selectedWorksiteId]);

  // Wage payment records
  const wageRecords = useMemo(() => {
    return (db?.payments || [])
      .filter(p => {
        if (p.type !== 'wage_payment' && p.type !== 'bonus') return false;
        if (selectedWorksiteId !== 'all' && p.worksiteId && p.worksiteId !== selectedWorksiteId) return false;
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [db.payments, selectedWorksiteId]);

  // Overtime records
  const overtimeRecords = useMemo(() => {
    return (db?.overtime || [])
      .filter(o => {
        if (selectedWorksiteId !== 'all' && o.worksiteId !== selectedWorksiteId) return false;
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [db.overtime, selectedWorksiteId]);

  const getWorker = (id: string) => (db?.workers || []).find(w => w.id === id);

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300">
      
      {/* Top Header & Fast Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <WalletCards className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <span>الحسابات والأجور والتسبيقات</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">حسابات دقيقة بدون تكرار للخصم بالدينار الجزائري (DZD)</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onOpenAddPayment('advance')}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 active:scale-95 transition"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>صرف تسبيق</span>
          </button>

          <button
            onClick={() => onOpenAddPayment('wage_payment')}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-600/20 active:scale-95 transition"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>تسديد أجر</span>
          </button>

          <button
            onClick={onOpenAddOvertime}
            className="p-2 rounded-xl bg-purple-50 dark:bg-purple-600/30 border border-purple-200 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-100 dark:hover:bg-purple-600/50 transition"
            title="تسجيل ساعات إضافية"
          >
            <Clock className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Global Financial Balance Banner */}
      <div className="p-4 rounded-2xl bg-white dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700/80 shadow-sm dark:shadow-xl">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30">
            <span className="text-[10px] text-amber-800 dark:text-amber-300 block font-semibold">صافي البواقي (المستحقات)</span>
            <span className="text-base sm:text-lg font-black text-amber-600 dark:text-amber-400 font-mono block mt-0.5">
              {formatDZD(totals.outstanding)}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] text-slate-600 dark:text-slate-400 block">إجمالي المكتسبات</span>
            <span className="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-mono block mt-0.5">
              {formatDZD(totals.gross)}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] text-slate-600 dark:text-slate-400 block">التسبيقات المصروفة</span>
            <span className="text-base sm:text-lg font-bold text-amber-600 dark:text-amber-300 font-mono block mt-0.5">
              {formatDZD(totals.advances)}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] text-slate-600 dark:text-slate-400 block">الدفعات المسددة</span>
            <span className="text-base sm:text-lg font-bold text-blue-600 dark:text-blue-400 font-mono block mt-0.5">
              {formatDZD(totals.payments)}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
        <button
          onClick={() => setSubTab('balances')}
          className={`px-3.5 py-2 rounded-xl font-bold transition flex items-center gap-1.5 flex-shrink-0 ${
            subTab === 'balances'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>أرصدة العمال ({workerSummaries.length})</span>
        </button>

        <button
          onClick={() => setSubTab('advances')}
          className={`px-3.5 py-2 rounded-xl font-bold transition flex items-center gap-1.5 flex-shrink-0 ${
            subTab === 'advances'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          <Coins className="w-3.5 h-3.5" />
          <span>سجل التسبيقات ({advanceRecords.length})</span>
        </button>

        <button
          onClick={() => setSubTab('payments')}
          className={`px-3.5 py-2 rounded-xl font-bold transition flex items-center gap-1.5 flex-shrink-0 ${
            subTab === 'payments'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>دفعات الأجور ({wageRecords.length})</span>
        </button>

        <button
          onClick={() => setSubTab('overtime')}
          className={`px-3.5 py-2 rounded-xl font-bold transition flex items-center gap-1.5 flex-shrink-0 ${
            subTab === 'overtime'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-slate-700'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>الساعات الإضافية ({overtimeRecords.length})</span>
        </button>
      </div>

      {/* Search Input when in balances */}
      {subTab === 'balances' && (
        <div className="relative">
          <input
            type="text"
            placeholder="ابحث عن عامل لمراجعة رصيده..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white dark:bg-slate-800/90 border border-slate-300 dark:border-slate-700/80 rounded-2xl py-2 pr-9 pl-4 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 shadow-sm"
          />
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
        </div>
      )}

      {/* ================= TAB 1: WORKER BALANCES SUMMARY ================= */}
      {subTab === 'balances' && (
        <div className="space-y-2.5">
          {workerSummaries.length === 0 ? (
            <div className="text-center py-10 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500 dark:text-slate-400 text-xs">
              لا توجد بيانات مطابقة
            </div>
          ) : (
            workerSummaries.map(s => (
              <div
                key={s.worker.id}
                className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-md hover:border-slate-300 dark:hover:border-slate-600 transition"
              >
                {/* Worker Top info & balance */}
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3
                      onClick={() => onOpenWorkerDetail(s.worker.id)}
                      className="font-bold text-slate-900 dark:text-white text-sm hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                    >
                      {s.worker.name}
                    </h3>
                    <p className="text-xs text-amber-600 dark:text-amber-300 font-medium">{s.worker.jobTitle}</p>
                  </div>

                  <div className="text-left">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">صافي الرصيد المتبقي</span>
                    <span className={`text-base font-black font-mono ${
                      s.outstandingBalance > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {formatDZD(s.outstandingBalance)}
                    </span>
                  </div>
                </div>

                {/* Micro metrics breakdown */}
                <div className="grid grid-cols-4 gap-1.5 py-2 px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/50 text-center text-xs mb-2.5 font-mono">
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-sans">الأيام ({s.payableDays})</span>
                    <span className="text-slate-800 dark:text-slate-200 font-semibold">{formatDZD(s.dailyWagesEarned)}</span>
                  </div>

                  <div>
                    <span className="text-[10px] text-purple-600 dark:text-purple-300 block font-sans">إضافي ({s.overtimeHours}س)</span>
                    <span className="text-purple-700 dark:text-purple-300 font-semibold">{formatDZD(s.overtimePay)}</span>
                  </div>

                  <div>
                    <span className="text-[10px] text-amber-600 dark:text-amber-300 block font-sans">تسبيقات</span>
                    <span className="text-amber-700 dark:text-amber-300 font-semibold">{formatDZD(s.totalAdvances)}</span>
                  </div>

                  <div>
                    <span className="text-[10px] text-blue-600 dark:text-blue-300 block font-sans">دفعات</span>
                    <span className="text-blue-700 dark:text-blue-300 font-semibold">{formatDZD(s.totalPayments)}</span>
                  </div>
                </div>

                {/* Bottom Row Actions */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onOpenWorkerDetail(s.worker.id)}
                      className="text-xs text-slate-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 font-medium flex items-center gap-1"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                      <span>كشف الحساب</span>
                    </button>
                    {onEditWorkerWage && (
                      <button
                        onClick={() => onEditWorkerWage(s.worker)}
                        className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-700/60 hover:bg-amber-50 dark:hover:bg-amber-400/20 text-slate-700 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-300 border border-slate-200 dark:border-slate-600/50 hover:border-amber-400/40 text-[11px] font-semibold flex items-center gap-1 transition"
                        title="تعديل الأجر اليومي وسعر الساعة"
                      >
                        <Coins className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                        <span>تعديل الأجر</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => onOpenAddPayment('advance')}
                      className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 font-bold text-[11px] transition"
                    >
                      صرف تسبيق
                    </button>
                    <button
                      onClick={() => onOpenAddPayment('wage_payment')}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 font-bold text-[11px] transition"
                    >
                      تسديد أجر
                    </button>
                  </div>
                </div>

              </div>
            ))
          )}
        </div>
      )}

      {/* ================= TAB 2: ADVANCES LOG ================= */}
      {subTab === 'advances' && (
        <div className="space-y-2">
          {advanceRecords.length === 0 ? (
            <div className="text-center py-10 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500 dark:text-slate-400 text-xs">
              لا توجد تسبيقات مسجلة
            </div>
          ) : (
            advanceRecords.map(adv => {
              const worker = getWorker(adv.workerId);
              return (
                <div
                  key={adv.id}
                  className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-md flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                        {worker?.name || 'عامل'}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-400/20 font-semibold">
                        تسبيق
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{adv.date}</span>
                      <span>•</span>
                      <span>{getPaymentMethodLabel(adv.paymentMethod)}</span>
                      {adv.notes && (
                        <>
                          <span>•</span>
                          <span className="truncate">{adv.notes}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 font-mono">
                      {formatDZD(adv.amount)}
                    </span>
                    <button
                      onClick={() => openReceiptModal(adv)}
                      className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-white transition"
                      title="طباعة وصل تسليم نقدي"
                    >
                      <Receipt className="w-4 h-4" />
                    </button>
                    {onEditPayment && (
                      <button
                        onClick={() => onEditPayment(adv)}
                        className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-amber-50 dark:hover:bg-amber-500/20 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 transition"
                        title="تعديل بيانات التسبيق"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (window.confirm('هل أنت متأكد من حذف سجل التسبيق هذا؟')) {
                          deletePaymentRecord(adv.id);
                        }
                      }}
                      className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/40 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ================= TAB 3: WAGE PAYMENTS LOG ================= */}
      {subTab === 'payments' && (
        <div className="space-y-2">
          {wageRecords.length === 0 ? (
            <div className="text-center py-10 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500 dark:text-slate-400 text-xs">
              لا توجد دفعات أجر مسجلة
            </div>
          ) : (
            wageRecords.map(pay => {
              const worker = getWorker(pay.workerId);
              const isBonus = pay.type === 'bonus';
              return (
                <div
                  key={pay.id}
                  className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-md flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                        {worker?.name || 'عامل'}
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${
                        isBonus 
                          ? 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-400/20' 
                          : 'bg-blue-50 dark:bg-blue-400/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-400/20'
                      }`}>
                        {isBonus ? 'مكافأة' : 'دفعة أجر'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                      <span>{pay.date}</span>
                      <span>•</span>
                      <span>{getPaymentMethodLabel(pay.paymentMethod)}</span>
                      {pay.referenceNumber && <span>• {pay.referenceNumber}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-sm sm:text-base font-black text-blue-600 dark:text-blue-400 font-mono">
                      {formatDZD(pay.amount)}
                    </span>
                    <button
                      onClick={() => openReceiptModal(pay)}
                      className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-slate-200 dark:hover:bg-slate-700 text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-white transition"
                      title="طباعة وصل تسديد أجر"
                    >
                      <Receipt className="w-4 h-4" />
                    </button>
                    {onEditPayment && (
                      <button
                        onClick={() => onEditPayment(pay)}
                        className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-blue-50 dark:hover:bg-blue-500/20 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 transition"
                        title="تعديل بيانات الدفعة"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (window.confirm('هل أنت متأكد من حذف هذه الدفعة؟')) {
                          deletePaymentRecord(pay.id);
                        }
                      }}
                      className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/40 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ================= TAB 4: OVERTIME LOG ================= */}
      {subTab === 'overtime' && (
        <div className="space-y-2">
          {overtimeRecords.length === 0 ? (
            <div className="text-center py-10 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500 dark:text-slate-400 text-xs">
              لا توجد ساعات عمل إضافية مسجلة
            </div>
          ) : (
            overtimeRecords.map(ot => {
              const worker = getWorker(ot.workerId);
              return (
                <div
                  key={ot.id}
                  className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3.5 shadow-sm dark:shadow-md flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm truncate">
                        {worker?.name || 'عامل'}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-400/10 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-400/20 font-semibold font-mono">
                        {ot.hours} ساعة إضافية
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {ot.date} • {ot.hourlyRateSnapshot} د.ج/س • {ot.notes || 'عمل إضافي بالورشة'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-sm sm:text-base font-black text-purple-700 dark:text-purple-300 font-mono">
                      {formatDZD(ot.totalAmount)}
                    </span>
                    {onEditOvertime && (
                      <button
                        onClick={() => onEditOvertime(ot)}
                        className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/80 hover:bg-purple-50 dark:hover:bg-purple-500/20 text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 transition"
                        title="تعديل الساعات الإضافية"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (window.confirm('هل أنت متأكد من حذف هذا السجل؟')) {
                          deleteOvertimeRecord(ot.id);
                        }
                      }}
                      className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-700/40 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

    </div>
  );
};
