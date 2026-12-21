export type DocStatus = 'queued' | 'parsing' | 'chunking' | 'embedding' | 'indexed' | 'error';

export type DocErrorCode =
  | 'ERROR_PASSWORD_PROTECTED'
  | 'ERROR_SCANNED_OCR_EXCLUDED'
  | 'ERROR_INVALID_PDF'
  | 'ERROR_LIMIT_EXCEEDED'
  | 'ERROR_FILE_TOO_LARGE'
  | 'ERROR_INTERNAL';

export interface DocumentParagraph {
  paragraphIndex: number;
  text: string;
  yStartRatio?: number;
  yEndRatio?: number;
}

export interface DocumentPage {
  pageNumber: number;
  text: string;
  paragraphs: DocumentParagraph[];
}

export interface DocumentRecord {
  id: string;
  label: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  chunkCount: number;
  active: boolean;
  status: DocStatus;
  progress: number;
  statusMessage: string;
  errorCode?: DocErrorCode;
  errorMessage?: string;
  uploadedAt: string;
  isSample?: boolean;
  colorIndex: number;
  avgTokensPerChunk: number;
  overlapRatio: number;
  pages: DocumentPage[];
  fileUrl?: string;
}

export interface ChunkView {
  id: string;
  docId: string;
  docLabel: string;
  docTitle: string;
  pageNumber: number;
  paragraphIndex: number;
  chunkIndex: number;
  tokenCount: number;
  text: string;
  preview: string;
  embeddingSource: string;
  embeddingDim: number;
}

export interface CitationRef {
  id: string;
  badge: string;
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

export type QueryScope = 'all' | 'selected';
export type LLMProvider = 'local' | 'openai' | 'anthropic' | 'gemini';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  scope?: QueryScope;
  scopedDocId?: string | null;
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
  faithfulnessScore?: number;
  uncitedSentenceCount?: number;
  feedback?: 'up' | 'down' | null;
}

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

export interface WorkspaceSettings {
  provider: LLMProvider;
  model: string;
  embeddingProvider: 'local' | 'openai' | 'gemini';
  abstainThreshold: number;
  hybridAlpha: number;
  chunkSizeTokens: number;
  chunkOverlapRatio: number;
  topK: number;
  strictClosedBook: boolean;
  xmlInjectionDefense: boolean;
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
}

export interface EvalResultItem {
  id: string;
  category: 'contract' | 'security' | 'research' | 'cross-doc' | 'out-of-scope';
  question: string;
  answerable: boolean;
  expectedDocLabel?: string;
  expectedPages?: number[];
  top1CosineScore: number;
  top5Docs: { docLabel: string; pageNumber: number; cosineScore: number; hybridScore: number }[];
  abstained: boolean;
  faithfulnessScore: number;
  citationCount: number;
  recallHit: boolean | null;
  abstentionCorrect: boolean | null;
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
  documents: DocumentRecord[];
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

export type ActiveNav = 'workspace' | 'documents' | 'eval' | 'settings';

export interface ActiveHighlightTarget {
  docId: string;
  pageNumber: number;
  paragraphIndex: number;
  exactQuote: string;
  citationBadge?: string;
  cosineScore?: number;
  clickedAt: number;
}
