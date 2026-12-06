// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/client/App.js';
import { SCHEMA_VERSION, type CaseRecord } from '../../src/shared/schemas.js';

function makePhase2Capabilities() {
  return {
    phase: 2,
    llmMode: 'MOCK',
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    featureFlags: {
      voiceEnabled: true,
      factEditingEnabled: true,
      readAloudEnabled: true,
      verificationUiEnabled: false,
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
    verifiedHelplines: [
      {
        id: 'in-112',
        number: '112',
        label: 'National Emergency Number',
        category: 'EMERGENCY',
        stateDependent: false,
        note: null,
        status: 'VERIFIED',
        sourceUrl: 'https://www.india.gov.in/directory/helpline',
        verifiedOn: '2026-12-05',
      },
    ],
  };
}

function makePhase2Case(selectedLanguage: 'en-IN' | 'hi-IN' | 'bn-IN' = 'en-IN'): CaseRecord {
  return {
    schemaVersion: SCHEMA_VERSION,
    caseId: '22222222-2222-4222-8222-222222222222',
    createdAt: '2026-12-06T00:00:00Z',
    updatedAt: '2026-12-06T00:00:00Z',
    selectedLanguage,
    jurisdiction: 'India',
    groundingState: 'UNAVAILABLE_NO_BILLING',
    attachments: [
      {
        id: 'att-v1',
        kind: 'VOICE',
        filename: 'voice-note.webm',
        mime: 'audio/webm',
        size: 8192,
        status: 'READY',
        pageCount: null,
        error: null,
      },
    ],
    voiceTranscripts: [
      {
        attachmentId: 'att-v1',
        filename: 'voice-note.webm',
        detectedLanguage: selectedLanguage,
        originalTranscript: 'Maine notice SYNTH-01 dekha, [unclear] date 2026-12-20.',
        englishSummary: 'User mentions notice SYNTH-01 and a 2026-12-20 date.',
      },
    ],
    intent: { primary: 'Organize voice and civic notice', secondary: [] },
    domains: ['CIVIC'],
    summary: 'Synthetic summary ready for read aloud and fact editing.',
    summaryOriginalLanguage: 'Maine notice SYNTH-01 dekha.',
    urgency: {
      level: 'IMPORTANT',
      ruleBasedLevel: 'ROUTINE',
      modelSuggestedLevel: 'IMPORTANT',
      floorApplied: false,
      reasons: [],
    },
    facts: [
      {
        id: 'fact-1',
        label: 'Notice Ref',
        value: 'SYNTH-01',
        unit: null,
        sourceType: 'VOICE',
        attachmentId: 'att-v1',
        sourcePage: null,
        sourceSpan: 'notice SYNTH-01',
        originalDate: null,
        detectedLanguage: selectedLanguage,
        extractionType: 'EXPLICIT',
        uncertainty: 'EXPLICIT_USER',
        confirmationRequired: true,
        userConfirmed: false,
        stale: false,
      },
    ],
    timeline: [],
    missingInformation: [],
    contradictions: [],
    evidence: [],
    actions: [
      {
        id: 'act-1',
        title: 'Prepare reply draft',
        description: 'Review draft text locally.',
        reason: 'User controlled',
        bucket: 'PREPARE',
        toolId: 'prepare_draft',
        toolInput: { draftText: 'Draft text' },
        factIds: [],
        evidenceIds: [],
        approvalRequired: false,
        stale: true,
        status: 'DONE_LOCAL',
      },
    ],
    clarificationQuestions: [],
    safetyNotices: [],
    lastChangeSummary: null,
  };
}

describe('Phase 2 — VoiceRecorder, speechSynthesis Read Aloud & Fact Editing UI', () => {
  const speakSpy = vi.fn();
  const pauseSpy = vi.fn();
  const resumeSpy = vi.fn();
  const cancelSpy = vi.fn();

  beforeEach(() => {
    speakSpy.mockReset();
    pauseSpy.mockReset();
    resumeSpy.mockReset();
    cancelSpy.mockReset();

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [
          { name: 'Microsoft David', lang: 'en-US', localService: true } as SpeechSynthesisVoice,
        ],
        speak: speakSpy,
        pause: pauseSpy,
        resume: resumeSpy,
        cancel: cancelSpy,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
    (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      class MockUtterance {
        text: string;
        lang = '';
        voice: SpeechSynthesisVoice | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(t: string) {
          this.text = t;
        }
      };
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows VoiceRecorder fallback controls and handles mic permission denial cleanly', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/capabilities') {
          return { ok: true, json: async () => makePhase2Capabilities() };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      })
    );

    // Mock MediaRecorder + denied getUserMedia
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = class {
      static isTypeSupported() {
        return true;
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => {
          const err = new Error('Permission denied');
          err.name = 'NotAllowedError';
          throw err;
        }),
      },
    });

    render(<App />);
    const recordBtn = await screen.findByRole('button', { name: /Record Voice Note/i });
    expect(screen.getByText(/Upload Audio Clip/i)).toBeInTheDocument();

    fireEvent.click(recordBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Microphone access was blocked/i);
  });

  it('displays Voice Transcripts, hides Read Aloud when no language voice exists (Patch B #6), and runs incremental fact editing', async () => {
    let activeLang: 'en-IN' | 'hi-IN' = 'en-IN';
    const patchCalls: Array<{ url: string; body: string }> = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/capabilities') {
          return { ok: true, json: async () => makePhase2Capabilities() };
        }
        if (url === '/api/cases/analyze') {
          return {
            ok: true,
            json: async () => ({
              grievanceContact: 'Synthetic Desk',
              caseRecord: makePhase2Case(activeLang),
            }),
          };
        }
        if (url.includes('/facts/fact-1') && init?.method === 'PATCH') {
          patchCalls.push({ url, body: String(init.body) });
          const updated = makePhase2Case(activeLang);
          updated.facts[0].value = 'SYNTH-UPDATED-99';
          updated.facts[0].userConfirmed = true;
          updated.lastChangeSummary =
            'What changed: Updated "Notice Ref" from "SYNTH-01" to "SYNTH-UPDATED-99".';
          return { ok: true, json: async () => ({ caseRecord: updated }) };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      })
    );

    // 1. Submit English case -> en-US voice exists so Read Aloud IS shown and speaks
    render(<App />);
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'Voice note test' },
    });
    fireEvent.click(screen.getByLabelText(/18 years or older/i));
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));

    await waitFor(() => {
      expect(screen.getByText(/Voice Transcripts/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Maine notice SYNTH-01 dekha, \[unclear\]/i)).toBeInTheDocument();

    const readBtn = screen.getByRole('button', { name: /Read Aloud/i });
    fireEvent.click(readBtn);
    expect(speakSpy).toHaveBeenCalledTimes(1);

    // Pause, Resume, Stop controls while speaking
    const pauseBtn = screen.getByRole('button', { name: /^Pause$/i });
    fireEvent.click(pauseBtn);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    const resumeBtn = screen.getByRole('button', { name: /^Resume$/i });
    fireEvent.click(resumeBtn);
    expect(resumeSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Stop Reading/i }));
    expect(cancelSpy).toHaveBeenCalled();

    // 2. Edit fact and confirm "What changed" banner appears
    fireEvent.click(screen.getByRole('button', { name: /Edit Fact/i }));
    const editInput = screen.getByLabelText(/Edit value for Notice Ref/i);
    fireEvent.change(editInput, { target: { value: 'SYNTH-UPDATED-99' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Re-run Affected Steps/i }));

    await waitFor(() => {
      expect(screen.getByLabelText('What changed')).toHaveTextContent('SYNTH-UPDATED-99');
    });
    expect(patchCalls).toHaveLength(1);
    expect(screen.getByText('CONFIRMED')).toBeInTheDocument();

    // Verify Action Plan displays STALE badge
    fireEvent.click(screen.getByRole('tab', { name: /Action Plan/i }));
    expect(screen.getByText('STALE')).toBeInTheDocument();

    // 3. Switch to hi-IN (0 Hindi voices on mock host) -> Read Aloud must NOT be rendered (zero dead UI)
    cleanup();
    activeLang = 'hi-IN';
    render(<App />);
    fireEvent.change(screen.getByLabelText(/Working Language/i), {
      target: { value: 'hi-IN' },
    });
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'Hindi test' },
    });
    // UI is now localized to Hindi, so the 18+ confirmation label is the Hindi string (Patch H still enforced)
    fireEvent.click(screen.getByLabelText(/18 वर्ष या उससे अधिक/));
    fireEvent.click(screen.getByRole('button', { name: /जानकारी व्यवस्थित करें/i }));

    await waitFor(() => {
      expect(screen.getByText(/Voice Transcripts/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Read Aloud|पढ़कर सुनाएँ/i })).not.toBeInTheDocument();
    // D4: Non-interactive role="note" explains why Read Aloud is unavailable
    expect(screen.getByText(/आपके ब्राउज़र या डिवाइस में आवाज़ \(voice\) उपलब्ध नहीं है/)).toBeInTheDocument();
  });

  it('supports VoiceRecorder start/cancel lifecycle and attachment optional captions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/capabilities') {
          return { ok: true, json: async () => makePhase2Capabilities() };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      })
    );

    const stopTrackSpy = vi.fn();
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = class {
      mimeType = 'audio/webm;codecs=opus';
      state = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      static isTypeSupported() {
        return true;
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: stopTrackSpy }],
        })),
      },
    });

    render(<App />);
    const recordBtn = await screen.findByRole('button', { name: /Record Voice Note/i });
    fireEvent.click(recordBtn);

    const cancelRecBtn = await screen.findByRole('button', { name: /Cancel Recording/i });
    fireEvent.click(cancelRecBtn);

    expect(stopTrackSpy).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Record Voice Note/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Selected attachments/i)).not.toBeInTheDocument();

    // Attach a PDF and add optional cross-attachment caption
    const pdfInput = document.querySelector('input[accept="application/pdf"]') as HTMLInputElement;
    const pdfFile = new File(['%PDF-1.4\n'], 'notice.pdf', { type: 'application/pdf' });
    fireEvent.change(pdfInput, { target: { files: [pdfFile] } });

    const captionInput = await screen.findByLabelText(/Optional note for notice\.pdf/i);
    fireEvent.change(captionInput, {
      target: { value: 'Notice photo/PDF explained by voice note' },
    });
    expect(captionInput).toHaveValue('Notice photo/PDF explained by voice note');
  });

  it('localizes VoiceRecorder controls, unsupported fallback, and DPDP voice consent across EN, HI, and BN', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/capabilities') {
          return { ok: true, json: async () => makePhase2Capabilities() };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      })
    );

    // 1. Unsupported browser fallback check across EN, HI, BN
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = undefined;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    });

    render(<App />);
    // EN consent & Privacy Data Flow include voice clips
    expect(screen.getByText(/voice clips\/audio recordings/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /Browser microphone recording unavailable/i
    );
    fireEvent.click(screen.getByRole('tab', { name: /Privacy & Settings/i }));
    expect(screen.getByText(/voice clips\/audio recordings/i)).toBeInTheDocument();

    // Switch to Hindi (hi-IN)
    fireEvent.click(screen.getByRole('tab', { name: /Start \/ Input/i }));
    fireEvent.change(screen.getByLabelText(/Working Language/i), {
      target: { value: 'hi-IN' },
    });
    expect(screen.getByText(/आवाज़ क्लिप\/ऑडियो रिकॉर्डिंग/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /माइक्रोफ़ोन रिकॉर्डिंग उपलब्ध नहीं है/
    );
    expect(screen.getByText(/ऑडियो क्लिप अपलोड करें/)).toBeInTheDocument();
    expect(screen.queryByText(/Upload Audio Clip/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /गोपनीयता और सेटिंग्स/i }));
    expect(screen.getByText(/डेटा प्रवाह:/)).toBeInTheDocument();
    expect(screen.getByText(/आवाज़ क्लिप\/ऑडियो रिकॉर्डिंग/)).toBeInTheDocument();

    // Switch to Bengali (bn-IN)
    fireEvent.click(screen.getByRole('tab', { name: /Start \/ Input/i }));
    fireEvent.change(screen.getByLabelText(/Working Language/i), {
      target: { value: 'bn-IN' },
    });
    expect(screen.getByText(/ভয়েস ক্লিপ\/অডিও রেকর্ডিং/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /মাইক্রোফোন রেকর্ডিং উপলব্ধ নয়/
    );
    expect(screen.getByText(/অডিও ক্লিপ আপলোড করুন/)).toBeInTheDocument();
    expect(screen.queryByText(/Upload Audio Clip/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /গোপনীয়তা ও সেটিংস/i }));
    expect(screen.getByText(/ডেটা প্রবাহ:/)).toBeInTheDocument();
    expect(screen.getByText(/ভয়েস ক্লিপ\/অডিও রেকর্ডিং/)).toBeInTheDocument();

    // 2. Supported browser with permission denial in HI & BN renders localized record + alert
    cleanup();
    (globalThis as unknown as { MediaRecorder: unknown }).MediaRecorder = class {
      static isTypeSupported() {
        return true;
      }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => {
          const err = new Error('Denied');
          err.name = 'NotAllowedError';
          throw err;
        }),
      },
    });

    render(<App />);
    fireEvent.change(screen.getByLabelText(/Working Language/i), {
      target: { value: 'hi-IN' },
    });
    const hiRecBtn = await screen.findByRole('button', { name: /आवाज़ रिकॉर्ड करें/ });
    expect(screen.queryByRole('button', { name: /Record Voice Note/i })).not.toBeInTheDocument();
    fireEvent.click(hiRecBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/माइक्रोफ़ोन की अनुमति रोकी गई है/);

    // Switch to bn-IN and check localized record button & permission-denied alert
    fireEvent.change(screen.getByLabelText(/Working Language/i), {
      target: { value: 'bn-IN' },
    });
    const bnRecBtn = await screen.findByRole('button', { name: /ভয়েস নোট রেকর্ড করুন/ });
    expect(screen.queryByRole('button', { name: /Record Voice Note/i })).not.toBeInTheDocument();
    fireEvent.click(bnRecBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/মাইক্রোফোনের অনুমতি বন্ধ করা আছে/);
  });
});
