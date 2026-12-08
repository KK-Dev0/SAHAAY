# SAHAAY — Readiness Master Plan & Traceable Gap Matrix

> **Authority:** SAHAAY Master Build Prompt V3 (Patches A–J) & Competition Excellence and Quality Assurance Addendum V1.0.
> **Repository Baseline:** `KK-Dev0/SAHAAY`, branch `main`, starting from commit `6952e69` (`Fix address redaction and preserve scholarship text`).
> **Honesty & Certification Boundary:** This readiness pack documents verified engineering controls, governance packets, automated test evidence, and external review gates. **Nothing in this directory constitutes clinical certification, DPDP legal approval, disaster-response certification, WCAG 2.2 AA conformance certification, independent penetration-test clearance, live Gemini API reliability proof, or distributed production-scalability proof.**

---

## 1. Readiness Levels Overview

| Level | Target State | Repository Engineering Status | Current Gate Classification |
|---|---|---|---|
| **Level 1** | Competition-ready engineering demo (`Phases 0–6`) | Complete & regression-verified (`PILOT_MODE=false`) | `VERIFIED` |
| **Level 2** | **Controlled Pilot (`Stage 2A`: EN civic-only, `<= 10` concurrent, invited adults)** | Fail-closed startup, invite gate, Stage 2A scope, strict CSRF, replay isolation, minimal `/api/health`, governance packets complete | **`PENDING REVIEW` / `BLOCKED`** (requires named owners, real `GRIEVANCE_CONTACT`, `PILOT_INVITE_CODES`, DPDP legal opinion, manual AT check, warm host & Paid Gemini DPA) |
| **Level 3** | **Public Production Readiness** | Local hardening, mocked provider reliability, and local single-instance load tests complete | **`BLOCKED`** (requires completed L2 pilot, external pentest, DPDP legal sign-off, physician + disaster + HI/BN sign-offs, live WCAG 2.2 AA audit, billed live Search smoke test, Google Cloud Run migration & staging soak test) |

---

## 2. Standardized 6-State Classification Legend & Addendum V1.0 Crosswalk

| Classification Used Here | Definition | Addendum V1.0 §1 Crosswalk |
|---|---|---|
| **`VERIFIED`** | Supported by reproducible automated tests or verified command outputs in this repository. | `IMPLEMENTED AND TESTED` |
| **`IMPLEMENTED`** | Code or artifact exists in this repository, but independent/live validation remains. | `IMPLEMENTED BUT NOT FULLY VERIFIED` |
| **`PROPOSED`** | A governance plan, threshold, architecture design, or future operational action (not yet enforced or active). | `NOT IMPLEMENTED` / `REQUIRES EXTERNAL CONFIGURATION` |
| **`PENDING REVIEW`** | Awaiting formal review and signed approval from an independent qualified human reviewer. | `IMPLEMENTED BUT NOT FULLY VERIFIED` / `BLOCKED` |
| **`BLOCKED`** | Cannot proceed without a specific external dependency (billing, GCP project, named owner, legal/clinical/security sign-off). | `BLOCKED` / `REQUIRES EXTERNAL CONFIGURATION` |
| **`NOT TESTED`** | No adequate test evidence exists (e.g., live human NVDA/VoiceOver audit, live Search grounding, external staging soak test, physical iOS audio). | `NOT IMPLEMENTED` / `IMPLEMENTED BUT NOT FULLY VERIFIED` |

---

## 3. Master Traceable Gap Matrix (Level 2 & Level 3)

