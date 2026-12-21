import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type {
  ChatMessage,
  ChatThread,
  DocumentRecord,
  LLMProvider,
  QueryScope,
  WorkspaceSnapshot,
} from './types.js';
import { ensureSamplePdfs } from './samplePdfs.js';
import { chunkAndEmbedPages, extractPdfPages, PdfIngestionError } from './pdfParser.js';
import { hybridRetrieve } from './retriever.js';
import { generateGroundedAnswer } from './llm.js';
import { generateBriefMarkdown, generateBriefPdf } from './exportBrief.js';
import { runGoldenEvaluation } from './evalDataset.js';
import { WorkspaceStore } from './store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'server', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const MAX_DOCUMENTS = Number(process.env.MAX_DOCUMENTS || 5);
const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB || 25);
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const PORT = Number(process.env.PORT || 3001);

const store = new WorkspaceStore(DATA_DIR);
let testErrorPdfPaths = { scannedPath: '', passwordPath: '' };

function sanitizeDocForClient(doc: DocumentRecord): Omit<DocumentRecord, 'storagePath'> {
  const { storagePath, ...rest } = doc;
  return rest;
}

function getEnvKey(provider: LLMProvider | 'local' | 'openai' | 'gemini' | 'anthropic'): string | undefined {
  if (provider === 'openai') return process.env.OPENAI_API_KEY?.trim() || undefined;
  if (provider === 'anthropic') return process.env.ANTHROPIC_API_KEY?.trim() || undefined;
  if (provider === 'gemini') return process.env.GEMINI_API_KEY?.trim() || undefined;
  return undefined;
}

function getSnapshot(): WorkspaceSnapshot {
  return {
    documents: store.state.documents.map(sanitizeDocForClient),
    threads: store.state.threads,
    settings: store.state.settings,
    telemetry: store.state.telemetry,
    lastEval: store.state.lastEval,
    envStatus: {
      openaiConfigured: Boolean(getEnvKey('openai')),
      anthropicConfigured: Boolean(getEnvKey('anthropic')),
      geminiConfigured: Boolean(getEnvKey('gemini')),
    },
    limits: {
      maxDocuments: MAX_DOCUMENTS,
      maxFileSizeMb: MAX_FILE_SIZE_MB,
    },
  };
}

function assignLabels(): void {
  let num = 1;
  for (const doc of store.state.documents) {
    if (doc.status !== 'error') {
      const label = `Doc ${num}`;
      if (doc.label !== label) {
        doc.label = label;
        for (const ch of store.state.chunks) {
          if (ch.docId === doc.id) ch.docLabel = label;
        }
      }
      num += 1;
    } else {
      doc.label = 'Err';
    }
  }
}

