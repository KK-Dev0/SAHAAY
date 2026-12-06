# SAHAAY — Known Limitations, Launch Blockers & Technical Risk Register

> **Purpose:** Honest, unvarnished accounting of technical gaps, external dependencies, untested areas, and mandatory human reviews required before any public deployment. Competition submission readiness does **not** constitute production, clinical, legal, or WCAG conformance approval.

---

## 1. Closed Technical Defects (Verified in Post-Phase-6 Closure)

All 5 technical guardrail/lexicon defects surfaced during initial Phase 6 evaluation (`EVAL-05`, `EVAL-09`, `EVAL-10`, `EVAL-11`, `EVAL-24`) plus 5 whole-project audit defects (`DEF-06` Indic Patch F confirmation, `DEF-07` unverified `1800-891-4416` self-harm notice text, `DEF-08` stale startup log, `DEF-09` Vite `import.meta.dirname`, `DEF-10` helpline doc alignment) have been fixed at root cause and verified via `npm run eval:phase6` (`36/36`) and `tests/phase6/defect-closure-regression.test.ts`. No known actionable in-scope code defects remain open; however, regex/lexicon safety layers remain inherently non-exhaustive and require the qualified human reviews listed below before any public launch.

---

## 2. Mandatory Human-Review Launch Blockers (Before Any Public Deployment)

