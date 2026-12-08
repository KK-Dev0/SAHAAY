import React, { useState } from 'react';
import type { HelplineEntry, SafetyNotice, UrgencyLevel } from '../../shared/schemas.js';

interface SafetyBannerProps {
  urgencyLevel: UrgencyLevel;
  notices: readonly SafetyNotice[];
  helplines: readonly HelplineEntry[];
  disclaimer: string;
  onAuthorizePhoneLink?: (
    targetNumber: string
  ) => Promise<{ ok: boolean; content?: string; error?: string }>;
}

export const SafetyBanner: React.FC<SafetyBannerProps> = ({
  urgencyLevel,
  notices,
  helplines,
  disclaimer,
  onAuthorizePhoneLink,
}) => {
  const [phoneError, setPhoneError] = useState<string | null>(null);

  if (urgencyLevel === 'ROUTINE' && notices.length === 0) {
    return null;
  }

  const isDanger = urgencyLevel === 'POTENTIAL_IMMEDIATE_DANGER';
  const isHigh = urgencyLevel === 'HIGH_PRIORITY';
  const bannerClass = isDanger
    ? 'banner banner-danger'
    : isHigh
      ? 'banner banner-warn'
      : 'banner banner-info';

  const verifiedOnly = helplines.filter(
    (h) => h.status === 'VERIFIED' && h.verifiedOn !== null
  );

  const hasSelfHarm = notices.some((n) => n.isSelfHarm);
  const relevantHelplines = hasSelfHarm
    ? verifiedOnly.filter((h) => h.category === 'MENTAL_HEALTH' || h.number === '112')
    : verifiedOnly.filter((h) => h.category === 'EMERGENCY' || h.category === 'DISASTER');

  return (
    <section
      className={bannerClass}
      role={isDanger || isHigh ? 'alert' : 'status'}
      aria-live={isDanger || isHigh ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      <div className="safety-banner-header">
        <strong style={{ letterSpacing: '0.03em', textTransform: 'uppercase' }}>
          Urgency: {urgencyLevel.replace(/_/g, ' ')}
        </strong>
        <span className={isDanger ? 'badge badge-danger' : isHigh ? 'badge badge-warn' : 'badge'}>
          {isDanger ? 'Immediate Safety Priority' : isHigh ? 'High Priority' : 'Safety Notice'}
        </span>
      </div>

      {notices.map((notice) => (
        <div key={notice.id} className="safety-notice-block">
          <strong>{notice.title}</strong>
          <p style={{ marginTop: 4 }}>{notice.message}</p>
        </div>
      ))}

      {(isDanger || isHigh) && relevantHelplines.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: '0.92rem', fontWeight: 600 }}>
            Verified Support Numbers (tap to dial manually — SAHAAY never auto-dials):
          </div>
          <div className="helpline-grid">
            {relevantHelplines.map((h) => (
              <a
                key={h.id}
                className="helpline-chip"
                href={`tel:${h.number}`}
                aria-label={`Call ${h.number} - ${h.label}`}
                onClick={() => {
                  if (onAuthorizePhoneLink) {
                    setPhoneError(null);
                    void onAuthorizePhoneLink(h.number)
                      .then((res) => {
                        if (!res.ok) {
                          setPhoneError(res.error || 'Blocked: unverified helpline number.');
                        }
                      })
                      .catch(() => {
                        setPhoneError(
                          'Could not verify helpline authorization right now. Dial manually if urgent.'
                        );
                      });
                  }
                }}
              >
                <span>
                  {h.number} — {h.label}
                  {h.stateDependent ? ' (may vary by state)' : ''}
                </span>
              </a>
            ))}
          </div>
          {phoneError && (
            <div className="banner banner-danger" role="alert" style={{ marginTop: 8 }}>
              {phoneError}
            </div>
          )}
        </div>
      )}

      <p style={{ marginTop: 10, fontSize: '0.875rem' }}>{disclaimer}</p>
    </section>
  );
};