async function seedWorkspaceIfEmpty(): Promise<void> {
  const { samples, testErrorPdfs } = await ensureSamplePdfs(DATA_DIR);
  testErrorPdfPaths = testErrorPdfs;

  const hasValidDocs = store.state.documents.some((d) => d.status === 'indexed' && d.storagePath && fs.existsSync(d.storagePath));
  if (hasValidDocs && store.state.chunks.length > 0) return;

  store.state.documents = [];
  store.state.chunks = [];
  store.state.threads = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const stat = fs.statSync(s.filePath);
    const docId = `doc-${i + 1}`;
    const docLabel = `Doc ${i + 1}`;
    const parsed = await extractPdfPages(s.filePath);
    const { chunks, avgTokensPerChunk } = await chunkAndEmbedPages({
      docId,
      docLabel,
      docTitle: s.title,
      pages: parsed.pages,
      targetTokens: 512,
      overlapRatio: 0.15,
      embeddingProvider: 'local',
    });

    store.state.documents.push({
      id: docId,
      label: docLabel,
      title: s.title,
      fileName: s.fileName,
      fileSizeBytes: stat.size,
      pageCount: parsed.pageCount,
      chunkCount: chunks.length,
      active: true,
      status: 'indexed',
      progress: 100,
      statusMessage: 'Indexed & ready',
      uploadedAt: new Date().toISOString(),
      isSample: true,
      colorIndex: i % 5,
      storagePath: s.filePath,
      avgTokensPerChunk,
      overlapRatio: 0.15,
      pages: parsed.pages,
    });
    store.state.chunks.push(...chunks);
  }

  // Seed 1 crisp showcase thread demonstrating F3 inline citations, F4 auto-highlight, and F5 abstention!
  const showcaseThreadId = 'thread-demo-1';
  const q1 = 'What is the SLA uptime guarantee and penalty credit structure in Section 4.2, and how fast must GDPR data breaches be reported?';
  const r1 = await hybridRetrieve(q1, store.state.documents, store.state.chunks, {
    alpha: store.state.settings.hybridAlpha,
    topK: 5,
    scope: 'all',
    embeddingProvider: 'local',
  });
  const a1 = await generateGroundedAnswer({
    query: q1,
    candidates: r1.candidates,
    provider: 'local',
    model: 'extractive-closed-book-v1',
  });

  const q2 = 'What is the monthly stipend for employee home office desks and ergonomic chairs?';
  const r2 = await hybridRetrieve(q2, store.state.documents, store.state.chunks, {
    alpha: store.state.settings.hybridAlpha,
    topK: 5,
    scope: 'all',
    embeddingProvider: 'local',
  });

  const now = new Date().toISOString();
  const demoThread: ChatThread = {
    id: showcaseThreadId,
    title: 'Q1 SaaS SLA & GDPR Audit',
    createdAt: now,
    updatedAt: now,
    scope: 'all',
    selectedDocId: 'doc-1',
    verifiedCitationClicks: 0,
    messages: [
      {
        id: 'm-demo-u1',
        role: 'user',
        content: q1,
        createdAt: now,
        scope: 'all',
      },
      {
        id: 'm-demo-a1',
        role: 'assistant',
        content: a1.content,
        createdAt: now,
        segments: a1.segments,
        citations: a1.citations,
        abstained: false,
        top1CosineScore: r1.top1CosineScore,
        thresholdUsed: store.state.settings.abstainThreshold,
        candidates: r1.candidates,
        xmlContextPreview: a1.xmlContextPreview,
        injectionNeutralizedCount: a1.injectionNeutralizedCount,
        engineUsed: a1.engineUsed,
        provider: a1.provider,
        model: a1.model,
        ttftMs: a1.ttftMs,
        citationMapMs: a1.citationMapMs,
        faithfulnessScore: a1.faithfulnessScore,
        uncitedSentenceCount: a1.uncitedSentenceCount,
      },
      {
        id: 'm-demo-u2',
        role: 'user',
        content: q2,
        createdAt: now,
        scope: 'all',
      },
      {
        id: 'm-demo-a2',
        role: 'assistant',
        content: 'No verified evidence found in your uploaded documents for this query.',
        createdAt: now,
        abstained: true,
        abstainReason: `Top-1 cosine similarity (${r2.top1CosineScore.toFixed(3)}) fell below confidence threshold (${store.state.settings.abstainThreshold.toFixed(2)}). LLM generation bypassed.`,
        top1CosineScore: r2.top1CosineScore,
        thresholdUsed: store.state.settings.abstainThreshold,
        candidates: r2.candidates,
        engineUsed: 'Deterministic Abstention Gate (LLM Bypassed)',
        ttftMs: r2.latencyMs,
        citationMapMs: r2.latencyMs,
        faithfulnessScore: 100,
        uncitedSentenceCount: 0,
      },
    ],
  };

  store.state.threads = [demoThread];
  store.state.telemetry = {
    totalSessions: 1,
    sessionsWithCitationClick: 0,
    totalCitationClicks: 0,
    totalQueries: 2,
    totalAbstentions: 1,
    avgTtftMs: a1.ttftMs,
    avgCitationMapMs: a1.citationMapMs,
    lastJumpLatencyMs: null,
    promptInjectionsBlocked: a1.injectionNeutralizedCount,
    ttftSamples: [a1.ttftMs],
    citationMapSamples: [a1.citationMapMs],
  };

  // Pre-compute baseline 30-Q&A eval summary so Eval tab shines on first open
  store.state.lastEval = await runGoldenEvaluation(
    store.state.documents,
    store.state.chunks,
    store.state.settings
  );

  store.save();
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, `${Date.now()}-${safe}`);
    },
  }),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

