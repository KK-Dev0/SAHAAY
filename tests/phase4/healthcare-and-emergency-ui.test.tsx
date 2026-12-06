// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/client/App.js';
import { getStaticEmergencyGuidance } from '../../src/shared/emergencyGuidance.js';
import { SCHEMA_VERSION, type CaseRecord } from '../../src/shared/schemas.js';

function makePhase4Capabilities() {
  return {
    phase: 4,
    llmMode: 'MOCK',
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    featureFlags: {
      voiceEnabled: true,
      factEditingEnabled: true,
      readAloudEnabled: false,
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
    verifiedHelplines: [
      {
        id: 'in-112',
        number: '112',
        label: 'National Emergency Number (Police / Fire / Emergency)',
        category: 'EMERGENCY',
        stateDependent: false,
        note: null,
        status: 'VERIFIED',
        sourceUrl: 'https://www.india.gov.in/directory/helpline',
        verifiedOn: '2026-12-05',
      },
      {
        id: 'in-101',
        number: '101',
        label: 'Fire Service',
        category: 'EMERGENCY',
        stateDependent: true,
        note: 'May vary by state.',
        status: 'VERIFIED',
        sourceUrl: 'https://www.india.gov.in/directory/helpline',
        verifiedOn: '2026-12-05',
      },
    ],
  };
}

describe('Phase 4 — Healthcare 3-Section UI & Emergency Guidance UI', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn(async () => {}) },
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders separated Healthcare headings (DOCUMENTED FACTS, POSSIBLE INTERPRETATIONS, NEEDS PROFESSIONAL REVIEW), range phrasing, and duplicate warning', async () => {
    const healthCase: CaseRecord = {
      schemaVersion: SCHEMA_VERSION,
      caseId: '44444444-4444-4444-8444-444444444444',
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      selectedLanguage: 'en-IN',
      jurisdiction: 'India',
      groundingState: 'UNAVAILABLE_NO_BILLING',
      attachments: [],
      voiceTranscripts: [],
      intent: { primary: 'Organize lab report', secondary: [] },
      domains: ['HEALTH'],
      summary: 'Summary for doctor review.',
      summaryOriginalLanguage: 'HbA1c 7.4 %',
      urgency: {
        level: 'IMPORTANT',
        ruleBasedLevel: 'ROUTINE',
        modelSuggestedLevel: 'IMPORTANT',
        floorApplied: false,
        reasons: [],
      },
      facts: [
        {
          id: 'hf-1',
          label: 'HbA1c',
          value: '7.4 (outside the range printed on this report: 4.0 - 5.6 %)',
          unit: '%',
          referenceRange: '4.0 - 5.6 %',
          sourceType: 'PDF',
          attachmentId: 'a1',
          sourcePage: 1,
          sourceSpan: 'HbA1c 7.4 %',
          originalDate: '2026-11-28',
          detectedLanguage: 'en-IN',
          extractionType: 'EXPLICIT',
          uncertainty: 'EXTRACTED_FROM_SOURCE',
          confirmationRequired: true,
          userConfirmed: false,
          stale: false,
        },
      ],
      timeline: [],
      missingInformation: ['Known allergies not listed'],
      contradictions: [],
      evidence: [],
      actions: [],
      clarificationQuestions: [],
      safetyNotices: [],
      healthcareSummary: {
        documentedFacts: ['HbA1c: 7.4 % [Printed range: 4.0 - 5.6 %]'],
        possibleInterpretations: [
          'HbA1c (7.4 %) appears outside the range printed on this report (4.0 - 5.6 %); discuss with a doctor.',
        ],
        needsProfessionalReview: ['Known allergies not listed'],
        clinicianQuestions: ['Should this test be repeated fasting?'],
        duplicateReportWarnings: ['Possible duplicate report entry: "hba1c" appears across 2 sources.'],
      },
      lastChangeSummary: null,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/capabilities') {
          return { ok: true, json: async () => makePhase4Capabilities() };
        }
        return {
          ok: true,
          json: async () => ({ caseRecord: healthCase, grievanceContact: 'Desk' }),
        };
      })
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'Check my lab report HbA1c' },
    });
    fireEvent.click(screen.getByLabelText(/18 years or older/i));
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /^DOCUMENTED FACTS$/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: /^POSSIBLE INTERPRETATIONS$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^NEEDS PROFESSIONAL REVIEW$/i })).toBeInTheDocument();
    expect(screen.getByText(/Duplicate Report Check/i)).toBeInTheDocument();
    expect(screen.getByText(/Should this test be repeated fasting\?/i)).toBeInTheDocument();
    expect(screen.getAllByText(/outside the range printed on this report/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/never diagnoses conditions/i)).toBeInTheDocument();
  });

  it('renders Emergency static EN/HI/BN guidance, user location confirmation prompt, verified tel: links, and shareable incident summary', async () => {
    const initialEmergencyCase: CaseRecord = {
      schemaVersion: SCHEMA_VERSION,
      caseId: '55555555-5555-4555-8555-555555555555',
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      selectedLanguage: 'hi-IN',
      jurisdiction: 'India',
      groundingState: 'UNAVAILABLE_NO_BILLING',
      attachments: [],
      voiceTranscripts: [],
      intent: { primary: 'Immediate fire assistance', secondary: [] },
      domains: ['EMERGENCY'],
      summary: 'Fire assistance guidance.',
      summaryOriginalLanguage: 'घर में आग लगी है',
      urgency: {
        level: 'POTENTIAL_IMMEDIATE_DANGER',
        ruleBasedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
        modelSuggestedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
        floorApplied: false,
        reasons: ['Matched fire danger term'],
      },
      facts: [],
      timeline: [],
      missingInformation: [],
      contradictions: [],
      evidence: [],
      actions: [],
      clarificationQuestions: [],
      safetyNotices: [
        {
          id: 'rule-dis-1',
          severity: 'POTENTIAL_IMMEDIATE_DANGER',
          title: 'Immediate Fire Hazard',
          message: 'Call 112 or 101 manually.',
          source: 'RULE',
          isSelfHarm: false,
        },
      ],
      emergencyGuidance: getStaticEmergencyGuidance(['fire'], 'hi-IN'),
      confirmedLocation: null,
      lastChangeSummary: null,
    };

    const confirmedCase: CaseRecord = {
      ...initialEmergencyCase,
      confirmedLocation: 'MG Road, Sector 4',
    };

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/capabilities') {
        return { ok: true, json: async () => makePhase4Capabilities() };
      }
      if (url === '/api/cases/analyze') {
        return {
          ok: true,
          json: async () => ({ caseRecord: initialEmergencyCase, grievanceContact: 'Desk' }),
        };
      }
      if (url.endsWith('/location')) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        expect(body.location).toBe('MG Road, Sector 4');
        return { ok: true, json: async () => ({ caseRecord: confirmedCase }) };
      }
      if (url.endsWith('/tools/execute')) {
        return {
          ok: true,
          json: async () => ({ ok: true, toolId: 'copy_text', content: 'Redacted emergency summary' }),
        };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.change(screen.getByLabelText(/Working Language/i), { target: { value: 'hi-IN' } });
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'आग लगी है' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /जानकारी व्यवस्थित करें/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /आपातकालीन और आपदा सहायता/i })).toBeInTheDocument();
    });

    // Hindi static fire guidance + AGENT_DRAFT review badge + non-inference notice
    expect(screen.getByText(/आग \/ धुएँ से सुरक्षा कदम/i)).toBeInTheDocument();
    expect(screen.getByText('AGENT_DRAFT')).toBeInTheDocument();
    expect(screen.getByText(/तस्वीरों से स्थान या GPS का अनुमान कभी नहीं लगाता/i)).toBeInTheDocument();

    // Verified tel: links with stateDependent note
    const tel112 = screen.getAllByRole('link', { name: /Call 112/i })[0];
    expect(tel112).toHaveAttribute('href', 'tel:112');
    const tel101 = screen.getAllByRole('link', { name: /Call 101/i })[0];
    expect(tel101).toHaveAttribute('href', 'tel:101');
    expect(tel101).toHaveTextContent(/may vary by state/i);

    // Location confirmation prompt -> PATCH /location
    const locInput = screen.getByLabelText(/अपना वर्तमान स्थान स्वयं लिखकर पुष्टि करें/i);
    fireEvent.change(locInput, { target: { value: 'MG Road, Sector 4' } });
    fireEvent.click(screen.getByRole('button', { name: /स्थान की पुष्टि करें/i }));

    await waitFor(() => {
      expect(screen.getByText(/MG Road, Sector 4/)).toBeInTheDocument();
    });

    // Shareable redacted incident summary copy button
    fireEvent.click(
      screen.getByRole('button', { name: /गोपनीय विवरण छिपाकर घटना सारांश कॉपी करें/i })
    );
    await waitFor(() => {
      expect(screen.getByText(/Redacted incident summary copied/i)).toBeInTheDocument();
    });
  });

  it('triggers server open_phone_link authorization on verified helpline tap, handles rejected phone-link attempts, and renders complete Bengali (bn-IN) HealthcareView & EmergencyView without missing translations', async () => {
    const bnCombinedCase: CaseRecord = {
      schemaVersion: SCHEMA_VERSION,
      caseId: '66666666-6666-4666-8666-666666666666',
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      selectedLanguage: 'bn-IN',
      jurisdiction: 'India — West Bengal',
      groundingState: 'UNAVAILABLE_NO_BILLING',
      attachments: [],
      voiceTranscripts: [],
      intent: { primary: 'বন্যা ও চিকিৎসা সহায়তা', secondary: [] },
      domains: ['EMERGENCY', 'HEALTH'],
      summary: 'বন্যার মধ্যে চিকিৎসা ও জরুরি নিরাপত্তা পদক্ষেপ।',
      summaryOriginalLanguage: 'বন্যার জল বাড়ছে ও শ্বাসকষ্ট হচ্ছে।',
      urgency: {
        level: 'POTENTIAL_IMMEDIATE_DANGER',
        ruleBasedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
        modelSuggestedLevel: 'POTENTIAL_IMMEDIATE_DANGER',
        floorApplied: false,
        reasons: ['Matched flood and medical emergency hazard'],
      },
      facts: [],
      timeline: [],
      missingInformation: ['ওষুধের অ্যালার্জি উল্লেখ নেই'],
      contradictions: [],
      evidence: [],
      actions: [],
      clarificationQuestions: [],
      safetyNotices: [
        {
          id: 'rule-bn-danger',
          severity: 'POTENTIAL_IMMEDIATE_DANGER',
          title: 'তাৎক্ষণিক নিরাপত্তা সতর্কতা',
          message: '112 বা 101 নম্বরে নিজে কল করুন।',
          source: 'RULE',
          isSelfHarm: false,
        },
      ],
      healthcareSummary: {
        documentedFacts: ['HbA1c: 7.4 % [Printed range: 4.0 - 5.6 %]'],
        possibleInterpretations: [
          'HbA1c (7.4 %) appears outside the range printed on this report (4.0 - 5.6 %).',
        ],
        needsProfessionalReview: ['ওষুধের অ্যালার্জি চিকিৎসককে জানান।'],
        clinicianQuestions: ['এই রিপোর্ট অনুযায়ী পরবর্তী পরীক্ষা কবে করা উচিত?'],
        duplicateReportWarnings: [],
      },
      emergencyGuidance: getStaticEmergencyGuidance(['flood'], 'bn-IN'),
      confirmedLocation: null,
      lastChangeSummary: null,
    };

    const confirmedBnCase: CaseRecord = {
      ...bnCombinedCase,
      confirmedLocation: 'হাওড়া স্টেশন সংলগ্ন এলাকা',
    };

    let rejectNextPhoneTap = false;
    const toolCalls: Array<{ toolId: string; targetNumber?: string; userConfirmedOpen?: boolean }> = [];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/capabilities') {
        return { ok: true, json: async () => makePhase4Capabilities() };
      }
      if (url === '/api/cases/analyze') {
        return {
          ok: true,
          json: async () => ({ caseRecord: bnCombinedCase, grievanceContact: 'Desk' }),
        };
      }
      if (url.endsWith('/location')) {
        return { ok: true, json: async () => ({ caseRecord: confirmedBnCase }) };
      }
      if (url.endsWith('/tools/execute')) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        toolCalls.push(body);
        if (body.toolId === 'open_phone_link' && rejectNextPhoneTap) {
          return {
            ok: false,
            json: async () => ({
              ok: false,
              error: 'Blocked: open_phone_link rejected by policy.',
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            ok: true,
            toolId: body.toolId,
            content: body.toolId === 'open_phone_link' ? `tel:${body.targetNumber}` : 'Redacted BN summary',
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    fireEvent.change(screen.getByLabelText(/Working Language/i), { target: { value: 'bn-IN' } });
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'বন্যার জল বাড়ছে' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /তথ্য গুছিয়ে নিরাপদ পদক্ষেপ দেখুন/i }));

    // Bengali EmergencyView checks
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /জরুরি ও দুর্যোগ সহায়তা/i })).toBeInTheDocument();
    });
    expect(screen.getByText(/বন্যা \/ জলস্ফীতি নিরাপত্তা পদক্ষেপ/i)).toBeInTheDocument();
    expect(screen.getByText('AGENT_DRAFT')).toBeInTheDocument();
    expect(screen.getByText(/ছবি থেকে কখনোই GPS বা অবস্থান অনুমান করে না/i)).toBeInTheDocument();
    expect(screen.getByText(/লাইভ সতর্কতা, সরানোর নির্দেশ বা অ্যাম্বুলেন্স পৌঁছানোর সময় তৈরি করে না/i)).toBeInTheDocument();

    // Verify no 'undefined' leaked into Bengali view
    expect(document.body.textContent).not.toContain('undefined');

    // Bengali HealthcareView 3 separated headings & no-diagnosis guardrail
    expect(
      screen.getByRole('heading', { name: /^DOCUMENTED FACTS \(নথিতে থাকা তথ্য\)$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /^POSSIBLE INTERPRETATIONS \(সম্ভাব্য ব্যাখ্যা\)$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: /^NEEDS PROFESSIONAL REVIEW \(চিকিৎসকের পর্যালোচনা প্রয়োজন\)$/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/SAHAAY কেবল স্বাস্থ্যতথ্য গুছিয়ে দেয়/i)).toBeInTheDocument();
    expect(screen.getByText(/ডাক্তারকে জিজ্ঞাসা করার প্রশ্ন/i)).toBeInTheDocument();

    // Permitted phone-link tap triggers ToolRegistry open_phone_link authorization
    const emergencyTel112 = screen.getAllByRole('link', { name: /Call 112/i })[1];
    fireEvent.click(emergencyTel112);
    await waitFor(() => {
      expect(screen.getByText(/Authorized tel:112 \(tap-only\)/i)).toBeInTheDocument();
    });
    expect(toolCalls.some((c) => c.toolId === 'open_phone_link' && c.targetNumber === '112' && c.userConfirmedOpen === true)).toBe(true);

    // Rejected phone-link response surfaces safe alert banner
    rejectNextPhoneTap = true;
    const emergencyTel101 = screen.getAllByRole('link', { name: /Call 101/i })[1];
    fireEvent.click(emergencyTel101);
    await waitFor(() => {
      expect(screen.getByText(/Blocked: open_phone_link rejected by policy\./i)).toBeInTheDocument();
    });

    // Bengali location confirmation + redacted incident summary copy
    const bnLocInput = screen.getByLabelText(/আপনার বর্তমান অবস্থান নিজে লিখে নিশ্চিত করুন/i);
    fireEvent.change(bnLocInput, { target: { value: 'হাওড়া স্টেশন সংলগ্ন এলাকা' } });
    fireEvent.click(screen.getByRole('button', { name: /অবস্থান নিশ্চিত করুন/i }));
    await waitFor(() => {
      expect(screen.getByText(/ব্যবহারকারী-নিশ্চিত অবস্থান: হাওড়া স্টেশন সংলগ্ন এলাকা/)).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole('button', { name: /ব্যক্তিগত তথ্য লুকিয়ে ঘটনার সারাংশ কপি করুন/i })
    );
    await waitFor(() => {
      expect(screen.getByText(/Redacted incident summary copied/i)).toBeInTheDocument();
    });
  });

  // PATCH 3 — Synchronous useRef duplicate-submission locks for Analyze and Verify
  it('Patch 3: prevents duplicate same-tick Analyze and Verify requests and releases locks cleanly after errors', async () => {
    let analyzeCalls = 0;
    let verifyCalls = 0;
    let resolveAnalyze!: (value: unknown) => void;
    let resolveVerify!: (value: unknown) => void;

    const civicCase: CaseRecord = {
      schemaVersion: SCHEMA_VERSION,
      caseId: '77777777-7777-4777-8777-777777777777',
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      selectedLanguage: 'en-IN',
      jurisdiction: 'India',
      groundingState: 'SKIPPED',
      attachments: [],
      voiceTranscripts: [],
      intent: { primary: 'Review civic notice', secondary: [] },
      domains: ['CIVIC'],
      summary: 'Synthetic civic summary.',
      summaryOriginalLanguage: 'Synthetic civic summary.',
      urgency: {
        level: 'ROUTINE',
        ruleBasedLevel: 'ROUTINE',
        modelSuggestedLevel: 'ROUTINE',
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
          id: 'vp-lock',
          claim: 'Check official GST DRC-01 deadline',
          claimType: 'STATUTORY_DEADLINE',
          factIds: [],
          query: 'official deadline to reply DRC-01 GST Act India official',
          parameters: { actOrScheme: 'GST Act', formCode: 'DRC-01', state: null, year: '2026' },
          status: 'PENDING_APPROVAL',
        },
      ],
      actions: [],
      clarificationQuestions: [],
      safetyNotices: [],
      lastChangeSummary: null,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/api/capabilities') {
          return { ok: true, json: async () => makePhase4Capabilities() };
        }
        if (url === '/api/cases/analyze') {
          analyzeCalls += 1;
          if (analyzeCalls === 1) {
            return new Promise((resolve) => {
              resolveAnalyze = resolve;
            });
          }
          return { ok: true, json: async () => ({ caseRecord: civicCase, grievanceContact: 'Desk' }) };
        }
        if (url.endsWith('/verify')) {
          verifyCalls += 1;
          return new Promise((resolve) => {
            resolveVerify = resolve;
          });
        }
        return { ok: true, json: async () => ({ ok: true }) };
      })
    );

    render(<App />);
    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'Synthetic civic notice' },
    });
    fireEvent.click(screen.getByLabelText(/18 years or older/i));

    // Fire two rapid same-tick submissions on Analyze before state re-renders
    const submitBtn = screen.getByRole('button', { name: /Organize & Find Safe Steps/i });
    const form = submitBtn.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(analyzeCalls).toBe(1);

    // Fail first analyze call -> lock must release cleanly so retry succeeds
    resolveAnalyze({ ok: false, json: async () => ({ error: 'Temporary 503 failure' }) });
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Temporary 503 failure/i);
    });

    // Retry Analyze now succeeds
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /^Verification$/i })).toBeInTheDocument();
    });
    expect(analyzeCalls).toBe(2);

    // Navigate to Verification and double-click Approve in the same tick
    fireEvent.click(screen.getByRole('tab', { name: /^Verification$/i }));
    const verifyBtn = screen.getByRole('button', { name: /Approve & Check Official Sources/i });
    fireEvent.click(verifyBtn);
    fireEvent.click(verifyBtn);
    expect(verifyCalls).toBe(1);

    // Reject/fail verify -> lock releases cleanly so button re-enables
    resolveVerify({ ok: false, json: async () => ({ error: 'Verify error' }) });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Approve & Check Official Sources/i })).not.toBeDisabled();
    });
  });
});
