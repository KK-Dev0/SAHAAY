# SAHAAY — Accessibility Manual Audit Protocol & WCAG 2.2 AA Matrix

> **Classification:** **`VERIFIED` (Automated Chromium Structural Check Only) / `NOT TESTED` & `PENDING REVIEW` (Live Human Screen-Reader & Manual WCAG 2.2 AA Audit)**
> **Honesty & Compliance Boundary (Patch J):** Automated browser audits catch structural regressions but **do NOT constitute a complete WCAG 2.2 AA audit or conformance certification**. Live human testing with **NVDA**, **JAWS**, **VoiceOver**, and **TalkBack** has **NOT** been performed (`NOT TESTED`) and remains `PENDING REVIEW` / `BLOCKED`.

---

## 1. Automated Verification Executed (Verified `2026-12-08`)

Executed `probes/phase5-browser-a11y-qa.ts` against the fresh production Vite build (`dist/client/`) in headless **Playwright Chromium (`playwright@1.65.2`)**, plus JSDOM unit tests (`tests/phase5/accessibility-and-multilingual-ui.test.tsx`):

| Check Category | Views / Scope Tested | Result (`2026-12-08`) |
|---|---|---|
| Semantic landmarks (`header`, `nav[aria-label]`, `main#main-content`) | All 6 views | `PASS` (`0` violations) |
| ARIA `tablist` / `tab` / `tabpanel` linkage | All 6 views | `PASS` (`0` violations) |
| Single visible `<h1>` & non-skipped heading hierarchy | All 6 views | `PASS` (`0` violations) |
| Accessible names on all inputs, selects, textareas, buttons, links | All 6 views | `PASS` (`0` violations) |
| Computed WCAG AA text contrast (`>= 4.5:1` normal, `>= 3.0:1` large) | All 6 views | `PASS` (`0` violations) |
| Interactive touch target size (`>= 48 x 48 px` CSS) | All 6 views | `PASS` (`0` violations) |
| Reflow at `320 px` mobile width & `200%` zoom (`640 px` viewport) | All 6 views | `PASS` (`scrollWidth === clientWidth`, `overflow: false`) |
| `prefers-reduced-motion: reduce` media query | Chromium emulated | `PASS` (`transitionDuration: 1e-05s`) |
| Skip-to-main-content link visibility on first `Tab` | Chromium keyboard | `PASS` (`isSkipLink: true`, `visibleRectLeft: 12`) |
| Custom file-input label focus ring (`.file-label:focus-within`) | Chromium keyboard | `PASS` (`solid 3px`) |
| Devanagari (`hi-IN`) & Bengali (`bn-IN`) font shaping & mojibake | Chromium fonts + screenshots | `PASS` (`Noto Sans Devanagari` & `Noto Sans Bengali` loaded, `hasMojibake: false`) |
| **Live human screen-reader walkthrough (NVDA / JAWS / VoiceOver / TalkBack)** | Physical OS + AT | **`NOT RUN — EXTERNAL HUMAN TEST REQUIRED`** |

---

## 2. Known Accessibility & Localization Gaps Surfaced for Remediation

| ID | WCAG 2.2 SC | Severity | Finding | Status |
|---|---|---|---|---|
| `A11Y-01` | 3.1.2 Language of Parts | Low–Medium | Added `lang="en"` attributes on the untranslated English Start hero eyebrow, `<h1>`, and `<h2>` when `hi-IN`/`bn-IN` is active (`src/client/App.tsx`). Remaining secondary English labels/cards across workspace views still require full native localization and screen-reader pronunciation verification. | `PARTIALLY REMEDIATED` (hero fixed; full HI/BN localization coordinated with [HI_BN_NATIVE_REVIEW.md](./HI_BN_NATIVE_REVIEW.md)) |
| `A11Y-02` | 4.1.3 Status Messages | Low–Medium | Replay Mode dismissible toast, inline loading spinners, and async fact-edit `"What changed"` announcements need live auditory verification under NVDA/VoiceOver to ensure polite (`aria-live="polite"`) vs assertive (`role="alert"`) announcements neither spam nor stay silent. | `OPEN — HUMAN AT TEST REQUIRED` |
| `A11Y-03` | 2.1.1 / 2.4.3 Keyboard & Focus | Low–Medium | After switching tabs (`role="tab"`) or dismissing a modal/toast or clicking **End Session & Delete All Data Now**, verify focus moves predictably and arrow-key tab navigation (`ArrowLeft`/`ArrowRight`) matches ARIA Authoring Practices for `tablist`. | `OPEN — HUMAN AT TEST REQUIRED` |
| `A11Y-04` | 1.4.11 Non-text Contrast | Low | Automated contrast script audits text nodes, not graphical focus borders, canvas ambient backdrop contrast behind translucent cards, or disabled/secondary icon strokes. Needs manual contrast meter spot-check. | `OPEN — MANUAL CHECK REQUIRED` |

---

