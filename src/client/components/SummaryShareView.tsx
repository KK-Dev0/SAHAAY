import React, { useEffect, useState } from 'react';
import type { CaseRecord } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import { copyTextToClipboard, downloadTextFile } from '../utils/localActions.js';

export interface SummaryShareViewProps {
  caseRecord: CaseRecord;
  strings: UiStrings;
  onExecuteTool: (payload: {
    toolId: 'copy_text' | 'download_summary' | 'print_summary';
    redact: boolean;
    format?: 'txt' | 'md';
  }) => Promise<{ ok: boolean; content?: string; filename?: string; mimeType?: string; error?: string }>;
}

export const SummaryShareView: React.FC<SummaryShareViewProps> = ({
  caseRecord,
  strings,
  onExecuteTool,
}) => {
  const [redact, setRedact] = useState(true);
  const [previewText, setPreviewText] = useState('');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPreviewError(null);
    setIsLoadingPreview(true);
    onExecuteTool({ toolId: 'copy_text', redact })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.content !== undefined) {
          setPreviewText(res.content);
          setPreviewError(null);
        } else {
          setPreviewText('');
          setPreviewError(
            res.error ||
              'Preview unavailable (session may have expired). Start a new case or reload a Replay Demo.'
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setPreviewText('');
        setPreviewError('Could not load share preview due to a network or server error.');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [caseRecord.caseId, redact, onExecuteTool]);

  const handleCopy = async () => {
    setFeedback(null);
    try {
      const res = await onExecuteTool({ toolId: 'copy_text', redact });
      if (!res.ok || res.content === undefined) {
        setFeedback(res.error || 'Could not prepare summary for copying.');
        return;
      }
      const copied = await copyTextToClipboard(res.content);
      setFeedback(
        copied
          ? 'Copied to clipboard.'
          : 'Clipboard access was blocked by the browser. Select the text in the Preview below to copy manually.'
      );
    } catch {
      setFeedback('Could not copy summary due to a network or server error.');
    }
  };

  const handleDownload = async (format: 'txt' | 'md') => {
    setFeedback(null);
    try {
      const res = await onExecuteTool({ toolId: 'download_summary', redact, format });
      if (!res.ok || res.content === undefined) {
        setFeedback(res.error || 'Could not download summary.');
        return;
      }
      const filename = res.filename || `sahaay-summary.${format}`;
      downloadTextFile(res.content, filename, res.mimeType || 'text/plain;charset=utf-8');
      setFeedback(`Downloaded ${filename}.`);
    } catch {
      setFeedback('Could not download summary due to a network or server error.');
    }
  };

  const handlePrint = async () => {
    setFeedback(null);
    try {
      const res = await onExecuteTool({ toolId: 'print_summary', redact });
      if (!res.ok) {
        setFeedback(res.error || 'Could not prepare summary for printing.');
        return;
      }
      window.print();
    } catch {
      setFeedback('Could not prepare summary for printing.');
    }
  };

  return (
    <div className="workspace-flow">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Redacted Export &amp; Sharing</span>
          <h1 id="share-heading" className="view-title">
            {strings.summaryShareTab}
          </h1>
        </div>
        <span className={redact ? 'badge badge-ok' : 'badge badge-warn'} role="status">
          {redact
            ? 'Privacy: Best-Effort Redaction ON'
            : 'Privacy: Redaction OFF — Personal Details Visible'}
        </span>
      </div>

      <div className="split-control-first">
        <aside className="section-surface view-stack" aria-label="Redaction and export controls">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={redact}
              onChange={(e) => setRedact(e.target.checked)}
            />
            <span>{strings.redactToggleLabel}</span>
          </label>

          <div className="banner banner-warn" role="note">
            {strings.redactPreviewWarning}
          </div>

          <div className="intake-controls-row no-print">
            <button type="button" className="btn btn-primary" onClick={handleCopy}>
              {strings.copyButton}
            </button>
            <button type="button" className="btn" onClick={() => handleDownload('txt')}>
              {strings.downloadTxtButton}
            </button>
            <button type="button" className="btn" onClick={() => handleDownload('md')}>
              {strings.downloadMdButton}
            </button>
            <button type="button" className="btn" onClick={handlePrint}>
              {strings.printButton}
            </button>
          </div>

          {feedback && (
            <div className="banner banner-info" role="status">
              {feedback}
            </div>
          )}
        </aside>

        <section
          className="section-surface"
          aria-labelledby="share-preview-heading"
          aria-busy={isLoadingPreview}
        >
          <div className="section-header-row">
            <h2 id="share-preview-heading">Preview</h2>
            <span className={redact ? 'badge badge-ok' : 'badge badge-warn'}>
              {redact ? 'Redacted Preview' : 'Unredacted Preview'}
            </span>
          </div>
          {previewError ? (
            <div className="banner banner-danger" role="alert">
              {previewError}
            </div>
          ) : (
            <pre className="preview-pre" aria-label="Share preview">
              {isLoadingPreview && !previewText ? 'Loading preview...' : previewText}
            </pre>
          )}
        </section>
      </div>
    </div>
  );
};
