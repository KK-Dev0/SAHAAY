<div align="center">

<a href="https://sahaay-gemini-test.onrender.com" target="_blank" rel="noopener noreferrer">
  <img src="./docs/assets/sahaay-hero-orb.gif" alt="SAHAAY — Public-Interest Case Navigator with animated obsidian particle orb: From messy information to your next safe step." width="100%" />
</a>

<br />

<h3>From messy information to your next safe step.</h3>

<p>
  <strong>SAHAAY</strong> is a full-stack, multimodal public-interest case navigator that transforms fragmented civic notices, medical reports, and urgent safety incidents into source-anchored facts, explicit contradictions, deterministic urgency guidance, and user-controlled local next steps &mdash; built on an ephemeral RAM-only, Two-Lane safety architecture.
</p>

<p>
  <a href="https://sahaay-gemini-test.onrender.com">
    <img src="https://img.shields.io/badge/Live_Demo-sahaay--gemini--test.onrender.com-d8eef2?style=flat-square&labelColor=0b0d11&logo=render&logoColor=d8eef2" alt="Live Demo on Render" />
  </a>
  <a href="https://github.com/KK-Dev0/SAHAAY">
    <img src="https://img.shields.io/badge/Track-Prompt_Wars_%C3%97_Hoollow_Social_Benefit-c7cdd6?style=flat-square&labelColor=0b0d11" alt="Prompt Wars x Hoollow Social Benefit" />
  </a>
  <img src="https://img.shields.io/badge/Vitest-133%2F133_Passing-60b892?style=flat-square&labelColor=0b0d11" alt="Vitest 133 of 133 passing" />
  <img src="https://img.shields.io/badge/npm_audit-0_Vulnerabilities-60b892?style=flat-square&labelColor=0b0d11" alt="npm audit 0 vulnerabilities" />
  <img src="https://img.shields.io/badge/Gemini_Model-3.5_Flash_Lite-d8eef2?style=flat-square&labelColor=0b0d11&logo=googlegemini&logoColor=d8eef2" alt="Gemini 3.5 Flash Lite" />
  <img src="https://img.shields.io/badge/Storage-Ephemeral_RAM_Only-8e95a2?style=flat-square&labelColor=0b0d11" alt="Ephemeral RAM Only" />
</p>

<p>
  <a href="https://sahaay-gemini-test.onrender.com"><strong>Open Live App</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#product-screenshots"><strong>Screenshots</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#how-sahaay-works"><strong>How It Works</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#architecture"><strong>Architecture</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#getting-started"><strong>Getting Started</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#security-privacy-and-responsible-ai"><strong>Safety &amp; Privacy</strong></a>
</p>

</div>

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## The Problem

High-stakes everyday problems rarely arrive as clean, single-document questions. Ordinary citizens, families, and caregivers regularly confront:

- **Conflicting administrative notices** — a printed municipal, tax, ration-card, or scholarship letter stating one deadline while an SMS or voice message cites another.
- **Opaque medical paperwork** — multi-page lab reports and duplicate PDFs filled with unfamiliar units and reference ranges, where a careless chatbot can hallucinate a diagnosis or alter treatment.
- **Urgent safety incidents** — rising floodwater, fire, or acute medical distress described in code-switched English, Hindi, or Bengali under intense time pressure.

Generic chat interfaces blur documented facts with speculation, silently invent portal URLs or helpline numbers, hide uncertainty behind confident prose, and retain sensitive personal uploads in persistent accounts.

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## The Solution

**SAHAAY** replaces open-ended chat with a calm, structured **public-interest case workspace**. Instead of guessing or taking external actions on a citizen's behalf, SAHAAY organizes messy multimodal inputs into verifiable structure while keeping every consequential step strictly under user control.

