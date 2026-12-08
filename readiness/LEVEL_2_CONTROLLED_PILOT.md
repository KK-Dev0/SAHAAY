# SAHAAY — Level 2: Controlled Pilot Readiness Package

> **Classification:** **`PENDING REVIEW` / `BLOCKED`** (Engineering safeguards implemented & tested; **Pilot Mode remains DISABLED by default**; zero participants recruited or enrolled; external approvals and operator configuration remain pending.)
> **Proposed Scope (Stage 2A):** Bounded, supervised, adult-only (`18+`), invited-only (`<= 10` concurrent sessions, `15–30` total participants, proposed 2-week duration) **English-language (`en-IN`) civic & administrative notices only**. Healthcare, emergency/disaster response, clinical advice, financial decisions, legal determinations, and unreviewed Hindi/Bengali content are excluded from Stage 2A.

---

## 1. Controlled Pilot Gate Summary

A Controlled Pilot may begin **only** when every mandatory gate below has verified evidence and genuine human sign-off.

| Gate ID | Requirement | Artifact | Classification |
|---|---|---|---|
| `GATE-L2-01` | Pilot Protocol & Stopping Conditions approved by Pilot Sponsor | [PILOT_PROTOCOL.md](./PILOT_PROTOCOL.md) | `PROPOSED` / `PENDING REVIEW` |
| `GATE-L2-02` | Informed Consent & Participant Info approved (EN; HI/BN only for later stages) | [PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md](./PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md) | `PENDING REVIEW` (DPDP legal + sponsor) |
| `GATE-L2-03` | Fail-closed pilot startup, invite-code gate, atomic session cap (`<= 10`), and Stage 2A English-civic server scope | `src/server/config/env.ts`, `src/server/index.ts`, `src/server/app.ts`, `src/server/services/sessionStore.ts` | `VERIFIED` (code & tests) / `BLOCKED` (operator config not yet set; remains OFF) |
| `GATE-L2-04` | Real monitored `GRIEVANCE_CONTACT` & opaque `PILOT_INVITE_CODES` configured (server fails closed at startup if missing/placeholder) | `src/server/config/env.ts`, `src/server/index.ts` | `BLOCKED` (requires named Grievance Officer & sponsor-issued codes) |
| `GATE-L2-05` | Clinical review completed (mandatory before Stage 2B Healthcare; **excluded** from Stage 2A) | [CLINICAL_REVIEW_PACKET.md](./CLINICAL_REVIEW_PACKET.md) | `PENDING REVIEW` |
| `GATE-L2-06` | Disaster-safety review completed (mandatory before Stage 2C tabletop drills; **excluded** from Stage 2A) | [DISASTER_SAFETY_REVIEW_PACKET.md](./DISASTER_SAFETY_REVIEW_PACKET.md) | `PENDING REVIEW` |
| `GATE-L2-07` | Native Hindi & Bengali review completed (mandatory before HI/BN stages; **excluded** from Stage 2A) | [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md) | `PENDING REVIEW` |
| `GATE-L2-08` | Privacy inventory, retention/erasure controls & Incident Response Plan with named contacts | [PRIVACY_DATA_INVENTORY.md](./PRIVACY_DATA_INVENTORY.md), [DATA_RETENTION_AND_DELETION.md](./DATA_RETENTION_AND_DELETION.md), [INCIDENT_RESPONSE_PLAN.md](./INCIDENT_RESPONSE_PLAN.md) | `VERIFIED` (technical controls) / `BLOCKED` (named IR owners & DPDP legal opinion) |
| `GATE-L2-09` | Manual human assistive-technology walkthrough (NVDA/Windows + TalkBack/VoiceOver for EN Stage 2A) | [ACCESSIBILITY_MANUAL_AUDIT.md](./ACCESSIBILITY_MANUAL_AUDIT.md) | `NOT TESTED` (human AT) / `PENDING REVIEW` |
| `GATE-L2-10` | Operator Runbook, RACI owners, paid non-sleeping host, and Paid Gemini DPA verified | [PILOT_OPERATIONS_RUNBOOK.md](./PILOT_OPERATIONS_RUNBOOK.md), [OPERATIONAL_RACI.md](./OPERATIONAL_RACI.md) | `BLOCKED` (org ownership, hosting & billing approval) |
| `GATE-L2-11` | Pilot success/safety KPI tracker initialized (unpopulated) | [PILOT_METRICS_AND_RESULTS.md](./PILOT_METRICS_AND_RESULTS.md) | `PROPOSED` (template ready; 0 sessions run) |

---

## 2. Technically Enforced vs. Proposed Pilot Controls

