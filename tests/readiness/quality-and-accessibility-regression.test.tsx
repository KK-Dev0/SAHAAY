// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../src/client/App.js';
import { ErrorBoundary } from '../../src/client/components/ErrorBoundary.js';
import { EmergencyView } from '../../src/client/components/EmergencyView.js';
import { SafetyBanner } from '../../src/client/components/SafetyBanner.js';
import { VerificationView } from '../../src/client/components/VerificationView.js';
import { copyTextToClipboard, downloadTextFile } from '../../src/client/utils/localActions.js';
import { UI_STRINGS } from '../../src/shared/i18n.js';
import { REPLAY_DEMOS } from '../../src/shared/replayDemos.js';
import type { CaseRecord } from '../../src/shared/schemas.js';

function makeOfflineCapabilities() {
  return {
    phase: 4,
    llmMode: 'MOCK',
    modelFast: 'gemini-3.5-flash-lite',
    modelStrong: 'gemini-3.5-flash-lite',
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
        id: 'in-112',
        number: '112',
        label: 'National Emergency Number (Police / Fire / Emergency)',
        category: 'EMERGENCY' as const,
        stateDependent: false,
        note: null,
        status: 'VERIFIED' as const,
        sourceUrl: 'https://112.gov.in/',
        verifiedOn: '2026-12-05',
      },
    ],
  };
}