| Everyday High-Stakes Scenario | Messy Real-World Input | What SAHAAY Organizes | Verification &amp; Safety Boundary | User-Controlled Next Step |
|---|---|---|---|---|
| **Civic &amp; Administrative Notices** *(tax, municipal, ration, scholarship)* | Printed notice photo/PDF + conflicting SMS date + voice note | Source-anchored facts, chronological timeline, explicit date/amount contradictions, missing documents | Proposes de-identified official-domain queries only after explicit user approval *(unverified when Search billing is inactive)* | Review &amp; edit a local reply draft, copy/download a redacted checklist; user submits on the official portal themselves |
| **Healthcare Navigation** *(lab reports, discharge notes)* | Multi-page PDF or photo of lab results *(including duplicate uploads)* | Strict separation into *Documented Facts*, *Possible Interpretations*, and *Needs Professional Review* + duplicate report flagging | Zero medical diagnosis, zero dosage/prescription advice, zero patient details sent to external search | Prepare clinician review questions and a medication/allergy checklist for a qualified doctor |
| **Emergency &amp; Disaster Incidents** *(floodwater, fire, severe distress)* | Urgent text or spoken description in EN / HI / BN | Deterministic urgency floor (`POTENTIAL_IMMEDIATE_DANGER`) + human-reviewable static safety steps | Never guesses GPS from photos, never auto-dials, never invents live alerts; surfaces verified config `tel:` numbers (`112`, `14416`, `108`) | Confirm location manually, tap verified emergency helpline directly, or copy a concise incident summary |

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Core Capabilities

All capabilities listed below are implemented in this repository and backed by automated tests.

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>Civic Notices &amp; Grievances</strong><br />
      Extracts notice codes, amounts, dates, and missing documents with exact source attribution, surfaces contradictions side-by-side without guessing which date wins, and prepares editable local reply drafts.
    </td>
    <td width="50%" valign="top">
      <strong>Healthcare Information Navigation</strong><br />
      Enforces 3 visually separated headings (<em>Documented Facts</em>, <em>Possible Interpretations</em>, <em>Needs Professional Review</em>), uses strict <em>"outside the range printed on this report"</em> phrasing, detects duplicate uploads, and blocks patient queries from external search.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Emergency &amp; Disaster Guidance</strong><br />
      Applies deterministic server and client safety floors that AI output can never lower, switches automatically to zero-motion Calm Safety Mode, provides static reviewed EN/HI/BN checklists, requires explicit location confirmation, and gates tap-only verified <code>tel:</code> links.
    </td>
    <td width="50%" valign="top">
      <strong>Structured Understanding &amp; Action Plans</strong><br />
      Organizes cases across <code>DO NOW</code>, <code>DO NEXT</code>, <code>PREPARE</code>, and <code>FOLLOW UP</code> buckets, supports inline fact editing, contradiction resolution, and clarification answers via an incremental dependency DAG with <em>"What changed"</em> notes.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Evidence Provenance &amp; Verification Status</strong><br />
      Labels every case clearly (<code>AI-Extracted Draft · Unverified</code>, <code>AI-Extracted + Official Source Verified</code>, or <code>Simulated Replay · Not Live AI</code>), requires explicit approval before running de-identified Lane B queries, and degrades honestly to <code>UNVERIFIED</code> when Search billing is inactive.
    </td>
    <td width="50%" valign="top">
      <strong>Multimodal Input, Multilingual UI &amp; Privacy</strong><br />
      Accepts typed text, browser <code>MediaRecorder</code> voice notes, audio uploads, JPEG/PNG/WebP images (server-side <code>sharp</code> EXIF stripping), and PDFs with per-attachment failure isolation; supports English (<code>en-IN</code>), Hindi (<code>hi-IN</code>), and Bengali (<code>bn-IN</code>) plus browser <code>speechSynthesis</code> Read Aloud and default-ON share redaction.
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## How SAHAAY Works

```mermaid
flowchart LR
    A["Multimodal Input<br/>Text, Voice, Image, PDF<br/>(18+ Confirmation)"] --> B["Deterministic Pre-Triage<br/>&amp; Media Hygiene<br/>(Magic Bytes + EXIF Strip)"]
    B --> C["Lane A: Isolated Extraction<br/>(Gemini Structured JSON,<br/>Zero Tools, Zero Web)"]
    C --> D["Deterministic Safety Floor<br/>&amp; Domain Guardrails<br/>(Civic / Health / Emergency)"]
    D --> E["Structured Case Workspace<br/>Facts, Timeline, Conflicts,<br/>Editable Incremental DAG"]
    E --> F{"Explicit User<br/>Approval?"}
    F -- "Yes (Civic Public Params)" --> G["Lane B: De-Identified<br/>Verification &amp; SSRF-Safe<br/>Official Domain Check"]
    F -- "No / Health / Unbilled" --> H["Remains Explicitly<br/>UNVERIFIED / SKIPPED"]
    G --> I["Closed Local ToolRegistry<br/>Copy, Download, Print,<br/>Local Draft, Verified tel:"]
    H --> I
```

