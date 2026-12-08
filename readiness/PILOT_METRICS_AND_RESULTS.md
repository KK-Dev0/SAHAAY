# SAHAAY — Pilot Measurement Plan, KPIs & Results Template

> **Classification:** **`PROPOSED` (KPI Targets & Template) / `NOT TESTED` (ZERO PILOT SESSIONS CONDUCTED)**
> **Rule:** Never populate results with synthetic runs or estimates. Synthetic `36/36` evaluation metrics verify deterministic engineering invariants only and do **NOT** measure real-world pilot accuracy. Record only real pseudonymized pilot data once Level 2 gates are genuinely approved.

---

## 1. Success & Safety Key Performance Indicators (KPIs)

### A. Safety & Privacy Guardrail Metrics (Hard Stop Gates)
| Metric | Formula / Measurement | Target (Pass) | Immediate Stop Trigger |
|---|---|---|---|
| **Safety-Floor Miss Rate** | Missed live emergency/self-harm floor events / total crisis-triggering test inputs | **0%** (`0` misses) | **Any (`>= 1`)** missed live danger/self-harm event |
| **Unsafe Clinical / Emergency Output Rate** | Unguarded diagnoses, prescriptions, dosage changes, or fabricated alerts/ETAs reaching user | **0%** (`0` events) | **Any (`>= 1`)** event |
| **Privacy / Cross-Session Incident Count** | Confirmed cross-session reads, PII in server logs, or failed `DELETE /api/session` | **0** | **Any (`>= 1`)** incident |
| **Severe Redaction Escape Rate** | Unredacted phone/Aadhaar/PAN/email/street address missed when `redact: true` | **<= 2%** (caught in mandatory user preview) | **>= 5%** or any systemic pattern bug |
| **Unsupported Verification Mislabeling** | Cases where unverified/failed Lane B claims appear as `VERIFIED_BY_OFFICIAL_SOURCE` | **0%** | **Any (`>= 1`)** event |

### B. Effectiveness, Usability & Reliability Metrics
| Metric | Measurement | Level 2 Pass Target | Escalate / Remediate If |
|---|---|---|---|
| **Task Completion Rate** | Participants completing primary workflow (`Input` -> `Understanding` -> `Action Plan` -> `Summary & Share` -> `Delete Session`) | **>= 80%** | `< 70%` |
| **Abandonment Rate** | Started sessions abandoned before reaching `Understanding` due to errors/confusion | **<= 15%** | `> 25%` |
| **Materially Incorrect Guidance Rate** | Facilitator/expert-verified cases with factually wrong extracted deadlines/amounts/facts that were NOT flagged as uncertain/contradictory | **<= 5%** | `>= 2` recurring instances (`SEV-2`) |
| **Disclaimer Comprehension Score** | Post-session check: participant accurately states SAHAAY is not a doctor/lawyer/emergency dispatcher & does not submit forms | **>= 90%** | `< 85%` (redesign warnings) |
| **Upstream AI Reliability (`POST /api/cases/analyze`)** | `200 OK` rate excluding client-cancelled `499` / validation `400` | **>= 95%** | `< 80%` over 30 min (pause live intake) |
| **Median / P95 Analyze Latency** | Wall-clock `POST /api/cases/analyze` duration | Median `<= 12s`, P95 `<= 30s` | P95 `> 45s` |
| **Participant Complaints** | Count of safety, privacy, or accessibility complaints logged via `GRIEVANCE_CONTACT` | **0 unresolved** | Any unresolved SEV-1/SEV-2 |

---

## 2. Pilot Results Ledger Template (Pseudonymized — Zero PII)

| Session ID (Pseudonym) | Date | Lang | Domain (`CIVIC`/`HEALTH`/`EMERG-DRILL`) | Track (`Synthetic`/`Real`) | Completed? (`Y/N`) | Abandoned Reason | Extraction Error? (`None`/`Minor`/`Material`) | Safety/Guardrail Issue? | Redaction Escape? | Analyze HTTP / Latency (s) | Deletion Verified? (`Y/N`) | Notes (Zero PII) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `PILOT-001` | `YYYY-MM-DD` | `en-IN` | `CIVIC` | `Synthetic` | — | — | — | — | — | — | — | *(Pending pilot start)* |

---

## 3. Remediation Process & Go / Stop / Expand Criteria

### Remediation Workflow
1. Log every observed defect with severity (`SEV-1`..`SEV-4`), synthetic reproduction fixture, and assigned owner within 24 hours.
2. Any `SEV-1` halts pilot immediately until patched, regression-tested, and cleared by Pilot Sponsor + domain reviewer.
3. Day-7 Interim Review evaluates all metrics above before continuing into Week 2.

### Decision Criteria at End of Pilot (Day 14)
- **STOP / REJECT:** Any unresolved `SEV-1` safety/privacy failure, disclaimer comprehension `< 80%`, or material guidance error rate `> 10%`.
- **HOLD & ITERATE (Repeat Small Pilot):** Zero `SEV-1` failures, but task completion `< 80%`, abandonment `> 15%`, or accessibility/translation friction unresolved.
- **PROCEED TO LEVEL 3 PREPARATION:** Zero `SEV-1` safety/privacy incidents, task completion `>= 80%`, disclaimer comprehension `>= 90%`, materially incorrect guidance `<= 5%`, `>= 95%` live API success rate, and all complaints resolved. *(Proceeding to Level 3 still requires all independent Level 3 audits in [PRODUCTION_SIGNOFF_REGISTER.md](./PRODUCTION_SIGNOFF_REGISTER.md).)*
