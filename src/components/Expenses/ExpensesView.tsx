import React, { useState, useMemo } from 'react';
import { 
  Receipt, 
  Plus, 
  Fuel, 
  Truck, 
  Wrench, 
  Layers, 
  Hammer, 
  Utensils, 
  MoreHorizontal, 
  Building2, 
  Trash2, 
  Calendar,
  Search,
  Edit3,
  Coins,
  TrendingUp,
  Tag
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ExpenseCategory, ExpenseRecord } from '../../types';
import { formatArabicDate, formatDZD, getTodayDateString } from '../../utils/formatters';
import { ExpenseModal } from './ExpenseModal';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

interface Props {
  onOpenAddExpense?: () => void;
}

const CATEGORIES: { id: ExpenseCategory | 'all'; label: string; icon: string }[] = [
  { id: 'all', label: 'الكل', icon: '📊' },
  { id: 'fuel', label: 'وقود ومحروقات', icon: '⛽' },
  { id: 'transport', label: 'نقل وتنقلات', icon: '🚚' },
  { id: 'equipment', label: 'معدات وعتاد', icon: '🚜' },
  { id: 'wages', label: 'أجور ومتفرقات', icon: '💰' },
  { id: 'maintenance', label: 'صيانة وإصلاحات', icon: '🔨' },
  { id: 'tools', label: 'أدوات وعِدد', icon: '🔧' },
  { id: 'materials', label: 'مواد بناء', icon: '🧱' },
  { id: 'meals', label: 'إطعام ووجبات', icon: '🥪' },
  { id: 'other', label: 'أخرى', icon: '📦' },
];

