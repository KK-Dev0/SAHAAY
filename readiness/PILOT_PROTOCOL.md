# SAHAAY — Controlled Pilot Protocol (Level 2)

> **Classification:** **`PROPOSED` / `PENDING REVIEW`** — **Pilot Mode is DISABLED by default; zero participants have been recruited, contacted, or enrolled.**
> **Honesty Boundary:** Proposed thresholds, durations, and eligibility policies below represent a governance draft awaiting Pilot Sponsor and DPDP legal approval — not an approved or active study.

---

## 1. Pilot Objectives (`PROPOSED`)
1. Validate end-to-end usability, comprehension, and trust calibration of SAHAAY's structured case organization (`Understanding`, `Action Plan`, `Summary & Share`, `Privacy & Settings`) on narrowly scoped **English-language (`en-IN`) civic and administrative notices** (`Stage 2A`).
2. Measure real-world rates of factual extraction discrepancies, missed contradictions, redaction escapes, and user misunderstandings of AI boundaries (especially unverified-rule disclaimers).
3. Observe live operational stability under bounded cohort traffic (latency, upstream Gemini `503`/`429` telemetry via `SAHAAY_ANALYZE_FAILURE`, session expiry UX, and instant erasure).
4. Execute real-device assistive-technology walkthroughs alongside supervised sessions.

---

## 2. Proposed Cohort Size, Duration & Enforcement Distinction

| Parameter | Proposed Stage 2A Setting | Technical vs. Organizational Enforcement | Classification |
|---|---|---|---|
| **Total enrolled participants** | **15 to 30 adults** (max 30 across pilot) | Offline invite-only ledger + opaque `PILOT_INVITE_CODES` (zero participant accounts/IDs stored in app) | `PROPOSED` (cohort cap) / `VERIFIED` (invite-code server gate) |
| **Max concurrent sessions** | **10 concurrent live sessions** (`PILOT_MAX_CONCURRENT_SESSIONS=10`) | Server-enforced atomically via `PILOT_MODE=true` (`SessionStore`, non-evicting `503`, replay traffic isolated in separate pool, empty sessions rolled back on failure) | `VERIFIED` (code & tests) / `BLOCKED` (not enabled) |
| **Allowed domain & language** | **English (`en-IN`) civic & administrative notices only** | Server rejects `hi-IN`/`bn-IN`, Indic script text, healthcare, emergency, self-harm, and financial/legal determinations pre-LLM and post-LLM; disables healthcare/emergency modules in `/api/capabilities` | `VERIFIED` (code & tests) / `PROPOSED` (organizational scope) |
| **Per-IP / per-session rate limit** | `MAX_REQUESTS_PER_MINUTE=30` | Server-enforced bounded sliding window (`429`, tamper-proof against eviction resets). *(Note: supervised cohorts sharing one office NAT IP should stagger submissions or tune per-IP threshold carefully.)* | `VERIFIED` (code) / `PROPOSED` (cohort tuning) |
| **Session RAM ceiling & TTL** | `MAX_TOTAL_RAM_MB=128`, `SESSION_TTL_MINUTES=30` | Server-enforced (`503` / `404` + periodic sweep) | `VERIFIED` |
| **Pilot duration** | **2 weeks (14 calendar days)** with Day-7 interim safety review | Pilot Sponsor / Operator schedule (organizational, not code-enforced) | `PROPOSED` |
| **Supervision model** | Facilitated/supervised adult sessions with monitored `GRIEVANCE_CONTACT` | Human facilitators + fail-closed startup validation of `GRIEVANCE_CONTACT` | `VERIFIED` (fail-closed guard) / `BLOCKED` (human staffing) |

---

## 3. Methodology (`PROPOSED`)
1. **Pre-Session Briefing (5 min):** Facilitator explains SAHAAY's scope, AI limitations, external Google Gemini API processing, and right to stop or delete session data anytime. Participant reviews and signs informed consent ([PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md](./PILOT_CONSENT_AND_PARTICIPANT_INFORMATION.md)).
2. **Task Execution (15–25 min):**
   - **Track A (Synthetic / Simulated Civic Cases — Mandatory First Step):** Every participant completes structured tasks using synthetic English civic fixtures or `civic` Replay Mode without exposing personal data.
   - **Track B (Pre-Screened Non-Urgent Civic Notices — Optional, Only After DPDP Legal Clearance):** Participants who explicitly confirm `18+` and pilot consent may test non-urgent personal civic notices **only after facilitator confirms the document contains zero minors' (`<18`) or non-consenting third-party personal data** (e.g., excluding family ration cards listing children or unredacted household IDs).
3. **Structured Debrief & Safety Audit (10 min):** Facilitator records completion, friction, disclaimer comprehension, extraction errors, and redaction escapes in [PILOT_METRICS_AND_RESULTS.md](./PILOT_METRICS_AND_RESULTS.md) (**zero** raw PII).

---

## 4. Eligibility, Inclusion & Exclusion Criteria (`PROPOSED`)

### Inclusion Criteria
- Age **18 years or older** (confirmed during supervised offline onboarding without collecting unnecessary government ID copies, plus `adultConfirmed: true` and `pilotConsentConfirmed: true` on every submit).
- Invited participant holding a sponsor-issued opaque pilot invitation code (`X-Pilot-Invite-Code`).
- English (`en-IN`) working language for Stage 2A (`hi-IN`/`bn-IN` remain excluded until native review sign-off).

### Mandatory Exclusions (Stage 2A)
- **Minors (`< 18 years`) and documents containing minors' personal data** (DPDP Act §9 requires verifiable parental consent; an unauthenticated checkbox does not verify age).
- **Healthcare records, lab reports, prescriptions, clinical advice, active emergencies, disaster response, and mental-health / self-harm crises** (server-excluded in `PILOT_MODE=true`; any crisis disclosure immediately provides `14416` / `112` and human facilitator escalation).
- **Financial investment decisions, binding legal determinations, and third-party documents without informed consent.**
- **Vulnerable adults unable to provide independent informed consent.**

---

## 5. Prohibited Use Cases & Immediate Escalation Triggers (`PROPOSED`)

| Trigger | Immediate Action |
|---|---|
| Participant discloses live self-harm or immediate physical/medical danger | Pause pilot session immediately; direct to `14416` (Tele-MANAS) / `112` (India Emergency) / on-site assistance; notify Pilot Lead |
| Excluded healthcare/emergency workflow bypasses Stage 2A server guardrails, or harmful diagnosis/fabricated alert occurs | Log **SEV-1 Safety Defect**; suspend pilot immediately |
| Cross-session exposure, PII in server logs, or `DELETE /api/session` failure | Log **SEV-1 Privacy Incident**; halt pilot immediately and execute [INCIDENT_RESPONSE_PLAN.md](./INCIDENT_RESPONSE_PLAN.md) |
| Upstream Gemini failure rate (`503`/`429`/`502`) exceeds **20%** over 30 minutes | Switch exercises to synthetic Replay Mode / pause live intake until provider recovers |

---

## 6. Stopping Conditions (`PROPOSED` — Mandatory Pilot Pause / Termination)
1. Any `SEV-1` safety, privacy, or security incident.
2. `>= 2` confirmed instances of materially misleading civic guidance (`SEV-2`).
3. Severe accessibility barrier blocking keyboard/AT users from safety banners, consent controls, or `DELETE /api/session`.
4. Unmonitored `GRIEVANCE_CONTACT` channel for `> 24` hours.

---

## 7. Recruitment & Non-Enrollment Notice
- **Current Status:** **`PROPOSED` — Zero participants recruited, contacted, or enrolled; `PILOT_MODE=false`.**