// Helper to run ingestion pipeline on a saved PDF file path with live status updates
async function ingestPdfFile(opts: {
  filePath: string;
  originalName: string;
  fileSizeBytes: number;
  isTestError?: boolean;
  embeddingProvider?: 'local' | 'openai' | 'gemini';
  embeddingApiKey?: string;
}): Promise<DocumentRecord> {
  const docId = `doc-${randomUUID().slice(0, 8)}`;
  const cleanTitle = opts.originalName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || opts.originalName;
  const indexedCount = store.state.documents.filter((d) => d.status !== 'error').length;

  const record: DocumentRecord = {
    id: docId,
    label: `Doc ${indexedCount + 1}`,
    title: cleanTitle,
    fileName: opts.originalName,
    fileSizeBytes: opts.fileSizeBytes,
    pageCount: 0,
    chunkCount: 0,
    active: true,
    status: 'parsing',
    progress: 18,
    statusMessage: 'Extracting selectable text layer via PDF parser…',
    uploadedAt: new Date().toISOString(),
    colorIndex: store.state.documents.length % 5,
    storagePath: opts.filePath,
    avgTokensPerChunk: 0,
    overlapRatio: store.state.settings.chunkOverlapRatio,
    pages: [],
  };

  store.state.documents.push(record);
  store.save();

  // Process asynchronously so the client can watch live progress (or finish fast for tiny docs)
  (async () => {
    try {
      await new Promise((r) => setTimeout(r, 180));
      record.progress = 35;
      record.statusMessage = 'Inspecting page layout & checking encryption/OCR status…';
      store.save();

      const parsed = await extractPdfPages(opts.filePath);
      record.pageCount = parsed.pageCount;
      record.pages = parsed.pages;
      record.status = 'chunking';
      record.progress = 58;
      record.statusMessage = `Chunking ${parsed.pageCount} pages into ${store.state.settings.chunkSizeTokens}-token windows (15% overlap)…`;
      store.save();

      await new Promise((r) => setTimeout(r, 180));
      const { chunks, avgTokensPerChunk } = await chunkAndEmbedPages({
        docId: record.id,
        docLabel: record.label,
        docTitle: record.title,
        pages: parsed.pages,
        targetTokens: store.state.settings.chunkSizeTokens,
        overlapRatio: store.state.settings.chunkOverlapRatio,
        embeddingProvider: opts.embeddingProvider || store.state.settings.embeddingProvider,
        embeddingApiKey: opts.embeddingApiKey || getEnvKey(opts.embeddingProvider || 'local'),
        onProgress: (stage, pct, msg) => {
          record.status = stage;
          record.progress = pct;
          record.statusMessage = msg;
          store.save();
        },
      });

      store.state.chunks = store.state.chunks.filter((c) => c.docId !== record.id);
      store.state.chunks.push(...chunks);
      record.chunkCount = chunks.length;
      record.avgTokensPerChunk = avgTokensPerChunk;
      record.status = 'indexed';
      record.progress = 100;
      record.statusMessage = `Indexed ${chunks.length} chunks across ${parsed.pageCount} pages`;
      assignLabels();
      store.save();
    } catch (err: any) {
      record.status = 'error';
      record.active = false;
      record.progress = 100;
      if (err instanceof PdfIngestionError) {
        record.errorCode = err.code;
        record.errorMessage = err.message;
        record.statusMessage = err.code === 'ERROR_PASSWORD_PROTECTED'
          ? 'Password-protected PDF'
          : err.code === 'ERROR_SCANNED_OCR_EXCLUDED'
            ? 'Scanned image-only (OCR excluded)'
            : 'Invalid PDF';
      } else {
        record.errorCode = 'ERROR_INTERNAL';
        record.errorMessage = String(err?.message || err || 'Unknown ingestion error');
        record.statusMessage = 'Ingestion failed';
      }
      assignLabels();
      store.save();
    }
  })();

  return record;
}

// ---------- Workspace ----------
app.get('/api/workspace', (_req, res) => {
  res.json(getSnapshot());
});

app.post('/api/workspace/reset', async (_req, res) => {
  store.state.documents = [];
  store.state.chunks = [];
  store.state.threads = [];
  store.save();
  await seedWorkspaceIfEmpty();
  res.json(getSnapshot());
});

// ---------- Documents ----------
app.get('/api/documents', (_req, res) => {
  res.json({ documents: store.state.documents.map(sanitizeDocForClient) });
});

