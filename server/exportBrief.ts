import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { ChatThread, CitationRef, DocumentRecord } from './types.js';

function sanitizeWinAnsi(text: string): string {
  // Replace Unicode punctuation unsupported by Helvetica WinAnsi encoding
  return text
    .replace(/[•·]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/τ/g, 'tau')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function collectBibliography(thread: ChatThread): CitationRef[] {
  const seen = new Map<string, CitationRef>();
  for (const msg of thread.messages) {
    if (msg.role === 'assistant' && msg.citations) {
      for (const c of msg.citations) {
        const key = `${c.docId}:p${c.pageNumber}:${c.paragraphIndex}`;
        if (!seen.has(key)) seen.set(key, c);
      }
    }
  }
  return Array.from(seen.values());
}

export function generateBriefMarkdown(thread: ChatThread, documents: DocumentRecord[]): string {
  const bib = collectBibliography(thread);
  const activeDocs = documents.filter((d) => d.status === 'indexed' && d.active);
  const lines: string[] = [];

  lines.push(`# Trace AI — Verified Brief`);
  lines.push('');
  lines.push(`- **Title:** ${thread.title}`);
  lines.push(`- **Date:** ${new Date().toLocaleString()}`);
  lines.push(`- **Sources:** ${activeDocs.map((d) => `${d.label} (${d.title})`).join(', ')}`);
  lines.push(`- **Citations Checked:** ${thread.verifiedCitationClicks}`);
  lines.push(`- **Protection:** Sources only — every answer linked to exact document pages.`);
  lines.push('');
  lines.push(`---`);
  lines.push('');
  lines.push(`## Questions & Verified Answers`);
  lines.push('');

  let qNum = 0;
  for (const msg of thread.messages) {
    if (msg.role === 'user') {
      qNum += 1;
      lines.push(`### Q${qNum}: ${msg.content}`);
      lines.push('');
    } else if (msg.abstained) {
      lines.push(`> **Not found in your documents**`);
      lines.push(`> ${msg.content}`);
      lines.push('');
    } else {
      lines.push(msg.content);
      lines.push('');
    }
  }

  lines.push(`---`);
  lines.push('');
  lines.push(`## Source Quotes`);
  lines.push('');

  if (bib.length === 0) {
    lines.push(`*No document quotes referenced in this brief.*`);
  } else {
    bib.forEach((c, idx) => {
      lines.push(`${idx + 1}. **${c.badge}** — *${c.docTitle}*, Page ${c.pageNumber}`);
      lines.push(`   > "${c.exactQuote.replace(/\n/g, ' ')}"`);
      lines.push('');
    });
  }

  return lines.join('\n');
}

function wrapLines(text: string, maxChars: number): string[] {
  const clean = sanitizeWinAnsi(text).replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    if (!line) line = w;
    else if (line.length + 1 + w.length <= maxChars) line += ' ' + w;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

export async function generateBriefPdf(thread: ChatThread, documents: DocumentRecord[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Trace AI Verified Brief - ${thread.title}`);
  pdf.setAuthor('Trace AI');

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);

  const pageW = 612;
  const pageH = 792;
  const mx = 48;
  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - 54;

  const drawHeaderBar = () => {
    page.drawRectangle({ x: 0, y: pageH - 42, width: pageW, height: 42, color: rgb(0.95, 0.94, 0.99) });
    page.drawText('TRACE AI  |  VERIFIED DOCUMENT INTELLIGENCE BRIEF', {
      x: mx,
      y: pageH - 26,
      size: 8.5,
      font: bold,
      color: rgb(0.32, 0.24, 0.85),
    });
    page.drawText(new Date().toISOString().slice(0, 10), {
      x: pageW - mx - 58,
      y: pageH - 26,
      size: 8.5,
      font: regular,
      color: rgb(0.45, 0.45, 0.54),
    });
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < 54) {
      page = pdf.addPage([pageW, pageH]);
      drawHeaderBar();
      y = pageH - 68;
    }
  };

  drawHeaderBar();
  y = pageH - 76;

  // Title
  page.drawText(sanitizeWinAnsi(thread.title), {
    x: mx,
    y,
    size: 18,
    font: bold,
    color: rgb(0.05, 0.06, 0.14),
  });
  y -= 20;

  const activeDocs = documents.filter((d) => d.status === 'indexed' && d.active);
  const metaText = `Active PDFs: ${activeDocs.length}  |  Citations Checked: ${thread.verifiedCitationClicks}  |  Sources only`;
  page.drawText(sanitizeWinAnsi(metaText), {
    x: mx,
    y,
    size: 8.5,
    font: regular,
    color: rgb(0.42, 0.44, 0.52),
  });
  y -= 16;
  page.drawLine({
    start: { x: mx, y },
    end: { x: pageW - mx, y },
    thickness: 1,
    color: rgb(0.42, 0.27, 1),
  });
  y -= 24;

  // Q&A Section
  let qIndex = 0;
  for (const msg of thread.messages) {
    if (msg.role === 'user') {
      qIndex += 1;
      ensureSpace(40);
      const qLines = wrapLines(`Q${qIndex}: ${msg.content}`, 82);
      for (const l of qLines) {
        page.drawText(l, { x: mx, y, size: 11.5, font: bold, color: rgb(0.06, 0.07, 0.15) });
        y -= 15;
      }
      y -= 4;
    } else if (msg.abstained) {
      ensureSpace(44);
      page.drawRectangle({ x: mx, y: y - 28, width: pageW - mx * 2, height: 38, color: rgb(1, 0.96, 0.9) });
      page.drawText('NOT FOUND IN YOUR DOCUMENTS', {
        x: mx + 10,
        y: y - 4,
        size: 9,
        font: bold,
        color: rgb(0.7, 0.42, 0.05),
      });
      page.drawText('No supporting evidence was found in the active files.', {
        x: mx + 10,
        y: y - 18,
        size: 8.5,
        font: regular,
        color: rgb(0.45, 0.3, 0.1),
      });
      y -= 44;
    } else {
      ensureSpace(18);
      const bodyLines = wrapLines(msg.content, 92);
      for (const l of bodyLines) {
        ensureSpace(14);
        page.drawText(l, { x: mx, y, size: 9.8, font: regular, color: rgb(0.16, 0.17, 0.22) });
        y -= 13.5;
      }
      y -= 12;
    }
  }

  // Bibliography
  const bib = collectBibliography(thread);
  ensureSpace(48);
  y -= 8;
  page.drawLine({ start: { x: mx, y }, end: { x: pageW - mx, y }, thickness: 0.75, color: rgb(0.84, 0.85, 0.9) });
  y -= 20;
  page.drawText('Numbered Source Bibliography & Exact Quotes', {
    x: mx,
    y,
    size: 13,
    font: bold,
    color: rgb(0.06, 0.07, 0.15),
  });
  y -= 20;

  if (bib.length === 0) {
    page.drawText('No verified document citations referenced.', {
      x: mx,
      y,
      size: 9.5,
      font: italic,
      color: rgb(0.45, 0.46, 0.54),
    });
  } else {
    bib.forEach((c, idx) => {
      ensureSpace(42);
      const header = `[${idx + 1}] ${c.badge} - ${c.docTitle}, Page ${c.pageNumber}`;
      for (const hl of wrapLines(header, 90)) {
        page.drawText(hl, { x: mx, y, size: 9, font: bold, color: rgb(0.24, 0.18, 0.68) });
        y -= 12;
      }
      for (const ql of wrapLines(`"${c.exactQuote}"`, 94)) {
        ensureSpace(12);
        page.drawText(ql, { x: mx + 12, y, size: 8.5, font: italic, color: rgb(0.28, 0.29, 0.36) });
        y -= 11.5;
      }
      y -= 8;
    });
  }

  // Add page numbers
  const pages = pdf.getPages();
  pages.forEach((p, idx) => {
    p.drawText(`Page ${idx + 1} of ${pages.length}  -  Generated by Trace AI`, {
      x: mx,
      y: 24,
      size: 7.5,
      font: regular,
      color: rgb(0.55, 0.56, 0.62),
    });
  });

  return pdf.save();
}
