import React, { useEffect, useState } from 'react';
import { Copy, Download, FileCode2, Loader2, X } from 'lucide-react';
import type { ChatThread } from '../types';
import { api } from '../api';

interface ExportModalProps {
  thread: ChatThread;
  onClose: () => void;
  onCopy: (text: string, label?: string) => void;
  onError: (msg: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  thread,
  onClose,
  onCopy,
  onError,
}) => {
  const [markdown, setMarkdown] = useState('');
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    api
      .exportMarkdown(thread.id)
      .then((res) => {
        setMarkdown(res.markdown);
        setFileName(res.fileName);
      })
      .catch((err) => onError(err.message))
      .finally(() => setLoading(false));
  }, [thread.id]);

  const handleDownloadMd = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'Trace_AI_Brief.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const { blob, fileName: pdfName } = await api.exportPdfBlob(thread.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = pdfName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onError(err.message);
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Export brief"
      >
        <div className="modal-header">
          <div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>Export Brief</h3>
            <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--text-tertiary)' }}>
              Share this conversation along with every supporting page quote.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: 24,
                color: 'var(--text-tertiary)',
              }}
            >
              <Loader2 size={16} className="spin" />
              Preparing your brief…
            </div>
          ) : (
            <div>
              <div className="xml-header-strip">
                <span>Preview</span>
                <button
                  type="button"
                  style={{ color: '#e5e5f7', fontSize: 11, fontWeight: 600 }}
                  onClick={() => onCopy(markdown, 'Brief copied')}
                >
                  Copy
                </button>
              </div>
              <div className="xml-preview-box" style={{ maxHeight: 360, fontSize: 11.5 }}>
                {markdown}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn-pill secondary"
            disabled={loading}
            onClick={() => onCopy(markdown, 'Brief copied')}
          >
            <Copy size={14} />
            Copy text
          </button>
          <button
            type="button"
            className="btn-pill outline"
            disabled={loading}
            onClick={handleDownloadMd}
          >
            <FileCode2 size={14} />
            Markdown
          </button>
          <button
            type="button"
            className="btn-pill primary"
            disabled={loading || downloadingPdf}
            onClick={handleDownloadPdf}
          >
            {downloadingPdf ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
            <span>{downloadingPdf ? 'Creating PDF…' : 'Download PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