app.post('/api/documents/upload', (req, res) => {
  const indexedCount = store.state.documents.filter((d) => d.status !== 'error').length;
  if (indexedCount >= MAX_DOCUMENTS) {
    return res.status(400).json({
      errorCode: 'ERROR_LIMIT_EXCEEDED',
      error: `Document limit reached (max ${MAX_DOCUMENTS} PDFs per workspace). Remove a document before uploading another.`,
    });
  }

  upload.single('file')(req, res, async (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          errorCode: 'ERROR_FILE_TOO_LARGE',
          error: `File exceeds ${MAX_FILE_SIZE_MB} MB upload limit.`,
        });
      }
      return res.status(400).json({ errorCode: 'ERROR_INTERNAL', error: String(err.message || err) });
    }
    if (!req.file) {
      return res.status(400).json({ errorCode: 'ERROR_INVALID_PDF', error: 'No PDF file received.' });
    }

    const embeddingProvider = (req.body?.embeddingProvider as 'local' | 'openai' | 'gemini') || store.state.settings.embeddingProvider;
    const embeddingApiKey = (req.body?.embeddingApiKey as string) || undefined;

    const record = await ingestPdfFile({
      filePath: req.file.path,
      originalName: req.file.originalname,
      fileSizeBytes: req.file.size,
      embeddingProvider,
      embeddingApiKey,
    });

    return res.status(202).json({ document: sanitizeDocForClient(record) });
  });
});

app.post('/api/documents/test-error', async (req, res) => {
  const kind = req.body?.kind === 'password' ? 'password' : 'scanned';
  const srcPath = kind === 'password' ? testErrorPdfPaths.passwordPath : testErrorPdfPaths.scannedPath;
  const origName = kind === 'password' ? 'Confidential_Locked_Contract.pdf' : 'Scanned_Receipt_Image_Only.pdf';
  if (!fs.existsSync(srcPath)) {
    return res.status(404).json({ error: 'Test fixture PDF missing.' });
  }
  const destPath = path.join(UPLOAD_DIR, `test-${Date.now()}-${origName}`);
  fs.copyFileSync(srcPath, destPath);
  const stat = fs.statSync(destPath);
  const record = await ingestPdfFile({
    filePath: destPath,
    originalName: origName,
    fileSizeBytes: stat.size,
    isTestError: true,
  });
  return res.status(202).json({ document: sanitizeDocForClient(record) });
});

