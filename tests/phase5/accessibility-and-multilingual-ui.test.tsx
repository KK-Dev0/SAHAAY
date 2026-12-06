// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/client/App.js';
import type { CaseRecord } from '../../src/shared/schemas.js';

function makeMockCapabilities() {
  return {
    phase: 4,
    llmMode: 'MOCK',
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    limits: {
      maxAttachments: 6,
      maxImageBytes: 10 * 1024 * 1024,
      maxPdfBytes: 20 * 1024 * 1024,
      maxAudioBytes: 15 * 1024 * 1024,
      maxAudioDurationSec: 300,
      maxBase64RequestBytes: 18 * 1024 * 1024,
    },
    featureFlags: {
      voiceEnabled: true,
      readAloudEnabled: true,
      factEditingEnabled: true,
      verificationUiEnabled: true,
      healthcareModuleEnabled: true,
      emergencyModuleEnabled: true,
      videoEnabled: false,
    },
    verifiedHelplines: [
      {
        id: 'india-112',
        number: '112',
        label: 'National Emergency Response (ERSS)',
        category: 'EMERGENCY',
        stateDependent: false,
        note: null,
        status: 'VERIFIED',
        sourceUrl: 'https://112.gov.in/',
        verifiedOn: '2026-11-28',
      },
    ],
  };
}

function makeRichXssAndMultilingualCase(): CaseRecord {
  const now = new Date().toISOString();
  return {
    schemaVersion: '3.0.0',
    caseId: 'case-phase5-a11y-1',
    createdAt: now,
    updatedAt: now,
    selectedLanguage: 'en-IN',
    jurisdiction: 'India — Maharashtra',
    domains: ['CIVIC'],
    intent: {
      primary: 'Check notice & <script>window.__xss=1</script>',
      secondary: [],
    },
    urgency: {
      level: 'ROUTINE',
      ruleBasedLevel: 'ROUTINE',
      modelSuggestedLevel: 'ROUTINE',
      floorApplied: false,
      reasons: [],
    },
    summary: 'Plain summary with <img src=x onerror=alert(1)> payload.',
    summaryOriginalLanguage: '<svg onload=alert(1)> original text.',
    attachments: [
      {
        id: 'att-pdf-1',
        filename: 'notice.pdf',
        mime: 'application/pdf',
        kind: 'PDF',
        size: 2048,
        status: 'READY',
        pageCount: 2,
        error: null,
      },
    ],
    voiceTranscripts: [
      {
        attachmentId: 'att-voice-1',
        filename: 'note.wav',
        detectedLanguage: 'hi-IN',
        originalTranscript: 'मेरा आवेदन संख्या 4512 है <script>alert(2)</script>',
        englishSummary: 'My application number is 4512.',
      },
    ],
    facts: [
      {
        id: 'fact-1',
        label: 'Notice Number',
        value: '<b>4512</b>',
        unit: null,
        sourceType: 'PDF',
        attachmentId: 'att-pdf-1',
        sourcePage: 1,
        sourceSpan: 'Notice #4512',
        originalDate: null,
        detectedLanguage: 'en-IN',
        extractionType: 'EXPLICIT',
        uncertainty: 'EXTRACTED_FROM_SOURCE',
        confirmationRequired: true,
        userConfirmed: false,
        stale: false,
      },
    ],
    timeline: [
      {
        id: 'tl-1',
        date: '2026-12-01',
        label: 'Notice Issued',
        description: 'Official notice received',
        sourceType: 'PDF',
        attachmentId: 'att-pdf-1',
        sourcePage: 1,
      },
    ],
    contradictions: [
      {
        id: 'c-1',
        description: 'Date mismatch between notice and form',
        sideA: { factId: 'fact-1', value: '2026-12-01' },
        sideB: { factId: 'fact-2', value: '2026-12-10' },
        whyItMatters: 'Deadline depends on the issue date.',
        resolution: null,
      },
    ],
    missingInformation: ['Receipt copy'],
    clarificationQuestions: [
      {
        id: 'q-1',
        question: 'Which date is printed on your receipt?',
        reason: 'Needed to confirm the 15-day window.',
        source: 'MODEL',
        answer: null,
      },
    ],
    evidence: [
      {
        id: 'ev-1',
        claim: 'Appeal window <script>alert(3)</script>',
        factIds: ['fact-1'],
        status: 'UNVERIFIED',
        sourceTitle: 'Official Portal',
        resolvedPublisher: null,
        url: null,
        canonicalUrl: null,
        publishedAt: null,
        updatedAt: null,
        supportingExcerpt: null,
        isOfficialDomain: false,
        retrievedAt: now,
        queryUsed: 'India civic appeal window',
        limitations: 'Live verification unavailable.',
        stale: false,
      },
    ],
    verificationProposals: [
      {
        id: 'vp-1',
        claim: 'Check official civic appeal rule',
        claimType: 'STATUTORY_DEADLINE',
        factIds: ['fact-1'],
        query: 'India civic appeal deadline official',
        parameters: {
          actOrScheme: 'Civic Appeal Rule',
          formCode: null,
          state: 'Maharashtra',
          year: '2026',
        },
        status: 'PENDING_APPROVAL',
      },
    ],
    actions: [
      {
        id: 'act-1',
        bucket: 'DO_NOW',
        title: 'Prepare letter',
        description: 'Review and save local draft.',
        reason: 'Keep a clear record.',
        toolId: 'prepare_draft',
        toolInput: { draftText: 'Synthetic draft text.' },
        factIds: ['fact-1'],
        evidenceIds: [],
        approvalRequired: true,
        stale: false,
        status: 'PROPOSED',
      },
    ],
    safetyNotices: [],
    groundingState: 'SKIPPED',
    confirmedLocation: null,
    lastChangeSummary: null,
  };
}

