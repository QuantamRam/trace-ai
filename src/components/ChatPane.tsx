import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileText,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type {
  ActiveHighlightTarget,
  ChatThread,
  CitationRef,
  DocumentRecord,
  QueryScope,
  RetrievedCandidate,
  WorkspaceSettings,
} from '../types';
import { CitationBadge } from './CitationBadge';
import { AbstainCard } from './AbstainCard';
import { Composer } from './Composer';
import { EmptyState } from './EmptyState';
import { AccountMenu } from './AccountMenu';

interface ChatPaneProps {
  threads: ChatThread[];
  thread: ChatThread | null;
  documents: DocumentRecord[];
  settings: WorkspaceSettings;
  userName: string;
  userEmail: string;
  query: string;
  onQueryChange: (v: string) => void;
  onSubmitQuery: (overrideQuery?: string, overrideScope?: QueryScope) => void;
  isStreaming: boolean;
  streamingText: string;
  streamingCandidates: RetrievedCandidate[];
  scope: QueryScope;
  onScopeChange: (s: QueryScope) => void;
  selectedDocId: string | null;
  onSelectedDocChange: (id: string | null) => void;
  activeHighlight: ActiveHighlightTarget | null;
  onCitationClick: (citation: CitationRef) => void;
  onInspectCandidate: (c: RetrievedCandidate) => void;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onOpenExport: () => void;
  onOpenSettings: (tab?: string) => void;
  onOpenSearch: () => void;
  onToggleTheme: () => void;
  onUploadFile: (file: File) => void;
  onFeedback: (messageId: string, feedback: 'up' | 'down') => void;
  onCopy: (text: string, label?: string) => void;
  viewerOpen: boolean;
  onToggleViewer: () => void;
  widthStyle?: string;
}

