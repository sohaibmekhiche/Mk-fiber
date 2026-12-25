import React, { useState } from 'react';
import { 
  Building2, 
  Plus, 
  MapPin, 
  User, 
  Calendar, 
  Users, 
  Receipt, 
  Coins, 
  CheckCircle, 
  Edit3, 
  Trash2,
  ExternalLink,
  BookOpen
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Worksite } from '../../types';
import { formatDZD, getWorksiteStatusInfo } from '../../utils/formatters';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';

interface Props {
  onOpenAddWorksite: () => void;
  onEditWorksite: (worksite: Worksite) => void;
  onOpenWorksiteJournal?: (worksiteId: string) => void;
}

export const WorksitesView: React.FC<Props> = ({
  onOpenAddWorksite,
  onEditWorksite,
  onOpenWorksiteJournal,
}) => {
  const { db, selectedWorksiteId, setSelectedWorksiteId, deleteWorksite, journalEntries } = useApp();
  const [worksiteToDelete, setWorksiteToDelete] = useState<Worksite | null>(null);

  return (
    <div className="space-y-4 pb-20 animate-in fade-in duration-300">
      
      {/* Top Header & New Worksite */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <span>إدارة الورشات والمشاريع</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي {db.worksites.length} ورشات ومشاريع قيد المتابعة</p>
        </div>

        <button
          onClick={onOpenAddWorksite}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 active:scale-95 transition flex-shrink-0"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>ورشة جديدة</span>
        </button>
      </div>

      {/* Global Filter Switch Banner */}
      <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2 text-xs shadow-sm dark:shadow-none">
        <span className="text-slate-600 dark:text-slate-300">عرض البيانات الحالية في التطبيق لـ:</span>
        <button
          onClick={() => setSelectedWorksiteId('all')}
          className={`px-3 py-1.5 rounded-xl font-bold transition ${
            selectedWorksiteId === 'all'
              ? 'bg-amber-400 text-slate-950 shadow-sm'
              : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          كافة الورشات معاً
        </button>
      </div>

      {/* Worksites List */}
      {db.worksites.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-500 dark:text-slate-400 text-xs">
          لا توجد ورشات مضافة بعد. اضغط على "ورشة جديدة" لإضافة أول مشروع.
        </div>
      ) : (
        <div className="space-y-3">
          {db.worksites.map(ws => {
            const statusInfo = getWorksiteStatusInfo(ws.status);
            const isCurrentlySelected = selectedWorksiteId === ws.id;

            // Workers assigned
            const assignedWorkers = db.workers.filter(w => w.assignedWorksiteId === ws.id);

            // Expenses for this worksite
            const worksiteExpenses = db.expenses
              .filter(e => e.worksiteId === ws.id)
              .reduce((sum, e) => sum + (e.amount || 0), 0);

            // Overtime hours in this worksite
            const otHours = db.overtime
              .filter(o => o.worksiteId === ws.id)
              .reduce((sum, o) => sum + (o.hours || 0), 0);

            return (
              <div
                key={ws.id}
                className={`p-4 rounded-2xl border transition-all shadow-sm dark:shadow-none ${
                  isCurrentlySelected
                    ? 'bg-amber-50/40 dark:bg-slate-800 border-amber-400 dark:border-amber-400/60 shadow-md shadow-amber-500/10'
                    : 'bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700/70 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {/* Header row */}
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base truncate">
                        {ws.name}
                      </h3>
                      {ws.code && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-transparent">
                          {ws.code}
                        </span>
                      )}
                    </div>
                    {ws.location && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 flex-shrink-0" />
                        <span>{ws.location}</span>
                      </p>
                    )}
                  </div>

                  <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold flex-shrink-0 ${statusInfo.badgeClass}`}>
                    {statusInfo.label}
                  </span>
                </div>

                {/* Supervisor & Description */}
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 mb-3">
                  {ws.supervisor && (
                    <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                      <span>المشرف المسؤول: <strong className="text-slate-800 dark:text-slate-200">{ws.supervisor}</strong></span>
                    </div>
                  )}
                  {ws.description && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {ws.description}
                    </p>
                  )}
                </div>

                {/* Metrics row */}
                <div className="grid grid-cols-3 gap-2 py-2 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700/50 text-center text-xs mb-3">
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">العمال المعينون</span>
                    <span className="font-bold text-slate-900 dark:text-white font-mono text-sm">{assignedWorkers.length} عامل</span>
                  </div>

                  <div>
                    <span className="text-[10px] text-rose-600 dark:text-rose-300 block">مصاريف الورشة</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400 font-mono text-sm">{formatDZD(worksiteExpenses)}</span>
                  </div>

                  <div>
                    <span className="text-[10px] text-purple-600 dark:text-purple-300 block">ساعات الإضافي</span>
                    <span className="font-bold text-purple-700 dark:text-purple-300 font-mono text-sm">{otHours} س</span>
                  </div>
                </div>

                {/* Bottom action row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setSelectedWorksiteId(ws.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition ${
                        isCurrentlySelected
                          ? 'bg-amber-100 dark:bg-amber-400/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-400/40'
                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <CheckCircle className="w-3.5 h-3.5" />
                      <span>{isCurrentlySelected ? 'الورشة النشطة حالياً' : 'تحديد كورشة نشطة'}</span>
                    </button>

                    {onOpenWorksiteJournal && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedWorksiteId(ws.id);
                          onOpenWorksiteJournal(ws.id);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/35 text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>📒 دفتر اليومية ({journalEntries.filter(e => e.worksiteId === ws.id).length})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditWorksite(ws)}
                      className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/60 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition flex items-center justify-center"
                      title="تعديل الورشة"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setWorksiteToDelete(ws)}
                      className="min-h-[38px] min-w-[38px] p-2 rounded-lg bg-slate-100 hover:bg-rose-50 dark:bg-slate-700/60 dark:hover:bg-rose-500/20 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition flex items-center justify-center"
                      title="حذف الورشة نهائياً"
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

      {/* Confirmation Modal for Worksite Deletion */}
      <ConfirmDeleteModal
        isOpen={!!worksiteToDelete}
        title="تأكيد حذف الورشة"
        message="هل أنت متأكد من رغبتك في حذف هذه الورشة؟ سيتم حذف كافة مصاريفها وسجلات الحضور التابعة لها، وإلغاء تعيين العمال المرتبطين بها."
        itemDetails={worksiteToDelete ? `${worksiteToDelete.name} (${worksiteToDelete.location || 'بدون موقع'})` : undefined}
        confirmLabel="نعم، حذف الورشة"
        onConfirm={() => {
          if (worksiteToDelete) {
            deleteWorksite(worksiteToDelete.id);
            setWorksiteToDelete(null);
          }
        }}
        onClose={() => setWorksiteToDelete(null)}
      />

    </div>
  );
};