1. **Instant Safety Floor First:** Deterministic triage inspects live input before any LLM call (and re-checks post-STT transcripts and extracted document text separately so document-only mentions trigger clarification rather than false panic).
2. **Per-Attachment Isolation:** Corrupted, spoofed, or unreadable sibling files fail individually without discarding valid uploads or typed context.
3. **Human-in-the-Loop Edits:** Correcting a fact, resolving a date contradiction, or answering a clarification refreshes downstream summaries/actions via the incremental DAG and marks older external evidence stale until re-verified.
4. **Zero Silent External Actions:** Every action runs through a closed server-side `ToolRegistry` limited to local operations (`copy_text`, `download_summary`, `print_summary`, `prepare_draft`) plus explicit user-confirmed URLs and verified helpline chips.

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Product Screenshots

All screenshots below were captured directly from the compiled SAHAAY application (`dist/client` + `dist/server`) in Chromium. Workspace screenshots use SAHAAY's built-in **Interactive Replay Mode** (deterministic synthetic data, explicitly badged in-app) to keep demonstrations reproducible without exposing real personal information.

<div align="center">
  <img src="./docs/assets/screen-composer.png" alt="SAHAAY Start and Multimodal Composer on obsidian canvas with luminous particle orb" width="96%" />
  <br />
  <sub><strong>Start &amp; Multimodal Composer</strong> &mdash; Obsidian workspace with luminous particle orb, language &amp; jurisdiction controls, quick synthetic replay cases, multimodal dock (text, image, PDF, voice), and DPDP 18+ confirmation.</sub>
</div>

<br />

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="./docs/assets/screen-civic-understanding.png" alt="SAHAAY Civic Notice Understanding view with isolated corrupt PDF and provenance labels" width="100%" />
      <br />
      <sub><strong>Civic Notice Understanding</strong> &mdash; Explicit provenance badge, honest unverified banner, plain-language summary, and isolated corrupt attachment (<code>damaged-receipt-copy.pdf FAILED</code> alongside valid PDF).</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="./docs/assets/screen-healthcare.png" alt="SAHAAY Healthcare Navigation calm zero-motion view with 3 separated sections" width="100%" />
      <br />
      <sub><strong>Healthcare Navigation (Calm Mode)</strong> &mdash; Non-diagnostic guardrail, duplicate lab report detection, and strict 3-section separation (<em>Documented Facts</em>, <em>Possible Interpretations</em>, <em>Needs Professional Review</em>).</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="./docs/assets/screen-emergency.png" alt="SAHAAY Emergency and Flood Guidance view with deterministic danger floor and verified tel links" width="100%" />
      <br />
      <sub><strong>Emergency &amp; Flood Guidance (Calm Mode)</strong> &mdash; Deterministic <code>POTENTIAL_IMMEDIATE_DANGER</code> safety floor, high-contrast tap-only verified helplines (<code>112</code>, <code>101</code>, <code>102</code>, <code>108</code>, <code>1070</code>), and static reviewed safety steps.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="./docs/assets/screen-summary-redacted.png" alt="SAHAAY Summary and Share view with Best-Effort Redaction ON and live preview" width="100%" />
      <br />
      <sub><strong>Summary &amp; Share (Default Redaction ON)</strong> &mdash; Live preview masking synthetic personal details (<code>[REDACTED_NAME]</code>, <code>[REDACTED_PHONE]</code>, <code>[REDACTED_LOCATION]</code>) with Copy, <code>.txt</code>, <code>.md</code>, and Print controls.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Technology Stack

Every dependency below is verified directly against [package.json](./package.json) and [Dockerfile](./Dockerfile).

