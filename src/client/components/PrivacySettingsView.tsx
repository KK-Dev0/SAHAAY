import React from 'react';
import type { UiStrings } from '../../shared/i18n.js';

export interface PrivacySettingsViewProps {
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
