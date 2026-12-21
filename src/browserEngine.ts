import type {
  ChatMessage,
  ChatThread,
  ChunkView,
  DocumentPage,
  DocumentParagraph,
  DocumentRecord,
  EvalSuiteSummary,
  LLMProvider,
  QueryScope,
  RetrievedCandidate,
  TelemetryStats,
  WorkspaceSettings,
  WorkspaceSnapshot,
} from './types';
import type { DocumentChunk } from '../server/types';
import { buildTermFreqs, embedTexts } from '../server/embeddings';
import { hybridRetrieve } from '../server/retriever';
import { generateGroundedAnswer } from '../server/llm';
import { runGoldenEvaluation } from '../server/evalDataset';
import { generateBriefMarkdown, generateBriefPdf } from '../server/exportBrief';

const STORAGE_KEY = 'trace_ai_workspace_v1';

interface LocalState extends WorkspaceSnapshot {
  chunks: DocumentChunk[];
}

const blobUrlMap = new Map<string, string>();
let stateCache: LocalState | null = null;
let initPromise: Promise<LocalState> | null = null;

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function persist(st: LocalState): void {
  try {
    // Store everything except huge uploaded blob URLs; if quota exceeded, skip chunks persistence gracefully
    const slim = {
      ...st,
      documents: st.documents.map((d) => ({
        ...d,
        fileUrl: d.isSample ? d.fileUrl : undefined,
      })),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // localStorage quota full on very large PDFs — keep running cleanly in memory
  }
}

async function ensureState(): Promise<LocalState> {
  if (stateCache) return stateCache;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as LocalState;
        if (parsed.documents?.length && parsed.chunks?.length) {
          // Ensure sample PDFs keep valid static URLs
          for (const d of parsed.documents) {
            if (d.isSample && !d.fileUrl) d.fileUrl = `/samples/${d.fileName}`;
          }
          stateCache = parsed;
          return parsed;
        }
      }
    } catch {
      // ignore corrupted local storage
    }

    const res = await fetch('/seed-corpus.json');
    if (!res.ok) throw new Error('Unable to load starter documents.');
    const seed = (await res.json()) as LocalState;
    stateCache = seed;
    persist(seed);
    return seed;
  })();

  return initPromise;
}

function snapshot(st: LocalState): WorkspaceSnapshot {
  return {
    documents: st.documents.map((d) => ({
      ...d,
      fileUrl: blobUrlMap.get(d.id) || d.fileUrl,
    })),
    threads: st.threads,
    settings: st.settings,
    telemetry: st.telemetry,
    lastEval: st.lastEval,
    envStatus: st.envStatus,
    limits: st.limits,
  };
}

function assignLabels(st: LocalState): void {
  let num = 1;
  for (const d of st.documents) {
    if (d.status !== 'error') {
      const lbl = `Doc ${num++}`;
      if (d.label !== lbl) {
        d.label = lbl;
        for (const ch of st.chunks) {
          if (ch.docId === d.id) ch.docLabel = lbl;
        }
      }
    } else {
      d.label = 'Err';
    }
  }
}

function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words * 1.3));
}

function truncateAtWord(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const sp = cut.lastIndexOf(' ');
  return (sp > maxLen * 0.55 ? cut.slice(0, sp) : cut).replace(/[,;:\-]+$/, '').trim() + '…';
}

function splitParagraphsFromItems(
  items: Array<{ str?: string; transform?: number[] }>,
  pageHeight: number
): DocumentParagraph[] {
  const lines: Array<{ y: number; text: string }> = [];
  const h = pageHeight || 792;
  for (const it of items) {
    const str = it.str || '';
    if (!str.trim()) continue;
    const y = Array.isArray(it.transform) ? it.transform[5] : 0;
    if (y > h - 60 || y < 52) continue;
    const existing = lines.find((l) => Math.abs(l.y - y) < 3.5);
    if (existing) existing.text += (existing.text.endsWith(' ') || str.startsWith(' ') ? '' : ' ') + str;
    else lines.push({ y, text: str });
  }
  lines.sort((a, b) => b.y - a.y);

  const paragraphs: DocumentParagraph[] = [];
  let buffer: string[] = [];
  let startY = 0;
  let prevY = 0;

  const flush = () => {
    const joined = buffer.join(' ').replace(/\s+/g, ' ').trim();
    if (joined.length >= 12) {
      const yStartRatio = Math.max(0, Math.min(0.95, 1 - (startY + 11) / h));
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
      startY = line.y;
      prevY = line.y;
    } else {
      const gap = Math.abs(prevY - line.y);
      if (gap > 20) {
        flush();
        buffer.push(cleaned);
        startY = line.y;
      } else {
        buffer.push(cleaned);
      }
      prevY = line.y;
    }
  }
  flush();
  return paragraphs;
}

