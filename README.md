# SAHAAY

**From messy information to your next safe step.**

> **Competition Track:** **Prompt Wars × Hoollow — Social Benefit** (Public-Interest Civic, Healthcare Navigation & Emergency Guidance Web Application)

SAHAAY is a full-stack, multimodal public-interest web application (React + TypeScript client, Node.js + TypeScript/Express server, Zod contracts, `@google/genai` SDK) designed to help citizens, families, and caregivers organize fragmented high-stakes civic, healthcare, and emergency information into a plain-language summary, source-anchored facts, explicit contradictions, rule-backed urgency triage, server-controlled official-source verification (when Google Search Grounding billing is active), and a user-controlled local action plan.

> **Important Boundaries — What SAHAAY Is Not:**
> SAHAAY is **not** a medical diagnostic tool, clinician, lawyer, emergency dispatcher, government portal, or open-ended chatbot. It never submits government forms, sends emails/SMS/WhatsApp messages, books appointments, shares clinical records externally, or auto-dials emergency services. Urgency indicators are navigation aids only. The 18+ confirmation checkbox is a **user self-attestation**, not physical age verification or verifiable parental consent.

---

## 1. Social Benefit Purpose, Scope & Supported Languages

- **Social Benefit Mission:** Ordinary citizens frequently confront fragmented, confusing administrative notices (tax/ration/scholarship letters), medical lab reports, or urgent safety incidents delivered across mixed formats (photos, PDFs, voice messages, and code-switched text). SAHAAY turns those scattered inputs into verifiable, privacy-preserving, user-controlled next steps without requiring accounts, databases, or external data sharing.

### How SAHAAY Turns Unstructured Problems Into Safe Action

| Everyday High-Stakes Scenario | Messy Real-World Input | What SAHAAY Organizes | Verification & Safety Boundary | User-Controlled Next Step |
|---|---|---|---|---|
| **Civic & Administrative Notices** (tax, municipal, ration, scholarship) | Printed notice photo/PDF + conflicting SMS date + voice note | Source-anchored facts, chronological timeline, explicit date/amount contradictions, missing documents | Proposes de-identified official-domain queries only after explicit user approval (unverified when Search billing is inactive) | Review & edit local reply draft, download/copy redacted checklist; user submits on official portal themselves |
| **Healthcare Navigation** (lab reports, discharge notes) | Multi-page PDF or photo of lab results (including duplicate uploads) | Strict separation into *Documented Facts*, *Possible Interpretations*, and *Needs Professional Review* + duplicate check | Zero medical diagnosis, zero dosage/prescription advice, zero patient details sent to external search | Print/copy doctor-visit question list & medication/allergy checklist for a qualified clinician |
| **Emergency & Disaster Incidents** (floodwater, fire, severe distress) | Urgent text or voice description in EN / HI / BN | Deterministic urgency floor (`POTENTIAL_IMMEDIATE_DANGER`) + human-reviewable static safety checklist | Never guesses GPS from photos, never auto-dials, never invents live alerts; displays verified config `tel:` numbers (`112`, `14416`, `108`) | Confirm location manually, tap verified emergency helpline directly, or copy concise incident summary |
- **Tier 1 (Working Core):** Unified multimodal composer (typed text, browser `MediaRecorder` voice notes + audio upload, JPEG/PNG/WebP images with server-side `sharp` EXIF stripping, PDFs), multi-stage deterministic safety triage, Lane A isolated structured extraction with provenance & uncertainty labels, missing-information and contradiction detection, Lane B de-identified verification engine (behind explicit user approval), closed `ToolRegistry`, incremental edit DAG with `"What changed"` notes, browser `speechSynthesis` Read Aloud (shown only when a matching OS/browser voice is installed), share-safe default redaction, ephemeral RAM-only sessions, DPDP plain-language consent & instant session erasure, and per-attachment failure isolation.
- **Tier 2 (Domain Modules on Shared Engine):**
  1. **Civic & Government Notices** (tax, ration card, municipal, scholarship, administrative deadlines & contradictions)
  2. **Healthcare Navigation** (3 separated headings + no-diagnosis/no-prescription guardrails + zero patient queries to Lane B)
  3. **Emergency & Disaster Assistance** (human-reviewable static EN/HI/BN safety library + explicit user location confirmation + verified config `tel:` chips)
