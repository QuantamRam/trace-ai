import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  FileUp,
  Layers,
  Lock,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { DocumentRecord, QueryScope, WorkspaceSettings } from '../types';

interface ComposerProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  isStreaming: boolean;
  scope: QueryScope;
  onScopeChange: (scope: QueryScope) => void;
  selectedDocId: string | null;
  onSelectedDocChange: (docId: string | null) => void;
  documents: DocumentRecord[];
  settings: WorkspaceSettings;
  onOpenSettings: () => void;
  onUploadFile: (file: File) => void;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
  placeholder?: string;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSubmit,
  isStreaming,
  scope,
  onScopeChange,
  selectedDocId,
  onSelectedDocChange,
  documents,
  settings,
  onOpenSettings,
  onUploadFile,
  inputRef,
  placeholder = 'Ask anything about your documents, or drop a PDF…',
}) => {
  const [focused, setFocused] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeDocs = documents.filter((d) => d.status === 'indexed' && d.active);
  const selectedDoc = documents.find((d) => d.id === selectedDocId);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (value.trim() && !isStreaming) onSubmit();
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file && file.name.toLowerCase().endsWith('.pdf')) {
      onUploadFile(file);
    }
  };

  const providerLabel =
    settings.provider === 'local'
      ? 'Trace AI'
      : settings.provider === 'openai'
        ? settings.model || 'GPT-4o'
        : settings.provider === 'anthropic'
          ? 'Claude Sonnet 4'
          : 'Gemini 2.5';

  return (
    <div className="composer-area" onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
      <div className={`composer-outer ${focused ? 'focused' : ''}`}>
        <div className="composer-inner">
          <textarea
            ref={inputRef}
            id="trace-query-input"
            name="trace-query-input"
            className="composer-textarea"
            rows={2}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={placeholder}
            aria-label="Ask a question about your uploaded documents"
          />

          <div className="composer-footer">
            <div className="composer-left">
              <button
                type="button"
                className="composer-pill"
                onClick={onOpenSettings}
                title="Choose your AI assistant in Settings"
              >
                <Sparkles size={13} color="var(--ai-accent)" />
                <span>{providerLabel}</span>
              </button>

              <button
                type="button"
                className={`composer-pill ${scope === 'selected' ? 'accent' : ''}`}
                onClick={() => {
                  if (scope === 'all') {
                    onScopeChange('selected');
                    if (!selectedDocId && activeDocs[0]) onSelectedDocChange(activeDocs[0].id);
                  } else {
                    onScopeChange('all');
                  }
                }}
                title="Switch between all active files and one selected file"
              >
                <Layers size={13} />
                <span>
                  {scope === 'all'
                    ? `All files (${activeDocs.length})`
                    : selectedDoc
                      ? `${selectedDoc.label} only`
                      : 'Selected file'}
                </span>
              </button>

              <button
                type="button"
                className="composer-pill"
                onClick={() => fileInputRef.current?.click()}
                title="Attach a PDF document"
                aria-label="Attach PDF document"
              >
                <FileUp size={13} />
              </button>
              <input
                ref={fileInputRef}
                id="composer-pdf-upload"
                name="composer-pdf-upload"
                type="file"
                accept="application/pdf,.pdf"
                aria-label="Attach PDF file"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadFile(file);
                  e.target.value = '';
                }}
              />

              <span
                className="composer-pill locked"
                title="Answers come only from your uploaded documents — never from the web or guesswork."
              >
                <Lock size={12} />
                <span>Sources only</span>
              </span>
            </div>

            <button
              type="button"
              className="send-btn"
              disabled={!value.trim() || isStreaming}
              onClick={onSubmit}
              aria-label="Send question"
            >
              {isStreaming ? <Loader2 size={16} className="spin" /> : <ArrowUp size={17} />}
            </button>
          </div>
        </div>
      </div>

      <div className="composer-disclaimer">
        Trace AI answers using your uploaded documents only. Click any citation to check the exact page.
      </div>
    </div>
  );
};
