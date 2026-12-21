import type {
  ChatMessage,
  ChatThread,
  ChunkView,
  DocumentRecord,
  EvalSuiteSummary,
  LLMProvider,
  QueryScope,
  RetrievedCandidate,
  TelemetryStats,
  WorkspaceSettings,
  WorkspaceSnapshot,
} from './types';
import { browserEngine } from './browserEngine';

let useBrowserEngine: boolean | null = null;

async function detectMode(): Promise<boolean> {
  if (useBrowserEngine !== null) return useBrowserEngine;
  try {
    const res = await fetch('/api/workspace', { headers: { Accept: 'application/json' } });
    const ct = res.headers.get('content-type') || '';
    useBrowserEngine = !(res.ok && ct.includes('application/json'));
  } catch {
    useBrowserEngine = true;
  }
  return useBrowserEngine;
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      msg = data.error || data.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getDocumentFileUrl: async (doc: DocumentRecord): Promise<string> => {
    if (doc.fileUrl) return doc.fileUrl;
    if (await detectMode()) {
      return (await browserEngine.getDocumentFileUrl(doc.id)) || `/samples/${doc.fileName}`;
    }
    return `/api/documents/${encodeURIComponent(doc.id)}/file`;
  },

  getWorkspace: async (): Promise<WorkspaceSnapshot> => {
    if (await detectMode()) return browserEngine.getWorkspace();
    return jsonFetch<WorkspaceSnapshot>('/api/workspace');
  },

  resetWorkspace: async () => {
    if (await detectMode()) return browserEngine.resetWorkspace();
    return jsonFetch<WorkspaceSnapshot>('/api/workspace/reset', { method: 'POST' });
  },

  getDocuments: async () => {
    if (await detectMode()) return browserEngine.getDocuments();
    return jsonFetch<{ documents: DocumentRecord[] }>('/api/documents');
  },

  uploadDocument: async (
    file: File,
    embeddingProvider?: 'local' | 'openai' | 'gemini',
    embeddingApiKey?: string
  ): Promise<DocumentRecord> => {
    if (await detectMode()) {
      return browserEngine.uploadDocument(file, embeddingProvider, embeddingApiKey);
    }
    const fd = new FormData();
    fd.append('file', file);
    if (embeddingProvider) fd.append('embeddingProvider', embeddingProvider);
    if (embeddingApiKey) fd.append('embeddingApiKey', embeddingApiKey);
    const data = await jsonFetch<{ document: DocumentRecord }>('/api/documents/upload', {
      method: 'POST',
      body: fd,
    });
    return data.document;
  },

  updateDocument: async (id: string, patch: { active?: boolean; title?: string }) => {
    if (await detectMode()) return browserEngine.updateDocument(id, patch);
    return jsonFetch<{ document: DocumentRecord }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  reindexDocument: async (
    id: string,
    embeddingProvider?: 'local' | 'openai' | 'gemini',
    embeddingApiKey?: string
  ) => {
    if (await detectMode()) {
      return browserEngine.reindexDocument(id, embeddingProvider, embeddingApiKey);
    }
    return jsonFetch<{ document: DocumentRecord }>(
      `/api/documents/${encodeURIComponent(id)}/reindex`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embeddingProvider, embeddingApiKey }),
      }
    );
  },

  deleteDocument: async (id: string) => {
    if (await detectMode()) return browserEngine.deleteDocument(id);
    return jsonFetch<{ documents: DocumentRecord[] }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getDocumentChunks: async (id: string) => {
    if (await detectMode()) return browserEngine.getDocumentChunks(id);
    return jsonFetch<{ chunks: ChunkView[] }>(`/api/documents/${encodeURIComponent(id)}/chunks`);
  },

  createThread: async (payload?: {
    title?: string;
    scope?: QueryScope;
    selectedDocId?: string | null;
  }) => {
    if (await detectMode()) return browserEngine.createThread(payload);
    return jsonFetch<{ thread: ChatThread }>('/api/threads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
  },

  updateThread: async (
    id: string,
    patch: { title?: string; scope?: QueryScope; selectedDocId?: string | null }
  ) => {
    if (await detectMode()) return browserEngine.updateThread(id, patch);
    return jsonFetch<{ thread: ChatThread }>(`/api/threads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  deleteThread: async (id: string) => {
    if (await detectMode()) return browserEngine.deleteThread(id);
    return jsonFetch<{ threads: ChatThread[] }>(`/api/threads/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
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
  ): Promise<void> => {
    if (await detectMode()) {
      return browserEngine.streamChat(payload, handlers);
    }

    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok || !res.body) {
      handlers.onError?.(`Stream failed (HTTP ${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';

      for (const block of parts) {
        let event = 'message';
        let dataLine = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const parsed = JSON.parse(dataLine);
          if (event === 'meta') handlers.onMeta?.(parsed);
          else if (event === 'retrieval') handlers.onRetrieval?.(parsed);
          else if (event === 'token') handlers.onToken?.(parsed.token || '');
          else if (event === 'final') handlers.onFinal?.(parsed);
          else if (event === 'error') handlers.onError?.(parsed.message || 'Unknown stream error');
        } catch {
          // ignore malformed event chunk
        }
      }
    }
  },

  recordCitationClick: async (threadId: string, jumpLatencyMs: number) => {
    if (await detectMode()) return browserEngine.recordCitationClick(threadId, jumpLatencyMs);
    return jsonFetch<{ telemetry: TelemetryStats }>('/api/telemetry/citation-click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId, jumpLatencyMs }),
    });
  },

  setFeedback: async (threadId: string, messageId: string, feedback: 'up' | 'down' | null) => {
    if (await detectMode()) return browserEngine.setFeedback(threadId, messageId, feedback);
    return jsonFetch<{ message: ChatMessage }>(
      `/api/messages/${encodeURIComponent(threadId)}/${encodeURIComponent(messageId)}/feedback`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback }),
      }
    );
  },

  exportMarkdown: async (threadId: string) => {
    if (await detectMode()) return browserEngine.exportMarkdown(threadId);
    return jsonFetch<{ fileName: string; markdown: string }>('/api/export/markdown', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId }),
    });
  },

  exportPdfBlob: async (threadId: string): Promise<{ blob: Blob; fileName: string }> => {
    if (await detectMode()) return browserEngine.exportPdfBlob(threadId);
    const res = await fetch('/api/export/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ threadId }),
    });
    if (!res.ok) throw new Error(`PDF export failed (HTTP ${res.status})`);
    const disp = res.headers.get('Content-Disposition') || '';
    const match = disp.match(/filename="([^"]+)"/);
    const fileName = match ? match[1] : 'Trace_AI_Brief.pdf';
    return { blob: await res.blob(), fileName };
  },

  runEval: async (embeddingApiKey?: string) => {
    if (await detectMode()) return browserEngine.runEval(embeddingApiKey);
    return jsonFetch<{ summary: EvalSuiteSummary }>('/api/eval/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeddingApiKey }),
    });
  },

  updateSettings: async (patch: Partial<WorkspaceSettings>) => {
    if (await detectMode()) return browserEngine.updateSettings(patch);
    return jsonFetch<{ settings: WorkspaceSettings }>('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  },

  testApiKey: async (provider: LLMProvider, apiKey: string) => {
    if (await detectMode()) return browserEngine.testApiKey(provider, apiKey);
    return jsonFetch<{ ok: boolean; message: string }>('/api/settings/test-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, apiKey }),
    });
  },
};
