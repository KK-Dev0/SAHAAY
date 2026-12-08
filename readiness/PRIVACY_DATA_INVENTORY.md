# SAHAAY — Privacy Data Inventory & Data-Flow Audit

> **Authoritative Companion:** [PRIVACY.md](../PRIVACY.md)
> **Classification:** **`VERIFIED` (Code-Level Technical Data Inventory) / `PENDING REVIEW` (External DPDP Legal Review & Third-Party Processor DPA)**

---

## 1. Complete Personal-Data Inventory (Verified Against Working Tree)

| Data Element | Collected? | Source / Entrypoint | Purpose | Where Processed | Who Can Access | Retention / Storage | Deletion Mechanism |
|---|---|---|---|---|---|---|---|
| **Typed case text & optional captions** | Yes (user-submitted) | `POST /api/cases/analyze` (`AnalyzeCaseRequestSchema`) | Deterministic triage, Stage 2A scope check, Lane A structured extraction | Browser pre-triage -> Express RAM -> Google Gemini API (`generateContent`) | Owning session cookie holder; Google Gemini API per billing tier terms | Ephemeral RAM only (`SessionStore.liveSessions`, TTL 30 min); raw text not stored separately once structured | `DELETE /api/session`, `purgeExpired()`, empty-session failure rollback, process exit |
| **Uploaded images (JPEG/PNG/WebP)** | Optional (`<= 6` files, `<= 10 MB`) | `POST /api/cases/analyze` | Visual extraction of uploaded notices | Client resize (`<= 2048px`) -> Server `sharp` EXIF strip (`mediaHygiene.ts`) -> inline base64 to Gemini API | Same as above | Raw & stripped buffers nulled immediately after API call ([pipeline.ts:214, 307, 378](../src/server/services/pipeline.ts#L378)); **never written to disk or DB** | Immediate RAM release + session purge |
| **Uploaded PDFs** | Optional (`<= 20 MB`, `<18 MB` base64) | `POST /api/cases/analyze` | Document fact extraction & safety triage | Server magic-byte check -> inline base64 to Gemini API | Same as above | Discarded immediately after extraction ([pipeline.ts:378](../src/server/services/pipeline.ts#L378)) | Immediate RAM release + session purge |
| **Voice recordings / audio clips** | Optional (`<= 15 MB` / 5 min) | `POST /api/cases/analyze` | Speech-to-text (`transcribeAudio`) + post-STT triage + extraction | Browser `MediaRecorder` -> Server magic-byte check -> Gemini API | Same as above | Binary audio discarded immediately after STT ([pipeline.ts:272](../src/server/services/pipeline.ts#L272)); resulting `voiceTranscripts` stay in RAM `CaseRecord` until expiry/erasure | `DELETE /api/session`, TTL sweep |
| **Structured `CaseRecord` & `KnownPiiEntities`** | Derived | `runPhase1Pipeline`, `PATCH /api/cases/:caseId/*` | Display workspace, edits, redacted exports | Express RAM (`SessionStore` + `casePiiMap` / `sessionPiiIds` at [app.ts:321-328](../src/server/app.ts#L321-L328)) | Strictly owning session cookie (`403` cross-session) | RAM only, max `SESSION_TTL_MINUTES` (default `30` min) | `DELETE /api/session`, `purgeExpired`, `onSessionPurged` clears `casePiiMap` |
| **User-confirmed emergency location** | Optional (disabled when `PILOT_MODE=true`) | `PATCH /api/cases/:caseId/location` | Display & shareable incident summary | Express RAM (`caseRecord.confirmedLocation`) | Owning session only | RAM only, max 30 min (never inferred from EXIF/GPS) | `DELETE /api/session`, TTL sweep |
| **Opaque Pilot Invitation Code** | Only when `PILOT_MODE=true` | `X-Pilot-Invite-Code` header / `pilotInviteCode` | Invited-participant access without collecting user IDs/PII | Constant-time SHA-256 comparison in memory ([app.ts](../src/server/app.ts)); optional SHA-256 hash set for `PILOT_SINGLE_USE_INVITES=true` ([sessionStore.ts](../src/server/services/sessionStore.ts)) | Never stored in `CaseRecord`, cookies, or logs | Transient request memory only (or one-way SHA-256 hash in RAM if single-use mode enabled) | Discarded immediately / process exit |
| **Session cookie (`sahaay_session`)** | Yes (committed only on successful save) | `SessionStore.commitSessionCookie` ([sessionStore.ts:258-268](../src/server/services/sessionStore.ts#L258-L268)) | Session isolation (`live` vs `replay` pools) | Browser cookie (`HttpOnly; SameSite=Strict; Path=/`; `Secure` over trusted HTTPS via `isTrustedHttpsRequest`) | Browser + SAHAAY server only | Session cookie / max 30 min server-side | Expired via `Max-Age=0` on `DELETE /api/session` |
| **Client IP address** | Transient (in-memory) | `req.ip` (respects `TRUST_PROXY`) | Bounded anti-reset DoS rate limiting (`ip:<addr>`) | Express RAM (`SessionStore.rateHits`, max `5000` buckets) | Server memory only (never logged by app) | Pruned after 60-second window by `purgeExpired()` ([sessionStore.ts:108-137](../src/server/services/sessionStore.ts#L108-L137)) | Automatic 60s window pruning |
| **Browser `sessionStorage` local drafts & UI prefs** | Local browser only | `App.tsx` (`sahaay:drafts:<caseId>`) | Preserve drafts on error/reload; font/plain-language prefs | User browser only | User browser only | Tab session lifetime | Cleared on `DELETE /api/session` or tab close |
| **De-identified Lane B queries** | Optional (user-approved) | `POST /api/cases/:caseId/verify` (`approve: true`) | Official-source rule lookup | Server template (`claimTemplates.ts`) -> Gemini Search Grounding (if billing active) | Public scheme terms only (**zero PII, zero >4-digit runs, zero healthcare patient data**) | Recorded on `Evidence.queryUsed` in RAM | `DELETE /api/session`, TTL sweep |
| **Operational failure logs (`SAHAAY_ANALYZE_FAILURE`)** | Operational telemetry only | `buildAnalyzeFailureLog` ([app.ts:175-235](../src/server/app.ts#L175-L235)) | Diagnose upstream `503`/`429` outages | Container `stderr` (Render / Cloud Run logs) | Infrastructure operators | Per hosting log retention | **Zero PII, zero case text, zero filenames, zero API keys, zero invite codes, zero raw provider text** (`VERIFIED`) |

---

## 2. Technical Audit of Privacy Controls

| Control | Audited File(s) | Classification & Result |
|---|---|---|
| **18+ & Pilot Consent Gates** | `src/client/App.tsx`, `src/server/services/pipeline.ts`, `src/server/app.ts` | `VERIFIED` — `adultConfirmed: false` rejected (`400`) before LLM; `pilotConsentConfirmed: true` also required when `PILOT_MODE=true`. *(Not verifiable parental consent under DPDP §9 — `PENDING REVIEW`.)* |
| **Session Isolation & `no-store`** | `src/server/services/sessionStore.ts`, `src/server/app.ts` | `VERIFIED` — Cross-session requests return `403`; `Cache-Control: no-store, max-age=0` on `/api` & `/api/*`; `GET /api/health` exposes zero config/secret-presence details. |
| **Server Logging Hygiene** | `src/server/index.ts`, `src/server/app.ts`, `tests/phase5/security-and-dpdp.test.ts`, `tests/phase6/analyze-diagnostic-logging.test.ts` | `VERIFIED` — Only safe startup summary, fail-closed startup errors, and strict allowlisted `SAHAAY_ANALYZE_FAILURE` metadata are logged. |
| **Best-Effort Redaction & Export** | `src/shared/piiScrubber.ts`, `src/server/services/toolRegistry.ts` | `VERIFIED` (best-effort) — Defaults ON (`redact: true`); redacts summary, fact labels and values, actions, and missing info; preview and `.txt` export match byte-for-byte; false-positive scholarship address defect closed. |
| **Instant Deletion & Failure Rollback** | `src/server/app.ts`, `src/server/services/sessionStore.ts`, `src/server/services/toolRegistry.ts` | `VERIFIED` — `DELETE /api/session` purges session, `casePiiMap`, `sessionPiiIds`, `ToolRegistry` case audit entries, `rateHits`, expires cookie, clears client drafts (`404` on all case endpoints); failed analyses roll back empty sessions (and unredeemed single-use invite hashes) immediately. |

---

## 3. Residual Privacy Risks & External Processor Disclosures

1. **Heuristic Redaction Limitations (`Patch I`):** Automated redaction (`piiScrubber.ts`) cannot guarantee 100% recall on uncommon names, typos, regional scripts, or bare locality names without suffixes. Users must inspect the preview before sharing.
2. **External Sub-Processor — Google Gemini API (`PENDING REVIEW` / `BLOCKED`):** Submitted text, voice clips, stripped images, and PDFs are transmitted to Google's Gemini API. Retention, abuse-monitoring logs, and training opt-out depend on billing tier and DPA terms — **verify Paid API / Cloud DPA terms with Indian legal counsel before processing real citizens' documents**.
3. **Minors' & Third-Party PII Inside Adult Civic Documents:** Household civic notices (ration cards, scholarship forms) frequently contain children's or relatives' personal details; Stage 2A must use synthetic or pre-de-identified documents until legal counsel clears real-document handling.
4. **Hosting Reverse-Proxy Access Logs:** Cloud Run / Render edge proxies log client IPs and request metadata; configure host log retention in line with DPDP legal counsel advice on Rule 6.
