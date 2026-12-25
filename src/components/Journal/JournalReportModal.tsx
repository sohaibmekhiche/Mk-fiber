import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  FileDown,
  Printer,
  Calendar,
  Loader2,
  Languages,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';
import { JournalEntry, JournalReportPeriod, Worksite } from '../../types';
import {
  buildJournalReportSections,
  computeProjectJournalStats,
  filterEntriesForReport,
  getCurrentLocalDateString,
  getEntryDisplayText,
  getJournalEventMeta,
  getProjectDayNumber,
  isWorksiteJournalClosed,
} from '../../utils/journalHelpers';
import { generateJournalReportPdf } from '../../utils/journalReportPdf';
import { useApp } from '../../context/AppContext';

interface Props {
  isOpen: boolean;
  worksite: Worksite;
  entries: JournalEntry[];
  initialPeriod?: JournalReportPeriod;
  onClose: () => void;
}

export const JournalReportModal: React.FC<Props> = ({
  isOpen,
  worksite,
  entries,
  initialPeriod,
  onClose,
}) => {
  const { showToast } = useApp();
  const today = getCurrentLocalDateString();
  const closed = isWorksiteJournalClosed(worksite);

  const [periodType, setPeriodType] = useState<JournalReportPeriod>(
    initialPeriod || (closed ? 'full_project' : 'daily')
  );
  const [referenceDate, setReferenceDate] = useState(today);
  const [targetMonth, setTargetMonth] = useState(today.slice(0, 7));
  const [reportLang, setReportLang] = useState<'ar' | 'fr'>('ar');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPeriodType(initialPeriod || (closed ? 'full_project' : 'daily'));
    }
  }, [isOpen, initialPeriod, closed]);

  const { filtered, startDate, endDate } = useMemo(
    () =>
      filterEntriesForReport(
        entries,
        worksite.id,
        periodType,
        referenceDate,
        targetMonth,
        worksite
      ),
    [entries, worksite, periodType, referenceDate, targetMonth]
  );

  const stats = useMemo(
    () => computeProjectJournalStats(worksite, entries),
    [worksite, entries]
  );

  const sections = useMemo(() => buildJournalReportSections(filtered), [filtered]);

  if (!isOpen) return null;

  const isAr = reportLang === 'ar';

  const handleExportPdf = async () => {
    if (filtered.length === 0) {
      showToast('لا توجد تسجيلات في الفترة المحددة لتصدير التقرير', 'info');
      return;
    }
    setIsExporting(true);
    try {
      await generateJournalReportPdf({
        worksite,
        entries: filtered,
        periodType,
        startDate,
        endDate,
        lang: reportLang,
      });
      showToast('تم إنشاء وتنزيل تقرير PDF بنجاح ✓', 'success');
    } catch (err: any) {
      showToast(err?.message || 'تعذر تصدير ملف PDF حالياً', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const renderSectionBlock = (title: string, items: JournalEntry[], accentClass: string) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-2">
        <h4 className={`text-xs font-black px-3 py-1.5 rounded-xl border ${accentClass}`}>
          {title} ({items.length})
        </h4>
        <div className="space-y-2">
          {items.map((item) => {
            const meta = getJournalEventMeta(item.eventType);
            const dayNum = getProjectDayNumber(stats.projectStartDate, item.date);
            return (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                  <strong className="text-slate-900 dark:text-white">{item.title}</strong>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {dayNum !== null ? `${isAr ? 'اليوم' : 'J'}${dayNum} · ` : ''}
                    {item.date} · {item.time} · {isAr ? meta.labelAr : meta.labelFr}
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {getEntryDisplayText(item, reportLang)}
                </p>
                {item.observations && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {isAr ? 'ملاحظة: ' : 'Obs. : '}
                    {item.observations}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[93vh] overflow-hidden">
        {/* Top Bar (No Print) */}
        <div className="no-print px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              تقارير دفتر اليومية (PDF)
            </h2>
            <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold truncate">
              الورشة: {worksite.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls (No Print) */}
        <div className="no-print px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            {/* Period Type */}
            <div className="sm:col-span-6 grid grid-cols-4 gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'daily', label: 'يومي' },
                  { id: 'weekly', label: 'أسبوعي' },
                  { id: 'monthly', label: 'شهري' },
                  { id: 'full_project', label: 'النهائي الشامل' },
                ] as { id: JournalReportPeriod; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodType(p.id)}
                  className={`min-h-[40px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition cursor-pointer truncate ${
                    periodType === p.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Date / Month Picker */}
            <div className="sm:col-span-3">
              {periodType === 'full_project' ? (
                <div className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  كامل مدة المشروع
                </div>
              ) : periodType === 'monthly' ? (
                <input
                  type="month"
                  value={targetMonth}
                  onChange={(e) => setTargetMonth(e.target.value)}
                  className="w-full min-h-[44px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-slate-900 dark:text-white"
                />
              ) : (
                <input
                  type="date"
                  value={referenceDate}
                  onChange={(e) => setReferenceDate(e.target.value)}
                  className="w-full min-h-[44px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono text-slate-900 dark:text-white"
                />
              )}
            </div>

            {/* Language Picker */}
            <div className="sm:col-span-3 grid grid-cols-2 gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setReportLang('ar')}
                className={`min-h-[40px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  reportLang === 'ar'
                    ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Languages className="w-3.5 h-3.5" />
                <span>العربية</span>
              </button>
              <button
                type="button"
                onClick={() => setReportLang('fr')}
                className={`min-h-[40px] rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  reportLang === 'fr'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <span>Français</span>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5 font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              {startDate === endDate ? startDate : `${startDate} ← ${endDate}`} · ({filtered.length} تسجيل)
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={filtered.length === 0}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                disabled={isExporting || filtered.length === 0}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 shadow-md disabled:opacity-40 cursor-pointer"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                <span>تصدير PDF ({reportLang === 'ar' ? 'عربي' : 'FR'})</span>
              </button>
            </div>
          </div>
        </div>

        {/* Report Preview Body */}
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className={`print-container flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 ${
            isAr ? 'text-right' : 'text-left'
          }`}
        >
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-700" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                {isAr
                  ? 'لا توجد تسجيلات محفوظة خلال هذه الفترة'
                  : 'Aucun événement enregistré pour cette période'}
              </p>
              <p className="text-xs">
                {isAr
                  ? 'اختر تاريخاً آخر أو أضف تسجيلات جديدة في دفتر اليومية.'
                  : 'Sélectionnez une autre date ou ajoutez une entrée au journal.'}
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-black text-amber-400 text-sm">MKFIBER</span>
                    <h3 className="text-base font-black mt-0.5">
                      {periodType === 'full_project'
                        ? isAr
                          ? 'التقرير النهائي الشامل للمشروع'
                          : 'Rapport Final Complet du Projet'
                        : isAr
                        ? 'تقرير دفتر يومية الورشة'
                        : 'Rapport du Journal de Chantier'}{' '}
                      — {worksite.name}
                    </h3>
                  </div>
                  <div className="font-mono text-xs text-slate-300 tabular-nums">
                    {startDate === endDate ? startDate : `${startDate} → ${endDate}`}
                  </div>
                </div>

                <div className="text-[11px] text-slate-300 font-mono tabular-nums pt-1 border-t border-slate-800 flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    {isAr ? `البداية: ${stats.projectStartDate}` : `Début : ${stats.projectStartDate}`}
                  </span>
                  <span>
                    {isAr ? `آخر تسجيل: ${stats.lastLoggedDate || '—'}` : `Dernier : ${stats.lastLoggedDate || '—'}`}
                  </span>
                  <span>
                    {isAr ? `المدة: ${stats.totalProjectDays} يوم` : `Durée : ${stats.totalProjectDays} j`}
                  </span>
                  <span>
                    {isAr ? `أيام العمل: ${stats.workedDaysCount}` : `Travail : ${stats.workedDaysCount} j`}
                  </span>
                  <span>
                    {isAr ? `أيام التوقف: ${stats.stoppedDaysCount}` : `Arrêts : ${stats.stoppedDaysCount} j`}
                  </span>
                </div>
              </div>

              {renderSectionBlock(
                isAr ? 'الأشغال المنجزة' : 'Travaux réalisés',
                sections.travauxRealises,
                'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
              )}
              {renderSectionBlock(
                isAr ? 'الأشغال المتوقفة' : 'Travaux arrêtés',
                sections.travauxArretes,
                'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300'
              )}
              {renderSectionBlock(
                isAr ? 'العراقيل والمشاكل والمعدات' : 'Difficultés, obstacles et matériel',
                sections.difficultes,
                'bg-orange-50 dark:bg-orange-500/10 border-orange-200 dark:border-orange-500/30 text-orange-800 dark:text-orange-300'
              )}
              {renderSectionBlock(
                isAr ? 'الاجتماعات والتعليمات' : 'Réunions et instructions',
                sections.reunionsInstructions,
                'bg-sky-50 dark:bg-sky-500/10 border-sky-200 dark:border-sky-500/30 text-sky-800 dark:text-sky-300'
              )}
              {renderSectionBlock(
                isAr ? 'التدخلات والعمال والأحداث الأخرى' : "Interventions, main-d'œuvre et autres",
                sections.autres,
                'bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/30 text-indigo-800 dark:text-indigo-300'
              )}
              {renderSectionBlock(
                isAr ? 'الملاحظات العامة والظروف الجوية' : 'Observations et météo',
                sections.observations,
                'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
              )}

              {sections.photoAttachments.length > 0 && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <ImageIcon className="w-4 h-4 text-amber-500" />
                  <span>
                    {isAr
                      ? `سيتم تضمين ${sections.photoAttachments.length} صور ميدانية تلقائياً داخل ملف PDF المصدّر.`
                      : `${sections.photoAttachments.length} photo(s) de chantier seront incluses dans le PDF exporté.`}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
