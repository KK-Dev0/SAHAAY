# SAHAAY — Pilot Operations Runbook

> **Audience:** Technical Operator, Pilot Facilitator, and On-Call Support Contact (`[APPOINT_BEFORE_PILOT]`).
> **Classification:** **`PROPOSED` (Runbook Procedures) / `VERIFIED` (Fail-Closed Technical Guards) / `BLOCKED` (Operator Appointment & Paid Infrastructure)**
> **Critical Rule:** `PILOT_MODE` remains **`false` by default**. When `PILOT_MODE=true`, the server **fails closed at startup** (`STARTUP_FAIL_CLOSED`) if `GRIEVANCE_CONTACT` is invalid/placeholder, `PILOT_INVITE_CODES` is missing, or `PILOT_MAX_CONCURRENT_SESSIONS` exceeds `10`.

---

## 1. Pre-Pilot Launch Checklist (`PROPOSED` — Operator Must Verify Every Item)

1. **Environment Variables (Server-Side Secrets Manager / Cloud Run — NEVER commit or log):**
   - `NODE_ENV=production`
   - `PILOT_MODE=true` *(keep `false` until every Level 2 gate is approved)*
   - `PILOT_MAX_CONCURRENT_SESSIONS=10` *(must be integer `1..10`; server fails closed otherwise)*
   - `PILOT_INVITE_CODES=<comma-separated opaque invite tokens >= 8 chars — issued offline by Pilot Sponsor>`
   - `GRIEVANCE_CONTACT=<Real monitored operational email and/or phone — server fails closed on placeholders or RFC 2606 domains>`
   - `PUBLIC_ORIGIN=https://<approved-pilot-hostname>` *(authoritative origin for CSRF validation)*
   - `TRUST_PROXY=1` *(single trusted platform reverse proxy on Cloud Run / Render; set `false` if direct)*
   - `MAX_TOTAL_RAM_MB=128`
   - `SESSION_TTL_MINUTES=30`
   - `MAX_REQUESTS_PER_MINUTE=30` *(increase cautiously only if a supervised shared-office NAT cohort triggers false-positive `429`s; never disable rate limiting)*
   - `GEMINI_API_KEY=<server-side secret on Paid/DPA-verified tier — never commit or log>`
   - `GEMINI_MODEL_FAST=gemini-4-hydrogen` / `GEMINI_MODEL_STRONG=gemini-4-hydrogen`
   - `GROUNDING_AVAILABLE=true` **only** after live Search billing smoke verification; otherwise `false`
   - `API_CLIENT_TOKEN` *(optional; leave unset unless an authorized non-browser client needs missing-Origin access)*
2. **Pre-Flight Smoke Check:**
   - Inspect **protected server startup logs (`stdout`)** — confirm startup succeeded without `SAHAAY_STARTUP_ERROR` / `STARTUP_FAIL_CLOSED` and logged `pilotMode=true, grievanceContactConfigured=true`.
   - Call `GET /api/health` -> verify HTTP `200` and minimal JSON `{ "ok": true, "status": "healthy" }` (zero secret-presence, session-cap, or config fields exposed).
   - Call `GET /api/capabilities` -> verify `featureFlags.healthcareModuleEnabled === false`, `featureFlags.emergencyModuleEnabled === false`, and `pilotScope.enabled === true`.
   - Confirm HTTPS/TLS is active and `Strict-Transport-Security`, `Cache-Control: no-store, max-age=0`, and `Content-Security-Policy` headers are present.
   - Verify single-instance warm deployment (`--min-instances=1 --max-instances=1`) so ephemeral RAM sessions are neither wiped by sleep nor split across replicas.

---

## 2. Monitoring Indicators & Daily Checks (`PROPOSED`)

