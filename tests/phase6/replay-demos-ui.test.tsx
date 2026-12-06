// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/client/App.js';
import { REPLAY_DEMOS, type ReplayDemoId } from '../../src/shared/replayDemos.js';

function makeCaps() {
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

describe('Phase 6 — Interactive Replay Demos UI', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('loads all 3 synthetic Replay Demos with explicit simulated banner and clears on session erasure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/capabilities')) {
          return new Response(JSON.stringify(makeCaps()), { status: 200 });
        }
        const m = url.match(/\/api\/demos\/replay\/(civic|healthcare|emergency)$/);
        if (m) {
          const id = m[1] as ReplayDemoId;
          const demo = REPLAY_DEMOS[id];
          return new Response(
            JSON.stringify({
              caseRecord: demo.buildCaseRecord(),
              replayMode: true,
              demoId: id,
              simulatedNotice: demo.simulatedNotice,
            }),
            { status: 200 }
          );
        }
        if (url.includes('/api/session') && init?.method === 'DELETE') {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        return new Response('{}', { status: 200 });
      })
    );

    render(<App />);

    // Demo 1: Civic Notice
    fireEvent.click(screen.getByRole('button', { name: /Replay Demo 1: Civic Notice/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('Replay Mode notice')).toHaveTextContent(
        /REPLAY MODE \(SIMULATED SYNTHETIC DATA\)/i
      );
    });
    expect(screen.getAllByText(/Conflicting reply deadlines/i).length).toBeGreaterThanOrEqual(1);

    // Return to Start / Input -> Demo 2: Healthcare
    fireEvent.click(screen.getByRole('tab', { name: /Start \/ Input/i }));
    fireEvent.click(screen.getByRole('button', { name: /Replay Demo 2: Healthcare Navigation/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^DOCUMENTED FACTS$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: /^POSSIBLE INTERPRETATIONS$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^NEEDS PROFESSIONAL REVIEW$/i })).toBeInTheDocument();

    // Return to Start / Input -> Demo 3: Emergency
    fireEvent.click(screen.getByRole('tab', { name: /Start \/ Input/i }));
    fireEvent.click(screen.getByRole('button', { name: /Replay Demo 3: Emergency & Flood/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Emergency & Disaster/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/POTENTIAL IMMEDIATE DANGER/i);

    // End Session wipes replay banner and returns to Start / Input
    fireEvent.click(screen.getByRole('tab', { name: /Privacy & Settings/i }));
    fireEvent.click(screen.getByRole('button', { name: /End Session & Delete All Data Now/i }));
    await waitFor(() => {
      expect(screen.queryByLabelText('Replay Mode notice')).not.toBeInTheDocument();
    });
  });
});