### A. Server-Enforced Controls When `PILOT_MODE=true` (`VERIFIED` in automated tests; `PILOT_MODE=false` by default)
1. **Fail-Closed Startup (`src/server/config/env.ts`, `src/server/index.ts`):** Refuses to start (`STARTUP_FAIL_CLOSED`) if `GRIEVANCE_CONTACT` is blank, malformed, synthetic, or uses a placeholder/RFC 2606 domain; if `PILOT_INVITE_CODES` has no code `>= 8` characters; or if `PILOT_MAX_CONCURRENT_SESSIONS` is outside `1..10`.
2. **Invited-Participant Gate (`src/server/app.ts`, `src/server/services/sessionStore.ts`):** Requires a valid constant-time-verified `X-Pilot-Invite-Code` (or `pilotInviteCode`) to open a pilot session (including `POST /api/demos/replay/civic`) without collecting identity documents or participant PII. Enforces per-IP invite brute-force lockout (`5` failures / 15 min -> `429`), optional single-use invite redemption (`PILOT_SINGLE_USE_INVITES=true` with rollback on failed/rejected requests), single replay-to-live session promotion, and `pilotAuthorized` checks on every case route (`GET`, `PATCH`, `tools/execute`, `verify`).
3. **Explicit Adult Self-Attestation & Pilot Consent (`src/server/app.ts`, `src/client/components/CaseViews.tsx`):** Requires both `adultConfirmed: true` (explicitly labeled as self-attestation, not physical age verification) and `pilotConsentConfirmed: true` on `POST /api/cases/analyze`.
4. **Stage 2A English Civic-Only Scope Enforcement (`src/server/app.ts`, `src/client/App.tsx`):**
   - Rejects `hi-IN`/`bn-IN` and Indic-script submissions (`400`).
   - Rejects pre-LLM and post-LLM `HEALTH`, `EMERGENCY`, `SELF_HARM`, and `FINANCIAL_OR_LEGAL` submissions (`403`) across both `POST /api/cases/analyze` **and** incremental `PATCH /api/cases/:caseId/{facts,contradictions,clarifications}` updates (without mutating the stored case), surfacing verified static helplines (`112` / `14416`) if crisis/emergency triggers.
   - Disables `healthcareModuleEnabled` and `emergencyModuleEnabled` in `/api/capabilities`, hides excluded suggestion chips and non-English languages in the Start UI, blocks `PATCH /api/cases/:id/location` (`403`), blocks `open_phone_link` in `tools/execute` (`403`), and blocks `healthcare`/`emergency` replay demos (`403`).
5. **Atomic Capacity & Replay Isolation (`src/server/services/sessionStore.ts`):**
   - Synchronously reserves live slots before async extraction so concurrent races cannot exceed the cap; returns `503` without evicting active users; rolls back empty sessions on every failure/timeout/abort path.
   - Isolates `POST /api/demos/replay/:demoId` into a separate `replaySessions` pool so replay traffic **never** consumes real pilot capacity (and requires an authorized invite/session when `PILOT_MODE=true`).
6. **Strict Full-Origin CSRF, Minimal `/api/health`, & Tamper-Proof Rate Limits:**
   - Validates scheme + hostname + effective port strictly against `Host` and binds `Host` to `PUBLIC_ORIGIN` when configured (never trusting `X-Forwarded-Host`), requires `Origin` (or non-browser `API_CLIENT_TOKEN` Bearer token with zero browser Fetch Metadata / `Cookie` headers) in production/pilot mode, disables loopback exceptions in production, prevents bucket-flood rate-limit counter resets, and restricts `GET /api/health` to `{ ok: true, status: "healthy" }`.

### B. Proposed / Organizational Controls (`PROPOSED` / `BLOCKED` — Cannot Be Enforced Solely in Code)
- **Physical age verification (`18+`) without ID collection:** Self-attestation checkboxes do not legally verify age; enforced during Level 2 only via supervised offline adult onboarding (`BLOCKED` pending DPDP legal review).
- **Zero minors' / third-party PII inside civic uploads:** Adult civic notices (ration cards, scholarship forms) frequently list minor dependents; facilitators must restrict Stage 2A to synthetic or pre-de-identified documents until legal clearance.
- **Shared-office NAT rate limits:** Default `MAX_REQUESTS_PER_MINUTE=30` per IP may throttle 10 facilitated participants behind one office Wi-Fi NAT; operators must adjust or stagger cohorts carefully without disabling DoS protection.
- **Two-week supervised schedule & human crisis escalation:** Requires appointed human facilitators and monitored `GRIEVANCE_CONTACT`.

---

## 3. Proposed Phased Pilot Rollout (`PROPOSED` — Not Approved)

1. **Stage 2A (English Civic-Only Controlled Pilot — Fastest Safe Path):**
   - Strictly `en-IN` non-urgent civic/administrative notices (starting with synthetic fixtures), `15–30` invited adult participants (`<= 10` concurrent), proposed 2-week duration with Day-7 interim safety review.
   - **API & Hosting Reality:** Free Tier Gemini (`5 RPM`) and Render Free Tier (15-minute sleep wiping RAM sessions) are unsuitable for live cohorts. Moving to a Paid Gemini API tier removes the Free Tier `5 RPM` ceiling and unlocks Paid API / Cloud DPA terms, **but does NOT eliminate upstream `503 UNAVAILABLE` spikes or provider outages**; transient-retry handling, draft preservation, monitoring, and Replay fallback remain mandatory.
2. **Stage 2B (Healthcare Navigation & Hindi/Bengali):** `BLOCKED` until qualified Indian physician approves [CLINICAL_REVIEW_PACKET.md](./CLINICAL_REVIEW_PACKET.md) and native reviewers approve [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md).
3. **Stage 2C (Non-Live Emergency/Disaster Tabletop Drills Only):** `BLOCKED` until disaster specialist approves [DISASTER_SAFETY_REVIEW_PACKET.md](./DISASTER_SAFETY_REVIEW_PACKET.md). Never rely on SAHAAY during active emergencies.
