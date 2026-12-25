import { jsPDF } from 'jspdf';
import { JournalEntry, JournalReportPeriod, Worksite } from '../types';
import {
  buildJournalReportSections,
  computeProjectJournalStats,
  getEffectiveProjectStartDate,
  getEntryDisplayText,
  getJournalEventMeta,
  getProjectDayNumber,
} from './journalHelpers';
import { resolveJournalAttachmentUrl } from '../lib/journalSync';
import { triggerSmartDownload } from '../components/Files/ZoomableFileViewer';

interface PdfPageCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  y: number;
}

const PAGE_W = 1240; // ~150 DPI A4 width
const PAGE_H = 1754; // ~150 DPI A4 height
const MARGIN_X = 68;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 76;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

function createPage(lang: 'ar' | 'fr'): PdfPageCanvas {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.direction = lang === 'ar' ? 'rtl' : 'ltr';
  ctx.textBaseline = 'top';
  return { canvas, ctx, y: MARGIN_TOP };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) lines.push(currentLine);
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        } else {
          currentLine = word;
        }
      }
    }
    if (currentLine) lines.push(currentLine);
  }
  return lines;
}

async function loadImageFromUrl(url: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  try {
    let resolvedSrc = url;
    if (!url.startsWith('data:')) {
      const resp = await fetch(url);
      const blob = await resp.blob();
      resolvedSrc = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('blob read error'));
        reader.readAsDataURL(blob);
      });
    }

    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = resolvedSrc;
    });
  } catch {
    return null;
  }
}

