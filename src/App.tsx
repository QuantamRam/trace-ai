import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  ActiveHighlightTarget,
  ActiveNav,
  ChatThread,
  CitationRef,
  DocumentRecord,
  EvalSuiteSummary,
  QueryScope,
  RetrievedCandidate,
  TelemetryStats,
  WorkspaceSettings,
} from './types';
import { api } from './api';
import { Sidebar } from './components/Sidebar';
import { ChatPane } from './components/ChatPane';
import { SourceViewer } from './components/SourceViewer';
import { DocumentsView } from './components/DocumentsView';
import { EvalView } from './components/EvalView';
import { SettingsView, type SessionApiKeys } from './components/SettingsView';
import { ExportModal } from './components/ExportModal';
import { QuickSearchModal } from './components/QuickSearchModal';
import { ToastContainer, type ToastItem } from './components/Toast';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  provider: 'local',
  model: 'extractive-closed-book-v1',
  embeddingProvider: 'local',
  abstainThreshold: 0.72,
  hybridAlpha: 0.65,
  chunkSizeTokens: 512,
  chunkOverlapRatio: 0.15,
  topK: 5,
  strictClosedBook: true,
  xmlInjectionDefense: true,
  theme: 'light',
  highlightStyle: 'yellow-indigo',
  showVerificationTrace: true,
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);
  const [telemetry, setTelemetry] = useState<TelemetryStats>({
    totalSessions: 1,
    sessionsWithCitationClick: 0,
    totalCitationClicks: 0,
    totalQueries: 0,
    totalAbstentions: 0,
    avgTtftMs: 0,
    avgCitationMapMs: 0,
    lastJumpLatencyMs: null,
    promptInjectionsBlocked: 0,
  });
  const [lastEval, setLastEval] = useState<EvalSuiteSummary | null>(null);
  const [envStatus, setEnvStatus] = useState({
    openaiConfigured: false,
    anthropicConfigured: false,
    geminiConfigured: false,
  });
  const [limits, setLimits] = useState({ maxDocuments: 5, maxFileSizeMb: 25 });

  // Profile (local SaaS state)
  const [userName, setUserName] = useState(() => localStorage.getItem('trace_user_name') || 'Alex Morgan');
  const [userEmail, setUserEmail] = useState(() => localStorage.getItem('trace_user_email') || 'alex@traceai.app');

  // UI Navigation & Layout
  const [activeNav, setActiveNav] = useState<ActiveNav>('workspace');
  const [settingsTab, setSettingsTab] = useState<string>('general');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(true);
  const [viewerDocId, setViewerDocId] = useState<string | null>(null);
  const [splitPct, setSplitPct] = useState(55);
  const [draggingSplit, setDraggingSplit] = useState(false);

  // Composer & Streaming
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<QueryScope>('all');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingCandidates, setStreamingCandidates] = useState<RetrievedCandidate[]>([]);

  // Highlights, Modals & Eval
  const [activeHighlight, setActiveHighlight] = useState<ActiveHighlightTarget | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [evalRunning, setEvalRunning] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Session-only API keys
  const [apiKeys, setApiKeys] = useState<SessionApiKeys>({
    openai: '',
    anthropic: '',
    gemini: '',
  });

  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const pushToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Load workspace snapshot
  useEffect(() => {
    api
      .getWorkspace()
      .then((snap) => {
        setDocuments(snap.documents);
        setThreads(snap.threads);
        setSettings(snap.settings);
        setTelemetry(snap.telemetry);
        setLastEval(snap.lastEval);
        setEnvStatus(snap.envStatus);
        setLimits(snap.limits);
        if (snap.threads[0]) setActiveThreadId(snap.threads[0].id);
        const firstDoc = snap.documents.find((d) => d.status === 'indexed');
        if (firstDoc) {
          setViewerDocId(firstDoc.id);
          setSelectedDocId(firstDoc.id);
        }
      })
      .catch((err) => pushToast(`Unable to load workspace: ${err.message}`, 'error'))
      .finally(() => setLoading(false));
  }, [pushToast]);

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Global keyboard shortcuts (Cmd/Ctrl+K quick search, Escape closes modals)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch((v) => !v);
      } else if (e.key === 'Escape') {
        setShowSearch(false);
        setShowExport(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Poll documents while any file is preparing
  useEffect(() => {
    const hasPending = documents.some(
      (d) =>
        d.status === 'queued' ||
        d.status === 'parsing' ||
        d.status === 'chunking' ||
        d.status === 'embedding'
    );
    if (!hasPending) return;
    const timer = setInterval(async () => {
      try {
        const res = await api.getDocuments();
        setDocuments(res.documents);
      } catch {
        // ignore transient poll error
      }
    }, 450);
    return () => clearInterval(timer);
  }, [documents]);

  // Draggable split pane
  useEffect(() => {
    if (!draggingSplit) return;
    const onMove = (e: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(36, Math.min(72, pct)));
    };
    const onUp = () => setDraggingSplit(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingSplit]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;
  const hasMessages = Boolean(activeThread && activeThread.messages.length > 0);
  const totalPages = documents
    .filter((d) => d.status === 'indexed')
    .reduce((acc, d) => acc + d.pageCount, 0);

  const handleCopy = useCallback(
    (text: string, label = 'Copied') => {
      navigator.clipboard?.writeText(text).then(
        () => pushToast(label, 'success'),
        () => pushToast('Clipboard unavailable', 'error')
      );
    },
    [pushToast]
  );

  const handleUpdateSettings = async (patch: Partial<WorkspaceSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    try {
      const res = await api.updateSettings(patch);
      setSettings(res.settings);
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleOpenSettings = (tab?: string) => {
    if (tab) setSettingsTab(tab);
    setActiveNav('settings');
  };

  const handleUserProfileChange = (name: string, email: string) => {
    setUserName(name);
    setUserEmail(email);
    localStorage.setItem('trace_user_name', name);
    localStorage.setItem('trace_user_email', email);
    pushToast('Profile updated', 'success');
  };

  const handleUploadFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      pushToast('Please upload a PDF file.', 'error');
      return;
    }
    if (file.size > limits.maxFileSizeMb * 1024 * 1024) {
      pushToast(`File exceeds the ${limits.maxFileSizeMb} MB limit.`, 'error');
      return;
    }
    try {
      const embKey =
        settings.embeddingProvider === 'local' ? undefined : apiKeys[settings.embeddingProvider];
      const doc = await api.uploadDocument(file, settings.embeddingProvider, embKey);
      setDocuments((prev) => [...prev, doc]);
      pushToast(`Adding “${doc.title}”…`, 'info');
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleToggleDocActive = async (docId: string, active: boolean) => {
    setDocuments((prev) => prev.map((d) => (d.id === docId ? { ...d, active } : d)));
    try {
      const res = await api.updateDocument(docId, { active });
      setDocuments((prev) => prev.map((d) => (d.id === docId ? res.document : d)));
      pushToast(
        active ? `“${res.document.title}” included in answers` : `“${res.document.title}” paused`,
        'info'
      );
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleReindexDoc = async (docId: string) => {
    try {
      const embKey =
        settings.embeddingProvider === 'local' ? undefined : apiKeys[settings.embeddingProvider];
      const res = await api.reindexDocument(docId, settings.embeddingProvider, embKey);
      setDocuments((prev) => prev.map((d) => (d.id === docId ? res.document : d)));
      pushToast(`“${res.document.title}” refreshed`, 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    try {
      const res = await api.deleteDocument(docId);
      setDocuments(res.documents);
      if (viewerDocId === docId) {
        const next = res.documents.find((d) => d.status === 'indexed');
        setViewerDocId(next?.id || null);
      }
      pushToast('File removed', 'info');
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleNewThread = () => {
    setActiveThreadId(null);
    setActiveNav('workspace');
    setActiveHighlight(null);
    setQuery('');
  };

  const handleDeleteThread = async (threadId: string) => {
    try {
      const res = await api.deleteThread(threadId);
      setThreads(res.threads);
      if (activeThreadId === threadId) {
        setActiveThreadId(res.threads[0]?.id || null);
      }
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  const handleSubmitQuery = async (overrideQuery?: string, overrideScope?: QueryScope) => {
    const q = (overrideQuery ?? query).trim();
    if (!q || isStreaming) return;
    const effectiveScope = overrideScope ?? scope;
    setQuery('');
    setIsStreaming(true);
    setStreamingText('');
    setStreamingCandidates([]);
    setActiveNav('workspace');

    const activeApiKey =
      settings.provider === 'local' ? undefined : apiKeys[settings.provider] || undefined;
    const embKey =
      settings.embeddingProvider === 'local'
        ? undefined
        : apiKeys[settings.embeddingProvider] || undefined;

    let workingThreadId = activeThreadId;

    await api.streamChat(
      {
        threadId: workingThreadId,
        query: q,
        scope: effectiveScope,
        selectedDocId: effectiveScope === 'selected' ? selectedDocId : null,
        provider: settings.provider,
        model: settings.model,
        apiKey: activeApiKey,
        embeddingProvider: settings.embeddingProvider,
        embeddingApiKey: embKey,
        abstainThreshold: settings.abstainThreshold,
        hybridAlpha: settings.hybridAlpha,
      },
      {
        onMeta: ({ threadId, threadTitle, userMessage }) => {
          workingThreadId = threadId;
          setActiveThreadId(threadId);
          setThreads((prev) => {
            const exists = prev.find((t) => t.id === threadId);
            if (exists) {
              return prev.map((t) =>
                t.id === threadId
                  ? {
                      ...t,
                      title: threadTitle,
                      updatedAt: new Date().toISOString(),
                      messages: [...t.messages, userMessage],
                    }
                  : t
              );
            }
            const created: ChatThread = {
              id: threadId,
              title: threadTitle,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              scope: effectiveScope,
              selectedDocId,
              messages: [userMessage],
              verifiedCitationClicks: 0,
            };
            return [created, ...prev];
          });
        },
        onRetrieval: ({ candidates }) => {
          setStreamingCandidates(candidates);
        },
        onToken: (tok) => {
          setStreamingText((prev) => prev + tok);
        },
        onFinal: ({ assistantMessage, telemetry: updatedTelemetry }) => {
          setTelemetry(updatedTelemetry);
          setThreads((prev) =>
            prev.map((t) =>
              t.id === workingThreadId
                ? { ...t, messages: [...t.messages, assistantMessage] }
                : t
            )
          );
          if (!assistantMessage.abstained && assistantMessage.citations?.[0]) {
            setViewerOpen(true);
            setViewerDocId(assistantMessage.citations[0].docId);
          }
          setIsStreaming(false);
          setStreamingText('');
          setStreamingCandidates([]);
        },
        onError: (msg) => {
          pushToast(msg, 'error');
          setIsStreaming(false);
          setStreamingText('');
        },
      }
    );
  };

  const handleCitationClick = (citation: CitationRef) => {
    const start = performance.now();
    setViewerOpen(true);
    setViewerDocId(citation.docId);
    setActiveHighlight({
      docId: citation.docId,
      pageNumber: citation.pageNumber,
      paragraphIndex: citation.paragraphIndex,
      exactQuote: citation.exactQuote,
      citationBadge: citation.badge,
      cosineScore: citation.cosineScore,
      clickedAt: Date.now(),
    });
    if (activeThreadId) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThreadId
            ? { ...t, verifiedCitationClicks: (t.verifiedCitationClicks || 0) + 1 }
            : t
        )
      );
      const elapsed = Math.max(12, Math.round(performance.now() - start));
      api
        .recordCitationClick(activeThreadId, elapsed)
        .then((res) => setTelemetry(res.telemetry))
        .catch(() => {});
    }
  };

  const handleInspectCandidate = (c: RetrievedCandidate) => {
    setViewerOpen(true);
    setViewerDocId(c.docId);
    setActiveHighlight({
      docId: c.docId,
      pageNumber: c.pageNumber,
      paragraphIndex: c.paragraphIndex,
      exactQuote: c.text.slice(0, 260),
      citationBadge: `[${c.docLabel} • p.${c.pageNumber}]`,
      cosineScore: c.cosineScore,
      clickedAt: Date.now(),
    });
  };

  const handleSelectDocPage = (docId: string, pageNumber: number, quote?: string) => {
    setViewerDocId(docId);
    setSelectedDocId(docId);
    setViewerOpen(true);
    setActiveNav('workspace');
    if (!hasMessages && threads[0]) setActiveThreadId(threads[0].id);
    if (pageNumber > 1 || quote) {
      setActiveHighlight({
        docId,
        pageNumber,
        paragraphIndex: 1,
        exactQuote: quote || '',
        clickedAt: Date.now(),
      });
    }
  };

  const handleFeedback = async (messageId: string, feedback: 'up' | 'down') => {
    if (!activeThreadId) return;
    try {
      const res = await api.setFeedback(activeThreadId, messageId, feedback);
      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThreadId
            ? {
                ...t,
                messages: t.messages.map((m) => (m.id === messageId ? res.message : m)),
              }
            : t
        )
      );
    } catch {
      // ignore
    }
  };

  const handleRunEval = async () => {
    setEvalRunning(true);
    try {
      const embKey =
        settings.embeddingProvider === 'local'
          ? undefined
          : apiKeys[settings.embeddingProvider] || undefined;
      const res = await api.runEval(embKey);
      setLastEval(res.summary);
      pushToast(`Quality check complete — ${res.summary.faithfulnessPct}% cited`, 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
    } finally {
      setEvalRunning(false);
    }
  };

  const handleResetWorkspace = async () => {
    try {
      const snap = await api.resetWorkspace();
      setDocuments(snap.documents);
      setThreads(snap.threads);
      setSettings(snap.settings);
      setTelemetry(snap.telemetry);
      setLastEval(snap.lastEval);
      setActiveThreadId(snap.threads[0]?.id || null);
      setViewerDocId(snap.documents[0]?.id || null);
      setActiveHighlight(null);
      pushToast('Sample workspace restored', 'success');
    } catch (err: any) {
      pushToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div
        className="app-shell"
        style={{ alignItems: 'center', justifyContent: 'center', gap: 10 }}
      >
        <Loader2 size={22} className="spin" color="var(--ai-accent)" />
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)' }}>
          Opening Trace AI…
        </span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        activeNav={activeNav}
        onNavChange={setActiveNav}
        onOpenSearch={() => setShowSearch(true)}
        documents={documents}
        maxDocuments={limits.maxDocuments}
        selectedDocId={viewerDocId}
        onSelectDoc={(id) => {
          setViewerDocId(id);
          setSelectedDocId(id);
          setViewerOpen(true);
          setActiveNav('workspace');
        }}
        onToggleDocActive={handleToggleDocActive}
        onDeleteDoc={handleDeleteDoc}
        onUploadFile={handleUploadFile}
        threads={threads}
        activeThreadId={activeThreadId}
        onSelectThread={(id) => {
          setActiveThreadId(id);
          setActiveHighlight(null);
        }}
        onNewThread={handleNewThread}
        onDeleteThread={handleDeleteThread}
        theme={settings.theme}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
        }
      />

      <main className="main-stage">
        {activeNav === 'workspace' && (
          <div className="split-container" ref={splitContainerRef}>
            <ChatPane
              threads={threads}
              thread={activeThread}
              documents={documents}
              settings={settings}
              userName={userName}
              userEmail={userEmail}
              query={query}
              onQueryChange={setQuery}
              onSubmitQuery={handleSubmitQuery}
              isStreaming={isStreaming}
              streamingText={streamingText}
              streamingCandidates={streamingCandidates}
              scope={scope}
              onScopeChange={setScope}
              selectedDocId={selectedDocId}
              onSelectedDocChange={setSelectedDocId}
              activeHighlight={activeHighlight}
              onCitationClick={handleCitationClick}
              onInspectCandidate={handleInspectCandidate}
              onSelectThread={(id) => {
                setActiveThreadId(id);
                setActiveHighlight(null);
              }}
              onNewThread={handleNewThread}
              onOpenExport={() => setShowExport(true)}
              onOpenSettings={handleOpenSettings}
              onOpenSearch={() => setShowSearch(true)}
              onToggleTheme={() =>
                handleUpdateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
              }
              onUploadFile={handleUploadFile}
              onFeedback={handleFeedback}
              onCopy={handleCopy}
              viewerOpen={viewerOpen}
              onToggleViewer={() => setViewerOpen((v) => !v)}
              widthStyle={viewerOpen && hasMessages ? `${splitPct}%` : undefined}
            />

            {viewerOpen && hasMessages && (
              <>
                <div
                  className={`split-resizer ${draggingSplit ? 'dragging' : ''}`}
                  onMouseDown={() => setDraggingSplit(true)}
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize chat and document viewer"
                  title="Drag to resize"
                />
                <SourceViewer
                  documents={documents}
                  activeDocId={viewerDocId}
                  onSelectDoc={setViewerDocId}
                  activeHighlight={activeHighlight}
                  onClearHighlight={() => setActiveHighlight(null)}
                  highlightStyle={settings.highlightStyle}
                  lastJumpLatencyMs={telemetry.lastJumpLatencyMs}
                  onCopy={handleCopy}
                  widthStyle={`calc(${100 - splitPct}% - 12px)`}
                />
              </>
            )}
          </div>
        )}

        {activeNav === 'documents' && (
          <DocumentsView
            documents={documents}
            maxDocuments={limits.maxDocuments}
            maxFileSizeMb={limits.maxFileSizeMb}
            onUploadFile={handleUploadFile}
            onToggleActive={handleToggleDocActive}
            onInspectDoc={(id) => handleSelectDocPage(id, 1)}
            onReindexDoc={handleReindexDoc}
            onDeleteDoc={handleDeleteDoc}
          />
        )}

        {activeNav === 'eval' && (
          <EvalView
            telemetry={telemetry}
            lastEval={lastEval}
            running={evalRunning}
            onRunEval={handleRunEval}
          />
        )}

        {activeNav === 'settings' && (
          <SettingsView
            key={settingsTab}
            initialTab={settingsTab}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            apiKeys={apiKeys}
            onApiKeysChange={setApiKeys}
            envStatus={envStatus}
            userName={userName}
            userEmail={userEmail}
            onUserProfileChange={handleUserProfileChange}
            docCount={documents.filter((d) => d.status !== 'error').length}
            maxDocuments={limits.maxDocuments}
            totalPages={totalPages}
            onResetWorkspace={handleResetWorkspace}
          />
        )}
      </main>

      {showExport && activeThread && (
        <ExportModal
          thread={activeThread}
          onClose={() => setShowExport(false)}
          onCopy={handleCopy}
          onError={(m) => pushToast(m, 'error')}
        />
      )}

      <QuickSearchModal
        open={showSearch}
        onClose={() => setShowSearch(false)}
        documents={documents}
        threads={threads}
        theme={settings.theme}
        onSelectThread={(id) => {
          setActiveThreadId(id);
          setActiveNav('workspace');
        }}
        onSelectDocPage={handleSelectDocPage}
        onNewChat={handleNewThread}
        onOpenDocuments={() => setActiveNav('documents')}
        onOpenSettings={() => handleOpenSettings('general')}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: settings.theme === 'light' ? 'dark' : 'light' })
        }
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
}