| Layer | Technologies | Role in SAHAAY |
|---|---|---|
| **Frontend** | `React 19.2`, `TypeScript 6.0`, `Vite 8.4`, HTML5 Canvas, Web Audio (`MediaRecorder`) &amp; `speechSynthesis` | Accessible obsidian SPA (`358.10 kB` / `107.12 kB` gzip JS), custom 3D particle orb canvas, instant client pre-triage, EN/HI/BN UI |
| **Backend** | `Node.js >= 20.9` *(verified on `v24.20.0`)*, `Express 5.3`, `Zod 4.6`, `sharp 0.35`, `dotenv` | Two-Lane orchestration, strict schema validation, magic-byte media hygiene &amp; EXIF stripping, ephemeral RAM `SessionStore` |
| **AI &amp; Grounding** | `@google/genai 3.7` (`gemini-3.5-flash-lite` primary default; optional validated `GEMINI_FALLBACK_MODEL`) | Lane A structured JSON extraction &amp; audio STT with bounded exponential backoff + jitter + `Retry-After`; optional billed Lane B Google Search grounding |
| **Testing &amp; QA** | `Vitest 5.1`, `Testing Library`, `Supertest 7.2`, `jsdom 29`, `Playwright 1.65`, `tsx` | `133` unit/integration/UI/security tests, `36`-case synthetic eval harness, `3` server-backed replay demos, Chromium WCAG/multilingual QA |
| **Packaging &amp; Hosting** | Multi-stage non-root `Dockerfile` (`node:24-slim`, `USER node`), Render Free Tier *(current live demo)* | Reproducible container build; target Cloud Run deployment blueprint documented in [readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md](./readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md) |

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Architecture

SAHAAY enforces a strict **Two-Lane Isolation Architecture** so untrusted user uploads and prompt-injection payloads never reach external networks, tools, or search queries.

```mermaid
flowchart TD
    subgraph Browser["Browser Client (React 19 + Vite 8)"]
      UI["Composer &amp; 5 Case Views<br/>(Calm Mode on Health/Emergency)"]
      PreTriage["Client Pre-Triage<br/>(Instant Safety Banner)"]
    end

    subgraph Express["Express 5 Server (Ephemeral RAM Only — No Database)"]
      Sec["Security Middleware<br/>Full-Origin CSRF, HSTS, CSP,<br/>no-store, Pre-Body Rate Limits,<br/>__Host- Session Cookie"]
      Hygiene["Media Hygiene<br/>Magic Bytes + sharp EXIF Strip<br/>Per-File Failure Isolation"]
      LaneA["Lane A: Isolated Extraction<br/>Delimited Untrusted Data<br/>Zod Schema Repair &amp; Parse<br/>(Zero Tools / Zero Network)"]
      Guard["Deterministic Safety Floor<br/>&amp; Domain Guardrails<br/>(Triage + Clinical/Emergency Rules)"]
      DAG["Incremental Dependency DAG<br/>(Fact Edit / Conflict / Clarification)"]
      LaneB["Lane B: Server Verification<br/>PII-Scrubbed Public Templates<br/>Explicit User Approval Required<br/>SSRF-Safe Single-Hop Redirect Check"]
      Tools["Closed ToolRegistry<br/>Local Copy/Download/Print/Draft<br/>Allowlisted Official URLs &amp; Verified tel:"]
      RAM["SessionStore (Bounded RAM)<br/>TTL Sweep, Hard Cap, Instant Erase"]
    end

    UI -- "Same-Origin HTTPS<br/>Relative /api/*" --> Sec
    Sec --> Hygiene --> LaneA --> Guard --> RAM
    Sec --> DAG --> RAM
    Sec --> LaneB --> RAM
    Sec --> Tools --> RAM
```

