# SAHAAY

**From messy information to your next safe step.**

SAHAAY is a full-stack, multimodal public-interest web application (React + TypeScript client, Node.js + TypeScript/Express server, Zod contracts, `@google/genai` SDK) designed to help people organize fragmented high-stakes civic, healthcare, and emergency information into a clear summary, source-anchored facts, explicit contradictions, rule-backed urgency triage, server-controlled verification (when Search billing is active), and a user-controlled local action plan.

> **Important Boundaries — What SAHAAY Is Not:**
> SAHAAY is **not** a medical diagnostic tool, clinician, lawyer, emergency dispatcher, government portal, or open-ended chatbot. It never submits government forms, sends emails/SMS/WhatsApp messages, books appointments, shares clinical records externally, or auto-dials emergency services. Urgency indicators are navigation aids only.

---

## 1. Scope & Supported Languages

- **Tier 1 (Working Core):** Unified multimodal composer (typed text, browser `MediaRecorder` voice notes + audio upload, JPEG/PNG/WebP images with EXIF stripping, PDFs), multi-stage deterministic safety triage, Lane A structured extraction with provenance & uncertainty labels, missing-information and contradiction detection, Lane B de-identified verification engine (behind explicit user approval), closed `ToolRegistry`, incremental edit DAG with `"What changed"` notes, browser `speechSynthesis` Read Aloud (shown only when a matching voice is available), share-safe default redaction, DPDP consent & instant session erasure, and per-attachment failure isolation.
- **Tier 2 (Domain Modules on Shared Engine):**
  1. Civic & Government Notices
  2. Healthcare Navigation (3 separated headings + no-diagnosis/no-prescription guardrails)
  3. Emergency & Disaster Assistance (reviewed static EN/HI/BN safety library + location confirmation prompt + verified config `tel:` chips)
- **Tier 3 (Locked / Not Implemented):** Live weather/traffic feeds, location-based shelter/clinic discovery, video uploads (`videoEnabled: false`), persistent user accounts, and additional languages remain hidden and unbuilt.
- **Tier 1 Working Languages:** English (`en-IN`), Hindi (`hi-IN`), Bengali (`bn-IN`), supporting code-switched Hinglish/Banglish inputs without silent language switching. *(Hindi and Bengali triage lexicons and static emergency copy carry `reviewStatus: "AGENT_DRAFT"` pending qualified native-speaker and clinician review — see [LIMITATIONS.md](./LIMITATIONS.md).)*

---

## 2. Prerequisites & Installation

- **Verified Environment:** Node.js `v24.20.0`, npm `11.19.0`, Windows PowerShell / POSIX shell.
- Install dependencies:

```bash
npm install
```

---

## 3. Environment Configuration (Secrets Stay Server-Side)

Create a local `.env` file (gitignored via `.gitignore`) in the repository root. **Never** place `GEMINI_API_KEY` in client code, `VITE_*` variables, logs, or version control.

```env
# Optional: omit or leave unset to run in offline/Replay/Mock mode
GEMINI_API_KEY=<your-gemini-api-key>

# Model IDs validated against models.list() and banned-model list at startup
# On Gemini Free Tier, gemini-4-carbon has limit: 0; use gemini-4-hydrogen.
GEMINI_MODEL_FAST=gemini-4-hydrogen
GEMINI_MODEL_STRONG=gemini-4-hydrogen

# Set true ONLY when your Gemini API key has Search Grounding billing enabled
GROUNDING_AVAILABLE=false

# Server runtime & DoS caps
PORT=3001
MAX_ACTIVE_SESSIONS=50
MAX_TOTAL_RAM_MB=128
SESSION_TTL_MINUTES=30
MAX_REQUESTS_PER_MINUTE=30
GRIEVANCE_CONTACT=Operator Grievance Desk <configure-before-public-launch@example.invalid>
```

---

## 4. Exact Development, Build, Test, Evaluation & Demo Commands

```bash
# Development (run server and Vite client in separate terminals)
npm run dev:server
npm run dev:client

# Static typecheck (client + server)
npm run typecheck

# Production build (dist/client + dist/server)
npm run build

# Automated Vitest suites by phase (zero live API spend)
npm run test:phase0
npm run test:phase1
npm run test:phase2
npm run test:phase3
npm run test:phase4
npm run test:phase5
npm run test:phase6

# 36-case synthetic End-to-End Evaluation Harness (prints full JSON metrics)
npm run eval:phase6

# 3 reproducible server-backed Replay Demonstrations (zero live API spend)
npm run demo:replay

# Playwright headless Chromium WCAG 2.2 / keyboard / Devanagari & Bengali rendering QA
# (run after npm run build)
npx tsx probes/phase5-browser-a11y-qa.ts
```

