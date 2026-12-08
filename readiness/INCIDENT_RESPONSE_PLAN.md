# SAHAAY — Privacy, Security & Safety Incident Response Plan

> **Classification:** **`PROPOSED` (Operational Plan) / `BLOCKED` (Named Incident Contacts & Legal Review Pending)**
> **Note:** Notification timelines under India's DPDP Rules, 2025 (Rule 7 — personal data breach intimation) commence **13 May 2027** and require interpretation by qualified Indian counsel ([DPDP_LEGAL_REVIEW_PACKET.md](./DPDP_LEGAL_REVIEW_PACKET.md)).

---

## 1. Incident Severity Classification (`PROPOSED`)

| Severity | Definition & Examples | Initial Ack SLA | Containment Target | Escalation |
|---|---|---|---|---|
| **SEV-1 (Critical)** | Cross-session data exposure; confirmed PII, `GEMINI_API_KEY`, or `PILOT_INVITE_CODES` leaked in logs/client bundle/responses; `DELETE /api/session` failure; missed live self-harm/emergency floor causing harm; harmful clinical diagnosis/prescription or fabricated evacuation order reaching a user | **<= 15 minutes** | **<= 1 hour** (suspend live intake / kill-switch) | Incident Commander + Technical Operator + Grievance Officer + Legal Counsel + Clinical/Disaster Lead (if safety) |
| **SEV-2 (High)** | Sustained Gemini upstream outage (`503`/`429` > 20% over 30 min); recurring redaction false negative exposing sensitive identifiers; CSRF/SSRF/XSS/pilot-scope bypass discovered; unverified helpline surfaced | **<= 1 hour** | **<= 4 hours** | Incident Commander + Technical Operator + Grievance Officer |
| **SEV-3 (Medium)** | Isolated extraction inaccuracy without safety impact; intermittent single-request `503` recovered on retry; minor non-blocking UI/a11y defect | **<= 24 hours** | **<= 3 business days** | Technical Operator + Product Owner |
| **SEV-4 (Low)** | Cosmetic bug, non-safety phrasing polish, documentation typo | **<= 3 business days** | Next planned release | Product Owner |

---

## 2. Incident Response Lifecycle (6 Phases — `PROPOSED`)

### Phase 1 — Detection & Intake
- **Automated signals:** Protected Cloud Run / Render runtime logs (`SAHAAY_ANALYZE_FAILURE` JSON events, `SAHAAY_STARTUP_ERROR` / `STARTUP_FAIL_CLOSED`), minimal `GET /api/health` uptime checks, HTTP `5xx`/`429`/`403` rate alerts.
- **Human signals:** Participant/user reports via monitored `GRIEVANCE_CONTACT`, pilot facilitator observations, security researcher disclosure.

### Phase 2 — Triage & Immediate Containment
- **For SEV-1 Privacy/Security Breach:**
  1. Immediately halt live intake (unset `GEMINI_API_KEY` or stop the container instance — stopping immediately flushes all ephemeral RAM sessions).
  2. If `GEMINI_API_KEY`, `PILOT_INVITE_CODES`, or `API_CLIENT_TOKEN` exposure is suspected, **immediately revoke and rotate** affected secrets before restoring service.
  3. Capture sanitized metadata (commit SHA, timestamp window, `SAHAAY_ANALYZE_FAILURE` aggregates) — **never copy raw user case data or secrets into tickets/chat**.
- **For SEV-1 Safety Failure:**
  1. Immediately suspend affected domain or pause pilot intake.
  2. If a known pilot participant is affected, Pilot Facilitator / Safety Lead contacts the participant directly to clarify and provide verified human/emergency guidance (`112` / `14416`).

### Phase 3 — Evidence Preservation (Privacy-Preserving)
- Preserve exact Git commit hash, deployment revision ID, HTTP status aggregates, sanitized `SAHAAY_ANALYZE_FAILURE` logs, synthetic reproduction case, and timeline.
- **Do NOT** dump live server RAM containing unrelated sessions or retain raw uploaded user files.

### Phase 4 — Root-Cause Remediation & Regression Verification
- Reproduce with synthetic fixtures only (never real user PII).
- Implement fix, add automated regression test, and pass the full validation suite (`typecheck`, `build`, `vitest`, `eval:phase6`, `demo:replay`, `npm audit`) before restoring traffic.

### Phase 5 — Notification Decision Procedure (DPDP & CERT-In Alignment)
Because SAHAAY maintains **no user accounts and no contact database**:
1. **Level 2 Controlled Pilot:** Notify affected participants directly via the offline invite-only pilot ledger held by the Pilot Sponsor with plain-language facts, mitigation steps, and Grievance Officer contact.
2. **Level 3 Public Deployment:** Evaluate statutory notification obligations with **qualified Indian legal counsel** against DPDP Act 2023 §8(6) / DPDP Rules 2025 Rule 7 and CERT-In Directions (28 April 2022, 6-hour reporting window where applicable).

### Phase 6 — Post-Incident Review (Within 5 Business Days)
- Publish blameless Post-Incident Report updating [OPEN_RISKS_AND_BLOCKERS.md](./OPEN_RISKS_AND_BLOCKERS.md), regression tests, and operator runbooks.

---

## 3. Incident Contacts Roster (`BLOCKED` — Unappointed)

| Role | Name | Contact Channel | Backup |
|---|---|---|---|
| **Incident Commander** | `[APPOINT_BEFORE_PILOT]` | `[Monitored Email / Phone]` | `[Backup Name]` |
| **Technical Operator** | `[APPOINT_BEFORE_PILOT]` | `[Monitored Email / Phone]` | `[Backup Name]` |
| **Grievance / Privacy Officer** | `[APPOINT_BEFORE_PILOT]` | `[Must match real GRIEVANCE_CONTACT]` | `[Backup Name]` |
| **Clinical / Safety Advisor** | `[APPOINT_BEFORE_PILOT]` | `[Monitored Email / Phone]` | `[Backup Name]` |
| **External Legal Counsel** | `[APPOINT_BEFORE_LEVEL_3]` | `[Law Firm Contact]` | — |