export async function generateJournalReportPdf(params: {
  worksite: Worksite;
  entries: JournalEntry[];
  periodType: JournalReportPeriod;
  startDate: string;
  endDate: string;
  lang: 'ar' | 'fr';
}): Promise<void> {
  const { worksite, entries, periodType, startDate, endDate, lang } = params;
  const isAr = lang === 'ar';
  const sections = buildJournalReportSections(entries);
  const stats = computeProjectJournalStats(worksite, entries);
  const projectStartDate = getEffectiveProjectStartDate(worksite, entries);

  const pages: PdfPageCanvas[] = [];
  let page = createPage(lang);
  pages.push(page);

  const ensureSpace = (neededH: number) => {
    if (page.y + neededH > PAGE_H - MARGIN_BOTTOM) {
      page = createPage(lang);
      pages.push(page);
    }
  };

  const setFont = (weight: 'normal' | 'bold' | '800', size: number) => {
    page.ctx.font = `${weight} ${size}px Cairo, Tajawal, system-ui, -apple-system, sans-serif`;
  };

  const drawTextAligned = (
    text: string,
    xStart: number,
    y: number,
    color: string,
    alignOverride?: CanvasTextAlign
  ) => {
    page.ctx.fillStyle = color;
    page.ctx.textAlign = alignOverride || (isAr ? 'right' : 'left');
    page.ctx.fillText(text, xStart, y);
  };

  // --- HEADER BANNER ---
  const anchorX = isAr ? PAGE_W - MARGIN_X : MARGIN_X;
  const oppX = isAr ? MARGIN_X : PAGE_W - MARGIN_X;

  page.ctx.fillStyle = '#0f172a';
  page.ctx.beginPath();
  page.ctx.roundRect(MARGIN_X, page.y, CONTENT_W, 136, 18);
  page.ctx.fill();

  setFont('800', 34);
  drawTextAligned('MKFIBER', anchorX - (isAr ? 28 : -28), page.y + 24, '#f59e0b');

  const periodLabelAr =
    periodType === 'full_project'
      ? 'التقرير النهائي الشامل لدفتر يومية المشروع'
      : periodType === 'daily'
      ? 'التقرير اليومي للورشة'
      : periodType === 'weekly'
      ? 'التقرير الأسبوعي للورشة'
      : 'التقرير الشهري للورشة';
  const periodLabelFr =
    periodType === 'full_project'
      ? 'Rapport Final Complet du Journal de Chantier'
      : periodType === 'daily'
      ? 'Rapport Journalier de Chantier'
      : periodType === 'weekly'
      ? 'Rapport Hebdomadaire de Chantier'
      : 'Rapport Mensuel de Chantier';

  setFont('bold', 23);
  drawTextAligned(isAr ? periodLabelAr : periodLabelFr, anchorX - (isAr ? 28 : -28), page.y + 74, '#ffffff');

  setFont('normal', 17);
  drawTextAligned(
    isAr
      ? `الفترة: ${startDate === endDate ? startDate : `${startDate} ← ${endDate}`}`
      : `Période : ${startDate === endDate ? startDate : `${startDate} au ${endDate}`}`,
    oppX + (isAr ? 28 : -28),
    page.y + 34,
    '#cbd5e1',
    isAr ? 'left' : 'right'
  );
  drawTextAligned(
    isAr ? `إجمالي الأحداث: ${entries.length}` : `Total événements : ${entries.length}`,
    oppX + (isAr ? 28 : -28),
    page.y + 74,
    '#fbbf24',
    isAr ? 'left' : 'right'
  );

  page.y += 154;

  // --- WORKSITE METADATA CARD ---
  page.ctx.fillStyle = '#f8fafc';
  page.ctx.strokeStyle = '#cbd5e1';
  page.ctx.lineWidth = 2;
  page.ctx.beginPath();
  page.ctx.roundRect(MARGIN_X, page.y, CONTENT_W, 114, 14);
  page.ctx.fill();
  page.ctx.stroke();

  setFont('bold', 21);
  drawTextAligned(
    isAr ? `الورشة / المشروع: ${worksite.name}` : `Chantier / Projet : ${worksite.name}`,
    anchorX - (isAr ? 22 : -22),
    page.y + 16,
    '#0f172a'
  );

  setFont('normal', 16);
  drawTextAligned(
    isAr
      ? `الموقع: ${worksite.location || 'غير محدد'}   •   المشرف: ${worksite.supervisor || '—'}`
      : `Lieu : ${worksite.location || 'Non précisé'}   •   Responsable : ${worksite.supervisor || '—'}`,
    anchorX - (isAr ? 22 : -22),
    page.y + 48,
    '#475569'
  );

  setFont('bold', 15);
  drawTextAligned(
    isAr
      ? `بداية المشروع: ${stats.projectStartDate}   •   آخر تسجيل: ${stats.lastLoggedDate || '—'}   •   إجمالي أيام المشروع: ${stats.totalProjectDays}   •   أيام العمل: ${stats.workedDaysCount}   •   أيام التوقف: ${stats.stoppedDaysCount}`
      : `Début : ${stats.projectStartDate}   •   Dernier relevé : ${stats.lastLoggedDate || '—'}   •   Durée totale : ${stats.totalProjectDays} j   •   Jours travaillés : ${stats.workedDaysCount}   •   Jours d'arrêt : ${stats.stoppedDaysCount}`,
    anchorX - (isAr ? 22 : -22),
    page.y + 78,
    '#0f172a'
  );

  page.y += 132;

  // --- SUMMARY KPI ROW ---
  const kpis = isAr
    ? [
        { label: 'الأشغال المنجزة', val: sections.travauxRealises.length, bg: '#ecfdf5', fg: '#047857' },
        { label: 'الأشغال المتوقفة', val: sections.travauxArretes.length, bg: '#fff1f2', fg: '#be123c' },
        { label: 'العراقيل والأعطال', val: sections.difficultes.length, bg: '#fff7ed', fg: '#c2410c' },
        { label: 'الاجتماعات والتعليمات', val: sections.reunionsInstructions.length, bg: '#eff6ff', fg: '#1d4ed8' },
      ]
    : [
        { label: 'Travaux réalisés', val: sections.travauxRealises.length, bg: '#ecfdf5', fg: '#047857' },
        { label: 'Travaux arrêtés', val: sections.travauxArretes.length, bg: '#fff1f2', fg: '#be123c' },
        { label: 'Obstacles & Pannes', val: sections.difficultes.length, bg: '#fff7ed', fg: '#c2410c' },
        { label: 'Réunions & Instr.', val: sections.reunionsInstructions.length, bg: '#eff6ff', fg: '#1d4ed8' },
      ];

  const cardGap = 14;
  const cardW = (CONTENT_W - cardGap * 3) / 4;
  kpis.forEach((k, idx) => {
    const x = MARGIN_X + idx * (cardW + cardGap);
    page.ctx.fillStyle = k.bg;
    page.ctx.beginPath();
    page.ctx.roundRect(x, page.y, cardW, 74, 12);
    page.ctx.fill();

    page.ctx.textAlign = 'center';
    setFont('800', 26);
    page.ctx.fillStyle = k.fg;
    page.ctx.fillText(String(k.val), x + cardW / 2, page.y + 12);
    setFont('bold', 14);
    page.ctx.fillStyle = '#334155';
    page.ctx.fillText(k.label, x + cardW / 2, page.y + 46);
  });
  page.ctx.textAlign = isAr ? 'right' : 'left';
  page.y += 96;

  const drawEntryCard = (entry: JournalEntry) => {
    const meta = getJournalEventMeta(entry.eventType);
    const dayNum = getProjectDayNumber(projectStartDate, entry.date);
    const dayPrefix = dayNum !== null ? (isAr ? `اليوم ${dayNum} • ` : `Jour ${dayNum} • `) : '';
    const bodyText = getEntryDisplayText(entry, lang);
    setFont('normal', 17);
    const wrappedBody = wrapTextLines(page.ctx, bodyText, CONTENT_W - 44);
    const obsLines = entry.observations
      ? wrapTextLines(
          page.ctx,
          `${isAr ? 'ملاحظة: ' : 'Obs. : '}${entry.observations}`,
          CONTENT_W - 44
        )
      : [];

    const blockH =
      56 + wrappedBody.length * 26 + (obsLines.length > 0 ? obsLines.length * 24 + 10 : 0) + 18;
    ensureSpace(Math.min(blockH, 320));

    const cardStartY = page.y;
    page.ctx.fillStyle = '#f8fafc';
    page.ctx.strokeStyle = '#e2e8f0';
    page.ctx.lineWidth = 1.5;
    page.ctx.beginPath();
    page.ctx.roundRect(MARGIN_X, cardStartY, CONTENT_W, blockH, 12);
    page.ctx.fill();
    page.ctx.stroke();

    setFont('bold', 18);
    drawTextAligned(entry.title, anchorX - (isAr ? 20 : -20), cardStartY + 14, '#0f172a');

    setFont('normal', 14);
    drawTextAligned(
      `${dayPrefix}${entry.date}  ${entry.time}  •  ${isAr ? meta.labelAr : meta.labelFr}`,
      oppX + (isAr ? 20 : -20),
      cardStartY + 16,
      '#64748b',
      isAr ? 'left' : 'right'
    );

    let textY = cardStartY + 48;
    setFont('normal', 17);
    for (const line of wrappedBody) {
      if (textY > PAGE_H - MARGIN_BOTTOM - 26) {
        page = createPage(lang);
        pages.push(page);
        textY = page.y;
        setFont('normal', 17);
      }
      drawTextAligned(line, anchorX - (isAr ? 20 : -20), textY, '#1e293b');
      textY += 26;
    }

    if (obsLines.length > 0) {
      textY += 6;
      setFont('bold', 15);
      for (const oLine of obsLines) {
        if (textY > PAGE_H - MARGIN_BOTTOM - 24) {
          page = createPage(lang);
          pages.push(page);
          textY = page.y;
          setFont('bold', 15);
        }
        drawTextAligned(oLine, anchorX - (isAr ? 20 : -20), textY, '#b45309');
        textY += 24;
      }
    }

    page.y = Math.max(page.y + blockH + 12, textY + 18);
  };

  // --- FULL CHRONOLOGICAL LOG FIRST FOR FULL PROJECT FINAL REPORTS ---
  if (periodType === 'full_project' && entries.length > 0) {
    ensureSpace(64);
    page.ctx.fillStyle = '#0f172a';
    page.ctx.beginPath();
    page.ctx.roundRect(MARGIN_X, page.y, CONTENT_W, 42, 10);
    page.ctx.fill();

    setFont('bold', 20);
    drawTextAligned(
      isAr
        ? `التسلسل الزمني الكامل للمشروع (${entries.length})`
        : `Chronologie complète du projet (${entries.length})`,
      anchorX - (isAr ? 18 : -18),
      page.y + 10,
      '#ffffff'
    );
    page.y += 54;

    for (const entry of entries) {
      drawEntryCard(entry);
    }
    page.y += 12;
  }

  // --- GROUPED CATEGORY SECTIONS ---
  const sectionSpecs: { titleAr: string; titleFr: string; color: string; items: JournalEntry[] }[] = [
    { titleAr: '1. الأشغال المنجزة', titleFr: '1. Travaux réalisés', color: '#059669', items: sections.travauxRealises },
    { titleAr: '2. الأشغال المتوقفة', titleFr: '2. Travaux arrêtés', color: '#e11d48', items: sections.travauxArretes },
    { titleAr: '3. العراقيل والمشاكل والمعدات', titleFr: '3. Difficultés, obstacles et matériel', color: '#ea580c', items: sections.difficultes },
    { titleAr: '4. الاجتماعات والتعليمات', titleFr: '4. Réunions et instructions', color: '#0284c7', items: sections.reunionsInstructions },
    { titleAr: '5. التدخلات والعمال والأحداث الأخرى', titleFr: '5. Interventions, main-d’œuvre et autres', color: '#4f46e5', items: sections.autres },
    { titleAr: '6. الملاحظات العامة والظروف الجوية', titleFr: '6. Observations et météo', color: '#475569', items: sections.observations },
  ];

  for (const sec of sectionSpecs) {
    if (sec.items.length === 0) continue;

    ensureSpace(64);
    page.ctx.fillStyle = sec.color;
    page.ctx.beginPath();
    page.ctx.roundRect(MARGIN_X, page.y, CONTENT_W, 42, 10);
    page.ctx.fill();

    setFont('bold', 20);
    drawTextAligned(
      `${isAr ? sec.titleAr : sec.titleFr} (${sec.items.length})`,
      anchorX - (isAr ? 18 : -18),
      page.y + 10,
      '#ffffff'
    );
    page.y += 54;

    for (const entry of sec.items) {
      drawEntryCard(entry);
    }
    page.y += 10;
  }

  // --- ATTACHED PHOTOS SECTION ---
  if (sections.photoAttachments.length > 0) {
    ensureSpace(80);
    page.ctx.fillStyle = '#0f172a';
    page.ctx.beginPath();
    page.ctx.roundRect(MARGIN_X, page.y, CONTENT_W, 42, 10);
    page.ctx.fill();

    setFont('bold', 20);
    drawTextAligned(
      isAr
        ? `الصور الميدانية المرفقة (${sections.photoAttachments.length})`
        : `Photos de chantier jointes (${sections.photoAttachments.length})`,
      anchorX - (isAr ? 18 : -18),
      page.y + 10,
      '#ffffff'
    );
    page.y += 56;

    const colW = (CONTENT_W - 20) / 2;
    const imgBoxH = 260;

    for (let i = 0; i < sections.photoAttachments.length; i += 2) {
      ensureSpace(imgBoxH + 54);
      const pair = sections.photoAttachments.slice(i, i + 2);

      for (let col = 0; col < pair.length; col++) {
        const item = pair[col];
        const x = MARGIN_X + col * (colW + 20);
        const y = page.y;

        page.ctx.fillStyle = '#f8fafc';
        page.ctx.strokeStyle = '#cbd5e1';
        page.ctx.lineWidth = 1.5;
        page.ctx.beginPath();
        page.ctx.roundRect(x, y, colW, imgBoxH + 42, 12);
        page.ctx.fill();
        page.ctx.stroke();

        const resolvedUrl = await resolveJournalAttachmentUrl(item.attachment);
        const imgEl = resolvedUrl ? await loadImageFromUrl(resolvedUrl) : null;
        if (imgEl) {
          const pad = 8;
          const maxW = colW - pad * 2;
          const maxH = imgBoxH - pad * 2;
          const ratio = imgEl.width / Math.max(1, imgEl.height);
          let dw = maxW;
          let dh = dw / ratio;
          if (dh > maxH) {
            dh = maxH;
            dw = dh * ratio;
          }
          page.ctx.drawImage(imgEl, x + (colW - dw) / 2, y + pad + (maxH - dh) / 2, dw, dh);
        }

        setFont('bold', 14);
        page.ctx.textAlign = 'center';
        page.ctx.fillStyle = '#334155';
        const caption = `${item.entry.date} • ${item.entry.title}`.slice(0, 42);
        page.ctx.fillText(caption, x + colW / 2, y + imgBoxH + 12);
        page.ctx.textAlign = isAr ? 'right' : 'left';
      }

      page.y += imgBoxH + 58;
    }
  }

  // --- PAGE FOOTERS ---
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.ctx.strokeStyle = '#e2e8f0';
    p.ctx.lineWidth = 1.5;
    p.ctx.beginPath();
    p.ctx.moveTo(MARGIN_X, PAGE_H - 52);
    p.ctx.lineTo(PAGE_W - MARGIN_X, PAGE_H - 52);
    p.ctx.stroke();

    p.ctx.font = 'normal 14px Cairo, Tajawal, system-ui, sans-serif';
    p.ctx.fillStyle = '#64748b';
    p.ctx.textAlign = 'center';
    p.ctx.fillText(
      `MKFIBER • ${worksite.name} • ${idx + 1} / ${totalPages}`,
      PAGE_W / 2,
      PAGE_H - 40
    );
  });

  // --- COMPILE TO PDF ---
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((p, index) => {
    if (index > 0) {
      pdf.addPage('a4', 'portrait');
    }
    const imgData = p.canvas.toDataURL('image/jpeg', 0.88);
    pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const dataUri = pdf.output('datauristring');
  const safeWs = (worksite.name || 'chantier').replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_');
  const fileSuffix = periodType === 'full_project' ? `Final_${startDate}_${endDate}` : startDate;
  const fileName = `Journal_${safeWs}_${fileSuffix}_${lang.toUpperCase()}.pdf`;
  triggerSmartDownload(dataUri, fileName, 'pdf');
}
