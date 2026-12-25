import React, { useState, useEffect } from 'react';
import { X, Coins, Clock, ArrowUpRight, ArrowDownRight, Check, Sparkles, Building2, User } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Worker } from '../../types';
import { formatDZD } from '../../utils/formatters';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  worker: Worker | null;
}

export const WageModal: React.FC<Props> = ({
  isOpen,
  onClose,
  worker,
}) => {
  const { db, updateWorker, showToast } = useApp();

  const [dailyWage, setDailyWage] = useState<number | string>(3000);
  const [overtimeHourlyRate, setOvertimeHourlyRate] = useState<number | string>(500);
  const [error, setError] = useState('');

  useEffect(() => {
    if (worker) {
      setDailyWage(worker.dailyWage || 0);
      setOvertimeHourlyRate(worker.overtimeHourlyRate || 0);
      setError('');
    }
  }, [worker, isOpen]);

  if (!isOpen || !worker) return null;

  const worksite = db.worksites.find(ws => ws.id === worker.assignedWorksiteId);

  const numDailyWage = Number(dailyWage || 0);
  const numOvertimeRate = Number(overtimeHourlyRate || 0);

  const dailyDiff = numDailyWage - (worker.dailyWage || 0);
  const overtimeDiff = numOvertimeRate - (worker.overtimeHourlyRate || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dailyWage || isNaN(numDailyWage) || numDailyWage <= 0) {
      setError('يرجى إدخال أجر يومي صحيح (أكبر من 0 د.ج)');
      return;
    }
    if (isNaN(numOvertimeRate) || numOvertimeRate < 0) {
      setError('يرجى إدخال سعر ساعة إضافية صحيح');
      return;
    }

    updateWorker(worker.id, {
      dailyWage: numDailyWage,
      overtimeHourlyRate: numOvertimeRate,
    });

    showToast(`تم تحديث أجر العامل "${worker.name}" بنجاح (${formatDZD(numDailyWage)}/يوم)`, 'success');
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

        {/* Header */}
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Coins className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">تعديل أجر العامل</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">تحديث الأجر اليومي وسعر الساعات الإضافية</p>
          </div>
        </div>

        {/* Worker Summary Banner */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 mb-4 flex items-center justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-900 dark:text-white text-sm truncate">{worker.name}</span>
            </div>
            <p className="text-xs text-amber-600 dark:text-amber-300 font-medium truncate mt-0.5">{worker.jobTitle}</p>
            {worksite && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                <Building2 className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                <span className="truncate">{worksite.name}</span>
              </span>
            )}
          </div>

          <div className="text-left font-mono">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الأجر الحالي</span>
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">{formatDZD(worker.dailyWage)}/يوم</span>
            <span className="text-[10px] text-purple-700 dark:text-purple-300 block">{formatDZD(worker.overtimeHourlyRate)}/س</span>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4 text-xs">
          
          {/* Daily Wage */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>الأجر اليومي (د.ج / يوم) *</span>
              </label>

              {dailyDiff !== 0 && (
                <span className={`text-[11px] font-mono font-bold flex items-center gap-0.5 ${
                  dailyDiff > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}>
                  {dailyDiff > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                  {dailyDiff > 0 ? `+${dailyDiff.toLocaleString()}` : dailyDiff.toLocaleString()} د.ج
                </span>
              )}
            </div>

            <input
              type="number"
              inputMode="numeric"
              min="100"
              step="any"
              required
              value={dailyWage}
              onFocus={e => e.target.select()}
              onChange={e => {
                const val = e.target.value;
                setDailyWage(val === '' ? '' : Number(val));
              }}
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-black text-center text-lg focus:outline-none focus:border-amber-500 dark:focus:border-amber-400"
            />

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[2500, 3000, 3500, 4000, 4500, 5000].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setDailyWage(val)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-mono font-semibold transition active:scale-95 ${
                    numDailyWage === val
                      ? 'bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 border-amber-500/40 dark:border-amber-400/40 font-bold'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {val.toLocaleString()} د.ج
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDailyWage(prev => Number(prev || 0) + 500)}
                className="px-2 py-1 rounded-lg border border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-[11px] font-bold"
              >
                +500 د.ج
              </button>
            </div>
          </div>

          {/* Overtime Hourly Rate */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-800 dark:text-slate-200 font-bold flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>سعر الساعة الإضافية (د.ج / ساعة) *</span>
              </label>

              {overtimeDiff !== 0 && (
                <span className={`text-[11px] font-mono font-bold flex items-center gap-0.5 ${
                  overtimeDiff > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}>
                  {overtimeDiff > 0 ? `+${overtimeDiff.toLocaleString()}` : overtimeDiff.toLocaleString()} د.ج
                </span>
              )}
            </div>

            <input
              type="number"
              inputMode="numeric"
              min="0"
              step="any"
              required
              value={overtimeHourlyRate}
              onFocus={e => e.target.select()}
              onChange={e => {
                const val = e.target.value;
                setOvertimeHourlyRate(val === '' ? '' : Number(val));
              }}
              className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-bold text-center text-sm focus:outline-none focus:border-purple-500 dark:focus:border-purple-400"
            />

            {/* Quick Presets for Overtime */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[350, 400, 500, 600, 750, 1000].map(val => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOvertimeHourlyRate(val)}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-mono font-semibold transition active:scale-95 ${
                    numOvertimeRate === val
                      ? 'bg-purple-500/15 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-500/40 dark:border-purple-400/40 font-bold'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {val.toLocaleString()} د.ج
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-slate-700 dark:text-slate-300 text-[11px] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
            <span>سيتم حفظ الأجر الجديد ومزامنته سحابياً مع تحديث كشوف المستحقات فوراً.</span>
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
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20 active:scale-95 transition flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>حفظ وتحديث الأجر</span>
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};
