# SAHAAY Architecture & Phase 0–6 Verification Record

> **Authoritative Spec:** SAHAAY Master Build Prompt v3 (with Patches A–J) + V4 Competition Excellence Addendum V1.0
> **Phase 0 Baseline Status:** **COMPLETE WITH RECORDED LIMITATIONS** (Hard Stop Conditions 1 & 2 **PASS**; live Free Tier key verified; `GROUNDING_AVAILABLE = false` due to Free Tier `429`; `gemini-4-carbon` has Free Tier `limit: 0`).
> **Current Implementation Status:** **Phases 0–6 Implemented + Post-Phase-6 Defect Closure Verified** (`67/67` Vitest tests, `36/36` synthetic eval cases, `3/3` Replay Demos, `6/6` Chromium accessibility views; external/human prerequisites preserved in [TEST_PLAN.md](./TEST_PLAN.md) and [LIMITATIONS.md](./LIMITATIONS.md)). Sections 1–7 below preserve the original Phase 0 probe records verbatim; Sections 8–10 document the implemented Phases 1–6 architecture.

---

## 1. Environment & Deviation Record (Antigravity IDE vs. Google AI Studio Build Mode)

| Aspect | Google AI Studio Build Mode (Spec Baseline) | Antigravity IDE Local Workspace (Actual) | Architectural Handling |
| :--- | :--- | :--- | :--- |
| **Host / Runtime** | Managed container preview (`Node.js` + `Express`) | Local Windows (`win32`, `x64`), `Node.js v24.20.0`, `npm 11.19.0`, `git 2.52.0.windows.1` | Real `Node.js` + `Express 5.3.0` server handles all API/model/grounding calls. |
| **Secret Injection** | AI Studio UI Secrets panel injected into `process.env.GEMINI_API_KEY` | Local gitignored `.env` loaded server-side via `dotenv@18.0.10` into `process.env.GEMINI_API_KEY` | Verified inside live Express `/api/health` (`geminiKeyPresent: true`, `keyIsolated: true`, `restartHandled: true`). Never expose `GEMINI_API_KEY` in client code, `VITE_*` variables, HTTP responses, or logs. |
| **Preview / Cookies** | Preview may render inside cross-origin `iframe`; `SameSite=Strict` cookies may be dropped | Local origin (`127.0.0.1` / `localhost`) top-level browser context; `HttpOnly; SameSite=Strict` verified working | Keep `HttpOnly; SameSite=Strict` as primary local/same-origin cookie policy. Document iframe fallback (`Secure; SameSite=None; Partitioned` or server-issued session header token) if ever deployed inside an embedded iframe. |
| **Scaling / Memory** | Platform may scale to zero or run multiple instances | Single persistent local Node process during development | Ephemeral in-memory session store works locally; production deployment must pin single instance or surface `"session expired, please start again"` while retaining client-side drafts. |
| **Shell & Tests** | Container capabilities vary | Full local shell (`PowerShell`), `tsc`, `vitest@5.1.2`, and `playwright@1.65.2` headless Chromium verified | Automated unit, integration, security, and Playwright browser tests run directly here. *(Note: host `PATH` contained a stray `"` around `C:\Program Files\nodejs\"` that broke `cmd.exe` postinstall lookups until stripped in command invocations.)* |
| **Git Hygiene** | Platform workspace | Found `,gitignore` (comma typo) leaving `.env` untracked; renamed to `.gitignore` and verified via `git check-ignore -v .env` | `.gitignore` excludes `.env`, `.env.*` (except `!.env.example`), `node_modules/`, and `dist/`. |

---

## 2. Verified Installed Packages, SDK & API Choice (`generateContent` vs. `interactions`)

Verified directly in `node_modules/*/package.json` and `node_modules/@google/genai/dist/genai.d.ts`:

- **`@google/genai`:** `3.7.0` (`types`: `dist/genai.d.ts`, `main`: `dist/node/index.mjs`)
  - Exports `GoogleGenAI` with `models` (`generateContent`, `generateContentStream`, `list`, `get`, `countTokens`), `files` (`upload`, `delete`), and `interactions` (`create`, `get`, `delete`, `cancel`).
