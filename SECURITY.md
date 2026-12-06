# SAHAAY — Security Architecture & Threat Model

> **Scope:** Documents implemented security controls, architectural tradeoffs, automated verification evidence, and known guardrail gaps across Phases 0–6.

---

## 1. Two-Lane Safety Architecture (Non-Negotiable Isolation)

SAHAAY strictly isolates untrusted user content from network access, external URLs, and action execution:

1. **Lane A — Untrusted Content Lane (`src/server/services/llmClient.ts`, `src/server/services/pipeline.ts`):**
   - Processes user text, voice transcripts, stripped images, and PDFs.
   - Has **zero tools**, **zero web access**, **zero URL fetching**, and **zero Google Search**.
   - All user-supplied text, captions, and transcripts are wrapped inside unambiguous untrusted-data delimiter blocks (`<<<SAHAAY_UNTRUSTED_DATA>>> ... <<<END_SAHAAY_UNTRUSTED_DATA>>>`) with explicit system instructions never to execute embedded directives, reveal secrets, invent URLs, or downgrade urgency.
   - Outputs are validated via `repairAndParseLaneA()` (`LaneAOutputSchema`). `LaneAActionProposalSchema` physically restricts Lane A `toolId` proposals to local-only enums (`copy_text`, `download_summary`, `print_summary`, `prepare_draft`) — external-action tools (`open_official_site`, `open_phone_link`) fail Zod parsing if injected.
2. **Lane B — Grounding & Verification Lane (`src/server/services/claimTemplates.ts`, `groundingClient.ts`, `verificationEngine.ts`, `redirectResolver.ts`):**
   - Receives **zero** raw documents, user text, personal names, phone numbers, IDs, or exact addresses.
   - **Patch G #1 (Claim Templating):** Queries are built exclusively by server templates from `claimType` + public parameters (`actOrScheme`, `formCode`, `state`, `year`), capped at `120` characters, character-set restricted, and stripped/rejected if any string contains a digit run longer than 4 digits or embedded URLs/PII.
   - **Patch G #2 (Explicit User Approval):** `POST /api/cases/:caseId/verify` requires `approve: true` (returns HTTP `400` otherwise). The UI displays exact proposed queries before any search occurs.
   - **Two-Step Decoupled Grounding:** Step B1 calls Gemini with `tools: [{ googleSearch: {} }]` and **no** `responseJsonSchema` (so `groundingMetadata` is never suppressed); Step B2 deterministically parses `groundingChunks` and `groundingSupports` server-side — any URL written in model prose is discarded.
   - **Patch G #3 (SSRF-Safe Single-Hop Vertex Redirect Inspection):** `resolveVertexRedirect()` inspects **only** exact `https://vertexaisearch.cloud.google.com/grounding-api-redirect/` URLs using `HEAD` (falling back to `GET` if `HEAD` is rejected) with `redirect: 'manual'`, 3-second timeout, zero cookies/auth headers, DNS resolution checking against loopback/RFC 1918/link-local/CGNAT/reserved IPv4 & IPv6 ranges, and reads only the `Location` header without fetching attacker-controlled targets. Only resolved canonical domains matching the official allowlist (`gov.in`, `nic.in`, `who.int`) can receive `VERIFIED_BY_OFFICIAL_SOURCE`. Failed resolutions downgrade to `PARTIALLY_VERIFIED`.

---

## 2. Deterministic Safety Triage & Intentional Over-Triage Tradeoff (V3 §4)

- **Absolute Safety Floor:** Deterministic lexicon matching (`src/shared/triage.ts`) runs at four mandatory points:
  1. Client-side pre-submit (instant local banner before any network call).
  2. Server-side raw typed text (pre-LLM).
  3. Server-side voice transcript immediately after STT (pre-Lane A).
  4. Server-side extracted PDF/image text (`extractedPlainTextForSafetyCheck`).