- **Tier 3 (Locked / Not Implemented):** Live weather/traffic feeds, location-based shelter/clinic discovery, video uploads (`videoEnabled: false`), persistent user accounts, and additional languages remain hidden and unbuilt.
- **Working Languages:** English (`en-IN`), Hindi (`hi-IN`), and Bengali (`bn-IN`), supporting code-switched Hinglish/Banglish inputs without silent language switching. *(Hindi and Bengali triage lexicons and static emergency copy carry `reviewStatus: "AGENT_DRAFT"` pending qualified native-speaker and clinician review — see [LIMITATIONS.md](./LIMITATIONS.md) and [readiness/HI_BN_NATIVE_REVIEW.md](./readiness/HI_BN_NATIVE_REVIEW.md).)*

---

## 2. Prerequisites & Installation

- **Verified Runtime:** Node.js `>= 20.9.0` (verified on Node.js `v24.20.0`, npm `11.19.0`).
- Install dependencies:

```bash
npm install
```

---

## 3. Environment Configuration (Secrets Stay Server-Side)

Create a local `.env` file (gitignored via `.gitignore`) in the repository root. **Never** place `GEMINI_API_KEY`, `PILOT_INVITE_CODES`, `API_CLIENT_TOKEN`, or server secrets in client code, `VITE_*` variables, logs, or version control.

```env
# Runtime mode & proxy/origin security
NODE_ENV=development
HOST=0.0.0.0
PORT=3001
TRUST_PROXY=1
# Set explicitly in production behind HTTPS reverse proxies (e.g. Cloud Run / Render):
# PUBLIC_ORIGIN=https://your-service-domain.example

# Optional: omit or leave unset to run offline with Interactive Replay Demos / Mock tests
GEMINI_API_KEY=<your-gemini-api-key>

# Model IDs validated against models.list() and banned-model list at startup.
# Default competition demo primary model: gemini-3.5-flash-lite (verified live on Free Tier; gemini-4-carbon has limit: 0).
GEMINI_MODEL_FAST=gemini-3.5-flash-lite
GEMINI_MODEL_STRONG=gemini-3.5-flash-lite
# Optional validated fallback model (unset/disabled by default; used ONLY if the primary model
# exhausts transient 503/504 retries, and validated against banned-model + models.list() at startup):
# GEMINI_FALLBACK_MODEL=gemini-4-hydrogen

# Set true ONLY when your Gemini API key has paid Google Search Grounding billing enabled
GROUNDING_AVAILABLE=false

# Server runtime & DoS caps (ephemeral RAM only)
MAX_ACTIVE_SESSIONS=50
MAX_TOTAL_RAM_MB=128
SESSION_TTL_MINUTES=30
MAX_REQUESTS_PER_MINUTE=30

# Grievance officer contact displayed in Privacy & Settings
# MUST be a real operational email or phone before enabling PILOT_MODE=true or public launch
GRIEVANCE_CONTACT=Operator Grievance Desk (configure before public launch)

# Optional Controlled Pilot Mode (Stage 2A — DISABLED by default)
# When PILOT_MODE=true, the server FAILS CLOSED at startup unless:
#   - GRIEVANCE_CONTACT is a valid non-placeholder email/phone
#   - PILOT_INVITE_CODES contains >=1 high-entropy code (>=16 chars, mixed classes)
#   - PILOT_MAX_CONCURRENT_SESSIONS is between 1 and 10
#   - PUBLIC_ORIGIN is an explicit https:// origin when NODE_ENV=production
PILOT_MODE=false
PILOT_MAX_CONCURRENT_SESSIONS=10
# PILOT_INVITE_CODES=PILOT-2A-STRONG-INVITE-9921,PILOT-2A-STRONG-INVITE-8834
# PILOT_SINGLE_USE_INVITES=false
# Optional path to persist consumed single-use invite SHA-256 hashes across single-node restarts
# (Note: on stateless ephemeral Cloud Run containers without mounted persistent storage, rotate
# PILOT_INVITE_CODES or back consumption with durable external storage across deployments.)
# PILOT_CONSUMED_INVITES_FILE=/var/lib/sahaay/consumed-invites.json

# Hard session lifetime ceiling & per-session quotas
# MAX_SESSION_LIFETIME_MINUTES=60
# MAX_CASES_PER_SESSION=10
# MAX_BYTES_PER_SESSION_MB=4

# Optional documented non-browser API bearer token (>=32 high-entropy chars) for automated clients
# without Origin. Never expose this token to browser code; Sec-Fetch-* browser requests are rejected.
# API_CLIENT_TOKEN=<32+-char-random-secret>
```

