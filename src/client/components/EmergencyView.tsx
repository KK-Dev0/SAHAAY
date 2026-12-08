import React, { useEffect, useState } from 'react';
import type { EmergencyGuidanceItem, HelplineEntry } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';

interface EmergencyViewProps {
  guidance: EmergencyGuidanceItem[];
  confirmedLocation: string | null | undefined;
  helplines: readonly HelplineEntry[];
  strings: UiStrings;
  onConfirmLocation: (location: string) => Promise<void>;
  onCopyIncidentSummary: () => Promise<boolean | void>;
  onAuthorizePhoneLink?: (
    targetNumber: string
  ) => Promise<{ ok: boolean; content?: string; error?: string }>;
}

export const EmergencyView: React.FC<EmergencyViewProps> = ({
  guidance,
  confirmedLocation,
  helplines,
  strings,
  onConfirmLocation,
  onCopyIncidentSummary,
  onAuthorizePhoneLink,
}) => {
  const [locationInput, setLocationInput] = useState(confirmedLocation ?? '');
  const [isSavingLoc, setIsSavingLoc] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [phoneFeedback, setPhoneFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setLocationInput(confirmedLocation ?? '');
  }, [confirmedLocation]);

  const verifiedHelplines = helplines.filter(
    (h) =>
      h.status === 'VERIFIED' &&
      h.verifiedOn !== null &&
      (h.category === 'EMERGENCY' || h.category === 'DISASTER')
  );

  const handleLocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locationInput.trim().length < 2) return;
    setIsSavingLoc(true);
    try {
      await onConfirmLocation(locationInput.trim());
    } finally {
      setIsSavingLoc(false);
    }
  };

  const handleCopy = async () => {
    try {
      const copied = await onCopyIncidentSummary();
      if (copied === false) {
        setCopyFeedback(
          'Clipboard access was blocked by the browser. Open Summary & Share to copy the redacted summary manually.'
        );
        return;
      }
      setCopyFeedback('Redacted incident summary copied.');
    } catch {
      setCopyFeedback(
        'Clipboard access was blocked by the browser. Open Summary & Share to copy the redacted summary manually.'
      );
    }
  };

  return (
    <section className="safety-emergency" aria-labelledby="emergency-module-heading">
      <div className="emergency-header">
        <h2 id="emergency-module-heading">{strings.emergencyHeading}</h2>
        <span className="badge badge-danger">Static Safety Protocol</span>
      </div>

      <div className="banner banner-warn" role="note" style={{ marginBottom: 20 }}>
        <div>
          <strong>{strings.emergencyNoFabricatedAlertsNote}</strong>
        </div>
        <div style={{ marginTop: 6 }}>{strings.emergencyStaticGuidanceNote}</div>
      </div>

      <div className="split-balanced">
        <div className="view-stack">
          {guidance.map((item) => {
            const reviewBadgeClass =
              item.reviewStatus === 'REVIEWED_BASELINE' ? 'badge badge-ok' : 'badge badge-warn';
            return (
              <article
                key={item.scenarioId}
                className="emergency-scenario-card"
                aria-label={item.title}
              >
                <div className="section-header-row" style={{ marginBottom: 12 }}>
                  <h3>{item.title}</h3>
                  <span className={reviewBadgeClass}>{item.reviewStatus}</span>
                </div>
                <ul className="health-list">
                  {item.immediateSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
                {item.avoidSteps.length > 0 && (
                  <div className="emergency-avoid-box">
                    <strong style={{ display: 'block', marginBottom: 6 }}>Avoid / Do Not:</strong>
                    <ul className="health-list" style={{ color: 'var(--danger-text)' }}>
                      {item.avoidSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <aside className="view-stack" aria-label="Emergency location and verified helplines">
          <form onSubmit={handleLocSubmit} className="emergency-location-box">
            <label className="field-label" htmlFor="emergency-location-input">
              {strings.emergencyLocationPromptLabel}
            </label>
            <p className="limits-note" style={{ marginBottom: 10 }}>
              {strings.emergencyNoImageLocationNote}
            </p>
            <div className="intake-controls-row">
              <input
                id="emergency-location-input"
                type="text"
                className="text-input"
                style={{ flex: '1 1 180px', minWidth: 0 }}
                placeholder={strings.emergencyLocationPlaceholder}
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSavingLoc || locationInput.trim().length < 2}
              >
                {strings.emergencyConfirmLocationBtn}
              </button>
            </div>
            {confirmedLocation && (
              <div role="status" className="emergency-loc-confirmed">
                {strings.emergencyLocationSavedPrefix} {confirmedLocation}
              </div>
            )}
          </form>

          {verifiedHelplines.length > 0 && (
            <div className="emergency-helpline-panel">
              <strong style={{ color: '#ffffff' }}>{strings.emergencyTapHelplineHeading}</strong>
              <div className="helpline-grid">
                {verifiedHelplines.map((h) => (
                  <a
                    key={h.id}
                    className="helpline-chip"
                    href={`tel:${h.number}`}
                    aria-label={`Call ${h.number} - ${h.label}`}
                    onClick={() => {
                      if (onAuthorizePhoneLink) {
                        setPhoneFeedback(null);
                        void onAuthorizePhoneLink(h.number)
                          .then((res) => {
                            if (res.ok && res.content) {
                              setPhoneFeedback({
                                ok: true,
                                text: `Authorized ${res.content} (tap-only).`,
                              });
                            } else {
                              setPhoneFeedback({
                                ok: false,
                                text: res.error || 'Blocked: unverified helpline number.',
                              });
                            }
                          })
                          .catch(() => {
                            setPhoneFeedback({
                              ok: false,
                              text: 'Could not verify helpline authorization right now. Dial manually if urgent.',
                            });
                          });
                      }
                    }}
                  >
                    {h.number} — {h.label}
                    {h.stateDependent ? ' (may vary by state)' : ''}
                  </a>
                ))}
              </div>
              {phoneFeedback && (
                <div
                  className={phoneFeedback.ok ? 'banner banner-info' : 'banner banner-danger'}
                  role={phoneFeedback.ok ? 'status' : 'alert'}
                  style={{ marginTop: 10 }}
                >
                  {phoneFeedback.text}
                </div>
              )}
            </div>
          )}

          <div className="emergency-actions-bar">
            <button type="button" className="btn" onClick={() => void handleCopy()}>
              {strings.emergencyCopySummaryBtn}
            </button>
            {copyFeedback && (
              <div className="banner banner-info" role="status" style={{ marginTop: 10 }}>
                {copyFeedback}
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
};
