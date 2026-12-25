import { JournalEntry, JournalEventType, Worksite } from '../types';
import { formatAIError } from './aiDocumentScanner';
import {
  compareJournalEntriesAsc,
  computeProjectJournalStats,
  getProjectDayNumber,
} from './journalHelpers';

export interface ProcessedJournalAIResult {
  transcript: string;
  title: string;
  eventType: JournalEventType;
  summary: string;
  arabicProfessional: string;
  frenchProfessional: string;
  suggestedObservations: string;
  clarificationNeeded: boolean;
  clarificationQuestions: string[];
}

export interface AskJournalAIResult {
  answer: string;
  referencedEntryIds: string[];
}

/**
 * Converts a recorded audio Blob into base64 for server-side Gemini transcription.
 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes(';base64,') ? res.split(';base64,')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف التسجيل الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Sends audio and/or text to `/api/gemini/journal-process` to transcribe (Darja/AR/FR)
 * and generate professional Arabic & French drafts without inventing facts.
 */
export async function processJournalInputWithAI(params: {
  audioBlob?: Blob | null;
  rawText?: string;
  worksiteName?: string;
  targetDate?: string;
  targetTime?: string;
}): Promise<ProcessedJournalAIResult> {
  let audioBase64: string | undefined;
  let audioMimeType: string | undefined;

  if (params.audioBlob && params.audioBlob.size > 0) {
    audioBase64 = await blobToBase64(params.audioBlob);
    audioMimeType = params.audioBlob.type || 'audio/webm';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);

  try {
    const response = await fetch('/api/gemini/journal-process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64,
        audioMimeType,
        rawText: params.rawText || '',
        worksiteName: params.worksiteName || '',
        targetDate: params.targetDate || '',
        targetTime: params.targetTime || '',
      }),
      signal: controller.signal,
    });

    const json = await response.json().catch(() => null);
    if (!response.ok || !json?.success || !json?.data) {
      throw new Error(formatAIError(json?.error || `HTTP_${response.status}`));
    }

    return json.data as ProcessedJournalAIResult;
  } catch (err: any) {
    throw new Error(formatAIError(err?.message || String(err)));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks Gemini a question grounded strictly in the provided worksite's full chronological journal from Day 1 to the end.
 */
export async function askJournalWorksiteAI(params: {
  question: string;
  worksite: Worksite;
  entries: JournalEntry[];
}): Promise<AskJournalAIResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);

  const sortedChronological = params.entries
    .filter((e) => e.worksiteId === params.worksite.id)
    .sort(compareJournalEntriesAsc);

  const stats = computeProjectJournalStats(params.worksite, sortedChronological);

  const compactEntries = sortedChronological.map((e) => ({
    id: e.id,
    dayNumber: getProjectDayNumber(stats.projectStartDate, e.date),
    date: e.date,
    time: e.time,
    eventType: e.eventType,
    title: e.title,
    summary: e.summary,
    arabicText: e.arabicText || e.description,
    frenchText: e.frenchText || '',
    observations: e.observations || '',
    attachmentsCount: (e.attachments || []).length,
  }));

  try {
    const response = await fetch('/api/gemini/journal-ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: params.question,
        worksiteName: params.worksite.name,
        worksiteMeta: {
          name: params.worksite.name,
          location: params.worksite.location || '',
          supervisor: params.worksite.supervisor || '',
          status: params.worksite.status,
          startDate: stats.projectStartDate,
          endDate: stats.projectEndDate,
          lastLoggedDate: stats.lastLoggedDate,
          totalProjectDays: stats.totalProjectDays,
          workedDaysCount: stats.workedDaysCount,
          stoppedDaysCount: stats.stoppedDaysCount,
          unloggedDaysCount: stats.unloggedDaysCount,
          totalEventsCount: stats.totalEventsCount,
        },
        entries: compactEntries,
      }),
      signal: controller.signal,
    });

    const json = await response.json().catch(() => null);
    if (!response.ok || !json?.success || !json?.data) {
      throw new Error(formatAIError(json?.error || `HTTP_${response.status}`));
    }

    return json.data as AskJournalAIResult;
  } catch (err: any) {
    throw new Error(formatAIError(err?.message || String(err)));
  } finally {
    clearTimeout(timer);
  }
}