describe('Readiness — Code Quality, Resilience & WAI-ARIA Accessibility Regressions', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('ErrorBoundary catches render exceptions cleanly, shows role="alert" recovery UI, and resets on user click', () => {
    let shouldThrow = true;
    const BoomChild = () => {
      if (shouldThrow) throw new Error('Simulated render defect');
      return <div>Workspace recovered cleanly</div>;
    };
    const consoleErrSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <BoomChild />
      </ErrorBoundary>
    );

    const alertRegion = screen.getByRole('alert');
    expect(alertRegion).toHaveTextContent(/Something went wrong displaying this view/i);
    expect(alertRegion).toHaveTextContent(/112/i);

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: /Try Returning to Workspace/i }));
    expect(screen.getByText('Workspace recovered cleanly')).toBeInTheDocument();

    consoleErrSpy.mockRestore();
  });

  it('enforces WAI-ARIA roving tabIndex on tablist and full keyboard navigation + Escape focus restore on attachment menu', async () => {
    const civicCase = REPLAY_DEMOS.civic.buildCaseRecord();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/capabilities')) {
          return new Response(JSON.stringify(makeOfflineCapabilities()), { status: 200 });
        }
        if (url.includes('/api/demos/replay/civic')) {
          return new Response(
            JSON.stringify({
              caseRecord: civicCase,
              replayMode: true,
              demoId: 'civic',
              simulatedNotice: REPLAY_DEMOS.civic.simulatedNotice,
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 200 });
      })
    );

    render(<App />);

    // 1. Verify roving tabIndex on Composer tablist
    const startTab = screen.getByRole('tab', { name: /Start \/ Input/i });
    const privacyTab = screen.getByRole('tab', { name: /Privacy & Settings/i });
    expect(startTab).toHaveAttribute('tabindex', '0');
    expect(privacyTab).toHaveAttribute('tabindex', '-1');

    // ArrowDown moves focus from Start tab to Privacy tab
    startTab.focus();
    fireEvent.keyDown(startTab.parentElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(privacyTab);

    // 2. Verify WAI-ARIA Menu Button APG on attachment popover
    const attachTrigger = screen.getByRole('button', { name: /Attach files or audio/i });
    attachTrigger.focus();
    fireEvent.keyDown(attachTrigger, { key: 'ArrowDown' });

    const menu = await screen.findByRole('menu', { name: /Attach files or audio/i });
    const items = screen.getAllByRole('menuitem');
    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);

    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]);

    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);

    // Escape closes menu and restores focus cleanly to the paperclip trigger button
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(attachTrigger);

    // 3. Verify invalid composer submit links checkbox aria-invalid + aria-describedby to #composer-error
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));
    const checkbox = screen.getByRole('checkbox');
    expect(checkbox).toHaveAttribute('aria-required', 'true');
    expect(checkbox).toHaveAttribute('aria-invalid', 'true');
    expect(checkbox).toHaveAttribute('aria-describedby', 'composer-error');
    expect(document.getElementById('composer-error')).toHaveAttribute('role', 'alert');

    // 4. Verify mic toggle exposes aria-pressed state
    const micBtn = screen.getByRole('button', { name: /Start voice recording/i });
    expect(micBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('SafetyBanner uses assertive aria-live + aria-atomic for danger/high-priority alerts and catches rejected helpline authorization', async () => {
    const rejectingAuth = vi.fn(async () => {
      throw new Error('Network unavailable');
    });

    const { rerender } = render(
      <SafetyBanner
        urgencyLevel="POTENTIAL_IMMEDIATE_DANGER"
        notices={[
          {
            id: 'n1',
            severity: 'POTENTIAL_IMMEDIATE_DANGER',
            title: 'Immediate Danger',
            message: 'Contact 112 directly.',
            source: 'RULE',
            isSelfHarm: false,
          },
        ]}
        helplines={makeOfflineCapabilities().verifiedHelplines}
        disclaimer="Navigation aid only."
        onAuthorizePhoneLink={rejectingAuth}
      />
    );

    const dangerAlert = screen.getByRole('alert');
    expect(dangerAlert).toHaveAttribute('aria-live', 'assertive');
    expect(dangerAlert).toHaveAttribute('aria-atomic', 'true');

    // Clicking helpline with rejecting authorization promise surfaces safe alert instead of unhandled rejection
    const chip = screen.getByRole('link', { name: /Call 112/i });
    fireEvent.click(chip);
    await waitFor(() => {
      expect(screen.getByText(/Could not verify helpline authorization right now/i)).toBeInTheDocument();
    });

    rerender(
      <SafetyBanner
        urgencyLevel="IMPORTANT"
        notices={[
          {
            id: 'n2',
            severity: 'IMPORTANT',
            title: 'Important notice',
            message: 'Review deadline carefully.',
            source: 'RULE',
            isSelfHarm: false,
          },
        ]}
        helplines={makeOfflineCapabilities().verifiedHelplines}
        disclaimer="Navigation aid only."
      />
    );
    const infoStatus = screen.getByRole('status');
    expect(infoStatus).toHaveAttribute('aria-live', 'polite');
  });

  it('EmergencyView syncs locationInput across case changes and catches rejected phone authorization cleanly', async () => {
    const emergencyCase = REPLAY_DEMOS.emergency.buildCaseRecord();
    const rejectingAuth = vi.fn(async () => {
      throw new Error('Temporary offline error');
    });

    const { rerender } = render(
      <EmergencyView
        guidance={emergencyCase.emergencyGuidance ?? []}
        confirmedLocation="Old Landmark, Pune"
        helplines={makeOfflineCapabilities().verifiedHelplines}
        strings={UI_STRINGS['en-IN']}
        onConfirmLocation={vi.fn(async () => {})}
        onCopyIncidentSummary={vi.fn(async () => true)}
        onAuthorizePhoneLink={rejectingAuth}
      />
    );

    const locInput = screen.getByLabelText(/Confirm Your Current Location/i) as HTMLInputElement;
    expect(locInput.value).toBe('Old Landmark, Pune');

    rerender(
      <EmergencyView
        guidance={emergencyCase.emergencyGuidance ?? []}
        confirmedLocation="New Shelter, Mumbai"
        helplines={makeOfflineCapabilities().verifiedHelplines}
        strings={UI_STRINGS['en-IN']}
        onConfirmLocation={vi.fn(async () => {})}
        onCopyIncidentSummary={vi.fn(async () => true)}
        onAuthorizePhoneLink={rejectingAuth}
      />
    );
    expect(locInput.value).toBe('New Shelter, Mumbai');

    fireEvent.click(screen.getByRole('link', { name: /Call 112/i }));
    await waitFor(() => {
      expect(screen.getByText(/Could not verify helpline authorization right now/i)).toBeInTheDocument();
    });
  });

  it('VerificationView sets aria-busy while verifying, supports Escape to cancel URL confirm, and App handles non-JSON /verify 502 responses safely', async () => {
    const civicCase: CaseRecord = {
      ...REPLAY_DEMOS.civic.buildCaseRecord(),
      groundingState: 'AVAILABLE',
      evidence: [
        {
          id: 'ev-official-1',
          claim: 'Official civic portal check',
          factIds: [],
          status: 'VERIFIED_BY_OFFICIAL_SOURCE',
          sourceTitle: 'India.gov.in Portal',
          resolvedPublisher: 'india.gov.in',
          url: 'https://www.india.gov.in/',
          canonicalUrl: 'https://www.india.gov.in/',
          publishedAt: null,
          updatedAt: null,
          supportingExcerpt: 'Official excerpt.',
          isOfficialDomain: true,
          retrievedAt: new Date().toISOString(),
          queryUsed: 'india civic notice portal',
          limitations: 'Check eligibility directly.',
          stale: false,
        },
      ],
    };

    render(
      <VerificationView
        caseRecord={civicCase}
        strings={UI_STRINGS['en-IN']}
        groundingAvailable={true}
        isVerifying={true}
        onApproveVerify={vi.fn(async () => {})}
        onOpenOfficialSite={vi.fn(async () => ({ ok: true, content: 'https://www.india.gov.in/' }))}
      />
    );

    const evidenceHeading = screen.getByRole('heading', { name: /Evidence Results/i });
    expect(evidenceHeading.closest('section')).toHaveAttribute('aria-busy', 'true');

    const reviewBtn = screen.getByRole('button', { name: /Review Official Site/i });
    fireEvent.click(reviewBtn);
    const confirmRegion = screen.getByRole('region', { name: /Confirm official URL/i });
    fireEvent.keyDown(confirmRegion, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: /Confirm official URL/i })).toBeNull();

    cleanup();

    // Non-JSON 504 HTML response on /verify should degrade cleanly in App without SyntaxError
    const replayCase = REPLAY_DEMOS.civic.buildCaseRecord();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/capabilities')) {
          return new Response(JSON.stringify(makeOfflineCapabilities()), { status: 200 });
        }
        if (url.includes('/api/demos/replay/civic')) {
          return new Response(
            JSON.stringify({
              caseRecord: replayCase,
              replayMode: true,
              demoId: 'civic',
              simulatedNotice: REPLAY_DEMOS.civic.simulatedNotice,
            }),
            { status: 200 }
          );
        }
        if (url.includes('/verify')) {
          return new Response('<html><body>504 Gateway Timeout</body></html>', {
            status: 504,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        return new Response('{}', { status: 200 });
      })
    );

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Load synthetic civic notice/i }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-understanding');
    });

    fireEvent.click(screen.getByRole('tab', { name: /^Verification$/i }));
    await waitFor(() => {
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-verification');
    });

    fireEvent.click(screen.getByRole('button', { name: /Approve & Check Official Sources/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/verification timed out/i);
    });
  });

  it('localActions revokes Blob URL even when anchor.click throws and handles blocked clipboard writes cleanly', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {
        throw new Error('Simulated click error');
      });

    expect(() => downloadTextFile('hello', 'test.txt')).toThrow('Simulated click error');
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-1');
    clickSpy.mockRestore();

    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async () => {
          throw new Error('Clipboard permission denied');
        }),
      },
    });
    expect(await copyTextToClipboard('secret-free text')).toBe(false);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    });
  });

  it('revokes Blob URL exactly once when a 7th over-limit voice clip is rejected, retains no stale preview, and preserves accepted voice URLs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/api/capabilities')) {
          return new Response(JSON.stringify(makeOfflineCapabilities()), { status: 200 });
        }
        return new Response('{}', { status: 200 });
      })
    );

    let urlSeq = 0;
    const createUrlSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:voice-clip-${++urlSeq}`);
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const { container } = render(<App />);

    // 1. Attach 5 PDFs (leaving 1 slot before the 6-file cap)
    const pdfInput = container.querySelector('input[type="file"][accept="application/pdf"]') as HTMLInputElement;
    expect(pdfInput).not.toBeNull();
    const fivePdfs = Array.from({ length: 5 }, (_, idx) =>
      new File(['%PDF-1.4 synthetic'], `notice-${idx + 1}.pdf`, { type: 'application/pdf' })
    );
    fireEvent.change(pdfInput, { target: { files: fivePdfs } });
    await waitFor(() => {
      expect(screen.getByText(/5 \/ 6 attached/i)).toBeInTheDocument();
    });

    // 2. Upload accepted 6th attachment (voice clip #1 -> blob:voice-clip-1)
    const audioInput = container.querySelector('input[type="file"][accept*="audio/webm"]') as HTMLInputElement;
    expect(audioInput).not.toBeNull();
    const acceptedVoice = new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], 'clip-6.webm', {
      type: 'audio/webm',
    });
    fireEvent.change(audioInput, { target: { files: [acceptedVoice] } });

    await waitFor(() => {
      expect(screen.getByText(/6 \/ 6 attached/i)).toBeInTheDocument();
    });
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledTimes(0);

    // Accepted voice clip #6 remains playable in both VoiceRecorder preview and attachment list
    const audioElsAfter6 = Array.from(container.querySelectorAll('audio'));
    expect(audioElsAfter6.length).toBeGreaterThanOrEqual(2);
    expect(audioElsAfter6.every((el) => el.getAttribute('src') === 'blob:voice-clip-1')).toBe(true);

    // 3. Attempt to upload rejected 7th voice clip (blob:voice-clip-2)
    const rejectedVoice = new File([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], 'clip-7-over-limit.webm', {
      type: 'audio/webm',
    });
    fireEvent.change(audioInput, { target: { files: [rejectedVoice] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Maximum 6 files allowed per case/i);
    });

    // Rejected 7th URL revoked EXACTLY ONCE; accepted 6th URL never revoked
    expect(createUrlSpy).toHaveBeenCalledTimes(2);
    expect(revokeUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:voice-clip-2');
    expect(revokeUrlSpy).not.toHaveBeenCalledWith('blob:voice-clip-1');

    // VoiceRecorder did NOT retain the stale rejected URL; accepted preview stays intact
    expect(screen.getByText(/6 \/ 6 attached/i)).toBeInTheDocument();
    const audioElsAfter7 = Array.from(container.querySelectorAll('audio'));
    expect(audioElsAfter7.some((el) => el.getAttribute('src') === 'blob:voice-clip-2')).toBe(false);
    expect(audioElsAfter7.every((el) => el.getAttribute('src') === 'blob:voice-clip-1')).toBe(true);

    // 4. Removing the accepted 6th voice clip revokes blob:voice-clip-1 cleanly once
    fireEvent.click(screen.getByRole('button', { name: 'Remove clip-6.webm' }));
    expect(revokeUrlSpy).toHaveBeenCalledTimes(2);
    expect(revokeUrlSpy).toHaveBeenNthCalledWith(2, 'blob:voice-clip-1');
  });
});