export const ExpensesView: React.FC<Props> = ({ onOpenAddExpense }) => {
  const { db, selectedWorksiteId, setSelectedWorksiteId, deleteExpenseRecord } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [expenseToEdit, setExpenseToEdit] = useState<ExpenseRecord | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<ExpenseRecord | null>(null);

  const todayStr = getTodayDateString();
  const currentMonthStr = todayStr.substring(0, 7); // YYYY-MM

  // Safe array guards
  const safeExpenses = db?.expenses || [];
  const safeWorksites = db?.worksites || [];

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    return safeExpenses
      .filter(e => {
        if (selectedWorksiteId !== 'all' && e.worksiteId !== selectedWorksiteId) return false;
        if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const matchName = (e.name || '').toLowerCase().includes(q);
          const matchNotes = (e.notes || '').toLowerCase().includes(q);
          const matchInvoice = (e.invoiceNumber || '').toLowerCase().includes(q);
          const matchPaidBy = (e.paidBy || '').toLowerCase().includes(q);
          if (!matchName && !matchNotes && !matchInvoice && !matchPaidBy) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [safeExpenses, selectedWorksiteId, categoryFilter, searchQuery]);

  // Overall totals calculation
  const { totalFilteredAmount, todayTotalAmount, currentMonthTotalAmount } = useMemo(() => {
    let total = 0;
    let todayTotal = 0;
    let monthTotal = 0;

    for (const e of safeExpenses) {
      if (selectedWorksiteId !== 'all' && e.worksiteId !== selectedWorksiteId) continue;
      const amt = e.amount || 0;
      
      if (e.date === todayStr) {
        todayTotal += amt;
      }
      if (e.date && e.date.startsWith(currentMonthStr)) {
        monthTotal += amt;
      }
    }

    for (const e of filteredExpenses) {
      total += (e.amount || 0);
    }

    return {
      totalFilteredAmount: total,
      todayTotalAmount: todayTotal,
      currentMonthTotalAmount: monthTotal,
    };
  }, [safeExpenses, filteredExpenses, selectedWorksiteId, todayStr, currentMonthStr]);

  // Breakdown by category
  const categoryBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of safeExpenses) {
      if (selectedWorksiteId !== 'all' && e.worksiteId !== selectedWorksiteId) continue;
      map[e.category] = (map[e.category] || 0) + (e.amount || 0);
    }
    return map;
  }, [safeExpenses, selectedWorksiteId]);

  const getWorksiteName = (id: string) => {
    const ws = safeWorksites.find(w => w.id === id);
    return ws ? ws.name : '';
  };

  const getCategoryInfo = (category: ExpenseCategory) => {
    const found = CATEGORIES.find(c => c.id === category);
    return found ? { label: found.label, icon: found.icon } : { label: 'مصروف', icon: '🧾' };
  };

  const handleOpenAdd = () => {
    if (onOpenAddExpense) {
      onOpenAddExpense();
    } else {
      setExpenseToEdit(null);
      setIsAddModalOpen(true);
    }
  };

  const handleEdit = (exp: ExpenseRecord) => {
    setExpenseToEdit(exp);
    setIsAddModalOpen(true);
  };

  return (
    <div className="space-y-4 pb-24 animate-in fade-in duration-300" dir="rtl">
      
      {/* Top Header Card */}
      <div className="bg-white dark:bg-gradient-to-l dark:from-slate-900 dark:via-slate-800 dark:to-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-3xl p-4 sm:p-5 shadow-sm dark:shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-500 via-rose-600 to-rose-700 text-white flex items-center justify-center shadow-lg shadow-rose-600/25 font-black flex-shrink-0">
              <Receipt className="w-6 h-6 stroke-[2.3]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">تنظيم وإدارة المصاريف</h1>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 font-mono">
                  {safeExpenses.length} مصروف
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                تتبع مشتريات الوقود، النقل، المعدات، الصيانة والأجور بالدينار الجزائري
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="self-start sm:self-auto flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white font-black text-xs shadow-lg shadow-rose-600/25 active:scale-95 transition flex-shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>تسجيل مصروف جديد 💰</span>
          </button>
        </div>

        {/* Search & Worksite Filters Bar */}
        <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-700/60 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          
          {/* Search Box */}
          <div className="relative sm:col-span-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المصروف، الملاحظات، أو الفاتورة..."
              className="w-full bg-slate-50 dark:bg-slate-950/80 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:border-rose-500 dark:focus:border-rose-400 focus:ring-1 focus:ring-rose-400/20 rounded-2xl pr-9 pl-3.5 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
            />
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-bold"
              >
                مسح
              </button>
            )}
          </div>

          {/* Worksite Filter */}
          <div className="relative">
            <select
              value={selectedWorksiteId}
              onChange={(e) => setSelectedWorksiteId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950/80 border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 focus:border-rose-500 dark:focus:border-rose-400 rounded-2xl px-3 py-2 text-xs text-slate-700 dark:text-slate-300 focus:outline-none transition cursor-pointer truncate"
              title="تصفية حسب الورشة"
            >
              <option value="all" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">كل الورشات ({safeWorksites.length})</option>
              {safeWorksites.map(ws => (
                <option key={ws.id} value={ws.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  ورشة: {ws.name}
                </option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {/* Daily & Monthly Totals Calculation Banner Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        
        {/* Today Total */}
        <div className="p-4 rounded-3xl bg-rose-50/70 dark:bg-gradient-to-r dark:from-rose-950/50 dark:via-slate-900 dark:to-slate-900 border border-rose-200 dark:border-rose-500/40 shadow-sm dark:shadow-xl">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>مصاريف اليوم ({todayStr})</span>
            </span>
            <span className="text-[10px] bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 px-2 py-0.5 rounded-full font-bold">
              اليومي
            </span>
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 font-mono my-1 tracking-tight">
            {formatDZD(todayTotalAmount)}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            مجموع مصاريف الورشة المسجلة بتاريخ اليوم
          </p>
        </div>

        {/* Current Month Total */}
        <div className="p-4 rounded-3xl bg-amber-50/70 dark:bg-gradient-to-r dark:from-amber-950/50 dark:via-slate-900 dark:to-slate-900 border border-amber-200 dark:border-amber-500/40 shadow-sm dark:shadow-xl">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>إجمالي مصاريف هذا الشهر ({currentMonthStr})</span>
            </span>
            <span className="text-[10px] bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-full font-bold">
              الشهري
            </span>
          </div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 font-mono my-1 tracking-tight">
            {formatDZD(currentMonthTotalAmount)}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            المصاريف التراكمية لشهر العمل الحالي
          </p>
        </div>

        {/* Total of Filtered List */}
        <div className="p-4 rounded-3xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 shadow-sm dark:shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>مجموع المعروض في السجل</span>
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono font-bold">
              {filteredExpenses.length} فاتورة
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono my-1 tracking-tight">
            {formatDZD(totalFilteredAmount)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            حسب التصنيف والورشة المحددة حالياً
          </p>
        </div>

      </div>

      {/* Category Pills Filter */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
        {CATEGORIES.map(cat => {
          const isSelected = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-2 rounded-2xl font-bold transition flex items-center gap-1.5 flex-shrink-0 active:scale-95 ${
                isSelected
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20 font-black'
                  : 'bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/70'
              }`}
            >
              <span>{cat.icon}</span>
              <span>{cat.label}</span>
              {cat.id !== 'all' && categoryBreakdown[cat.id] ? (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  isSelected ? 'bg-rose-900/50 dark:bg-slate-950 text-rose-100 dark:text-rose-300' : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                }`}>
                  {formatDZD(categoryBreakdown[cat.id])}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Expenses Log List */}
      {filteredExpenses.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-3xl bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm dark:shadow-none">
          <div className="w-16 h-16 rounded-3xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-rose-500 dark:text-rose-400 flex items-center justify-center mx-auto">
            <Receipt className="w-8 h-8 stroke-[1.8]" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">لا توجد مصاريف مسجلة بهذا التصنيف</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 leading-relaxed">
              {searchQuery ? 'لم يتم العثور على أي مصروف يطابق البحث.' : 'سجل مشتريات الوقود، كراء الآليات، أو مصاريف الصيانة لحساب تكلفة الورشة بدقة.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md transition active:scale-95"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>تسجيل مصروف جديد</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredExpenses.map(exp => {
            const catInfo = getCategoryInfo(exp.category);
            const worksiteName = getWorksiteName(exp.worksiteId);

            return (
              <div
                key={exp.id}
                className="bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 rounded-3xl p-4 shadow-sm dark:shadow-md transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
              >
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-lg flex-shrink-0 shadow-inner">
                    {catInfo.icon}
                  </div>
                  
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-300 transition">
                        {exp.name || catInfo.label}
                      </h3>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/20">
                        {catInfo.label}
                      </span>
                    </div>

                    {exp.notes && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 line-clamp-1 leading-snug">
                        {exp.notes}
                      </p>
                    )}

                    <div className="flex items-center gap-2.5 text-[10px] text-slate-500 dark:text-slate-400 mt-1 flex-wrap font-mono">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                        <span>{exp.date}</span>
                      </span>
                      {worksiteName && (
                        <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400">
                          <Building2 className="w-3 h-3" />
                          <span>{worksiteName}</span>
                        </span>
                      )}
                      {exp.paidBy && <span>• المسدد: <strong className="text-slate-700 dark:text-slate-300">{exp.paidBy}</strong></span>}
                      {exp.invoiceNumber && <span>• وصل: <strong className="text-slate-700 dark:text-slate-300">{exp.invoiceNumber}</strong></span>}
                    </div>
                  </div>
                </div>

                {/* Amount & Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-slate-700/50 flex-shrink-0">
                  <span className="font-mono font-black text-base sm:text-lg text-rose-600 dark:text-rose-400">
                    {formatDZD(exp.amount)}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEdit(exp)}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                      title="تعديل المصروف"
                      aria-label="تعديل المصروف"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpenseToDelete(exp)}
                      className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-700/60 dark:hover:bg-rose-500/20 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                      title="حذف المصروف"
                      aria-label="حذف المصروف"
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

      {/* Expense Modal (Add/Edit) */}
      <ExpenseModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setExpenseToEdit(null);
        }}
        preselectedWorksiteId={selectedWorksiteId !== 'all' ? selectedWorksiteId : undefined}
        expenseToEdit={expenseToEdit}
      />

      {/* Confirmation Modal for Expense Deletion */}
      <ConfirmDeleteModal
        isOpen={!!expenseToDelete}
        title="تأكيد حذف المصروف"
        message="هل أنت متأكد من رغبتك في حذف هذا المصروف؟ سيتم إزالته نهائياً وخصم قيمته من إجمالي مصاريف الورشة وتحديث كافة الحسابات والتقارير."
        itemDetails={
          expenseToDelete
            ? `${expenseToDelete.name || getCategoryInfo(expenseToDelete.category).label} - ${formatDZD(expenseToDelete.amount)} (${expenseToDelete.date})`
            : undefined
        }
        confirmLabel="نعم، حذف المصروف"
        cancelLabel="إلغاء"
        onConfirm={() => {
          if (expenseToDelete) {
            deleteExpenseRecord(expenseToDelete.id);
            setExpenseToDelete(null);
          }
        }}
        onClose={() => setExpenseToDelete(null)}
      />

    </div>
  );
};