| Indicator | Source | Healthy Range | Alert / Action Threshold |
|---|---|---|---|
| Service health | `GET /api/health` (every 60s) | HTTP `200`, `{"ok":true,"status":"healthy"}` | Non-200 for `>= 2` min -> page Technical Operator |
| Upstream AI failures | Protected `stderr` JSON `"event":"SAHAAY_ANALYZE_FAILURE"` | `< 5%` of analyze calls | `>= 20%` over 30 min (or sustained `upstreamHttpStatus: 503`/`429`) -> switch pilot drills to Replay Mode / pause live intake |
| Pilot capacity rejections | HTTP `503` (`Pilot session capacity reached`) | `0` during scheduled sessions | Repeated rejections -> stagger sessions (do NOT raise cap above `10` in Stage 2A) |
| Rate-limit rejections | HTTP `429` | Occasional isolated bursts only | Sustained `429` from supervised cohort NAT IP -> verify shared-office NAT concurrency |
| Support / Grievance inbox | Monitored `GRIEVANCE_CONTACT` channel | Reviewed `>= 2x/day` during pilot | Any safety/privacy complaint -> ack `<= 15 min` (SEV-1) or `<= 1 hr` (SEV-2) |

---

## 3. Troubleshooting Known Failure Modes

### A. `POST /api/cases/analyze` Returns HTTP `503`
1. Inspect protected runtime logs for `"event":"SAHAAY_ANALYZE_FAILURE"` (strict allowlisted metadata — zero PII/secrets):
   - Check `upstreamHttpStatus`, `providerErrorCode`, `providerStatus`, `model`, `attempts`, `elapsedMs`, `hasAttachments`.
2. **If `providerStatus: "UNAVAILABLE"` and `attempts: 2`:** Upstream Gemini capacity spike. Even Paid Tier APIs can experience transient `503` outages — pause live submissions for 5–10 minutes or switch to synthetic Replay Mode drills. Empty sessions are automatically rolled back on failure.
3. **If `errorName: "Error"` and `upstreamHttpStatus: null`:** Check whether `PILOT_CAPACITY_REACHED` or `SERVER_MEMORY_CAP_EXCEEDED` occurred. Ask finished participants to click **End Session & Delete All Data Now** or wait for 30-min TTL sweep.

### B. `POST /api/cases/analyze` Returns HTTP `429`
- If `providerStatus: "RESOURCE_EXHAUSTED"` in `SAHAAY_ANALYZE_FAILURE`: Gemini project RPM/TPM quota exhausted. Pause live intake until quota recovers.
- If no `SAHAAY_ANALYZE_FAILURE` log was emitted: `SessionStore` per-IP/per-session rate limit triggered (common when multiple supervised users share a single office Wi-Fi NAT IP). Pause 60 seconds or stagger submissions.

### C. Session Returns HTTP `404` Mid-Task
- Cause: 30-minute inactivity TTL expired OR container restarted (e.g., Render Free Tier 15-min sleep or deploy). Client preserves typed draft locally; verify pilot host is warm (`--min-instances=1`).

---

## 4. Human Escalation & Pilot Suspension Procedure (`PROPOSED`)

1. **Immediate Suspension (Kill-Switch):** Triggered by any stopping condition in [PILOT_PROTOCOL.md](./PILOT_PROTOCOL.md) §6. Technical Operator unsets `GEMINI_API_KEY` or stops the container (immediately wiping all ephemeral RAM sessions).
2. **Human Support & Feedback Channel:** Every participant receives the live monitored `GRIEVANCE_CONTACT` and a pseudonymized post-session feedback channel (zero raw documents).

---

## 5. Support Ownership Expectations (`BLOCKED` — Unappointed)
- **Facilitated pilot window hours:** `[DEFINE_BEFORE_PILOT, e.g., Mon–Fri 09:00–18:00 IST]`
- **Escalation SLA (`PROPOSED`):** `<= 15 minutes` (SEV-1), `<= 1 hour` (SEV-2), `<= 24 hours` (general inquiry).
- **Assigned Technical Operator & Backup:** See [OPERATIONAL_RACI.md](./OPERATIONAL_RACI.md) (`[APPOINT_BEFORE_PILOT]`).
