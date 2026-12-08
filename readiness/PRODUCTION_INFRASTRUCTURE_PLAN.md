# SAHAAY — Production Infrastructure Architecture & Render vs. Cloud Run Gap Analysis

> **Classification:** **`PROPOSED` (Architecture Design) / `BLOCKED` (GCP Cloud Run Provisioning & Billing)**
> **Honesty Rule:** The current deployment on **Render Free Tier** (`https://sahaay-gemini-test.onrender.com`) is a test/demo deployment ONLY. **Render does NOT satisfy the competition's stated Google Cloud Run requirement**, and Render Free Tier is unsuitable for a Level 2 live pilot or Level 3 public production.

---

## 1. Existing Render Setup vs. Google Cloud Run Requirement

| Dimension | Current Render Free Web Service (`sahaay-gemini-test.onrender.com`) | Target Google Cloud Run Production Architecture (`PROPOSED`) | Classification / Action Required |
|---|---|---|---|
| **Competition Cloud Run Requirement** | **DOES NOT SATISFY** (hosted on Render, not GCP Cloud Run) | **SATISFIES** (native Google Cloud Run service in `asia-south1` Mumbai) | `BLOCKED` (requires GCP project + billing approval) |
| **Instance Availability / Sleep** | Spins down after 15 min idle (cold starts ~30–60s; **wipes all RAM sessions**) | `--min-instances=1` keeps warm single instance alive 24/7 (`0` cold starts; preserves 30-min RAM sessions) | `BLOCKED` (paid warm instance required) |
| **Memory & CPU** | `512 MB` RAM, shared fractional CPU (OOM risk on concurrent `sharp` image uploads) | `1–2 GiB` RAM, `1–2 vCPU`, `--concurrency=30` | `PROPOSED` |
| **Data Residency (India DPDP §16)** | Non-India default region | **`asia-south1` (Mumbai)** keeps application compute & ingress logs inside India | `PROPOSED` / `PENDING REVIEW` (DPDP counsel) |
| **Secrets Management** | Render dashboard environment variables | **Google Cloud Secret Manager** (`GEMINI_API_KEY`, `PILOT_INVITE_CODES`, `API_CLIENT_TOKEN`) mounted via least-privilege IAM | `BLOCKED` (GCP provisioning) |
| **HTTPS / TLS, Proxy & CSRF Edge** | Render single-hop TLS proxy (`TRUST_PROXY=1`, set `PUBLIC_ORIGIN=https://<host>`) | Managed Cloud Run HTTPS + optional **Cloud Armor WAF** (`TRUST_PROXY=1`, explicit `PUBLIC_ORIGIN`, Express HSTS/CSP/strict Origin CSRF) | `IMPLEMENTED` (app) / `PROPOSED` (Cloud Armor) |
| **Session Scaling Strategy** | Single instance only (in-memory `SessionStore`) | **Level 2 / Early Level 3:** Pinned single instance (`--min-instances=1 --max-instances=1`). **High-Scale Level 3:** Ephemeral Memorystore for Redis (in-VPC, TLS, `EX 1800` TTL, no disk persistence). Single-instance RAM tests do **not** establish multi-instance durability or distributed scalability. | `IMPLEMENTED` (single-instance) / `PROPOSED` (Redis) |
| **Monitoring, Alerting & Log Hygiene** | Basic Render runtime logs | **Cloud Monitoring** uptime checks (`GET /api/health` returning minimal `{ ok: true, status: "healthy" }`), log-based alerts on `"event":"SAHAAY_ANALYZE_FAILURE"`, `5xx`/`429`/RAM > 80%; retention aligned with legal counsel on DPDP Rule 6 | `PROPOSED` / `PENDING REVIEW` |
| **Container Packaging** | Render native Node build (`npm ci --include=dev && npm run build`, `npm start`) | Multi-stage **Dockerfile** & **.dockerignore** (`node:24-slim` non-root `USER node` -> `node dist/server/index.js`, `PORT=8080`) | `IMPLEMENTED` (`Dockerfile` + `.dockerignore` ready; Cloud Run build/deploy `BLOCKED` pending GCP billing) |

---

## 2. Target Production Reference Architecture (Google Cloud Run — `PROPOSED`)

