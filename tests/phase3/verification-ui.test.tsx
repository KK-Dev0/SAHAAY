// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/client/App.js';
import { SCHEMA_VERSION, type CaseRecord } from '../../src/shared/schemas.js';

function makeBaseCase(overrides?: Partial<CaseRecord>): CaseRecord {
  return {
    schemaVersion: SCHEMA_VERSION,
    caseId: '33333333-3333-4333-8333-333333333333',
    createdAt: '2026-12-06T00:00:00.000Z',
    updatedAt: '2026-12-06T00:00:00.000Z',
    selectedLanguage: 'en-IN',
    jurisdiction: 'India',
    groundingState: 'SKIPPED',
    attachments: [],
    voiceTranscripts: [],
    intent: { primary: 'Review GST DRC-01 notice', secondary: [] },
    domains: ['CIVIC'],
    summary: 'Synthetic civic notice case.',
    summaryOriginalLanguage: 'Synthetic civic notice case.',
    urgency: {
      level: 'IMPORTANT',
      ruleBasedLevel: 'ROUTINE',
      modelSuggestedLevel: 'IMPORTANT',
      floorApplied: false,
      reasons: [],
    },
    facts: [],
    timeline: [],
    missingInformation: [],
    contradictions: [],
    evidence: [],
    verificationProposals: [
      {
        id: 'vp-1',
        claim: 'Official deadline to reply to GST DRC-01 notice',
        claimType: 'STATUTORY_DEADLINE',
        factIds: [],
        query: 'official deadline to reply DRC-01 GST Act India official',
        parameters: {
          actOrScheme: 'GST Act',
          formCode: 'DRC-01',
          state: null,
          year: '2026',
        },
        status: 'PENDING_APPROVAL',
      },
    ],
    actions: [
      {
        id: 'act-1',
        title: 'Copy summary',
        description: 'Copy local summary.',
        reason: 'User controlled',
        bucket: 'DO_NEXT',
        toolId: 'copy_text',
        toolInput: {},
        factIds: [],
        evidenceIds: [],
        approvalRequired: false,
        stale: false,
        status: 'PROPOSED',
      },
    ],
    clarificationQuestions: [],
    safetyNotices: [],
    lastChangeSummary: null,
    ...overrides,
  };
}

