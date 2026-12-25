import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';

interface Props {
  isOnline: boolean;
  onRetry?: () => void;
}

export const OfflineNoticeModal: React.FC<Props> = ({ isOnline, onRetry }) => {
  if (isOnline) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 dark:bg-slate-950/90 backdrop-blur-md animate-in fade-in duration-300"
      dir="rtl"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border-2 border-rose-300 dark:border-rose-500/60 rounded-3xl p-6 sm:p-7 shadow-2xl text-center space-y-4">
        
        {/* Pulsing WifiOff Icon */}
        <div className="relative mx-auto w-16 h-16 rounded-3xl bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shadow-lg shadow-rose-500/20">
          <WifiOff className="w-8 h-8 stroke-[2.2]" />
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 animate-ping"></span>
        </div>

        {/* Title & Message */}
        <div className="space-y-1.5">
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
            يرجى الاتصال بالإنترنت
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            تطبيق <span className="font-bold text-amber-600 dark:text-amber-400 font-mono">MKFIBER</span> يعمل باتصال مباشر ولحظي مع قاعدة البيانات السحابية Firebase (Online Only).
          </p>
        </div>

        <div className="bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed text-right space-y-1">
          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-300 font-bold">
            <span className="w-2 h-2 rounded-full bg-rose-500 dark:bg-rose-400"></span>
            <span>انقطع الاتصال بشبكة الإنترنت</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            يلزم توفر اتصال نشط بالإنترنت للوصول إلى بيانات العمال، الحضور، الورشات، والمشاريع، لضمان مزامنة فورية دون تعارض.
          </p>
        </div>

        {/* Live Automatic Reconnect Notice */}
        <div className="flex items-center justify-center gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-400/10 border border-amber-200 dark:border-amber-400/20 py-2.5 px-3 rounded-xl font-medium">
          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          <span>جاري استئناف الاتصال تلقائياً بمجرد عودة الشبكة...</span>
        </div>

        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white font-bold text-xs transition active:scale-95 cursor-pointer"
          >
            إعادة فحص الاتصال الآن
          </button>
        )}

      </div>
    </div>
  );
};
