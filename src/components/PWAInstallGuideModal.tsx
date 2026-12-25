import React from 'react';
import { Share, PlusSquare, X, CheckCircle2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onNativeInstall?: () => void;
  isInstallable?: boolean;
  isIOS?: boolean;
}

export const PWAInstallGuideModal: React.FC<Props> = ({
  isOpen,
  onClose,
  onNativeInstall,
  isInstallable,
  isIOS,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden p-6 text-right"
        dir="rtl"
      >
        <button
          onClick={onClose}
          className="absolute top-4 left-4 p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          aria-label="إغلاق"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <BrandLogo size="md" />
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">تثبيت تطبيق MKFIBER</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">تشغيل التطبيق مباشرة من الشاشة الرئيسية بدون متصفح</p>
          </div>
        </div>

        {isInstallable && (
          <div className="mb-5 p-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-center">
            <p className="text-sm text-amber-800 dark:text-amber-200 mb-3">يمكنك تثبيت التطبيق بنقرة زر واحدة الآن:</p>
            <button
              onClick={() => {
                onNativeInstall?.();
                onClose();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold hover:brightness-110 active:scale-95 transition shadow-lg shadow-amber-500/20"
            >
              تثبيت على الهاتف الآن
            </button>
          </div>
        )}

        <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/50">
            <div className="font-semibold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center text-xs font-bold">1</span>
              على أجهزة الآيفون (iPhone Safari):
            </div>
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pr-4 list-decimal list-inside leading-relaxed">
              <li className="flex items-center gap-2">
                <span>اضغط على أيقونة المشاركة في شريط سفاري السفلي</span>
                <Share className="w-4 h-4 text-amber-600 dark:text-amber-400 inline" />
              </li>
              <li className="flex items-center gap-2">
                <span>مرر للأسفل واختر <strong>"إضافة إلى الصفحة الرئيسية"</strong></span>
                <PlusSquare className="w-4 h-4 text-amber-600 dark:text-amber-400 inline" />
              </li>
              <li>اضغط على <strong>"إضافة" (Add)</strong> في أعلى الشاشة.</li>
            </ol>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/50">
            <div className="font-semibold text-slate-900 dark:text-white mb-2 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-blue-500 text-white flex items-center justify-center text-xs font-bold">2</span>
              على هواتف أندرويد (Chrome):
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              اضغط على النقاط الثلاث في زاوية المتصفح، ثم اختر <strong>"تثبيت التطبيق"</strong> أو <strong>"إضافة إلى الشاشة الرئيسية"</strong>.
            </p>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>يعمل بدون إنترنت وبسرعة فائقة</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition text-xs font-medium"
          >
            حسناً، فهمت
          </button>
        </div>
      </div>
    </div>
  );
};
