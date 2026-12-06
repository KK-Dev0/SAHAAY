// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../../src/client/App.js';
import { SCHEMA_VERSION } from '../../src/shared/schemas.js';

describe('Phase 1 — React Civic UI Tests', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === '/api/capabilities') {
          return {
            ok: true,
            json: async () => ({
              phase: 1,
              llmMode: 'MOCK',
              modelFast: 'gemini-4-hydrogen',
              modelStrong: 'gemini-4-hydrogen',
              groundingAvailable: false,
              featureFlags: {
                voiceEnabled: false,
                factEditingEnabled: false,
                readAloudEnabled: false,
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
            }),
          };
        }
        if (url === '/api/cases/analyze') {
          return {
            ok: true,
            json: async () => ({
              grievanceContact: 'Synthetic Desk',
              caseRecord: {
                schemaVersion: SCHEMA_VERSION,
                caseId: '11111111-1111-4111-8111-111111111111',
                createdAt: '2026-12-05T00:00:00Z',
                updatedAt: '2026-12-05T00:00:00Z',
                selectedLanguage: 'en-IN',
                jurisdiction: 'India',
                groundingState: 'UNAVAILABLE_NO_BILLING',
                attachments: [],
                voiceTranscripts: [],
                intent: { primary: 'Organize civic notice', secondary: [] },
                domains: ['CIVIC'],
                summary: 'Synthetic summary for UI test.',
                summaryOriginalLanguage: 'Synthetic original input.',
                urgency: {
                  level: 'IMPORTANT',
                  ruleBasedLevel: 'ROUTINE',
                  modelSuggestedLevel: 'IMPORTANT',
                  floorApplied: false,
                  reasons: [],
                },
                facts: [
                  {
                    id: 'f1',
                    label: 'Notice Ref',
                    value: 'SYNTH-01',
                    unit: null,
                    sourceType: 'USER_TEXT',
                    attachmentId: null,
                    sourcePage: null,
                    sourceSpan: 'Ref SYNTH-01',
                    originalDate: null,
                    detectedLanguage: 'en-IN',
                    extractionType: 'EXPLICIT',
                    uncertainty: 'EXPLICIT_USER',
                    confirmationRequired: false,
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
                    id: 'a1',
                    title: 'Review draft reply',
                    description: 'Check local draft.',
                    reason: 'User controlled',
                    bucket: 'PREPARE',
                    toolId: 'prepare_draft',
                    toolInput: { draftText: 'Draft reply text' },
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
              },
            }),
          };
        }
        if (url.includes('/tools/execute')) {
          const body = init?.body ? JSON.parse(String(init.body)) : {};
          return {
            ok: true,
            json: async () => ({
              ok: true,
              toolId: body.toolId,
              content: body.redact
                ? 'SAHAAY CASE SUMMARY [REDACTED_PHONE]'
                : 'SAHAAY CASE SUMMARY +91 9876543210',
            }),
          };
        }
        return { ok: true, json: async () => ({ ok: true }) };
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders authoritative composer headline, hides Phase 2/Tier 3 controls, and triggers instant client pre-triage', async () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: "Big problems don't arrive in neat little boxes." })
    ).toBeInTheDocument();

    // Server feature flags with voiceEnabled=false hide Voice/Read Aloud/Video
    await waitFor(() => {
      expect(screen.queryByText(/Record Voice Note/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/Read Aloud/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Video/i)).not.toBeInTheDocument();

    const textarea = screen.getByLabelText(/What is happening/i);
    fireEvent.change(textarea, { target: { value: 'I have severe chest pain right now' } });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('POTENTIAL IMMEDIATE DANGER');
    expect(screen.getByRole('link', { name: /Call 112/i })).toHaveAttribute('href', 'tel:112');
  });

  it('requires 18+ confirmation, submits civic case, shows source provenance, and defaults redaction ON (Patch I)', async () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText(/What is happening/i), {
      target: { value: 'Received notice Ref SYNTH-01' },
    });

    // Submit without 18+ confirmation shows error
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/18 years or older/i);

    // Check 18+ confirmation and submit
    fireEvent.click(screen.getByLabelText(/18 years or older/i));
    fireEvent.click(screen.getByRole('button', { name: /Organize & Find Safe Steps/i }));

    await waitFor(() => {
      expect(screen.getByText('What SAHAAY Understood')).toBeInTheDocument();
    });

    // Toggle "Show original source" on fact
    fireEvent.click(screen.getByRole('button', { name: /Show original source/i }));
    expect(screen.getByText(/Ref SYNTH-01/i)).toBeInTheDocument();

    // Navigate to Summary & Share and verify Patch I toggle defaults to ON
    fireEvent.click(screen.getByRole('tab', { name: /Summary & Share/i }));
    const redactCheckbox = screen.getByLabelText(/Hide personal details \(best effort\)/i) as HTMLInputElement;
    expect(redactCheckbox.checked).toBe(true);
    await waitFor(() => {
      expect(screen.getByLabelText('Share preview')).toHaveTextContent('[REDACTED_PHONE]');
    });
  });
});
