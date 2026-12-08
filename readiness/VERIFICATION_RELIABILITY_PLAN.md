# SAHAAY — Lane B Verification Reliability & Failure-Mode Plan

> **Authoritative Implementation:** [claimTemplates.ts](../src/server/services/claimTemplates.ts), [groundingClient.ts](../src/server/services/groundingClient.ts), [redirectResolver.ts](../src/server/services/redirectResolver.ts), [verificationEngine.ts](../src/server/services/verificationEngine.ts).
> **Classification:** **`VERIFIED` (Deterministic Mocked-Provider Tests) / `BLOCKED` & `NOT TESTED` (Live Google Search Grounding & Live Vertex Redirect Resolution)**
> **Honesty Rule:** All automated tests below use injected fake SDK models / mocked HTTP redirect fetchers. **Mocked provider tests do NOT establish live Gemini API or live Google Search Grounding reliability.** Live Search remains `BLOCKED` (`GROUNDING_AVAILABLE=false`) because billing is not enabled under project restrictions.

---

## 1. Deterministic Mocked Failure-Mode Verification Matrix (`VERIFIED` via Mocked Provider)

Executed in [tests/readiness/verification-reliability.test.ts](../tests/readiness/verification-reliability.test.ts) (direct tests of production `GeminiGroundingClient.searchClaim`, `resolveGroundingRedirect`, `verifySingleProposal`, and real HTTP `POST /api/cases/:caseId/verify`), `tests/phase3/lane-b-verification-server.test.ts`, and `eval/cases.ts` (`EVAL-33`..`36`):

| Failure / Edge Mode | Tested Layer (Mocked Provider) | Observed `groundingState` | Observed `Evidence.status` | `isOfficialDomain` | Classification |
|---|---|---|---|---|---|
| **Search Billing Disabled (`429`)** | `GeminiGroundingClient` + HTTP `/verify` | `UNAVAILABLE_NO_BILLING` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Unconfigured API Key / `available: false`** | `UnconfiguredGroundingClient` & `GeminiGroundingClient` | `UNAVAILABLE_NO_BILLING` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Provider `503 UNAVAILABLE`** | `GeminiGroundingClient` (`PROVIDER_UNAVAILABLE`) + HTTP `/verify` | `FAILED` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Provider Timeout / Abort** | `GeminiGroundingClient` (`TIMEOUT`) + HTTP `/verify` | `FAILED` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Network Failure (`ECONNREFUSED`)** | `GeminiGroundingClient` (`NETWORK_ERROR`) | `FAILED` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Null / Primitive Provider Response** | `GeminiGroundingClient` (`null`, `undefined`, string, number) | `FAILED` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Missing / Unexpected-Type `groundingChunks` & `groundingSupports`** | `GeminiGroundingClient` + `verifySingleProposal` + HTTP `/verify` | `AVAILABLE` | `UNVERIFIED` (prose URLs discarded) | `false` | `VERIFIED` (mock) |
| **Invalid Provider Metadata (`publishedAt`/`title`/`webSearchQueries`)** | `GeminiGroundingClient` & `verifySingleProposal` | `AVAILABLE` | `UNVERIFIED` | `false` | `VERIFIED` (mock) |
| **Unexpected Exception Thrown** | `GeminiGroundingClient` (non-Error/`null`) & `verifySingleProposal` | `FAILED` | `UNVERIFIED` (zero stack/secret leak) | `false` | `VERIFIED` (mock) |
| **Malformed / Unsafe URLs** | `resolveGroundingRedirect` (`javascript:`, `http:`, creds, loopback, `169.254.169.254`) | `AVAILABLE` | `PARTIALLY_VERIFIED` | `false` | `VERIFIED` (mock) |
| **Redirect Loops & Chained Vertex Redirects** | `resolveGroundingRedirect` + `verifySingleProposal` | `AVAILABLE` | `PARTIALLY_VERIFIED` (`canonicalUrl: null`) | `false` | `VERIFIED` (mock) |
| **Unsupported / Non-Official Domain** | `verifySingleProposal` (`tax-blog.example.org`) | `AVAILABLE` | `PARTIALLY_VERIFIED` | `false` | `VERIFIED` (mock) |
| **Outdated / Superseded Source** | `verifySingleProposal` | `AVAILABLE` | `OUTDATED_INFORMATION` | per domain (not verified) | `VERIFIED` (mock) |
| **Conflicting Sources** | `verifySingleProposal` (`15 days` vs `30 days`) | `AVAILABLE` | `CONFLICTING_INFORMATION` | per domain | `VERIFIED` (mock) |
| **Valid Mocked Vertex -> `.gov.in` Redirect** | `GeminiGroundingClient` + HTTP `POST /api/cases/:caseId/verify` | `AVAILABLE` | `VERIFIED_BY_OFFICIAL_SOURCE` | `true` | `VERIFIED` (mock only — **NOT live**) |