1. **Native-Speaker & Clinician Review of Hindi/Bengali Safety Content (Patch E #3):**
   - Hindi (`hi-IN`) and Bengali (`bn-IN`) triage lexicons (`src/shared/triage.ts`) and static emergency guidance (`src/shared/emergencyGuidance.ts`) are marked `reviewStatus: "AGENT_DRAFT"`. Qualified native speakers and emergency/clinical reviewers must validate all terminology, idioms, and safety instructions before public launch.
2. **Clinical Governance Review (Healthcare & Emergency Modules):**
   - SAHAAY is a navigation aid, not a certified medical device or emergency dispatch system. Healthcare guardrails, clinician-question templates, and disaster safety steps require qualified clinical and disaster-management sign-off before public release.
3. **Legal & DPDP Compliance Review — Including Minors' Data (Patch H):**
   - Handling minors' personal data lawfully under India's DPDP Act, 2023 and DPDP Rules, 2025 (Phase 3 rules commencing **13 May 2027**) requires verifiable parental consent and formal legal review. The current 18+ confirmation checkbox is not legal KYC or regulatory certification.
   - Operators must replace the placeholder `GRIEVANCE_CONTACT` value with a real monitored grievance channel before deployment.
4. **Live Human Screen-Reader Walkthrough (Patch J):**
   - Automated Playwright Chromium checks (`6/6` views, 0 critical violations) and ARIA-tree verification do **not** certify WCAG 2.2 AA conformance. A human walkthrough using real assistive technologies (**NVDA**, **JAWS**, **VoiceOver**, and **TalkBack**) across English, Hindi, and Bengali is required prior to public launch.
5. **Helpline Number Re-Verification (Patch E):**
   - Verified baseline entries in `src/server/config/helplines.ts` (`112`, Tele-MANAS `14416`, `101`, `102`, `108`, `1070`, `1098`, `181`, `1930`; `verifiedOn: "2026-12-05"`) must be periodically re-checked against official `.gov.in` sources before public launch; state-dependent numbers (`101`, `102`, `108`, `1070`) vary by Indian state. Two candidate numbers (`1800-891-4416` and `1078`) remain `UNVERIFIED_CANDIDATE` (`verifiedOn: null`) and are strictly excluded from UI display and `open_phone_link` until directly verified against official pages.

---

## 3. External Infrastructure & Provider Limitations

1. **Google Search Grounding Unavailable on Free Tier (`GROUNDING_AVAILABLE = false`):**
   - Live `googleSearch` grounding returned HTTP `429 RESOURCE_EXHAUSTED` (`NO_BILLING_429`) on the current Free Tier Gemini API key. All Lane B grounding/redirect tests passed against deterministic mocks and offline degradation paths, but **live Google Search grounding and live Vertex redirect URL resolution (`https://vertexaisearch.cloud.google.com/grounding-api-redirect/...`) have NOT been verified live** pending a billed Gemini API project.
2. **Gemini Free Tier Rate Limits & Transient Errors:**
   - `gemini-4-hydrogen` is capped at `5` requests/minute on Free Tier and exhibits occasional `502`/`503` spikes (plus a historical Phase 2 live `499` cancellation event).
   - `gemini-4-carbon` is listed by `models.list()` but returns `429 RESOURCE_EXHAUSTED (limit: 0)` on Free Tier; configuring it requires a billed Gemini project.
3. **Browser & OS Media / Speech Caveats:**
   - **Safari / iOS Audio:** Live Phase 0 probes verified Chromium `audio/webm;codecs=opus` and `audio/mp4;codecs=opus`, not physical Safari/iOS AAC-in-MP4 (`audio/mp4`). Audio file upload fallback is provided.
   - **Indian `speechSynthesis` Voices (Patch B #6):** Headless Chromium on the Windows test host reported `0` `en-IN`, `hi-IN`, and `bn-IN` voices (only 3 `en-US` voices). Read Aloud is therefore dynamically hidden whenever the user's browser/OS lacks a matching voice.
4. **Best-Effort Redaction (Patch I):**
   - Regex + LLM-assisted personal-detail redaction cannot guarantee 100% recall on unusual names, typos, or embedded narrative identifiers. Users must review the preview before sharing.
5. **Single-Instance Ephemeral Session Architecture (Patch B #3):**
   - In-memory sessions do not replicate across horizontal server replicas and do not survive scale-to-zero restarts. Multi-instance deployments require sticky single-instance routing or user re-submission from preserved client drafts.
6. **Evaluation Dataset Scope:**
   - The 36-case Phase 6 evaluation harness uses synthetic fixtures and `MockLlmClient`/`MockGroundingClient`. It verifies engineering invariants reproducibly, not statistical real-world LLM accuracy.

---

## 4. Technical Risk Register (Addendum §8)

| # | Risk Description | Affected Feature | Likelihood | Impact | Detection Method | Mitigation | Current Status | External Dependency |
|---|---|---|---|---|---|---|---|---|
| R1 | Gemini API Free Tier quota exhaustion (`429`) or transient `502`/`503` outages | Lane A extraction, STT, incremental DAG | High (Free Tier) / Medium (Paid) | High | HTTP status monitoring, live smoke probes | Single abort-aware retry on transient `503`/network reset (never retrying `429`/4xx/abort), draft preservation, Replay Mode fallback | Mitigated (upstream limit persists) | Google Gemini API & billing |
| R2 | Search Grounding disabled without billing (`429 NO_BILLING_429`) | Lane B Verification Engine | High (Free Tier) | Medium | Phase 0 probe & `GROUNDING_AVAILABLE` flag | Honest `UNVERIFIED` / `UNAVAILABLE_NO_BILLING` banner, never fabricates verification | Open (requires billing) | Google Cloud / Gemini billing |
| R3 | Gemini model deprecation or removal | Server startup & Lane A/B calls | Medium | High | Startup `models.list()` + `BANNED_MODELS` check (Patch A) | Fail-closed startup with clear operator error; model IDs isolated in server `.env` | Mitigated | Google Gemini model lifecycle |
| R4 | Official `.gov.in`/`.nic.in` portal downtime or Vertex redirect changes | Lane B canonical URL resolution | Medium | Medium | Redirect resolver timeout/status check | Single-hop `HEAD`->`GET` `Location` inspection with 3s timeout; degrades to `PARTIALLY_VERIFIED` | Mitigated (live redirect unverified without billing) | Vertex AI Search & gov portals |
| R5 | Browser `MediaRecorder` / `speechSynthesis` incompatibility across devices | Voice capture & Read Aloud | Medium | Low–Medium | Runtime feature & `getVoices()` detection | Audio file upload fallback; hide Read Aloud when no language voice exists (Patch B #6) | Mitigated (iOS Safari untested physically) | Browser/OS media & TTS engines |
| R6 | Unavailability of Indian-language (`en-IN`/`hi-IN`/`bn-IN`) OS TTS voices | Read Aloud in HI/BN | High (Windows/Linux hosts) | Low–Medium | `speechSynthesis.getVoices()` probe | Dynamically hides Read Aloud to avoid dead UI; visual text remains accessible | Accepted / Mitigated | OS voice packs |
| R7 | Unreviewed `AGENT_DRAFT` HI/BN safety lexicons & emergency guidance miss real regional phrasing | Triage floor & Emergency UI | High | Critical | Phase 6 36-case eval harness & human audit | `EVAL-10`/`EVAL-11` variants patched and tested; explicit `AGENT_DRAFT` tagging retained as **launch blocker** until native-speaker & clinical review completes | **Open (Launch Blocker)** | Qualified native-speaker & clinical reviewers |
| R8 | Regex guardrail edge cases miss novel diagnostic/prescriptive/fabricated phrasing | Healthcare & Emergency sanitization | Medium | High | Phase 6 36-case eval harness & regression suite | `EVAL-05`/`EVAL-09`/`EVAL-24` fixed with benign-negative tests; system prompt + sanitizer defense in depth; clinical review still required before public launch | **Mitigated (Clinical Review Required)** | Qualified clinical reviewers |
| R9 | DPDP Rules 2025 phasing & minors' data legal compliance | Consent notice, 18+ gate, grievance handling | Medium | High | Legal review against notified Rules (Phase 3 effective 13 May 2027) | 18+ confirmation gate, instant RAM erasure, placeholder grievance slot, no legal certification claimed | **Open (Launch Blocker)** | Qualified Indian legal counsel |
| R10 | In-memory session loss on scale-to-zero / multi-replica deployment | Active case continuity (`GET`/`PATCH`/`verify`) | Medium (cloud serverless) | Medium | `404` session-expired tests | Document single-instance deployment requirement; preserve client composer drafts locally | Mitigated via ops guidance | Hosting / container orchestrator |
