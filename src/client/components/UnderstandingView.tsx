import React, { useState } from 'react';
import type { CaseRecord, HelplineEntry } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import { ReadAloudControls } from './ReadAloudControls.js';
import { SafetyBanner } from './SafetyBanner.js';
import { EmergencyView } from './EmergencyView.js';
import { HealthcareView } from './HealthcareView.js';

export interface UnderstandingViewProps {
  caseRecord: CaseRecord;
  strings: UiStrings;
  helplines: readonly HelplineEntry[];
  factEditingEnabled?: boolean;
  readAloudEnabled?: boolean;
  healthcareModuleEnabled?: boolean;
  emergencyModuleEnabled?: boolean;
  plainLanguage?: boolean;
  isReplayMode?: boolean;
  onEditFact?: (
    factId: string,
    patch: { value?: string; userConfirmed?: boolean }
  ) => Promise<void>;
  onResolveContradiction?: (contradictionId: string, resolution: string) => Promise<void>;
  onAnswerClarification?: (questionId: string, answer: string) => Promise<void>;
  onConfirmLocation?: (location: string) => Promise<void>;
  onCopyIncidentSummary?: () => Promise<boolean | void>;
  onAuthorizePhoneLink?: (
    targetNumber: string
  ) => Promise<{ ok: boolean; content?: string; error?: string }>;
}

function normalizeLangTag(raw?: string): string | undefined {
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower.startsWith('hi') || lower.includes('hindi')) return 'hi';
  if (lower.startsWith('bn') || lower.includes('bengali')) return 'bn';
  if (lower.startsWith('en') || lower.includes('english')) return 'en';
  return undefined;
}

