import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createApp } from '../src/server/app.js';
import type { ServerConfig } from '../src/server/config/env.js';
import { MockLlmClient } from '../src/server/services/llmClient.js';

interface ViewAuditResult {
  viewName: string;
  h1Count: number;
  headingOrderViolations: string[];
  landmarkViolations: string[];
  tablistViolations: string[];
  unlabeledControls: string[];
  contrastViolations: Array<{ text: string; ratio: number; required: number; fg: string; bg: string }>;
  touchTargetViolations: Array<{ tag: string; label: string; width: number; height: number }>;
  overflowAt320Px: { scrollWidth: number; clientWidth: number; overflow: boolean };
  overflowAtZoom200: { scrollWidth: number; clientWidth: number; overflow: boolean };
}

function makeOfflineConfig(): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    maxActiveSessions: 20,
    maxTotalRamMb: 128,
    sessionTtlMs: 30 * 60 * 1000,
    maxRequestsPerMinute: 200,
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact: 'Synthetic Operator Desk <operator@example.invalid>',
  };
}

function makeRichMockLlm(): MockLlmClient {
  return new MockLlmClient(async (req) => {
    const isHi = req.selectedLanguage === 'hi-IN';
    const isBn = req.selectedLanguage === 'bn-IN';
    return {
      intentPrimary: isHi
        ? 'स्वास्थ्य रिपोर्ट और आपातकालीन मार्गदर्शन व्यवस्थित करें'
        : isBn
          ? 'স্বাস্থ্য রিপোর্ট এবং জরুরি নির্দেশিকা গুছিয়ে নিন'
          : 'Organize lab report, civic notice, and safety steps',
      intentSecondary: ['Verify official civic rule'],
      domains: ['HEALTH', 'EMERGENCY', 'CIVIC'],
      jurisdiction: req.jurisdiction ?? 'India — Maharashtra',
      summary: isHi
        ? 'आपके रक्त परीक्षण (HbA1c 7.4 %) में मान रिपोर्ट की मुद्रित सीमा से बाहर है और बाढ़ के लिए सुरक्षा कदम दिए गए हैं।'
        : isBn
          ? 'আপনার রক্ত পরীক্ষার মান (HbA1c 7.4 %) রিপোর্টে মুদ্রিত সীমার বাইরে এবং বন্যার জরুরি নির্দেশিকা দেওয়া হয়েছে।'
          : 'Your HbA1c value (7.4 %) is outside the range printed on this report, and static flood safety guidance is provided alongside civic notice steps.',
      summaryOriginalLanguage: req.userText || 'Synthetic multilingual case input.',
      modelSuggestedUrgency: 'HIGH_PRIORITY',
      urgencyReasons: ['Floodwater and out-of-range lab report require careful review.'],
      extractedPlainTextForSafetyCheck: req.userText,
      attachmentReadable: true,
      attachmentPageCount: 1,
      attachmentReadError: null,
      facts: [
        {
          label: 'HbA1c',
          value: '7.4',
          unit: '%',
          referenceRange: '4.0 - 5.6 %',
          sourcePage: 1,
          sourceSpan: 'HbA1c: 7.4 % (4.0 - 5.6 %)',
          originalDate: '2026-12-01',
          detectedLanguage: req.selectedLanguage,
          extractionType: 'EXPLICIT',
          uncertainty: 'EXTRACTED_FROM_SOURCE',
          confirmationRequired: true,
        },
      ],
      timeline: [
        {
          date: '2026-12-01',
          label: 'Lab Report Date',
          description: 'Synthetic HbA1c test recorded',
          sourcePage: 1,
        },
      ],
      contradictions: [
        {
          description: 'Report date differs from spoken date',
          sideAValue: '2026-12-01',
          sideBValue: '2026-12-04',
          whyItMatters: 'Clinician needs to know which test is more recent.',
        },
      ],
      missingInformation: ['Confirm current city/district if emergency help is needed'],
      clarificationQuestions: [
        {
          question: 'Which date matches your printed lab receipt?',
          reason: 'Helps order your timeline accurately.',
        },
      ],
      claimCandidates: [
        {
          claim: 'Check Ayushman Bharat PM-JAY eligibility rules',
          claimType: 'DOCUMENT_REQUIREMENT',
          actOrScheme: 'Ayushman Bharat PM-JAY',
          formCode: null,
          state: 'Maharashtra',
          year: '2026',
        },
      ],
      detectedPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
      proposedActions: [
        {
          bucket: 'DO_NOW',
          title: 'Prepare clinician question list',
          description: 'Review and save a local question list for your doctor.',
          reason: 'Keeps follow-up appointments focused.',
          toolId: 'prepare_draft',
          draftText: 'Questions for clinician: Please review HbA1c 7.4 % (printed range 4.0 - 5.6 %).',
        },
        {
          bucket: 'DO_NEXT',
          title: 'Copy redacted summary',
          description: 'Copy a personal-details-hidden summary for family support.',
          reason: 'Makes sharing safer.',
          toolId: 'copy_text',
          draftText: null,
        },
      ],
    };
  });
}