app.get('/api/documents/:id/file', (req, res) => {
  const doc = store.state.documents.find((d) => d.id === req.params.id);
  if (!doc || !doc.storagePath || !fs.existsSync(doc.storagePath)) {
    return res.status(404).json({ error: 'PDF file not found' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${doc.fileName}"`);
  fs.createReadStream(doc.storagePath).pipe(res);
});

app.get('/api/documents/:id/chunks', (req, res) => {
  const chunks = store.state.chunks
    .filter((c) => c.docId === req.params.id)
    .map(({ embedding, termFreqs, ...meta }) => ({
      ...meta,
      embeddingDim: embedding?.length || 0,
    }));
  res.json({ chunks });
});

app.patch('/api/documents/:id', (req, res) => {
  const doc = store.state.documents.find((d) => d.id === req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });
  if (typeof req.body?.active === 'boolean' && doc.status === 'indexed') {
    doc.active = req.body.active;
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    doc.title = req.body.title.trim();
    for (const ch of store.state.chunks) {
      if (ch.docId === doc.id) ch.docTitle = doc.title;
    }
  }
  store.save();
  res.json({ document: sanitizeDocForClient(doc) });
});

app.post('/api/documents/:id/reindex', async (req, res) => {
  const doc = store.state.documents.find((d) => d.id === req.params.id);
  if (!doc || !doc.storagePath || !fs.existsSync(doc.storagePath)) {
    return res.status(404).json({ error: 'Document file unavailable for re-indexing' });
  }
  try {
    const parsed = await extractPdfPages(doc.storagePath);
    const embProvider = (req.body?.embeddingProvider as 'local' | 'openai' | 'gemini') || store.state.settings.embeddingProvider;
    const embKey = (req.body?.embeddingApiKey as string) || getEnvKey(embProvider);
    const { chunks, avgTokensPerChunk } = await chunkAndEmbedPages({
      docId: doc.id,
      docLabel: doc.label,
      docTitle: doc.title,
      pages: parsed.pages,
      targetTokens: store.state.settings.chunkSizeTokens,
      overlapRatio: store.state.settings.chunkOverlapRatio,
      embeddingProvider: embProvider,
      embeddingApiKey: embKey,
    });
    store.state.chunks = store.state.chunks.filter((c) => c.docId !== doc.id);
    store.state.chunks.push(...chunks);
    doc.pages = parsed.pages;
    doc.pageCount = parsed.pageCount;
    doc.chunkCount = chunks.length;
    doc.avgTokensPerChunk = avgTokensPerChunk;
    doc.status = 'indexed';
    doc.active = true;
    doc.progress = 100;
    doc.errorCode = undefined;
    doc.errorMessage = undefined;
    doc.statusMessage = `Re-indexed ${chunks.length} chunks`;
    store.save();
    res.json({ document: sanitizeDocForClient(doc) });
  } catch (err: any) {
    res.status(400).json({ error: String(err?.message || err) });
  }
});

app.delete('/api/documents/:id', (req, res) => {
  const idx = store.state.documents.findIndex((d) => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Document not found' });
  const [removed] = store.state.documents.splice(idx, 1);
  store.state.chunks = store.state.chunks.filter((c) => c.docId !== removed.id);
  if (!removed.isSample && removed.storagePath && fs.existsSync(removed.storagePath)) {
    try {
      fs.unlinkSync(removed.storagePath);
    } catch {
      // ignore
    }
  }
  assignLabels();
  store.save();
  res.json({ documents: store.state.documents.map(sanitizeDocForClient) });
});

// ---------- Threads ----------
app.post('/api/threads', (req, res) => {
  const id = `thread-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const thread: ChatThread = {
    id,
    title: (req.body?.title as string) || 'New Verification Thread',
    createdAt: now,
    updatedAt: now,
    scope: (req.body?.scope as QueryScope) || 'all',
    selectedDocId: (req.body?.selectedDocId as string) || store.state.documents.find((d) => d.active)?.id || null,
    messages: [],
    verifiedCitationClicks: 0,
  };
  store.state.threads.unshift(thread);
  store.state.telemetry.totalSessions = store.state.threads.length;
  store.save();
  res.status(201).json({ thread });
});

app.patch('/api/threads/:id', (req, res) => {
  const thread = store.state.threads.find((t) => t.id === req.params.id);
  if (!thread) return res.status(404).json({ error: 'Thread not found' });
  if (typeof req.body?.title === 'string' && req.body.title.trim()) thread.title = req.body.title.trim();
  if (req.body?.scope === 'all' || req.body?.scope === 'selected') thread.scope = req.body.scope;
  if ('selectedDocId' in req.body) thread.selectedDocId = req.body.selectedDocId || null;
  thread.updatedAt = new Date().toISOString();
  store.save();
  res.json({ thread });
});

app.delete('/api/threads/:id', (req, res) => {
  store.state.threads = store.state.threads.filter((t) => t.id !== req.params.id);
  store.save();
  res.json({ threads: store.state.threads });
});

// ---------- Streaming Verified Chat (SSE) ----------
app.post('/api/chat/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const query = String(req.body?.query || '').trim();
    if (!query) {
      sendEvent('error', { message: 'Query text cannot be empty.' });
      return res.end();
    }

    let thread = store.state.threads.find((t) => t.id === req.body?.threadId);
    if (!thread) {
      const now = new Date().toISOString();
      thread = {
        id: `thread-${randomUUID().slice(0, 8)}`,
        title: query.length > 42 ? query.slice(0, 39) + '…' : query,
        createdAt: now,
        updatedAt: now,
        scope: req.body?.scope === 'selected' ? 'selected' : 'all',
        selectedDocId: req.body?.selectedDocId || null,
        messages: [],
        verifiedCitationClicks: 0,
      };
      store.state.threads.unshift(thread);
      store.state.telemetry.totalSessions = store.state.threads.length;
    }

    const scope: QueryScope = req.body?.scope === 'selected' ? 'selected' : 'all';
    const selectedDocId: string | null = req.body?.selectedDocId || thread.selectedDocId || null;
    const provider: LLMProvider = req.body?.provider || store.state.settings.provider || 'local';
    const model: string = req.body?.model || store.state.settings.model || 'extractive-closed-book-v1';
    const abstainThreshold = Number(
      req.body?.abstainThreshold ?? store.state.settings.abstainThreshold ?? 0.72
    );
    const hybridAlpha = Number(req.body?.hybridAlpha ?? store.state.settings.hybridAlpha ?? 0.65);

    const apiKey = (req.body?.apiKey as string)?.trim() || getEnvKey(provider);
    const embeddingProvider = (req.body?.embeddingProvider as 'local' | 'openai' | 'gemini') || store.state.settings.embeddingProvider || 'local';
    const embeddingApiKey = (req.body?.embeddingApiKey as string)?.trim() || getEnvKey(embeddingProvider);

    // Update thread title from first user message
    if (thread.messages.length === 0) {
      thread.title = query.length > 40 ? query.slice(0, 37) + '…' : query;
    }
    thread.scope = scope;
    thread.selectedDocId = selectedDocId;
    thread.updatedAt = new Date().toISOString();

    const userMsg: ChatMessage = {
      id: `m-${randomUUID().slice(0, 8)}`,
      role: 'user',
      content: query,
      createdAt: new Date().toISOString(),
      scope,
      scopedDocId: scope === 'selected' ? selectedDocId : null,
    };
    thread.messages.push(userMsg);
    sendEvent('meta', { threadId: thread.id, threadTitle: thread.title, userMessage: userMsg });

    // Hybrid BM25 + Dense Vector Retrieval (F2)
    const retrieval = await hybridRetrieve(query, store.state.documents, store.state.chunks, {
      alpha: hybridAlpha,
      topK: store.state.settings.topK,
      scope,
      selectedDocId,
      embeddingProvider,
      embeddingApiKey,
    });

    const abstained =
      retrieval.candidates.length === 0 || retrieval.top1CosineScore < abstainThreshold;

    sendEvent('retrieval', {
      candidates: retrieval.candidates,
      top1CosineScore: retrieval.top1CosineScore,
      thresholdUsed: abstainThreshold,
      abstained,
      latencyMs: retrieval.latencyMs,
      embeddingSource: retrieval.embeddingSource,
    });

    if (abstained) {
      // F5: Deterministic abstain guardrail — completely bypass LLM generation!
      const noDocsActive = retrieval.candidates.length === 0;
      const reason = noDocsActive
        ? 'No active indexed PDFs matched the current filter scope. Activate or upload a PDF document to query.'
        : `Top-1 cosine similarity (${retrieval.top1CosineScore.toFixed(3)}) fell below confidence threshold (${abstainThreshold.toFixed(2)}). LLM generation bypassed.`;

      const abstainMsg: ChatMessage = {
        id: `m-${randomUUID().slice(0, 8)}`,
        role: 'assistant',
        content: 'No verified evidence found in your uploaded documents for this query.',
        createdAt: new Date().toISOString(),
        abstained: true,
        abstainReason: reason,
        top1CosineScore: retrieval.top1CosineScore,
        thresholdUsed: abstainThreshold,
        candidates: retrieval.candidates,
        engineUsed: 'Deterministic Abstention Gate (LLM Bypassed)',
        ttftMs: retrieval.latencyMs,
        citationMapMs: retrieval.latencyMs,
        faithfulnessScore: 100,
        uncitedSentenceCount: 0,
      };
      thread.messages.push(abstainMsg);
      store.recordQueryLatency(retrieval.latencyMs, retrieval.latencyMs, true, 0);
      sendEvent('final', { assistantMessage: abstainMsg, telemetry: store.state.telemetry });
      sendEvent('done', {});
      return res.end();
    }

    // F3 + XML Prompt-Injection Defense + Streaming Synthesis
    const generated = await generateGroundedAnswer({
      query,
      candidates: retrieval.candidates,
      provider,
      model,
      apiKey,
      onToken: (tok) => sendEvent('token', { token: tok }),
    });

    const assistantMsg: ChatMessage = {
      id: `m-${randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: generated.content,
      createdAt: new Date().toISOString(),
      segments: generated.segments,
      citations: generated.citations,
      abstained: false,
      top1CosineScore: retrieval.top1CosineScore,
      thresholdUsed: abstainThreshold,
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
    store.recordQueryLatency(
      assistantMsg.ttftMs || 0,
      assistantMsg.citationMapMs || 0,
      false,
      generated.injectionNeutralizedCount
    );

    sendEvent('final', { assistantMessage: assistantMsg, telemetry: store.state.telemetry });
    sendEvent('done', {});
    res.end();
  } catch (err: any) {
    sendEvent('error', { message: String(err?.message || err) });
    res.end();
  }
});

// ---------- Feedback & Telemetry ----------
app.post('/api/telemetry/citation-click', (req, res) => {
  const { threadId, jumpLatencyMs } = req.body || {};
  store.recordCitationClick(String(threadId || ''), jumpLatencyMs);
  res.json({ telemetry: store.state.telemetry });
});

app.post('/api/messages/:threadId/:messageId/feedback', (req, res) => {
  const thread = store.state.threads.find((t) => t.id === req.params.threadId);
  const msg = thread?.messages.find((m) => m.id === req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'Message not found' });
  msg.feedback = req.body?.feedback === 'up' || req.body?.feedback === 'down' ? req.body.feedback : null;
  store.save();
  res.json({ message: msg });
});

// ---------- Export Verified Brief (F6) ----------
app.post('/api/export/markdown', (req, res) => {
  const thread = store.state.threads.find((t) => t.id === req.body?.threadId);
  if (!thread) return res.status(404).json({ error: 'Thread not found' });
  const markdown = generateBriefMarkdown(thread, store.state.documents);
  res.json({
    fileName: `${thread.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}_Verified_Brief.md`,
    markdown,
  });
});

app.post('/api/export/pdf', async (req, res) => {
  const thread = store.state.threads.find((t) => t.id === req.body?.threadId);
  if (!thread) return res.status(404).json({ error: 'Thread not found' });
  const pdfBytes = await generateBriefPdf(thread, store.state.documents);
  const safeName = `${thread.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}_Verified_Brief.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.send(Buffer.from(pdfBytes));
});

// ---------- Evaluation Suite (30 Q&As) ----------
app.post('/api/eval/run', async (req, res) => {
  try {
    const embeddingApiKey = (req.body?.embeddingApiKey as string)?.trim() || getEnvKey(store.state.settings.embeddingProvider);
    const summary = await runGoldenEvaluation(
      store.state.documents,
      store.state.chunks,
      store.state.settings,
      embeddingApiKey
    );
    store.state.lastEval = summary;
    store.save();
    res.json({ summary });
  } catch (err: any) {
    res.status(500).json({ error: String(err?.message || err) });
  }
});

// ---------- Settings & API Key Test ----------
app.patch('/api/settings', (req, res) => {
  const allowed = [
    'provider',
    'model',
    'embeddingProvider',
    'abstainThreshold',
    'hybridAlpha',
    'chunkSizeTokens',
    'chunkOverlapRatio',
    'topK',
    'theme',
    'highlightStyle',
    'showVerificationTrace',
  ] as const;

  for (const key of allowed) {
    if (key in (req.body || {})) {
      (store.state.settings as any)[key] = req.body[key];
    }
  }
  // Enforce v1 closed-book & XML prompt-injection guardrails locked ON
  store.state.settings.strictClosedBook = true;
  store.state.settings.xmlInjectionDefense = true;
  store.save();
  res.json({ settings: store.state.settings });
});

app.post('/api/settings/test-key', async (req, res) => {
  const provider = req.body?.provider as LLMProvider;
  const apiKey = String(req.body?.apiKey || '').trim() || getEnvKey(provider) || '';
  if (provider === 'local') {
    return res.json({ ok: true, message: 'Built-in deterministic closed-book engine is active.' });
  }
  if (!apiKey) {
    return res.status(400).json({ ok: false, message: `No ${provider} API key provided or set in .env.` });
  }
  try {
    if (provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) return res.status(r.status).json({ ok: false, message: `OpenAI rejected key (HTTP ${r.status}).` });
      return res.json({ ok: true, message: 'OpenAI API key verified successfully.' });
    }
    if (provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/models', {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      });
      if (!r.ok) return res.status(r.status).json({ ok: false, message: `Anthropic rejected key (HTTP ${r.status}).` });
      return res.json({ ok: true, message: 'Anthropic API key verified successfully.' });
    }
    if (provider === 'gemini') {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (!r.ok) return res.status(r.status).json({ ok: false, message: `Gemini rejected key (HTTP ${r.status}).` });
      return res.json({ ok: true, message: 'Google Gemini API key verified successfully.' });
    }
    return res.status(400).json({ ok: false, message: 'Unknown provider.' });
  } catch (err: any) {
    return res.status(500).json({ ok: false, message: `Connection failed: ${err?.message || err}` });
  }
});

// Serve production Vite build when available
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function start() {
  await seedWorkspaceIfEmpty();
  app.listen(PORT, () => {
    console.log(`Trace AI API server running at http://localhost:${PORT}`);
    console.log(`Indexed corpus: ${store.state.documents.length} PDFs, ${store.state.chunks.length} chunks`);
  });
}

start().catch((err) => {
  console.error('Failed to start Trace AI server:', err);
  process.exit(1);
});
