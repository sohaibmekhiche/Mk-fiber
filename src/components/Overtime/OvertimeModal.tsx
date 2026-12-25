import React, { useState, useEffect } from 'react';
import { X, Clock, User, Calendar, Coins, Building2, FileText, Check } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OvertimeRecord } from '../../types';
import { formatDZD, getTodayDateString } from '../../utils/formatters';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  preselectedWorkerId?: string;
  overtimeToEdit?: OvertimeRecord | null;
}

export const OvertimeModal: React.FC<Props> = ({
  isOpen,
  onClose,
  preselectedWorkerId,
  overtimeToEdit,
}) => {
  const { db, selectedWorksiteId, addOvertimeRecord, updateOvertimeRecord } = useApp();

  const [workerId, setWorkerId] = useState(preselectedWorkerId || '');
  const [worksiteId, setWorksiteId] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [hours, setHours] = useState<number | string>(2);
  const [hourlyRate, setHourlyRate] = useState<number | string>(500);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  // Auto-set initial worker and hourly rate
  useEffect(() => {
    if (overtimeToEdit) {
      setWorkerId(overtimeToEdit.workerId);
      setWorksiteId(overtimeToEdit.worksiteId);
      setDate(overtimeToEdit.date);
      setHours(overtimeToEdit.hours);
      setHourlyRate(overtimeToEdit.hourlyRateSnapshot);
      setNotes(overtimeToEdit.notes || '');
    } else if (preselectedWorkerId) {
      setWorkerId(preselectedWorkerId);
      const w = db.workers.find(worker => worker.id === preselectedWorkerId);
      if (w) {
        setHourlyRate(w.overtimeHourlyRate || 500);
        setWorksiteId(w.assignedWorksiteId || db.worksites[0]?.id || '');
      }
    } else if (db.workers.length > 0 && !workerId) {
      const activeWorker = db.workers.find(w => w.status === 'active') || db.workers[0];
      if (activeWorker) {
        setWorkerId(activeWorker.id);
        setHourlyRate(activeWorker.overtimeHourlyRate || 500);
        setWorksiteId(activeWorker.assignedWorksiteId || db.worksites[0]?.id || '');
      }
    }
    setError('');
  }, [overtimeToEdit, preselectedWorkerId, isOpen, db.workers]);

  // Update hourly rate when worker changes
  const handleWorkerChange = (newWorkerId: string) => {
    setWorkerId(newWorkerId);
    const w = db.workers.find(worker => worker.id === newWorkerId);
    if (w) {
      setHourlyRate(w.overtimeHourlyRate || 500);
      if (w.assignedWorksiteId) {
        setWorksiteId(w.assignedWorksiteId);
      }
    }
  };

  if (!isOpen) return null;

  const totalCalculated = Math.round(Number(hours || 0) * Number(hourlyRate || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerId) {
      setError('يرجى اختيار العامل');
      return;
    }
    const numHours = Number(hours);
    const numRate = Number(hourlyRate);
    if (!hours || isNaN(numHours) || numHours <= 0) {
      setError('يرجى تحديد عدد ساعات أكبر من 0');
      return;
    }
    if (!hourlyRate || isNaN(numRate) || numRate <= 0) {
      setError('يرجى تحديد سعر ساعة صحيح');
      return;
    }

    const effectiveWorksiteId = worksiteId || db.worksites[0]?.id || 'default-ws';

    if (overtimeToEdit) {
      updateOvertimeRecord(overtimeToEdit.id, {
        workerId,
        worksiteId: effectiveWorksiteId,
        date,
        hours: numHours,
        hourlyRateSnapshot: numRate,
        totalAmount: Math.round(numHours * numRate),
        notes: notes.trim() || undefined,
      });
      onClose();
      return;
    }

    addOvertimeRecord({
      workerId,
      worksiteId: effectiveWorksiteId,
      date,
      hours: Number(hours),
      hourlyRate: Number(hourlyRate),
      notes: notes.trim(),
    });

    onClose();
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
          <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-600 dark:text-purple-400 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {overtimeToEdit ? 'تعديل الساعات الإضافية' : 'تسجيل ساعات عمل إضافية'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {overtimeToEdit 
                ? 'تعديل الساعات أو سعر الساعة والملاحظات وإعادة احتساب الأجر الإضافي' 
                : 'حساب فوري للأجر الإضافي = الساعات × سعر الساعة'}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 text-xs">
          
          {/* Worker Select */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              العامل المعني *
            </label>
            <select
              value={workerId}
              onChange={e => handleWorkerChange(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 dark:focus:border-purple-400 text-xs"
              required
            >
              <option value="">-- اختر العامل --</option>
              {db.workers
                .filter(w => w.status !== 'archived')
                .map(w => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.jobTitle}) - {formatDZD(w.overtimeHourlyRate)}/س
                  </option>
                ))}
            </select>
          </div>

          {/* Date & Worksite */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                تاريخ العمل الإضافي *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 dark:focus:border-purple-400 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                الورشة
              </label>
              <select
                value={worksiteId}
                onChange={e => setWorksiteId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-purple-500 dark:focus:border-purple-400 text-xs"
              >
                {db.worksites.map(ws => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Hours and Quick Stepper */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                عدد الساعات الإضافية (ساعة) *
              </label>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map(h => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHours(h)}
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${
                      hours === h
                        ? 'bg-purple-600 dark:bg-purple-500 text-white border-purple-500 dark:border-purple-400'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {h} س
                  </button>
                ))}
              </div>
            </div>

            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0.1"
              max="24"
              required
              placeholder="0"
              value={hours}
              onFocus={e => e.target.select()}
              onChange={e => {
                const val = e.target.value;
                setHours(val === '' ? '' : Number(val));
              }}
              className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-bold text-center text-sm focus:outline-none focus:border-purple-500 dark:focus:border-purple-400"
            />
          </div>

          {/* Hourly Rate */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              سعر الساعة المعتمد (د.ج) *
            </label>
            <input
              type="number"
              inputMode="numeric"
              step="any"
              min="0"
              required
              placeholder="0"
              value={hourlyRate}
              onFocus={e => e.target.select()}
              onChange={e => {
                const val = e.target.value;
                setHourlyRate(val === '' ? '' : Number(val));
              }}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-purple-500 dark:focus:border-purple-400 text-xs"
            />
          </div>

          {/* Automatic Calculation Banner */}
          <div className="p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-500/30 flex items-center justify-between">
            <div>
              <span className="text-[11px] text-purple-700 dark:text-purple-300 block">المستحق المحسوب آلياً:</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">({hours} ساعات × {hourlyRate} د.ج)</span>
            </div>
            <div className="text-lg font-black text-purple-700 dark:text-purple-400 font-mono">
              {formatDZD(totalCalculated)}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              سبب وسياق العمل الإضافي
            </label>
            <textarea
              rows={2}
              placeholder="مثال: استكمال سحب كابل الألياف ليلاً، صب خرسانة عاجل..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-purple-500 dark:focus:border-purple-400 text-xs resize-none"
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
              className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold shadow-lg shadow-purple-600/20 active:scale-95 transition"
            >
              {overtimeToEdit ? 'حفظ التعديلات' : 'تسجيل الساعات'}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};