- **`zod`:** `4.6.7` (`z.toJSONSchema(...)` verified native `function`; `zod-to-json-schema` not required). Server boundaries must still run `zodSchema.parse()` on every response.
- **`express`:** `5.3.0`, **`dotenv`:** `18.0.10`, **`vitest`:** `5.1.2`, **`playwright`:** `1.65.2`, **`tsx`:** `4.23.15`.
- **Live API Comparison (`generateContent` vs. `interactions.create`):**
  - `ai.models.generateContent` with `responseMimeType: 'application/json'`, `responseJsonSchema: z.toJSONSchema(schema)`, and `schema.parse(...)` **PASSED** on both `gemini-4-hydrogen` and `gemini-3.5-flash-lite`.
  - `ai.interactions.create` (`store: false`) returned `503 UNAVAILABLE` ("currently experiencing high demand") on `gemini-4-hydrogen` in two separate probes.
  - **Decision:** Use **`ai.models.generateContent`** (stateless, reliable, supports `responseJsonSchema` and `tools: [{ googleSearch: {} }]` -> `candidates[0].groundingMetadata`) for Lane A and Lane B, routed through `LlmClient` and `GroundingClient` interfaces.

---

## 3. Live Model Verification & Quota Findings (Patch A)

- **Live `ai.models.list()` output:** Returned **28** models total, including:
  - Candidates present: `gemini-4-hydrogen` (`true`), `gemini-4-carbon` (`true`), `gemini-3.5-flash-lite` (`true`).
  - Banned models still listed by API (must be blocked by server startup check): `gemini-2.5-flash` (`true`), `gemini-2.5-pro` (`true`), `gemini-4-argon` (`true`).
  - `gemini-4-neon` removed from defaults per Patch A.
- **Live Free-Tier Quota Findings:**
  - `gemini-4-hydrogen`: **Usable** on this key; Free Tier rate limit is **5 requests/minute** (`GenerateRequestsPerMinutePerProjectPerModel-FreeTier`, `limit: 5`), with occasional transient `503` spikes.
  - `gemini-3.5-flash-lite`: **Usable** on this key (`generateContent` structured JSON probe passed).
  - `gemini-4-carbon`: Listed by `models.list()`, but `generateContent` returns **HTTP `429 RESOURCE_EXHAUSTED` with `limit: 0`** on Free Tier (`GenerateRequestsPerMinutePerProjectPerModel-FreeTier`, `GenerateContentInputTokensPerModelPerMinute-FreeTier`).
  - **Config Guidance:** Server must validate configured `GEMINI_MODEL_FAST` / `GEMINI_MODEL_STRONG` against `models.list()` + `BANNED_MODELS` and fail closed on missing/banned IDs (verified in `probes/phase0.test.ts`). On a Free Tier key, `GEMINI_MODEL_STRONG` cannot use `gemini-4-carbon` (`limit: 0`); use `gemini-4-hydrogen` for live Free Tier runs and configure `gemini-4-carbon` only when billing is enabled.

---

## 4. Payload Limits & Live Multimodal Compatibility (Phase 0 #2, Patch B #4, Patch D)

- **Verified `ai.google.dev` documentation limits:**
  - Audio / inline request ceiling: **20 MB total request size** (including prompt, instructions, and base64-encoded payload).
  - PDF document limit: **50 MB / 1,000 pages** max (`<= 20 MB` inline; `20–50 MB` via Files API).
