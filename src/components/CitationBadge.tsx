import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight } from 'lucide-react';
import type { CitationRef } from '../types';

interface CitationBadgeProps {
  citation: CitationRef;
  colorIndex: number;
  active?: boolean;
  onClick: (citation: CitationRef) => void;
}

function matchLabel(score: number): string {
  if (score >= 0.85) return 'Strong match';
  if (score >= 0.72) return 'Good match';
  return 'Related';
}

export const CitationBadge: React.FC<CitationBadgeProps> = ({
  citation,
  colorIndex,
  active,
  onClick,
}) => {
  const [hovered, setHovered] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; placement: 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    placement: 'top',
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);

  const handleEnter = () => {
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const tooltipW = 310;
      const estimatedH = 148;
      const placement = rect.top > estimatedH + 24 ? 'top' : 'bottom';
      const left = Math.max(
        12,
        Math.min(window.innerWidth - tooltipW - 12, rect.left - tooltipW / 2 + rect.width / 2)
      );
      const top = placement === 'top' ? rect.top - 10 : rect.bottom + 10;
      setPos({ top, left, placement });
    }
    setHovered(true);
  };

  const cIdx = Math.max(0, Math.min(4, colorIndex));

  return (
    <span className="citation-badge-wrap">
      <button
        ref={btnRef}
        type="button"
        className={`citation-badge doc-color-${cIdx} ${active ? 'active' : ''}`}
        onMouseEnter={handleEnter}
        onMouseLeave={() => setHovered(false)}
        onFocus={handleEnter}
        onBlur={() => setHovered(false)}
        onClick={() => onClick(citation)}
        aria-label={`Open ${citation.docTitle}, page ${citation.pageNumber}`}
      >
        <span>
          {citation.docLabel} • p.{citation.pageNumber}
        </span>
        <ArrowUpRight size={10} />
      </button>

      {hovered &&
        createPortal(
          <div
            className={`citation-tooltip ${pos.placement === 'top' ? 'pos-top' : 'pos-bottom'}`}
            style={{
              left: pos.left,
              top: pos.top,
            }}
          >
            <div className="tooltip-header">
              <span>
                {citation.docLabel} · Page {citation.pageNumber}
              </span>
              <span className="tooltip-score">{matchLabel(citation.cosineScore)}</span>
            </div>
            <p className="tooltip-quote">“{citation.snippet}”</p>
            <div className="tooltip-footer">{citation.docTitle} — Click to jump to page</div>
          </div>,
          document.body
        )}
    </span>
  );
};
