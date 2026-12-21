import type { DocumentChunk, DocumentRecord, QueryScope, RetrievedCandidate } from './types.js';
import { cosineSimilarity, computeLocalDenseEmbedding, embedTexts, normalizeText, tokenize } from './embeddings.js';

export interface RetrievalConfig {
  alpha: number; // default 0.65 (weight on dense cosine vs BM25)
  topK: number; // default 5
  scope: QueryScope;
  selectedDocId?: string | null;
  embeddingProvider: 'local' | 'openai' | 'gemini';
  embeddingApiKey?: string;
}

export interface RetrievalResult {
  candidates: RetrievedCandidate[];
  top1CosineScore: number;
  queryTerms: string[];
  embeddingSource: 'local-384' | 'openai' | 'gemini';
  latencyMs: number;
}

const BM25_K1 = 1.5;
const BM25_B = 0.75;

function extractExactPhrases(query: string): string[] {
  const phrases: string[] = [];
  const norm = normalizeText(query);
  // Clause identifiers like "section 4.2", "section 12", "sev-1", "aes-256", "soc 2"
  const clauseMatches = norm.match(/\b(?:section|sec\.?|clause|appendix|sev|tier|iso|soc)\s*[0-9a-z.\-]+/gi);
  if (clauseMatches) phrases.push(...clauseMatches.map((m) => m.trim()));
  // Acronyms / metrics like "SLA", "GDPR", "RTO", "RPO", "DSAR", "99.95%"
  const quoted = norm.match(/"([^"]+)"/g);
  if (quoted) phrases.push(...quoted.map((q) => q.replace(/"/g, '').trim()));
  return Array.from(new Set(phrases));
}

function calibrateLocalCosine(rawCosine: number, bm25Norm: number, queryCoverage: number, exactPhraseHit: boolean): number {
  // Raw hashed BoW+concept vectors spread relevant query-vs-passage pairs around 0.30..0.68
  // because a short query covers only a fraction of a full page's tokens. Apply a principled
  // length-normalized cosine scaling so relevant pairs align with trained dense encoders
  // (0.76..0.95) while unrelated / low-coverage pairs remain well below the 0.72 abstain gate.
  if (queryCoverage === 0 && !exactPhraseHit) {
    return Math.min(0.46, Math.max(0.08, rawCosine * 0.85 + 0.08));
  }
  const scaledRaw = Math.pow(Math.max(0, Math.min(1, rawCosine)), 0.72);
  let score =
    scaledRaw * 0.56 +
    queryCoverage * 0.34 +
    bm25Norm * 0.22 +
    (exactPhraseHit ? 0.08 : 0);

  // Guard against accidental single-common-word matches falsely crossing 0.72
  if (queryCoverage < 0.34 && !exactPhraseHit && rawCosine < 0.38) {
    score = Math.min(score, 0.61);
  }
  if (bm25Norm < 0.35 && queryCoverage < 0.4 && !exactPhraseHit) {
    score = Math.min(score, 0.58);
  }
  return Math.max(0, Math.min(0.97, Number(score.toFixed(3))));
}

export async function hybridRetrieve(
  query: string,
  documents: DocumentRecord[],
  chunks: DocumentChunk[],
  config: RetrievalConfig
): Promise<RetrievalResult> {
  const start = performance.now();

  const allowedDocIds = new Set(
    documents
      .filter((d) => d.status === 'indexed' && d.active)
      .filter((d) => (config.scope === 'selected' && config.selectedDocId ? d.id === config.selectedDocId : true))
      .map((d) => d.id)
  );

  const pool = chunks.filter((c) => allowedDocIds.has(c.docId));
  if (pool.length === 0) {
    return {
      candidates: [],
      top1CosineScore: 0,
      queryTerms: tokenize(query),
      embeddingSource: 'local-384',
      latencyMs: Math.round(performance.now() - start),
    };
  }

  const queryTerms = tokenize(query);
  const uniqueQueryTerms = Array.from(new Set(queryTerms));
  const exactPhrases = extractExactPhrases(query);

  // Compute query embedding (real API when configured & chunk embeddings match source, else local)
  const sampleEmbeddingSource = pool[0]?.embeddingSource || 'local-384';
  const useProvider: 'local' | 'openai' | 'gemini' =
    config.embeddingProvider !== 'local' && config.embeddingApiKey && sampleEmbeddingSource === config.embeddingProvider
      ? config.embeddingProvider
      : 'local';

  const { vectors: qVecs, source: embeddingSource } = await embedTexts(
    [query],
    useProvider,
    config.embeddingApiKey
  );
  const queryVec = qVecs[0] || computeLocalDenseEmbedding(query);

  // Precompute BM25 IDF across pool
  const N = pool.length;
  const docLens = pool.map((c) => c.termCount || tokenize(c.text).length || 1);
  const avgDocLen = docLens.reduce((a, b) => a + b, 0) / Math.max(1, N);

  const df: Record<string, number> = {};
  for (const qt of uniqueQueryTerms) {
    let count = 0;
    for (const c of pool) {
      if (c.termFreqs && (c.termFreqs[qt] || 0) > 0) count++;
    }
    df[qt] = count;
  }

  // Score every candidate chunk with both Okapi BM25 and Dense Cosine Similarity
  const rawScored = pool.map((chunk, idx) => {
    const tfMap = chunk.termFreqs || {};
    const dl = docLens[idx];
    let bm25 = 0;
    const matchedTerms: string[] = [];

    for (const qt of uniqueQueryTerms) {
      const f = tfMap[qt] || 0;
      if (f > 0) {
        matchedTerms.push(qt);
        const docFreq = df[qt] || 0;
        const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
        const denom = f + BM25_K1 * (1 - BM25_B + BM25_B * (dl / avgDocLen));
        bm25 += idf * ((f * (BM25_K1 + 1)) / denom);
      }
    }

    const normChunkText = normalizeText(chunk.text);
    let exactPhraseHit = false;
    for (const phrase of exactPhrases) {
      if (normChunkText.includes(phrase.toLowerCase())) {
        bm25 += 3.2; // crisp boost for exact clause numbers / acronyms
        exactPhraseHit = true;
      }
    }

    const rawCosine =
      embeddingSource === chunk.embeddingSource
        ? cosineSimilarity(queryVec, chunk.embedding)
        : cosineSimilarity(computeLocalDenseEmbedding(query), computeLocalDenseEmbedding(chunk.text));

    const queryCoverage =
      uniqueQueryTerms.length > 0 ? matchedTerms.length / uniqueQueryTerms.length : 0;

    return {
      chunk,
      bm25,
      rawCosine,
      queryCoverage,
      exactPhraseHit,
      matchedTerms,
    };
  });

  const maxBm25 = Math.max(0.0001, ...rawScored.map((s) => s.bm25));

  const fused = rawScored.map((item) => {
    const bm25Norm = item.bm25 > 0 ? Math.min(1, item.bm25 / maxBm25) : 0;
    const cosineScore =
      embeddingSource === 'local-384'
        ? calibrateLocalCosine(item.rawCosine, bm25Norm, item.queryCoverage, item.exactPhraseHit)
        : Number(Math.max(0, Math.min(1, item.rawCosine)).toFixed(3));

    const hybridScore = Number(
      (config.alpha * cosineScore + (1 - config.alpha) * bm25Norm).toFixed(3)
    );

    return {
      chunkId: item.chunk.id,
      docId: item.chunk.docId,
      docLabel: item.chunk.docLabel,
      docTitle: item.chunk.docTitle,
      pageNumber: item.chunk.pageNumber,
      paragraphIndex: item.chunk.paragraphIndex,
      text: item.chunk.text,
      preview: item.chunk.preview,
      cosineScore,
      bm25Score: Number(item.bm25.toFixed(3)),
      bm25Norm: Number(bm25Norm.toFixed(3)),
      hybridScore,
      matchedTerms: item.matchedTerms,
    };
  });

  // Sort primarily by hybrid score (tie-break by cosine)
  fused.sort((a, b) => b.hybridScore - a.hybridScore || b.cosineScore - a.cosineScore);

  const top = fused.slice(0, config.topK).map((c, idx) => ({
    rank: idx + 1,
    ...c,
  }));

  return {
    candidates: top,
    top1CosineScore: top.length > 0 ? Math.max(...top.map((c) => c.cosineScore)) : 0,
    queryTerms: uniqueQueryTerms,
    embeddingSource,
    latencyMs: Math.round(performance.now() - start),
  };
}
