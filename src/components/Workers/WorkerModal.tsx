import React, { useState, useEffect } from 'react';
import { X, User, Phone, Briefcase, Coins, Clock, Calendar, Building2, FileText, Check, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Worker, WorkerStatus } from '../../types';
import { getTodayDateString } from '../../utils/formatters';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  workerToEdit?: Worker | null;
}

const COMMON_JOB_TITLES = [
  'تقني لحام ألياف بصرية',
  'بنّاء رئيسي',
  'مساعد ورشة وحفار',
  'كهربائي شبكات وتوصيلات',
  'سائق شاحنة وآليات',
  'تقني سحب وتركيب كوابل',
  'حداد تسليح وخراطة',
  'صباغ ودهان ورشات',
  'رئيس فريق ورشة',
  'عامل يومي متعدد المهام',
];

export const WorkerModal: React.FC<Props> = ({
  isOpen,
  onClose,
  workerToEdit,
}) => {
  const { db, addWorker, updateWorker, deleteWorker } = useApp();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [jobTitle, setJobTitle] = useState(COMMON_JOB_TITLES[0]);
  const [dailyWage, setDailyWage] = useState<number | string>(3000);
  const [overtimeHourlyRate, setOvertimeHourlyRate] = useState<number | string>(500);
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [status, setStatus] = useState<WorkerStatus>('active');
  const [assignedWorksiteId, setAssignedWorksiteId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (workerToEdit) {
      setName(workerToEdit.name);
      setPhone(workerToEdit.phone || '');
      setNationalId(workerToEdit.nationalId || '');
      setJobTitle(workerToEdit.jobTitle || COMMON_JOB_TITLES[0]);
      setDailyWage(workerToEdit.dailyWage || 0);
      setOvertimeHourlyRate(workerToEdit.overtimeHourlyRate || 0);
      setStartDate(workerToEdit.startDate || getTodayDateString());
      setStatus(workerToEdit.status || 'active');
      setAssignedWorksiteId(workerToEdit.assignedWorksiteId || '');
      setNotes(workerToEdit.notes || '');
    } else {
      setName('');
      setPhone('');
      setNationalId('');
      setJobTitle(COMMON_JOB_TITLES[0]);
      setDailyWage(3000);
      setOvertimeHourlyRate(500);
      setStartDate(getTodayDateString());
      setStatus('active');
      setAssignedWorksiteId(db.worksites[0]?.id || '');
      setNotes('');
    }
    setError('');
  }, [workerToEdit, isOpen, db.worksites]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى إدخال اسم العامل بالكامل');
      return;
    }
    const numWage = Number(dailyWage);
    if (!dailyWage || isNaN(numWage) || numWage <= 0) {
      setError('يرجى تحديد أجر يومي صحيح (أكبر من 0 د.ج)');
      return;
    }

    if (workerToEdit) {
      updateWorker(workerToEdit.id, {
        name: name.trim(),
        phone: phone.trim(),
        nationalId: nationalId.trim(),
        jobTitle: jobTitle.trim(),
        dailyWage: Number(dailyWage),
        overtimeHourlyRate: Number(overtimeHourlyRate || 0),
        startDate,
        status,
        assignedWorksiteId: assignedWorksiteId || undefined,
        notes: notes.trim(),
      });
    } else {
      addWorker({
        name: name.trim(),
        phone: phone.trim(),
        nationalId: nationalId.trim(),
        jobTitle: jobTitle.trim(),
        dailyWage: Number(dailyWage),
        overtimeHourlyRate: Number(overtimeHourlyRate || 0),
        startDate,
        status,
        assignedWorksiteId: assignedWorksiteId || undefined,
        notes: notes.trim(),
      });
    }

    onClose();
  };

  const handleDailyWageChange = (val: number | string) => {
    setDailyWage(val);
    // Suggest standard OT rate (around wage / 7 or 8 rounded to nearest 50 DZD)
    if (!workerToEdit && val !== '' && !isNaN(Number(val))) {
      const num = Number(val);
      const suggestedOT = Math.round((num / 7) / 50) * 50;
      setOvertimeHourlyRate(Math.max(300, suggestedOT));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex sm:items-center items-start justify-center p-3 pt-6 sm:pt-4 pb-20 sm:pb-6 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div 
        className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl p-5 my-auto text-right"
        dir="rtl"
      >
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {workerToEdit ? 'تعديل بيانات العامل' : 'إضافة عامل جديد'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">حدد الأجر اليومي وسعر الساعة بالدينار الجزائري</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 text-xs">
          
          {/* Name & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                الاسم الكامل للعامل *
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="مثال: أحمد بلقاسم"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                رقم الهاتف
              </label>
              <div className="relative">
                <input
                  type="tel"
                  placeholder="06XXXXXXXX / 07XXXXXXXX"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs font-mono text-left"
                  dir="ltr"
                />
              </div>
            </div>
          </div>

          {/* Job Title & Custom Input */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              المسمى المهني / الوظيفة *
            </label>
            <div className="space-y-1.5">
              <input
                type="text"
                required
                placeholder="المسمى المهني أو اختر من المقترحات أدناه"
                value={jobTitle}
                onChange={e => setJobTitle(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {COMMON_JOB_TITLES.slice(0, 5).map(title => (
                  <button
                    key={title}
                    type="button"
                    onClick={() => setJobTitle(title)}
                    className={`text-[10px] px-2 py-0.5 rounded-lg border transition ${
                      jobTitle === title
                        ? 'bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 border-amber-500/40 dark:border-amber-400/40 font-semibold'
                        : 'bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {title}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Daily Wage & Overtime Rate in DZD */}
          <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/60">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1 flex items-center gap-1 text-[11px]">
                <Coins className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                الأجر اليومي (د.ج) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="any"
                  required
                  placeholder="0"
                  value={dailyWage}
                  onFocus={e => e.target.select()}
                  onChange={e => {
                    const val = e.target.value;
                    handleDailyWageChange(val === '' ? '' : Number(val));
                  }}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
                />
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 block">أجر يوم عمل كامل</span>
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1 flex items-center gap-1 text-[11px]">
                <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                سعر الساعة الإضافية (د.ج)
              </label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={overtimeHourlyRate}
                  onFocus={e => e.target.select()}
                  onChange={e => {
                    const val = e.target.value;
                    setOvertimeHourlyRate(val === '' ? '' : Number(val));
                  }}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono font-bold focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
                />
              </div>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 block">احتساب الساعات الزائدة</span>
            </div>
          </div>

          {/* Worksite & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                الورشة المعين بها (افتراضياً)
              </label>
              <select
                value={assignedWorksiteId}
                onChange={e => setAssignedWorksiteId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              >
                <option value="">-- بدون ورشة محددة --</option>
                {db.worksites.map(ws => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                حالة العامل
              </label>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as WorkerStatus)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              >
                <option value="active">🟢 نشط في العمل</option>
                <option value="suspended">🟡 متوقف مؤقتاً</option>
                <option value="archived">⚪ مؤرشف / منتهي العقد</option>
              </select>
            </div>
          </div>

          {/* Start Date & National ID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                تاريخ الالتحاق
              </label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                رقم الهوية الوطنية / الضمان
              </label>
              <input
                type="text"
                placeholder="اختياري"
                value={nationalId}
                onChange={e => setNationalId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs font-mono"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              ملاحظات إضافية
            </label>
            <textarea
              rows={2}
              placeholder="تخصص إضافي، أدوات مستلمة، إلخ..."
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs resize-none"
            />
          </div>

          {/* Buttons */}
          <div className="pt-2 flex items-center justify-between gap-2.5">
            {workerToEdit ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 hover:text-rose-800 dark:hover:text-rose-200 transition font-bold flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف العامل</span>
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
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
                {workerToEdit ? 'حفظ التعديلات' : 'تسجيل العامل'}
              </button>
            </div>
          </div>

        </form>
      </div>

      {workerToEdit && (
        <ConfirmDeleteModal
          isOpen={showDeleteConfirm}
          title="تأكيد حذف العامل"
          message={`هل أنت متأكد من حذف العامل "${workerToEdit.name}" نهائياً من قاعدة البيانات؟`}
          itemDetails={`${workerToEdit.name} - ${workerToEdit.jobTitle}`}
          confirmLabel="نعم، حذف نهائي"
          onConfirm={() => {
            deleteWorker(workerToEdit.id);
            setShowDeleteConfirm(false);
            onClose();
          }}
          onClose={() => setShowDeleteConfirm(false)}
        />
      )}
    </div>
  );
};
