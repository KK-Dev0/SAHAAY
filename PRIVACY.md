# SAHAAY — Privacy & Data-Handling Documentation

> **Important Notice:** This document describes SAHAAY's actual technical privacy controls as implemented in Phases 0–6. It is **not** a legal opinion or regulatory certification under India's Digital Personal Data Protection (DPDP) Act, 2023 or DPDP Rules, 2025. Qualified legal counsel must review the application before any public deployment.

---

## 1. Plain-Language Data Flow ("What Leaves Your Device")

1. **Before Submission:** Typed text, attached photos/PDFs, and recorded/uploaded voice clips remain strictly in your browser until you confirm you are 18+ and click **Organize & Find Safe Steps**. Pre-submit deterministic urgency triage runs locally inside the browser with zero network calls.
2. **On Submission (`POST /api/cases/analyze`):**
   - Only the text, voice clips, images, and PDFs explicitly attached to the active case are sent to the SAHAAY Express server.
   - Images undergo optional client-side `<canvas>` resizing (`max 2048 px` edge) and **mandatory server-side EXIF/metadata stripping** via `sharp` (`src/server/services/mediaHygiene.ts`) before any model request.
   - Each valid attachment is processed in its own inline request (`< 18 MB` base64 per Patch D) to the configured Gemini API (`@google/genai` `models.generateContent`). Raw binary file buffers are discarded from server RAM immediately after extraction and are never written to disk or database.
   - **No Gemini Files API 48-Hour Storage in MVP:** Because MVP files stay inline under the 18 MB base64 cap, SAHAAY does not upload user files to Gemini's remote Files API.
3. **Optional Official-Source Verification (`POST /api/cases/:caseId/verify`):**
   - Never runs automatically. Under Patch G #2, SAHAAY displays the exact de-identified search queries first and requires an explicit user tap on **Approve & Check Official Sources**.
   - Queries are constructed strictly from server-side templates (`claimType` + public parameters only: act/scheme name, form code, state, year; max 120 chars; digit runs `> 4` digits rejected) and scrubbed by a two-layer PII filter (`src/shared/piiScrubber.ts` + `src/server/services/claimTemplates.ts`). Healthcare cases emit **zero** patient-identifiable verification proposals.
4. **Replay Mode (`POST /api/demos/replay/:demoId`):**
   - Loads pre-built 100% synthetic cases locally in server RAM. **Zero** data leaves the server and zero live Gemini or Google Search requests are made.

---

## 2. Ephemeral Storage, Session Isolation & Instant Erasure

- **Zero Database / Zero User Accounts:** SAHAAY stores active cases strictly in ephemeral server RAM (`src/server/services/sessionStore.ts`) scoped to a random UUID session cookie (`HttpOnly; SameSite=Strict; Path=/`; `; Secure` over HTTPS).
- **Automatic Expiry & Eviction Cleanup:**
  - Sessions expire automatically after `SESSION_TTL_MINUTES` (default `30` minutes) via a periodic sweep timer (`purgeExpired`).
  - Both `purgeExpired()` and oldest-session eviction (`MAX_ACTIVE_SESSIONS`) invoke `onSessionPurged`, immediately deleting the session's `CaseRecord`s and associated in-memory `casePiiMap` / `sessionPiiIds` entries (`src/server/app.ts`).
- **Explicit User Erasure ("End Session & Delete All Data Now"):**
  - Invokes `DELETE /api/session`, immediately deleting the session and its PII entity map from server RAM, expiring the session cookie (`Max-Age=0`), revoking local attachment object URLs, clearing `sessionStorage` local drafts (`sahaay:drafts:<caseId>`), and resetting the client UI to Start / Input.
  - Subsequent requests for the deleted `caseId` return HTTP `404`.
- **Zero Sensitive Server Logging:** Server logs (`src/server/index.ts`) print only startup port/model status (`SAHAAY server listening...`) and startup error messages — never user prompts, voice transcripts, extracted PDF text, base64 payloads, locations, or API keys (verified statically in `tests/phase5/security-and-dpdp.test.ts`).

---

## 3. External Service Disclosure (Gemini API)

- When running with a live `GEMINI_API_KEY`, text, stripped images, PDFs, and audio clips are transmitted to Google's Gemini API for transcription and structured extraction; approved de-identified queries are sent to Gemini Search Grounding when billing is enabled (`GROUNDING_AVAILABLE=true`).
- **Retention & Training Terms:** Data retention, abuse monitoring, and model-training handling depend strictly on **Google's Gemini API terms and the operator's billing tier (Free Tier vs. Paid Tier)**. SAHAAY does **not** claim unverified zero-retention guarantees from external APIs, and surfaces this disclosure visibly on the **Privacy & Settings** screen.

---

## 4. DPDP Act 2023 / DPDP Rules 2025 Alignment & Phasing (Patch H)

SAHAAY incorporates privacy-by-design controls aligned with India's Digital Personal Data Protection Act, 2023 and DPDP Rules, 2025 (notified **13 November 2025**), while accurately reflecting statutory commencement dates verified as of **December 2026**:

| DPDP Rules 2025 Commencement Phase | Effective Date | Scope | Current Status (Dec 2026) |
|---|---|---|---|
| Phase 1 | 13 Nov 2025 | Rules 1, 2, 17–21 (Data Protection Board of India constitution & procedures) | In force |
| Phase 2 | 13 Nov 2026 | Rule 4 & Schedule I (Consent Manager registration & framework) | In force |
| Phase 3 | 13 May 2027 | Rules 3, 5–16, 22, 23 (Notice/consent, data principal rights, security safeguards, breach notification, erasure, children's data) | **Not yet in force** (commences 13 May 2027) |

**Implemented Controls:**
- **Standalone Plain-Language Notice (EN/HI/BN):** Displayed directly above the submit button before any data leaves the device.
- **18+ Confirmation Gate (Patch H):** Submission requires explicit `adultConfirmed: true` enforced both in the UI and on the server (`AnalyzeCaseRequestSchema` returns HTTP `400` with zero LLM call if false). Because an unauthenticated checkbox is not verifiable parental consent, SAHAAY does **not** claim lawful processing of children's personal data — handling minors' data requires further legal review (recorded in [LIMITATIONS.md](./LIMITATIONS.md)).
- **Instant Consent Withdrawal & Erasure:** One-click `End Session & Delete All Data Now` button on **Privacy & Settings**.
- **Grievance / Operator Contact Slot:** Configurable via `GRIEVANCE_CONTACT` environment variable and displayed on **Privacy & Settings** (defaults to an explicit placeholder instructing operators to configure real contact details before public launch).

---

## 5. Share-Safe Best-Effort Redaction Honesty (Patch I)

- On **Summary & Share**, the toggle **"Hide personal details (best effort)"** defaults to **ON** (`redact: true`) before `copy_text`, `download_summary`, and `print_summary`.
- The server-side scrubber (`src/shared/piiScrubber.ts`) masks Indian phone numbers, 12-digit Aadhaar-like numbers, PAN, GSTIN, emails, PIN codes, street-address patterns, and Lane A-detected person/location/ID strings.
- **Honest Limitation:** Pattern-based and LLM-assisted name/address redaction is **best-effort** and can miss uncommon names, misspelled identifiers, or sensitive details embedded inside prose. SAHAAY always displays a live preview of the redacted output alongside an explicit warning instructing the user to review the text carefully before sharing.