```text
[User Browser (EN/HI/BN)]
        │ HTTPS (TLS 1.3 + HSTS + Strict CSP + Exact Origin CSRF)
        ▼
[Cloud Load Balancer + Cloud Armor (L3 DDoS / Edge Rate Limiting)]
        │
        ▼
[Google Cloud Run — region: asia-south1 (Mumbai)]
  - Service Account: sahaay-runtime@<project>.iam.gserviceaccount.com (least privilege)
  - Container: Non-root Node.js 24 LTS (`node dist/server/index.js`, PORT=8080, HOST=0.0.0.0)
  - Env: NODE_ENV=production, TRUST_PROXY=1, PUBLIC_ORIGIN=https://<approved-domain>, PILOT_MODE=false
  - Scaling (Pilot/Early Prod): --min-instances=1 --max-instances=1, 2 GiB RAM, 1 vCPU
  - Scaling (High-Scale L3): Multi-instance + Ephemeral Memorystore Redis (no disk persistence, 30-min TTL)
  - Secrets: GEMINI_API_KEY (and PILOT_INVITE_CODES when piloting) from Secret Manager
  - Health Probe: GET /api/health -> {"ok":true,"status":"healthy"} (zero config/secret disclosure)
        │
        ├──► [Google Gemini API / Vertex AI (Paid Tier + Verified DPA)]
        │      - Lane A: Structured extraction + STT (still subject to transient 503/outages)
        │      - Lane B: User-approved de-identified Search Grounding (requires billing)
        │
        └──► [Cloud Logging (Zero-PII operational JSON only) + Cloud Monitoring Alerts]
```

---

## 3. Backups, Disaster Recovery & Availability Procedures

- **What Requires Backup (`PROPOSED`):** Source code (GitHub + tagged releases), Cloud Run revision configs, helpline verification records (`src/server/config/helplines.ts`), and offline anonymized pilot governance artifacts.
- **What Must NEVER Be Backed Up:** Active user `CaseRecord`s, uploaded files, voice transcripts, or `casePiiMap` (ephemeral RAM by privacy design).
- **Recovery Time Objective (RTO — `PROPOSED`):** Target `< 15 minutes` via immutable Cloud Run revision rollback.
- **Recovery Point Objective (RPO):** `N/A` for user sessions (zero persistence by design; client preserves local composer draft and displays honest `404` session-expired recovery prompt).
- **Graceful Shutdown (`VERIFIED` locally):** Express handles `SIGTERM`/`SIGINT` via `attachGracefulShutdown` ([src/server/index.ts:21-46, 88-93](../src/server/index.ts#L21-L46)) with `10s` connection drain, `closeIdleConnections()`, `keepAliveTimeout = 120_000`, `headersTimeout = 125_000`.

---

## 4. Billing & Cost Dependencies (`BLOCKED` — Planning Estimates Only, No Billing Enabled)

> **Notice:** Zero paid services or billing accounts have been enabled. Figures below are rough planning estimates; confirm live GCP and Gemini pricing tables before authorizing spend.

| Dependency | Free Tier Reality | Estimated Pilot Cost (15–30 users / 2 weeks) | Estimated Small Public Prod Cost (1,000–5,000 cases/mo) | Required For |
|---|---|---|---|---|
| **Google Cloud Run (`asia-south1`, 1 warm instance, 1 vCPU, 1–2 GiB RAM)** | Monthly free quota exists, but `--min-instances=1` incurs steady billing | ~$10–$35 / month | ~$25–$80 / month (single warm instance) | Warm sessions + Cloud Run deployment requirement |
| **Google Cloud Secret Manager + Logging + Monitoring** | Small free tier | ~$0–$5 / month | ~$5–$20 / month | Secret hygiene & alerting |
| **Cloud Armor + Global HTTPS Load Balancer** | Paid feature | Optional for Pilot | ~$25–$50 / month + traffic | Level 3 public DDoS/WAF protection |
| **Gemini Paid API (`generateContent` multimodal + STT)** | Free Tier (`5 RPM`, `gemini-4-carbon` `limit: 0`, observed `503` failures) unsuitable for multi-user cohorts | ~$5–$20 (usage-based tokens) | ~$50–$300 / month (varies with PDF/audio volume) | Higher RPM/TPM quotas & Paid API / Cloud DPA data terms *(Note: Paid Tier does **NOT** eliminate transient upstream `503` errors or guarantee zero provider downtime; retries, draft preservation, monitoring, and Replay fallback remain mandatory.)* |
| **Gemini Google Search Grounding (Lane B)** | Blocked on Free Tier (`429 NO_BILLING_429`) | ~$5–$15 (only on user-approved verifications) | Usage-based per grounded query | Live official-source verification (`GROUNDING_AVAILABLE=true`, after live smoke test) |
| **Optional Memorystore for Redis (High-Scale L3 only)** | No free tier | Not needed (`min=1, max=1`) | ~$35–$60 / month (Basic 1 GB) | Multi-replica horizontal scaling |
| **Independent External Reviews (One-Time)** | N/A | Clinical, Disaster, HI/BN native, manual AT | + Independent pentest, DPDP legal opinion, formal WCAG 2.2 AA audit | Level 2 & Level 3 human sign-offs |
