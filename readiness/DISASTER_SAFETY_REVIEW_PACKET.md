# SAHAAY — Disaster-Response & Emergency Safety Review Packet

> **Classification:** **`PENDING REVIEW` / `BLOCKED` (NO DISASTER-RESPONSE CERTIFICATION OR SPECIALIST APPROVAL GRANTED)**
> **Stage 2A Scope Note:** Emergency/disaster workflows and `/api/cases/:caseId/location` are **server-excluded** when `PILOT_MODE=true` (`Stage 2A` English civic-only pilot), while emergency/crisis inputs immediately receive verified static `112` / `14416` guidance without running emergency planning. Formal specialist review is mandatory before Stage 2C tabletop drills or Level 3 public launch.

---

## 1. Emergency Architecture & Guardrail Inventory

| Control | Source File | Implemented Behaviour |
|---|---|---|
| **Static 6-Scenario Guidance Library** | [src/shared/emergencyGuidance.ts](../src/shared/emergencyGuidance.ts) | Covers `flood`, `fire`, `earthquake`, `cyclone`, `road_accident`, `medical_emergency` across `en-IN` (`REVIEWED_BASELINE`), `hi-IN` (`AGENT_DRAFT`), and `bn-IN` (`AGENT_DRAFT`). |
| **Deterministic Disaster Triage** | [src/shared/triage.ts](../src/shared/triage.ts) | Matches live user text/voice (`dis-en`, `dis-hi`, `dis-bn`) -> `POTENTIAL_IMMEDIATE_DANGER` floor (cannot be lowered by LLM). Document-origin disaster mentions cap at `HIGH_PRIORITY` + Patch F confirmation (`rule-doc-confirm-1`). |
| **Fabricated Alert & ETA Sanitizer** | [src/server/services/domainGuardrails.ts](../src/server/services/domainGuardrails.ts) | `sanitizeEmergencyClaims()` strips English, Hindi/Hinglish, and Bengali/Banglish fabricated evacuation orders, live alerts, and responder ETAs (`EVAL-09`, `DEF-03`). |
| **Zero Inferred Location** | [src/server/services/domainGuardrails.ts:252-255](../src/server/services/domainGuardrails.ts#L252-L255), [src/client/components/EmergencyView.tsx](../src/client/components/EmergencyView.tsx) | Keeps `confirmedLocation: null` unless explicitly typed and confirmed by the user via `PATCH /api/cases/:caseId/location`. Image EXIF/GPS metadata is stripped server-side via `sharp` before LLM calls. |
| **Verified Helpline Allowlist (Patch E)** | [src/server/config/helplines.ts](../src/server/config/helplines.ts), [src/server/services/toolRegistry.ts:261-308](../src/server/services/toolRegistry.ts#L261-L308) | Exposes only `status === 'VERIFIED'` entries (`112`, `14416`, `101`, `102`, `108`, `1070`, `1098`, `181`, `1930`; `verifiedOn: 2026-12-05`); excludes `UNVERIFIED_CANDIDATE` (`1078`, `1800-891-4416`); tap-only `tel:` links (never auto-dials); `open_phone_link` blocks unverified numbers with HTTP `403`. |
| **Calm Static UI Presentation** | [src/client/components/EmergencyView.tsx](../src/client/components/EmergencyView.tsx), [src/client/components/SafetyBanner.tsx](../src/client/components/SafetyBanner.tsx) | Explicit banner stating SAHAAY cannot see live official alerts/evacuation orders/ETAs and never auto-dials; static high-contrast safety cards with zero decorative flashing/bouncing. |

---

## 2. Internal Disaster-Safety Risk & Gap Findings

| Finding ID | Severity | Location | Finding / Residual Risk | Current Status | Reviewer Action Needed |
|---|---|---|---|---|---|
| `DIS-01` | **High** | [src/shared/emergencyGuidance.ts](../src/shared/emergencyGuidance.ts) | **EN vs. HI/BN safety-step parity gaps:** Across `earthquake`, `cyclone`, `road_accident`, and `medical_emergency`, HI and BN drafts omit several EN safety steps (e.g., `cyclone` EN warns *"do not step out during a sudden calm ('eye' of storm)"* and *"do not go near coastlines or swollen drains"* — both missing in HI/BN; `earthquake` EN warns about aftershocks & gas leaks — gas leak missing in BN, aftershocks missing in HI/BN; `road_accident` EN warns *"do not give food or liquids to an unconscious or severely injured person"* — missing in HI/BN). | **OPEN** (`AGENT_DRAFT`) | Disaster expert + native HI/BN reviewers to approve complete, parity-aligned HI/BN steps |
| `DIS-02` | **High** | [src/server/config/helplines.ts](../src/server/config/helplines.ts) | **State-dependent helpline variability & unverified NDMA `1078`:** Numbers `101`, `102`, `108`, `1070` vary by Indian state; `1078` (NDMA control room) and `1800-891-4416` remain `UNVERIFIED_CANDIDATE` (`verifiedOn: null`). Helplines verified `2026-12-05` need periodic re-verification before launch. | **OPEN** (safely excluded; requires periodic re-check) | Disaster expert to verify active national/state numbers against current NDMA/MHA/india.gov.in notices |
| `DIS-03` | **High** | [src/server/services/domainGuardrails.ts:26-35](../src/server/services/domainGuardrails.ts#L26-L35) | **Fabricated-alert / false-reassurance bypass risk:** Regex `EMERGENCY_FABRICATION_PATTERNS` catches explicit evacuation-order and responder-ETA phrases, but novel LLM paraphrases (e.g., *"Water levels will recede in 2 hours"*, *"The nearest relief camp is open at ABC School"*, *"IMD has issued a Red Alert for your district"*) could bypass regex sanitization. | **DOCUMENTED LIMITATION** | Expert to evaluate prompt + sanitizer adequacy and recommend additional patterns/guardrails |
| `DIS-04` | **Medium** | [src/shared/emergencyGuidance.ts:86-101](../src/shared/emergencyGuidance.ts#L86-L101) | **Gas leak mapped to `fire` scenario:** Keyword `'gas leak'` triggers `fire` guidance (which advises stairs/covering nose from smoke) rather than a dedicated gas-leak card emphasizing turning off the regulator, opening windows, and **not flipping electrical switches**. | **OPEN** | Expert to decide whether to add a dedicated `gas_leak` step or add explicit no-switch/ventilation bullet to `fire` |
| `DIS-05` | **Medium** | [src/shared/triage.ts:62-87, 141-186, 235-273](../src/shared/triage.ts#L62-L87) | **Hazard coverage gaps:** Common Indian disaster emergencies such as **landslides**, **heatwave/heatstroke**, **lightning**, **snakebite**, and **chemical spills** have no dedicated static guidance card (falling back to generic `medical_emergency` if urgent). | **OPEN** (scope boundary — document or expand) | Expert to confirm whether 6-scenario baseline is sufficient with clear scope disclaimer |
| `DIS-06` | **Medium** | [src/client/components/EmergencyView.tsx:102, 178](../src/client/components/EmergencyView.tsx#L102) | Hardcoded English sub-labels (`"Static Safety Protocol"`, `"Avoid / Do Not:"`, `"(may vary by state)"`) and English `rule-danger-live` notice body in `triage.ts:428-430` appear even when `hi-IN` or `bn-IN` is selected. | **OPEN** (tracked in [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md)) | Expert + native reviewers to validate localized safety labels |
| `DIS-07` | **Low** | [src/shared/emergencyGuidance.ts:258](../src/shared/emergencyGuidance.ts#L258) | Keyword `'accident'` in `road_accident.keywords` is broad (could match `"accidental"` or `"accidentally"` via substring `.includes()` in `detectEmergencyScenarios`). | **OPEN** (minor over-triggering; safe bias toward over-triage) | Expert to confirm whether word-boundary matching is preferable to avoid noisy emergency cards on benign `"accidentally deleted"` civic text |

---

## 3. Disaster-Safety Expert Review Checklist

1. [ ] Are all 6 static EN guidance cards (`flood`, `fire`, `earthquake`, `cyclone`, `road_accident`, `medical_emergency`) aligned with current NDMA / Indian Red Cross / WHO basic civilian safety guidance?
2. [ ] Do the disclaimers prevent users from believing SAHAAY is an official alert feed, rescue dispatcher, or GPS tracker?
3. [ ] Is the manual location confirmation prompt (`confirmedLocation`) clear and safe (reminding users to enter location manually only if safe to share)?
4. [ ] Are the verified helpline chips (`112`, `101`, `102`, `108`, `1070`) accurate and appropriately annotated with state-dependency notes?
5. [ ] Is the `EmergencyView` layout readable and usable under high stress and poor connectivity (zero decorative flashing/bouncing, tap-only `tel:` chips, redacted incident summary copy)?
6. [ ] After remediating `DIS-01`–`DIS-04`, are the guidance and guardrails safe for (a) tabletop pilot drills and (b) public release?

---

## 4. Disaster-Safety Remediation Tracker & Sign-Off (Pending)

| ID | Description | Severity | Status | Target Gate |
|---|---|---|---|---|
| `DIS-01` | EN/HI/BN safety-step parity gaps across 4 scenarios | High | `PENDING REVIEW` | Before HI/BN Emergency Pilot |
| `DIS-02` | Re-verify official `.gov.in` helpline list & resolve `1078` candidate | High | `PENDING REVIEW` | Before Stage 2C & Public Launch |
| `DIS-03` | Novel LLM fabricated alert / relief-camp / weather-alert paraphrases | High | `PENDING REVIEW` | Before Public Launch |
| `DIS-04` | Gas-leak electrical-switch warning inside `fire` guidance | Medium | `PENDING REVIEW` | Before Stage 2C |
| `DIS-05` | Additional Indian hazards (landslide/heatwave/lightning/snakebite) scope check | Medium | `PENDING REVIEW` | Before Public Launch |
| `DIS-06` | Localize `EmergencyView` sub-labels & `rule-danger-live` notice in HI/BN | Medium | `PENDING REVIEW` | Before HI/BN Pilot |
| `DIS-07` | Broad `'accident'` substring match in `detectEmergencyScenarios` | Low | `PENDING REVIEW` | Optional polish |

- **Reviewer Name & Organization (NDMA / SDMA / Emergency Medicine):** `[PENDING — NOT YET APPOINTED]`
- **Decision:** `[ ] APPROVED   [ ] APPROVED WITH CONDITIONS   [ ] REJECTED`
- **Signature & Date:** `[UNSIGNED — PENDING INDEPENDENT REVIEW]`
