import React, { useState } from 'react';
import {
  X,
  Send,
  Sparkles,
  Loader2,
  Calendar,
  AlertCircle,
  MessageSquareText,
} from 'lucide-react';
import { JournalEntry, Worksite } from '../../types';
import { askJournalWorksiteAI } from '../../utils/journalAI';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  referencedEntries?: JournalEntry[];
}

interface Props {
  isOpen: boolean;
  worksite: Worksite;
  entries: JournalEntry[];
  onClose: () => void;
  onSelectEntry: (entry: JournalEntry) => void;
}

const SAMPLE_QUESTIONS = [
  'أعطني ملخص المشروع منذ بدايته',
  'ماذا حدث في أول يوم؟',
  'ما هي جميع العراقيل التي واجهتنا؟',
  'متى توقفت الأشغال ولماذا؟',
  'أعطني التسلسل الزمني للأحداث',
  'استخرج تقريراً شاملاً عن المشروع منذ البداية إلى اليوم',
];

export const JournalAIChatModal: React.FC<Props> = ({
  isOpen,
  worksite,
  entries,
  onClose,
  onSelectEntry,
}) => {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const worksiteEntries = entries.filter((e) => e.worksiteId === worksite.id);

  const handleAsk = async (promptToAsk: string) => {
    const cleanQ = promptToAsk.trim();
    if (!cleanQ || isAsking) return;

    setErrorMsg(null);
    setQuestion('');
    const userTurn: ChatTurn = {
      id: `q-${Date.now()}`,
      role: 'user',
      text: cleanQ,
    };
    setHistory((prev) => [...prev, userTurn]);
    setIsAsking(true);

    try {
      const result = await askJournalWorksiteAI({
        question: cleanQ,
        worksite,
        entries: worksiteEntries,
      });

      const refSet = new Set(result.referencedEntryIds || []);
      const matchedEntries = worksiteEntries.filter((e) => refSet.has(e.id));

      setHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: result.answer,
          referencedEntries: matchedEntries,
        },
      ]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'تعذر تحليل دفتر اليومية الآن.');
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                المساعد الذكي لتحليل دفتر اليومية
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                يعتمد حصرياً على سجلات ورشة "{worksite.name}" ({worksiteEntries.length} تسجيل)
              </p>
            </div>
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

        {/* Conversation Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3.5">
          {history.length === 0 && (
            <div className="space-y-3 py-4">
              <div className="text-center space-y-1">
                <MessageSquareText className="w-9 h-9 text-amber-500 mx-auto" />
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  اسأل عن أي حدث أو توقف أو تعليمة داخل هذه الورشة
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  الإجابات تستند فقط على التسجيلات المحفوظة في دفتر هذه الورشة دون تخمين.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                {SAMPLE_QUESTIONS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => handleAsk(sample)}
                    className="min-h-[44px] text-right px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950 hover:bg-amber-50 dark:hover:bg-amber-500/10 border border-slate-200 dark:border-slate-800 hover:border-amber-300 text-xs font-bold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}

          {history.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${
                turn.role === 'user' ? 'items-start' : 'items-end'
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                  turn.role === 'user'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                }`}
              >
                {turn.text}

                {turn.referencedEntries && turn.referencedEntries.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                      التسجيلات المرجعية:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {turn.referencedEntries.map((refEntry) => (
                        <button
                          key={refEntry.id}
                          type="button"
                          onClick={() => onSelectEntry(refEntry)}
                          className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-amber-500 text-[11px] font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1 cursor-pointer"
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{refEntry.date}</span>
                          <span>·</span>
                          <span className="truncate max-w-[160px]">{refEntry.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isAsking && (
            <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري مراجعة سجلات الورشة واستخلاص الإجابة الدقيقة...</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(question);
          }}
          className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="اسأل عن أحداث الورشة، التوقفات، أو التعليمات..."
            className="flex-1 min-h-[46px] bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-2xl px-3.5 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={isAsking || !question.trim()}
            className="min-h-[46px] min-w-[48px] px-4 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1.5 shadow-md disabled:opacity-40 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline text-xs">إرسال</span>
          </button>
        </form>
      </div>
    </div>
  );
};
