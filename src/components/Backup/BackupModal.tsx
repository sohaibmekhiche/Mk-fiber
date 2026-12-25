import React, { useState, useRef } from 'react';
import { 
  X, 
  Download, 
  Upload, 
  Database, 
  ShieldCheck, 
  RotateCcw, 
  Trash2, 
  CheckCircle2, 
  AlertTriangle,
  FileCode2,
  HardDrive,
  Cloud,
  CloudCheck,
  Sparkles
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ConfirmDeleteModal } from '../ConfirmDeleteModal';
import { CloudSyncModal } from '../Auth/CloudSyncModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const BackupModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { 
    db, 
    exportBackup, 
    importBackup, 
    resetToDemoData, 
    clearAllData,
    currentUser,
    syncStatus,
    hasMixedDemo,
    purgeDemoDataFromApp
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState<{ success?: boolean; error?: string } | null>(null);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);
  const [isConfirmResetOpen, setIsConfirmResetOpen] = useState(false);
  const [showCloudModal, setShowCloudModal] = useState(false);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const res = importBackup(content);
      if (res.success) {
        setImportStatus({ success: true });
        setTimeout(() => {
          onClose();
        }, 1500);
      } else {
        setImportStatus({ error: res.error || 'فشل استيراد الملف' });
      }
    };
    reader.readAsText(file);
    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetDemo = () => {
    setIsConfirmResetOpen(true);
  };

  const handleClearAll = () => {
    setIsConfirmClearOpen(true);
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
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-400 flex items-center justify-center">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">النسخ الاحتياطي وإدارة البيانات</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">حفظ واستعادة بيانات العمال، الورشات، والحسابات</p>
          </div>
        </div>

        {/* Mixed Demo Data Alert */}
        {hasMixedDemo && (
          <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-500/15 border-2 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-md">
            <div className="text-[11px] min-w-0">
              <span className="font-bold text-amber-800 dark:text-amber-300 block flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>يوجد عمال وورشات تجريبية (Demo) مدمجة في الحساب</span>
              </span>
              <span className="text-slate-700 dark:text-slate-300">حدث هذا عند فتح جهاز ثانٍ. يمكنك إزالتهم واستبقاء عمالك الحقيقيين فقط.</span>
            </div>
            <button
              type="button"
              onClick={purgeDemoDataFromApp}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 flex-shrink-0 transition active:scale-95"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>تنظيف العمال التجريبيين</span>
            </button>
          </div>
        )}

        {/* Cloud Sync Feature Banner */}
        <div className={`mb-4 p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          currentUser 
            ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30' 
            : 'bg-gradient-to-r from-sky-50 to-slate-50 dark:from-sky-950/40 dark:to-slate-800 border-sky-200 dark:border-sky-500/40 shadow-lg shadow-sky-500/5'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
              currentUser 
                ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400' 
                : 'bg-sky-500/20 text-sky-600 dark:text-sky-300'
            }`}>
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">الحفظ والمزامنة السحابية (Firebase Cloud)</h4>
                {currentUser && (
                  <span className="text-[10px] bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 px-1.5 py-0.2 rounded font-bold">
                    مفعّل أونلاين
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                {currentUser 
                  ? `مرتبط بحساب جوجل: ${currentUser.email} (أي تعديل يُحفظ تلقائياً)`
                  : 'اربط بحساب جوجل ليتم رفع ومزامنة كل البيانات أونلاين تلقائياً عبر الأجهزة'}
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowCloudModal(true)}
            className={`px-3 py-2 rounded-xl font-bold text-xs transition active:scale-95 flex-shrink-0 flex items-center justify-center gap-1.5 ${
              currentUser
                ? 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40'
                : 'bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/30'
            }`}
          >
            <Cloud className="w-4 h-4" />
            <span>{currentUser ? 'إدارة السحابة' : 'ربط الحساب أونلاين'}</span>
          </button>
        </div>

        {/* Clear Truthful Storage Notice */}
        <div className="mb-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <HardDrive className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span>مكان تخزين البيانات: تخزين محلي (Local Storage) + سحابي أونلاين (Cloud)</span>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed text-justify">
            كافة البيانات المدخلة في تطبيق <strong>MKFIBER</strong> يتم حفظها مباشرة على ذاكرة جهازك (Local Storage) لضمان العمل بدون إنترنت، وتُرفع تلقائياً وبشكل فوري لقاعدة البيانات السحابية عند ربط حساب جوجل لفتحها في أي جهاز آخر.
          </p>
          <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
            <span>
              نصيحة أمنية: يمكنك أيضاً تنزيل ملف النسخة الاحتياطية (JSON) دورياً لحفظه كنسخة إضافية تحسباً لأي طارئ.
            </span>
          </div>
        </div>

        {importStatus && (
          <div className={`mb-4 p-3 rounded-xl border text-xs flex items-center gap-2 ${
            importStatus.success
              ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}>
            {importStatus.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{importStatus.success ? 'تمت استعادة البيانات بنجاح!' : importStatus.error}</span>
          </div>
        )}

        {/* Actions Grid */}
        <div className="space-y-3">
          
          {/* Export JSON */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <FileCode2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>تصدير نسخة احتياطية (JSON)</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                تحميل ملف يحتوي على {db.workers.length} عامل، {db.worksites.length} ورشة، {db.attendance.length} سجل حضور
              </p>
            </div>
            <button
              onClick={exportBackup}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 transition active:scale-95 flex-shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>تنزيل الملف</span>
            </button>
          </div>

          {/* Import JSON */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>استعادة نسخة احتياطية من ملف</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                اختر ملف نسخة احتياطية بصيغة (.json) لاستعادة كافة السجلات
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileUpload}
                className="hidden"
                id="backup-file-upload"
              />
              <label
                htmlFor="backup-file-upload"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 transition active:scale-95 cursor-pointer flex-shrink-0"
              >
                <Upload className="w-4 h-4" />
                <span>اختيار ملف</span>
              </label>
            </div>
          </div>

          {/* Reset to Demo Data */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>استعادة النموذج التجريبي (Demo)</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                إعادة ضبط التطبيق للبيانات النموذجية لورشات البناء والألياف
              </p>
            </div>
            <button
              onClick={handleResetDemo}
              className="px-3 py-2 rounded-xl bg-purple-100 dark:bg-purple-600/30 hover:bg-purple-200 dark:hover:bg-purple-600/50 border border-purple-300 dark:border-purple-500/40 text-purple-800 dark:text-purple-300 font-bold text-xs transition active:scale-95 flex-shrink-0"
            >
              استعادة النموذج
            </button>
          </div>

          {/* Clear All Data */}
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/20 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>مسح كافة البيانات والبدء من الصفر</span>
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                حذف جميع العمال والورشات وسجلات الحضور نهائياً
              </p>
            </div>
            <button
              onClick={handleClearAll}
              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition active:scale-95 flex-shrink-0"
            >
              مسح الكل
            </button>
          </div>

        </div>

        <div className="mt-5 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs transition"
          >
            إغلاق
          </button>
        </div>

      </div>

      {/* Confirmation Modal for Clearing All Data */}
      <ConfirmDeleteModal
        isOpen={isConfirmClearOpen}
        title="تأكيد مسح كافة البيانات نهائياً"
        message="تحذير شديد: هل أنت متأكد من مسح جميع البيانات نهائياً؟ سيتم حذف جميع العمال، الورشات، سجلات الحضور، المصاريف، والدفعات من ذاكرة هذا الجهاز بالكامل والبدء من الصفر. هذا الإجراء لا يمكن التراجع عنه."
        itemDetails={`سيتم مسح: ${db.workers.length} عامل • ${db.worksites.length} ورشة • ${db.attendance.length} سجل حضور`}
        confirmLabel="نعم، مسح كل البيانات الآن"
        cancelLabel="تراجع وإلغاء"
        onConfirm={() => {
          clearAllData();
          setIsConfirmClearOpen(false);
          onClose();
        }}
        onClose={() => setIsConfirmClearOpen(false)}
      />

      {/* Confirmation Modal for Resetting to Demo Data */}
      <ConfirmDeleteModal
        isOpen={isConfirmResetOpen}
        title="استعادة البيانات النموذجية (Demo)"
        message="هل أنت متأكد من رغبتك في استبدال البيانات الحالية بالبيانات النموذجية لشركة MKFIBER؟"
        itemDetails="سيتم استبدال البيانات الحالية بنموذج ورشات الجزائر ووهران والعمال الافتراضيين"
        confirmLabel="نعم، استعادة النموذج"
        cancelLabel="إلغاء"
        onConfirm={() => {
          resetToDemoData();
          setIsConfirmResetOpen(false);
          onClose();
        }}
        onClose={() => setIsConfirmResetOpen(false)}
      />

      <CloudSyncModal
        isOpen={showCloudModal}
        onClose={() => setShowCloudModal(false)}
      />

    </div>
  );
};