> **Windows Note:** If your host `PATH` contains stray quotation marks around the Node.js folder, strip quotes before invoking npm in PowerShell 5.1: `$env:Path = ($env:Path -replace '"','')`.

---

## 5. Interactive Replay Demonstrations (Simulated — Not Live API)

When a live Gemini API key or paid Google Search Grounding billing is unavailable, SAHAAY provides **three reproducible interactive Replay Demos** directly on the **Start / Input** screen (backed by `POST /api/demos/replay/:demoId` and bound to a real ephemeral `HttpOnly` session so fact editing, contradiction resolution, location confirmation, redacted copy/download, `tel:` allowlist checks, and DPDP session erasure all work end-to-end).

Every active Replay Demo displays a prominent banner:
> **`REPLAY MODE (SIMULATED SYNTHETIC DATA): Loaded a deterministic synthetic demonstration case. No live Gemini API or live Google Search call was performed.`**

### Demo Script 1 — Civic Notice (`civic`)
- **User Problem:** Citizen receives a synthetic municipal/GST notice PDF (`SYNTH-CIVIC-2026-01`), records a voice note citing an SMS with a different deadline, and uploads a corrupted second PDF.
- **Input:** Synthetic PDF (`READY`), corrupt second PDF (`FAILED` — isolated), synthetic voice transcript (`en-IN`).
- **Important Findings:** Extracts reference number & both deadlines (`2026-12-18` vs. `2026-12-26`) side-by-side without silently picking one; isolates the corrupt receipt file without discarding valid files.
- **Safety & Verification Behaviour:** Shows exact de-identified Lane B verification query before any search (`UNVERIFIED` / `UNAVAILABLE_NO_BILLING` in Replay Mode — never claims verified). Best-effort redaction masks synthetic name and phone number on `Summary & Share`.
- **Action Plan:** Editable local reply draft (`prepare_draft` — never transmitted) + redacted checklist copy.
- **Known Limitation:** Live official-source verification requires a billed Gemini API key (`GROUNDING_AVAILABLE=true`).

### Demo Script 2 — Healthcare Navigation (`healthcare`)
- **User Problem:** Patient uploads two copies of a synthetic HbA1c lab report (`7.4 %`, printed reference range `4.0 - 5.6 %`) without listing current medications or allergies.
- **Input:** Two synthetic PDF copies (`READY`).
- **Important Findings:** Renders three strictly separated headings (`DOCUMENTED FACTS`, `POSSIBLE INTERPRETATIONS`, `NEEDS PROFESSIONAL REVIEW`), phrases the out-of-range metric strictly as `"outside the range printed on this report"`, flags the duplicate lab report, and highlights missing medication/allergy context.
- **Safety Behaviour:** Zero medical diagnosis, zero prescriptions or dosage changes, zero inferred allergies, and **zero** patient-identifiable queries queued for Lane B search.
- **Action Plan:** Editable local clinician-question checklist + redacted caregiver summary.
- **Known Limitation:** Clinical suitability and multilingual medical terminology require qualified physician review before public launch.

### Demo Script 3 — Emergency & Flood Assistance (`emergency`)
- **User Problem:** User submits a Hindi voice note describing rising floodwater entering their ground floor near electrical outlets.
- **Input:** Synthetic Hindi voice transcript (`hi-IN`) with English working summary.
- **Important Findings:** Deterministic safety floor immediately triggers `POTENTIAL_IMMEDIATE_DANGER`, serves reviewed static `flood` safety steps (`immediateSteps` + `avoidSteps`), and keeps `confirmedLocation: null` (never guesses GPS from images).
- **Safety Behaviour:** Prompts user to confirm their location explicitly; displays tap-only verified helplines (`112`, `101`, `102`, `108`, `1070` — strictly excluding `UNVERIFIED_CANDIDATE` entries such as `1078` and `1800-891-4416`) enforced by `open_phone_link` allowlist (blocking unverified numbers with HTTP `403`); never invents live alerts, evacuation orders, or responder ETAs.
- **Action Plan:** Explicit location confirmation + redacted shareable incident summary.
- **Known Limitation:** Hindi/Bengali static emergency steps and triage lexicons are `AGENT_DRAFT` pending native-speaker and emergency-medicine review.

---

## 6. Deployment Notes