const DESKTOP_AUDIT_SCRIPT = `(() => {
  function parseRgb(str) {
    const m = str.match(/rgba?\\(\\s*([\\d.]+)\\s*,\\s*([\\d.]+)\\s*,\\s*([\\d.]+)(?:\\s*,\\s*([\\d.]+))?\\s*\\)/i);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }
  function relLum(r, g, b) {
    const lin = [r, g, b].map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }
  function contrastRatio(fg, bg) {
    const l1 = relLum(fg[0], fg[1], fg[2]);
    const l2 = relLum(bg[0], bg[1], bg[2]);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBg(el) {
    let cur = el;
    while (cur) {
      const bg = parseRgb(getComputedStyle(cur).backgroundColor);
      if (bg && bg[3] > 0.05) {
        return [bg[0], bg[1], bg[2]];
      }
      cur = cur.parentElement;
    }
    return [246, 245, 240];
  }
  function isVisible(el) {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 1 && rect.height > 1;
  }

  const landmarkViolations = [];
  if (!document.querySelector('header')) landmarkViolations.push('Missing <header> landmark');
  if (!document.querySelector('nav[aria-label]')) landmarkViolations.push('Missing labeled <nav> landmark');
  if (!document.querySelector('main#main-content')) landmarkViolations.push('Missing <main id="main-content">');

  const tablistViolations = [];
  const tablists = Array.from(document.querySelectorAll('[role="tablist"]'));
  if (tablists.length === 0) tablistViolations.push('No role="tablist" found');
  for (const tl of tablists) {
    let tabStopCount = 0;
    for (const child of Array.from(tl.children)) {
      if (child.getAttribute('role') !== 'tab') {
        tablistViolations.push('Invalid child inside tablist: <' + child.tagName.toLowerCase() + '>');
      }
      const controls = child.getAttribute('aria-controls');
      if (!controls) {
        tablistViolations.push('Tab "' + (child.textContent || '').trim() + '" missing aria-controls');
      } else if (child.getAttribute('aria-selected') === 'true' && !document.getElementById(controls)) {
        tablistViolations.push('Active tab controls missing panel #' + controls);
      }
      const isSelected = child.getAttribute('aria-selected') === 'true';
      const tabIdx = child.getAttribute('tabindex');
      if (isSelected && tabIdx !== '0') {
        tablistViolations.push('Active tab "' + (child.textContent || '').trim() + '" should have tabindex="0"');
      }
      if (!isSelected && tabIdx !== '-1') {
        tablistViolations.push('Inactive tab "' + (child.textContent || '').trim() + '" should have tabindex="-1"');
      }
      if (tabIdx === '0') tabStopCount += 1;
    }
    if (tabStopCount !== 1) {
      tablistViolations.push('Expected 1 roving tab stop (tabindex="0") in tablist, found ' + tabStopCount);
    }
  }
  const tabpanels = Array.from(document.querySelectorAll('[role="tabpanel"]'));
  if (tabpanels.length !== 1) {
    tablistViolations.push('Expected 1 active role="tabpanel", found ' + tabpanels.length);
  }

  const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).filter(isVisible);
  const h1Count = headings.filter((h) => h.tagName === 'H1').length;
  const headingOrderViolations = [];
  if (h1Count !== 1) {
    headingOrderViolations.push('Expected exactly 1 visible <h1>, found ' + h1Count);
  }
  let prevLevel = 0;
  for (const h of headings) {
    const level = Number(h.tagName.slice(1));
    if (prevLevel > 0 && level > prevLevel + 1) {
      headingOrderViolations.push('Skipped heading level: h' + prevLevel + ' -> h' + level + ' ("' + (h.textContent || '').trim() + '")');
    }
    prevLevel = level;
  }

  const unlabeledControls = [];
  const controls = Array.from(document.querySelectorAll('input, select, textarea, button, a[href]'));
  for (const ctrl of controls) {
    const tag = ctrl.tagName.toLowerCase();
    if (tag === 'input' && ctrl.type === 'hidden') continue;
    if (tag === 'button' || tag === 'a') {
      const accessibleName = (ctrl.getAttribute('aria-label') || ctrl.textContent || '').trim();
      if (!accessibleName) {
        unlabeledControls.push('<' + tag + '> missing accessible name');
      }
    } else {
      const id = ctrl.getAttribute('id');
      const hasLabelFor = id ? Boolean(document.querySelector('label[for="' + CSS.escape(id) + '"]')) : false;
      const hasWrappingLabel = Boolean(ctrl.closest('label'));
      const hasAriaLabel = Boolean(ctrl.getAttribute('aria-label') || ctrl.getAttribute('aria-labelledby'));
      if (!hasLabelFor && !hasWrappingLabel && !hasAriaLabel) {
        unlabeledControls.push('<' + tag + ' id="' + (id || '') + '" placeholder="' + (ctrl.getAttribute('placeholder') || '') + '"> missing label');
      }
    }
  }

  const contrastViolations = [];
  const textEls = Array.from(document.querySelectorAll('h1, h2, h3, h4, p, li, button, a, label, span, strong, code, pre'));
  for (const el of textEls) {
    if (!isVisible(el)) continue;
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent || '')
      .join('')
      .trim();
    if (!directText) continue;
    if (el.disabled || el.closest('button:disabled')) continue;
    const style = getComputedStyle(el);
    const fg = parseRgb(style.color);
    if (!fg) continue;
    const bg = effectiveBg(el);
    const ratio = contrastRatio([fg[0], fg[1], fg[2]], bg);
    const fontSizePx = parseFloat(style.fontSize);
    const fontWeight = parseInt(style.fontWeight, 10) || 400;
    const isLarge = fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700);
    const required = isLarge ? 3.0 : 4.5;
    if (ratio < required) {
      contrastViolations.push({
        text: directText.slice(0, 48),
        ratio: Number(ratio.toFixed(2)),
        required,
        fg: style.color,
        bg: 'rgb(' + bg.join(', ') + ')',
      });
    }
  }

  const touchTargetViolations = [];
  const targets = Array.from(document.querySelectorAll('.btn, .tab-btn, .file-label, .helpline-chip, .select-input, .text-input'));
  for (const t of targets) {
    if (!isVisible(t)) continue;
    const rect = t.getBoundingClientRect();
    if (rect.width < 47.5 || rect.height < 47.5) {
      touchTargetViolations.push({
        tag: t.tagName.toLowerCase(),
        label: (t.getAttribute('aria-label') || t.textContent || t.getAttribute('id') || '').trim().slice(0, 40),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    }
  }

  return {
    h1Count,
    headingOrderViolations,
    landmarkViolations,
    tablistViolations,
    unlabeledControls,
    contrastViolations,
    touchTargetViolations,
  };
})()`;