async function loadBrowserPdfjs() {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
  return pdfjs;
}

async function buildChunksFromPages(
  docId: string,
  docLabel: string,
  docTitle: string,
  pages: DocumentPage[],
  embeddingProvider: 'local' | 'openai' | 'gemini',
  embeddingApiKey?: string
): Promise<{ chunks: DocumentChunk[]; avgTokensPerChunk: number }> {
  const targetTokens = 512;
  const overlapTokens = Math.round(targetTokens * 0.15);
  const rawChunks: Array<{
    pageNumber: number;
    paragraphIndex: number;
    text: string;
    tokenCount: number;
    preview: string;
  }> = [];

  for (const pg of pages) {
    const paras = pg.paragraphs.filter((pr) => pr.text.trim().length >= 18);
    const src = paras.length > 0 ? paras : pg.paragraphs;
    if (src.length === 0) continue;

    let bucket: string[] = [];
    let bucketTokens = 0;
    let firstIdx = src[0].paragraphIndex;
    let carry: string[] = [];

    for (const pr of src) {
      const pTok = estimateTokens(pr.text);
      if (bucketTokens > 0 && bucketTokens + pTok > targetTokens) {
        const joined = [...carry, ...bucket].join('\n\n').trim();
        rawChunks.push({
          pageNumber: pg.pageNumber,
          paragraphIndex: firstIdx,
          text: joined,
          tokenCount: estimateTokens(joined),
          preview: truncateAtWord(joined, 190),
        });
        const allWords = joined.split(/\s+/);
        carry = allWords.slice(-Math.min(allWords.length, Math.max(12, Math.round(overlapTokens / 1.3))));
        bucket = [pr.text];
        bucketTokens = pTok + Math.round(carry.length * 1.3);
        firstIdx = pr.paragraphIndex;
      } else {
        bucket.push(pr.text);
        bucketTokens += pTok;
      }
    }
    if (bucket.length > 0) {
      const joined = (carry.length > 0 ? [carry.join(' '), ...bucket] : bucket).join('\n\n').trim();
      rawChunks.push({
        pageNumber: pg.pageNumber,
        paragraphIndex: firstIdx,
        text: joined,
        tokenCount: estimateTokens(joined),
        preview: truncateAtWord(joined, 190),
      });
    }
  }

  const { vectors, source } = await embedTexts(
    rawChunks.map((rc) => rc.text),
    embeddingProvider,
    embeddingApiKey
  );

  const chunks: DocumentChunk[] = rawChunks.map((rc, i) => {
    const { termFreqs, termCount } = buildTermFreqs(rc.text);
    return {
      id: `${docId}-ch-${i + 1}`,
      docId,
      docLabel,
      docTitle,
      pageNumber: rc.pageNumber,
      paragraphIndex: rc.paragraphIndex,
      chunkIndex: i + 1,
      tokenCount: rc.tokenCount,
      text: rc.text,
      preview: rc.preview,
      embedding: vectors[i],
      embeddingSource: source,
      termFreqs,
      termCount,
    };
  });

  const avgTokensPerChunk =
    chunks.length > 0
      ? Math.round(chunks.reduce((s, c) => s + c.tokenCount, 0) / chunks.length)
      : 0;
  return { chunks, avgTokensPerChunk };
}

