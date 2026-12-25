import React, { useState, useEffect } from 'react';
import { X, Coins, CreditCard, Gift, User, Calendar, Building2, Check, FileCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { PaymentMethod, PaymentRecord, PaymentType } from '../../types';
import { calculateWorkerSummary } from '../../utils/calculations';
import { formatDZD, getTodayDateString } from '../../utils/formatters';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  preselectedWorkerId?: string;
  defaultType?: PaymentType;
  paymentToEdit?: PaymentRecord | null;
}

export const PaymentModal: React.FC<Props> = ({
  isOpen,
  onClose,
  preselectedWorkerId,
  defaultType = 'advance',
  paymentToEdit,
}) => {
  const { db, addPaymentRecord, updatePaymentRecord, openReceiptModal, selectedWorksiteId } = useApp();

  const [workerId, setWorkerId] = useState(preselectedWorkerId || '');
  const [type, setType] = useState<PaymentType>(defaultType);
  const [amount, setAmount] = useState<number | string>(3000);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(getTodayDateString());
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [printReceiptAfterSave, setPrintReceiptAfterSave] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (paymentToEdit) {
      setWorkerId(paymentToEdit.workerId);
      setType(paymentToEdit.type);
      setAmount(paymentToEdit.amount);
      setPaymentMethod(paymentToEdit.paymentMethod);
      setDate(paymentToEdit.date);
      setReferenceNumber(paymentToEdit.referenceNumber || '');
      setNotes(paymentToEdit.notes || '');
      setPrintReceiptAfterSave(false);
    } else {
      if (preselectedWorkerId) {
        setWorkerId(preselectedWorkerId);
      } else if (db.workers.length > 0 && !workerId) {
        const activeWorker = db.workers.find(w => w.status === 'active') || db.workers[0];
        if (activeWorker) setWorkerId(activeWorker.id);
      }
      setType(defaultType);
      setAmount(3000);
      setPaymentMethod('cash');
      setDate(getTodayDateString());
      setReferenceNumber(`REC-${Date.now().toString().slice(-6)}`);
      setNotes('');
      setPrintReceiptAfterSave(true);
    }
    setError('');
  }, [paymentToEdit, preselectedWorkerId, defaultType, isOpen, db.workers]);

  if (!isOpen) return null;

  const selectedWorker = db.workers.find(w => w.id === workerId);
  const workerSummary = selectedWorker 
    ? calculateWorkerSummary(selectedWorker, db.attendance, db.overtime, db.payments)
    : null;

  const currentOutstanding = workerSummary ? workerSummary.outstandingBalance : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerId) {
      setError('يرجى اختيار العامل المستلم');
      return;
    }
    const numericAmount = Number(amount);
    if (!amount || isNaN(numericAmount) || numericAmount <= 0) {
      setError('يرجى إدخال مبلغ صحيح أكبر من 0 د.ج');
      return;
    }

    if (paymentToEdit) {
      const updatedRecord: PaymentRecord = {
        ...paymentToEdit,
        workerId,
        worksiteId: selectedWorker?.assignedWorksiteId || paymentToEdit.worksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : undefined),
        date,
        type,
        amount: numericAmount,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      };

      updatePaymentRecord(paymentToEdit.id, {
        workerId,
        worksiteId: updatedRecord.worksiteId,
        date,
        type,
        amount: numericAmount,
        paymentMethod,
        referenceNumber: updatedRecord.referenceNumber,
        notes: updatedRecord.notes,
      });

      onClose();

      if (printReceiptAfterSave) {
        openReceiptModal(updatedRecord);
      }
      return;
    }

    const newRecord = addPaymentRecord({
      workerId,
      worksiteId: selectedWorker?.assignedWorksiteId || (selectedWorksiteId !== 'all' ? selectedWorksiteId : undefined),
      date,
      type,
      amount: numericAmount,
      paymentMethod,
      referenceNumber: referenceNumber.trim() || undefined,
      notes: notes.trim() || undefined,
    });

    onClose();

    if (printReceiptAfterSave) {
      openReceiptModal(newRecord);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex sm:items-center items-start justify-center p-3 pt-6 sm:pt-4 pb-20 sm:pb-6 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div 
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl p-5 my-auto text-right"
        dir="rtl"
      >
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-4">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
            type === 'advance' ? 'bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400' :
            type === 'wage_payment' ? 'bg-blue-500/15 border border-blue-500/30 text-blue-600 dark:text-blue-400' :
            'bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
          }`}>
            {type === 'advance' ? <Coins className="w-5 h-5" /> : 
             type === 'wage_payment' ? <CreditCard className="w-5 h-5" /> : 
             <Gift className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {paymentToEdit ? (
                type === 'advance' ? 'تعديل بيانات التسبيق' :
                type === 'wage_payment' ? 'تعديل دفعة الأجر' :
                'تعديل سجل المكافأة'
              ) : (
                type === 'advance' ? 'صرف تسبيق (سلفة)' : 
                type === 'wage_payment' ? 'تسديد دفعة أجر' : 
                'منح مكافأة للعامل'
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {paymentToEdit ? 'تعديل المبلغ أو التاريخ أو طريقة الدفع وحفظ التحديثات' : 'تسجيل الدفعة وتوليد وصل استلام فوري'}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 text-xs">
          
          {/* Transaction Type Selector */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              نوع المعاملة المالية *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setType('advance')}
                className={`py-2 px-1 rounded-xl text-xs font-bold transition flex flex-col items-center gap-1 ${
                  type === 'advance'
                    ? 'bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-500/20'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Coins className="w-4 h-4" />
                <span>تسبيق (سلفة)</span>
              </button>

              <button
                type="button"
                onClick={() => setType('wage_payment')}
                className={`py-2 px-1 rounded-xl text-xs font-bold transition flex flex-col items-center gap-1 ${
                  type === 'wage_payment'
                    ? 'bg-blue-500 text-white font-black shadow-md shadow-blue-500/20'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>دفعة أجر</span>
              </button>

              <button
                type="button"
                onClick={() => setType('bonus')}
                className={`py-2 px-1 rounded-xl text-xs font-bold transition flex flex-col items-center gap-1 ${
                  type === 'bonus'
                    ? 'bg-emerald-500 text-slate-950 font-black shadow-md shadow-emerald-500/20'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Gift className="w-4 h-4" />
                <span>مكافأة / حافز</span>
              </button>
            </div>
          </div>

          {/* Worker Select */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              العامل المستلم *
            </label>
            <select
              value={workerId}
              onChange={e => setWorkerId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              required
            >
              <option value="">-- اختر العامل --</option>
              {db.workers
                .filter(w => w.status !== 'archived')
                .map(w => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.jobTitle})
                  </option>
                ))}
            </select>
          </div>

          {/* Current Worker Balance Glance */}
          {selectedWorker && workerSummary && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">صافي رصيد العامل الحالي</span>
                <span className={`font-mono font-black ${
                  currentOutstanding > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-700 dark:text-slate-300'
                }`}>
                  {formatDZD(currentOutstanding)}
                </span>
              </div>
              {currentOutstanding > 0 && type === 'wage_payment' && (
                <button
                  type="button"
                  onClick={() => setAmount(Math.max(0, currentOutstanding))}
                  className="px-2 py-1 rounded-lg bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 dark:border-amber-400/30 text-[10px] font-bold hover:bg-amber-500/25 dark:hover:bg-amber-400/30"
                >
                  تصفية كامل الرصيد
                </button>
              )}
            </div>
          )}

          {/* Amount in DZD */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              المبلغ المدفوع (بالدينار الجزائري د.ج) *
            </label>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="any"
              required
              placeholder="0"
              value={amount}
              onFocus={e => e.target.select()}
              onChange={e => {
                const val = e.target.value;
                setAmount(val === '' ? '' : Number(val));
              }}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-black text-center text-lg focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
            />
            {/* Quick chips */}
            <div className="flex gap-1.5 mt-2 overflow-x-auto pb-0.5">
              {[1000, 2000, 3000, 5000, 10000, 20000].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(val)}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-semibold flex-shrink-0 transition active:scale-95 ${
                    Number(amount) === val
                      ? 'bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 border-amber-500/40 dark:border-amber-400/40 font-bold'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {val.toLocaleString()} د.ج
                </button>
              ))}
            </div>
          </div>

          {/* Date & Payment Method */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                تاريخ التسليم *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                طريقة الدفع *
              </label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              >
                <option value="cash">💵 نقداً (كاش باليد)</option>
                <option value="baridimob">📱 بريدي موب (BaridiMob)</option>
                <option value="ccp">📮 حوالة بريدية (CCP)</option>
                <option value="bank">🏦 تحويل بنكي</option>
                <option value="other">أخرى</option>
              </select>
            </div>
          </div>

          {/* Reference & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                رقم الوصل / الحوالة
              </label>
              <input
                type="text"
                placeholder="REC-XXXXXX"
                value={referenceNumber}
                onChange={e => setReferenceNumber(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                بيان أو ملاحظات
              </label>
              <input
                type="text"
                placeholder="سلفة طارئة، تصفية أسبوع..."
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
            </div>
          </div>

          {/* Auto print receipt toggle */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between">
            <span className="text-slate-700 dark:text-slate-300 text-xs">فتح وصل الاستلام للطباعة فور الحفظ</span>
            <input
              type="checkbox"
              checked={printReceiptAfterSave}
              onChange={e => setPrintReceiptAfterSave(e.target.checked)}
              className="w-4 h-4 rounded text-amber-500 focus:ring-amber-400 cursor-pointer accent-amber-500"
            />
          </div>

          {/* Buttons */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition font-medium"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20 active:scale-95 transition"
            >
              {paymentToEdit ? 'حفظ التعديلات' : 'تسجيل المعاملة'}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};