async function auditCurrentView(page: Page, viewName: string): Promise<ViewAuditResult> {
  // Audit at standard desktop width first (1280x800)
  await page.setViewportSize({ width: 1280, height: 800 });
  const desktopChecks = (await page.evaluate(DESKTOP_AUDIT_SCRIPT)) as Omit<
    ViewAuditResult,
    'viewName' | 'overflowAt320Px' | 'overflowAtZoom200'
  >;

  // 7. 320px Reflow check (WCAG 1.4.10)
  await page.setViewportSize({ width: 320, height: 700 });
  const overflowAt320Px = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));

  // 8. 200% zoom reflow check (1280px at 200% -> 640px CSS viewport with 200% text scaling)
  await page.setViewportSize({ width: 640, height: 700 });
  const overflowAtZoom200 = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));

  await page.setViewportSize({ width: 1280, height: 800 });

  return {
    viewName,
    ...desktopChecks,
    overflowAt320Px,
    overflowAtZoom200,
  };
}

async function main() {
  const distClient = path.resolve(process.cwd(), 'dist', 'client');
  if (!fs.existsSync(path.join(distClient, 'index.html'))) {
    throw new Error('dist/client/index.html missing — run npm run build first.');
  }

  const ctx = createApp({
    config: makeOfflineConfig(),
    llmClient: makeRichMockLlm(),
    staticClientDir: distClient,
  });

  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind server');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const browser = await chromium.launch({ headless: true });
  const scratchDir = path.resolve(
    process.env.USERPROFILE || process.cwd(),
    '.gemini',
    'antigravity',
    'brain',
    '91f9b1bf-f847-47ef-9ecf-b1d498a2da8e',
    'scratch'
  );
  fs.mkdirSync(scratchDir, { recursive: true });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // -------------------------------------------------------------------------
    // A. Load Start / Input & check reduced motion + keyboard focus rings
    // -------------------------------------------------------------------------
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForSelector('#hero-heading');

    const composerAudit = await auditCurrentView(page, 'Start / Input (en-IN)');

    // Check prefers-reduced-motion: reduce emulation
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedMotionResult = await page.evaluate(() => {
      const btn = document.querySelector('.btn');
      if (!btn) return { matched: false, transitionDuration: 'unknown' };
      return {
        matched: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        transitionDuration: getComputedStyle(btn).transitionDuration,
      };
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Keyboard-only traversal from top of page
    await page.keyboard.press('Tab');
    const skipLinkFocused = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active) return { isSkipLink: false, visibleRectLeft: -9999 };
      const rect = active.getBoundingClientRect();
      return {
        isSkipLink: active.classList.contains('skip-link'),
        text: active.textContent?.trim() ?? '',
        visibleRectLeft: Math.round(rect.left),
      };
    });

    // Tab until we reach a .file-label input and verify :focus-within outline is visible!
    let fileLabelFocusRing = { reached: false, outlineStyle: 'none', outlineWidth: '0px' };
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const active = document.activeElement;
        const label = active?.closest('.file-label');
        if (!label) return null;
        const st = getComputedStyle(label);
        return {
          reached: true,
          outlineStyle: st.outlineStyle,
          outlineWidth: st.outlineWidth,
        };
      });
      if (info) {
        fileLabelFocusRing = info;
        break;
      }
    }

    // Verify WAI-ARIA attachment menu keyboard open -> ArrowDown -> Escape focus restoration
    const attachTriggerSelector = 'button[aria-controls="dock-attach-popover"]';
    await page.focus(attachTriggerSelector);
    await page.keyboard.press('ArrowDown');
    await page.waitForSelector('#dock-attach-popover[role="menu"]');
    await page.keyboard.press('ArrowDown');
    const attachMenuNavOk = await page.evaluate(() => {
      const items = Array.from(
        document.querySelectorAll('#dock-attach-popover [role="menuitem"]')
      );
      return items.length >= 4 && document.activeElement === items[1];
    });
    await page.keyboard.press('Escape');
    const attachMenuEscRestored = await page.evaluate((sel) => {
      return (
        document.querySelector('#dock-attach-popover') === null &&
        document.activeElement === document.querySelector(sel)
      );
    }, attachTriggerSelector);

    // -------------------------------------------------------------------------
    // B. Submit synthetic case via keyboard/UI & audit every authenticated view
    // -------------------------------------------------------------------------
    await page.fill(
      '#case-text',
      'Floodwater near our street and lab report shows HbA1c 7.4 %; checking Ayushman Bharat eligibility.'
    );
    await page.check('input[type="checkbox"]');
    await page.click('button[type="submit"]');
    await page.waitForSelector('#panel-understanding');

    const understandingAudit = await auditCurrentView(
      page,
      'Understanding (Emergency + Healthcare + Facts + Contradictions + Clarifications)'
    );

    // Switch via keyboard (focus tab + Enter) to Verification
    await page.focus('#tab-verification');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#panel-verification');
    const verificationAudit = await auditCurrentView(page, 'Verification');

    // Switch via keyboard (focus tab + Space) to Action Plan
    await page.focus('#tab-action-plan');
    await page.keyboard.press('Space');
    await page.waitForSelector('#panel-action-plan');
    const actionPlanAudit = await auditCurrentView(page, 'Action Plan');

    // Switch via keyboard to Summary & Share
    await page.focus('#tab-summary');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#panel-summary');
    const summaryAudit = await auditCurrentView(page, 'Summary & Share');

    // Switch via keyboard to Privacy & Settings and toggle font-size + plain-language
    await page.focus('#tab-privacy');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#panel-privacy');
    const privacyAudit = await auditCurrentView(page, 'Privacy & Settings');

    // Capture ARIA snapshot of Privacy & Understanding landmarks (Playwright ARIA tree)
    const privacyAriaSnapshot = await page.locator('main#main-content').ariaSnapshot();

    // -------------------------------------------------------------------------
    // C. Devanagari (hi-IN) & Bengali (bn-IN) live Chromium script rendering QA
    // -------------------------------------------------------------------------
    await page.click('#tab-composer');
    await page.waitForSelector('#panel-composer');

    // Hindi (Devanagari) check
    await page.selectOption('#language-select', 'hi-IN');
    await page.waitForFunction(() => document.documentElement.lang === 'hi');
    const hiCheck = await page.evaluate(async () => {
      await document.fonts.ready;
      const h1 = document.querySelector('#hero-heading') as HTMLElement | null;
      const rect = h1?.getBoundingClientRect();
      const loadedFonts = Array.from(document.fonts)
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family);
      return {
        htmlLang: document.documentElement.lang,
        headingText: h1?.textContent?.trim() ?? '',
        computedFontFamily: h1 ? getComputedStyle(h1).fontFamily : '',
        loadedFonts: Array.from(new Set(loadedFonts)),
        boundingBox: rect ? { width: Math.round(rect.width), height: Math.round(rect.height) } : null,
        hasDevanagariRange: /[\u0900-\u097F]/.test(document.body.innerText),
        hasMojibake: /à¤|à¦|â€|Ã/.test(document.body.innerText),
      };
    });
    const hiShotPath = path.join(scratchDir, 'phase5_hi_render.png');
    await page.screenshot({ path: hiShotPath, fullPage: true });

    // Bengali check
    await page.selectOption('#language-select', 'bn-IN');
    await page.waitForFunction(() => document.documentElement.lang === 'bn');
    const bnCheck = await page.evaluate(async () => {
      await document.fonts.ready;
      const h1 = document.querySelector('#hero-heading') as HTMLElement | null;
      const rect = h1?.getBoundingClientRect();
      const loadedFonts = Array.from(document.fonts)
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family);
      return {
        htmlLang: document.documentElement.lang,
        headingText: h1?.textContent?.trim() ?? '',
        computedFontFamily: h1 ? getComputedStyle(h1).fontFamily : '',
        loadedFonts: Array.from(new Set(loadedFonts)),
        boundingBox: rect ? { width: Math.round(rect.width), height: Math.round(rect.height) } : null,
        hasBengaliRange: /[\u0980-\u09FF]/.test(document.body.innerText),
        hasMojibake: /à¤|à¦|â€|Ã/.test(document.body.innerText),
      };
    });
    const bnShotPath = path.join(scratchDir, 'phase5_bn_render.png');
    await page.screenshot({ path: bnShotPath, fullPage: true });

    const allAudits = [
      composerAudit,
      understandingAudit,
      verificationAudit,
      actionPlanAudit,
      summaryAudit,
      privacyAudit,
    ];

    const summary = {
      viewsAudited: allAudits.length,
      audits: allAudits,
      reducedMotionResult,
      skipLinkFocused,
      fileLabelFocusRing,
      attachMenuKeyboardNav: { attachMenuNavOk, attachMenuEscRestored },
      consoleErrors,
      pageErrors,
      hindiRendering: { ...hiCheck, screenshotPath: hiShotPath },
      bengaliRendering: { ...bnCheck, screenshotPath: bnShotPath },
      privacyAriaSnapshotLineCount: privacyAriaSnapshot.split('\n').length,
    };

    console.log(JSON.stringify(summary, null, 2));

    // Fail non-zero on ANY critical violation across any audited view
    const failures: string[] = [];
    for (const a of allAudits) {
      if (a.landmarkViolations.length > 0) failures.push(`${a.viewName}: landmarks ${a.landmarkViolations.join('; ')}`);
      if (a.tablistViolations.length > 0) failures.push(`${a.viewName}: tablist ${a.tablistViolations.join('; ')}`);
      if (a.headingOrderViolations.length > 0) failures.push(`${a.viewName}: headings ${a.headingOrderViolations.join('; ')}`);
      if (a.unlabeledControls.length > 0) failures.push(`${a.viewName}: unlabeled ${a.unlabeledControls.join('; ')}`);
      if (a.contrastViolations.length > 0) failures.push(`${a.viewName}: contrast violations (${a.contrastViolations.length})`);
      if (a.touchTargetViolations.length > 0) failures.push(`${a.viewName}: touch targets <48px (${a.touchTargetViolations.length})`);
      if (a.overflowAt320Px.overflow) failures.push(`${a.viewName}: horizontal overflow at 320px (${a.overflowAt320Px.scrollWidth} > ${a.overflowAt320Px.clientWidth})`);
      if (a.overflowAtZoom200.overflow) failures.push(`${a.viewName}: horizontal overflow at 200% zoom (${a.overflowAtZoom200.scrollWidth} > ${a.overflowAtZoom200.clientWidth})`);
    }
    if (!skipLinkFocused.isSkipLink || skipLinkFocused.visibleRectLeft < 0) {
      failures.push('Skip link did not receive visible focus on first Tab');
    }
    if (!fileLabelFocusRing.reached || fileLabelFocusRing.outlineStyle === 'none') {
      failures.push('File upload .file-label did not display a visible :focus-within outline');
    }
    if (!attachMenuNavOk || !attachMenuEscRestored) {
      failures.push('Attachment role="menu" keyboard navigation or Escape focus restoration failed');
    }
    if (consoleErrors.length > 0) {
      failures.push(`Browser console errors observed: ${consoleErrors.join('; ')}`);
    }
    if (pageErrors.length > 0) {
      failures.push(`Uncaught browser page errors observed: ${pageErrors.join('; ')}`);
    }
    if (!hiCheck.hasDevanagariRange || hiCheck.hasMojibake || !hiCheck.boundingBox || hiCheck.boundingBox.width <= 0) {
      failures.push('Hindi Devanagari rendering failed');
    }
    if (!bnCheck.hasBengaliRange || bnCheck.hasMojibake || !bnCheck.boundingBox || bnCheck.boundingBox.width <= 0) {
      failures.push('Bengali script rendering failed');
    }

    if (failures.length > 0) {
      console.error('PHASE 5 BROWSER QA FAILURES:\n' + failures.map((f) => `- ${f}`).join('\n'));
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.close();
    ctx.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
