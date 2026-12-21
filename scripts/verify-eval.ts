import path from 'node:path';
import { ensureSamplePdfs } from '../server/samplePdfs.js';
import { extractPdfPages, chunkAndEmbedPages } from '../server/pdfParser.js';
import { runGoldenEvaluation } from '../server/evalDataset.js';
import { DEFAULT_SETTINGS } from '../server/store.js';
import type { DocumentChunk, DocumentRecord } from '../server/types.js';

async function main() {
  const dataDir = path.resolve(process.cwd(), 'server', 'data');
  const { samples, testErrorPdfs } = await ensureSamplePdfs(dataDir);
  console.log(`Generated/verified ${samples.length} sample PDFs in ${dataDir}`);

  const documents: DocumentRecord[] = [];
  const chunks: DocumentChunk[] = [];

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const docId = `doc-${i + 1}`;
    const docLabel = `Doc ${i + 1}`;
    const parsed = await extractPdfPages(s.filePath);
    const { chunks: docChunks, avgTokensPerChunk } = await chunkAndEmbedPages({
      docId,
      docLabel,
      docTitle: s.title,
      pages: parsed.pages,
      targetTokens: 512,
      overlapRatio: 0.15,
      embeddingProvider: 'local',
    });
    documents.push({
      id: docId,
      label: docLabel,
      title: s.title,
      fileName: s.fileName,
      fileSizeBytes: 0,
      pageCount: parsed.pageCount,
      chunkCount: docChunks.length,
      active: true,
      status: 'indexed',
      progress: 100,
      statusMessage: 'Indexed',
      uploadedAt: new Date().toISOString(),
      isSample: true,
      colorIndex: i,
      storagePath: s.filePath,
      avgTokensPerChunk,
      overlapRatio: 0.15,
      pages: parsed.pages,
    });
    chunks.push(...docChunks);
    console.log(`  ${docLabel}: ${s.title} -> ${parsed.pageCount} pages, ${docChunks.length} chunks (avg ${avgTokensPerChunk} tok)`);
  }

  // Test error PDFs
  for (const [label, fp] of [
    ['Scanned PDF', testErrorPdfs.scannedPath],
    ['Password PDF', testErrorPdfs.passwordPath],
  ] as const) {
    try {
      await extractPdfPages(fp);
      console.error(`  FAIL: ${label} should have thrown an error!`);
      process.exitCode = 1;
    } catch (err: any) {
      console.log(`  PASS: ${label} rejected with ${err.code}: ${err.message}`);
    }
  }

  const summary = await runGoldenEvaluation(documents, chunks, DEFAULT_SETTINGS);
  console.log('\n=== Golden Dataset Evaluation Summary (30 Q&As) ===');
  console.log(`Threshold tau:          ${summary.thresholdUsed}`);
  console.log(`Faithfulness:           ${summary.faithfulnessPct}% (target: 100%)`);
  console.log(`Abstention Accuracy:    ${summary.abstentionAccuracyPct}% (target: >95%)`);
  console.log(`False Abstention Rate:  ${summary.falseAbstentionRatePct}%`);
  console.log(`Retrieval Recall@5:     ${summary.recallAt5Pct}% (target: >90%)`);
  console.log(`Avg Retrieval Latency:  ${summary.avgLatencyMs}ms`);
  console.log('\nPer-question details:');
  for (const r of summary.results) {
    const tag = r.passed ? 'PASS' : 'FAIL';
    console.log(`  [${tag}] ${r.id} (${r.category}) cos=${r.top1CosineScore.toFixed(3)} ${r.abstained ? 'ABSTAIN' : 'ANSWER'} | ${r.notes}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
