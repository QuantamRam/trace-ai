import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import type { ActiveNav, ChatThread, DocumentRecord } from '../types';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeNav: ActiveNav;
  onNavChange: (nav: ActiveNav) => void;
  onOpenSearch: () => void;
  documents: DocumentRecord[];
  maxDocuments: number;
  selectedDocId: string | null;
  onSelectDoc: (docId: string) => void;
  onToggleDocActive: (docId: string, active: boolean) => void;
  onDeleteDoc: (docId: string) => void;
  onUploadFile: (file: File) => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onNewThread: () => void;
  onDeleteThread: (threadId: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

function friendlyDocStatus(doc: DocumentRecord): string {
  if (doc.status === 'error') {
    if (doc.errorCode === 'ERROR_PASSWORD_PROTECTED') return 'Password-protected';
    if (doc.errorCode === 'ERROR_SCANNED_OCR_EXCLUDED') return 'No readable text';
    return 'Could not open PDF';
  }
  if (doc.status !== 'indexed') return 'Preparing file…';
  return `${doc.pageCount} pages`;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  activeNav,
  onNavChange,
  onOpenSearch,
  documents,
  maxDocuments,
  selectedDocId,
  onSelectDoc,
  onToggleDocActive,
  onDeleteDoc,
  onUploadFile,
  threads,
  activeThreadId,
  onSelectThread,
  onNewThread,
  onDeleteThread,
  theme,
  onToggleTheme,
}) => {
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const validDocs = documents.filter((d) => d.status !== 'error');
  const activeCount = documents.filter((d) => d.status === 'indexed' && d.active).length;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) =>
      f.name.toLowerCase().endsWith('.pdf')
    );
    if (files[0]) onUploadFile(files[0]);
  };

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="Workspace navigation">
      <div className="sidebar-header">
        {!collapsed && (
          <button
            type="button"
            className="brand-btn"
            onClick={() => onNavChange('workspace')}
            aria-label="Go to Trace AI home"
          >
            <BrandLogo height={20} theme={theme} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      {/* Primary Nav (Mirrors Agentra Sidebar: New chat, Search, Documents, Insights, Settings) */}
      <nav className="sidebar-nav">
        <button
          type="button"
          className={`nav-tab ${activeNav === 'workspace' && !activeThreadId ? 'active' : ''}`}
          onClick={onNewThread}
          title="New chat"
        >
          <PenLine size={17} />
          {!collapsed && <span>New chat</span>}
        </button>

        <button
          type="button"
          className="nav-tab"
          onClick={onOpenSearch}
          title="Search chats & files (⌘K)"
        >
          <Search size={17} />
          {!collapsed && (
            <>
              <span>Search</span>
              <span className="palette-kbd" style={{ marginLeft: 'auto', fontSize: 10 }}>
                ⌘K
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeNav === 'documents' ? 'active' : ''}`}
          onClick={() => onNavChange('documents')}
          title="Documents"
        >
          <FolderOpen size={17} />
          {!collapsed && (
            <>
              <span>Documents</span>
              <span className="nav-badge">
                {validDocs.length}/{maxDocuments}
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeNav === 'eval' ? 'active' : ''}`}
          onClick={() => onNavChange('eval')}
          title="Insights"
        >
          <BarChart3 size={17} />
          {!collapsed && <span>Insights</span>}
        </button>

        <button
          type="button"
          className={`nav-tab ${activeNav === 'settings' ? 'active' : ''}`}
          onClick={() => onNavChange('settings')}
          title="Settings"
        >
          <Settings size={17} />
          {!collapsed && <span>Settings</span>}
        </button>
      </nav>

      {!collapsed && (
        <div className="sidebar-scroll">
          {/* Your Files Section */}
          <div className="sidebar-section">
            <div className="sidebar-section-header">
              <span>Your files ({activeCount} on)</span>
              <button
                type="button"
                className="pill-plus-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={validDocs.length >= maxDocuments}
                title={
                  validDocs.length >= maxDocuments
                    ? `Limit of ${maxDocuments} PDFs reached`
                    : 'Upload PDF'
                }
              >
                <Plus size={12} />
                Add
              </button>
              <input
                ref={fileInputRef}
                id="sidebar-pdf-upload"
                name="sidebar-pdf-upload"
                type="file"
                accept="application/pdf,.pdf"
                aria-label="Upload PDF from sidebar"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadFile(file);
                  e.target.value = '';
                }}
              />
            </div>

            <div
              className={`sidebar-dropzone ${dragging ? 'dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
            >
              <FileUp size={14} />
              <span>Drop a PDF here to add it</span>
            </div>

            <div className="sidebar-doc-list">
              {documents.map((doc) => {
                const isIndexing =
                  doc.status === 'queued' ||
                  doc.status === 'parsing' ||
                  doc.status === 'chunking' ||
                  doc.status === 'embedding';
                const isError = doc.status === 'error';
                const isSelected = selectedDocId === doc.id && activeNav === 'workspace';

                return (
                  <div
                    key={doc.id}
                    className={`sidebar-doc-item ${isSelected ? 'selected' : ''} ${isError ? 'error' : ''}`}
                  >
                    <div className="sidebar-doc-top">
                      <span
                        className={`doc-dot-badge ${isError ? 'doc-color-err' : `doc-color-${doc.colorIndex % 5}`}`}
                      >
                        {isError ? <AlertCircle size={11} /> : doc.label}
                      </span>

                      <div
                        className="sidebar-doc-info"
                        onClick={() => {
                          if (!isError) onSelectDoc(doc.id);
                          else onNavChange('documents');
                        }}
                        title={doc.title}
                      >
                        <div className="sidebar-doc-title">{doc.title}</div>
                        <div className={`sidebar-doc-meta ${isError ? 'error-text' : ''}`}>
                          {friendlyDocStatus(doc)}
                        </div>
                      </div>

                      {doc.status === 'indexed' && (
                        <button
                          type="button"
                          className={`toggle-switch ${doc.active ? 'on' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDocActive(doc.id, !doc.active);
                          }}
                          role="switch"
                          aria-checked={doc.active}
                          aria-label={`Include ${doc.title} in answers`}
                          title={
                            doc.active
                              ? 'Included in answers — click to pause'
                              : 'Paused — click to include'
                          }
                        />
                      )}

                      {isIndexing && <Loader2 size={14} className="spin" color="var(--ai-accent)" />}

                      {isError && (
                        <button
                          type="button"
                          className="icon-btn sm"
                          onClick={() => onDeleteDoc(doc.id)}
                          title="Dismiss file"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    {isIndexing && (
                      <div className="progress-track">
                        <div
                          className="progress-fill shimmer"
                          style={{ width: `${Math.max(18, doc.progress)}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Chats */}
          <div className="sidebar-section">
            <div className="sidebar-section-header">
              <span>Recent</span>
            </div>

            <div className="thread-list">
              {threads.map((t) => (
                <div
                  key={t.id}
                  className={`thread-item ${t.id === activeThreadId && activeNav === 'workspace' ? 'active' : ''}`}
                  onClick={() => {
                    onSelectThread(t.id);
                    onNavChange('workspace');
                  }}
                >
                  <span className="thread-title">{t.title}</span>
                  <button
                    type="button"
                    className="thread-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteThread(t.id);
                    }}
                    title="Delete chat"
                    aria-label="Delete chat"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="sidebar-footer">
        {!collapsed ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div
              className="closed-book-pill"
              style={{ flex: 1 }}
              title="Answers come strictly from your uploaded documents."
            >
              <span className="closed-book-dot" />
              <span>Sources only</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              aria-label="Toggle theme"
              style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-subtle)' }}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Upload PDF"
            >
              <FileText size={17} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              title="Toggle theme"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