describe('Phase 3 — Verification UI, Approval Flow, Localization & XSS Safety', () => {
  beforeEach(() => {
    vi.stubGlobal('open', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows Patch G #2 approval prompt first, verifies on user tap, enforces full-URL confirmation before opening, and escapes XSS safely', async () => {
    const initialCase = makeBaseCase();
    const verifiedCase = makeBaseCase({
      groundingState: 'AVAILABLE',
      verificationProposals: [
        { ...initialCase.verificationProposals![0], status: 'EXECUTED' },
      ],
      evidence: [
        {
          id: 'ev-1',
          claim: 'Official deadline to reply to GST DRC-01 notice',
          factIds: [],
          sourceTitle: 'CBIC Official <img src=x onerror=alert(1)>',
          resolvedPublisher: 'cbic.gov.in',
          url: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/ok',
          canonicalUrl: 'https://www.cbic.gov.in/gst-drc-01',
          publishedAt: '2026-01-15',
          updatedAt: null,
          retrievedAt: '2026-12-06T12:00:00.000Z',
          supportingExcerpt: '<script>window.__xss=1</script>Written reply submitted in FORM DRC-06.',
          status: 'VERIFIED_BY_OFFICIAL_SOURCE',
          isOfficialDomain: true,
          limitations: 'Verifying a general rule does not verify your personal eligibility.',
          queryUsed: 'official deadline to reply DRC-01 GST Act India official',
          stale: false,
        },
      ],
    });

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/capabilities') {
        return {
          ok: true,
          json: async () => ({
            phase: 3,
            llmMode: 'MOCK',
            modelFast: 'gemini-4-hydrogen',
            modelStrong: 'gemini-4-hydrogen',
            groundingAvailable: true,
            featureFlags: {
              voiceEnabled: true,
              factEditingEnabled: true,
              readAloudEnabled: false,
              verificationUiEnabled: true,
              healthcareModuleEnabled: false,
              emergencyModuleEnabled: false,
              videoEnabled: false,
            },
            limits: {
              maxAttachments: 6,
              maxImageBytes: 10 * 1024 * 1024,
              maxPdfBytes: 20 * 1024 * 1024,
              maxAudioBytes: 15 * 1024 * 1024,
              maxAudioDurationSec: 300,
              maxBase64RequestBytes: 18 * 1024 * 1024,
            },
            verifiedHelplines: [],
          }),
        };
      }
      if (url === '/api/cases/analyze') {
        return {
          ok: true,
          json: async () => ({ caseRecord: initialCase, grievanceContact: 'Desk' }),
        };
      }
      if (url.endsWith('/verify')) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        expect(body.approve).toBe(true);
        return {
          ok: true,
          json: async () => ({ caseRecord: verifiedCase }),
        };
      }
      if (url.endsWith('/tools/execute')) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        expect(body.toolId).toBe('open_official_site');
        expect(body.userConfirmedOpen).toBe(true);
        return {
          ok: true,
          json: async () => ({
            ok: true,
            toolId: 'open_official_site',
            content: 'https://www.cbic.gov.in/gst-drc-01',
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'Received GST DRC-01 notice' },
    });
    fireEvent.click(screen.getByLabelText(/18 years or older/i));
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /^Verification$/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: /^Verification$/i }));

    // Patch G #2 exact prompt & query visible before any search fires
    expect(
      screen.getByText(/SAHAAY wants to check these questions with official sources/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText('official deadline to reply DRC-01 GST Act India official')
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => String(c[0]).endsWith('/verify'))).toBe(false);

    // Approve & Check Official Sources
    fireEvent.click(screen.getByRole('button', { name: /Approve & Check Official Sources/i }));

    await waitFor(() => {
      expect(screen.getByText('VERIFIED_BY_OFFICIAL_SOURCE')).toBeInTheDocument();
    });

    // Personal eligibility disclaimer + retrievedAt + XSS rendered harmlessly as literal text
    expect(
      screen.getAllByText(/Verifying a general rule does not verify your personal eligibility/i)
        .length
    ).toBeGreaterThan(0);
    expect(screen.getByText(/2026-12-06T12:00:00.000Z/)).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('img[onerror]')).toBeNull();
    expect(screen.getByText(/Written reply submitted in FORM DRC-06/i)).toBeInTheDocument();

    // Two-step confirmation before opening official site
    expect(window.open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Review Official Site/i }));
    expect(screen.getByText('https://www.cbic.gov.in/gst-drc-01')).toBeInTheDocument();
    expect(window.open).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Confirm & Open Official Site/i }));
    await waitFor(() => {
      expect(window.open).toHaveBeenCalledWith(
        'https://www.cbic.gov.in/gst-drc-01',
        '_blank',
        'noopener,noreferrer'
      );
    });
  });

  it('degrades cleanly on unavailable Search billing (UNVERIFIED) and localizes Verification UI in Hindi & Bengali', async () => {
    const degradedHiCase = makeBaseCase({
      selectedLanguage: 'hi-IN',
      groundingState: 'UNAVAILABLE_NO_BILLING',
      evidence: [
        {
          id: 'ev-degraded',
          claim: 'Official GST DRC-01 reply rule',
          factIds: [],
          sourceTitle: 'Live verification was not performed',
          resolvedPublisher: null,
          url: null,
          canonicalUrl: null,
          publishedAt: null,
          updatedAt: null,
          retrievedAt: '2026-12-06T12:05:00.000Z',
          supportingExcerpt: null,
          status: 'UNVERIFIED',
          isOfficialDomain: false,
          limitations: 'HTTP 429 Search billing unavailable. Verifying a general rule does not verify your personal eligibility.',
          queryUsed: 'official deadline to reply DRC-01 GST Act India official',
          stale: true,
        },
      ],
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/capabilities') {
          return {
            ok: true,
            json: async () => ({
              phase: 3,
              llmMode: 'LIVE',
              modelFast: 'gemini-4-hydrogen',
              modelStrong: 'gemini-4-hydrogen',
              groundingAvailable: false,
              featureFlags: {
                voiceEnabled: true,
                factEditingEnabled: true,
                readAloudEnabled: false,
                verificationUiEnabled: true,
                healthcareModuleEnabled: false,
                emergencyModuleEnabled: false,
                videoEnabled: false,
              },
              limits: {
                maxAttachments: 6,
                maxImageBytes: 10 * 1024 * 1024,
                maxPdfBytes: 20 * 1024 * 1024,
                maxAudioBytes: 15 * 1024 * 1024,
                maxAudioDurationSec: 300,
                maxBase64RequestBytes: 18 * 1024 * 1024,
              },
              verifiedHelplines: [],
            }),
          };
        }
        if (url === '/api/cases/analyze') {
          return {
            ok: true,
            json: async () => ({ caseRecord: degradedHiCase, grievanceContact: 'Desk' }),
          };
        }
        return { ok: true, json: async () => ({ caseRecord: degradedHiCase }) };
      })
    );

    render(<App />);
    const langSelect = screen.getByLabelText(/Working Language/i);
    fireEvent.change(langSelect, { target: { value: 'hi-IN' } });
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'GST नोटिस प्राप्त हुआ' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /जानकारी व्यवस्थित करें/i }));

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /सत्यापन \(Verification\)/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('tab', { name: /सत्यापन \(Verification\)/i }));

    expect(screen.getByText(/सत्यापन और आधिकारिक स्रोत/i)).toBeInTheDocument();
    expect(screen.getByText('UNVERIFIED')).toBeInTheDocument();
    expect(screen.getByText('STALE')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Review Official Site/i })).not.toBeInTheDocument();

    // Switch to Bengali and verify localized Verification UI
    fireEvent.click(screen.getByRole('tab', { name: /Start \/ Input/i }));
    fireEvent.change(screen.getByLabelText(/Working Language/i), { target: { value: 'bn-IN' } });
    fireEvent.click(screen.getByRole('tab', { name: /যাচাইকরণ \(Verification\)/i }));
    expect(screen.getByText(/যাচাইকরণ ও সরকারি উৎস/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /অনুমোদন করুন ও সরকারি উৎস যাচাই করুন/i })).toBeInTheDocument();
  });
});