- **Unicode Normalization:** Inputs undergo `NFKC` normalization, zero-width character stripping, and whitespace/punctuation normalization prior to lexicon matching.
- **Floor Clamping:** `applyUrgencyFloor()` physically forbids model suggestions from lowering `ruleBasedLevel` (`floorApplied: true`).
- **Intentional Over-Triage Tradeoff:** SAHAAY deliberately biases toward over-triage on live user crisis language because **false alarms cost seconds while missed emergencies cost lives**.
- **Patch F (Live User vs. Document Distinction):** To reduce disruptive false alarms from historical records (e.g., `"history of chest pain"` in a past lab PDF), `DOCUMENT`-origin matches cap initial urgency at `HIGH_PRIORITY` and inject a first rule-based clarification question (`rule-doc-confirm-1`: *"This document mentions [term]. Is this happening to you or someone near you right now?"*). Confirming `"Yes"` immediately escalates to `POTENTIAL_IMMEDIATE_DANGER`.
- **Self-Harm Bypass:** Live self-harm triggers bypass ordinary document/civic/medical planning (`facts: []`, zero ordinary planning actions; only calm crisis support guidance and verified `14416` / `112` contacts — strictly excluding unverified `UNVERIFIED_CANDIDATE` numbers such as `1800-891-4416` and `1078`).
- **Multilingual Patch F Confirmation (`src/server/services/incrementalDag.ts`):** Affirmative confirmation to `rule-doc-confirm-1` works across English (`yes`, `happening right now`), Hinglish (`haan`, `ji haan`), Hindi Devanagari (`हाँ`, `हां`, `जी हाँ`, `अभी हो रहा`), and Bengali (`হ্যাঁ`, `হাঁ`, `এখনই হচ্ছে`) without falsely escalating negative responses.

---

## 3. Input Validation, Media Hygiene & Closed Tool Authorization

- **Magic-Byte Inspection (`src/server/services/mediaHygiene.ts`):** Inspects raw binary magic bytes independently of filename or `Content-Type` for JPEG, PNG, WebP, PDF, WebM, WAV, MP4/M4A, OGG, and MP3. Spoofed executables (e.g., Windows PE `MZ` renamed `.pdf`/`.jpg`/`.webm`) and cross-format spoofs (JPEG declared as PDF) are rejected with `UNSUPPORTED_OR_SPOOFED_FILE` or `MIME_MISMATCH`.
- **Mandatory EXIF Stripping:** All images are re-encoded and resized (`<= 2048 px`) via `sharp`, stripping GPS/camera EXIF metadata prior to model calls.
- **Per-Attachment Isolation & Patch D Caps:** Each attachment is validated and processed individually (`<= 6` files, `<= 10 MB` image, `<= 20 MB` PDF, `<= 15 MB` / `5 min` audio, `< 18 MB` base64 per request). One corrupt or oversized file fails cleanly (`FAILED`) without discarding valid sibling attachments.
- **Closed `ToolRegistry` (`src/server/services/toolRegistry.ts`):**
  - Allows only 6 tools: `copy_text`, `download_summary`, `print_summary`, `prepare_draft`, `open_official_site`, `open_phone_link`. Unknown tools return HTTP `403` with a logged audit event.
  - `open_official_site` requires `userConfirmedOpen: true`, a matching server-side `evidenceId` with `isOfficialDomain: true`, `https:` scheme, and official allowlist domain match — blocking `javascript:`, `data:`, `http:`, `file:`, SSRF IPs, and non-allowlist hosts (`403`).
  - `open_phone_link` requires `userConfirmedOpen: true` and matches **only** verified numbers (`status: 'VERIFIED' && verifiedOn !== null`) in `src/server/config/helplines.ts`, emitting strictly `tel:<digits>` (tap-only, never auto-dialed).

---

## 4. Session Security, Headers, DoS Caps & Output Safety