export const UnderstandingView: React.FC<UnderstandingViewProps> = ({
  caseRecord,
  strings,
  helplines,
  factEditingEnabled = false,
  readAloudEnabled = false,
  healthcareModuleEnabled = false,
  emergencyModuleEnabled = false,
  plainLanguage = true,
  isReplayMode = false,
  onEditFact,
  onResolveContradiction,
  onAnswerClarification,
  onConfirmLocation,
  onCopyIncidentSummary,
  onAuthorizePhoneLink,
}) => {
  const [expandedFactId, setExpandedFactId] = useState<string | null>(null);
  const [editingFactId, setEditingFactId] = useState<string | null>(null);
  const [factDraftValue, setFactDraftValue] = useState('');
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [isUpdating, setIsUpdating] = useState(false);

  const confirmedCount = caseRecord.facts.filter((f) => f.userConfirmed).length;
  const unresolvedConflicts = caseRecord.contradictions.filter((c) => !c.resolution).length;
  const hasAsideRail =
    caseRecord.attachments.length > 0 ||
    (caseRecord.voiceTranscripts?.length ?? 0) > 0 ||
    caseRecord.timeline.length > 0;
  const confirmPct =
    caseRecord.facts.length > 0
      ? Math.round((confirmedCount / caseRecord.facts.length) * 100)
      : 0;
  const hasVerifiedEvidence =
    caseRecord.groundingState === 'AVAILABLE' &&
    caseRecord.evidence.some((e) => e.status === 'VERIFIED_BY_OFFICIAL_SOURCE');
  const provenanceLabel = isReplayMode
    ? 'Simulated Replay · Not Live AI'
    : hasVerifiedEvidence
      ? 'AI-Extracted + Official Source Verified'
      : 'AI-Extracted Draft · Unverified';
  const provenanceBadgeClass = isReplayMode
    ? 'badge badge-warn'
    : hasVerifiedEvidence
      ? 'badge badge-ok'
      : 'badge badge-unverified';

  return (
    <div className="workspace-flow">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Structured Case Analysis</span>
          <h1 className="view-title" id="understanding-page-heading">
            {strings.understandingTab}
          </h1>
        </div>
        <div className="meta-strip">
          <span className="badge">Language: {caseRecord.selectedLanguage}</span>
          <span className="badge">
            Facts: {confirmedCount}/{caseRecord.facts.length} confirmed
          </span>
          {unresolvedConflicts > 0 && (
            <span className="badge badge-warn">
              {unresolvedConflicts} unresolved conflict(s)
            </span>
          )}
        </div>
      </div>

      <SafetyBanner
        urgencyLevel={caseRecord.urgency.level}
        notices={caseRecord.safetyNotices}
        helplines={helplines}
        disclaimer={strings.urgencyDisclaimer}
        onAuthorizePhoneLink={onAuthorizePhoneLink}
      />

      {caseRecord.lastChangeSummary && (
        <div className="banner banner-info" role="status" aria-label="What changed">
          <strong>What changed:</strong> {caseRecord.lastChangeSummary}
        </div>
      )}

      {emergencyModuleEnabled &&
        caseRecord.emergencyGuidance &&
        caseRecord.emergencyGuidance.length > 0 &&
        onConfirmLocation &&
        onCopyIncidentSummary && (
          <EmergencyView
            guidance={caseRecord.emergencyGuidance}
            confirmedLocation={caseRecord.confirmedLocation}
            helplines={helplines}
            strings={strings}
            onConfirmLocation={onConfirmLocation}
            onCopyIncidentSummary={onCopyIncidentSummary}
            onAuthorizePhoneLink={onAuthorizePhoneLink}
          />
        )}

      {healthcareModuleEnabled && caseRecord.healthcareSummary && (
        <HealthcareView summary={caseRecord.healthcareSummary} strings={strings} />
      )}

      {!caseRecord.groundingState || caseRecord.groundingState !== 'AVAILABLE' ? (
        <div className="banner banner-info" role="note">
          <strong>Verification Status:</strong> {strings.groundingDisabledNote}
        </div>
      ) : null}

      <div className={hasAsideRail ? 'split-layout' : 'view-stack'}>
        <div className="view-stack">
          <section className="section-surface" aria-labelledby="intent-heading">
            <div className="section-header-row">
              <h2 id="intent-heading">What SAHAAY Understood</h2>
              <ReadAloudControls
                text={caseRecord.summary}
                language={caseRecord.selectedLanguage}
                enabled={readAloudEnabled}
                strings={strings}
              />
            </div>

            <div className="goal-strip">
              <span className="goal-label">Primary Goal</span>
              <strong>{caseRecord.intent.primary}</strong>
            </div>

            <div className="meta-strip" style={{ marginBottom: 16 }}>
              <span className={provenanceBadgeClass}>{provenanceLabel}</span>
              {caseRecord.domains.map((d) => (
                <span key={d} className="badge">
                  Domain: {d}
                </span>
              ))}
              {caseRecord.jurisdiction && (
                <span className="badge">Jurisdiction: {caseRecord.jurisdiction}</span>
              )}
            </div>

            <div className="summary-columns">
              <div>
                <span className="summary-col-label">
                  Plain-Language Summary ({caseRecord.selectedLanguage})
                </span>
                <p>{caseRecord.summary}</p>
              </div>
              <div>
                <span className="summary-col-label">Original Input / Source Context</span>
                <p className="secondary-text">{caseRecord.summaryOriginalLanguage}</p>
                {plainLanguage && (
                  <p className="muted-text" style={{ marginTop: 8, fontSize: '0.86rem' }}>
                    Plain-language mode is ON. Switch it in Privacy &amp; Settings to emphasize
                    detailed technical labels.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="section-surface" aria-labelledby="facts-heading">
            <div className="section-header-row">
              <h2 id="facts-heading">Documented Facts ({caseRecord.facts.length})</h2>
              <span className="badge">
                {confirmedCount} confirmed · {caseRecord.facts.length - confirmedCount} pending
              </span>
            </div>

            {caseRecord.facts.length > 0 && (
              <div className="progress-meter-wrap">
                <div className="progress-meter-meta">
                  <span>Fact Confirmation Progress</span>
                  <span>
                    {confirmedCount} of {caseRecord.facts.length} confirmed ({confirmPct}%)
                  </span>
                </div>
                <div
                  className="progress-meter"
                  role="progressbar"
                  aria-label="Confirmed facts progress"
                  aria-valuemin={0}
                  aria-valuemax={caseRecord.facts.length}
                  aria-valuenow={confirmedCount}
                >
                  <div className="progress-meter-fill" style={{ width: `${confirmPct}%` }} />
                </div>
              </div>
            )}

            {caseRecord.facts.length === 0 ? (
              <p className="empty-state-note">No structured facts extracted yet.</p>
            ) : (
              <ul className="attachment-list">
                {caseRecord.facts.map((fact) => {
                  const isOpen = expandedFactId === fact.id;
                  const isEditing = editingFactId === fact.id;
                  const stateClass = fact.userConfirmed
                    ? 'fact-row--confirmed'
                    : fact.confirmationRequired || fact.uncertainty === 'CONTRADICTORY'
                      ? 'fact-row--pending'
                      : '';
                  const sourcePanelId = `fact-source-${fact.id}`;
                  return (
                    <li key={fact.id} className={`fact-row ${stateClass}`}>
                      <div className="fact-row-top">
                        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                          <div>
                            <strong>{fact.label}:</strong> {fact.value}
                            {fact.unit ? ` ${fact.unit}` : ''}
                            {fact.referenceRange ? ` (Printed range: ${fact.referenceRange})` : ''}
                          </div>
                          <div className="fact-meta-row">
                            <span
                              className={`badge ${
                                fact.uncertainty === 'CONTRADICTORY' ? 'badge-warn' : ''
                              }`}
                            >
                              {fact.uncertainty}
                            </span>
                            <span className="badge">{fact.sourceType}</span>
                            {fact.userConfirmed ? (
                              <span className="badge badge-ok">CONFIRMED</span>
                            ) : fact.confirmationRequired ? (
                              <span className="badge badge-warn">PENDING REVIEW</span>
                            ) : null}
                            {fact.originalDate && (
                              <span className="badge">Date: {fact.originalDate}</span>
                            )}
                          </div>
                        </div>

                        <div className="intake-controls-row">
                          <button
                            type="button"
                            className="btn"
                            onClick={() => setExpandedFactId(isOpen ? null : fact.id)}
                            aria-expanded={isOpen}
                            aria-controls={sourcePanelId}
                          >
                            {isOpen ? 'Hide original source' : 'Show original source'}
                          </button>
                          {factEditingEnabled && onEditFact && (
                            <>
                              <button
                                type="button"
                                className="btn"
                                disabled={isUpdating}
                                aria-expanded={isEditing}
                                onClick={() => {
                                  setEditingFactId(isEditing ? null : fact.id);
                                  setFactDraftValue(fact.value);
                                }}
                              >
                                {isEditing ? 'Cancel Edit' : 'Edit Fact'}
                              </button>
                              {!fact.userConfirmed && (
                                <button
                                  type="button"
                                  className="btn"
                                  disabled={isUpdating}
                                  onClick={async () => {
                                    setIsUpdating(true);
                                    try {
                                      await onEditFact(fact.id, { userConfirmed: true });
                                    } finally {
                                      setIsUpdating(false);
                                    }
                                  }}
                                >
                                  Confirm Fact
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {isEditing && factEditingEnabled && onEditFact && (
                        <div className="intake-controls-row">
                          <label className="sr-only-input" htmlFor={`edit-fact-${fact.id}`}>
                            Edit value for {fact.label}
                          </label>
                          <input
                            id={`edit-fact-${fact.id}`}
                            className="text-input"
                            style={{ flex: '1 1 180px', minWidth: 0 }}
                            value={factDraftValue}
                            onChange={(e) => setFactDraftValue(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={isUpdating || !factDraftValue.trim()}
                            onClick={async () => {
                              setIsUpdating(true);
                              try {
                                await onEditFact(fact.id, {
                                  value: factDraftValue.trim(),
                                  userConfirmed: true,
                                });
                                setEditingFactId(null);
                              } finally {
                                setIsUpdating(false);
                              }
                            }}
                          >
                            Save &amp; Re-run Affected Steps
                          </button>
                        </div>
                      )}

                      {isOpen && (
                        <div id={sourcePanelId} className="preview-pre">
                          <div>
                            <strong>Source Type:</strong> {fact.sourceType}
                            {fact.sourcePage ? ` (Page ${fact.sourcePage})` : ''}
                          </div>
                          <div>
                            <strong>Source Excerpt:</strong>{' '}
                            {fact.sourceSpan || 'Not directly quoted by extractor.'}
                          </div>
                          <div>
                            <strong>Extraction Type:</strong> {fact.extractionType}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {hasAsideRail && (
          <aside className="section-surface" aria-label="Attachments, transcripts, and timeline">
            {caseRecord.attachments.length > 0 && (
              <section className="dossier-subblock" aria-labelledby="attachments-heading">
                <div className="section-header-row">
                  <h2 id="attachments-heading">Attachments Status</h2>
                  <span className="badge">{caseRecord.attachments.length} file(s)</span>
                </div>
                <ul className="attachment-list">
                  {caseRecord.attachments.map((att) => (
                    <li key={att.id} className="attachment-item">
                      <div style={{ minWidth: 0, flex: '1 1 160px' }}>
                        <strong>{att.filename}</strong>{' '}
                        <span className="muted-text">({att.mime})</span>
                        {att.pageCount ? ` • ${att.pageCount} page(s)` : ''}
                        {att.error && (
                          <div style={{ color: 'var(--danger-text)', marginTop: 4 }}>
                            {att.error}
                          </div>
                        )}
                      </div>
                      <span
                        className={`badge ${
                          att.status === 'READY'
                            ? 'badge-ok'
                            : att.status === 'UNREADABLE' || att.status === 'FAILED'
                              ? 'badge-danger'
                              : 'badge-warn'
                        }`}
                      >
                        {att.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {caseRecord.voiceTranscripts && caseRecord.voiceTranscripts.length > 0 && (
              <section className="dossier-subblock" aria-labelledby="voice-transcripts-heading">
                <div className="section-header-row">
                  <h2 id="voice-transcripts-heading">
                    Voice Transcripts (Original &amp; Working English Summary)
                  </h2>
                  <span className="badge">{caseRecord.voiceTranscripts.length} clip(s)</span>
                </div>
                <div className="view-stack">
                  {caseRecord.voiceTranscripts.map((vt) => (
                    <div
                      key={vt.attachmentId}
                      className="attachment-item"
                      style={{ flexDirection: 'column' }}
                    >
                      <div lang={normalizeLangTag(vt.detectedLanguage)}>
                        <span className="summary-col-label">
                          Original Transcript ({vt.filename}, {vt.detectedLanguage})
                        </span>
                        <p>{vt.originalTranscript}</p>
                      </div>
                      <div
                        lang="en"
                        style={{
                          width: '100%',
                          paddingTop: 10,
                          borderTop: '1px solid var(--border-hairline)',
                        }}
                      >
                        <span className="summary-col-label">English Working Summary</span>
                        <p className="secondary-text">{vt.englishSummary}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {caseRecord.timeline.length > 0 && (
              <section className="dossier-subblock" aria-labelledby="timeline-heading">
                <div className="section-header-row">
                  <h2 id="timeline-heading">Timeline</h2>
                  <span className="badge">{caseRecord.timeline.length} event(s)</span>
                </div>
                <ul className="timeline-list">
                  {caseRecord.timeline.map((ev) => (
                    <li key={ev.id} className="timeline-item">
                      <div style={{ minWidth: 0, flex: '1 1 160px' }}>
                        <strong className="timeline-date">{ev.date || 'Date unstated'}</strong> —{' '}
                        <strong>{ev.label}:</strong> {ev.description}
                      </div>
                      <span className="badge">{ev.sourceType}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}
      </div>

      {caseRecord.contradictions.length > 0 && (
        <section className="section-surface" aria-labelledby="contradictions-heading">
          <div className="section-header-row">
            <h2 id="contradictions-heading">Conflicting Information Detected</h2>
            <span className="badge badge-warn">{unresolvedConflicts} unresolved</span>
          </div>
          <div className="view-stack">
            {caseRecord.contradictions.map((c) => (
              <div key={c.id} className="contradiction-card">
                <div className="section-header-row" style={{ marginBottom: 0 }}>
                  <strong>{c.description}</strong>
                  <span className={`badge ${c.resolution ? 'badge-ok' : 'badge-warn'}`}>
                    {c.resolution ? 'RESOLVED' : 'NEEDS RESOLUTION'}
                  </span>
                </div>
                <div className="aligned-two-col">
                  <div className="contradiction-side">
                    <strong>Side A:</strong> {c.sideA.value}
                  </div>
                  <div className="contradiction-side">
                    <strong>Side B:</strong> {c.sideB.value}
                  </div>
                </div>
                <p style={{ fontSize: '0.92rem' }}>{c.whyItMatters}</p>
                {c.resolution ? (
                  <div className="badge badge-ok" style={{ alignSelf: 'flex-start' }}>
                    User Resolution: {c.resolution}
                  </div>
                ) : (
                  factEditingEnabled &&
                  onResolveContradiction && (
                    <div className="intake-controls-row">
                      <label className="sr-only-input" htmlFor={`resolve-${c.id}`}>
                        Resolution for {c.description}
                      </label>
                      <input
                        id={`resolve-${c.id}`}
                        className="text-input"
                        style={{ flex: '1 1 180px', minWidth: 0 }}
                        placeholder="Which side is correct or how should this be noted?"
                        value={resolutionDrafts[c.id] ?? ''}
                        onChange={(e) =>
                          setResolutionDrafts((p) => ({ ...p, [c.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isUpdating || !(resolutionDrafts[c.id] ?? '').trim()}
                        onClick={async () => {
                          setIsUpdating(true);
                          try {
                            await onResolveContradiction(c.id, resolutionDrafts[c.id].trim());
                          } finally {
                            setIsUpdating(false);
                          }
                        }}
                      >
                        Resolve Conflict
                      </button>
                    </div>
                  )
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {(caseRecord.missingInformation.length > 0 ||
        caseRecord.clarificationQuestions.length > 0) && (
        <section className="section-surface" aria-labelledby="missing-heading">
          <div className="section-header-row">
            <h2 id="missing-heading">Missing Context &amp; Clarification Questions</h2>
            <span className="badge">{caseRecord.clarificationQuestions.length} question(s)</span>
          </div>
          {caseRecord.missingInformation.length > 0 && (
            <ul className="health-list secondary-text" style={{ marginBottom: 16 }}>
              {caseRecord.missingInformation.map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          )}
          {caseRecord.clarificationQuestions.length > 0 && (
            <div>
              <h3 style={{ marginBottom: 8 }}>Top Questions</h3>
              <ol className="clarification-list">
                {caseRecord.clarificationQuestions.map((q) => (
                  <li key={q.id} className="clarification-item">
                    <div className="meta-strip">
                      <strong>{q.question}</strong>
                      <span className={`badge ${q.source === 'RULE' ? 'badge-warn' : ''}`}>
                        {q.source}
                      </span>
                    </div>
                    <p className="muted-text" style={{ fontSize: '0.9rem', marginTop: 4 }}>
                      {q.reason}
                    </p>
                    {q.answer ? (
                      <div className="badge badge-ok" style={{ marginTop: 10 }}>
                        Answered: {q.answer}
                      </div>
                    ) : (
                      factEditingEnabled &&
                      onAnswerClarification && (
                        <div className="intake-controls-row" style={{ marginTop: 10 }}>
                          {q.source === 'RULE' && q.id === 'rule-doc-confirm-1' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-danger"
                                disabled={isUpdating}
                                onClick={async () => {
                                  setIsUpdating(true);
                                  try {
                                    await onAnswerClarification(q.id, 'Yes, happening right now');
                                  } finally {
                                    setIsUpdating(false);
                                  }
                                }}
                              >
                                Yes, happening right now
                              </button>
                              <button
                                type="button"
                                className="btn"
                                disabled={isUpdating}
                                onClick={async () => {
                                  setIsUpdating(true);
                                  try {
                                    await onAnswerClarification(q.id, 'No, past document only');
                                  } finally {
                                    setIsUpdating(false);
                                  }
                                }}
                              >
                                No, past document only
                              </button>
                            </>
                          )}
                          <label className="sr-only-input" htmlFor={`clarify-${q.id}`}>
                            Answer for {q.question}
                          </label>
                          <input
                            id={`clarify-${q.id}`}
                            className="text-input"
                            style={{ flex: '1 1 180px', minWidth: 0 }}
                            placeholder="Type your answer..."
                            value={answerDrafts[q.id] ?? ''}
                            onChange={(e) =>
                              setAnswerDrafts((p) => ({ ...p, [q.id]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="btn"
                            disabled={isUpdating || !(answerDrafts[q.id] ?? '').trim()}
                            onClick={async () => {
                              setIsUpdating(true);
                              try {
                                await onAnswerClarification(q.id, answerDrafts[q.id].trim());
                              } finally {
                                setIsUpdating(false);
                              }
                            }}
                          >
                            Save Answer
                          </button>
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
