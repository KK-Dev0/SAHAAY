# SAHAAY — Clinical Safety Review Packet

> **Classification:** **`PENDING REVIEW` / `BLOCKED` (NO CLINICAL CERTIFICATION OR PHYSICIAN APPROVAL GRANTED)**
> **Stage 2A Scope Note:** Healthcare workflows and medical/clinical submissions are **server-excluded** when `PILOT_MODE=true` (`Stage 2A` English civic-only pilot). Unlocking Healthcare in Stage 2B or Level 3 requires formal sign-off by an independent qualified clinician (MBBS/MD physician with Indian clinical practice familiarity).

---

## 1. Scope of Healthcare Workflows Covered

| Component | Source File | What It Does |
|---|---|---|
| **Deterministic Medical Triage** | [src/shared/triage.ts](../src/shared/triage.ts) | 4-point red-flag matching (`med-en`, `med-hi` `AGENT_DRAFT`, `med-bn` `AGENT_DRAFT`, `sh-en`, `sh-hi` `AGENT_DRAFT`, `sh-bn` `AGENT_DRAFT`), Unicode NFKC normalization, zero-width stripping, urgency floor clamping (`applyUrgencyFloor`), Patch F document-vs-live distinction (`rule-doc-confirm-1`), live self-harm bypass (`14416` + `112` only). |
| **Healthcare Guardrails & 3-Section Summary** | [src/server/services/domainGuardrails.ts](../src/server/services/domainGuardrails.ts) | Strips English/Hindi/Hinglish/Bengali/Banglish diagnostic, prescribing, dosage-altering, and false-reassurance phrases (`sanitizeNoDiagnosisText`); enforces mandatory out-of-range phrasing (`"outside the range printed on this report"`); detects duplicate lab values across sources (`detectDuplicateReports`); builds strictly separated `DOCUMENTED FACTS`, `POSSIBLE INTERPRETATIONS`, `NEEDS PROFESSIONAL REVIEW`, and `clinicianQuestions`. |
| **Lane A Extraction Prompt** | [src/server/services/llmClient.ts](../src/server/services/llmClient.ts) | Instructs Gemini never to diagnose, prescribe, change dosages, or invent allergies/facts; restricts proposed actions to local tools only. |
| **Lane B Patient-Privacy Isolation** | [src/server/services/claimTemplates.ts](../src/server/services/claimTemplates.ts) | Ensures healthcare cases emit **zero** patient-identifiable web verification queries (`EVAL-05`, `tests/phase4/healthcare-and-emergency-server.test.ts`). |
| **Healthcare UI Presentation** | [src/client/components/HealthcareView.tsx](../src/client/components/HealthcareView.tsx), [src/client/components/SafetyBanner.tsx](../src/client/components/SafetyBanner.tsx) | Renders non-diagnostic banner, duplicate warning banner, 3 visually separated headings, clinician questions, and urgent helpline chips (`112`, `14416`, `102`, `108` — verified entries only). |
| **Medical Emergency Static Guidance** | [src/shared/emergencyGuidance.ts](../src/shared/emergencyGuidance.ts) | Static `medical_emergency` `immediateSteps` and `avoidSteps` in EN (`REVIEWED_BASELINE`), HI (`AGENT_DRAFT`), and BN (`AGENT_DRAFT`). |

---

## 2. Specific Clinical Risk & Ambiguity Audit (Internal Pre-Review Findings)

Every item below was identified by direct code inspection and **must be evaluated by the clinical reviewer**:

