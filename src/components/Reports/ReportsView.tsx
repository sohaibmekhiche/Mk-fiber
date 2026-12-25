import React, { useState, useMemo } from 'react';
import { 
  FileSpreadsheet, 
  Printer, 
  Calendar, 
  Building2, 
  User, 
  Download, 
  Scale, 
  Coins, 
  Clock, 
  CreditCard, 
  Receipt,
  FileText
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { calculateWorkerSummary, isDateInRange } from '../../utils/calculations';
import { formatArabicDate, formatDZD } from '../../utils/formatters';
import { exportToCSV } from '../../utils/storage';

export const ReportsView: React.FC = () => {
  const { db, selectedWorksiteId } = useApp();

  const [filterWorksite, setFilterWorksite] = useState<string>(selectedWorksiteId);
  const [filterWorker, setFilterWorker] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<'all' | 'this_month' | 'custom'>('this_month');
  
  // Custom date range
  const now = new Date();
  const firstDayOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const [startDate, setStartDate] = useState(firstDayOfMonth);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);

  const effectiveDateRange = useMemo(() => {
    if (datePreset === 'all') return undefined;
    return { startDate, endDate };
  }, [datePreset, startDate, endDate]);

  // Target workers
  const targetWorkers = useMemo(() => {
    return db.workers.filter(w => {
      if (filterWorker !== 'all' && w.id !== filterWorker) return false;
      if (filterWorksite !== 'all' && w.assignedWorksiteId && w.assignedWorksiteId !== filterWorksite) return false;
      return true;
    });
  }, [db.workers, filterWorker, filterWorksite]);

  // Summaries per worker
  const summaries = useMemo(() => {
    return targetWorkers.map(w => 
      calculateWorkerSummary(w, db.attendance, db.overtime, db.payments, filterWorksite, effectiveDateRange)
    );
  }, [targetWorkers, db.attendance, db.overtime, db.payments, filterWorksite, effectiveDateRange]);

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    return db.expenses.filter(e => {
      if (filterWorksite !== 'all' && e.worksiteId !== filterWorksite) return false;
      if (!isDateInRange(e.date, effectiveDateRange)) return false;
      return true;
    });
  }, [db.expenses, filterWorksite, effectiveDateRange]);

  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

  // Overall totals
  const overallTotals = useMemo(() => {
    let days = 0;
    let wages = 0;
    let otHours = 0;
    let otPay = 0;
    let gross = 0;
    let advances = 0;
    let payments = 0;
    let outstanding = 0;

    for (const s of summaries) {
      days += s.payableDays;
      wages += s.dailyWagesEarned;
      otHours += s.overtimeHours;
      otPay += s.overtimePay;
      gross += s.totalGrossEarnings;
      advances += s.totalAdvances;
      payments += s.totalPayments;
      outstanding += s.outstandingBalance;
    }

    return { days, wages, otHours, otPay, gross, advances, payments, outstanding };
  }, [summaries]);

  // Handle CSV Export
  const handleExportCSV = () => {
    const headers = [
      'اسم العامل',
      'المسمى المهني',
      'الأجر اليومي (د.ج)',
      'أيام العمل المحتسبة',
      'مستحقات اليوميات (د.ج)',
      'ساعات العمل الإضافية',
      'مستحقات الإضافي (د.ج)',
      'المكافآت (د.ج)',
      'إجمالي المكتسبات (د.ج)',
      'التسبيقات المسحوبة (د.ج)',
      'الدفعات المسددة (د.ج)',
      'صافي الرصيد المتبقي (د.ج)',
    ];

    const rows = summaries.map(s => [
      s.worker.name,
      s.worker.jobTitle,
      s.worker.dailyWage,
      s.payableDays,
      s.dailyWagesEarned,
      s.overtimeHours,
      s.overtimePay,
      s.bonuses,
      s.totalGrossEarnings,
      s.totalAdvances,
      s.totalPayments,
      s.outstandingBalance,
    ]);

    // Add totals row
    rows.push([
      'المجموع الإجمالي',
      '',
      '',
      overallTotals.days,
      overallTotals.wages,
      overallTotals.otHours,
      overallTotals.otPay,
      '',
      overallTotals.gross,
      overallTotals.advances,
      overallTotals.payments,
      overallTotals.outstanding,
    ]);

    const filename = `تقرير_أجور_MKFIBER_${new Date().toISOString().split('T')[0]}`;
    exportToCSV(filename, headers, rows);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4 pb-20 animate-in fade-in duration-300">
      
      {/* Top Filter Bar (No-print) */}
      <div className="no-print bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 shadow-sm dark:shadow-xl space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <span>كشوفات الحساب والتقارير المالية</span>
          </h2>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition active:scale-95 shadow-md shadow-emerald-600/20"
              title="تصدير إلى ملف إكسل CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير Excel</span>
            </button>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition active:scale-95 shadow-md shadow-amber-500/20"
              title="طباعة التقرير"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>طباعة</span>
            </button>
          </div>
        </div>

        {/* Filter controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-1">
          {/* Worksite */}
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">الورشة</label>
            <select
              value={filterWorksite}
              onChange={e => setFilterWorksite(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
            >
              <option value="all">🏢 جميع الورشات</option>
              {db.worksites.map(ws => (
                <option key={ws.id} value={ws.id}>{ws.name}</option>
              ))}
            </select>
          </div>

          {/* Worker */}
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">العامل</label>
            <select
              value={filterWorker}
              onChange={e => setFilterWorker(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
            >
              <option value="all">👥 جميع العمال</option>
              {db.workers.map(w => (
                <option key={w.id} value={w.id}>{w.name} ({w.jobTitle})</option>
              ))}
            </select>
          </div>

          {/* Date Preset */}
          <div>
            <label className="block text-slate-500 dark:text-slate-400 mb-1">الفترة الزمنية</label>
            <div className="grid grid-cols-2 gap-1">
              <input
                type="date"
                value={startDate}
                onChange={e => {
                  setStartDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none font-mono"
              />
              <input
                type="date"
                value={endDate}
                onChange={e => {
                  setEndDate(e.target.value);
                  setDatePreset('custom');
                }}
                className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-900 dark:text-white focus:outline-none font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      {/* PRINTABLE REPORT SHEET CONTAINER */}
      <div className="print-container bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-md dark:shadow-2xl">
        
        {/* Printable Letterhead */}
        <div className="border-b-2 border-slate-200 dark:border-slate-800 pb-4 mb-4 flex items-start justify-between">
          <div>
            <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-mono">
              MK<span className="text-amber-500 dark:text-amber-400">FIBER</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">كشف الحساب الإجمالي لأجور العمال ومصاريف الورشات</p>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              الفترة: من <strong className="text-slate-800 dark:text-slate-200">{startDate}</strong> إلى <strong className="text-slate-800 dark:text-slate-200">{endDate}</strong>
            </div>
          </div>

          <div className="text-left text-xs text-slate-500 dark:text-slate-400">
            <div>تاريخ الإصدار: <span className="font-mono text-slate-700 dark:text-slate-300">{new Date().toISOString().split('T')[0]}</span></div>
            <div>الورشة: <span className="text-amber-600 dark:text-amber-400 font-semibold">{filterWorksite === 'all' ? 'كافة الورشات' : db.worksites.find(w => w.id === filterWorksite)?.name}</span></div>
          </div>
        </div>

        {/* Aggregate KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 text-center">
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-500/30">
            <span className="text-[10px] text-amber-800 dark:text-amber-300 block">صافي الرصيد المتبقي (البواقي)</span>
            <span className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono block mt-0.5">{formatDZD(overallTotals.outstanding)}</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">مجموع المكتسبات (Gross)</span>
            <span className="text-lg font-bold text-slate-900 dark:text-white font-mono block mt-0.5">{formatDZD(overallTotals.gross)}</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">التسبيقات والدفعات</span>
            <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 font-mono block mt-0.5">{formatDZD(overallTotals.advances + overallTotals.payments)}</span>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
            <span className="text-[10px] text-rose-600 dark:text-rose-300 block">مصاريف الورشة بالفترة</span>
            <span className="text-lg font-bold text-rose-600 dark:text-rose-400 font-mono block mt-0.5">{formatDZD(totalExpenses)}</span>
          </div>
        </div>

        {/* Detailed Table */}
        <div className="overflow-x-auto -mx-2 sm:mx-0">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                <th className="py-2.5 px-3 font-semibold">العامل والتخصص</th>
                <th className="py-2.5 px-2 font-semibold text-center">الأيام</th>
                <th className="py-2.5 px-2 font-semibold text-center">اليوميات</th>
                <th className="py-2.5 px-2 font-semibold text-center">الإضافي</th>
                <th className="py-2.5 px-2 font-semibold text-center">المكتسبات</th>
                <th className="py-2.5 px-2 font-semibold text-center text-amber-700 dark:text-amber-300">التسبيقات</th>
                <th className="py-2.5 px-2 font-semibold text-center text-blue-700 dark:text-blue-300">الدفعات</th>
                <th className="py-2.5 px-3 font-semibold text-left text-amber-700 dark:text-amber-400">الباقي (الصافي)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {summaries.map(s => (
                <tr key={s.worker.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900 dark:text-white">{s.worker.name}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">{s.worker.jobTitle}</div>
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700 dark:text-slate-200">{s.payableDays}</td>
                  <td className="py-2.5 px-2 text-center font-mono text-slate-700 dark:text-slate-200">{formatDZD(s.dailyWagesEarned)}</td>
                  <td className="py-2.5 px-2 text-center font-mono text-purple-600 dark:text-purple-300">
                    {s.overtimeHours > 0 ? `${s.overtimeHours}س (${formatDZD(s.overtimePay)})` : '-'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800 dark:text-slate-200">
                    {formatDZD(s.totalGrossEarnings)}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-amber-700 dark:text-amber-300">
                    {s.totalAdvances > 0 ? formatDZD(s.totalAdvances) : '-'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-blue-600 dark:text-blue-300">
                    {s.totalPayments > 0 ? formatDZD(s.totalPayments) : '-'}
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono font-black text-amber-600 dark:text-amber-400">
                    {formatDZD(s.outstandingBalance)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 dark:bg-slate-800/90 font-black text-slate-900 dark:text-white border-t-2 border-slate-300 dark:border-slate-700">
                <td className="py-3 px-3">الإجمالي العام</td>
                <td className="py-3 px-2 text-center font-mono">{overallTotals.days}</td>
                <td className="py-3 px-2 text-center font-mono">{formatDZD(overallTotals.wages)}</td>
                <td className="py-3 px-2 text-center font-mono text-purple-700 dark:text-purple-300">{formatDZD(overallTotals.otPay)}</td>
                <td className="py-3 px-2 text-center font-mono text-amber-700 dark:text-amber-300">{formatDZD(overallTotals.gross)}</td>
                <td className="py-3 px-2 text-center font-mono text-amber-700 dark:text-amber-400">{formatDZD(overallTotals.advances)}</td>
                <td className="py-3 px-2 text-center font-mono text-blue-700 dark:text-blue-400">{formatDZD(overallTotals.payments)}</td>
                <td className="py-3 px-3 text-left font-mono text-amber-700 dark:text-amber-400 text-sm">
                  {formatDZD(overallTotals.outstanding)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Expenses statement table */}
        {filteredExpenses.length > 0 && (
          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-rose-500 dark:text-rose-400" />
              <span>مصاريف الورشة خلال الفترة المحدد ({filteredExpenses.length} بنود)</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-2">التاريخ</th>
                    <th className="py-2 px-2">التصنيف</th>
                    <th className="py-2 px-2">البيان</th>
                    <th className="py-2 px-2">المسؤول</th>
                    <th className="py-2 px-2 text-left">المبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredExpenses.map(e => (
                    <tr key={e.id}>
                      <td className="py-2 px-2 font-mono text-slate-700 dark:text-slate-300">{e.date}</td>
                      <td className="py-2 px-2 text-rose-600 dark:text-rose-300">{e.category}</td>
                      <td className="py-2 px-2 text-slate-700 dark:text-slate-300">{e.notes || '-'}</td>
                      <td className="py-2 px-2 text-slate-500 dark:text-slate-400">{e.paidBy || '-'}</td>
                      <td className="py-2 px-2 text-left font-mono font-bold text-rose-600 dark:text-rose-400">{formatDZD(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Document Footer with Signatures */}
        <div className="print-only mt-10 pt-6 border-t-2 border-slate-400 grid grid-cols-2 gap-8 text-center text-xs">
          <div>
            <span className="font-bold text-slate-900 block mb-12">المشرف المالي / المحاسب</span>
            <div className="border-b border-slate-400 w-40 mx-auto"></div>
          </div>
          <div>
            <span className="font-bold text-slate-900 block mb-12">مصادقة إدارة MKFIBER</span>
            <div className="border-b border-slate-400 w-40 mx-auto"></div>
          </div>
        </div>

      </div>

    </div>
  );
};
