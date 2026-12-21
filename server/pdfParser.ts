import fs from 'node:fs';
import path from 'node:path';
import type {
  DocumentChunk,
  DocumentPage,
  DocumentParagraph,
  DocErrorCode,
} from './types.js';
import { buildTermFreqs, embedTexts } from './embeddings.js';

export class PdfIngestionError extends Error {
  code: DocErrorCode;
  constructor(code: DocErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // Conservative subword approximation (~1.3 tokens per whitespace word)
  return Math.max(1, Math.round(words * 1.3));
}

export function truncateAtWord(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const out = lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return out.replace(/[,;:\-]+$/, '').trim() + '…';
}

function splitParagraphsFromItems(
  items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>,
  pageHeight: number
): DocumentParagraph[] {
  // Group text items into visual lines by vertical Y coordinate (transform[5])
  type LineRec = { y: number; text: string };
  const lines: LineRec[] = [];
  const h = pageHeight || 792;

  for (const it of items) {
    const str = it.str || '';
    if (!str.trim()) continue;
    const y = Array.isArray(it.transform) ? it.transform[5] : 0;
    // Skip repeating running header band (top 60pt) and footer band (bottom 52pt)
    if (y > h - 60 || y < 52) continue;

    const existing = lines.find((l) => Math.abs(l.y - y) < 3.5);
    if (existing) {
      existing.text += (existing.text.endsWith(' ') || str.startsWith(' ') ? '' : ' ') + str;
    } else {
      lines.push({ y, text: str });
    }
  }

  // Sort top-to-bottom (higher PDF Y first)
  lines.sort((a, b) => b.y - a.y);

  // Merge adjacent lines into semantic paragraphs based on vertical gap
  const paragraphs: DocumentParagraph[] = [];
  let buffer: string[] = [];
  let paraStartY = 0;
  let prevY = 0;

  const flush = () => {
    const joined = buffer.join(' ').replace(/\s+/g, ' ').trim();
    if (
      joined.length >= 12 &&
      !/^Page\s+\d+\s+of\s+\d+$/i.test(joined) &&
      !/^Trace AI Verified Corpus/i.test(joined) &&
      !/Effective:\s+[A-Z][a-z]+\s+\d+,\s+\d{4}$/i.test(joined)
    ) {
      // Convert PDF bottom-origin Y to top-origin ratios [0..1]
      const yStartRatio = Math.max(0, Math.min(0.95, 1 - (paraStartY + 11) / h));
      const yEndRatio = Math.max(yStartRatio + 0.035, Math.min(0.96, 1 - (prevY - 5) / h));
      paragraphs.push({
        paragraphIndex: paragraphs.length + 1,
        text: joined,
        yStartRatio: Number(yStartRatio.toFixed(3)),
        yEndRatio: Number(yEndRatio.toFixed(3)),
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const cleaned = line.text.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    if (buffer.length === 0) {
      buffer.push(cleaned);
      paraStartY = line.y;
      prevY = line.y;
    } else {
      const gap = Math.abs(prevY - line.y);
      const prevLine = buffer[buffer.length - 1] || '';
      const startsNewClause = /^(?:Section|Clause|Appendix|\d+\.)\s+\d*(?:\.\d+)?\s+[A-Z]/.test(cleaned);
      const prevWasHeading =
        prevLine.length < 90 &&
        !/[.!?]$/.test(prevLine) &&
        /^(?:Section|Clause|Appendix|\d+\.|Abstract|A\.\d)/i.test(prevLine);
      if (gap > 20 || (startsNewClause && prevWasHeading)) {
        flush();
        buffer.push(cleaned);
        paraStartY = line.y;
      } else {
        buffer.push(cleaned);
      }
      prevY = line.y;
    }
  }
  flush();

  return paragraphs;
}

/**
 * Extracts pages & paragraphs from a binary PDF using pdfjs-dist.
 * Detects password-protected PDFs and scanned image-only PDFs (OCR excluded in v1).
 */
export async function extractPdfPages(filePath: string): Promise<{
  pageCount: number;
  pages: DocumentPage[];
  totalChars: number;
}> {
  const rawBytes = fs.readFileSync(filePath);
  const header = rawBytes.subarray(0, 1024).toString('latin1');
  if (!header.includes('%PDF-')) {
    throw new PdfIngestionError(
      'ERROR_INVALID_PDF',
      'Invalid PDF file — missing standard PDF header signature.'
    );
  }

  // Fast check for encrypted dictionary if pdfjs throws or hangs
  const pdfTextLatin = rawBytes.toString('latin1');
  if (/\/Encrypt\s+\d+\s+\d+\s+R/.test(pdfTextLatin) || /\/Encrypt\s*<</.test(pdfTextLatin)) {
    throw new PdfIngestionError(
      'ERROR_PASSWORD_PROTECTED',
      'Password-protected PDF detected. Encrypted files cannot be indexed — please unlock the PDF before uploading.'
    );
  }

  // Dynamic import of pdfjs-dist legacy Node build
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const uint8 = new Uint8Array(rawBytes);

  let pdfDoc: any;
  try {
    const task = pdfjs.getDocument({
      data: uint8,
      verbosity: 0,
      useSystemFonts: true,
      disableFontFace: true,
    });
    pdfDoc = await task.promise;
  } catch (err: any) {
    const name = err?.name || '';
    const msg = String(err?.message || err || '');
    if (name === 'PasswordException' || /password|encrypt/i.test(msg)) {
      throw new PdfIngestionError(
        'ERROR_PASSWORD_PROTECTED',
        'Password-protected PDF detected. Encrypted files cannot be indexed — please unlock the PDF before uploading.'
      );
    }
    throw new PdfIngestionError(
      'ERROR_INVALID_PDF',
      `Unable to parse PDF structure: ${msg.slice(0, 120)}`
    );
  }

  const pageCount: number = pdfDoc.numPages || 0;
  if (pageCount === 0) {
    throw new PdfIngestionError('ERROR_INVALID_PDF', 'This PDF contains zero pages.');
  }

  const pages: DocumentPage[] = [];
  let totalChars = 0;

  for (let p = 1; p <= pageCount; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = (content.items || []) as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>;
    const paragraphs = splitParagraphsFromItems(items, viewport.height);
    const pageText = paragraphs.map((pr) => pr.text).join('\n\n').trim();
    totalChars += pageText.replace(/\s+/g, '').length;
    pages.push({ pageNumber: p, text: pageText, paragraphs });
  }

  try {
    await pdfDoc.destroy();
  } catch {
    // ignore cleanup errors
  }

  // Scanned image-only check (F1: OCR excluded from v1 scope)
  const charsPerPage = totalChars / Math.max(1, pageCount);
  if (totalChars < 24 || charsPerPage < 15) {
    throw new PdfIngestionError(
      'ERROR_SCANNED_OCR_EXCLUDED',
      'Scanned image-only PDF detected (no selectable text layer). OCR is excluded from v1 scope — please upload a text-selectable PDF.'
    );
  }

  return { pageCount, pages, totalChars };
}

/**
 * 512-token semantic chunker with 15% sliding overlap (77 tokens).
 * Preserves doc_id, page_number, and paragraph_index metadata per F1.
 * Keeps each page cleanly anchored so citations point to the exact page!
 */
export async function chunkAndEmbedPages(opts: {
  docId: string;
  docLabel: string;
  docTitle: string;
  pages: DocumentPage[];
  targetTokens?: number;
  overlapRatio?: number;
  embeddingProvider: 'local' | 'openai' | 'gemini';
  embeddingApiKey?: string;
  onProgress?: (stage: 'chunking' | 'embedding', pct: number, msg: string) => void;
}): Promise<{ chunks: DocumentChunk[]; avgTokensPerChunk: number }> {
  const targetTokens = opts.targetTokens || 512;
  const overlapRatio = opts.overlapRatio ?? 0.15;
  const overlapTokens = Math.round(targetTokens * overlapRatio);

  opts.onProgress?.('chunking', 55, `Chunking ${opts.pages.length} pages into ${targetTokens}-token windows (15% overlap)…`);

  const rawChunks: Array<{
    pageNumber: number;
    paragraphIndex: number;
    text: string;
    tokenCount: number;
    preview: string;
  }> = [];

  for (const page of opts.pages) {
    // Strip tiny running header/footer artifacts from chunk body for cleaner retrieval
    const cleanParas = page.paragraphs.filter((pr) => {
      const t = pr.text.trim();
      if (/^Page\s+\d+\s+of\s+\d+$/i.test(t)) return false;
      if (/^Trace AI Verified Corpus/i.test(t)) return false;
      if (t.length < 18) return false;
      return true;
    });

    const sourceParas = cleanParas.length > 0 ? cleanParas : page.paragraphs;
    if (sourceParas.length === 0) continue;

    // Group paragraphs within the page into up to `targetTokens` semantic chunks with `overlapTokens` carry-over
    let bucketText: string[] = [];
    let bucketTokens = 0;
    let firstParaIdx = sourceParas[0].paragraphIndex;
    let carryWords: string[] = [];

    for (const para of sourceParas) {
      const pTokens = estimateTokens(para.text);
      if (bucketTokens > 0 && bucketTokens + pTokens > targetTokens) {
        const joined = [...carryWords, ...bucketText].join('\n\n').trim();
        const toks = estimateTokens(joined);
        rawChunks.push({
          pageNumber: page.pageNumber,
          paragraphIndex: firstParaIdx,
          text: joined,
          tokenCount: toks,
          preview: truncateAtWord(joined, 190),
        });

        // Compute 15% overlap tail words for continuity
        const allWords = joined.split(/\s+/);
        const keepWords = Math.min(allWords.length, Math.max(12, Math.round(overlapTokens / 1.3)));
        carryWords = allWords.slice(-keepWords);
        bucketText = [para.text];
        bucketTokens = pTokens + Math.round(carryWords.length * 1.3);
        firstParaIdx = para.paragraphIndex;
      } else {
        bucketText.push(para.text);
        bucketTokens += pTokens;
      }
    }

    if (bucketText.length > 0) {
      const joined = (carryWords.length > 0 ? [carryWords.join(' '), ...bucketText] : bucketText)
        .join('\n\n')
        .trim();
      const toks = estimateTokens(joined);
      rawChunks.push({
        pageNumber: page.pageNumber,
        paragraphIndex: firstParaIdx,
        text: joined,
        tokenCount: toks,
        preview: truncateAtWord(joined, 190),
      });
    }
  }

  opts.onProgress?.('embedding', 78, `Computing dense vectors for ${rawChunks.length} chunks (${opts.embeddingProvider})…`);

  const texts = rawChunks.map((rc) => rc.text);
  const { vectors, source } = await embedTexts(texts, opts.embeddingProvider, opts.embeddingApiKey);

  const chunks: DocumentChunk[] = rawChunks.map((rc, idx) => {
    const { termFreqs, termCount } = buildTermFreqs(rc.text);
    return {
      id: `${opts.docId}-ch-${idx + 1}`,
      docId: opts.docId,
      docLabel: opts.docLabel,
      docTitle: opts.docTitle,
      pageNumber: rc.pageNumber,
      paragraphIndex: rc.paragraphIndex,
      chunkIndex: idx + 1,
      tokenCount: rc.tokenCount,
      text: rc.text,
      preview: rc.preview,
      embedding: vectors[idx],
      embeddingSource: source,
      termFreqs,
      termCount,
    };
  });

  const avgTokensPerChunk =
    chunks.length > 0
      ? Math.round(chunks.reduce((sum, c) => sum + c.tokenCount, 0) / chunks.length)
      : 0;

  return { chunks, avgTokensPerChunk };
}
