import fs from 'node:fs';
import path from 'node:path';
import { ensureSamplePdfs } from '../server/samplePdfs.js';
import { extractPdfPages, chunkAndEmbedPages } from '../server/pdfParser.js';
import { hybridRetrieve } from '../server/retriever.js';
import { generateGroundedAnswer } from '../server/llm.js';
import { runGoldenEvaluation } from '../server/evalDataset.js';
import { DEFAULT_SETTINGS } from '../server/store.js';
import type { ChatThread, DocumentChunk, DocumentRecord } from '../server/types.js';

async function main() {
  const root = process.cwd();
  const tempData = path.join(root, 'server', 'data');
  const publicSamples = path.join(root, 'public', 'samples');
  fs.mkdirSync(publicSamples, { recursive: true });

  const { samples } = await ensureSamplePdfs(tempData);
  const documents: DocumentRecord[] = [];
  const chunks: DocumentChunk[] = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dest = path.join(publicSamples, s.fileName);
    fs.copyFileSync(s.filePath, dest);
    const stat = fs.statSync(dest);

    const docId = `doc-${i + 1}`;
    const docLabel = `Doc ${i + 1}`;
    const parsed = await extractPdfPages(dest);
    const { chunks: docChunks, avgTokensPerChunk } = await chunkAndEmbedPages({
      docId,
      docLabel,
      docTitle: s.title,
      pages: parsed.pages,
      targetTokens: 512,
      overlapRatio: 0.15,
      embeddingProvider: 'local',
    });

    // Keep JSON slim by rounding vector channels to 4 decimal places
    for (const ch of docChunks) {
      ch.embedding = ch.embedding.map((v) => Number(v.toFixed(4)));
    }

    documents.push({
      id: docId,
      label: docLabel,
      title: s.title,
      fileName: s.fileName,
      fileSizeBytes: stat.size,
      pageCount: parsed.pageCount,
      chunkCount: docChunks.length,
      active: true,
      status: 'indexed',
      progress: 100,
      statusMessage: 'Indexed & ready',
      uploadedAt: new Date().toISOString(),
      isSample: true,
      colorIndex: i % 5,
      avgTokensPerChunk,
      overlapRatio: 0.15,
      pages: parsed.pages,
      fileUrl: `/samples/${s.fileName}`,
    } as DocumentRecord);
    chunks.push(...docChunks);
  }

  // Seed starter verified thread (Q1 SLA/GDPR + Q2 safe refusal)
  const q1 =
    'What is the SLA uptime guarantee and penalty credit structure in Section 4.2, and how fast must GDPR data breaches be reported?';
  const r1 = await hybridRetrieve(q1, documents, chunks, {
    alpha: DEFAULT_SETTINGS.hybridAlpha,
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
  const r2 = await hybridRetrieve(q2, documents, chunks, {
    alpha: DEFAULT_SETTINGS.hybridAlpha,
    topK: 5,
    scope: 'all',
    embeddingProvider: 'local',
  });

  const now = new Date().toISOString();
  const demoThread: ChatThread = {
    id: 'thread-demo-1',
    title: 'Q1 SaaS SLA & GDPR Audit',
    createdAt: now,
    updatedAt: now,
    scope: 'all',
    selectedDocId: 'doc-1',
    verifiedCitationClicks: 0,
    messages: [
      { id: 'm-demo-u1', role: 'user', content: q1, createdAt: now, scope: 'all' },
      {
        id: 'm-demo-a1',
        role: 'assistant',
        content: a1.content,
        createdAt: now,
        segments: a1.segments,
        citations: a1.citations,
        abstained: false,
        top1CosineScore: r1.top1CosineScore,
        thresholdUsed: DEFAULT_SETTINGS.abstainThreshold,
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
      { id: 'm-demo-u2', role: 'user', content: q2, createdAt: now, scope: 'all' },
      {
        id: 'm-demo-a2',
        role: 'assistant',
        content: 'No verified evidence found in your uploaded documents for this query.',
        createdAt: now,
        abstained: true,
        abstainReason: `Top-1 cosine similarity (${r2.top1CosineScore.toFixed(3)}) fell below confidence threshold (${DEFAULT_SETTINGS.abstainThreshold.toFixed(2)}).`,
        top1CosineScore: r2.top1CosineScore,
        thresholdUsed: DEFAULT_SETTINGS.abstainThreshold,
        candidates: r2.candidates,
        engineUsed: 'Deterministic Abstention Gate',
        ttftMs: r2.latencyMs,
        citationMapMs: r2.latencyMs,
        faithfulnessScore: 100,
        uncitedSentenceCount: 0,
      },
    ],
  };

  const lastEval = await runGoldenEvaluation(documents, chunks, DEFAULT_SETTINGS);

  const seed = {
    documents,
    chunks,
    threads: [demoThread],
    settings: DEFAULT_SETTINGS,
    telemetry: {
      totalSessions: 1,
      sessionsWithCitationClick: 0,
      totalCitationClicks: 0,
      totalQueries: 2,
      totalAbstentions: 1,
      avgTtftMs: a1.ttftMs,
      avgCitationMapMs: a1.citationMapMs,
      lastJumpLatencyMs: null,
      promptInjectionsBlocked: a1.injectionNeutralizedCount,
    },
    lastEval,
    envStatus: {
      openaiConfigured: false,
      anthropicConfigured: false,
      geminiConfigured: false,
    },
    limits: { maxDocuments: 5, maxFileSizeMb: 25 },
  };

  const outFile = path.join(root, 'public', 'seed-corpus.json');
  fs.writeFileSync(outFile, JSON.stringify(seed), 'utf-8');
  const kb = Math.round(fs.statSync(outFile).size / 1024);
  console.log(`Built static seed corpus: ${outFile} (${kb} KB) + ${samples.length} PDFs in public/samples/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