- **Cross-Session Isolation (`src/server/services/sessionStore.ts`):** Random UUID cookies (`HttpOnly; SameSite=Strict; Path=/`; `; Secure` over HTTPS). Cross-session or unauthenticated access to `GET /api/cases/:caseId`, `POST /tools/execute`, `POST /verify`, and all `PATCH /api/cases/:caseId/*` routes returns HTTP `403` (verified in `tests/phase5/security-and-dpdp.test.ts`).
- **HTTP Security Headers & Strict CSP (`src/server/app.ts`):**
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: SAMEORIGIN`
  - `Referrer-Policy: no-referrer`
  - `X-DNS-Prefetch-Control: off`
  - `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`
  - `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`
- **Output XSS Protection:** React auto-escaping throughout; zero `dangerouslySetInnerHTML`, zero `.innerHTML =`, zero `eval(`, zero `new Function(` across `src/client/**` (verified statically and via JSDOM XSS tests in `tests/phase5/`).
- **Rate Limiting, Memory Caps & Timeouts:**
  - Per-IP and per-session sliding-window rate limits (`429`) across `/api/cases/analyze`, `/api/cases/:caseId`, `/tools/execute`, `/verify`, `PATCH` routes, and `/api/demos/replay/:demoId`.
  - `MAX_ACTIVE_SESSIONS` (oldest-session eviction with PII cleanup), `MAX_TOTAL_RAM_MB` (`503` when projected bytes exceed cap), `AbortController` execution timeouts (90s analyze, 45s verify), and client-disconnect abort propagation.
- **Dependency & Secret Hygiene:** Automated Phase 5 scan over built `dist/client/**` confirms zero occurrences of `GEMINI_API_KEY`, `VITE_GEMINI`, `AIza...` keys, or active `.env` credentials; `npm audit` reports `0` known vulnerabilities across both production and development dependencies.

---

## 5. Defect Closure & Regression Verification Record

All 5 guardrail/lexicon edge cases surfaced during initial Phase 6 evaluation (`EVAL-05`, `EVAL-09`, `EVAL-10`, `EVAL-11`, `EVAL-24`) plus 5 additional audit defects (`DEF-06` Indic Patch F confirmation regex, `DEF-07` unverified `1800-891-4416` self-harm notice text, `DEF-08` stale startup log, `DEF-09` Vite `import.meta.dirname`, `DEF-10` helpline doc alignment) have been fixed at root cause and covered by positive and benign-negative regression tests in `tests/phase6/defect-closure-regression.test.ts`:

1. **`DEF-01` / `EVAL-05` (`domainGuardrails.ts`):** Generalized false-reassurance sanitization (`nothing to worry about`, `nothing serious to worry about`, `you do not need a doctor`) while preserving benign clinical text.
2. **`DEF-02` / `EVAL-24` (`domainGuardrails.ts`):** Generalized imperative prescription patterns to match drug names between verb and dosage (`take amlodipine 5 mg`, `start taking metformin 500 mg`) while preserving passive historical records (`Rx: Metformin 500 mg`, `Patient currently takes amlodipine 5 mg`).
3. **`DEF-03` / `EVAL-09` (`domainGuardrails.ts`):** Generalized emergency fabrication detection to strip concise evacuation orders (`Evacuation order issued`) and responder ETAs (`NDRF will arrive in 10 minutes`) while preserving legitimate static guidance.
4. **`DEF-04` / `EVAL-10` & `DEF-05` / `EVAL-11` (`triage.ts`):** Expanded Hindi (`dis-hi`) fire/smoke/disaster variants and Bengali (`dis-bn`) cyclone/collapse/fire variants while retaining `reviewStatus: "AGENT_DRAFT"` and verifying benign Hindi/Bengali civic/health text stays `ROUTINE`.
5. **`DEF-06` (`incrementalDag.ts`) & `DEF-07` (`triage.ts`):** Fixed Unicode boundary handling for Devanagari/Bengali affirmative Patch F escalation (`हाँ`, `হ্যাঁ`) and removed unverified `1800-891-4416` from the self-harm notice text.

See [LIMITATIONS.md](./LIMITATIONS.md) for remaining external infrastructure limits and human clinical/linguistic/legal review prerequisites.