| ID | Area | Requirement | Classification | Evidence / Source | Next External Dependency |
|---|---|---|---|---|---|
| `L2-A1` | Pilot Protocol | Objectives, cohort cap (`15–30`), 2-week duration, stopping rules | `PROPOSED` / `PENDING REVIEW` | [PILOT_PROTOCOL.md](./PILOT_PROTOCOL.md) | Pilot Sponsor sign-off |
| `L2-A2` | Informed Consent | Plain-language EN (+ `AGENT_DRAFT` HI/BN) consent sheets, minors/third-party exclusion | `PROPOSED` / `PENDING REVIEW` | [PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md](./PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md) | DPDP counsel + sponsor (+ HI/BN reviewers for Stage 2B) |
| `L2-B1` | Pilot Fail-Closed, Invite & Scope | `PILOT_MODE` default OFF; fail-closed without real `GRIEVANCE_CONTACT`, `PILOT_INVITE_CODES`, cap `1..10`; EN civic-only server enforcement; atomic cap & replay isolation | `VERIFIED` (code & tests) / `BLOCKED` (operator config) | `src/server/config/env.ts`, `index.ts`, `app.ts`, `sessionStore.ts`, `tests/readiness/*` | Operator to appoint Grievance Officer & issue invite codes |
| `L2-C1` | Clinical Safety | Clinical review packet, guardrail audit, `'খুঁত'`->`'খিঁচুনি'` fix (excluded from Stage 2A) | `IMPLEMENTED` / `PENDING REVIEW` | [CLINICAL_REVIEW_PACKET.md](./CLINICAL_REVIEW_PACKET.md) | Licensed Indian physician sign-off (before Stage 2B) |
| `L2-D1` | Disaster Safety | Disaster review packet, verified helpline allowlist (excluded from Stage 2A) | `IMPLEMENTED` / `PENDING REVIEW` | [DISASTER_SAFETY_REVIEW_PACKET.md](./DISASTER_SAFETY_REVIEW_PACKET.md) | Disaster specialist sign-off (before Stage 2C) |
| `L2-E1` | Hindi & Bengali Native Review | Full extraction of all 73 `i18n.ts` keys, client/replay strings, 133 triage terms, 12 cards (`AGENT_DRAFT`; excluded from Stage 2A) | `IMPLEMENTED` / `PENDING REVIEW` | [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md) | Native Hindi & Bengali reviewers (before Stage 2B) |
| `L2-F1` | Privacy & Retention | Data inventory, instant erasure, empty-session rollback, minimal `/api/health`, `no-store` | `VERIFIED` (in-app) / `BLOCKED` (DPA & host logs) | [PRIVACY_DATA_INVENTORY.md](./PRIVACY_DATA_INVENTORY.md), [DATA_RETENTION_AND_DELETION.md](./DATA_RETENTION_AND_DELETION.md) | Gemini Paid DPA & host log-retention policy |
| `L2-F2` | Incident Response | Severity matrix, containment, DPDP/CERT-In decision tree | `PROPOSED` / `BLOCKED` | [INCIDENT_RESPONSE_PLAN.md](./INCIDENT_RESPONSE_PLAN.md) | Appoint named Incident Commander & Grievance Officer |
| `L2-G1` | Accessibility | Automated 6-view Chromium QA + manual NVDA/JAWS/VoiceOver/TalkBack protocol | `VERIFIED` (automated) / `NOT TESTED` (human AT) | [ACCESSIBILITY_MANUAL_AUDIT.md](./ACCESSIBILITY_MANUAL_AUDIT.md), `probes/phase5-browser-a11y-qa.ts` | Live human screen-reader walkthrough |
| `L2-H1` | Pilot Operations | Operator runbook, startup-log checks, NAT/503 troubleshooting | `PROPOSED` / `BLOCKED` | [PILOT_OPERATIONS_RUNBOOK.md](./PILOT_OPERATIONS_RUNBOOK.md) | Named operator + non-sleeping host |
| `L2-I1` | Pilot Measurement | KPIs, stop/expand criteria, unpopulated pseudonymized ledger | `PROPOSED` / `NOT TESTED` | [PILOT_METRICS_AND_RESULTS.md](./PILOT_METRICS_AND_RESULTS.md) | Execute approved pilot (0 sessions run) |
| `L3-A1` | Security & Pentest | Full-origin CSRF, trusted-proxy HSTS, minimal `/api/health`, tamper-proof rate limits, `npm audit = 0`, pentest RoE | `VERIFIED` (internal) / `NOT TESTED` (pentest) | [SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md](./SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md) | Commission independent third-party pentest |
| `L3-B1` | Indian DPDP Legal | DPDP Act 2023 / Rules 2025 traceability & counsel questions | `PENDING REVIEW` / `BLOCKED` | [DPDP_LEGAL_REVIEW_PACKET.md](./DPDP_LEGAL_REVIEW_PACKET.md) | Qualified Indian legal counsel opinion |
| `L3-E1` | Verification Reliability | Direct `GeminiGroundingClient`, redirect loops, HTTP `/verify` mocked tests | `VERIFIED` (mock) / `BLOCKED` & `NOT TESTED` (live) | [VERIFICATION_RELIABILITY_PLAN.md](./VERIFICATION_RELIABILITY_PLAN.md), `tests/readiness/verification-reliability.test.ts` | Enable Search billing & run live smoke probe |
| `L3-F1` | Load & Resilience | Local single-instance 25-session + `sharp` image load, races, rollback, `SIGTERM` | `VERIFIED` (local single-instance) / `NOT TESTED` (staging soak) | [LOAD_AND_RECOVERY_TEST_PLAN.md](./LOAD_AND_RECOVERY_TEST_PLAN.md), `tests/readiness/load-and-resilience.test.ts` | 60-minute staging soak test on Cloud Run |
| `L3-G1` | Production Infra | Render vs. Cloud Run gap analysis, architecture, cost estimates | `PROPOSED` / `BLOCKED` | [PRODUCTION_INFRASTRUCTURE_PLAN.md](./PRODUCTION_INFRASTRUCTURE_PLAN.md) | GCP project + billing + Cloud Run deploy |
| `L3-I1` | Operational Ownership | 7-role RACI matrix & escalation handover | `PROPOSED` / `BLOCKED` | [OPERATIONAL_RACI.md](./OPERATIONAL_RACI.md) | Appoint named human owners |
| `L3-J1` | Master Sign-Off & Risks | Consolidated evidence register (zero fabricated approvals) & risk ledger | `PROPOSED` / `BLOCKED` | [PRODUCTION_SIGNOFF_REGISTER.md](./PRODUCTION_SIGNOFF_REGISTER.md), [OPEN_RISKS_AND_BLOCKERS.md](./OPEN_RISKS_AND_BLOCKERS.md) | Genuine external signatures |

