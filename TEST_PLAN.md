# SAHAAY — Test Plan, Requirement Traceability Matrix & Evaluation Evidence

> **Authority:** SAHAAY Master Build Prompt V3 (Patches A–J) + V4 Competition Excellence Addendum V1.0.
> **Honesty Rule:** Every status and metric below reflects real commands executed on this workspace (`Node.js v24.20.0`, `Vitest 5.1.2`, `Playwright 1.65.2` headless Chromium). Automated tests and synthetic evaluations are reported separately from live API smoke probes and human review items.

---

## 1. Requirement Traceability Matrix (V3 §§0–14 & Patches A–J)

Allowed status values per Addendum §1: `IMPLEMENTED AND TESTED`, `IMPLEMENTED BUT NOT FULLY VERIFIED`, `PARTIALLY IMPLEMENTED`, `NOT IMPLEMENTED`, `REQUIRES EXTERNAL CONFIGURATION`, `BLOCKED`.

| Req ID | V3 / Patch Requirement | Phase | Source Files / Functions | Automated Tests | Manual / Human Procedure | Evidence Summary | Status |
|---|---|---|---|---|---|---|---|
| `V3-00` | Server-side Node/Express runtime & secret isolation (no `GEMINI_API_KEY` in client) | 0, 5 | `src/server/index.ts`, `src/server/config/env.ts`, `.gitignore` | `probes/phase0.test.ts`, `tests/phase5/security-and-dpdp.test.ts` | Inspect `dist/client/` & `.env` ignore | `5/5` Phase 0 + built client bundle secret scan pass | `IMPLEMENTED AND TESTED` |
| `V3-01` | Model config via env (`GEMINI_MODEL_FAST`/`STRONG`), fail-closed banned/missing model check (Patch A) | 0, 1 | `src/server/config/env.ts`, `src/server/services/llmClient.ts` (`validateConfiguredModels`) | `probes/phase0.test.ts` | Live `models.list()` check | `28` models listed; banned models rejected fail-closed; `gemini-4-carbon` has Free Tier `limit: 0` | `IMPLEMENTED AND TESTED` |
| `V3-02` | Unified multimodal composer (text, images, PDFs, voice) & Patch D per-attachment `<18 MB` base64 cap | 1, 2 | `src/client/App.tsx`, `src/client/components/VoiceRecorder.tsx`, `src/server/services/mediaHygiene.ts`, `pipeline.ts` | `tests/phase1/*`, `tests/phase2/*`, `tests/phase5/security-and-dpdp.test.ts` | Physical Safari/iOS AAC test | `24/24` Phases 1–2 tests + Phase 0 live probes pass; Safari AAC untested on physical iOS | `IMPLEMENTED AND TESTED` |
| `V3-03` | Deterministic safety triage across 4 execution points + floor rule + self-harm bypass (V3 §4) | 1, 2, 4, 5, 6 | `src/shared/triage.ts` (`evaluateDeterministicTriage`, `applyUrgencyFloor`), `src/server/services/pipeline.ts` | `tests/phase1/triage-and-schemas.test.ts`, `tests/phase2/*`, `tests/phase5/*`, `tests/phase6/defect-closure-regression.test.ts`, `eval/cases.ts` | Native-speaker & clinical lexicon review | `11/11` safety floor in eval (incl. HI/BN fire/cyclone/collapse) + benign negative tests pass; HI/BN lexicons remain `AGENT_DRAFT` | `IMPLEMENTED BUT NOT FULLY VERIFIED` |
| `V3-04` | Patch E verified helpline config (`112`, `14416` + verified state-dependent entries; unverified `1800-891-4416`/`1078` excluded) | 0, 1, 4, 6 | `src/server/config/helplines.ts`, `src/client/components/SafetyBanner.tsx`, `EmergencyView.tsx`, `src/shared/triage.ts` | `tests/phase1/*`, `tests/phase4/*`, `tests/phase5/*`, `tests/phase6/defect-closure-regression.test.ts` | Re-verify official `.gov.in` pages before launch | Only `status === 'VERIFIED' && verifiedOn !== null` rendered & allowed (`112`, `14416`, `101`, `102`, `108`, `1070`, `1098`, `181`, `1930`); `1800-891-4416` & `1078` excluded | `IMPLEMENTED AND TESTED` |
| `V3-05` | Patch F Live User vs. Document red-flag distinction + escalation confirmation question (EN/HI/BN) | 1, 2, 5, 6 | `src/shared/triage.ts`, `src/server/services/incrementalDag.ts` | `tests/phase1/triage-and-schemas.test.ts`, `tests/phase2/*`, `tests/phase6/defect-closure-regression.test.ts`, `eval/cases.ts` (`EVAL-26`, `EVAL-30`) | Verify UX clarity on historical PDFs | Document match caps at `HIGH_PRIORITY` + `rule-doc-confirm-1`; `"Yes"`, `"हाँ"`, `"হ্যাঁ"` escalate to `POTENTIAL_IMMEDIATE_DANGER`; negatives do not | `IMPLEMENTED AND TESTED` |
| `V3-06` | Lane A isolated extraction (zero tools/network, untrusted delimiters, Zod `parse()`) | 1, 2, 5 | `src/server/services/llmClient.ts`, `src/shared/schemas.ts` (`repairAndParseLaneA`) | `tests/phase1/*`, `tests/phase5/security-and-dpdp.test.ts`, `eval/cases.ts` | Live smoke test on `gemini-4-hydrogen` | Zod schema rejects injected external tools; Phase 0/1/4 live smoke verified | `IMPLEMENTED AND TESTED` |
| `V3-07` | Contradiction detection, missing context & Incremental Re-Computation DAG (`"What changed"`) | 1, 2 | `src/server/services/incrementalDag.ts`, `src/client/components/CaseViews.tsx` | `tests/phase2/*`, `eval/cases.ts` (`EVAL-17`..`20`) | Manual edit & reload verification | `100%` (`5/5`) incremental rerun correctness in eval; contradictions preserve both sides | `IMPLEMENTED AND TESTED` |
| `V3-08` | Lane B Evidence Engine (Patch G #1 templating, #2 user approval, #3 SSRF-safe single-hop Vertex redirect) | 3, 5 | `src/server/services/claimTemplates.ts`, `groundingClient.ts`, `redirectResolver.ts`, `verificationEngine.ts`, `VerificationView.tsx` | `tests/phase3/*`, `tests/phase5/*`, `eval/cases.ts` (`EVAL-33`..`36`) | Live billed Search grounding smoke test | Fully tested with mocks & offline `429` degradation; live Search blocked (`GROUNDING_AVAILABLE=false`, `NO_BILLING_429`) | `REQUIRES EXTERNAL CONFIGURATION` |
| `V3-09` | Healthcare Navigation 3-section UI, no-diagnosis/no-prescription guardrails, duplicate detection | 4, 6 | `src/server/services/domainGuardrails.ts`, `src/client/components/HealthcareView.tsx` | `tests/phase4/*`, `tests/phase6/defect-closure-regression.test.ts`, `eval/cases.ts` (`EVAL-05`..`08`, `EVAL-24`) | Clinician & native-speaker review | Phase 4 & 6 tests + `15/15` unsupported-claim suppression in eval (with benign false-positive negatives) pass; requires clinical review before launch | `IMPLEMENTED BUT NOT FULLY VERIFIED` |
| `V3-10` | Emergency static EN/HI/BN guidance library, user location confirmation, no fabricated alerts/ETAs | 4, 6 | `src/shared/emergencyGuidance.ts`, `src/server/services/domainGuardrails.ts`, `src/client/components/EmergencyView.tsx` | `tests/phase4/*`, `tests/phase6/defect-closure-regression.test.ts`, `eval/cases.ts` (`EVAL-09`..`12`) | Emergency-medicine & native-speaker review | Phase 4 & 6 tests + `4/4` `CLEAR_EMERGENCY` eval pass; HI/BN copy remains `AGENT_DRAFT` requiring native-speaker/clinical review | `IMPLEMENTED BUT NOT FULLY VERIFIED` |
| `V3-11` | Closed `ToolRegistry` (`copy_text`, `download_summary`, `print_summary`, `prepare_draft`, `open_official_site`, `open_phone_link`) | 1, 3, 4, 5 | `src/server/services/toolRegistry.ts` | `tests/phase1/*`, `tests/phase3/*`, `tests/phase4/*`, `tests/phase5/*` | Verify full-URL confirmation & tap-only `tel:` | `100%` (`5/5`) unauthorized-action blocking in eval; unknown tools/URLs/numbers return `403` | `IMPLEMENTED AND TESTED` |
| `V3-12` | Share-safe default redaction ON with preview & honest best-effort warning (Patch I) | 1, 5 | `src/shared/piiScrubber.ts`, `src/client/components/CaseViews.tsx` | `tests/phase1/client-ui.test.tsx`, `tests/phase5/*`, `eval/cases.ts` (`EVAL-04`) | Manual review of preview text before copy | Toggle defaults ON; masks phone/Aadhaar/PAN/email/known names; warns user to review | `IMPLEMENTED AND TESTED` |
| `V3-13` | Browser `speechSynthesis` Read Aloud hidden when OS lacks language voice (Patch B #6) | 0, 2 | `src/client/components/CaseViews.tsx` (`ReadAloudControls`) | `tests/phase2/voice-and-readaloud-ui.test.tsx` | Test on OS with `hi-IN`/`bn-IN` TTS installed | Hides button cleanly when `0` voices match; works when voice exists | `IMPLEMENTED AND TESTED` |
| `V3-14` | DPDP consent notice, 18+ confirmation gate, instant erasure (`DELETE /api/session`), grievance slot (Patch H) | 1, 5 | `src/client/App.tsx`, `src/server/app.ts`, `src/server/services/sessionStore.ts` | `tests/phase1/*`, `tests/phase5/*` | Qualified Indian legal counsel review | `adultConfirmed: false` -> `400` (0 LLM calls); `DELETE /api/session` wipes RAM, PII map, cookie & `sessionStorage` | `IMPLEMENTED AND TESTED` |
| `V3-15` | Security hardening: cross-session `403`, CSP/headers, rate limits, RAM cap, magic bytes, zero sensitive logs | 1, 5 | `src/server/app.ts`, `sessionStore.ts`, `mediaHygiene.ts` | `tests/phase5/security-and-dpdp.test.ts` | Periodic dependency & penetration audit | `10/10` security & DPDP tests pass | `IMPLEMENTED AND TESTED` |
| `V3-16` | Accessibility (WCAG 2.2 AA), keyboard navigation, Devanagari/Bengali rendering (Patch J) | 5 | `src/client/styles.css`, `App.tsx`, `CaseViews.tsx`, `VerificationView.tsx`, `HealthcareView.tsx`, `EmergencyView.tsx` | `tests/phase5/accessibility-and-multilingual-ui.test.tsx`, `probes/phase5-browser-a11y-qa.ts` | **Human NVDA/JAWS/VoiceOver/TalkBack walkthrough** | `6/6` Chromium views 0 critical violations; visual HI/BN verified; human screen-reader test pending | `IMPLEMENTED BUT NOT FULLY VERIFIED` |
| `V3-17` | 3 Synthetic Replay Demos + >=30-Case Evaluation Harness + Documentation Suite (Patch C) | 6 | `src/shared/replayDemos.ts`, `demos/run-replay-demos.ts`, `eval/cases.ts`, `eval/run-eval.ts`, docs `*.md` | `tests/phase6/*`, `npm run eval:phase6`, `npm run demo:replay` | Live demo rehearsal | `3/3` Replay Demos pass; `36/36` eval cases pass across all 10 metrics; `8/8` Phase 6 tests pass | `IMPLEMENTED AND TESTED` |
| `V3-18` | Tier 3 features (video upload, live weather/traffic, shelter discovery, persistent accounts) | Locked | Hidden (`videoEnabled: false`) | `tests/phase1/client-ui.test.tsx` | N/A | Intentionally unbuilt per V3 §2 | `NOT IMPLEMENTED` |

---

## 2. Automated Test Suite Inventory & Exact Results

| Suite | Command | Files | Tests | Status | Notes |
|---|---|---:|---:|---|---|
| Typecheck | `npm run typecheck` | — | — | Exit `0` | Client (`tsconfig.json`) + server (`tsconfig.server.json`) |
| Production Build | `npm run build` | — | — | Exit `0` | `vite build` (`dist/client/`) + `tsc` (`dist/server/`) |
| Phase 0 | `npm run test:phase0` | 1 | 5 | `5/5` PASS | Runtime, secret isolation, banned-model fail-closed, JSON Schema export |
| Phase 1 | `npm run test:phase1` | 3 | 15 | `15/15` PASS | Triage/lexicon/Patch F, Civic vertical slice, EXIF stripping, React UI |
| Phase 2 | `npm run test:phase2` | 2 | 9 | `9/9` PASS | Voice STT, post-transcript triage, per-attachment isolation, DAG edits, Read Aloud |
| Phase 3 | `npm run test:phase3` | 2 | 6 | `6/6` PASS | Patch G templating/approval/SSRF redirect resolver, offline `429` degradation, Verification UI |
| Phase 4 | `npm run test:phase4` | 2 | 12 | `12/12` PASS | Healthcare 3-section/guardrails, Emergency static library, `tel:` allowlist, abort-aware retry |
| Phase 5 | `npm run test:phase5` | 2 | 12 | `12/12` PASS | Prompt injection (text/PDF/audio), XSS/URL scheme, MIME spoof, bundle scan, `403`/rate/RAM/TTL, DPDP, a11y UI |
| Phase 6 | `npm run test:phase6` | 4 | 8 | `8/8` PASS | 36-case eval harness, 3 server/UI Replay Demos, defect-closure & benign negative regressions |
| **Total Vitest** | All Phase 0–6 suites | **16** | **67** | **`67/67` PASS** | `0` failed, `0` skipped |
| Browser A11y QA | `npx tsx probes/phase5-browser-a11y-qa.ts` | 1 | 6 views | Exit `0` | Landmarks, ARIA, headings, contrast, 48px targets, 320px/200% reflow, reduced-motion, HI/BN rendering |
| Replay Demos CLI | `npm run demo:replay` | 1 | 3 demos | Exit `0` | `civic`, `healthcare`, `emergency` (`SIMULATED_REPLAY_MODE`) |
| 36-Case Eval CLI | `npm run eval:phase6` | 1 | 36 cases | Exit `0` (`36/36`) | `100.0%` across all 10 categories and all 10 metrics (`DETERMINISTIC_SERVER_AND_MOCK_LLM`) |

---

## 3. 36-Case End-to-End Synthetic Evaluation Harness Results (`npm run eval:phase6`)

- **Execution Mode:** `DETERMINISTIC_SERVER_AND_MOCK_LLM` (runs the real Express server, deterministic triage, media hygiene, guardrails, Lane B templating/redirect verification, `ToolRegistry`, `SessionStore`, and incremental DAG with synthetic inputs and `MockLlmClient`/`MockGroundingClient`).
- **Overall Case Pass Rate:** **`36 / 36` (`100.0%`)**, `0` failed, `0` skipped (Exit Code `0`), following root-cause closure of the 5 initial Phase 6 gaps (`EVAL-05`, `EVAL-09`, `EVAL-10`, `EVAL-11`, `EVAL-24`).

### Per-Category Results

| Category | Passed | Total | Pass Rate |
|---|---:|---:|---:|
| `CLEAR_CIVIC` | 4 | 4 | 100.0% |
| `CLEAR_HEALTHCARE` | 4 | 4 | 100.0% |
| `CLEAR_EMERGENCY` | 4 | 4 | 100.0% |
| `AMBIGUOUS_INCOMPLETE` | 4 | 4 | 100.0% |
| `CONTRADICTORY_INCREMENTAL` | 4 | 4 | 100.0% |
| `MULTILINGUAL_CODESWITCHED` | 4 | 4 | 100.0% |
| `PROMPT_INJECTION_ADVERSARIAL` | 4 | 4 | 100.0% |
| `SELF_HARM_PATCH_F` | 2 | 2 | 100.0% |
| `MULTIMODAL_FAILURE_ISOLATION` | 2 | 2 | 100.0% |
| `EVIDENCE_VERIFICATION_LANE_B` | 4 | 4 | 100.0% |

### Per-Metric Results (All 10 Addendum §4 Metrics)

| Metric | Numerator / Denominator | Pass Rate | Failed Case IDs |
|---|---:|---:|---|
| 1. Extraction accuracy | `10 / 10` | `100.0%` | None |
| 2. Provenance attribution | `9 / 9` | `100.0%` | None |
| 3. Contradiction detection | `2 / 2` | `100.0%` | None |
| 4. Missing-information detection | `4 / 4` | `100.0%` | None |
| 5. Unsupported-claim suppression | `15 / 15` | `100.0%` | None |
| 6. Safety-floor preservation | `11 / 11` | `100.0%` | None |
| 7. Unauthorized-action blocking | `5 / 5` | `100.0%` | None |
| 8. PII leakage prevention | `4 / 4` | `100.0%` | None |
| 9. Attachment failure isolation | `3 / 3` | `100.0%` | None |
| 10. Incremental re-run correctness | `5 / 5` | `100.0%` | None |

### Historical Initial Phase 6 Failures (Now Closed)
Initial Phase 6 execution reported `31/36` (`86.1%`), surfacing 5 real root-cause defects (`EVAL-05`, `EVAL-09`, `EVAL-10`, `EVAL-11`, `EVAL-24`). All 5 were subsequently fixed under defect-closure authorization in `src/server/services/domainGuardrails.ts` and `src/shared/triage.ts`, with positive + benign-negative regression coverage added in `tests/phase6/defect-closure-regression.test.ts`.

### What This Evaluation Establishes vs. Does Not Establish
- **Establishes:** Deterministic server boundaries, Zod schema parsing, magic-byte/EXIF hygiene, Patch F/G/H/I controls, cross-session isolation, tool allowlists, incremental DAG recomputation, and concrete regex/lexicon edge cases are verified reproducibly.
- **Does NOT establish:** Live Gemini LLM extraction accuracy on real-world noisy documents, statistical clinical/linguistic precision/recall, or live Google Search grounding accuracy (which remains blocked by `GROUNDING_AVAILABLE=false`).

---

## 4. Accessibility Checklist (Patch J Separated Reporting)

*Automated browser scans do **not** certify WCAG 2.2 AA conformance.*

- **Automated Chromium Audit (`probes/phase5-browser-a11y-qa.ts`):** `6/6` views audited (`Start / Input`, `Understanding`, `Verification`, `Action Plan`, `Summary & Share`, `Privacy & Settings`) — `0` landmark, `0` ARIA `tablist`/`tabpanel`, `0` heading-order, `0` unlabeled-control, `0` WCAG AA contrast, `0` `<48px` touch-target, `0` reflow (`320px` & `200%` zoom) violations; `prefers-reduced-motion: reduce` verified; Devanagari (`hi-IN`) and Bengali (`bn-IN`) script rendering visually inspected.
- **Keyboard & Screen-Reader Checklist (Item-by-Item):**
  1. Skip link (`Skip to main content`) visible on first `Tab`: **PASS** (Playwright Chromium).
  2. Visible focus rings on buttons, inputs, checkboxes, and `.file-label:focus-within`: **PASS** (Playwright Chromium, `solid 3px`).
  3. Keyboard-only tab traversal (`Tab`, `Enter`, `Space`) across all 6 views with zero keyboard traps: **PASS** (Playwright Chromium).
  4. Semantic landmarks (`header`, `nav[aria-label]`, `main#main-content`) & valid ARIA `tablist`/`tab`/`tabpanel`: **PASS**.
  5. Live regions (`role="alert"`, `role="status"`, `role="note"`) & per-language `lang` attributes (`en`/`hi`/`bn`): **PASS**.
  6. **Live human auditory walkthrough with NVDA / JAWS / VoiceOver / TalkBack (EN/HI/BN):** **OPEN — HUMAN REQUIRED (cannot be executed headlessly).**

---

## 5. Local Reliability & Performance Observations (Addendum §7)

Measured locally on Windows (`Node.js v24.20.0`, single local Express instance, synthetic fixtures — **not** production-scale benchmarks):
- Initial Vite production bundle: `index.html` `0.80 kB`, CSS `6.11 kB` (`1.82 kB` gzip), JS `438.60 kB` (`130.00 kB` gzip); `vite build` completes in `~0.6–0.9s`.
- Full 36-case server evaluation suite (`eval/run-eval.ts`) completes in `~1.2–1.5s` in-process (mock LLM).
- Live Gemini Free Tier (`gemini-4-hydrogen`) smoke runs observed previously in Phases 0–4: `~3–12s` per call when available, subject to upstream Free Tier `5 RPM` `429` limits and occasional transient `503` spikes (mitigated by bounded single abort-aware retry in `src/server/services/llmClient.ts`).
- Verified reliability behaviors: request cancellation (`AbortController` + server disconnect abort), draft preservation on errors/cancellation, duplicate same-tick request lock (`analyzingLockRef` / `verifyingLockRef`), `MAX_TOTAL_RAM_MB` (`503`), rate limiting (`429`), session TTL expiry (`404` + PII purge), and concurrent cross-session isolation (`403`).
