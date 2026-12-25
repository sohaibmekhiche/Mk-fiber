import React from 'react';
import { X, Printer, Download, HardHat, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PaymentRecord } from '../types';
import { calculateWorkerSummary } from '../utils/calculations';
import { 
  formatArabicDate, 
  formatDZD, 
  getPaymentMethodLabel, 
  getPaymentTypeInfo, 
  numberToArabicWords 
} from '../utils/formatters';

interface Props {
  record: PaymentRecord | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<Props> = ({ record, onClose }) => {
  const { db } = useApp();

  if (!record) return null;

  const worker = db.workers.find(w => w.id === record.workerId);
  const worksite = db.worksites.find(ws => ws.id === (record.worksiteId || worker?.assignedWorksiteId));

  const summary = worker 
    ? calculateWorkerSummary(worker, db.attendance, db.overtime, db.payments)
    : null;

  const typeInfo = getPaymentTypeInfo(record.type);
  const writtenAmount = numberToArabicWords(record.amount);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm overflow-y-auto">
      <div 
        className="relative w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 sm:p-6 my-6 text-right max-h-[92vh] flex flex-col"
        dir="rtl"
      >
        {/* Modal Controls (No print) */}
        <div className="no-print flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">معاينة وصل الاستلام المالي</h3>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 dark:bg-amber-400/20 text-amber-700 dark:text-amber-300 font-semibold">
              جاهز للطباعة والتوقيع
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs shadow-md transition active:scale-95"
            >
              <Printer className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>طباعة الوصل</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PRINTABLE RECEIPT CONTAINER (White document styling for printing) */}
        <div className="flex-1 overflow-y-auto mt-3 p-1">
          <div 
            id="printable-receipt"
            className="print-container bg-white text-slate-950 p-6 sm:p-8 rounded-2xl border-2 border-slate-300 shadow-xl font-sans relative"
            dir="rtl"
          >
            
            {/* Watermark Logo */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.04] text-slate-950 font-black text-7xl rotate-[-25deg]">
              MKFIBER
            </div>

            {/* Document Header */}
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-12 h-12 rounded-xl bg-slate-950 text-amber-400 flex items-center justify-center font-black">
                  <HardHat className="w-7 h-7" />
                </div>
                <div>
                  <h1 className="font-extrabold text-xl tracking-tight text-slate-950 font-mono">
                    MK<span className="text-amber-600">FIBER</span>
                  </h1>
                  <p className="text-xs font-semibold text-slate-700">
                    أشغال البناء العامة وتمديد شبكات الألياف البصرية
                  </p>
                  <p className="text-[10px] text-slate-500">
                    الجزائر • هاتف: 0661234567 • سجل تجاري / إدارة الورشات
                  </p>
                </div>
              </div>

              <div className="text-left text-xs text-slate-700">
                <div className="font-mono font-bold text-slate-950">
                  وصل رقم: <span className="text-amber-700">{record.referenceNumber || record.id}</span>
                </div>
                <div className="mt-1">
                  التاريخ: <strong>{record.date}</strong>
                </div>
                <div className="text-[11px] text-slate-500">
                  {formatArabicDate(record.date, false)}
                </div>
              </div>
            </div>

            {/* Receipt Title Badge */}
            <div className="text-center my-4">
              <div className="inline-block px-5 py-1.5 rounded-full bg-slate-900 text-white font-extrabold text-sm sm:text-base border border-slate-800 shadow-sm">
                {record.type === 'advance' ? 'وصل تسليم تسبيق نقدي (سلفة)' : 
                 record.type === 'wage_payment' ? 'وصل تسديد دفعة أجر' : 
                 'وصل صرف مكافأة وحافز عمل'}
              </div>
            </div>

            {/* Receipt Body Details */}
            <div className="space-y-3.5 text-xs text-slate-800 my-4">
              
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <span className="text-slate-500 text-[11px] block">اسم العامل (المستلم):</span>
                  <span className="font-bold text-sm text-slate-950">{worker?.name || '---'}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[11px] block">الوظيفة / التخصص:</span>
                  <span className="font-semibold text-slate-900">{worker?.jobTitle || '---'}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[11px] block">الورشة / المشروع:</span>
                  <span className="font-semibold text-slate-900">{worksite?.name || 'ورشة عامة'}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[11px] block">رقم الهاتف:</span>
                  <span className="font-mono font-semibold text-slate-900">{worker?.phone || '---'}</span>
                </div>
              </div>

              {/* Amount Box */}
              <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-300 text-slate-950">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-amber-950">المبلغ المسلم نقداً / تحويلاً:</span>
                  <span className="font-mono font-black text-xl text-amber-900">
                    {formatDZD(record.amount)}
                  </span>
                </div>
                <div className="pt-2 border-t border-amber-200 text-xs font-semibold text-slate-800">
                  المبلغ كتابة بالحروف: <span className="text-amber-950 font-bold">{writtenAmount}</span>
                </div>
              </div>

              {/* Method and Notes */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">طريقة الدفع:</span>
                  <span className="font-bold text-slate-900">{getPaymentMethodLabel(record.paymentMethod)}</span>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">البيان / الغرض:</span>
                  <span className="font-bold text-slate-900">{record.notes || 'تسليم باليد بحضور رئيس الورشة'}</span>
                </div>
              </div>

              {/* Financial snapshot footnote */}
              {summary && (
                <div className="p-2.5 rounded-lg bg-slate-100 text-[11px] text-slate-600 flex justify-between items-center">
                  <span>صافي الرصيد المتبقي للعامل بعد هذه المعاملة:</span>
                  <span className="font-mono font-bold text-slate-900">{formatDZD(summary.outstandingBalance)}</span>
                </div>
              )}

              {/* Legal Acknowledgment Statement */}
              <p className="text-[10px] text-slate-500 leading-relaxed pt-2 text-justify">
                أقر أنا الموقع أدناه باستلام المبلغ المذكور أعلاه كاملاً والمقيد في حسابي الخاص بورشة MKFIBER، ويعتبر هذا الوصل إبراء ذمة للمؤسسة في حدود هذا المبلغ المدفوع.
              </p>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-6 pt-6 border-t-2 border-dashed border-slate-300 mt-6">
                <div className="text-center">
                  <span className="block font-bold text-xs text-slate-800 mb-10">توقيع وختم المؤسسة (المسلّم)</span>
                  <div className="border-b border-slate-400 w-36 mx-auto"></div>
                </div>

                <div className="text-center">
                  <span className="block font-bold text-xs text-slate-800 mb-10">توقيع وبصمة العامل (المستلم)</span>
                  <div className="border-b border-slate-400 w-36 mx-auto"></div>
                </div>
              </div>

            </div>

          </div>
        </div>

        {/* Footer Button (No print) */}
        <div className="no-print pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium text-xs transition"
          >
            إغلاق
          </button>
        </div>

      </div>
    </div>
  );
};
