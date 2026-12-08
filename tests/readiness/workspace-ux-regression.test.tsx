// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/client/App.js';
import {
  ActionPlanView,
  SummaryShareView,
  UnderstandingView,
} from '../../src/client/components/CaseViews.js';
import { UI_STRINGS } from '../../src/shared/i18n.js';
import { REPLAY_DEMOS } from '../../src/shared/replayDemos.js';

function makeCaps() {
  return {
    phase: 4,
    llmMode: 'LIVE',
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
        category: 'EMERGENCY' as const,
        stateDependent: false,
        note: null,
        status: 'VERIFIED' as const,
        sourceUrl: 'https://112.gov.in/',
        verifiedOn: '2026-11-28',
      },
    ],
  };
}

describe('Workspace UX & Provenance Regressions', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('ActionPlanView Download button downloads redacted summary and displays status confirmation', async () => {
    const civicCase = REPLAY_DEMOS.civic.buildCaseRecord();
    civicCase.actions.push({
      id: 'act-download-test',
      title: 'Download redacted checklist',
      description: 'Save a local text copy of your case summary.',
      reason: 'Keep an offline checklist before visiting the municipal office.',
      bucket: 'PREPARE',
      toolId: 'download_summary',
      toolInput: {},
      factIds: [],
      evidenceIds: [],
      approvalRequired: false,
      stale: false,
      status: 'PROPOSED',
    });

    const createObjectURLSpy = vi.fn(() => 'blob:mock-url');
    const revokeObjectURLSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURLSpy,
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURLSpy,
      configurable: true,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const onExecuteTool = vi.fn(async () => ({
      ok: true,
      content: 'REDACTED CASE SUMMARY',
      filename: 'sahaay-case-summary.txt',
      mimeType: 'text/plain;charset=utf-8',
    }));

    render(
      <ActionPlanView
        caseRecord={civicCase}
        strings={UI_STRINGS['en-IN']}
        onExecuteTool={onExecuteTool}
        draftEdits={{}}
        onDraftChange={() => {}}
        onSaveDraft={() => true}
      />
    );

    const downloadBtn = screen.getByRole('button', { name: 'Download' });
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(onExecuteTool).toHaveBeenCalledWith({
        toolId: 'download_summary',
        actionId: 'act-download-test',
        redact: true,
        format: 'txt',
      });
      expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:mock-url');
      expect(screen.getByRole('status')).toHaveTextContent('Downloaded sahaay-case-summary.txt.');
    });
  });

  it('SummaryShareView displays an alert instead of staying stuck on Loading preview when session expires', async () => {
    const civicCase = REPLAY_DEMOS.civic.buildCaseRecord();
    const onExecuteTool = vi.fn(async () => ({
      ok: false,
      error: 'Case not found or session expired.',
    }));

    render(
      <SummaryShareView
        caseRecord={civicCase}
        strings={UI_STRINGS['en-IN']}
        onExecuteTool={onExecuteTool}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Case not found or session expired.');
    });
    expect(screen.queryByText('Loading preview...')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: UI_STRINGS['en-IN'].copyButton }));
    await waitFor(() => {
      const statuses = screen.getAllByRole('status');
      expect(
        statuses.some((el) => el.textContent?.includes('Case not found or session expired.'))
      ).toBe(true);
    });
  });

  it('UnderstandingView distinguishes Simulated Replay, AI-Extracted Draft, and Official Source Verified provenance', () => {
    const baseCase = REPLAY_DEMOS.civic.buildCaseRecord();

    const { rerender } = render(
      <UnderstandingView
        caseRecord={baseCase}
        strings={UI_STRINGS['en-IN']}
        helplines={[]}
        isReplayMode={true}
      />
    );
    expect(screen.getByText('Simulated Replay · Not Live AI')).toBeInTheDocument();

    rerender(
      <UnderstandingView
        caseRecord={baseCase}
        strings={UI_STRINGS['en-IN']}
        helplines={[]}
        isReplayMode={false}
      />
    );
    expect(screen.getByText('AI-Extracted Draft · Unverified')).toBeInTheDocument();

    const verifiedCase = {
      ...baseCase,
      groundingState: 'AVAILABLE' as const,
      evidence: [
        {
          ...baseCase.evidence[0]!,
          status: 'VERIFIED_BY_OFFICIAL_SOURCE' as const,
          isOfficialDomain: true,
        },
      ],
    };
    rerender(
      <UnderstandingView
        caseRecord={verifiedCase}
        strings={UI_STRINGS['en-IN']}
        helplines={[]}
        isReplayMode={false}
      />
    );
    expect(screen.getByText('AI-Extracted + Official Source Verified')).toBeInTheDocument();
  });

  it('preserves user draft on live 503 with Retry-After hint and shows dismissible workspace error alerts on non-Composer tabs', async () => {
    const civicCase = REPLAY_DEMOS.civic.buildCaseRecord();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/capabilities')) {
        return new Response(JSON.stringify(makeCaps()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/cases/analyze') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            error:
              'The AI analysis service is temporarily busy (503). Your draft has been preserved; please try again shortly.',
          }),
          {
            status: 503,
            headers: {
              'Content-Type': 'application/json',
              'Retry-After': '12',
            },
          }
        );
      }
      if (url.endsWith('/api/demos/replay/civic') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            caseRecord: civicCase,
            simulatedNotice: REPLAY_DEMOS.civic.simulatedNotice,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/verify') && init?.method === 'POST') {
        return new Response(JSON.stringify({ error: 'Case not found or session expired.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<App />);

    const textarea = await screen.findByLabelText('What is happening?');
    fireEvent.change(textarea, {
      target: { value: 'Received synthetic tax notice SYNTH-2026-999 with conflicting dates.' },
    });
    const adultCheckbox = screen.getByLabelText(UI_STRINGS['en-IN'].adultConfirmLabel);
    fireEvent.click(adultCheckbox);
    fireEvent.click(screen.getByRole('button', { name: UI_STRINGS['en-IN'].analyzeButton }));

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('temporarily busy (503)');
      expect(alert).toHaveTextContent('Try again in about 12s.');
    });

    // Draft is preserved and NO fake/replay case replaced the live failure
    expect((textarea as HTMLTextAreaElement).value).toBe(
      'Received synthetic tax notice SYNTH-2026-999 with conflicting dates.'
    );
    expect(screen.queryByText('Simulated Replay · Not Live AI')).not.toBeInTheDocument();

    // Load replay case and verify workspace error banner appears on Verification tab when verify fails
    fireEvent.click(screen.getByRole('button', { name: REPLAY_DEMOS.civic.buttonLabel }));
    await waitFor(() => {
      expect(screen.getByText('Simulated Replay · Not Live AI')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: UI_STRINGS['en-IN'].verificationTab }));
    const verifyBtn = await screen.findByRole('button', {
      name: UI_STRINGS['en-IN'].verificationApproveButton,
    });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Case not found or session expired.');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
