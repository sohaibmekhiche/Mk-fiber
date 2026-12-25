import React, { useState, useEffect } from 'react';
import { X, Receipt, Building2, Calendar, User, FileText, Coins, Tag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ExpenseCategory, ExpenseRecord } from '../../types';
import { getTodayDateString } from '../../utils/formatters';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  preselectedWorksiteId?: string;
  expenseToEdit?: ExpenseRecord | null;
}

const CATEGORIES: { id: ExpenseCategory; label: string; icon: string }[] = [
  { id: 'fuel', label: 'وقود ومحروقات', icon: '⛽' },
  { id: 'transport', label: 'نقل وتنقلات', icon: '🚚' },
  { id: 'equipment', label: 'معدات وعتاد', icon: '🚜' },
  { id: 'wages', label: 'أجور ومتفرقات', icon: '💰' },
  { id: 'maintenance', label: 'صيانة وإصلاحات', icon: '🔨' },
  { id: 'tools', label: 'أدوات وعِدد عمل', icon: '🔧' },
  { id: 'materials', label: 'مواد بناء وتوصيلات', icon: '🧱' },
  { id: 'meals', label: 'إطعام ووجبات', icon: '🥪' },
  { id: 'other', label: 'مصاريف أخرى', icon: '📦' },
];

export const ExpenseModal: React.FC<Props> = ({
  isOpen,
  onClose,
  preselectedWorksiteId,
  expenseToEdit,
}) => {
  const { db, selectedWorksiteId, addExpenseRecord, updateExpenseRecord } = useApp();

  const [name, setName] = useState('');
  const [worksiteId, setWorksiteId] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [category, setCategory] = useState<ExpenseCategory>('fuel');
  const [amount, setAmount] = useState<number | string>(3500);
  const [paidBy, setPaidBy] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  // Sync state when opening in edit or create mode
  useEffect(() => {
    if (expenseToEdit) {
      setName(expenseToEdit.name || '');
      setWorksiteId(expenseToEdit.worksiteId || db.worksites[0]?.id || '');
      setDate(expenseToEdit.date || getTodayDateString());
      setCategory(expenseToEdit.category || 'fuel');
      setAmount(expenseToEdit.amount || '');
      setPaidBy(expenseToEdit.paidBy || '');
      setInvoiceNumber(expenseToEdit.invoiceNumber || '');
      setNotes(expenseToEdit.notes || '');
    } else {
      setName('');
      setWorksiteId(preselectedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : db.worksites[0]?.id || ''));
      setDate(getTodayDateString());
      setCategory('fuel');
      setAmount(3500);
      setPaidBy('');
      setInvoiceNumber('');
      setNotes('');
    }
    setError('');
  }, [isOpen, expenseToEdit, preselectedWorksiteId, selectedWorksiteId, db.worksites]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    if (!cleanName) {
      setError('يرجى إدخال اسم المصروف أو بيانه (مثال: شراء مازوت، كراء شاحنة...)');
      return;
    }

    if (!worksiteId) {
      setError('يرجى تحديد الورشة المعنية');
      return;
    }

    const numericAmount = Number(amount);
    if (!amount || isNaN(numericAmount) || numericAmount <= 0) {
      setError('يرجى تحديد مبلغ صحيح أكبر من 0 د.ج');
      return;
    }

    if (expenseToEdit) {
      updateExpenseRecord(expenseToEdit.id, {
        name: cleanName,
        worksiteId,
        date,
        category,
        amount: numericAmount,
        paidBy: paidBy.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } else {
      addExpenseRecord({
        name: cleanName,
        worksiteId,
        date,
        category,
        amount: numericAmount,
        paidBy: paidBy.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    }

    onClose();
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex sm:items-center items-start justify-center p-3 pt-6 sm:pt-4 pb-20 sm:pb-6 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto"
      dir="rtl"
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-3xl shadow-2xl p-5 sm:p-6 my-auto text-right animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
            <Receipt className="w-6 h-6 stroke-[2.3]" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {expenseToEdit ? 'تعديل المصروف' : 'تسجيل مصروف ورشة جديد'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">وقود، نقل، معدات، أجور، صيانة بالدينار الجزائري (د.ج)</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          
          {/* Expense Name */}
          <div className="space-y-1">
            <label className="block text-slate-700 dark:text-slate-300 font-bold">
              اسم وبيان المصروف <span className="text-rose-500 dark:text-rose-400">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: شراء 50 لتر مازوت للمولد، صيانة ضاغط الهواء، نقل عتاد..."
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700 focus:border-rose-500 dark:focus:border-rose-400 focus:ring-1 focus:ring-rose-500/20 dark:focus:ring-rose-400/20 rounded-2xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none transition"
            />
          </div>

          {/* Amount in DZD */}
          <div className="space-y-1">
            <label className="block text-slate-700 dark:text-slate-300 font-bold">
              قيمة المصروف (د.ج) <span className="text-rose-500 dark:text-rose-400">*</span>
            </label>
            <input
              type="number"
              inputMode="decimal"
              min="0.01"
              step="any"
              required
              placeholder="0.00"
              value={amount}
              onFocus={e => e.target.select()}
              onChange={e => {
                const val = e.target.value;
                setAmount(val === '' ? '' : Number(val));
              }}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 focus:border-rose-500 dark:focus:border-rose-400 rounded-2xl px-3.5 py-2.5 text-slate-900 dark:text-white font-mono font-black text-center text-lg focus:outline-none"
            />
            {/* Quick chips */}
            <div className="flex gap-1.5 mt-2 overflow-x-auto pb-0.5">
              {[500, 1000, 2000, 3500, 5000, 10000, 20000].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(val)}
                  className={`px-2.5 py-1 rounded-xl border text-[10px] font-mono font-semibold flex-shrink-0 transition active:scale-95 ${
                    Number(amount) === val
                      ? 'bg-rose-500/15 dark:bg-rose-400/20 text-rose-700 dark:text-rose-300 border-rose-500/40 dark:border-rose-400/40 font-bold'
                      : 'bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {val.toLocaleString()} د.ج
                </button>
              ))}
            </div>
          </div>

          {/* Category Select */}
          <div className="space-y-1.5">
            <label className="block text-slate-700 dark:text-slate-300 font-bold">
              تصنيف المصروف <span className="text-rose-500 dark:text-rose-400">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`p-2.5 rounded-2xl text-right transition border text-xs flex items-center justify-between ${
                    category === cat.id
                      ? 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40 dark:border-rose-500/50 font-bold shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span>{cat.icon}</span>
                    <span className="truncate">{cat.label}</span>
                  </span>
                  {category === cat.id && <span className="w-2 h-2 rounded-full bg-rose-500 dark:bg-rose-400 flex-shrink-0"></span>}
                </button>
              ))}
            </div>
          </div>

          {/* Worksite & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                الورشة المعنية <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <select
                value={worksiteId}
                onChange={e => setWorksiteId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 dark:focus:border-rose-400 text-xs cursor-pointer"
                required
              >
                {db.worksites.map(ws => (
                  <option key={ws.id} value={ws.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                    {ws.name} ({ws.location})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                تاريخ الصرف <span className="text-rose-500 dark:text-rose-400">*</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-rose-500 dark:focus:border-rose-400 text-xs font-mono"
              />
            </div>
          </div>

          {/* Paid by & Invoice */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                المسؤول عن الدفع / المشتري
              </label>
              <input
                type="text"
                placeholder="مثال: صهيب، سائق الشاحنة..."
                value={paidBy}
                onChange={e => setPaidBy(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-rose-500 dark:focus:border-rose-400 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-slate-700 dark:text-slate-300 font-bold">
                رقم الفاتورة / الوصل
              </label>
              <input
                type="text"
                placeholder="مثال: BON-1092"
                value={invoiceNumber}
                onChange={e => setInvoiceNumber(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 font-mono focus:outline-none focus:border-rose-500 dark:focus:border-rose-400 text-xs"
              />
            </div>
          </div>

          {/* Notes / Details */}
          <div className="space-y-1">
            <label className="block text-slate-700 dark:text-slate-300 font-bold">
              ملاحظات وتفاصيل إضافية
            </label>
            <textarea
              rows={2}
              placeholder="أي تفاصيل تخص المحطة، المحل، أو سبب الشراء..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:border-rose-500 dark:focus:border-rose-400 text-xs resize-none"
            />
          </div>

          {/* Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition font-medium text-xs"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white font-bold shadow-lg shadow-rose-600/20 active:scale-95 transition text-xs"
            >
              {expenseToEdit ? 'حفظ التعديلات' : 'تسجيل المصروف في السحابة'}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};