---

## 4. Development, Build, Test, Evaluation & Audit Commands

```bash
# Development (run server and Vite client in separate terminals)
npm run dev:server
npm run dev:client

# Static typecheck (client + server)
npm run typecheck

# Production build (dist/client + dist/server)
npm run build

# Start compiled production server (serves API + dist/client)
npm start

# Run the entire automated Vitest suite (23 test files, 123 tests — zero live API spend)
npx vitest run

# Run phase-by-phase or readiness security/resilience suites individually
npm run test:phase0
npm run test:phase1
npm run test:phase2
npm run test:phase3
npm run test:phase4
npm run test:phase5
npm run test:phase6
npx vitest run tests/readiness

# 36-case synthetic End-to-End Evaluation Harness (deterministic mock LLM, prints JSON metrics)
npm run eval:phase6

# 3 reproducible server-backed Replay Demonstrations (zero live API spend)
npm run demo:replay

# Playwright headless Chromium structural WCAG 2.2 / keyboard / Devanagari & Bengali QA
# (run after npm run build; automated check only — NOT a complete human screen-reader audit)
npx tsx probes/phase5-browser-a11y-qa.ts

# Dependency vulnerability audit
npm audit
```

> **Windows PowerShell Note:** If your host `PATH` contains stray quotation marks around the Node.js folder, strip quotes or prepend `C:\Program Files\nodejs` before invoking `npm` in PowerShell 5.1: `$env:PATH = "C:\Program Files\nodejs;$env:PATH"`.

---

## 5. Interactive Replay Demonstrations (Simulated — Not Live API)

When a live Gemini API key or paid Google Search Grounding billing is unavailable, SAHAAY provides **three reproducible interactive Replay Demos** directly on the **Start / Input** screen (backed by `POST /api/demos/replay/:demoId` and bound to a real ephemeral `HttpOnly` session in an isolated replay session pool so fact editing, contradiction resolution, location confirmation, redacted copy/download, `tel:` allowlist checks, and DPDP session erasure all work end-to-end without consuming live session capacity).

Every active Replay Demo displays a prominent banner:
> **`REPLAY MODE (SIMULATED SYNTHETIC DATA): Loaded a deterministic synthetic demonstration case. No live Gemini API or live Google Search call was performed.`**

1. **Civic Notice (`civic`):** Synthetic municipal/GST notice PDF (`SYNTH-CIVIC-2026-01`), conflicting SMS deadline in a voice note (`2026-12-18` vs `2026-12-26`), corrupted second PDF isolated cleanly, de-identified Lane B query preview (`UNVERIFIED` / `UNAVAILABLE_NO_BILLING`), redacted summary preview & export, editable local reply draft.
2. **Healthcare Navigation (`healthcare`):** Duplicate synthetic HbA1c lab report (`7.4 %` vs printed `4.0 - 5.6 %`), three strictly separated headings (`DOCUMENTED FACTS`, `POSSIBLE INTERPRETATIONS`, `NEEDS PROFESSIONAL REVIEW`), zero diagnosis/prescriptions, zero patient Lane B queries, editable local clinician-question checklist.
3. **Emergency & Flood Assistance (`emergency`):** Synthetic Hindi flood voice note triggering deterministic `POTENTIAL_IMMEDIATE_DANGER`, reviewed static `flood` safety steps (`immediateSteps` + `avoidSteps`), explicit user location confirmation (`confirmedLocation: null` by default), verified-only tap-to-call `tel:` allowlist (`112`, `101`, `102`, `108`, `1070`; unverified numbers rejected `403`).

