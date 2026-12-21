import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  FileUp,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { DocumentRecord } from '../types';

interface DocumentsViewProps {
  documents: DocumentRecord[];
  maxDocuments: number;
  maxFileSizeMb: number;
  onUploadFile: (file: File) => void;
  onToggleActive: (docId: string, active: boolean) => void;
  onInspectDoc: (docId: string) => void;
  onReindexDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => void;
}

type DocFilter = 'all' | 'active' | 'paused' | 'issues';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function friendlyErrorCopy(doc: DocumentRecord): string {
  if (doc.errorCode === 'ERROR_PASSWORD_PROTECTED') {
    return 'This PDF is password-protected. Please unlock it and upload again.';
  }
  if (doc.errorCode === 'ERROR_SCANNED_OCR_EXCLUDED') {
    return 'No selectable text found. Scanned image-only PDFs are not supported yet.';
  }
  return 'We could not read this file. Please try exporting a standard PDF.';
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  documents,
  maxDocuments,
  maxFileSizeMb,
  onUploadFile,
  onToggleActive,
  onInspectDoc,
  onReindexDoc,
  onDeleteDoc,
}) => {
  const [dragging, setDragging] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filter, setFilter] = useState<DocFilter>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const validDocs = documents.filter((d) => d.status !== 'error');
  const activeCount = documents.filter((d) => d.status === 'indexed' && d.active).length;
  const quotaFull = validDocs.length >= maxDocuments;

  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return documents.filter((doc) => {
      if (filter === 'active' && !(doc.status === 'indexed' && doc.active)) return false;
      if (filter === 'paused' && !(doc.status === 'indexed' && !doc.active)) return false;
      if (filter === 'issues' && doc.status !== 'error') return false;
      if (q && !doc.title.toLowerCase().includes(q) && !doc.fileName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [documents, filter, searchTerm]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files[0]) onUploadFile(files[0]);
  };

  return (
    <section className="floating-panel view-animate" style={{ flex: 1 }}>
      <div className="subview-scroll">
        {/* Header (matches Agentra connectors.png) */}
        <div className="subview-header" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1 className="subview-title">Documents</h1>
            <p className="subview-subtitle">
              Manage the PDFs Trace AI uses to answer and cite your questions.
            </p>
          </div>
          <button
            type="button"
            className="btn-pill primary"
            disabled={quotaFull}
            onClick={() => inputRef.current?.click()}
          >
            <FileUp size={15} />
            <span>Upload PDF</span>
          </button>
        </div>

        {/* Search & Filter Row (exact Agentra connectors.png pattern!) */}
        <div className="docs-toolbar">
          <div className="scope-control">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['paused', 'Paused'],
                ['issues', 'Issues'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`scope-pill ${filter === k ? 'active' : ''}`}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="search-pill-input">
            <Search size={14} color="var(--text-tertiary)" />
            <input
              id="docs-search-input"
              name="docs-search-input"
              type="text"
              aria-label="Search your documents"
              placeholder="Search documents…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-tertiary)' }}>
              {validDocs.length} of {maxDocuments} PDFs used · {activeCount} active
            </span>
            <div className="progress-track" style={{ width: 92, height: 6 }}>
              <div
                className="progress-fill"
                style={{ width: `${Math.min(100, (validDocs.length / maxDocuments) * 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Drag-and-drop Upload Zone */}
        <div
          className={`docs-dropzone-large ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!quotaFull) inputRef.current?.click();
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !quotaFull) inputRef.current?.click();
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div className="doc-icon-box" style={{ background: 'var(--bg-panel)' }}>
              <FileUp size={20} color="var(--ai-accent)" />
            </div>
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                {quotaFull
                  ? `You've reached your ${maxDocuments}-file workspace limit`
                  : 'Drag and drop a PDF here, or click to browse'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)' }}>
                {quotaFull
                  ? 'Remove a file below to upload a new document.'
                  : `Supports contracts, policies, and research papers up to ${maxFileSizeMb} MB each.`}
              </div>
            </div>
          </div>
          <span className="status-pill info">Ready in seconds</span>
          <input
            ref={inputRef}
            id="documents-pdf-upload"
            name="documents-pdf-upload"
            type="file"
            accept="application/pdf,.pdf"
            aria-label="Upload PDF document"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadFile(file);
              e.target.value = '';
            }}
          />
        </div>

        {/* Clean Document Rows */}
        <div className="doc-row-list">
          {filteredDocs.map((doc) => {
            const isError = doc.status === 'error';
            const isIndexing =
              doc.status === 'queued' ||
              doc.status === 'parsing' ||
              doc.status === 'chunking' ||
              doc.status === 'embedding';

            return (
              <div key={doc.id} className="doc-row">
                <div className="doc-row-left">
                  <div
                    className="doc-icon-box"
                    style={
                      isError
                        ? {
                            background: 'var(--status-error-subtle)',
                            borderColor: 'rgba(237,66,54,0.3)',
                          }
                        : undefined
                    }
                  >
                    {isError ? (
                      <AlertTriangle size={20} color="var(--status-error)" />
                    ) : isIndexing ? (
                      <Loader2 size={20} className="spin" color="var(--ai-accent)" />
                    ) : (
                      <FileText size={20} color="var(--ai-accent)" />
                    )}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`doc-dot-badge ${isError ? 'doc-color-err' : `doc-color-${doc.colorIndex % 5}`}`}
                      >
                        {isError ? 'Issue' : doc.label}
                      </span>
                      <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {doc.title}
                      </span>
                      {doc.isSample && (
                        <span
                          className="status-pill"
                          style={{ background: 'var(--bg-canvas)', color: 'var(--text-tertiary)' }}
                        >
                          Sample
                        </span>
                      )}
                    </div>

                    <div
                      style={{
                        fontSize: 12.5,
                        color: isError ? 'var(--status-error)' : 'var(--text-tertiary)',
                        marginTop: 3,
                      }}
                    >
                      {isError
                        ? friendlyErrorCopy(doc)
                        : isIndexing
                          ? 'Preparing document for search…'
                          : `${doc.pageCount} pages · ${formatBytes(doc.fileSizeBytes)} · Searchable`}
                    </div>

                    {isIndexing && (
                      <div className="progress-track" style={{ maxWidth: 280, marginTop: 6 }}>
                        <div
                          className="progress-fill shimmer"
                          style={{ width: `${Math.max(18, doc.progress)}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  {doc.status === 'indexed' && (
                    <>
                      <span className={`status-pill ${doc.active ? 'ok' : 'warn'}`}>
                        <CheckCircle2 size={12} />
                        {doc.active ? 'Included' : 'Paused'}
                      </span>

                      <button
                        type="button"
                        className={`toggle-switch lg ${doc.active ? 'on' : ''}`}
                        onClick={() => onToggleActive(doc.id, !doc.active)}
                        role="switch"
                        aria-checked={doc.active}
                        aria-label={`Include ${doc.title} in answers`}
                      />

                      <button
                        type="button"
                        className="btn-pill secondary sm"
                        onClick={() => onInspectDoc(doc.id)}
                      >
                        <Eye size={13} />
                        Open
                      </button>

                      <button
                        type="button"
                        className="icon-btn sm"
                        onClick={() => onReindexDoc(doc.id)}
                        title="Refresh document"
                        aria-label="Refresh document"
                      >
                        <RefreshCw size={14} />
                      </button>
                    </>
                  )}

                  {isError && <span className="status-pill err">Action needed</span>}

                  <button
                    type="button"
                    className="icon-btn sm"
                    onClick={() => onDeleteDoc(doc.id)}
                    title="Remove file"
                    aria-label="Remove file"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}

          {filteredDocs.length === 0 && (
            <div style={{ padding: '42px 16px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: 13.5 }}>
              No documents match this view.
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