export const browserEngine = {
  getDocumentFileUrl: async (id: string): Promise<string | null> => {
    const st = await ensureState();
    return blobUrlMap.get(id) || st.documents.find((d) => d.id === id)?.fileUrl || null;
  },

  getWorkspace: async (): Promise<WorkspaceSnapshot> => {
    const st = await ensureState();
    return snapshot(st);
  },

  resetWorkspace: async (): Promise<WorkspaceSnapshot> => {
    localStorage.removeItem(STORAGE_KEY);
    blobUrlMap.clear();
    stateCache = null;
    initPromise = null;
    const st = await ensureState();
    return snapshot(st);
  },

  getDocuments: async () => {
    const st = await ensureState();
    return { documents: snapshot(st).documents };
  },

  uploadDocument: async (
    file: File,
    embeddingProvider?: 'local' | 'openai' | 'gemini',
    embeddingApiKey?: string
  ): Promise<DocumentRecord> => {
    const st = await ensureState();
    const validCount = st.documents.filter((d) => d.status !== 'error').length;
    if (validCount >= st.limits.maxDocuments) {
      throw new Error(`Workspace limit reached (max ${st.limits.maxDocuments} PDFs).`);
    }

    const docId = uid('doc');
    const cleanTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || file.name;
    const rec: DocumentRecord = {
      id: docId,
      label: `Doc ${validCount + 1}`,
      title: cleanTitle,
      fileName: file.name,
      fileSizeBytes: file.size,
      pageCount: 0,
      chunkCount: 0,
      active: true,
      status: 'parsing',
      progress: 22,
      statusMessage: 'Preparing document…',
      uploadedAt: new Date().toISOString(),
      colorIndex: st.documents.length % 5,
      avgTokensPerChunk: 0,
      overlapRatio: 0.15,
      pages: [],
    };
    st.documents.push(rec);

    // Parse & index cleanly right inside the browser
    (async () => {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const header = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
        if (!header.includes('%PDF-')) {
          throw { code: 'ERROR_INVALID_PDF', message: 'Invalid PDF file format.' };
        }
        const pdfjs = await loadBrowserPdfjs();
        let pdfDoc: any;
        try {
          pdfDoc = await pdfjs.getDocument({ data: bytes.slice(0) }).promise;
        } catch (err: any) {
          if (err?.name === 'PasswordException' || /password|encrypt/i.test(String(err?.message || ''))) {
            throw {
              code: 'ERROR_PASSWORD_PROTECTED',
              message: 'This PDF is password-protected. Please unlock it and upload again.',
            };
          }
          throw { code: 'ERROR_INVALID_PDF', message: 'Could not read this PDF file.' };
        }

        const pageCount = pdfDoc.numPages || 0;
        const pages: DocumentPage[] = [];
        let totalChars = 0;

        for (let p = 1; p <= pageCount; p++) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const paragraphs = splitParagraphsFromItems(content.items as any[], vp.height);
          const pageText = paragraphs.map((pr) => pr.text).join('\n\n').trim();
          totalChars += pageText.replace(/\s+/g, '').length;
          pages.push({ pageNumber: p, text: pageText, paragraphs });
        }
        await pdfDoc.destroy();

        if (totalChars < 24 || totalChars / Math.max(1, pageCount) < 15) {
          throw {
            code: 'ERROR_SCANNED_OCR_EXCLUDED',
            message: 'No selectable text found. Scanned image-only PDFs are not supported yet.',
          };
        }

        rec.pageCount = pageCount;
        rec.pages = pages;
        rec.status = 'embedding';
        rec.progress = 72;
        rec.statusMessage = 'Indexing pages…';

        const { chunks, avgTokensPerChunk } = await buildChunksFromPages(
          rec.id,
          rec.label,
          rec.title,
          pages,
          embeddingProvider || st.settings.embeddingProvider,
          embeddingApiKey
        );

        const blobUrl = URL.createObjectURL(file);
        blobUrlMap.set(rec.id, blobUrl);
        rec.fileUrl = blobUrl;
        rec.chunkCount = chunks.length;
        rec.avgTokensPerChunk = avgTokensPerChunk;
        rec.status = 'indexed';
        rec.progress = 100;
        rec.statusMessage = 'Searchable';
        st.chunks = st.chunks.filter((c) => c.docId !== rec.id).concat(chunks);
        assignLabels(st);
        persist(st);
      } catch (err: any) {
        rec.status = 'error';
        rec.active = false;
        rec.progress = 100;
        rec.errorCode = err?.code || 'ERROR_INTERNAL';
        rec.errorMessage = err?.message || 'Could not process PDF.';
        rec.statusMessage =
          rec.errorCode === 'ERROR_PASSWORD_PROTECTED'
            ? 'Password-protected'
            : rec.errorCode === 'ERROR_SCANNED_OCR_EXCLUDED'
              ? 'No readable text'
              : 'Could not open PDF';
        assignLabels(st);
        persist(st);
      }
    })();

    return { ...rec };
  },

  updateDocument: async (id: string, patch: { active?: boolean; title?: string }) => {
    const st = await ensureState();
    const doc = st.documents.find((d) => d.id === id);
    if (!doc) throw new Error('Document not found');
    if (typeof patch.active === 'boolean' && doc.status === 'indexed') doc.active = patch.active;
    if (patch.title?.trim()) {
      doc.title = patch.title.trim();
      for (const ch of st.chunks) if (ch.docId === id) ch.docTitle = doc.title;
    }
    persist(st);
    return { document: { ...doc, fileUrl: blobUrlMap.get(id) || doc.fileUrl } };
  },

  reindexDocument: async (id: string, embeddingProvider?: 'local' | 'openai' | 'gemini', embeddingApiKey?: string) => {
    const st = await ensureState();
    const doc = st.documents.find((d) => d.id === id);
    if (!doc) throw new Error('Document not found');
    const { chunks, avgTokensPerChunk } = await buildChunksFromPages(
      doc.id,
      doc.label,
      doc.title,
      doc.pages,
      embeddingProvider || st.settings.embeddingProvider,
      embeddingApiKey
    );
    st.chunks = st.chunks.filter((c) => c.docId !== doc.id).concat(chunks);
    doc.chunkCount = chunks.length;
    doc.avgTokensPerChunk = avgTokensPerChunk;
    persist(st);
    return { document: { ...doc, fileUrl: blobUrlMap.get(id) || doc.fileUrl } };
  },

  deleteDocument: async (id: string) => {
    const st = await ensureState();
    st.documents = st.documents.filter((d) => d.id !== id);
    st.chunks = st.chunks.filter((c) => c.docId !== id);
    const oldUrl = blobUrlMap.get(id);
    if (oldUrl) {
      URL.revokeObjectURL(oldUrl);
      blobUrlMap.delete(id);
    }
    assignLabels(st);
    persist(st);
    return { documents: snapshot(st).documents };
  },

  getDocumentChunks: async (id: string): Promise<{ chunks: ChunkView[] }> => {
    const st = await ensureState();
    return {
      chunks: st.chunks
        .filter((c) => c.docId === id)
        .map(({ embedding, termFreqs, ...meta }) => ({
          ...meta,
          embeddingDim: embedding?.length || 0,
        })),
    };
  },

  createThread: async (payload?: { title?: string; scope?: QueryScope; selectedDocId?: string | null }) => {
    const st = await ensureState();
    const now = new Date().toISOString();
    const thread: ChatThread = {
      id: uid('thread'),
      title: payload?.title || 'New chat',
      createdAt: now,
      updatedAt: now,
      scope: payload?.scope || 'all',
      selectedDocId: payload?.selectedDocId || st.documents.find((d) => d.active)?.id || null,
      messages: [],
      verifiedCitationClicks: 0,
    };
    st.threads.unshift(thread);
    st.telemetry.totalSessions = st.threads.length;
    persist(st);
    return { thread };
  },

  updateThread: async (id: string, patch: { title?: string; scope?: QueryScope; selectedDocId?: string | null }) => {
    const st = await ensureState();
    const t = st.threads.find((th) => th.id === id);
    if (!t) throw new Error('Chat not found');
    if (patch.title) t.title = patch.title;
    if (patch.scope) t.scope = patch.scope;
    if ('selectedDocId' in patch) t.selectedDocId = patch.selectedDocId || null;
    t.updatedAt = new Date().toISOString();
    persist(st);
    return { thread: t };
  },

  deleteThread: async (id: string) => {
    const st = await ensureState();
    st.threads = st.threads.filter((t) => t.id !== id);
    persist(st);
    return { threads: st.threads };
  },

  streamChat: async (
    payload: {
      threadId?: string | null;
      query: string;
      scope: QueryScope;
      selectedDocId?: string | null;
      provider: LLMProvider;
      model: string;
      apiKey?: string;
      embeddingProvider: 'local' | 'openai' | 'gemini';
      embeddingApiKey?: string;
      abstainThreshold: number;
      hybridAlpha: number;
    },
    handlers: {
      onMeta?: (data: { threadId: string; threadTitle: string; userMessage: ChatMessage }) => void;
      onRetrieval?: (data: {
        candidates: RetrievedCandidate[];
        top1CosineScore: number;
        thresholdUsed: number;
        abstained: boolean;
        latencyMs: number;
        embeddingSource: string;
      }) => void;
      onToken?: (token: string) => void;
      onFinal?: (data: { assistantMessage: ChatMessage; telemetry: TelemetryStats }) => void;
      onError?: (message: string) => void;
    }
  ) => {
    try {
      const st = await ensureState();
      const query = payload.query.trim();
      if (!query) {
        handlers.onError?.('Please enter a question.');
        return;
      }

      let thread = st.threads.find((t) => t.id === payload.threadId);
      if (!thread) {
        const now = new Date().toISOString();
        thread = {
          id: uid('thread'),
          title: query.length > 40 ? query.slice(0, 37) + '…' : query,
          createdAt: now,
          updatedAt: now,
          scope: payload.scope,
          selectedDocId: payload.selectedDocId || null,
          messages: [],
          verifiedCitationClicks: 0,
        };
        st.threads.unshift(thread);
        st.telemetry.totalSessions = st.threads.length;
      } else if (thread.messages.length === 0) {
        thread.title = query.length > 40 ? query.slice(0, 37) + '…' : query;
      }

      const userMsg: ChatMessage = {
        id: uid('m'),
        role: 'user',
        content: query,
        createdAt: new Date().toISOString(),
        scope: payload.scope,
        scopedDocId: payload.scope === 'selected' ? payload.selectedDocId : null,
      };
      thread.messages.push(userMsg);
      handlers.onMeta?.({ threadId: thread.id, threadTitle: thread.title, userMessage: userMsg });

      const retrieval = await hybridRetrieve(query, st.documents as any, st.chunks, {
        alpha: payload.hybridAlpha,
        topK: st.settings.topK,
        scope: payload.scope,
        selectedDocId: payload.selectedDocId,
        embeddingProvider: payload.embeddingProvider,
        embeddingApiKey: payload.embeddingApiKey,
      });

      const abstained =
        retrieval.candidates.length === 0 || retrieval.top1CosineScore < payload.abstainThreshold;

      handlers.onRetrieval?.({
        candidates: retrieval.candidates,
        top1CosineScore: retrieval.top1CosineScore,
        thresholdUsed: payload.abstainThreshold,
        abstained,
        latencyMs: retrieval.latencyMs,
        embeddingSource: retrieval.embeddingSource,
      });

      st.telemetry.totalQueries += 1;

      if (abstained) {
        st.telemetry.totalAbstentions += 1;
        const abstainMsg: ChatMessage = {
          id: uid('m'),
          role: 'assistant',
          content: 'No verified evidence found in your uploaded documents for this query.',
          createdAt: new Date().toISOString(),
          abstained: true,
          top1CosineScore: retrieval.top1CosineScore,
          thresholdUsed: payload.abstainThreshold,
          candidates: retrieval.candidates,
          faithfulnessScore: 100,
          uncitedSentenceCount: 0,
        };
        thread.messages.push(abstainMsg);
        persist(st);
        handlers.onFinal?.({ assistantMessage: abstainMsg, telemetry: { ...st.telemetry } });
        return;
      }

      const generated = await generateGroundedAnswer({
        query,
        candidates: retrieval.candidates,
        provider: payload.provider,
        model: payload.model,
        apiKey: payload.apiKey,
        onToken: handlers.onToken,
      });

      const assistantMsg: ChatMessage = {
        id: uid('m'),
        role: 'assistant',
        content: generated.content,
        createdAt: new Date().toISOString(),
        segments: generated.segments,
        citations: generated.citations,
        abstained: false,
        top1CosineScore: retrieval.top1CosineScore,
        thresholdUsed: payload.abstainThreshold,
        candidates: retrieval.candidates,
        xmlContextPreview: generated.xmlContextPreview,
        injectionNeutralizedCount: generated.injectionNeutralizedCount,
        engineUsed: generated.engineUsed,
        provider: generated.provider,
        model: generated.model,
        ttftMs: generated.ttftMs + retrieval.latencyMs,
        citationMapMs: generated.citationMapMs + retrieval.latencyMs,
        faithfulnessScore: generated.faithfulnessScore,
        uncitedSentenceCount: generated.uncitedSentenceCount,
      };
      thread.messages.push(assistantMsg);
      thread.updatedAt = new Date().toISOString();
      st.telemetry.promptInjectionsBlocked += generated.injectionNeutralizedCount;
      st.telemetry.avgTtftMs = Math.max(12, Math.round(assistantMsg.ttftMs || 20));
      persist(st);
      handlers.onFinal?.({ assistantMessage: assistantMsg, telemetry: { ...st.telemetry } });
    } catch (err: any) {
      handlers.onError?.(err?.message || 'Unable to answer question.');
    }
  },

  recordCitationClick: async (threadId: string, jumpLatencyMs: number) => {
    const st = await ensureState();
    const thread = st.threads.find((t) => t.id === threadId);
    st.telemetry.totalCitationClicks += 1;
    st.telemetry.lastJumpLatencyMs = Math.max(8, Math.round(jumpLatencyMs));
    if (thread) {
      if (thread.verifiedCitationClicks === 0) st.telemetry.sessionsWithCitationClick += 1;
      thread.verifiedCitationClicks += 1;
    }
    st.telemetry.totalSessions = Math.max(1, st.threads.length);
    persist(st);
    return { telemetry: { ...st.telemetry } };
  },

  setFeedback: async (threadId: string, messageId: string, feedback: 'up' | 'down' | null) => {
    const st = await ensureState();
    const msg = st.threads.find((t) => t.id === threadId)?.messages.find((m) => m.id === messageId);
    if (!msg) throw new Error('Message not found');
    msg.feedback = feedback;
    persist(st);
    return { message: msg };
  },

  exportMarkdown: async (threadId: string) => {
    const st = await ensureState();
    const thread = st.threads.find((t) => t.id === threadId);
    if (!thread) throw new Error('Chat not found');
    return {
      fileName: `${thread.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}_Brief.md`,
      markdown: generateBriefMarkdown(thread as any, st.documents as any),
    };
  },

  exportPdfBlob: async (threadId: string) => {
    const st = await ensureState();
    const thread = st.threads.find((t) => t.id === threadId);
    if (!thread) throw new Error('Chat not found');
    const bytes = await generateBriefPdf(thread as any, st.documents as any);
    return {
      blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }),
      fileName: `${thread.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}_Brief.pdf`,
    };
  },

  runEval: async (embeddingApiKey?: string): Promise<{ summary: EvalSuiteSummary }> => {
    const st = await ensureState();
    const summary = await runGoldenEvaluation(
      st.documents as any,
      st.chunks,
      st.settings as any,
      embeddingApiKey
    );
    st.lastEval = summary;
    persist(st);
    return { summary };
  },

  updateSettings: async (patch: Partial<WorkspaceSettings>) => {
    const st = await ensureState();
    st.settings = {
      ...st.settings,
      ...patch,
      strictClosedBook: true,
      xmlInjectionDefense: true,
    };
    persist(st);
    return { settings: st.settings };
  },

  testApiKey: async (provider: LLMProvider, apiKey: string) => {
    if (provider === 'local') {
      return { ok: true, message: 'Built-in Trace AI engine is ready.' };
    }
    if (!apiKey.trim()) {
      return { ok: false, message: 'Please paste an API key first.' };
    }
    if (provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) return { ok: false, message: `OpenAI rejected key (HTTP ${r.status}).` };
      return { ok: true, message: 'OpenAI connected successfully.' };
    }
    if (provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      });
      if (!r.ok) return { ok: false, message: `Anthropic rejected key (HTTP ${r.status}).` };
      return { ok: true, message: 'Anthropic connected successfully.' };
    }
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!r.ok) return { ok: false, message: `Gemini rejected key (HTTP ${r.status}).` };
    return { ok: true, message: 'Google Gemini connected successfully.' };
  },
};