---

## 6. Deployment & Google Cloud Run Readiness

### Local / Container Production Run

1. Run `npm run typecheck && npm run build`.
2. Start the compiled Node/Express server (`npm start`, which executes `node dist/server/index.js`). Express automatically serves the built Vite client from `dist/client/` and exposes a minimal `GET /api/health` endpoint returning `{ "ok": true, "status": "healthy" }`.
3. A multi-stage, non-root production **[Dockerfile](./Dockerfile)** and **[.dockerignore](./.dockerignore)** are included (`node:24-slim`, `USER node`, `HOST=0.0.0.0`, `PORT=8080`, `CMD ["node", "dist/server/index.js"]`).

### Google Cloud Run Target Deployment & Current Blockers

> **Honest Deployment Status:** No paid Google Cloud billing account has been enabled, and SAHAAY has **not** yet been deployed to Google Cloud Run. Any prior test preview on Render Free Tier does **not** satisfy the competition's Google Cloud Run deployment target and sleeps after 15 minutes (wiping in-memory sessions).

To deploy SAHAAY to Google Cloud Run once a GCP project with billing is authorized:

```bash
# Example target command (requires active GCP project, enabled Cloud Run / Artifact Registry / Secret Manager APIs, and billing)
gcloud run deploy sahaay \
  --source . \
  --region asia-south1 \
  --min-instances 1 \
  --max-instances 1 \
  --memory 2Gi \
  --cpu 1 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,TRUST_PROXY=1,PUBLIC_ORIGIN=https://<your-cloud-run-url>,GEMINI_MODEL_FAST=gemini-3.5-flash-lite,GEMINI_MODEL_STRONG=gemini-3.5-flash-lite,GROUNDING_AVAILABLE=false,PILOT_MODE=false" \
  --set-secrets "GEMINI_API_KEY=sahaay-gemini-api-key:latest"
```

- **Single-Instance Requirement:** Sessions live strictly in server RAM with a TTL sweep (`SESSION_TTL_MINUTES`). Deploy with `--min-instances=1 --max-instances=1` (until an ephemeral VPC Redis store is added for horizontal scaling).
- **HTTPS & CSRF:** Set `PUBLIC_ORIGIN` to the exact `https://` Cloud Run or custom domain origin and keep `TRUST_PROXY=1`.
- **Remaining Billing & External Blockers:** See [readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md](./readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md) and [readiness/OPEN_RISKS_AND_BLOCKERS.md](./readiness/OPEN_RISKS_AND_BLOCKERS.md) for full GCP billing requirements, Gemini Paid Tier / Search Grounding billing (`GROUNDING_AVAILABLE=true`), and human governance approvals required before real-world public deployment.

---

## 7. Automated Verification Summary & Honest Limitations

Latest verified local test results (zero live API spend, deterministic mock/replay providers):

| Check | Result | Scope & Honest Boundary |
|---|---|---|
| `npm run typecheck` | **PASS** (`0` errors) | Client + server TypeScript strict typecheck |
| `npm run build` | **PASS** (`dist/client` + `dist/server`) | Compiled bundle verified `0` matches for server secret/env names |
| `npx vitest run` | **PASS** (`23/23` files, `123/123` tests) | Phases 0–6 + `tests/readiness/*` (`46/46` security, CSRF, pilot, audit remediation `AUD-01..12` + `FIN-01..04`, load, mocked `/verify`, bounded retry/backoff & workspace UX regressions) |
| `npm run eval:phase6` | **PASS** (`36/36` synthetic cases, `100%` across 10 metrics) | Synthetic mock-LLM harness — **does NOT prove 100% real-world accuracy** |
| `npm run demo:replay` | **PASS** (`3/3` server-backed replay demos) | Simulated deterministic fixtures — no live Gemini/Search calls |
| `probes/phase5-browser-a11y-qa.ts` | **PASS** (`6/6` views, `0` structural violations) | Automated Chromium check only — **live human NVDA/JAWS/VoiceOver/TalkBack audit still required** |
| `npm audit` | **PASS** (`0` vulnerabilities) | Dependency check only — **independent third-party penetration test still required** |