---

## 4. Document Directory Index (22 Files)

- **Level 2 — Controlled Pilot (12):** [LEVEL_2_CONTROLLED_PILOT.md](./LEVEL_2_CONTROLLED_PILOT.md), [PILOT_PROTOCOL.md](./PILOT_PROTOCOL.md), [PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md](./PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md), [CLINICAL_REVIEW_PACKET.md](./CLINICAL_REVIEW_PACKET.md), [DISASTER_SAFETY_REVIEW_PACKET.md](./DISASTER_SAFETY_REVIEW_PACKET.md), [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md), [PRIVACY_DATA_INVENTORY.md](./PRIVACY_DATA_INVENTORY.md), [DATA_RETENTION_AND_DELETION.md](./DATA_RETENTION_AND_DELETION.md), [INCIDENT_RESPONSE_PLAN.md](./INCIDENT_RESPONSE_PLAN.md), [ACCESSIBILITY_MANUAL_AUDIT.md](./ACCESSIBILITY_MANUAL_AUDIT.md), [PILOT_OPERATIONS_RUNBOOK.md](./PILOT_OPERATIONS_RUNBOOK.md), [PILOT_METRICS_AND_RESULTS.md](./PILOT_METRICS_AND_RESULTS.md).
- **Level 3 — Public Production Readiness (9 + Master Plan):** [LEVEL_3_PRODUCTION_READINESS.md](./LEVEL_3_PRODUCTION_READINESS.md), [SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md](./SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md), [DPDP_LEGAL_REVIEW_PACKET.md](./DPDP_LEGAL_REVIEW_PACKET.md), [VERIFICATION_RELIABILITY_PLAN.md](./VERIFICATION_RELIABILITY_PLAN.md), [LOAD_AND_RECOVERY_TEST_PLAN.md](./LOAD_AND_RECOVERY_TEST_PLAN.md), [PRODUCTION_INFRASTRUCTURE_PLAN.md](./PRODUCTION_INFRASTRUCTURE_PLAN.md), [OPERATIONAL_RACI.md](./OPERATIONAL_RACI.md), [PRODUCTION_SIGNOFF_REGISTER.md](./PRODUCTION_SIGNOFF_REGISTER.md), [OPEN_RISKS_AND_BLOCKERS.md](./OPEN_RISKS_AND_BLOCKERS.md).

---

## 5. Recorded Specification Reconciliations & Preserved Workspace Artifacts

1. **`GET /api/health` Minimization vs. Phase 0–6 `ARCHITECTURE.md:134`:** Earlier competition doc `ARCHITECTURE.md:134` described `/api/health` returning `runtime`, `llmMode`, `geminiKeyPresent`, and `groundingAvailable`. Readiness security remediation (`SEC-09`) explicitly prohibits revealing secret-presence indicators (`geminiKeyPresent`), session caps, or internal configuration on the public health endpoint; `GET /api/health` now returns minimal `{ ok: true, status: "healthy" }`, while safe startup summaries remain strictly in protected server `stdout` logs. Zero Phase 0–6 automated tests were affected.
2. **Stale Root Doc Reference (`RSK-06`):** `README.md:135` still cites `node dist/server/server/index.js` while actual built entrypoint (`package.json` `start`) is `node dist/server/index.js`; preserved untouched per minimal-scope discipline.
3. **Preserved Untracked Workspace Artifacts:** Existing untracked files (`redaction-final-review.txt`, `test-diff.txt`, `src/client/App.tsx.backup-draft`, `src/client/App.tsx.before-synthetic-test`, `src/client/components/CaseViews.tsx.backup-draft`) remain untouched.