- **Zero Persistent Database:** Case records and detected PII metadata live strictly in bounded server RAM (`MAX_TOTAL_RAM_MB`, `SESSION_TTL_MINUTES`, hard lifetime ceiling) and are wiped immediately on `DELETE /api/session` or TTL expiry.
- **No Browser Secrets:** `GEMINI_API_KEY`, `PILOT_INVITE_CODES`, and `API_CLIENT_TOKEN` stay strictly server-side; client bundle secret scans verify `0` matches.
- **Deterministic Authority:** Urgency floors, healthcare non-diagnosis guardrails, static emergency guidance, verified `tel:` allowlists, and verification status badges are enforced by trusted server TypeScript code — never delegated solely to LLM prose.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed module contracts, data schemas (`CaseSchema v3.0.0`), and runtime probe records.

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Security, Privacy, and Responsible AI

> **Important Boundaries — What SAHAAY Is Not**
>
> SAHAAY is **not** a medical diagnostic tool, clinician, lawyer, emergency dispatcher, official government portal, or autonomous agent. It never submits government forms, sends emails/SMS/WhatsApp messages, books appointments, shares clinical records externally, or auto-dials emergency services. Urgency labels are **navigation aids only**. The 18+ confirmation checkbox is a **user self-attestation**, not physical age verification or verifiable parental consent.

### Implemented Safeguards
- **Origin &amp; CSRF Protection:** Full scheme + hostname + effective port validation bound to `PUBLIC_ORIGIN` / `Host` (never trusting arbitrary `X-Forwarded-Host`), `Sec-Fetch-Site` enforcement, fail-closed `TRUST_PROXY` parsing, and `__Host-sahaay_session` (`HttpOnly; SameSite=Strict; Path=/; Secure`) cookies over HTTPS.
- **Hardened HTTP Surface:** Strict CSP (`default-src 'self'; script-src 'self'; object-src 'none'`), HSTS (`max-age=31536000; includeSubDomains`), `Cache-Control: no-store, max-age=0` on all `/api/*` routes, minimal `GET /api/health` (`{"ok":true,"status":"healthy"}`), pre-body IP/session rate limiting, and `256 KB` ordinary JSON limits (with the `50 MB` base64 parser mounted exclusively on `/api/cases/analyze` after rate-limiting and pilot authentication).
- **Prompt Injection &amp; SSRF Defenses:** Untrusted text/attachments are wrapped in `<<<SAHAAY_UNTRUSTED_DATA>>>` delimiters inside tool-less Lane A; Lane B templates strip PII before search; Vertex redirects resolve single-hop with private/loopback/RFC 1918/CGNAT DNS blocking and strict official-domain allowlisting (`gov.in`, `nic.in`, `who.int`).
- **Privacy &amp; Redaction Transparency:** Uploaded images are EXIF-stripped server-side via `sharp`; raw binaries are discarded from RAM immediately after extraction; share/export defaults to **Best-Effort Redaction ON** (`src/shared/piiScrubber.ts`) with an explicit warning that users must review the preview before sharing; one-click **End Session &amp; Erase** removes session data from server memory and client state.
- **Controlled Pilot Mode (Off by Default):** Optional Stage 2A `PILOT_MODE=true` fails closed at startup unless a real non-placeholder `GRIEVANCE_CONTACT`, high-entropy `PILOT_INVITE_CODES`, valid session cap (`1..10`), and explicit `https://` `PUBLIC_ORIGIN` (in production) are configured.
- **Honest Verification &amp; Certification Disclosure:** Live Google Search Grounding is **currently disabled (`GROUNDING_AVAILABLE=false`)** on the unbilled Gemini Free Tier (`HTTP 429 NO_BILLING_429`), so SAHAAY explicitly labels ungrounded output `AI-Extracted Draft · Unverified`. SAHAAY does **not** claim legal (DPDP), clinical, disaster-safety, complete WCAG 2.2 AA human-AT, or independent third-party penetration-test certification.

See [SECURITY.md](./SECURITY.md) and [PRIVACY.md](./PRIVACY.md) for the complete threat model and data inventory.

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Getting Started

### Prerequisites
- **Node.js `>= 20.9.0`** *(verified on Node.js `v24.20.0`, npm `11.19.0`)*
- Optional: a **Gemini API key** (omit `GEMINI_API_KEY` to explore offline Interactive Replay Demos or run the entire zero-spend test suite).

### Installation

```bash
git clone https://github.com/KK-Dev0/SAHAAY.git
cd SAHAAY
npm install
```

### Environment Configuration