### Known Limitations & External Blockers Before Real-World Public Launch

1. **Live AI & Verification Billing:** Gemini Free Tier (`5 RPM`) and unbilled Search Grounding (`429 NO_BILLING_429`) are unsuitable for live public cohorts; live Vertex redirect resolution has not been verified under paid billing (`NOT TESTED`).
2. **Human Domain Reviews Pending:** Healthcare guidance (`CLINICAL_REVIEW_PACKET.md`), disaster-safety copy & helplines (`DISASTER_SAFETY_REVIEW_PACKET.md`), and Hindi/Bengali `AGENT_DRAFT` copy (`HI_BN_NATIVE_REVIEW.md`) have **not** been approved by licensed physicians, disaster specialists, or native reviewers.
3. **Legal, Accessibility & Security Sign-Offs Pending:** Indian DPDP Act 2023 / Rules 2025 legal review (`DPDP_LEGAL_REVIEW_PACKET.md` — including minors `<18` and Gemini DPA), live human assistive-technology WCAG 2.2 AA audit (`ACCESSIBILITY_MANUAL_AUDIT.md`), and an independent penetration test (`SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md`) remain unperformed.
4. **Best-Effort Redaction:** Heuristic PII scrubbing (`src/shared/piiScrubber.ts`) cannot guarantee 100% recall on arbitrary names or typos; users must review the live preview before sharing.

---

## 8. Companion & Readiness Documentation

### Core Engineering Documentation
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Runtime probes, system architecture, Two-Lane design, data contracts, and incremental DAG.
- [SECURITY.md](./SECURITY.md) — Threat model, prompt-injection & XSS defenses, CSRF/origin policy, allowlists, and known guardrail gaps.
- [PRIVACY.md](./PRIVACY.md) — Data flow, ephemeral RAM storage, EXIF stripping, DPDP Rules 2025 phasing, and redaction limits.
- [TEST_PLAN.md](./TEST_PLAN.md) — Full requirement traceability matrix, test suites, and accessibility checklist.
- [LIMITATIONS.md](./LIMITATIONS.md) — Known defects, external provider limits, human-review blockers, and Technical Risk Register.

### Level 2 (Controlled Pilot) & Level 3 (Public Production) Readiness Pack
- [readiness/READINESS_MASTER_PLAN.md](./readiness/READINESS_MASTER_PLAN.md) — Master readiness roadmap and specification reconciliation.
- [readiness/LEVEL_2_CONTROLLED_PILOT.md](./readiness/LEVEL_2_CONTROLLED_PILOT.md) — Stage 2A English civic-only controlled pilot gates & server-enforced controls.
- [readiness/LEVEL_3_PRODUCTION_READINESS.md](./readiness/LEVEL_3_PRODUCTION_READINESS.md) — Public production exit gates and non-negotiable sign-offs.
- [readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md](./readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md) — Google Cloud Run architecture, Render gap analysis, and cost estimates.
- [readiness/SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md](./readiness/SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md) — Internal security findings register (`SEC-01`..`SEC-13`) and external pentest scope.
- [readiness/OPEN_RISKS_AND_BLOCKERS.md](./readiness/OPEN_RISKS_AND_BLOCKERS.md) — Consolidated launch blockers (`BLK-01`..`BLK-09`) and residual risks (`RSK-01`..`RSK-07`).
- [readiness/PRODUCTION_SIGNOFF_REGISTER.md](./readiness/PRODUCTION_SIGNOFF_REGISTER.md) — Evidence & unsigned external governance sign-off register.
