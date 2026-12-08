# SAHAAY — Indian DPDP Act 2023 & DPDP Rules 2025 Legal Review Packet

> **CRITICAL DISCLAIMER:** This packet is an engineering-prepared technical mapping for review by **qualified Indian data-protection legal counsel**. **It is NOT legal advice and NOT a DPDP compliance certificate.**
> **Classification:** **`PENDING REVIEW` / `BLOCKED`** (Zero legal opinion obtained; Level 2 real-document pilot and Level 3 public launch cannot proceed without counsel review.)

---

## 1. Statutory Context & Commencement Timeline (As of December 2026)

Reference: Digital Personal Data Protection Act, 2023 (Act No. 22 of 2023) & DPDP Rules, 2025 (notified **13 November 2025** — see [PRIVACY.md](../PRIVACY.md) §4):
- **Phase 1 (13 Nov 2025 — In Force):** Rules 1, 2, 17–21 (Data Protection Board of India governance).
- **Phase 2 (13 Nov 2026 — In Force):** Rule 4 & Schedule I (Consent Manager framework).
- **Phase 3 (13 May 2027 — Upcoming):** Rules 3, 5–16, 22, 23 (itemized notice/consent, reasonable security safeguards, personal data breach intimation, erasure/retention, children's verifiable parental consent, grievance redressal).

---

## 2. DPDP Obligation-to-Implementation Traceability Map

| DPDP Provision | Statutory Theme | Current Technical Implementation in SAHAAY | Classification & Residual Legal Question |
|---|---|---|---|
| **§5 & Rule 3 (Notice)** | Standalone, clear, itemized plain-language notice in English / 8th Schedule languages before consent | Standalone notice displayed above submit button in `en-IN` (plus `AGENT_DRAFT` `hi-IN`/`bn-IN` in `src/shared/i18n.ts`), stating data leaving device, purpose, Gemini API processing, and erasure right. | `IMPLEMENTED` / `PENDING REVIEW` — Confirm Rule 3 specificity & 8th Schedule language obligations. |
| **§6 (Consent & Withdrawal)** | Free, specific, informed, unconditional, unambiguous affirmative action; easy withdrawal | Explicit 18+ checkbox (plus explicit `pilotConsentConfirmed: true` in `PILOT_MODE=true`); zero processing prior to submit; one-click `DELETE /api/session` purges RAM & drafts. | `VERIFIED` (technical) / `PENDING REVIEW` — Confirm whether ephemeral zero-DB workflow needs an immutable consent audit artifact (§6(10)). |
| **§4 & §6(1) (Purpose Limitation & Minimization)** | Process only data necessary for specified purpose | Zero accounts, zero trackers, zero ads, EXIF stripped (`sharp`), raw buffers discarded right after extraction, opaque non-PII `PILOT_INVITE_CODES` (no ID documents collected), de-identified Lane B templates. | `VERIFIED` (technical) / `PENDING REVIEW` — Confirm Gemini processing satisfies minimization for user-uploaded notices. |
| **§8(2) (Data Processors)** | Data Fiduciary responsible for Data Processors; valid contract required | Google Gemini API processes submitted text/media; Render (current test host) / Google Cloud Run (target prod host) handles HTTPS transit & runtime. | `BLOCKED` / `PENDING REVIEW` — **HIGH PRIORITY:** Review Google Gemini Paid API / Cloud DPA & hosting DPA; confirm zero training/human-review retention terms. |
| **§8(5) (Reasonable Security Safeguards)** | Technical & organizational measures to prevent personal data breach | Trusted-proxy HTTPS/HSTS, `HttpOnly; SameSite=Strict; Secure` cookies, cross-session `403`, full-origin CSRF check (no `X-Forwarded-Host`), minimal `/api/health`, `Cache-Control: no-store`, strict CSP, tamper-proof rate limits, magic-byte validation, EXIF stripping, zero-PII logs (`SAHAAY_ANALYZE_FAILURE`), `npm audit` = 0. | `VERIFIED` (internal controls; NOT a pentest) / `PENDING REVIEW` — Reconcile DPDP Rule 6 1-year security-log retention vs. zero-PII minimal logging. |
| **§8(6) & Rule 7 (Breach Notification)** | Intimation to DPBI and affected Data Principals upon personal data breach | Operational plan documented in [INCIDENT_RESPONSE_PLAN.md](./INCIDENT_RESPONSE_PLAN.md). | `PROPOSED` / `PENDING REVIEW` — Confirm notification workflow when SAHAAY stores zero user contact details, plus CERT-In 6-hour overlap. |
| **§8(7) & §12 (Erasure & Retention)** | Erase personal data upon withdrawal or when purpose is no longer served | Automatic 30-min inactivity TTL + empty-session failure rollback + instant `DELETE /api/session` + immediate raw-buffer discard ([DATA_RETENTION_AND_DELETION.md](./DATA_RETENTION_AND_DELETION.md)). | `VERIFIED` (technical) / `PENDING REVIEW` — Confirm ephemeral RAM + instant erasure satisfies §8(7) and §12(3). |
| **§9 & Rule 10 (Children's Personal Data — `<18`)** | Verifiable parental consent required before processing minors' personal data | Server enforces `adultConfirmed: true` (`400` if false) and Stage 2A pilot excludes `<18` & minors' documents without collecting identity documents. | `BLOCKED` / `PENDING REVIEW` — **CRITICAL:** An unauthenticated checkbox is **NOT** verifiable age gating/parental consent; adult civic documents (ration cards, scholarships) often include minor dependents' data. |
| **§10 (Significant Data Fiduciary)** | Additional obligations (DPO, DPIA, independent audit) if notified | Not currently notified as SDF; healthcare/civic records carry elevated sensitivity at scale. | `PENDING REVIEW` — Advise on proactive DPIA and SDF threshold risk. |
| **§13 (Grievance Redressal)** | Readily available Grievance Officer / contact with response SLA | Strict non-placeholder `validateGrievanceContact()` + fail-closed startup guard (`validatePilotStartupConfig`) when `PILOT_MODE=true`; displayed in `PrivacySettingsView`. | `VERIFIED` (fail-closed guard) / `BLOCKED` (named India-resident Grievance Officer not appointed). |
| **§16 (Cross-Border Data Transfers)** | Permitted except to Central Government-restricted countries | Gemini API & hosting region depend on operator config (`asia-south1` Mumbai planned on Cloud Run; current Render test host is outside India). | `BLOCKED` / `PENDING REVIEW` — Confirm regional residency requirements. |

---

## 3. Specific Questions Packaged for Legal Counsel Sign-Off

1. **Minors & Unauthenticated 18+ Gate (`§9`):** Is supervised offline adult onboarding + `adultConfirmed: true` + `pilotConsentConfirmed: true` legally acceptable for a **Stage 2A synthetic/pre-screened pilot**, and what mechanism is required for **Level 3 public launch**?
2. **Minors' / Third-Party PII Inside Adult Civic Documents:** What consent/redaction rules apply if an adult uploads a household ration card or student scholarship notice naming children or relatives?
3. **Consent Proof Without a Database (`§6(10)`):** Does an ephemeral zero-account service need anonymized/hashed consent timestamps?
4. **Rule 6 Log Retention vs. Zero-PII Logging:** How should SAHAAY reconcile DPDP Rules 2025 Rule 6 (1-year security log retention) with minimal-PII logging?
5. **Google Gemini API Processor Contract (`§8(2)` & `§16`):** Confirm exact Vertex AI / Gemini Paid API DPA terms required before real-citizen data processing.
6. **Healthcare / Medical Device Boundary:** Confirm whether SAHAAY's non-diagnostic disclaimers + 3-section layout stay clearly outside CDSCO Medical Device Rules, 2017 (for Stage 2B / Level 3).

---

## 4. Legal Sign-Off Record (`PENDING REVIEW`)
- **External Legal Counsel / Firm:** `[PENDING — NOT YET APPOINTED]`
- **Bar Council Enrollment:** `[PENDING]`
- **Scope:** `[ ] Level 2 Controlled Pilot   [ ] Level 3 Public Production`
- **Decision:** `[ ] CLEARED   [ ] CLEARED WITH CONDITIONS   [ ] BLOCKED`
- **Signature & Date:** `[UNSIGNED — PENDING INDEPENDENT LEGAL OPINION]`
