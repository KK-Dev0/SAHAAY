// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/client/App.js';
import { REPLAY_DEMOS } from '../../src/shared/replayDemos.js';
import { runAllReplayDemos } from '../../demos/run-replay-demos.js';

describe('Phase 6 — Reproducible Synthetic Replay Demonstrations (Server + UI)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('runs all 3 server-backed Replay Demonstrations end-to-end with zero live API calls', async () => {
    const reports = await runAllReplayDemos();
    expect(reports).toHaveLength(3);
    for (const r of reports) {
      expect(r.mode).toBe('SIMULATED_REPLAY_MODE');
      expect(r.passed, `Demo ${r.demoId} failed: ${r.failureReason}`).toBe(true);
      expect(r.stepsVerified.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('renders clearly badged Replay Mode controls in the UI and displays the simulated-data banner on load', async () => {
    const civicCase = REPLAY_DEMOS.civic.buildCaseRecord();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/capabilities')) {
          return new Response(
            JSON.stringify({
              phase: 4,
              llmMode: 'MOCK',
              modelFast: 'gemini-4-hydrogen',
              modelStrong: 'gemini-4-hydrogen',
              groundingAvailable: false,
              featureFlags: {
                voiceEnabled: true,
                factEditingEnabled: true,
                readAloudEnabled: true,
                verificationUiEnabled: true,
                healthcareModuleEnabled: true,
                emergencyModuleEnabled: true,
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
            { status: 200 }
          );
        }
        if (url.includes('/api/demos/replay/civic')) {
          return new Response(
            JSON.stringify({
              caseRecord: civicCase,
              replayMode: true,
              simulatedNotice: REPLAY_DEMOS.civic.simulatedNotice,
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 200 });
      })
    );

    render(React.createElement(App));
    expect(
      screen.getByRole('heading', { name: /Interactive Replay Demos \(Simulated Synthetic Data\)/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Replay Demo 1: Civic Notice/i }));

    await waitFor(() => {
      expect(screen.getByRole('note', { name: /Replay Mode notice/i })).toHaveTextContent(
        /REPLAY MODE \(SIMULATED SYNTHETIC DATA\)/i
      );
    });
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-understanding');
    expect(screen.getAllByText(/SYNTH-CIVIC-2026-01/i).length).toBeGreaterThanOrEqual(1);
  });
});