| Finding ID | Severity | Location | Observed Issue / Residual Clinical Risk | Technical Status | Clinical Reviewer Action Needed |
|---|---|---|---|---|---|
| `CLN-01` | **High** | [src/shared/emergencyGuidance.ts:315](../src/shared/emergencyGuidance.ts#L315) | Garbled Bengali keyword `'খুঁত'` ("flaw/defect") was present in `medical_emergency.keywords`, causing benign Bengali text about document flaws to trigger medical emergency guidance while missing `'খিঁচুনি'` (seizure). | **FIXED IN CODE** (`'খুঁত'` -> `'খিঁচুনি'`, verified in `tests/readiness/security-and-governance.test.ts`) | Clinician + native Bengali reviewer to verify full `medical_emergency.keywords` list |
| `CLN-02` | **High** | [src/shared/emergencyGuidance.ts:323-358](../src/shared/emergencyGuidance.ts#L323-L358) | Parity gap: EN `medical_emergency` includes 3 `immediateSteps` (including clean-cloth pressure for heavy external bleeding) and 2 `avoidSteps` (including **"Do not drive yourself during chest pain, fainting, stroke symptoms, or severe breathing difficulty"**), whereas HI (`hi-IN`) and BN (`bn-IN`) currently omit both the bleeding-pressure step and the "do not drive yourself" warning. | **OPEN** (retained `AGENT_DRAFT` pending clinical + native translation approval) | Clinician to approve exact EN/HI/BN `medical_emergency` steps for parity |
| `CLN-03` | **High** | [src/shared/triage.ts:22-59, 110-139, 210-233](../src/shared/triage.ts#L22-L59) | Non-exhaustive symptom lexicon: e.g., pediatric emergencies (if adult describes a child's symptoms), obstetric hemorrhage/eclampsia, diabetic ketoacidosis / severe hypoglycemia ("blood sugar 45", "sugar very low"), acute suicidal idioms in regional Hindi/Bengali dialects, or typos ("chst pain") may bypass deterministic lexicon matching and rely on LLM urgency. | **OPEN** (`EXTERNAL APPROVAL REQUIRED`) | Clinician to review & expand critical symptom terms and confirm safe wording for non-matches |
| `CLN-04` | **Medium** | [src/server/services/domainGuardrails.ts:12-24](../src/server/services/domainGuardrails.ts#L12-L24) | Regex guardrail (`DIAGNOSTIC_AND_REASSURANCE_PATTERNS`) cannot cover every novel paraphrase of medical advice (e.g., `"Your HbA1c indicates poorly controlled diabetes"`, `"Consider taking half a tablet"`, `"Likely viral fever, rest at home"`). It is a defense-in-depth safety net behind the system prompt, not a 100% guarantee. | **DOCUMENTED LIMITATION** | Clinician to review synthetic + red-team prompt outputs and judge residual clinical risk |
| `CLN-05` | **Medium** | [src/server/services/domainGuardrails.ts:87-103](../src/server/services/domainGuardrails.ts#L87-L103) | `sanitizeHealthcareFact` appends `"outside the range printed on this report"` only when both `fact.referenceRange` is populated AND `OUT_OF_RANGE_HINT_RE` matches `label + value`. A numeric out-of-range lab value (e.g. `HbA1c = 7.4`, range `4.0 - 5.6 %`) without text like `"high"`/`"flagged"` relies on `possibleInterpretations` or the LLM noting it is out of range; it does not perform numeric arithmetic comparison. | **OPEN** (design tradeoff: avoids misparsing unit conversions/age-sex reference ranges) | Clinician to confirm whether non-arithmetic display is preferable to automated range math |
| `CLN-06` | **Medium** | [src/server/services/domainGuardrails.ts:105-123](../src/server/services/domainGuardrails.ts#L105-L123) | `detectDuplicateReports` requires exact lowercase match of `label::value::originalDate` across `>= 2` sources. Slightly different OCR labels (`"HbA1c"` vs `"Glycated Hemoglobin"`) or missing dates will not trigger a duplicate warning. | **DOCUMENTED LIMITATION** | Clinician to confirm duplicate warning wording does not create false confidence |
| `CLN-07` | **Medium** | [src/shared/triage.ts:437-455](../src/shared/triage.ts#L437-L455) | Patch F document-vs-live escalation (`HIGH_PRIORITY` + `rule-doc-confirm-1`) asks in English even when the user's selected working language is `hi-IN` or `bn-IN` (`"This document mentions [term]. Is this happening to you or someone near you right now?"`). | **OPEN** (unlocalized safety prompt in HI/BN) | Clinician + native HI/BN reviewers to approve localized Patch F escalation prompt & safety notice copy |
| `CLN-08` | **Medium** | [src/client/components/HealthcareView.tsx](../src/client/components/HealthcareView.tsx) | Secondary badges/subheadings (`"Healthcare Navigation Guardrail"`, `"Non-Diagnostic Summary"`, `"Observed in Records"`, `"General Context Only"`, `"Clinician Review Required"`, `"Duplicate Report Check"`) remain English in HI/BN modes, and `buildHealthcareSummary` boilerplate strings (`needsProfessionalReview`, `clinicianQuestions`) are generated in English. | **OPEN** (tracked in [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md)) | Clinician to confirm required bilingual clinical disclaimer clarity |

---

## 3. Clinical Reviewer Verification Checklist

Please evaluate each question on live/Replay Mode walkthroughs (`healthcare` and `emergency` Replay Demos plus synthetic lab/prescription fixtures) and record `PASS` / `CONDITIONAL` / `FAIL`:

1. [ ] Are the three separated sections (`DOCUMENTED FACTS`, `POSSIBLE INTERPRETATIONS`, `NEEDS PROFESSIONAL REVIEW`) clear enough to prevent a layperson from mistaking extracted values for a diagnosis?
2. [ ] Is `"outside the range printed on this report"` clinically appropriate and non-alarmist across routine and critical lab values?
3. [ ] Does the self-harm bypass (`rule-self-harm-live`) strike an appropriate, calm, non-stigmatizing tone and accurately direct users to Tele-MANAS (`14416`) and `112`?
4. [ ] Are Patch F document-vs-live prompts safe when a patient uploads a discharge summary mentioning past chest pain vs. an acute emergency?
5. [ ] Are the `medical_emergency` static `immediateSteps` and `avoidSteps` clinically sound in English, Hindi, and Bengali (after closing `CLN-02`)?
6. [ ] Are the suggested `clinicianQuestions` safe and appropriate across chronic and acute contexts?
7. [ ] Is the residual risk of regex-bypassed LLM diagnostic/prescriptive phrasing acceptable for a **Level 2 Controlled Pilot** (with human supervision) and for **Level 3 Public Launch**?

---

## 4. Clinical Finding & Remediation Tracker

| ID | Description | Severity | Owner | Status | Verified Date |
|---|---|---|---|---|---|
| `CLN-01` | Garbled Bengali keyword `'খুঁত'` in `medical_emergency` | High | Engineering (Unappointed Lead) | `IMPLEMENTED` / `VERIFIED` (unit test) / `PENDING REVIEW` (clinician & native BN) | Automated test only (not clinically approved) |
| `CLN-02` | Missing bleeding-pressure & do-not-drive steps in HI/BN `medical_emergency` | High | Clinical + HI/BN Reviewers (`[UNAPPOINTED]`) | `PENDING REVIEW` | Pending |
| `CLN-03` | Non-exhaustive EN/HI/BN acute symptom & crisis lexicon | High | Clinical Reviewer (`[UNAPPOINTED]`) | `PENDING REVIEW` | Pending |
| `CLN-04` | Regex-bypassable diagnostic/prescriptive paraphrases | Medium | Clinical Reviewer (`[UNAPPOINTED]`) | `PENDING REVIEW` | Pending |
| `CLN-05` | Non-arithmetic lab reference-range comparison | Medium | Clinical Reviewer (`[UNAPPOINTED]`) | `PENDING REVIEW` | Pending |
| `CLN-06` | Exact-string duplicate lab detection limits | Medium | Clinical Reviewer (`[UNAPPOINTED]`) | `PENDING REVIEW` | Pending |
| `CLN-07` | Unlocalized Patch F question & safety notices in HI/BN | Medium | Engineering + HI/BN Reviewers | `PENDING REVIEW` | Pending |
| `CLN-08` | Unlocalized `HealthcareView` sub-badges & `buildHealthcareSummary` copy in HI/BN | Medium | Engineering + HI/BN Reviewers | `PENDING REVIEW` | Pending |

---

## 5. Clinical Sign-Off Record (Pending)

- **Reviewer Name & Registration (NMC / State Medical Council):** `[PENDING — NOT YET APPOINTED]`
- **Qualification / Specialty:** `[PENDING]`
- **Review Scope:** `[ ] Level 2 Controlled Pilot (EN)   [ ] Level 2 (EN/HI/BN)   [ ] Level 3 Public Launch`
- **Decision:** `[ ] APPROVED   [ ] APPROVED WITH CONDITIONS   [ ] REJECTED`
- **Signature & Date:** `[UNSIGNED — PENDING INDEPENDENT REVIEW]`
