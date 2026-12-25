import React, { useState, useEffect } from 'react';
import { X, Building2, MapPin, User, Calendar, FileText, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Worksite, WorksiteStatus } from '../../types';
import { getTodayDateString } from '../../utils/formatters';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  worksiteToEdit?: Worksite | null;
}

export const WorksiteModal: React.FC<Props> = ({
  isOpen,
  onClose,
  worksiteToEdit,
}) => {
  const { addWorksite, updateWorksite, deleteWorksite } = useApp();
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('');
  const [supervisor, setSupervisor] = useState('');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<WorksiteStatus>('active');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (worksiteToEdit) {
      setName(worksiteToEdit.name);
      setCode(worksiteToEdit.code || '');
      setLocation(worksiteToEdit.location || '');
      setSupervisor(worksiteToEdit.supervisor || '');
      setStartDate(worksiteToEdit.startDate || getTodayDateString());
      setEndDate(worksiteToEdit.endDate || '');
      setStatus(worksiteToEdit.status || 'active');
      setDescription(worksiteToEdit.description || '');
    } else {
      setName('');
      setCode(`WS-${Math.floor(100 + Math.random() * 900)}`);
      setLocation('');
      setSupervisor('');
      setStartDate(getTodayDateString());
      setEndDate('');
      setStatus('active');
      setDescription('');
    }
    setError('');
  }, [worksiteToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('يرجى إدخال اسم الورشة / المشروع');
      return;
    }

    const resolvedStart = startDate || getTodayDateString();
    const resolvedEnd =
      endDate.trim() ||
      (status === 'completed' || status === 'archived' ? getTodayDateString() : '');

    if (worksiteToEdit) {
      updateWorksite(worksiteToEdit.id, {
        name: name.trim(),
        code: code.trim(),
        location: location.trim(),
        supervisor: supervisor.trim(),
        startDate: resolvedStart,
        endDate: resolvedEnd,
        status,
        description: description.trim(),
      });
    } else {
      addWorksite({
        name: name.trim(),
        code: code.trim(),
        location: location.trim(),
        supervisor: supervisor.trim(),
        startDate: resolvedStart,
        endDate: resolvedEnd || undefined,
        status,
        description: description.trim(),
      });
    }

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
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {worksiteToEdit ? 'تعديل بيانات الورشة' : 'إنشاء ورشة / مشروع جديد'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">إدارة مواقع العمل وتعيين المشرفين والعمال</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <div className="mb-3.5 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] flex items-center gap-2">
          <span className="text-base">📑</span>
          <span>فتح أي ورشة ينشئ تلقائياً دفتر يومية يمتد من تاريخ بداية الأشغال، بالإضافة إلى مشروع ODS في قسم الملفات.</span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5 text-xs">
          
          {/* Worksite Name & Code */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                اسم الورشة / المشروع *
              </label>
              <input
                type="text"
                required
                placeholder="مثال: مشروع ربط ألياف حي النور"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                رمز الورشة
              </label>
              <input
                type="text"
                placeholder="FIB-01"
                value={code}
                onChange={e => setCode(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
            </div>
          </div>

          {/* Location & Supervisor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                الموقع الجغرافي / الولاية والبلدية
              </label>
              <input
                type="text"
                placeholder="مثال: الجزائر العاصمة - حيدرة"
                value={location}
                onChange={e => setLocation(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                المشرف / رئيس الورشة
              </label>
              <input
                type="text"
                placeholder="مثال: مراد بن عيسى"
                value={supervisor}
                onChange={e => setSupervisor(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              />
            </div>
          </div>

          {/* Start Date, End Date & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                تاريخ بداية الأشغال (بداية الدفتر) *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
                حالة المشروع
              </label>
              <select
                value={status}
                onChange={e => {
                  const next = e.target.value as WorksiteStatus;
                  setStatus(next);
                  if ((next === 'completed' || next === 'archived') && !endDate) {
                    setEndDate(getTodayDateString());
                  } else if (next === 'active') {
                    setEndDate('');
                  }
                }}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs"
              >
                <option value="active">قيد الإنجاز (الدفتر مفتوح)</option>
                <option value="paused">متوقفة مؤقتاً</option>
                <option value="completed">مكتملة ومنتهية (إغلاق وأرشفة)</option>
                <option value="archived">مؤرشفة (سجل محفوظ نهائياً)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              تاريخ نهاية الأشغال (يُغلق عنده الدفتر ويُحفظ في الأرشيف)
            </label>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={e => setEndDate(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs font-mono"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-slate-700 dark:text-slate-300 font-semibold mb-1">
              وصف مختصر لطبيعة الأشغال
            </label>
            <textarea
              rows={2}
              placeholder="تمديد كوابل أرضية، حفر قنوات، تهيئة غرف التفتيش..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500 dark:focus:border-amber-400 text-xs resize-none"
            />
          </div>

          {/* Buttons */}
          <div className="pt-2 flex items-center justify-between gap-2.5">
            {worksiteToEdit ? (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 hover:text-rose-800 dark:hover:text-rose-200 transition font-bold flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف الورشة</span>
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
                {worksiteToEdit ? 'حفظ التعديلات' : 'إنشاء الورشة'}
              </button>
            </div>
          </div>

        </form>
      </div>

      {worksiteToEdit && (
        <ConfirmDeleteModal
          isOpen={showDeleteConfirm}
          title="تأكيد حذف الورشة"
          message={`هل أنت متأكد من حذف ورشة "${worksiteToEdit.name}" نهائياً من قاعدة البيانات؟`}
          itemDetails={`${worksiteToEdit.name} - ${worksiteToEdit.location || 'بدون موقع'}`}
          confirmLabel="نعم، حذف الورشة"
          onConfirm={() => {
            deleteWorksite(worksiteToEdit.id);
            setShowDeleteConfirm(false);
            onClose();
          }}
          onClose={() => setShowDeleteConfirm(false)}
        />
      )}
    </div>
  );
};