function matchStrength(score: number): { label: string; pct: number } {
  if (score >= 0.85) return { label: 'Strong match', pct: Math.min(100, Math.round(score * 100)) };
  if (score >= 0.72) return { label: 'Good match', pct: Math.round(score * 100) };
  return { label: 'Partial match', pct: Math.round(score * 100) };
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  threads,
  thread,
  documents,
  settings,
  userName,
  userEmail,
  query,
  onQueryChange,
  onSubmitQuery,
  isStreaming,
  streamingText,
  streamingCandidates,
  scope,
  onScopeChange,
  selectedDocId,
  onSelectedDocChange,
  activeHighlight,
  onCitationClick,
  onInspectCandidate,
  onSelectThread,
  onNewThread,
  onOpenExport,
  onOpenSettings,
  onOpenSearch,
  onToggleTheme,
  onUploadFile,
  onFeedback,
  onCopy,
  viewerOpen,
  onToggleViewer,
  widthStyle,
}) => {
  const [expandedSourcesIds, setExpandedSourcesIds] = useState<Set<string>>(new Set());
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevThreadIdRef = useRef<string | null>(null);

  const activeDocs = documents.filter((d) => d.status === 'indexed' && d.active);
  const docById = new Map(documents.map((d) => [d.id, d]));

  useEffect(() => {
    const curId = thread?.id || null;
    if (prevThreadIdRef.current !== curId) {
      prevThreadIdRef.current = curId;
      requestAnimationFrame(() => {
        if (messagesScrollRef.current) messagesScrollRef.current.scrollTop = 0;
      });
      return;
    }
    if (isStreaming || streamingText) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [thread?.id, thread?.messages.length, isStreaming, streamingText]);

  const toggleSources = (id: string) => {
    setExpandedSourcesIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const hasMessages = Boolean(thread && thread.messages.length > 0);
  const openTabs = threads.slice(0, 5);

  return (
    <section
      className="floating-panel view-animate"
      style={{ flex: widthStyle ? 'none' : 1, width: widthStyle }}
      aria-label="Workspace chat"
    >
      {/* Top Bar — mirrors Agentra chat.png (Conversation tabs + Export + Account pill) */}
      <header className="panel-topbar">
        <div className="topbar-left" style={{ gap: 8 }}>
          {hasMessages && (
            <button
              type="button"
              className="icon-btn circle"
              onClick={onNewThread}
              title="New chat"
              aria-label="New chat"
            >
              <ArrowLeft size={17} />
            </button>
          )}

          {openTabs.length > 0 && !hasMessages ? (
            <div className="conv-tabs-bar" role="tablist" aria-label="Open chats">
              {openTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === thread?.id}
                  className={`conv-tab ${t.id === thread?.id ? 'active' : ''}`}
                  onClick={() => onSelectThread(t.id)}
                >
                  <span>{t.title}</span>
                </button>
              ))}
              <button
                type="button"
                className="conv-tab-add"
                onClick={onNewThread}
                title="New chat"
                aria-label="Start new chat"
              >
                <Plus size={15} />
              </button>
            </div>
          ) : (
            <h2 className="topbar-title">
              {hasMessages ? thread?.title : 'Trace AI'}
            </h2>
          )}
        </div>

        <div className="topbar-actions">
          {hasMessages && (
            <button
              type="button"
              className="btn-pill primary sm"
              onClick={onOpenExport}
              title="Export this brief with source quotes"
            >
              <Download size={13} />
              <span>Export</span>
            </button>
          )}

          {hasMessages && (
            <button
              type="button"
              className="icon-btn circle"
              onClick={onToggleViewer}
              title={viewerOpen ? 'Hide document panel' : 'Show document panel'}
              aria-label="Toggle document panel"
            >
              {viewerOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </button>
          )}

          <AccountMenu
            userName={userName}
            userEmail={userEmail}
            theme={settings.theme}
            onToggleTheme={onToggleTheme}
            onOpenSettings={onOpenSettings}
            onOpenSearch={onOpenSearch}
          />
        </div>
      </header>

      {/* Empty State OR Active Conversation */}
      {!hasMessages && !isStreaming ? (
        <EmptyState
          query={query}
          onQueryChange={onQueryChange}
          onSubmit={(oq) => onSubmitQuery(oq)}
          isStreaming={isStreaming}
          scope={scope}
          onScopeChange={onScopeChange}
          selectedDocId={selectedDocId}
          onSelectedDocChange={onSelectedDocChange}
          documents={documents}
          settings={settings}
          onOpenSettings={() => onOpenSettings('api')}
          onUploadFile={onUploadFile}
          inputRef={inputRef}
        />
      ) : (
        <>
          <div className="messages-scroll" ref={messagesScrollRef}>
            {thread?.messages.map((msg, idx) => {
              if (msg.role === 'user') {
                const scopedDoc = msg.scopedDocId ? docById.get(msg.scopedDocId) : null;
                return (
                  <div key={msg.id} className="message-user-row message-enter">
                    {msg.scope === 'selected' && scopedDoc && (
                      <div className="knowledge-chip-row">
                        <button
                          type="button"
                          className="knowledge-chip"
                          onClick={() =>
                            onInspectCandidate({
                              rank: 1,
                              chunkId: scopedDoc.id,
                              docId: scopedDoc.id,
                              docLabel: scopedDoc.label,
                              docTitle: scopedDoc.title,
                              pageNumber: 1,
                              paragraphIndex: 1,
                              text: '',
                              preview: '',
                              cosineScore: 1,
                              bm25Score: 0,
                              bm25Norm: 0,
                              hybridScore: 1,
                              matchedTerms: [],
                            })
                          }
                        >
                          <span className="knowledge-chip-icon">
                            <FileText size={13} />
                          </span>
                          <span style={{ textAlign: 'left' }}>
                            <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {scopedDoc.title}
                            </span>
                            <span style={{ display: 'block', fontSize: 10.5, color: 'var(--text-tertiary)' }}>
                              PDF · {scopedDoc.pageCount} pages
                            </span>
                          </span>
                        </button>
                      </div>
                    )}
                    <div className="user-bubble">{msg.content}</div>
                  </div>
                );
              }

              const prevUserMsg = thread.messages[idx - 1];
              const isSourcesOpen = expandedSourcesIds.has(msg.id);
              const citationById = new Map((msg.citations || []).map((c) => [c.id, c]));
              const sourceCount = msg.citations?.length || 0;

              return (
                <div key={msg.id} className="agent-message message-enter">
                  <div className="agent-header">
                    <div className="agent-identity">
                      <div className="agent-avatar" aria-hidden>
                        <ShieldCheck size={14} />
                      </div>
                      <span>Trace AI</span>
                    </div>

                    {!msg.abstained && (
                      <span className="sources-pill grounded">
                        <FileText size={12} />
                        {sourceCount} {sourceCount === 1 ? 'source' : 'sources'} cited
                      </span>
                    )}
                  </div>

                  <div className="agent-body-row">
                    <div className="agent-rail">
                      <div className="agent-rail-line" />
                    </div>

                    <div className="agent-content">
                      {msg.abstained ? (
                        <AbstainCard
                          message={msg}
                          currentScope={scope}
                          onSearchAllDocs={() => {
                            onScopeChange('all');
                            if (prevUserMsg?.content) {
                              onSubmitQuery(prevUserMsg.content, 'all');
                            }
                          }}
                          onRephraseQuery={() => {
                            if (prevUserMsg?.content) onQueryChange(prevUserMsg.content);
                            inputRef.current?.focus();
                          }}
                          onInspectCandidate={onInspectCandidate}
                        />
                      ) : (
                        <>
                          {/* Friendly expandable Sources Used row (zero technical jargon!) */}
                          {settings.showVerificationTrace && (
                            <button
                              type="button"
                              className="trace-toggle-btn"
                              onClick={() => toggleSources(msg.id)}
                            >
                              {isSourcesOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                              <span>
                                Checked {sourceCount} {sourceCount === 1 ? 'source' : 'sources'} · Verified
                              </span>
                            </button>
                          )}

                          {isSourcesOpen && (
                            <div className="trace-drawer">
                              <div
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: 'var(--text-tertiary)',
                                }}
                              >
                                Passages matched from your documents
                              </div>
                              <div className="candidate-list">
                                {(msg.candidates || []).slice(0, 4).map((c) => {
                                  const strength = matchStrength(c.cosineScore);
                                  return (
                                    <div
                                      key={c.chunkId}
                                      className="candidate-row"
                                      onClick={() => onInspectCandidate(c)}
                                      title="Jump to this page"
                                    >
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <div
                                          style={{
                                            fontSize: 12,
                                            fontWeight: 600,
                                            color: 'var(--text-primary)',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          {c.docLabel} · Page {c.pageNumber} — {c.docTitle}
                                        </div>
                                        <div
                                          style={{
                                            fontSize: 11.5,
                                            color: 'var(--text-tertiary)',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                          }}
                                        >
                                          {c.preview}
                                        </div>
                                      </div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                                        <div className="match-meter" aria-hidden>
                                          <div
                                            className="match-meter-fill"
                                            style={{ width: `${strength.pct}%` }}
                                          />
                                        </div>
                                        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                          {strength.label}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Grounded Answer + Clickable Inline Citation Badges */}
                          <div className="answer-prose">
                            {msg.segments && msg.segments.length > 0 ? (
                              msg.segments.map((seg, si) => (
                                <p key={si} className="answer-sentence">
                                  {seg.text}
                                  {seg.citationIds.map((cid) => {
                                    const ref = citationById.get(cid);
                                    if (!ref) return null;
                                    const doc = docById.get(ref.docId);
                                    const isActive =
                                      activeHighlight?.docId === ref.docId &&
                                      activeHighlight?.pageNumber === ref.pageNumber &&
                                      activeHighlight?.citationBadge === ref.badge;
                                    return (
                                      <CitationBadge
                                        key={`${si}-${cid}`}
                                        citation={ref}
                                        colorIndex={doc?.colorIndex ?? 0}
                                        active={isActive}
                                        onClick={onCitationClick}
                                      />
                                    );
                                  })}
                                </p>
                              ))
                            ) : (
                              <p className="answer-sentence">{msg.content}</p>
                            )}
                          </div>

                          {/* Clean Action Toolbar */}
                          <div className="message-actions">
                            <button
                              type="button"
                              className={`msg-action-btn ${msg.feedback === 'up' ? 'active' : ''}`}
                              onClick={() => onFeedback(msg.id, 'up')}
                              title="Helpful"
                              aria-label="Mark answer helpful"
                            >
                              <ThumbsUp size={14} />
                            </button>
                            <button
                              type="button"
                              className={`msg-action-btn ${msg.feedback === 'down' ? 'active' : ''}`}
                              onClick={() => onFeedback(msg.id, 'down')}
                              title="Needs improvement"
                              aria-label="Mark answer needs improvement"
                            >
                              <ThumbsDown size={14} />
                            </button>
                            <button
                              type="button"
                              className="msg-action-btn"
                              onClick={() => onCopy(msg.content, 'Answer copied')}
                              title="Copy answer with citations"
                            >
                              <Copy size={14} />
                              <span>Copy</span>
                            </button>
                            {prevUserMsg && (
                              <button
                                type="button"
                                className="msg-action-btn"
                                onClick={() => onSubmitQuery(prevUserMsg.content)}
                                title="Try again"
                                aria-label="Ask again"
                              >
                                <RotateCcw size={14} />
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {isStreaming && (
              <div className="agent-message message-enter">
                <div className="agent-header">
                  <div className="agent-identity">
                    <div className="agent-avatar">
                      <ShieldCheck size={14} />
                    </div>
                    <span>Trace AI</span>
                  </div>
                  {streamingCandidates.length > 0 && (
                    <span className="sources-pill">Reading your files…</span>
                  )}
                </div>
                <div className="agent-body-row">
                  <div className="agent-rail">
                    <div className="agent-rail-line" />
                  </div>
                  <div className="agent-content">
                    {streamingText ? (
                      <div className="answer-prose">
                        <p className="answer-sentence">{streamingText}</p>
                      </div>
                    ) : (
                      <div className="thinking-dots" aria-label="Searching your documents">
                        <span />
                        <span />
                        <span />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <Composer
            value={query}
            onChange={onQueryChange}
            onSubmit={() => onSubmitQuery()}
            isStreaming={isStreaming}
            scope={scope}
            onScopeChange={onScopeChange}
            selectedDocId={selectedDocId}
            onSelectedDocChange={onSelectedDocChange}
            documents={documents}
            settings={settings}
            onOpenSettings={() => onOpenSettings('api')}
            onUploadFile={onUploadFile}
            inputRef={inputRef}
            placeholder="Ask a follow-up question…"
          />
        </>
      )}
    </section>
  );
};