## 3. Manual Assistive-Technology Test Protocol (Must Execute Before Pilot / Public Sign-Off)

### Target Assistive Technology Matrix
| Platform | Screen Reader / AT | Browser | Languages | Scope | Status |
|---|---|---|---|---|---|
| Windows 11 | **NVDA** (latest) | Firefox & Chrome | `en-IN`, `hi-IN`, `bn-IN` | Level 2 (EN) & Level 3 (All) | `PENDING` |
| Windows 11 | **JAWS** (latest) | Chrome / Edge | `en-IN` | Level 3 | `PENDING` |
| macOS / iOS | **VoiceOver** | Safari | `en-IN`, `hi-IN`, `bn-IN` | Level 2 (EN) & Level 3 (All) | `PENDING` |
| Android | **TalkBack** | Chrome Mobile | `en-IN`, `hi-IN`, `bn-IN` | Level 2 (EN) & Level 3 (All) | `PENDING` |
| Desktop (No AT) | **Keyboard-only** (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Esc`) + **200%/400% Zoom** + **Windows High Contrast / Forced Colors** | Chrome & Firefox | `en-IN`, `hi-IN`, `bn-IN` | Level 2 & Level 3 | `PENDING` |

### Step-by-Step Manual Walkthrough Script
1. **Landing & Language Switch (`#start`):**
   - Press `Tab` once -> confirm `"Skip to main content"` is visibly focused and jumps to `<main#main-content>`.
   - Switch language (`en-IN` -> `hi-IN` -> `bn-IN`) -> confirm screen reader switches voice/pronunciation cleanly (record any English-in-HI/BN mispronunciations under `A11Y-01`).
2. **Pre-Submit Safety Banner & 18+ Consent:**
   - Type `"I have severe chest pain"` -> confirm `SafetyBanner` announces immediately via `role="alert"` without stealing keyboard focus unpredictably.
   - Try submitting without checking 18+ box -> confirm error is announced and associated clearly.
   - Test VoiceRecorder keyboard activation, permission-denied banner announcement, and audio file upload fallback.
3. **Workspace Views (Load `civic`, `healthcare`, `emergency` Replay Demos):**
   - Navigate every tab (`Start`, `Understanding`, `Verification`, `Action Plan`, `Summary & Share`, `Privacy & Settings`) using keyboard only.
   - Verify **Healthcare 3 separated headings** are navigable via screen-reader heading shortcuts (`H` / `2` / `3`).
   - Verify **Emergency** location confirmation form announces saved location (`role="status"`), and verified helpline chips read `"Call 112 - National Emergency Number..."` cleanly.
   - Verify **Verification** approval prompt and two-step full-URL confirmation dialog announce destination URL clearly before opening.
   - Verify **Summary & Share** redaction checkbox state (`checked`/`unchecked`), warning note, preview `<pre>`, and download/copy feedback.
   - Verify **Privacy & Settings** `"Larger Text Size"` (`aria-pressed`), `"Plain Language Mode"`, and **End Session & Delete All Data Now** keyboard execution & focus reset.
4. **Visual / Motor Stress Checks:**
   - Zoom to `200%` and `400%` at `1280px` width -> zero clipped controls or horizontal scrolling.
   - Enable OS **Reduce Motion** -> confirm particle orb animation pauses/stays static and transitions collapse.
   - Enable Windows **Contrast Themes (`forced-colors: active`)** -> confirm focus rings, buttons, checkboxes, and safety alerts remain clearly distinguishable.

---

## 4. WCAG 2.2 AA Audit Sign-Off Matrix (External Auditor — Pending)

| WCAG Principle | Key Level A / AA Criteria | Automated Chromium | Manual Human Audit | Status |
|---|---|---|---|---|
| **1. Perceivable** | 1.1.1, 1.3.1, 1.4.3, 1.4.4, 1.4.10, 1.4.11, 1.4.12 | Partial (`VERIFIED` automated on 1.3.1, 1.4.3, 1.4.10) | `NOT TESTED` | `PENDING REVIEW` |
| **2. Operable** | 2.1.1, 2.1.2, 2.4.1, 2.4.3, 2.4.6, 2.4.7, 2.4.11, 2.5.8 | Partial (`VERIFIED` automated on 2.4.1, 2.4.6, 2.5.8) | `NOT TESTED` | `PENDING REVIEW` |
| **3. Understandable** | 3.1.1, 3.1.2, 3.2.1, 3.2.2, 3.3.1, 3.3.2, 3.3.3 | Partial (`VERIFIED` automated on 3.1.1, 3.3.2) | `NOT TESTED` (`A11Y-01` open) | `PENDING REVIEW` |
| **4. Robust** | 4.1.2, 4.1.3 | Partial (`VERIFIED` automated on 4.1.2) | `NOT TESTED` (`A11Y-02` open) | `PENDING REVIEW` |

- **Independent Accessibility Auditor:** `[PENDING — NOT YET APPOINTED]` | **Signed:** `[UNSIGNED]`
