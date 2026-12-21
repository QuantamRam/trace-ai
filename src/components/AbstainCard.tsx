import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderSearch,
  HelpCircle,
  PenLine,
  ShieldCheck,
} from 'lucide-react';
import type { ChatMessage, QueryScope, RetrievedCandidate } from '../types';

interface AbstainCardProps {
  message: ChatMessage;
  currentScope: QueryScope;
  onSearchAllDocs: () => void;
  onRephraseQuery: () => void;
  onInspectCandidate: (c: RetrievedCandidate) => void;
}

export const AbstainCard: React.FC<AbstainCardProps> = ({
  message,
  currentScope,
  onSearchAllDocs,
  onRephraseQuery,
  onInspectCandidate,
}) => {
  const [showClosest, setShowClosest] = useState(false);
  const closest = message.candidates?.[0];

  return (
    <div className="abstain-card message-enter" role="status" aria-live="polite">
      <div className="abstain-top-row">
        <span className="abstain-badge">
          <HelpCircle size={13} />
          Not found in your documents
        </span>
      </div>

      <p className="abstain-title">
        No verified evidence found in your uploaded documents for this query.
      </p>
      <p className="abstain-sub">
        Trace AI only answers from your active files and won’t guess when supporting details are missing.
      </p>

      <div className="abstain-actions">
        <button
          type="button"
          className="abstain-chip"
          onClick={onSearchAllDocs}
          title={
            currentScope === 'selected'
              ? 'Switch to all uploaded files and search again'
              : 'Search across all active files'
          }
        >
          <FolderSearch size={13} />
          Search all files
        </button>
        <button type="button" className="abstain-chip" onClick={onRephraseQuery}>
          <PenLine size={13} />
          Edit question
        </button>
        <span className="safe-pill-inline" title="No outside guesses or web results used">
          <ShieldCheck size={12} />
          Sources only
        </span>
      </div>

      {closest && (
        <div>
          <button
            type="button"
            className="trace-toggle-btn"
            onClick={() => setShowClosest((v) => !v)}
          >
            {showClosest ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            See closest mention ({closest.docLabel} · Page {closest.pageNumber})
          </button>
          {showClosest && (
            <div
              className="candidate-row"
              style={{ marginTop: 6 }}
              onClick={() => onInspectCandidate(closest)}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {closest.docTitle} — Page {closest.pageNumber}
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
                  {closest.preview}
                </div>
              </div>
              <span className="plan-chip">Low match</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
