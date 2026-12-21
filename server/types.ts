export type DocStatus = 'queued' | 'parsing' | 'chunking' | 'embedding' | 'indexed' | 'error';

export type DocErrorCode =
  | 'ERROR_PASSWORD_PROTECTED'
  | 'ERROR_SCANNED_OCR_EXCLUDED'
  | 'ERROR_INVALID_PDF'
  | 'ERROR_LIMIT_EXCEEDED'
  | 'ERROR_FILE_TOO_LARGE'
  | 'ERROR_INTERNAL';

export interface DocumentPage {
  pageNumber: number;
  text: string;
  paragraphs: DocumentParagraph[];
}

export interface DocumentParagraph {
  paragraphIndex: number;
  text: string;
  /** Approximate vertical fraction [0..1] on the PDF page for smooth fallback highlight positioning */
  yStartRatio?: number;
  yEndRatio?: number;
}

export interface DocumentChunk {
  id: string;
  docId: string;
  docLabel: string; // e.g., "Doc 1"
  docTitle: string;
  pageNumber: number;
  paragraphIndex: number;
  chunkIndex: number;
  tokenCount: number;
  text: string;
  /** Approximate page quote snippet for tooltips & bibliography */
  preview: string;
  /** Dense vector embedding (unit-normalized) */
  embedding: number[];
  embeddingSource: 'local-384' | 'openai' | 'gemini';
  /** Precomputed lowercase token frequencies for BM25 */
  termFreqs?: Record<string, number>;
  termCount?: number;
}

export interface DocumentRecord {
  id: string;
  label: string; // "Doc 1" .. "Doc 5"
  title: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  chunkCount: number;
  active: boolean;
  status: DocStatus;
  progress: number; // 0..100
  statusMessage: string;
  errorCode?: DocErrorCode;
  errorMessage?: string;
  uploadedAt: string;
  isSample?: boolean;
  colorIndex: number; // 0..4 badge tint color
  storagePath?: string;
  avgTokensPerChunk: number;
  overlapRatio: number;
  pages: DocumentPage[];
  fileUrl?: string;
}

export interface CitationRef {
  id: string; // e.g., "c1"
  badge: string; // e.g., "[Doc 1 • p.4]"
  docId: string;
  docLabel: string;
  docTitle: string;
  pageNumber: number;
  paragraphIndex: number;
  chunkId: string;
  snippet: string;
  exactQuote: string;
  cosineScore: number;
  bm25Score: number;
  hybridScore: number;
}

export interface RetrievedCandidate {
  rank: number;
  chunkId: string;
  docId: string;
  docLabel: string;
  docTitle: string;
  pageNumber: number;
  paragraphIndex: number;
  text: string;
  preview: string;
  cosineScore: number;
  bm25Score: number;
  bm25Norm: number;
  hybridScore: number;
  matchedTerms: string[];
}

export interface MessageSegment {
  text: string;
  citationIds: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  scope?: QueryScope;
  scopedDocId?: string | null;
  /** Structured sentence-level citations (F3) */
  segments?: MessageSegment[];
  citations?: CitationRef[];
  abstained?: boolean;
  abstainReason?: string;
  top1CosineScore?: number;
  thresholdUsed?: number;
  candidates?: RetrievedCandidate[];
  xmlContextPreview?: string;
  injectionNeutralizedCount?: number;
  engineUsed?: string;
  provider?: LLMProvider;
  model?: string;
  ttftMs?: number;
  citationMapMs?: number;
  faithfulnessScore?: number; // 0..100
  uncitedSentenceCount?: number;
  feedback?: 'up' | 'down' | null;
}

export type QueryScope = 'all' | 'selected';

export interface ChatThread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  scope: QueryScope;
  selectedDocId: string | null;
  messages: ChatMessage[];
  verifiedCitationClicks: number;
}

export type LLMProvider = 'local' | 'openai' | 'anthropic' | 'gemini';

export interface WorkspaceSettings {
  provider: LLMProvider;
  model: string;
  embeddingProvider: 'local' | 'openai' | 'gemini';
  abstainThreshold: number; // default 0.72
  hybridAlpha: number; // default 0.65 (weight for dense cosine vs BM25)
  chunkSizeTokens: number; // default 512
  chunkOverlapRatio: number; // default 0.15
  topK: number; // default 5
  strictClosedBook: boolean; // always true in v1
  xmlInjectionDefense: boolean; // always true in v1
  theme: 'light' | 'dark';
  highlightStyle: 'yellow-indigo' | 'yellow' | 'indigo';
  showVerificationTrace: boolean;
}

export interface TelemetryStats {
  totalSessions: number;
  sessionsWithCitationClick: number;
  totalCitationClicks: number;
  totalQueries: number;
  totalAbstentions: number;
  avgTtftMs: number;
  avgCitationMapMs: number;
  lastJumpLatencyMs: number | null;
  promptInjectionsBlocked: number;
  ttftSamples: number[];
  citationMapSamples: number[];
}

export interface EvalQuestion {
  id: string;
  category: 'contract' | 'security' | 'research' | 'cross-doc' | 'out-of-scope';
  question: string;
  answerable: boolean;
  expectedDocLabel?: string;
  expectedPages?: number[];
  expectedKeywords?: string[];
  description: string;
}

export interface EvalResultItem {
  id: string;
  category: EvalQuestion['category'];
  question: string;
  answerable: boolean;
  expectedDocLabel?: string;
  expectedPages?: number[];
  top1CosineScore: number;
  top5Docs: { docLabel: string; pageNumber: number; cosineScore: number; hybridScore: number }[];
  abstained: boolean;
  faithfulnessScore: number;
  citationCount: number;
  recallHit: boolean | null; // null for out-of-scope
  abstentionCorrect: boolean | null; // null for answerable (true if NOT wrongly abstained)
  passed: boolean;
  notes: string;
}

export interface EvalSuiteSummary {
  runAt: string;
  thresholdUsed: number;
  hybridAlpha: number;
  embeddingMode: string;
  totalQuestions: number;
  answerableCount: number;
  outOfScopeCount: number;
  faithfulnessPct: number;
  abstentionAccuracyPct: number;
  falseAbstentionRatePct: number;
  recallAt5Pct: number;
  avgLatencyMs: number;
  results: EvalResultItem[];
}

export interface WorkspaceSnapshot {
  documents: Omit<DocumentRecord, 'storagePath'>[];
  threads: ChatThread[];
  settings: WorkspaceSettings;
  telemetry: TelemetryStats;
  lastEval: EvalSuiteSummary | null;
  envStatus: {
    openaiConfigured: boolean;
    anthropicConfigured: boolean;
    geminiConfigured: boolean;
  };
  limits: {
    maxDocuments: number;
    maxFileSizeMb: number;
  };
}
