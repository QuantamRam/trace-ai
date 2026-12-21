import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type { ChatThread, DocumentRecord } from '../types';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  documents: DocumentRecord[];
  threads: ChatThread[];
  theme: 'light' | 'dark';
  onSelectThread: (threadId: string) => void;
  onSelectDocPage: (docId: string, pageNumber: number, quote?: string) => void;
  onNewChat: () => void;
  onOpenDocuments: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
}

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  open,
  onClose,
  documents,
  threads,
  theme,
  onSelectThread,
  onSelectDocPage,
  onNewChat,
  onOpenDocuments,
  onOpenSettings,
  onToggleTheme,
}) => {
  const [term, setTerm] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setTerm('');
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const indexedDocs = useMemo(
    () => documents.filter((d) => d.status === 'indexed'),
    [documents]
  );

  const q = term.trim().toLowerCase();

  const matchingDocs = useMemo(() => {
    if (!q) return indexedDocs;
    return indexedDocs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) || d.fileName.toLowerCase().includes(q)
    );
  }, [indexedDocs, q]);

  const matchingThreads = useMemo(() => {
    if (!q) return threads.slice(0, 4);
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [threads, q]);

  const pageHits = useMemo(() => {
    if (q.length < 3) return [];
    const hits: { doc: DocumentRecord; pageNumber: number; snippet: string }[] = [];
    for (const doc of indexedDocs) {
      for (const pg of doc.pages) {
        const idx = pg.text.toLowerCase().indexOf(q);
        if (idx >= 0) {
          const start = Math.max(0, idx - 32);
          const end = Math.min(pg.text.length, idx + q.length + 72);
          const raw = pg.text.slice(start, end).replace(/\s+/g, ' ').trim();
          hits.push({
            doc,
            pageNumber: pg.pageNumber,
            snippet: (start > 0 ? '…' : '') + raw + (end < pg.text.length ? '…' : ''),
          });
          if (hits.length >= 5) return hits;
        }
      }
    }
    return hits;
  }, [indexedDocs, q]);

  if (!open) return null;

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div
        className="palette-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Quick search"
      >
        <div className="palette-input-row">
          <Search size={18} color="var(--text-tertiary)" />
          <input
            ref={inputRef}
            id="quick-search-input"
            name="quick-search-input"
            aria-label="Search chats, files, or inside PDFs"
            className="palette-input"
            placeholder="Search chats, files, or keywords inside PDFs…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
          />
          <button
            type="button"
            className="icon-btn sm"
            onClick={onClose}
            aria-label="Close search"
          >
            <X size={16} />
          </button>
        </div>

        <div className="palette-results">
          {!q && (
            <>
              <div className="palette-group-label">Quick actions</div>
              <button
                type="button"
                className="palette-item"
                onClick={() => {
                  onNewChat();
                  onClose();
                }}
              >
                <div className="palette-item-left">
                  <Plus size={16} color="var(--ai-accent)" />
                  <span className="palette-item-title">New chat</span>
                </div>
                <span className="palette-kbd">Start fresh</span>
              </button>
              <button
                type="button"
                className="palette-item"
                onClick={() => {
                  onOpenDocuments();
                  onClose();
                }}
              >
                <div className="palette-item-left">
                  <Upload size={16} color="var(--text-secondary)" />
                  <span className="palette-item-title">Upload a PDF document</span>
                </div>
                <span className="palette-kbd">Files</span>
              </button>
              <button
                type="button"
                className="palette-item"
                onClick={() => {
                  onToggleTheme();
                  onClose();
                }}
              >
                <div className="palette-item-left">
                  {theme === 'light' ? (
                    <Moon size={16} color="var(--text-secondary)" />
                  ) : (
                    <Sun size={16} color="var(--text-secondary)" />
                  )}
                  <span className="palette-item-title">
                    Switch to {theme === 'light' ? 'Dark' : 'Light'} appearance
                  </span>
                </div>
              </button>
              <button
                type="button"
                className="palette-item"
                onClick={() => {
                  onOpenSettings();
                  onClose();
                }}
              >
                <div className="palette-item-left">
                  <Settings size={16} color="var(--text-secondary)" />
                  <span className="palette-item-title">Workspace settings</span>
                </div>
              </button>
            </>
          )}

          {pageHits.length > 0 && (
            <>
              <div className="palette-group-label">Matches inside your documents</div>
              {pageHits.map((hit, i) => (
                <button
                  key={`${hit.doc.id}-${hit.pageNumber}-${i}`}
                  type="button"
                  className="palette-item"
                  onClick={() => {
                    onSelectDocPage(hit.doc.id, hit.pageNumber, hit.snippet);
                    onClose();
                  }}
                >
                  <div className="palette-item-left">
                    <FileText size={16} color="var(--ai-accent)" />
                    <div style={{ minWidth: 0 }}>
                      <div className="palette-item-title">
                        {hit.doc.title} · Page {hit.pageNumber}
                      </div>
                      <div className="palette-item-sub">{hit.snippet}</div>
                    </div>
                  </div>
                  <span className="palette-kbd">Open</span>
                </button>
              ))}
            </>
          )}

          {matchingDocs.length > 0 && (
            <>
              <div className="palette-group-label">Documents</div>
              {matchingDocs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="palette-item"
                  onClick={() => {
                    onSelectDocPage(d.id, 1);
                    onClose();
                  }}
                >
                  <div className="palette-item-left">
                    <FileText size={16} color="var(--text-secondary)" />
                    <div style={{ minWidth: 0 }}>
                      <div className="palette-item-title">{d.title}</div>
                      <div className="palette-item-sub">
                        {d.pageCount} pages · {d.active ? 'Included in answers' : 'Paused'}
                      </div>
                    </div>
                  </div>
                  <span className="palette-kbd">{d.label}</span>
                </button>
              ))}
            </>
          )}

          {matchingThreads.length > 0 && (
            <>
              <div className="palette-group-label">Recent chats</div>
              {matchingThreads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="palette-item"
                  onClick={() => {
                    onSelectThread(t.id);
                    onClose();
                  }}
                >
                  <div className="palette-item-left">
                    <MessageSquare size={16} color="var(--text-secondary)" />
                    <span className="palette-item-title">{t.title}</span>
                  </div>
                  <span className="palette-kbd">
                    {Math.max(1, Math.ceil(t.messages.length / 2))} Q&amp;A
                  </span>
                </button>
              ))}
            </>
          )}

          {q && matchingDocs.length === 0 && matchingThreads.length === 0 && pageHits.length === 0 && (
            <div style={{ padding: '26px 12px', textAlign: 'center', fontSize: 13.5, color: 'var(--text-tertiary)' }}>
              No files, chats, or text matched “{term}”.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
