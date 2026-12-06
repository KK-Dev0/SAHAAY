import React from 'react';
import type { HealthcareSummary } from '../../shared/schemas.js';
import type { UiStrings } from '../../shared/i18n.js';

interface HealthcareViewProps {
  summary: HealthcareSummary;
  strings: UiStrings;
}

export const HealthcareView: React.FC<HealthcareViewProps> = ({ summary, strings }) => {
  return (
    <section className="safety-healthcare" aria-labelledby="healthcare-nav-heading">
      <div className="health-guardrail-bar" role="note">
        <div className="section-header-row" style={{ marginBottom: 8 }}>
          <h2 id="healthcare-nav-heading">Healthcare Navigation Guardrail</h2>
          <span className="badge">Non-Diagnostic Summary</span>
        </div>
        <p className="secondary-text">{strings.healthNoDiagnosisDisclaimer}</p>
      </div>

      {summary.duplicateReportWarnings.length > 0 && (
        <div className="banner banner-warn" role="status" style={{ marginBottom: 20 }}>
          <strong>Duplicate Report Check:</strong>
          <ul className="health-list" style={{ marginTop: 8 }}>
            {summary.duplicateReportWarnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="split-balanced">
        <div className="view-stack">
          <section
            className="health-panel health-panel--facts"
            aria-labelledby="health-documented-h"
          >
            <div className="health-panel-header">
              <h3 id="health-documented-h">{strings.healthDocumentedFactsHeading}</h3>
              <span className="badge badge-ok">Observed in Records</span>
            </div>
            {summary.documentedFacts.length === 0 ? (
              <p className="empty-state-note">
                No lab values, prescriptions, or dates documented yet.
              </p>
            ) : (
              <ul className="health-list">
                {summary.documentedFacts.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </section>

          <section
            className="health-panel health-panel--interp"
            aria-labelledby="health-interp-h"
          >
            <div className="health-panel-header">
              <h3 id="health-interp-h">{strings.healthPossibleInterpretationsHeading}</h3>
              <span className="badge">General Context Only</span>
            </div>
            <ul className="health-list">
              {summary.possibleInterpretations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>
        </div>

        <aside
          className="health-panel health-panel--review"
          aria-labelledby="health-review-h"
        >
          <div className="health-panel-header">
            <h3 id="health-review-h">{strings.healthNeedsReviewHeading}</h3>
            <span className="badge badge-warn">Clinician Review Required</span>
          </div>
          <ul className="health-list">
            {summary.needsProfessionalReview.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          <div className="health-questions-box">
            <h4 className="health-questions-title">
              {strings.healthClinicianQuestionsHeading}
            </h4>
            <ul className="health-list">
              {summary.clinicianQuestions.map((q, idx) => (
                <li key={idx}>{q}</li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
};
