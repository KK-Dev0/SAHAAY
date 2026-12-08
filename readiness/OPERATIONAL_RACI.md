# SAHAAY — Operational Ownership & RACI Matrix

> **Classification:** **`PROPOSED` (RACI Template) / `BLOCKED` (Named Human Owners NOT Appointed)**
> **Rule:** Explicit `[APPOINT_BEFORE_PILOT]` / `[APPOINT_BEFORE_LEVEL_3]` placeholders are preserved below so no workflow depends on an imaginary, unappointed, or unmonitored owner. **No role in this table has been appointed yet.**

---

## 1. Role Roster (`BLOCKED` — To Be Populated Before Gate Clearance)

| Role | Target Appointee | Mandatory Gate | Monitored Contact | Backup |
|---|---|---|---|---|
| **Product Owner / Pilot Sponsor (`PO`)** | `[APPOINT_BEFORE_PILOT]` | Level 2 & Level 3 | `[Email / Phone]` | `[Backup]` |
| **Technical Operator / SRE (`OPS`)** | `[APPOINT_BEFORE_PILOT]` | Level 2 & Level 3 | `[Email / Phone]` | `[Backup]` |
| **Privacy & Grievance Contact (`PRIV`)** | `[APPOINT_BEFORE_PILOT]` | Level 2 & Level 3 (must populate real `GRIEVANCE_CONTACT`) | `[Real Monitored Email & Phone]` | `[Backup]` |
| **Clinical Safety Reviewer (`CLN`)** | `[APPOINT_BEFORE_HEALTH_PILOT]` | Stage 2B & Level 3 | `[Licensed Indian Physician]` | `[Backup]` |
| **Disaster-Safety Reviewer (`DIS`)** | `[APPOINT_BEFORE_EMERG_PILOT]` | Stage 2C & Level 3 | `[Disaster / EM Specialist]` | `[Backup]` |
| **Independent Security Reviewer (`SEC`)** | `[APPOINT_BEFORE_LEVEL_3]` | Level 3 | `[Third-Party Pentest Firm]` | — |
| **Support / Pilot Facilitator (`SUP`)** | `[APPOINT_BEFORE_PILOT]` | Level 2 & Level 3 | `[Monitored Support Desk]` | `[Backup]` |

*(Plus External Indian Legal Counsel for DPDP review and Independent Native HI/BN & Accessibility Auditors tracked in [PRODUCTION_SIGNOFF_REGISTER.md](./PRODUCTION_SIGNOFF_REGISTER.md).)*

---

## 2. RACI Responsibility Matrix (`PROPOSED`)

*Legend: **R** = Responsible (executes), **A** = Accountable (final approver), **C** = Consulted, **I** = Informed.*

| Operational Activity | `PO` | `OPS` | `PRIV` | `CLN` | `DIS` | `SEC` | `SUP` |
|---|---|---|---|---|---|---|---|
| Pilot protocol approval & cohort go/no-go | **A** | C | C | C | C | I | R |
| Production deployment, env vars, `PILOT_INVITE_CODES` & secret rotation | I | **R/A** | C | I | I | C | I |
| Configuring & monitoring real `GRIEVANCE_CONTACT` | A | R | **R/A** | I | I | I | C |
| Daily `/api/health` & `SAHAAY_ANALYZE_FAILURE` monitoring | I | **R/A** | I | I | I | I | C |
| Responding to participant/user complaints (`<= 24h`) | I | C | **A** | C | C | I | **R** |
| SEV-1 Privacy / Security Incident Containment | A | **R** | **A** | I | I | C | I |
| SEV-1 Clinical / Emergency Safety Suspension | **A** | R | I | **C/A** | **C/A** | I | R |
| Periodic Helpline Re-Verification (`helplines.ts`) | A | R | I | C | **R/A** | I | I |
| Clinical & Healthcare Guardrail Updates | A | R | I | **A** | I | I | I |
| Disaster Guidance & Triage Lexicon Updates | A | R | I | C | **A** | I | I |
| Dependency Security Patching (`npm audit`) & Pentest Remediation | I | **R/A** | C | I | I | **C/A** | I |
| DPDP Erasure / Legal Compliance Verification | A | R | **R/A** | I | I | C | I |
| Pilot Kill-Switch Activation | **A** | **R** | C | C | C | I | C |

---

## 3. Operational Handover & Escalation Procedure (`PROPOSED`)
1. **Before Pilot Start:** Every `[APPOINT_BEFORE_PILOT]` row above must hold a verified human name, contact channel, and acknowledged SLA. Technical Operator verifies server startup succeeds with `PILOT_MODE=true` (fail-closed startup guard enforces non-placeholder `GRIEVANCE_CONTACT` & `PILOT_INVITE_CODES`) and confirms `pilotMode=true, grievanceContactConfigured=true` in protected startup logs (`GET /api/health` intentionally exposes only `{ ok: true, status: "healthy" }`).
2. **Shift / Absence Handover:** Primary `OPS`, `PRIV`, and `SUP` owners must confirm backup coverage in writing before any > 24-hour absence during an active pilot or public launch.
3. **Escalation Chain:** `SUP` (User/Participant intake) -> `OPS` (technical triage) / `PRIV` (privacy/grievance) / `CLN` or `DIS` (domain safety) -> `PO` (pilot pause or service kill-switch within 15 minutes for SEV-1).