---

## 2. Production Hardening Applied

- **`GeminiGroundingClient.searchClaim` ([src/server/services/groundingClient.ts:74-245](../src/server/services/groundingClient.ts#L74-L245)):** Defensive validation of null/primitive responses, `candidates`, `groundingChunks`, `groundingSupports`, `groundingChunkIndices` (non-negative integers only), `webSearchQueries`, `text`, distinct `PROVIDER_UNAVAILABLE` (`502`/`503`/`504`) vs `NO_BILLING_429` vs `TIMEOUT` vs `NETWORK_ERROR`, sanitized non-leaking error messages, and optional injectable `modelsClient` for direct unit/HTTP testing.
- **`resolveGroundingRedirect` ([src/server/services/redirectResolver.ts:280-292](../src/server/services/redirectResolver.ts#L280-L292)):** Blocks redirect loops and chained redirects pointing back to `vertexaisearch.cloud.google.com` or the original URL.
- **`verifySingleProposal` ([src/server/services/verificationEngine.ts:94-225](../src/server/services/verificationEngine.ts#L94-L225)):** Catches unexpected exceptions from `groundingClient.searchClaim` and guards all array/date metadata fields against invalid provider types without fabricating verification.

---

## 3. Live Provider Observation Record (`BLOCKED` / `NOT TESTED` Live)

| Field | Value |
|---|---|
| **Provider / SDK** | Google Gemini API via `@google/genai@3.7.0` |
| **Prior Live Free-Tier Probe** | Phase 0 & Phase 3 probes (`ARCHITECTURE.md` §5, `LIMITATIONS.md` §3.1): `tools: [{ googleSearch: {} }]` returned HTTP `429 RESOURCE_EXHAUSTED` (`NO_BILLING_429`). |
| **Current Live Status** | **`BLOCKED` / `NOT TESTED` live** — `GROUNDING_AVAILABLE=false`; billing must NOT be enabled under project restrictions. |
| **Unverified Live Dependency** | Live `vertexaisearch.cloud.google.com/grounding-api-redirect/...` `HEAD`/`GET` `Location` behavior against real `.gov.in`/`.nic.in` portals cannot be confirmed until an authorized billed staging project runs `probes/phase3-grounding-smoke.ts`. |

---

## 4. Proposed Live Verification Smoke Gate (`PROPOSED` — Requires Authorized Billed Staging Project)

1. Run `probes/phase3-grounding-smoke.ts` against a billed staging API key on 3 synthetic public civic queries (`GST DRC-01`, `India 112 ERSS`, `National Scholarship Portal`).
2. Confirm real `groundingChunks`, `groundingSupports`, and single-hop Vertex `Location` redirects resolve within `3,000 ms` without false `VERIFIED_BY_OFFICIAL_SOURCE` labeling.
3. Monitor `POST /api/cases/:caseId/verify` latency (route timeout `45,000 ms`, SDK timeout `25,000 ms`, redirect timeout `3,000 ms`). Note that paid APIs still experience transient `503`/timeout errors; `UNVERIFIED` fallback remains permanent.
