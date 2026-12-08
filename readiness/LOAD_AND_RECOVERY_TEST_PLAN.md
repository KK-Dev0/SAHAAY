# SAHAAY — Safe Local Load, Capacity & Recovery Test Plan

> **Classification:** **`VERIFIED` (Local Single-Instance In-Process Tests Only) / `NOT TESTED` & `BLOCKED` (Staging Soak Test on Target Cloud Run Infrastructure)**
> **Scope Boundary:** All measurements below come from **safe local single-instance in-process tests** (`tests/readiness/load-and-resilience.test.ts` using `MockLlmClient` on `Node.js v24.20.0`, Windows x64). **In-memory single-instance tests do NOT establish distributed production scalability, multi-instance durability, or live Gemini API throughput.** No uncontrolled external load tests were run against Render or Google Gemini API.

---

## 1. Local Single-Instance Load & Resilience Test Results (`VERIFIED` — `2026-12-08`)

- **Test Suite:** [tests/readiness/load-and-resilience.test.ts](../tests/readiness/load-and-resilience.test.ts) (`6/6` tests passed)
- **Measured Conditions & Environment:** `Node.js v24.20.0`, Windows x64, `Vitest v5.1.2`, `MockLlmClient` + real `sharp` PNG sanitization + real Express `SessionStore`
- **Measured Suite Runtime:** `2738 ms` during full parallel 20-worker `npx vitest run` (`1607 ms` isolated single-file run)

| Test Scenario | Exact Test Conditions & Concurrency | Measured Result | Classification |
|---|---|---|---|
| **Atomic Pilot Capacity, 8-Way Final-Slot Race & Replay Isolation** | `pilotMode=true`, `pilotMaxConcurrentSessions=2`, 15 cookie-less `POST /api/demos/replay/civic` calls, then slot 1 occupied + 8 concurrent requests racing for slot #2 over `35 ms` async LLM | 15 replay calls -> `200 OK` (`activeLiveSessionCount() === 0`); 8-way race -> **exactly 1 winner (`200`), 7 rejected (`503`)**; active participant #1 preserved (`200`); slot freed on `DELETE /api/session` (`1423 ms` full-suite / `865 ms` isolated). | `VERIFIED` (local) |
| **Failed, Timed-Out, Aborted & Malformed Session Rollback** | 5 upstream `503` failures, empty case (`400`), 6 malformed JSON + 6 invalid schema requests, `25 ms` route timeout (`504`), plus `purgeExpired(+70s)` abandoned reservation sweep | `activeLiveSessionCount() === 0` after every failure path; zero leaked empty slots (`481 ms` full-suite / `381 ms` isolated). | `VERIFIED` (local) |
| **Rate-Limit Map Cap, Pruning & Anti-Reset Protection** | `maxRateBuckets=15`, `maxRequestsPerMinute=3`: throttled `ip:attacker` followed by 60 distinct spoofed keys in same 60s window; saturated 5-bucket table; `+61s` expiry sweep | Map size strictly `<= 15`; `ip:attacker` stayed throttled (`false`) throughout flood; saturated table failed closed (`false`); expired sweep cleared all buckets to `0`. | `VERIFIED` (local) |
| **25 Concurrent Isolated Sessions + 5 Concurrent `sharp` PNG Uploads** | `maxActiveSessions=30`, `maxRequestsPerMinute=500`, 25 simultaneous sessions (mixed `en-IN`/`hi-IN`/`bn-IN`, 5 with real 64x64 PNGs decoded by `sharp`) | All 25 `POST /api/cases/analyze` -> `200 OK`; cross-session read -> `403`; parallel `DELETE /api/session` -> `activeSessionCount() === 0`, `totalEstimatedBytes() === 0`; `p50 < 2000 ms`, `p95 < 5000 ms`, heap delta `< 120 MB` (`610 ms` full-suite / `273 ms` isolated). | `VERIFIED` (local) |
| **Burst Rate Limit (`429`), RAM Ceiling (`503`) & TTL Expiry** | `maxRequestsPerMinute=5` (8 requests); `maxTotalRamMb=0.0005`; `sessionTtlMs=25` + `purgeExpired(+1s)` | Requests 1–5 `200`, 6–8 `429`; over-RAM replay -> `503` with `0` orphaned sessions and `/api/health` still `200`; expired session purged (`404`). | `VERIFIED` (local) |
| **Transient `503` Retry Recovery & Real `index.ts` Graceful Shutdown** | Real `http.createServer(ctx.app)`, attempt 1 throws `503 UNAVAILABLE`, attempt 2 succeeds via `withTransientRetry`, followed by `attachGracefulShutdown` (`SIGTERM` + duplicate `SIGINT`) | Recovered to `200 OK` (`attempts === 2`); `attachGracefulShutdown` drained and closed listening server cleanly with exit code `0`. | `VERIFIED` (local) |

---

## 2. Production Bottlenecks & Capacity Envelope Analysis

1. **Upstream Gemini API Quotas & Transient Failures (Primary External Constraint):**
   - **Free Tier (`gemini-4-hydrogen`):** `5 RPM` cap + observed `503 UNAVAILABLE` failures. Unsuitable for concurrent cohorts.
   - **Paid Tier:** Higher RPM/TPM quotas and Paid API / Cloud DPA terms, **but Paid Tier does NOT eliminate upstream `503` capacity shedding or transient provider outages**; each attachment triggers 1 Gemini call (`pipeline.ts`, Patch D), so retries, draft preservation, monitoring, and Replay Mode fallback remain mandatory.
2. **Container RAM (`sharp` Image Decoding & `SessionStore`):**
   - Up to 6 images (`<= 10 MB` compressed each) plus `MAX_TOTAL_RAM_MB=128`. Render Free Tier (`512 MB`) risks OOM under concurrent multi-image traffic; target Cloud Run deployment proposes `1–2 GiB` RAM.
3. **Single-Instance In-Memory Boundary:**
   - `SessionStore` is single-process RAM only. It does **NOT** provide multi-instance durability or distributed coordination. Horizontal scaling requires sticky routing or migration to an encrypted ephemeral Redis/Memorystore backend (`PROPOSED`, `NOT TESTED`).

---

## 3. Staging Soak Test Plan (`PROPOSED` / `NOT TESTED` — Required Before Level 3)

Execute only against a **dedicated paid staging environment** on target Cloud Run infrastructure:
1. **Steady-State Soak (60 minutes):** 10 virtual users running synthetic text + 1 MB JPEG + 200 KB PDF + `PATCH` + `DELETE` cycles (`15–30s` think time). Target: `>= 99%` non-provider-fault success, flat RSS memory (no monotonic leak), P95 `< 15s` excluding upstream anomalies.
2. **Controlled Upstream Fault Injection:** Verify graceful `503`/`429`/`504`, empty-session rollback, draft preservation, and zero PII in `SAHAAY_ANALYZE_FAILURE` logs.
3. **Container Restart / `SIGTERM` Drain Test:** Confirm `attachGracefulShutdown` ([src/server/index.ts:21-46](../src/server/index.ts#L21-L46)) drains in-flight connections cleanly.
