# SAHAAY — Data Retention & Deletion Schedule

> **Architecture Baseline:** Zero database, zero user accounts, zero server-disk file persistence. All case data resides strictly in ephemeral server RAM (`SessionStore` + `casePiiMap`).
> **Classification:** **`VERIFIED` (In-App Ephemeral Retention & Erasure) / `BLOCKED` (Host Log Retention & Gemini Processor DPA Configuration)**

---

## 1. Retention & Automatic Erasure Schedule

| Data Store / Artifact | Retention Period | Purge Trigger | Classification & Verification |
|---|---|---|---|
| **Raw uploaded image/PDF/audio binary buffers** | **Seconds** (duration of single extraction call) | Explicitly nulled (`sanitized = undefined`) in `finally` / post-STT blocks ([pipeline.ts:214, 272, 307, 337, 378](../src/server/services/pipeline.ts#L272)) | `VERIFIED` (`tests/phase1/server-integration.test.ts`, `tests/phase2/voice-and-dag-server.test.ts`) |
| **Empty/abandoned live session reservations** | **0 seconds on failure** (or max `65s` if orphaned) | Immediate `releaseEmptySession()` in `finally` on every failure/timeout/abort/scope-reject path ([app.ts:857-862](../src/server/app.ts#L857-L862)) + abandoned-empty sweep in `purgeExpired()` ([sessionStore.ts:108-123](../src/server/services/sessionStore.ts#L108-L123)) | `VERIFIED` (`tests/readiness/load-and-resilience.test.ts`) |
| **Active `CaseRecord` in server RAM (`liveSessions` / `replaySessions`)** | **Max 30 minutes** sliding inactivity TTL (`SESSION_TTL_MINUTES=30`) or instant on user deletion | Periodic 60-second `purgeExpired()` sweep ([sessionStore.ts:87, 108-137](../src/server/services/sessionStore.ts#L87)) OR `DELETE /api/session` OR `attachGracefulShutdown` (`SIGTERM`/`SIGINT`) | `VERIFIED` (`tests/phase5/security-and-dpdp.test.ts`, `tests/readiness/security-and-governance.test.ts`, `tests/readiness/load-and-resilience.test.ts`) |
| **In-memory `casePiiMap` & `sessionPiiIds`** | Identical to parent session (`<= 30 min`) | `onSessionPurged` callback fires on TTL expiry, eviction, empty rollback, and `DELETE /api/session` ([app.ts:321-328](../src/server/app.ts#L321-L328)) | `VERIFIED` (`tests/readiness/security-and-governance.test.ts`) |
| **In-memory rate-limit IP/session buckets (`rateHits`)** | **60 seconds** sliding window (bounded `<= 5000` buckets) | Pruned deterministically inside `purgeExpired()` and immediately on session deletion/eviction ([sessionStore.ts:100-137, 458](../src/server/services/sessionStore.ts#L100-L137)) | `VERIFIED` (`tests/readiness/security-and-governance.test.ts`, `tests/readiness/load-and-resilience.test.ts`) |
| **Browser `sahaay_session` cookie** | Session cookie (server rejects after 30 min; committed only on successful save) | Overwritten with `Max-Age=0` on `DELETE /api/session` ([sessionStore.ts:458-477](../src/server/services/sessionStore.ts#L458-L477)) | `VERIFIED` (`tests/phase5/security-and-dpdp.test.ts`) |
| **Browser `sessionStorage` local drafts (`sahaay:drafts:<caseId>`)** | Active browser tab session | Cleared immediately on **End Session & Delete All Data Now** or closing the browser tab | `VERIFIED` (`tests/phase6/replay-demos-ui.test.tsx`) |
| **Server operational logs (`stdout`/`stderr`)** | **Proposed `<= 30` days** (or 1 year if required by Indian legal counsel for DPDP Rule 6 security logs; zero PII content) | Platform log-retention policy (Render / Google Cloud Logging) | `PROPOSED` / `BLOCKED` (host config + legal review) |
| **Google Gemini API transient processing** | Governed by Google Gemini API terms & billing tier | Operator must verify Paid API / Cloud DPA terms before pilot & public launch | `BLOCKED` / `PENDING REVIEW` (legal + billing) |
| **External pilot consent forms & feedback logs (offline)** | **Proposed: Pilot duration + 90 days** max (pseudonymized only; zero raw case uploads) | Pilot Sponsor manual secure destruction + destruction certificate | `PROPOSED` |

---

## 2. User-Initiated Instant Deletion Verification Procedure (`VERIFIED`)

1. Open **Privacy & Settings** -> click **End Session & Delete All Data Now**.
2. Browser sends same-origin `DELETE /api/session` (validated by full-origin CSRF middleware at [app.ts:374-496](../src/server/app.ts#L374-L496)).
3. Server deletes session from `liveSessions`/`replaySessions`, invokes `onSessionPurged(sid)` clearing `casePiiMap`/`sessionPiiIds`, deletes `rateHits` for `session:<sid>`, and returns `Set-Cookie: sahaay_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` (+ `; Secure` over trusted HTTPS).
4. Client revokes attachment blob URLs, clears `sessionStorage` drafts, clears any entered pilot invite code in React state, and resets UI state.
5. Replaying `GET /api/cases/:caseId`, `PATCH /api/cases/:caseId/*`, `POST /api/cases/:caseId/verify`, or `POST /api/cases/:caseId/tools/execute` returns **HTTP `404`**.

---

## 3. Residual Persistence Note
- SAHAAY creates **no** server-side backups of user case data (zero disk/database persistence by design). Backups apply solely to source code, infrastructure configuration, and anonymized governance artifacts.
- Container crashes or restarts immediately wipe all in-memory sessions (single-instance ephemeral design — does not provide multi-instance durability).
