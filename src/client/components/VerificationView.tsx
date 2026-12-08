import React, { useRef, useState } from 'react';
import type { CaseRecord } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';

interface VerificationViewProps {
  caseRecord: CaseRecord;
  strings: UiStrings;
  groundingAvailable: boolean;
  isVerifying: boolean;
  onApproveVerify: (queryIds?: string[]) => Promise<void>;
  onOpenOfficialSite: (payload: {
    evidenceId: string;
    targetUrl: string;
  }) => Promise<{ ok: boolean; content?: string; error?: string }>;
}

export const VerificationView: React.FC<VerificationViewProps> = ({
  caseRecord,
  strings,
  groundingAvailable,
  isVerifying,
  onApproveVerify,
  onOpenOfficialSite,
}) => {
  const [pendingConfirmId, setPendingConfirmId] = useState<string | null>(null);
  const [siteFeedback, setSiteFeedback] = useState<string | null>(null);
  const triggerBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const cancelConfirmAndRestoreFocus = (evidenceId: string) => {
    setPendingConfirmId(null);
    requestAnimationFrame(() => {
      triggerBtnRefs.current[evidenceId]?.focus();
    });
  };

  const handleConfirmOpen = async (evidenceId: string, targetUrl: string) => {
    setSiteFeedback(null);
    const res = await onOpenOfficialSite({ evidenceId, targetUrl });
    if (!res.ok || !res.content) {
      setSiteFeedback(res.error || 'Could not authorize opening this URL.');
      return;
    }
    setPendingConfirmId(null);
    window.open(res.content, '_blank', 'noopener,noreferrer');
  };

  const groundingBadgeClass =
    caseRecord.groundingState === 'AVAILABLE'
      ? 'badge badge-ok'
      : caseRecord.groundingState === 'UNAVAILABLE_NO_BILLING' ||
          caseRecord.groundingState === 'FAILED'
        ? 'badge badge-warn'
        : 'badge';

  const proposals = caseRecord.verificationProposals ?? [];

  return (
    <div className="workspace-flow">
      <div className="page-header">
        <div>
          <span className="page-eyebrow">Official Source Grounding</span>
          <h1 id="verification-heading" className="view-title">
            {strings.verificationHeading}
          </h1>
        </div>
        <div className="meta-strip">
          <span className={groundingBadgeClass}>State: {caseRecord.groundingState}</span>
        </div>
      </div>

      <p className="limits-note" role="note">
        {strings.verificationEligibilityDisclaimer}
      </p>

      {(!groundingAvailable ||
        caseRecord.groundingState === 'UNAVAILABLE_NO_BILLING' ||
        caseRecord.groundingState === 'FAILED') && (
        <div className="banner banner-warn" role="status">
          {strings.verificationUnavailableBanner}
        </div>
      )}

      {siteFeedback && (
        <div className="banner banner-danger" role="alert">
          {siteFeedback}
        </div>
      )}

      <div className="split-control-first">
        <aside className="section-surface" aria-labelledby="verification-approval-heading">
          <div className="section-header-row">
            <h2 id="verification-approval-heading">{strings.verificationPromptHeading}</h2>
            <span className="badge">{proposals.length}</span>
          </div>

          {proposals.length === 0 ? (
            <p className="empty-state-note">{strings.verificationNoQueriesNote}</p>
          ) : (
            <>
              <ul className="proposal-list" aria-label="Proposed official source queries">
                {proposals.map((proposal) => {
                  const proposalBadgeClass =
                    proposal.status === 'EXECUTED' || proposal.status === 'APPROVED'
                      ? 'badge badge-ok'
                      : proposal.status === 'BLOCKED_UNAVAILABLE' || proposal.status === 'DECLINED'
                        ? 'badge badge-warn'
                        : 'badge';
                  return (
                    <li key={proposal.id} className="proposal-item">
                      <div className="section-header-row" style={{ marginBottom: 0 }}>
                        <strong>{proposal.claim}</strong>
                        <span className={proposalBadgeClass}>{proposal.status}</span>
                      </div>
                      <div className="limits-note">
                        <span>{strings.verificationQueryUsedLabel} </span>
                        <code>{proposal.query}</code>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isVerifying}
                onClick={() => void onApproveVerify()}
              >
                {isVerifying
                  ? strings.verificationCheckingLabel
                  : strings.verificationApproveButton}
              </button>
            </>
          )}
        </aside>

        <section
          className="section-surface"
          aria-labelledby="evidence-results-heading"
          aria-busy={isVerifying}
        >
          <div className="section-header-row">
            <h2 id="evidence-results-heading">
              {caseRecord.evidence.length > 0
                ? `Evidence Results (${caseRecord.evidence.length})`
                : 'Evidence Ledger'}
            </h2>
            <span className="badge">
              {caseRecord.evidence.length > 0
                ? `${caseRecord.evidence.length} record(s)`
                : 'Awaiting Approval'}
            </span>
          </div>

          {caseRecord.evidence.length === 0 ? (
            <p className="empty-state-note">
              No official-source checks have run yet. Review the proposed queries and approve when
              you are ready to inspect grounded results.
            </p>
          ) : (
            <div className="evidence-list">
              {caseRecord.evidence.map((ev) => {
                const badgeClass =
                  ev.status === 'VERIFIED_BY_OFFICIAL_SOURCE'
                    ? 'badge badge-ok'
                    : ev.status === 'CONFLICTING_INFORMATION' ||
                        ev.status === 'OUTDATED_INFORMATION'
                      ? 'badge badge-warn'
                      : ev.status === 'UNVERIFIED'
                        ? 'badge badge-unverified'
                        : 'badge';

                const cardModifier =
                  ev.status === 'VERIFIED_BY_OFFICIAL_SOURCE'
                    ? 'evidence-card--verified'
                    : ev.status === 'CONFLICTING_INFORMATION' ||
                        ev.status === 'OUTDATED_INFORMATION'
                      ? 'evidence-card--warn'
                      : ev.status === 'UNVERIFIED'
                        ? 'evidence-card--unverified'
                        : '';

                return (
                  <article key={ev.id} className={`evidence-card ${cardModifier}`}>
                    <div className="section-header-row" style={{ marginBottom: 0 }}>
                      <strong>{ev.claim}</strong>
                      <div className="meta-strip">
                        <span className={badgeClass}>{ev.status}</span>
                        {ev.stale && <span className="badge badge-warn">STALE</span>}
                      </div>
                    </div>

                    <p className="secondary-text">
                      <strong>Source:</strong> {ev.sourceTitle}
                      {ev.resolvedPublisher ? ` (${ev.resolvedPublisher})` : ''}
                    </p>

                    {ev.supportingExcerpt && (
                      <blockquote className="evidence-quote">{ev.supportingExcerpt}</blockquote>
                    )}

                    <div className="evidence-meta">
                      <div>
                        <strong>{strings.verificationQueryUsedLabel}</strong>{' '}
                        <code>{ev.queryUsed}</code>
                      </div>
                      <div>
                        <strong>{strings.verificationRetrievedAtLabel}</strong> {ev.retrievedAt}
                        {ev.publishedAt ? ` | Published: ${ev.publishedAt}` : ''}
                        {ev.updatedAt ? ` | Updated: ${ev.updatedAt}` : ''}
                      </div>
                      <p className="muted-text">{ev.limitations}</p>
                    </div>

                    {ev.isOfficialDomain && ev.canonicalUrl && (
                      <div>
                        {pendingConfirmId === ev.id ? (
                          <div
                            className="url-confirm-box"
                            role="region"
                            aria-label="Confirm official URL"
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation();
                                cancelConfirmAndRestoreFocus(ev.id);
                              }
                            }}
                          >
                            <p style={{ marginBottom: 8 }}>
                              {strings.verificationConfirmUrlPrompt}
                            </p>
                            <p style={{ marginBottom: 12, wordBreak: 'break-all' }}>
                              <code>{ev.canonicalUrl}</code>
                            </p>
                            <div className="intake-controls-row">
                              <button
                                type="button"
                                className="btn btn-primary"
                                onClick={() => void handleConfirmOpen(ev.id, ev.canonicalUrl!)}
                              >
                                {strings.verificationConfirmOpenButton}
                              </button>
                              <button
                                type="button"
                                className="btn"
                                onClick={() => cancelConfirmAndRestoreFocus(ev.id)}
                              >
                                {strings.verificationCancelOpenButton}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            ref={(el) => {
                              triggerBtnRefs.current[ev.id] = el;
                            }}
                            type="button"
                            className="btn"
                            onClick={() => setPendingConfirmId(ev.id)}
                          >
                            {strings.verificationOpenSiteButton}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
