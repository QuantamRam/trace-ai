import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Search,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ActiveHighlightTarget, ChunkView, DocumentRecord } from '../types';
import { api } from '../api';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerUrl = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

interface SourceViewerProps {
  documents: DocumentRecord[];
  activeDocId: string | null;
  onSelectDoc: (docId: string) => void;
  activeHighlight: ActiveHighlightTarget | null;
  onClearHighlight: () => void;
  highlightStyle: 'yellow-indigo' | 'yellow' | 'indigo';
  lastJumpLatencyMs: number | null;
  onCopy: (text: string, label?: string) => void;
  widthStyle?: string;
}

type ViewMode = 'pdf' | 'text' | 'passages';

interface PdfPageCanvasProps {
  pdfDoc: any;
  pageNumber: number;
  scale: number;
  highlightY?: { start: number; end: number } | null;
  highlightStyle: 'yellow-indigo' | 'yellow' | 'indigo';
  isTarget: boolean;
  onMountRef: (page: number, el: HTMLDivElement | null) => void;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  scale,
  highlightY,
  highlightStyle,
  isTarget,
  onMountRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 460, h: 600 });

  useEffect(() => {
    let cancelled = false;
    let renderTask: any = null;
    (async () => {
      if (!pdfDoc || !canvasRef.current) return;
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = canvasRef.current;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      setDims({ w: Math.floor(viewport.width), h: Math.floor(viewport.height) });
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = page.render({ canvasContext: ctx, viewport });
      try {
        await renderTask.promise;
      } catch {
        // cancelled render
      }
    })();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  const overlayClass =
    highlightStyle === 'yellow'
      ? 'style-yellow'
      : highlightStyle === 'indigo'
        ? 'style-indigo'
        : '';

  return (
    <div
      ref={(el) => onMountRef(pageNumber, el)}
      className={`pdf-page-card ${isTarget ? 'is-target' : ''}`}
      style={{ width: dims.w, minHeight: dims.h }}
      data-page={pageNumber}
    >
      <span className="pdf-page-badge">p.{pageNumber}</span>
      <canvas ref={canvasRef} style={{ display: 'block' }} />
      {highlightY && (
        <div
          className={`pdf-highlight-overlay ${overlayClass}`}
          style={{
            top: `${Math.max(4, highlightY.start * 100 - 1.2)}%`,
            height: `${Math.max(8, (highlightY.end - highlightY.start) * 100 + 2.5)}%`,
          }}
        />
      )}
    </div>
  );
};

export const SourceViewer: React.FC<SourceViewerProps> = ({
  documents,
  activeDocId,
  onSelectDoc,
  activeHighlight,
  onClearHighlight,
  highlightStyle,
  onCopy,
  widthStyle,
}) => {
  const indexedDocs = useMemo(
    () => documents.filter((d) => d.status === 'indexed'),
    [documents]
  );
  const currentDoc =
    indexedDocs.find((d) => d.id === activeDocId) || indexedDocs[0] || null;

  const [viewMode, setViewMode] = useState<ViewMode>('pdf');
  const [scale, setScale] = useState<number>(0.76);
  const [autoFit, setAutoFit] = useState<boolean>(true);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageInput, setPageInput] = useState<string>('1');
  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [pdfUrl, setPdfUrl] = useState<string>('');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [passages, setPassages] = useState<ChunkView[]>([]);

  const bodyRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const passageRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!autoFit || !bodyRef.current) return;
    const el = bodyRef.current;
    const computeFit = () => {
      const avail = el.clientWidth - 40;
      if (avail > 180) {
        const fitted = Math.max(0.5, Math.min(1.25, Number((avail / 612).toFixed(2))));
        setScale(fitted);
      }
    };
    computeFit();
    const ro = new ResizeObserver(computeFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [autoFit, currentDoc?.id, viewMode]);

  useEffect(() => {
    if (!currentDoc) {
      setPdfDoc(null);
      return;
    }
    let cancelled = false;
    setPdfError(null);
    (async () => {
      try {
        const resolvedUrl = await api.getDocumentFileUrl(currentDoc);
        if (!cancelled) setPdfUrl(resolvedUrl);
        const pdfjs = await loadPdfjs();
        const task = pdfjs.getDocument(resolvedUrl);
        const loaded = await task.promise;
        if (!cancelled) {
          setPdfDoc(loaded);
          if (!activeHighlight || activeHighlight.docId !== currentDoc.id) {
            setCurrentPage(1);
            setPageInput('1');
          }
        }
      } catch {
        if (!cancelled) {
          setPdfError('Showing clean text view for this file.');
          setViewMode('text');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentDoc?.id]);

  useEffect(() => {
    if (viewMode !== 'passages' || !currentDoc) return;
    api
      .getDocumentChunks(currentDoc.id)
      .then((res) => setPassages(res.chunks))
      .catch(() => setPassages([]));
  }, [viewMode, currentDoc?.id]);

  useEffect(() => {
    if (!currentDoc) return;
    const targetPage =
      activeHighlight && activeHighlight.docId === currentDoc.id
        ? Math.max(1, Math.min(currentDoc.pageCount || 1, activeHighlight.pageNumber))
        : currentPage;

    if (activeHighlight && activeHighlight.docId === currentDoc.id) {
      setCurrentPage(targetPage);
      setPageInput(String(targetPage));
    }

    const scrollNow = () => {
      if (!bodyRef.current) return;
      if (viewMode === 'passages') {
        const target = passages.find((c) => c.pageNumber === targetPage);
        const el = target ? passageRefs.current.get(target.id) : null;
        if (el) {
          const cTop = bodyRef.current.getBoundingClientRect().top;
          const eTop = el.getBoundingClientRect().top;
          bodyRef.current.scrollTo({
            top: Math.max(0, bodyRef.current.scrollTop + (eTop - cTop) - 12),
            behavior: 'auto',
          });
        }
        return;
      }
      const targetEl = pageRefs.current.get(targetPage);
      if (targetEl) {
        const containerTop = bodyRef.current.getBoundingClientRect().top;
        const elTop = targetEl.getBoundingClientRect().top;
        const targetScrollTop = bodyRef.current.scrollTop + (elTop - containerTop) - 14;
        bodyRef.current.scrollTo({
          top: Math.max(0, targetScrollTop),
          behavior:
            activeHighlight?.clickedAt && Date.now() - activeHighlight.clickedAt < 500
              ? 'smooth'
              : 'auto',
        });
      }
    };

    const raf = requestAnimationFrame(() => {
      scrollNow();
      setTimeout(scrollNow, 90);
      setTimeout(scrollNow, 220);
    });
    return () => cancelAnimationFrame(raf);
  }, [
    activeHighlight?.clickedAt,
    activeHighlight?.docId,
    activeHighlight?.pageNumber,
    currentDoc?.id,
    viewMode,
    passages.length,
    pdfDoc,
  ]);

  const jumpToPage = (p: number) => {
    if (!currentDoc) return;
    const clamped = Math.max(1, Math.min(currentDoc.pageCount, p));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    const el = pageRefs.current.get(clamped);
    if (el && bodyRef.current) {
      const containerTop = bodyRef.current.getBoundingClientRect().top;
      const elTop = el.getBoundingClientRect().top;
      bodyRef.current.scrollTo({
        top: Math.max(0, bodyRef.current.scrollTop + (elTop - containerTop) - 12),
        behavior: 'smooth',
      });
    }
  };

  const getHighlightY = (pageNumber: number): { start: number; end: number } | null => {
    if (!activeHighlight || !currentDoc || activeHighlight.docId !== currentDoc.id) return null;
    if (activeHighlight.pageNumber !== pageNumber) return null;
    const pg = currentDoc.pages.find((p) => p.pageNumber === pageNumber);
    if (!pg || pg.paragraphs.length === 0) return { start: 0.22, end: 0.44 };

    const qWords = activeHighlight.exactQuote
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 3);

    let bestPara = pg.paragraphs[0];
    let bestScore = -1;
    const probe = activeHighlight.exactQuote.toLowerCase().slice(0, 44);

    for (const pr of pg.paragraphs) {
      const low = pr.text.toLowerCase();
      if (probe.length > 16 && low.includes(probe)) {
        bestPara = pr;
        bestScore = 9999;
        break;
      }
      const hits = qWords.filter((w) => low.includes(w)).length;
      const ratio = qWords.length > 0 ? hits / qWords.length : 0;
      const score = hits + ratio * 2;
      if (score > bestScore) {
        bestScore = score;
        bestPara = pr;
      }
    }

    if (bestPara && bestPara.yStartRatio !== undefined && bestPara.yEndRatio !== undefined) {
      return { start: bestPara.yStartRatio, end: bestPara.yEndRatio };
    }
    return { start: 0.22, end: 0.45 };
  };

  const renderHighlightedText = (text: string) => {
    if (!findQuery.trim()) return text;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === findQuery.toLowerCase() ? <mark key={i}>{part}</mark> : part
    );
  };

  if (!currentDoc) {
    return (
      <section
        className="floating-panel view-animate"
        style={{ flex: widthStyle ? 'none' : 1, width: widthStyle }}
      >
        <div className="empty-state-wrapper">
          <FileText size={32} color="var(--text-tertiary)" />
          <p style={{ color: 'var(--text-tertiary)', fontSize: 13.5 }}>
            Upload a PDF to read and verify sources side-by-side.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="floating-panel view-animate"
      style={{ flex: widthStyle ? 'none' : 1, width: widthStyle }}
      aria-label="Document preview"
    >
      <div className="viewer-header">
        <div className="viewer-row">
          <select
            id="viewer-doc-select"
            name="viewer-doc-select"
            className="viewer-doc-select"
            value={currentDoc.id}
            onChange={(e) => {
              onSelectDoc(e.target.value);
              setCurrentPage(1);
              setPageInput('1');
            }}
            aria-label="Choose document"
          >
            {indexedDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label} — {d.title}
              </option>
            ))}
          </select>

          <div className="viewer-controls">
            <button
              type="button"
              className="icon-btn sm"
              onClick={() => setShowFind((v) => !v)}
              title="Find in document"
              aria-label="Find in document"
            >
              <Search size={15} />
            </button>
            <a
              className="icon-btn sm"
              href={pdfUrl || currentDoc.fileUrl || `/api/documents/${encodeURIComponent(currentDoc.id)}/file`}
              download={currentDoc.fileName}
              title="Download PDF"
              aria-label="Download PDF"
            >
              <Download size={15} />
            </a>
          </div>
        </div>

        <div className="viewer-row">
          <div className="viewer-controls">
            <button
              type="button"
              className="icon-btn sm"
              disabled={currentPage <= 1}
              onClick={() => jumpToPage(currentPage - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft size={15} />
            </button>
            <input
              id="viewer-page-input"
              name="viewer-page-input"
              type="text"
              className="page-jump-input"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const n = parseInt(pageInput, 10);
                  if (!isNaN(n)) jumpToPage(n);
                }
              }}
              onBlur={() => {
                const n = parseInt(pageInput, 10);
                if (!isNaN(n)) jumpToPage(n);
                else setPageInput(String(currentPage));
              }}
              aria-label="Page number"
            />
            <span style={{ fontSize: 12, color: 'var(--text-tertiary)', padding: '0 3px' }}>
              / {currentDoc.pageCount}
            </span>
            <button
              type="button"
              className="icon-btn sm"
              disabled={currentPage >= currentDoc.pageCount}
              onClick={() => jumpToPage(currentPage + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="viewer-mode-tabs">
            <button
              type="button"
              className={`viewer-mode-btn ${viewMode === 'pdf' ? 'active' : ''}`}
              onClick={() => setViewMode('pdf')}
            >
              PDF
            </button>
            <button
              type="button"
              className={`viewer-mode-btn ${viewMode === 'text' ? 'active' : ''}`}
              onClick={() => setViewMode('text')}
            >
              Text
            </button>
            <button
              type="button"
              className={`viewer-mode-btn ${viewMode === 'passages' ? 'active' : ''}`}
              onClick={() => setViewMode('passages')}
            >
              Passages
            </button>
          </div>

          {viewMode === 'pdf' && (
            <div className="viewer-controls">
              <button
                type="button"
                className="icon-btn sm"
                onClick={() => {
                  setAutoFit(false);
                  setScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(2))));
                }}
                title="Zoom out"
              >
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                onClick={() => setAutoFit(true)}
                style={{
                  fontSize: 11,
                  color: autoFit ? 'var(--ai-accent)' : 'var(--text-secondary)',
                  minWidth: 38,
                  textAlign: 'center',
                  padding: '2px 4px',
                  borderRadius: 6,
                  fontWeight: 600,
                }}
                title="Fit to width"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                className="icon-btn sm"
                onClick={() => {
                  setAutoFit(false);
                  setScale((s) => Math.min(1.5, Number((s + 0.1).toFixed(2))));
                }}
                title="Zoom in"
              >
                <ZoomIn size={14} />
              </button>
            </div>
          )}
        </div>

        {showFind && (
          <div className="viewer-find-bar">
            <Search size={13} color="var(--text-tertiary)" />
            <input
              id="viewer-find-input"
              name="viewer-find-input"
              type="text"
              aria-label="Find keyword in document"
              placeholder="Find a phrase or clause…"
              value={findQuery}
              onChange={(e) => {
                const val = e.target.value;
                setFindQuery(val);
                if (val.trim().length >= 3) {
                  const hitPage = currentDoc.pages.find((pg) =>
                    pg.text.toLowerCase().includes(val.toLowerCase())
                  );
                  if (hitPage) {
                    setViewMode('text');
                    jumpToPage(hitPage.pageNumber);
                  }
                }
              }}
              autoFocus
            />
            {findQuery && (
              <button type="button" className="icon-btn sm" onClick={() => setFindQuery('')}>
                <X size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="viewer-body" ref={bodyRef}>
        {pdfError && viewMode === 'pdf' && (
          <div className="status-pill info" style={{ marginBottom: 12 }}>
            {pdfError}
          </div>
        )}

        {viewMode === 'pdf' && pdfDoc && (
          <div className="pdf-page-stack">
            {Array.from({ length: currentDoc.pageCount }, (_, i) => i + 1).map((pgNum) => (
              <PdfPageCanvas
                key={`${currentDoc.id}-p${pgNum}`}
                pdfDoc={pdfDoc}
                pageNumber={pgNum}
                scale={scale}
                highlightY={getHighlightY(pgNum)}
                highlightStyle={highlightStyle}
                isTarget={
                  activeHighlight?.docId === currentDoc.id &&
                  activeHighlight?.pageNumber === pgNum
                }
                onMountRef={(pn, el) => {
                  if (el) pageRefs.current.set(pn, el);
                  else pageRefs.current.delete(pn);
                }}
              />
            ))}
          </div>
        )}

        {viewMode === 'text' && (
          <div className="pdf-page-stack">
            {currentDoc.pages.map((pg) => {
              const isTargetPage =
                activeHighlight?.docId === currentDoc.id &&
                activeHighlight?.pageNumber === pg.pageNumber;
              return (
                <div
                  key={`${currentDoc.id}-t${pg.pageNumber}`}
                  ref={(el) => {
                    if (el) pageRefs.current.set(pg.pageNumber, el);
                    else pageRefs.current.delete(pg.pageNumber);
                  }}
                  className={`text-page-card ${isTargetPage ? 'is-target' : ''}`}
                >
                  <div className="text-page-head">
                    <span>{currentDoc.title}</span>
                    <span>
                      Page {pg.pageNumber} of {currentDoc.pageCount}
                    </span>
                  </div>
                  {pg.paragraphs.map((pr) => {
                    const qWords = isTargetPage
                      ? activeHighlight.exactQuote
                          .toLowerCase()
                          .split(/\W+/)
                          .filter((w) => w.length > 3)
                      : [];
                    const probe = isTargetPage
                      ? activeHighlight.exactQuote.toLowerCase().slice(0, 44)
                      : '';
                    const exactHit =
                      isTargetPage && probe.length > 16 && pr.text.toLowerCase().includes(probe);
                    const overlap =
                      isTargetPage && qWords.length > 0
                        ? qWords.filter((w) => pr.text.toLowerCase().includes(w)).length /
                          qWords.length
                        : 0;
                    const highlighted = isTargetPage && (exactHit || overlap >= 0.58);
                    return (
                      <p
                        key={pr.paragraphIndex}
                        className={`text-para ${highlighted ? 'highlighted' : ''}`}
                      >
                        {renderHighlightedText(pr.text)}
                      </p>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {viewMode === 'passages' && (
          <div className="pdf-page-stack">
            {passages.map((ch) => {
              const isTarget =
                activeHighlight?.docId === currentDoc.id &&
                activeHighlight?.pageNumber === ch.pageNumber;
              return (
                <div
                  key={ch.id}
                  ref={(el) => {
                    if (el) passageRefs.current.set(ch.id, el);
                    else passageRefs.current.delete(ch.id);
                  }}
                  className={`text-page-card ${isTarget ? 'is-target' : ''}`}
                >
                  <div className="text-page-head">
                    <span>
                      {ch.docLabel} · Page {ch.pageNumber}
                    </span>
                    <span>{isTarget ? 'Highlighted source' : 'Indexed passage'}</span>
                  </div>
                  <p className={`text-para ${isTarget ? 'highlighted' : ''}`} style={{ fontSize: 13 }}>
                    {ch.text}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeHighlight && activeHighlight.docId === currentDoc.id && (
        <div className="viewer-docked-tray">
          <div className="viewer-floating-bar">
            <Sparkles size={13} color="var(--ai-accent)" />
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
              {currentDoc.label} · Page {activeHighlight.pageNumber}
            </span>
            <button
              type="button"
              className="btn-pill secondary sm"
              onClick={() => onCopy(activeHighlight.exactQuote, 'Quote copied')}
            >
              <Copy size={12} />
              Copy quote
            </button>
            <button
              type="button"
              className="icon-btn sm"
              onClick={onClearHighlight}
              title="Clear highlight"
              aria-label="Clear highlight"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
