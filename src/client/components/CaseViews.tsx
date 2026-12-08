import React, { useEffect, useState } from 'react';
import type { ActionBucket, CaseRecord, HelplineEntry, LanguageCode } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';
import {
  pauseSpeaking,
  resumeSpeaking,
  speakPlainText,
  stopSpeaking,
  useSpeechVoiceAvailability,
} from '../utils/speechVoices.js';
import { SafetyBanner } from './SafetyBanner.js';
import { EmergencyView } from './EmergencyView.js';
import { HealthcareView } from './HealthcareView.js';

interface ReadAloudControlsProps {
  text: string;
  language: LanguageCode;
  enabled: boolean;
  strings: UiStrings;
}

const ReadAloudControls: React.FC<ReadAloudControlsProps> = ({
  text,
  language,
  enabled,
  strings,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const { hasVoice, voice } = useSpeechVoiceAvailability(language, enabled);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, [text, language]);

  if (!enabled) return null;
  if (!hasVoice) {
    return (
      <span className="limits-note" role="note">
        {strings.readAloudUnavailableNote}
      </span>
    );
  }

  const handlePlayOrStop = () => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
      setIsPaused(false);
      return;
    }
    const started = speakPlainText(text, language, voice, () => {
      setIsSpeaking(false);
      setIsPaused(false);
    });
    setIsSpeaking(started);
    setIsPaused(false);
  };

  const handlePauseOrResume = () => {
    if (isPaused) {
      if (resumeSpeaking()) setIsPaused(false);
    } else {
      if (pauseSpeaking()) setIsPaused(true);
    }
  };

  return (
    <div className="intake-controls-row">
      <button type="button" className="btn" onClick={handlePlayOrStop}>
        {isSpeaking ? strings.stopReadingLabel : strings.readAloudLabel}
      </button>
      {isSpeaking && (
        <button type="button" className="btn" onClick={handlePauseOrResume}>
          {isPaused ? 'Resume' : 'Pause'}
        </button>
      )}
    </div>
  );
};

interface UnderstandingViewProps {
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

  const normalizeLangTag = (raw?: string): string | undefined => {
    if (!raw) return undefined;
    const lower = raw.toLowerCase();
    if (lower.startsWith('hi') || lower.includes('hindi')) return 'hi';
    if (lower.startsWith('bn') || lower.includes('bengali')) return 'bn';
    if (lower.startsWith('en') || lower.includes('english')) return 'en';
    return undefined;
  };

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
                          >
                            {isOpen ? 'Hide original source' : 'Show original source'}
                          </button>
                          {factEditingEnabled && onEditFact && (
                            <>
                              <button
                                type="button"
                                className="btn"
                                disabled={isUpdating}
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
                        <div className="preview-pre">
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
                    <div key={vt.attachmentId} className="attachment-item" style={{ flexDirection: 'column' }}>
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

interface ActionPlanViewProps {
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
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(res.content);
        } catch {
          setStatusMessage(
            'Clipboard access was blocked by the browser. Open Summary & Share to copy manually.'
          );
          return;
        }
      }
      setStatusMessage('Redacted summary copied.');
      return;
    }
    if (toolId === 'download_summary' && res.content !== undefined) {
      const blob = new Blob([res.content], { type: res.mimeType || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || 'sahaay-summary.txt';
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(`Downloaded ${a.download}.`);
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

interface SummaryShareViewProps {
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
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(res.content);
        } catch {
          setFeedback(
            'Clipboard access was blocked by the browser. Select the text in the Preview below to copy manually.'
          );
          return;
        }
      }
      setFeedback('Copied to clipboard.');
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
      const blob = new Blob([res.content], { type: res.mimeType || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `sahaay-summary.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback(`Downloaded ${a.download}.`);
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

        <section className="section-surface" aria-labelledby="share-preview-heading">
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

interface PrivacySettingsViewProps {
  strings: UiStrings;
  grievanceContact: string;
  largeFont: boolean;
  plainLanguage: boolean;
  onToggleLargeFont: () => void;
  onTogglePlainLanguage: () => void;
  onEndSession: () => Promise<void>;
}

export const PrivacySettingsView: React.FC<PrivacySettingsViewProps> = ({
  strings,
  grievanceContact,
  largeFont,
  plainLanguage,
  onToggleLargeFont,
  onTogglePlainLanguage,
  onEndSession,
}) => {
  return (
    <div className="workspace-flow">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Session Transparency &amp; Controls</span>
          <h1 id="privacy-heading" className="view-title">
            {strings.privacyTab}
          </h1>
        </div>
        <span className="badge badge-ok">Ephemeral RAM Session</span>
      </div>

      <section className="section-surface" aria-label="Privacy disclosures">
        <div className="privacy-grid">
          <article className="privacy-info-card">
            <h2>{strings.privacyDataFlowPrefix}</h2>
            <p>{strings.privacyDataFlowText}</p>
          </article>

          <article className="privacy-info-card">
            <h2>External Service Disclosure</h2>
            <p>
              Gemini API data retention and handling depend on Google&apos;s API terms and billing
              tier. SAHAAY does not claim unverified zero-retention guarantees from external APIs.
            </p>
          </article>

          <article className="privacy-info-card">
            <h2>Minors &amp; Age Self-Attestation</h2>
            <p>
              Submission requires 18+ self-attestation (this checkbox is not physical age
              verification or verifiable parental consent; handling minors&apos; data lawfully
              requires formal legal review).
            </p>
          </article>

          <article className="privacy-info-card">
            <h2>Grievance / Operator Contact</h2>
            <p>{grievanceContact}</p>
          </article>
        </div>
      </section>

      <div className="split-balanced">
        <section className="section-surface" aria-labelledby="display-prefs-heading">
          <div className="section-header-row">
            <h2 id="display-prefs-heading">Display &amp; Readability</h2>
            <span className="badge">Local Browser Preferences</span>
          </div>

          <div className="view-stack">
            <div className="pref-row">
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <h3>Text Scale</h3>
                <p className="muted-text" style={{ fontSize: '0.9rem' }}>
                  Increase base typography size across all views for easier scanning.
                </p>
              </div>
              <button
                type="button"
                className={largeFont ? 'btn btn-toggle-active' : 'btn'}
                aria-pressed={largeFont}
                onClick={onToggleLargeFont}
              >
                {largeFont ? 'Standard Text Size' : 'Larger Text Size'}
              </button>
            </div>

            <div className="pref-row">
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <h3>Reading Simplicity</h3>
                <p className="muted-text" style={{ fontSize: '0.9rem' }}>
                  Prefer shorter plain-language summaries when reading complex documents.
                </p>
              </div>
              <button
                type="button"
                className={plainLanguage ? 'btn btn-toggle-active' : 'btn'}
                aria-pressed={plainLanguage}
                onClick={onTogglePlainLanguage}
              >
                {plainLanguage ? 'Plain Language Mode: ON' : 'Plain Language Mode: OFF'}
              </button>
            </div>
          </div>
        </section>

        <aside className="privacy-danger-surface" aria-labelledby="session-erasure-heading">
          <div>
            <h2 id="session-erasure-heading" style={{ marginBottom: 8 }}>
              Instant Session Deletion
            </h2>
            <p style={{ color: 'var(--danger-text)', fontSize: '0.94rem' }}>
              Immediately delete all active session case data from server memory and clear local
              browser drafts.
            </p>
          </div>
          <div>
            <button type="button" className="btn btn-danger" onClick={onEndSession}>
              {strings.endSessionButton}
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