Create a local `.env` file in the repository root (gitignored via [.gitignore](./.gitignore)). Never place secrets in client code, `VITE_*` variables, logs, or version control.

```env
# Minimal local development configuration
NODE_ENV=development
HOST=0.0.0.0
PORT=3001
TRUST_PROXY=1

# Optional: omit to run offline with Interactive Replay Demos & mock tests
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
PILOT_MODE=false
```

<details>
<summary><strong>Expand full production &amp; controlled-pilot environment variables</strong></summary>

```env
# Explicit production HTTPS origin behind reverse proxies (Render / Cloud Run):
# PUBLIC_ORIGIN=https://your-service-domain.example

# Server runtime & DoS caps (ephemeral RAM only)
MAX_ACTIVE_SESSIONS=50
MAX_TOTAL_RAM_MB=128
SESSION_TTL_MINUTES=30
MAX_REQUESTS_PER_MINUTE=30
# MAX_SESSION_LIFETIME_MINUTES=60
# MAX_CASES_PER_SESSION=10
# MAX_BYTES_PER_SESSION_MB=4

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
# PILOT_CONSUMED_INVITES_FILE=/var/lib/sahaay/consumed-invites.json

# Optional non-browser API bearer token (>=32 high-entropy chars) for automated clients without Origin.
# Never expose to browser code; requests containing Sec-Fetch-* or Cookie headers are rejected.
# API_CLIENT_TOKEN=<32+-char-random-secret>
```

</details>

### Local Development, Build &amp; Verification Commands

```bash
# Development (run Express server and Vite dev server in separate terminals)
npm run dev:server
npm run dev:client

# Strict TypeScript typecheck (client + server) & production build
npm run typecheck
npm run build

# Start compiled production server (serves API + dist/client + GET /api/health)
npm start

# Run the entire automated Vitest suite (25 test files, 133 tests — zero live API spend)
npm test

# Run readiness & regression suites, 36-case synthetic eval, 3 replay demos, Chromium a11y QA, and audit
npm run test:readiness
npm run eval:phase6
npm run demo:replay
npx tsx probes/phase5-browser-a11y-qa.ts
npm audit
```