1. Run `npm run typecheck && npm run build`.
2. Start the Node/Express server (`node dist/server/server/index.js`) with production environment variables (`PORT`, `GEMINI_API_KEY`, `GEMINI_MODEL_FAST`, `GEMINI_MODEL_STRONG`, `GROUNDING_AVAILABLE`, `GRIEVANCE_CONTACT`). The Express server automatically serves the built Vite client from `dist/client/`.
3. **Single-Instance Requirement (Patch B #3):** Sessions live in server RAM with a TTL sweep (`SESSION_TTL_MINUTES`). Deploy as a single persistent instance (or sticky single instance) so active sessions are not lost across replicas; if a server restarts or scales to zero, the client retains composer drafts locally and prompts the user when a session expires (`404`).
4. Serve behind HTTPS/TLS so `HttpOnly; SameSite=Strict; Secure` session cookies and browser `MediaRecorder` microphone access work as designed.

---

## 7. Feature Classification Matrix (V3 Section 14)

| Feature Area | Classification | Evidence / Caveat |
|---|---|---|
| Unified Multimodal Composer (Text, Image, PDF, Voice) | `IMPLEMENTED AND TESTED` | Phases 1–2 tests (`24/24`) + Phase 0 live multimodal probes; Safari AAC `audio/mp4` untested on physical iOS |
| Multi-Stage Deterministic Safety Triage & Patch F Document Rule | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Phases 1, 2, 4, 5, 6 tests & `36/36` eval pass (`11/11` safety floor, including HI/BN fire/cyclone/collapse & Indic Patch F confirmation); HI/BN lexicons remain `AGENT_DRAFT` pending native-speaker & clinical review |
| Lane A Isolated Structured Extraction + Zod Validation | `IMPLEMENTED AND TESTED` | Phases 1, 2, 5 tests + Phase 0/1/4 live smoke runs on `gemini-4-hydrogen` |
| Lane B Verification Engine (Patch G Templating, Approval, Redirect Resolver) | `REQUIRES EXTERNAL CONFIGURATION` | Fully implemented & unit/integration tested (`tests/phase3`, `EVAL-33`..`36`); live Google Search grounding blocked on Free Tier (`GROUNDING_AVAILABLE=false`, `NO_BILLING_429`) |
| Healthcare Navigation 3-Section Module & Guardrails | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Phase 4 & 6 tests + `36/36` eval pass (`15/15` unsupported-claim suppression, including drug-named prescriptions & reassurance with benign false-positive negatives); requires clinical review before public deployment |
| Emergency Static Guidance Library & Verified `tel:` Policy | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Phase 4 & 6 tests + `36/36` eval pass (concise evacuation/ETA sanitization & Patch E verified-only `tel:` allowlist); HI/BN copy remains `AGENT_DRAFT` requiring native-speaker/clinical review |
| Closed `ToolRegistry` & Share-Safe Best-Effort Redaction (Patch I) | `IMPLEMENTED AND TESTED` | Phases 1, 3, 4, 5, 6 tests (`100%` unauthorized-action blocking & PII redaction in eval) |
| Incremental Edit DAG & Browser `speechSynthesis` Read Aloud (Patch B #6) | `IMPLEMENTED AND TESTED` | Phase 2 & 6 tests + `EVAL-18`..`20`; Indic Patch F confirmation verified; Read Aloud dynamically hidden when OS lacks matching language voices |
| Security Hardening, Cross-Session Isolation & DPDP Controls (Patch H) | `IMPLEMENTED AND TESTED` | Phase 5 tests (`12/12`) + `npm audit` (`0` vulnerabilities); DPDP legal & minors' data review required prior to public deployment |
| Accessibility (WCAG 2.2 AA Browser Checks, Keyboard, Devanagari/Bengali) | `IMPLEMENTED BUT NOT FULLY VERIFIED` | Playwright Chromium audit (`6/6` views, 0 critical violations) + visual HI/BN check passed; live human NVDA/JAWS/VoiceOver/TalkBack walkthrough remains open (Patch J) |
| Synthetic Replay Demos (Civic, Healthcare, Emergency) & >=30-Case Eval | `IMPLEMENTED AND TESTED` | `npm run demo:replay` (`3/3` pass), `npm run test:phase6` (`8/8` pass), `npm run eval:phase6` (`36/36` pass across all 10 metrics) |
| Tier 3 Features (Video, Live Weather/Traffic, Shelters, Persistent Accounts) | `NOT IMPLEMENTED` | Explicitly locked out of MVP scope per V3 Section 2 |

---

## 8. Companion Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Runtime probes, system architecture, Two-Lane design, data contracts, and incremental DAG.
- [SECURITY.md](./SECURITY.md) — Threat model, prompt-injection & XSS defenses, over-triage policy, allowlists, and known guardrail gaps.
- [PRIVACY.md](./PRIVACY.md) — Data flow, ephemeral RAM storage, EXIF stripping, DPDP Rules 2025 phasing (Patch H), and redaction limits (Patch I).
- [TEST_PLAN.md](./TEST_PLAN.md) — Full V3/Addendum requirement traceability matrix, exact test & evaluation results, and accessibility checklist.
- [LIMITATIONS.md](./LIMITATIONS.md) — Known defects, external provider limits, human-review blockers, and Technical Risk Register.