describe('Phase 5 — Accessibility, XSS Escaping, Multilingual UTF-8 & DPDP UI QA', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('renders valid landmarks, skip link, clean UTF-8 selectors, ARIA tablist/tabpanel, and labels across all views', async () => {
    const mockCase = makeRichXssAndMultilingualCase();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/capabilities')) {
        return new Response(JSON.stringify(makeMockCapabilities()), { status: 200 });
      }
      if (url.includes('/api/cases/analyze')) {
        return new Response(JSON.stringify({ caseRecord: mockCase }), { status: 200 });
      }
      if (url.includes('/tools/execute')) {
        return new Response(
          JSON.stringify({ ok: true, content: 'REDACTED PREVIEW [NAME]' }),
          { status: 200 }
        );
      }
      if (url.includes('/api/session') && init?.method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<App />);

    const skipLink = screen.getByRole('link', { name: /Skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(container.querySelector('header')).not.toBeNull();
    expect(container.querySelector('nav[aria-label="Case navigation"]')).not.toBeNull();
    expect(container.querySelector('main#main-content')).not.toBeNull();

    const tablist = screen.getByRole('tablist');
    const directChildren = Array.from(tablist.children);
    expect(directChildren.length).toBeGreaterThanOrEqual(2);
    for (const child of directChildren) {
      expect(child.getAttribute('role')).toBe('tab');
      expect(child.getAttribute('aria-controls')).toBeTruthy();
    }

    const langSelect = screen.getByLabelText(/Working Language/i) as HTMLSelectElement;
    const langOptionTexts = Array.from(langSelect.options).map((o) => o.text);
    expect(langOptionTexts).toContain('हिन्दी / Hindi (hi-IN)');
    expect(langOptionTexts).toContain('বাংলা / Bengali (bn-IN)');
    for (const txt of langOptionTexts) {
      expect(txt).not.toMatch(/à¤|à¦|â€|Ã/);
    }

    const countrySelect = screen.getByLabelText(/Country \/ Region/i) as HTMLSelectElement;
    const countryTexts = Array.from(countrySelect.options).map((o) => o.text);
    expect(countryTexts).toContain('India — Maharashtra');
    expect(countryTexts).toContain('India — West Bengal');
    expect(countryTexts).toContain('India — Delhi');

    fireEvent.change(screen.getByLabelText(/What is happening\?/i), {
      target: { value: 'Testing accessibility and XSS' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));

    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-understanding');
    });
    expect(container.querySelectorAll('h1').length).toBe(1);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(container.querySelector('svg[onload]')).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('2 page(s)');
    expect(container.textContent).not.toMatch(/â€¢|â€”/);

    const hiTranscriptEl = container.querySelector('[lang="hi"]');
    expect(hiTranscriptEl).not.toBeNull();
    expect(hiTranscriptEl?.textContent).toContain('मेरा आवेदन संख्या 4512');

    expect(screen.getByLabelText(/Resolution for Date mismatch/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Answer for Which date is printed/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /^Verification$/i }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-verification');
    });
    expect(container.querySelectorAll('h1').length).toBe(1);

    fireEvent.click(screen.getByRole('tab', { name: /Action Plan/i }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-action-plan');
    });
    expect(container.querySelectorAll('h1').length).toBe(1);
    expect(screen.getByLabelText(/Editable Local Draft/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Summary & Share/i }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-summary');
    });
    expect(container.querySelectorAll('h1').length).toBe(1);
    const redactCheckbox = screen.getByRole('checkbox', {
      name: /Hide personal details \(best effort\)/i,
    }) as HTMLInputElement;
    expect(redactCheckbox.checked).toBe(true);
    expect(screen.getByRole('note')).toHaveTextContent(/review/i);

    fireEvent.click(screen.getByRole('tab', { name: /Privacy & Settings/i }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-privacy');
    });
    expect(container.querySelectorAll('h1').length).toBe(1);

    const fontBtn = screen.getByRole('button', { name: /Larger Text Size/i });
    expect(fontBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(fontBtn);
    expect(container.querySelector('.app-shell.font-large')).not.toBeNull();
    expect(screen.getByRole('button', { name: /Standard Text Size/i })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    const plainBtn = screen.getByRole('button', { name: /Plain Language Mode: ON/i });
    expect(plainBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(plainBtn);
    expect(screen.getByRole('button', { name: /Plain Language Mode: OFF/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );

    sessionStorage.setItem('sahaay:drafts:case-phase5-a11y-1', JSON.stringify({ 'act-1': 'draft' }));
    fireEvent.click(screen.getByRole('button', { name: /End Session & Delete All Data Now/i }));

    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-composer');
    });
    expect(sessionStorage.getItem('sahaay:drafts:case-phase5-a11y-1')).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/session',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('switches document lang cleanly for Hindi (hi-IN) and Bengali (bn-IN) with Patch H consent labels intact', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(makeMockCapabilities()), { status: 200 }))
    );

    render(<App />);
    const langSelect = screen.getByLabelText(/Working Language/i);

    fireEvent.change(langSelect, { target: { value: 'hi-IN' } });
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('hi');
    });
    expect(screen.getByText(/18 वर्ष या उससे अधिक/i)).toBeInTheDocument();

    fireEvent.change(langSelect, { target: { value: 'bn-IN' } });
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('bn');
    });
    expect(screen.getByText(/১৮ বছর বা তার বেশি/i)).toBeInTheDocument();
  });
});
