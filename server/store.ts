import fs from 'node:fs';
import path from 'node:path';
import type {
  ChatThread,
  DocumentChunk,
  DocumentRecord,
  EvalSuiteSummary,
  TelemetryStats,
  WorkspaceSettings,
} from './types.js';

interface PersistedState {
  documents: DocumentRecord[];
  chunks: DocumentChunk[];
  threads: ChatThread[];
  settings: WorkspaceSettings;
  telemetry: TelemetryStats;
  lastEval: EvalSuiteSummary | null;
}

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  provider: 'local',
  model: 'extractive-closed-book-v1',
  embeddingProvider: 'local',
  abstainThreshold: Number(process.env.ABSTAIN_THRESHOLD || 0.72),
  hybridAlpha: Number(process.env.HYBRID_ALPHA || 0.65),
  chunkSizeTokens: 512,
  chunkOverlapRatio: 0.15,
  topK: 5,
  strictClosedBook: true,
  xmlInjectionDefense: true,
  theme: 'light',
  highlightStyle: 'yellow-indigo',
  showVerificationTrace: true,
};

export const DEFAULT_TELEMETRY: TelemetryStats = {
  totalSessions: 1,
  sessionsWithCitationClick: 0,
  totalCitationClicks: 0,
  totalQueries: 0,
  totalAbstentions: 0,
  avgTtftMs: 0,
  avgCitationMapMs: 0,
  lastJumpLatencyMs: null,
  promptInjectionsBlocked: 0,
  ttftSamples: [],
  citationMapSamples: [],
};

export class WorkspaceStore {
  private filePath: string;
  public state: PersistedState;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'workspace-state.json');
    this.state = {
      documents: [],
      chunks: [],
      threads: [],
      settings: { ...DEFAULT_SETTINGS },
      telemetry: { ...DEFAULT_TELEMETRY },
      lastEval: null,
    };
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.filePath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<PersistedState>;
      if (raw.documents) this.state.documents = raw.documents;
      if (raw.chunks) this.state.chunks = raw.chunks;
      if (raw.threads) this.state.threads = raw.threads;
      if (raw.settings) this.state.settings = { ...DEFAULT_SETTINGS, ...raw.settings };
      if (raw.telemetry) this.state.telemetry = { ...DEFAULT_TELEMETRY, ...raw.telemetry };
      if (raw.lastEval !== undefined) this.state.lastEval = raw.lastEval;
    } catch {
      // ignore corrupted store and start fresh
    }
  }

  public save(): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state), 'utf-8');
    fs.renameSync(tmp, this.filePath);
  }

  public recordQueryLatency(ttftMs: number, citationMapMs: number, abstained: boolean, injectionsBlocked: number): void {
    const t = this.state.telemetry;
    t.totalQueries += 1;
    if (abstained) t.totalAbstentions += 1;
    t.promptInjectionsBlocked += injectionsBlocked;
    if (!abstained) {
      t.ttftSamples.push(ttftMs);
      t.citationMapSamples.push(citationMapMs);
      if (t.ttftSamples.length > 100) t.ttftSamples.shift();
      if (t.citationMapSamples.length > 100) t.citationMapSamples.shift();
      t.avgTtftMs = Math.round(t.ttftSamples.reduce((a, b) => a + b, 0) / t.ttftSamples.length);
      t.avgCitationMapMs = Math.round(
        t.citationMapSamples.reduce((a, b) => a + b, 0) / t.citationMapSamples.length
      );
    }
    this.save();
  }

  public recordCitationClick(threadId: string, jumpLatencyMs?: number): void {
    const thread = this.state.threads.find((th) => th.id === threadId);
    const t = this.state.telemetry;
    t.totalCitationClicks += 1;
    if (typeof jumpLatencyMs === 'number' && Number.isFinite(jumpLatencyMs)) {
      t.lastJumpLatencyMs = Math.max(8, Math.round(jumpLatencyMs));
    }
    if (thread) {
      if (thread.verifiedCitationClicks === 0) {
        t.sessionsWithCitationClick += 1;
      }
      thread.verifiedCitationClicks += 1;
    }
    t.totalSessions = Math.max(1, this.state.threads.length);
    this.save();
  }
}