### Container &amp; Deployment Notes
- **Docker:** A multi-stage, non-root [Dockerfile](./Dockerfile) and [.dockerignore](./.dockerignore) are included (`node:24-slim`, `USER node`, `HOST=0.0.0.0`, `PORT=8080`, `CMD ["node", "dist/server/index.js"]`).
- **Live Competition Demo (Render Free Tier):** Currently running at **[https://sahaay-gemini-test.onrender.com](https://sahaay-gemini-test.onrender.com)** with `gemini-3.5-flash-lite`, HSTS, strict CSP, `no-store` API headers, `__Host-` session cookies, and `GET /api/health`. *(Note: Render Free Tier sleeps after 15 minutes of inactivity, wiping in-memory sessions on wake.)*
- **Target Production Architecture (Google Cloud Run — Planned):** No paid GCP billing has been enabled and SAHAAY is **not** yet deployed to Cloud Run. Deploy with `--min-instances 1 --max-instances 1` (single-instance RAM sessions until an ephemeral VPC Redis store is added), `PUBLIC_ORIGIN=https://<your-cloud-run-url>`, `TRUST_PROXY=1`, and Secret Manager for `GEMINI_API_KEY`. See [readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md](./readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md).

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Testing and Quality

Automated tests, synthetic evaluations, headless browser checks, and live API checks are reported separately — synthetic harnesses never represent real-world clinical or extraction accuracy.

| Verification Layer | Verified Result | Exact Scope &amp; Honest Boundary |
|---|---|---|
| `npm run typecheck` | **PASS** (`0` errors) | Client + server strict TypeScript check (`strict`, `noUnusedLocals`, `noUnusedParameters`) |
| `npm run build` | **PASS** | `dist/client` JS `358.10 kB` (`107.12 kB` gzip) + `dist/server`; client bundle secret scan `0` hits |
| `npm test` (`vitest run`) | **PASS** (`25/25` files, `133/133` tests) | Phases 0–6 + `tests/readiness/*` (`56/56`: CSRF, pilot fail-closed, `AUD-01..12` &amp; `FIN-01..04`, load, mocked `/verify`, bounded retry/backoff, workspace UX, ErrorBoundary, WAI-ARIA keyboard nav, over-limit Blob URL cleanup &amp; API JSON 404) |
| `npm run eval:phase6` | **PASS** (`36/36` cases, `100%` across `10` metrics) | Deterministic mock-LLM synthetic harness — **does NOT measure real-world live LLM accuracy** |
| `npm run demo:replay` | **PASS** (`3/3` demos) | Server-backed Civic, Healthcare, and Emergency synthetic replay flows (zero live spend) |
| `probes/phase5-browser-a11y-qa.ts` | **PASS** (`6/6` views, `0` violations, `0` console/page errors) | Automated Chromium WCAG 2.2 structure, roving `tabIndex`, menu keyboard nav, contrast, 48px targets, 320px/200% zoom, EN/HI/BN rendering — **human NVDA/JAWS/VoiceOver/TalkBack audit still required** |
| Live Free-Tier Smoke (`gemini-3.5-flash-lite`) | **PASS** (`HTTP 200`) | Verified both locally (`12.1 s`) and on live Render (`5.98 s`, `domains: ["CIVIC"]`, `3` facts, `2` local actions, `0` fabricated verified claims) |
| `npm audit` | **PASS** (`0` vulnerabilities) | Dependency vulnerability check only — **independent penetration test still required** |

See [TEST_PLAN.md](./TEST_PLAN.md) for the full requirement traceability matrix (`V3-01`..`V3-16`).

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Project Limitations and Future Scope

### Current Known Limitations
1. **Unbilled Search Grounding (`GROUNDING_AVAILABLE=false`):** Gemini Free Tier returns `HTTP 429 NO_BILLING_429` for Google Search Grounding; live Vertex redirect resolution has not been verified under paid billing (`NOT TESTED`).
2. **Hosting Constraints:** The current Render Free Tier preview sleeps after 15 minutes (clearing ephemeral RAM sessions) and sits outside India; Google Cloud Run (`asia-south1`) deployment requires paid GCP billing.
3. **Pending Human Governance Reviews:** Healthcare guidance ([CLINICAL_REVIEW_PACKET.md](./readiness/CLINICAL_REVIEW_PACKET.md)), disaster checklists &amp; helplines ([DISASTER_SAFETY_REVIEW_PACKET.md](./readiness/DISASTER_SAFETY_REVIEW_PACKET.md)), Hindi/Bengali `AGENT_DRAFT` strings/lexicons ([HI_BN_NATIVE_REVIEW.md](./readiness/HI_BN_NATIVE_REVIEW.md)), Indian DPDP Act 2023 / Rules 2025 legal counsel sign-off ([DPDP_LEGAL_REVIEW_PACKET.md](./readiness/DPDP_LEGAL_REVIEW_PACKET.md)), live human screen-reader auditing ([ACCESSIBILITY_MANUAL_AUDIT.md](./readiness/ACCESSIBILITY_MANUAL_AUDIT.md)), and external penetration testing ([SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md](./readiness/SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md)) remain open before real-world public launch.
4. **Best-Effort PII Redaction:** Regex/heuristic scrubbing ([piiScrubber.ts](./src/shared/piiScrubber.ts)) cannot guarantee 100% recall on arbitrary names or typos; users must review the redacted preview before sharing.

### Planned Future Scope *(Not Yet Built)*
- **Paid Google Search Grounding &amp; Live `.gov.in` / `.nic.in` Redirect Verification** under billed API credentials.
- **Google Cloud Run (`asia-south1`) Hosting** with Secret Manager, `--min-instances=1`, Cloud Armor WAF, and ephemeral VPC Redis for horizontal session scaling.
- **Stage 2A Controlled English Civic Pilot** (invite-only cohort after operator governance sign-off) followed by clinician- and native-reviewer-approved Healthcare and HI/BN expansion.
- **Additional Indian Regional Languages** and optional encrypted offline export formats once native-speaker safety lexicons are human-reviewed. *(Live weather/traffic feeds, location-based shelter/clinic discovery, video uploads, and persistent user accounts remain deliberately out of scope and unbuilt.)*

See [LIMITATIONS.md](./LIMITATIONS.md) and [readiness/OPEN_RISKS_AND_BLOCKERS.md](./readiness/OPEN_RISKS_AND_BLOCKERS.md) for the full technical risk register.

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Contributing

Focused, safety-conscious contributions are welcome once you fork the repository and work on a feature branch:

1. **Use synthetic data only** in tests, issues, screenshots, and PRs — never commit real personal, medical, or government notice data, `.env` files, or API keys.
2. **Preserve deterministic safety boundaries** — never weaken urgency floors, healthcare non-diagnosis guardrails, CSRF/origin validation, or closed `ToolRegistry` enforcement.
3. **Run the full local validation suite** before opening a pull request:
   ```bash
   npm run typecheck && npm run build && npm test && npm run eval:phase6 && npm run demo:replay
   ```
4. **Keep accessibility and multilingual support intact** — test keyboard focus, ARIA landmarks, and EN/HI/BN rendering (`npx tsx probes/phase5-browser-a11y-qa.ts`).

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

## Acknowledgements and Project Information

- **Author &amp; Repository:** [KK-Dev0/SAHAAY](https://github.com/KK-Dev0/SAHAAY)
- **Competition Track:** **Prompt Wars &times; Hoollow — Social Benefit**
- **Licence Status:** No separate open-source `LICENSE` file is currently committed in the repository (`package.json` marks the package `"private": true`); all rights remain with the repository author unless a licence file is added.

### Companion &amp; Readiness Documentation

| Core Engineering Docs | Level 2 &amp; Level 3 Readiness Pack |
|---|---|
| [ARCHITECTURE.md](./ARCHITECTURE.md) &mdash; Two-Lane design, schemas &amp; DAG | [readiness/READINESS_MASTER_PLAN.md](./readiness/READINESS_MASTER_PLAN.md) &mdash; Master readiness roadmap |
| [SECURITY.md](./SECURITY.md) &mdash; Threat model, CSRF &amp; allowlists | [readiness/LEVEL_2_CONTROLLED_PILOT.md](./readiness/LEVEL_2_CONTROLLED_PILOT.md) &mdash; Stage 2A pilot controls |
| [PRIVACY.md](./PRIVACY.md) &mdash; Ephemeral RAM, EXIF &amp; DPDP controls | [readiness/LEVEL_3_PRODUCTION_READINESS.md](./readiness/LEVEL_3_PRODUCTION_READINESS.md) &mdash; Public launch exit gates |
| [TEST_PLAN.md](./TEST_PLAN.md) &mdash; Traceability matrix &amp; QA suites | [readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md](./readiness/PRODUCTION_INFRASTRUCTURE_PLAN.md) &mdash; Cloud Run vs. Render plan |
| [LIMITATIONS.md](./LIMITATIONS.md) &mdash; Known limits &amp; risk register | [readiness/SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md](./readiness/SECURITY_ASSESSMENT_AND_PENTEST_SCOPE.md) &mdash; Findings &amp; pentest scope |
| | [readiness/OPEN_RISKS_AND_BLOCKERS.md](./readiness/OPEN_RISKS_AND_BLOCKERS.md) &mdash; Launch blockers (`BLK-01`..`BLK-09`) |
| | [readiness/PRODUCTION_SIGNOFF_REGISTER.md](./readiness/PRODUCTION_SIGNOFF_REGISTER.md) &mdash; Evidence &amp; sign-off register |

<p align="center">
  <img src="./docs/assets/divider-orb-glow.svg" alt="" width="100%" />
</p>

<div align="center">

### Calm clarity when it matters most.

Built for citizens navigating confusing paperwork, stressful medical reports, and urgent moments &mdash; with transparent limits, ephemeral privacy, and human control at every step.

<br />

<a href="https://sahaay-gemini-test.onrender.com"><strong>Launch SAHAAY Live Demo</strong></a>
&nbsp;&nbsp;&middot;&nbsp;&nbsp;
<a href="https://github.com/KK-Dev0/SAHAAY"><strong>Explore the Repository</strong></a>

</div>