- **Adopted Patch D rule:** Process **each attachment in its own Gemini call** and merge server-side; enforce **`< 18 MB` base64-encoded payload per request** and display limits in the UI before upload.
- **Live Multimodal Probes on `gemini-4-hydrogen`:**
  - `audio/webm;codecs=opus` (19,530 bytes recorded via Chromium `MediaRecorder`): **PASS** (accepted and decoded directly by `gemini-4-hydrogen`).
  - `audio/webm` (19,530 bytes): **PASS**.
  - `audio/mp4` (25,317 bytes recorded via Chromium `MediaRecorder` as `audio/mp4;codecs=opus` container): **PASS** (accepted and decoded directly by `gemini-4-hydrogen`).
  - `audio/wav` small (32,044 bytes) and mid-size (3,040,044 bytes raw / 4,053,392 bytes base64): **PASS**.
  - `application/pdf` small (2,131 bytes) and mid-size (4,194,390 bytes raw / 5,592,520 bytes base64): **PASS** (`"SAHAAY Phase 0 Probe PDF"` extracted cleanly).
  - *(Caveat: Safari/iOS `audio/mp4` uses AAC inside MP4 rather than Chromium's `audio/mp4;codecs=opus`; client still provides WAV/file-upload fallback if a browser format fails.)*

---

## 5. Grounding Availability & Redirect Resolution (Phase 0 #3, Patch B #5, Patch G #3)

- **`GROUNDING_AVAILABLE`:** **`false`** — Live `generateContent` with `tools: [{ googleSearch: {} }]` returned **HTTP `429 RESOURCE_EXHAUSTED`** on this Free Tier key (confirming Search grounding requires billing on Gemini 3+ models).
- **Vertex redirect resolution (`https://vertexaisearch.cloud.google.com/grounding-api-redirect/...`):** **UNVERIFIED / BLOCKED** live because no grounded redirect URL could be obtained from Gemini without Search billing. Phase 3 will implement the deterministic `HEAD` -> `GET` (`redirect: 'manual'`, `Location` header only, 3s timeout, RFC1918/loopback/link-local block) resolver with mock/unit tests and honest `UNVERIFIED` degradation when `GROUNDING_AVAILABLE === false`.

---

## 6. Browser, Cookies, Test Runner & `speechSynthesis` Voices (Phase 0 #4, Patch B #1, #2, #6)

- **Test runner (`vitest@5.1.2`):** **PASS** (`5/5` tests passed in `probes/phase0.test.ts`).
- **Headless Playwright (`playwright@1.65.2` bundled Chromium):** **PASS**.
- **Session cookie round-trip (`HttpOnly; SameSite=Strict; Path=/` on `127.0.0.1`):** **PASS** (`cookieHeaderReceived: true`).
- **`speechSynthesis.getVoices()` in headless Chromium on this Windows host:**
  - `en-IN`: **0 voices** (`[]`), `hi-IN`: **0 voices** (`[]`), `bn-IN`: **0 voices** (`[]`).
  - Observed voices: 3 `en-US` voices (`Microsoft David`, `Microsoft Mark`, `Microsoft Zira`).
  - **Architectural consequence (Patch B #6):** UI must inspect `speechSynthesis.getVoices()` (listening for `voiceschanged`) and render Read Aloud **only** for languages with an available voice on the user's browser/OS.

---

## 7. External Policy & Helpline Baseline Checks (Patches E & H)

- **Patch E:** `112` (`https://112.gov.in` / `mha.gov.in`) and Tele-MANAS `14416` / `1800-891-4416` (`https://telemanas.mohfw.gov.in` / `mohfw.gov.in`) verified against official sources; state-dependent numbers (`101`, `102`, `108`, `1070`, `1078`, `1098`, `181`, `1930`) remain `UNVERIFIED_CANDIDATE` until fetched/confirmed before UI display.
- **Patch H (DPDP Rules 2025 phasing, notified 13 Nov 2025):**
  - 13 Nov 2025: Rules 1, 2, 17–21 (DPBI).
  - 13 Nov 2026: Rule 4 & Schedule I (Consent Managers).
  - 13 May 2027: Rules 3, 5–16, 22, 23 (notice/consent, rights, safeguards, breach notice, erasure, children's data).
  - As of `2026-12-05`, Phase 3 rules are not yet in force (commencement 13 May 2027); UI shows an 18+ confirmation prior to submission and records minors' data legal review in `LIMITATIONS.md`.

---

## 8. Implemented System Architecture & Data Flow (Phases 1–6)

```text
+-----------------------------------------------------------------------------+
| Browser Client (React + TypeScript + Accessible CSS, Vite build -> dist/)   |
|  - Start / Input Composer (Text, MediaRecorder Voice, Images, PDFs)         |
|  - Pre-submit local deterministic safety triage (triage.ts)                 |
|  - 6 Views: Composer, Understanding, Verification, Action Plan,             |
|    Summary & Share, Privacy & Settings (+ Interactive Replay Mode UI)       |
+-------------------------------------+---------------------------------------+
                                      | HTTPS / Same-Origin JSON + HttpOnly
                                      | SameSite=Strict Session Cookie
                                      v
+-----------------------------------------------------------------------------+
| Express 5 Server (src/server/app.ts) — Ephemeral RAM SessionStore + Caps    |
|  1. Normalize & Media Hygiene (magic bytes, sharp EXIF strip, <18 MB cap)   |
|  2. Deterministic Safety Triage (text, STT transcript, PDF text; Patch F)   |
|  3. LANE A (Untrusted Content Lane — ZERO tools, ZERO web, Zod parse):      |
|     @google/genai generateContent -> Facts, Timeline, Contradictions,       |
|     Missing Info, Local Actions, Public-Only Claim Candidates               |
|  4. Domain Guardrails (Healthcare 3-section / Emergency static EN/HI/BN)    |
|  5. Incremental DAG (PATCH facts/contradictions/clarifications/location)    |
|  6. LANE B (User-Approved Only — Patch G #1/#2/#3):                         |
|     Server Claim Templates (no PII, <=120 chars, no >4 digit runs) ->       |
|     Two-Step Grounded Search -> SSRF-Safe Single-Hop Vertex Redirect Check  |
|     -> Server-Computed Evidence Status & Official Domain Allowlist          |
|  7. Closed ToolRegistry (6 allowlisted tools, best-effort PII redaction)    |
|  8. Replay Mode Endpoint (POST /api/demos/replay/:demoId — synthetic only)  |
+-----------------------------------------------------------------------------+
```

---

## 9. HTTP API Surface & Key Modules

| Route | Purpose | Security & Isolation Controls |
|---|---|---|
| `GET /api/health` | Runtime, `llmMode`, `geminiKeyPresent`, `groundingAvailable` | Never returns secret values |
| `GET /api/capabilities` | Feature flags (`verificationUiEnabled`, etc.), payload limits, verified helplines | Validated by `CapabilitiesSchema` |
| `POST /api/cases/analyze` | Multimodal intake, triage, Lane A extraction, domain guardrails | Rate limit, `adultConfirmed: true`, `<18 MB` cap, 90s timeout, abort propagation |
| `GET /api/cases/:caseId` | Fetch session-owned case | Rate limit + `HttpOnly` cookie check (`403` cross-session) |
| `PATCH /api/cases/:caseId/facts/:factId` | Edit/confirm fact & run incremental DAG | Rate limit + session check (`403`); marks downstream stale |
| `PATCH /api/cases/:caseId/contradictions/:contradictionId` | Resolve contradiction & recompute | Rate limit + session check (`403`) |
| `PATCH /api/cases/:caseId/clarifications/:questionId` | Answer clarification (incl. Patch F escalation) | Rate limit + session check (`403`) |
| `PATCH /api/cases/:caseId/location` | Record explicit user-confirmed emergency location | Rate limit + session check (`403`) |
| `POST /api/cases/:caseId/verify` | Execute Lane B official-source verification | Rate limit + session check (`403`) + explicit `approve: true` (Patch G #2) |
| `POST /api/cases/:caseId/tools/execute` | Closed `ToolRegistry` execution & redaction | Rate limit + session check (`403`) + allowlist & `userConfirmedOpen` checks |
| `POST /api/demos/replay/:demoId` | Bind synthetic Replay Demo (`civic`/`healthcare`/`emergency`) to session | Rate limit + `CaseSchema.parse()`, zero live API calls, `replayMode: true` |
| `DELETE /api/session` | Instant DPDP erasure | Deletes RAM session & PII entity map, clears cookie (`Max-Age=0`) |

---

## 10. Canonical Data Contract (`src/shared/schemas.ts`, `schemaVersion: "3.0.0"`)

- Shared Zod schemas enforce `CaseSchema`, `FactSchema`, `ContradictionSchema`, `EvidenceSchema`, `ActionSchema`, `ClarificationQuestionSchema`, `SafetyNoticeSchema`, `LaneAOutputSchema`, `AudioSttOutputSchema`, `IncrementalRecomputeOutputSchema`, and `CapabilitiesSchema` at all server boundaries.
- `exportCaseJsonSchema()` exports canonical JSON Schema directly via native Zod v4 `z.toJSONSchema(CaseSchema)` (verified in `probes/phase0.test.ts`).
- `SessionStore` (`src/server/services/sessionStore.ts`) enforces `MAX_ACTIVE_SESSIONS`, `MAX_TOTAL_RAM_MB`, sliding-window rate limits, TTL sweep (`purgeExpired`), and `onSessionPurged` PII-map cleanup.
