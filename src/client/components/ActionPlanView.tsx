import React, { useState } from 'react';
import type { ActionBucket, CaseRecord } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import { copyTextToClipboard, downloadTextFile } from '../utils/localActions.js';
import { ReadAloudControls } from './ReadAloudControls.js';

export interface ActionPlanViewProps {
  caseRecord: CaseRecord;
  strings?: UiStrings;
  readAloudEnabled?: boolean;
  onExecuteTool: (payload: {
    toolId: 'copy_text' | 'download_summary' | 'print_summary' | 'prepare_draft';
    actionId?: string;
    redact?: boolean;
    format?: 'txt' | 'md';
    draftText?: string;
  }) => Promise<{ ok: boolean; content?: string; filename?: string; mimeType?: string; error?: string }>;
  draftEdits: Record<string, string>;
  onDraftChange: (actionId: string, value: string) => void;
  onSaveDraft: (actionId: string, value: string) => boolean;
}

const BUCKETS: Array<{ key: ActionBucket; label: string }> = [
  { key: 'DO_NOW', label: 'DO NOW' },
  { key: 'DO_NEXT', label: 'DO NEXT' },
  { key: 'PREPARE', label: 'PREPARE' },
  { key: 'FOLLOW_UP', label: 'FOLLOW UP' },
];

export const ActionPlanView: React.FC<ActionPlanViewProps> = ({
  caseRecord,
  strings,
  readAloudEnabled = false,
  onExecuteTool,
  draftEdits,
  onDraftChange,
  onSaveDraft,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const actionPlanReadText = caseRecord.actions
    .map((a) => `${a.bucket.replace('_', ' ')}: ${a.title}. ${a.description}`)
    .join(' ');

  const handleActionClick = async (
    actionId: string,
    toolId: 'copy_text' | 'download_summary' | 'print_summary' | 'prepare_draft',
    draftText: string
  ) => {
    setStatusMessage(null);

    if (toolId === 'prepare_draft') {
      const saved = onSaveDraft(actionId, draftText);
      setStatusMessage(
        saved
          ? 'Draft saved in this browser session. It has not been sent anywhere.'
          : 'Could not save the draft. Check browser storage availability.'
      );
      return;
    }

    if (toolId === 'print_summary') {
      try {
        const printRes = await onExecuteTool({ toolId: 'print_summary', actionId, redact: true });
        if (!printRes.ok) {
          setStatusMessage(printRes.error || 'Could not prepare summary for printing.');
          return;
        }
        window.print();
      } catch {
        setStatusMessage('Could not prepare summary for printing.');
      }
      return;
    }

    let res: { ok: boolean; content?: string; filename?: string; mimeType?: string; error?: string };
    try {
      res = await onExecuteTool({
        toolId,
        actionId,
        redact: true,
        ...(toolId === 'download_summary' ? { format: 'txt' as const } : {}),
      });
    } catch {
      setStatusMessage('Action could not be completed due to a network or server error.');
      return;
    }
    if (!res.ok) {
      setStatusMessage(res.error || 'Action could not be completed.');
      return;
    }
    if (toolId === 'copy_text' && res.content !== undefined) {
      const copied = await copyTextToClipboard(res.content);
      setStatusMessage(
        copied
          ? 'Redacted summary copied.'
          : 'Clipboard access was blocked by the browser. Open Summary & Share to copy manually.'
      );
      return;
    }
    if (toolId === 'download_summary' && res.content !== undefined) {
      const filename = res.filename || 'sahaay-summary.txt';
      downloadTextFile(res.content, filename, res.mimeType || 'text/plain;charset=utf-8');
      setStatusMessage(`Downloaded ${filename}.`);
    }
  };

  const renderBucket = (bucket: { key: ActionBucket; label: string }, isPrimary = false) => {
    const items = caseRecord.actions.filter((a) => a.bucket === bucket.key);
    return (
      <section
        key={bucket.key}
        className={`section-surface${isPrimary ? ' bucket-primary' : ''}`}
        aria-label={bucket.label}
      >
        <div className="section-header-row">
          <h2 className="bucket-title">{bucket.label}</h2>
          <span className="badge">{items.length}</span>
        </div>
        {items.length === 0 ? (
          <p className="empty-state-note">No steps in this bucket.</p>
        ) : (
          <div className="view-stack">
            {items.map((action) => {
              const isDraft = action.toolId === 'prepare_draft';
              const currentDraft =
                draftEdits[action.id] ??
                (typeof action.toolInput.draftText === 'string'
                  ? action.toolInput.draftText
                  : '');

              return (
                <article key={action.id} className="action-item">
                  <div className="meta-strip">
                    <strong>{action.title}</strong>
                    {action.stale && <span className="badge badge-warn">STALE</span>}
                  </div>
                  <p>{action.description}</p>
                  <p className="muted-text" style={{ fontSize: '0.88rem' }}>
                    Why: {action.reason}
                  </p>
                  {isDraft && (
                    <div style={{ marginTop: 6 }}>
                      <label className="field-label" htmlFor={`draft-${action.id}`}>
                        Editable Local Draft (Review before sharing)
                      </label>
                      <textarea
                        id={`draft-${action.id}`}
                        className="textarea-input"
                        value={currentDraft}
                        onChange={(e) => onDraftChange(action.id, e.target.value)}
                      />
                    </div>
                  )}
                  {action.toolId === 'copy_text' ||
                  action.toolId === 'download_summary' ||
                  action.toolId === 'print_summary' ||
                  action.toolId === 'prepare_draft' ? (
                    <div style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className={isDraft || isPrimary ? 'btn btn-primary' : 'btn'}
                        onClick={() =>
                          handleActionClick(
                            action.id,
                            action.toolId as
                              | 'copy_text'
                              | 'download_summary'
                              | 'print_summary'
                              | 'prepare_draft',
                            currentDraft
                          )
                        }
                      >
                        {isDraft
                          ? 'Save Local Draft'
                          : action.toolId === 'print_summary'
                            ? 'Print'
                            : action.toolId === 'download_summary'
                              ? 'Download'
                              : 'Copy Summary'}
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="workspace-flow">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">User-Controlled Next Steps</span>
          <h1 className="view-title" id="action-plan-heading">
            {strings?.actionPlanTab ?? 'Action Plan'}
          </h1>
        </div>
        {strings && (
          <ReadAloudControls
            text={actionPlanReadText || 'No actions listed.'}
            language={caseRecord.selectedLanguage}
            enabled={readAloudEnabled}
            strings={strings}
          />
        )}
      </div>

      {caseRecord.lastChangeSummary && (
        <div className="banner banner-info" role="status">
          <strong>What changed:</strong> {caseRecord.lastChangeSummary}
        </div>
      )}
      {statusMessage && (
        <div className="banner banner-info" role="status">
          {statusMessage}
        </div>
      )}

      <div className="split-layout">
        <div className="view-stack">{renderBucket(BUCKETS[0], true)}</div>
        <div className="view-stack">
          {renderBucket(BUCKETS[1])}
          {renderBucket(BUCKETS[2])}
          {renderBucket(BUCKETS[3])}
        </div>
      </div>
    </div>
  );
};
