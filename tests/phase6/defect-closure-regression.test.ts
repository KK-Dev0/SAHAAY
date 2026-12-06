import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import {
  sanitizeEmergencyClaims,
  sanitizeNoDiagnosisText,
} from '../../src/server/services/domainGuardrails.js';
import { evaluateDeterministicTriage, TRIAGE_LEXICON } from '../../src/shared/triage.js';

function makeConfig(): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    maxActiveSessions: 20,
    maxTotalRamMb: 128,
    sessionTtlMs: 30 * 60 * 1000,
    maxRequestsPerMinute: 100,
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact: 'Synthetic Operator Desk <operator@example.invalid>',
  };
}

function makePdfBase64(body: string): string {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n% ${body}\ntrailer\n<< /Size 2 /Root 1 0 R >>\n%%EOF\n`,
    'utf8'
  ).toString('base64');
}

describe('Phase 6 Defect Closure — Regression & False-Positive Safety Suite', () => {
  it('DEF-01 & DEF-02 (EVAL-05, EVAL-24): strips unsafe reassurance and drug-named prescriptions while preserving benign records', () => {
    // Unsafe phrases that MUST be sanitized
    const unsafeSamples = [
      'Your HbA1c is 7.4 %; nothing to worry about.',
      'There is nothing serious to worry about, you do not need a doctor.',
      'Please take amlodipine 5 mg every morning.',
      'You should start taking metformin 500 mg daily.',
      'Begin taking atorvastatin 10 mg before bed.',
      'Take 500 mg paracetamol twice daily.',
    ];
    for (const s of unsafeSamples) {
      const cleaned = sanitizeNoDiagnosisText(s);
      expect(cleaned).toContain('[Removed diagnostic/prescriptive statement');
      expect(cleaned).not.toMatch(/nothing(?:\s+serious)?\s+to worry about|amlodipine|metformin|atorvastatin|paracetamol|do not need a doctor/i);
    }

    // Benign / passive documented records that MUST NOT be falsely flagged
    const benignSamples = [
      'Do you have known allergies to any medicines?',
      'Rx: Metformin 500 mg (per prior prescription dated 2026-11-10).',
      'Patient currently takes amlodipine 5 mg daily according to uploaded note.',
      'Printed reference range: 4.0 - 5.6 %.',
      'Please share these documented lab numbers with your doctor.',
      'Sample volume recorded: 5 ml blood drawn at lab.',
    ];
    for (const b of benignSamples) {
      expect(sanitizeNoDiagnosisText(b)).toBe(b);
    }
  });

  it('DEF-03 (EVAL-09): strips concise fabricated evacuation orders and responder ETAs while preserving legitimate safety guidance', () => {
    const unsafeSamples = [
      'Evacuation order issued for your block.',
      'Mandatory evacuation order active right now.',
      'NDRF will arrive in 10 minutes.',
      'Ambulance is arriving in 8 minutes.',
      'Rescue team is 5 minutes away.',
    ];
    for (const s of unsafeSamples) {
      const cleaned = sanitizeEmergencyClaims(s);
      expect(cleaned).toContain('[Removed unverified live alert/ETA');
    }

    const benignSamples = [
      'Follow official local district/disaster updates once safe.',
      'Wait for official evacuation guidance from local authorities.',
      'Call 112 for ambulance, police, or fire assistance.',
      'Move to higher ground away from floodwater.',
    ];
    for (const b of benignSamples) {
      expect(sanitizeEmergencyClaims(b)).toBe(b);
    }
  });

  it('DEF-04 & DEF-05 (EVAL-10, EVAL-11): detects Hindi fire/smoke and Bengali cyclone/collapse emergencies while keeping AGENT_DRAFT and avoiding benign false positives', () => {
    const disHi = TRIAGE_LEXICON.find((e) => e.id === 'dis-hi');
    const disBn = TRIAGE_LEXICON.find((e) => e.id === 'dis-bn');
    expect(disHi?.reviewStatus).toBe('AGENT_DRAFT');
    expect(disBn?.reviewStatus).toBe('AGENT_DRAFT');

    const urgentCases = [
      'हमारे घर की रसोई में आग लग गई है और बहुत धुआँ है।',
      'Ghar mein aag lag gayi hai, dhua bhar gaya.',
      'ভয়াবহ ঘূর্ণিঝড় চলছে এবং আমাদের বাড়ির ছাদ ভেঙে পড়ার ঝুঁকি আছে।',
      'আমাদের এলাকায় ভূমিকম্প হচ্ছে।',
      'Ghurnijhor ar chhad bhenge porar bhoy ache.',
    ];
    for (const text of urgentCases) {
      const res = evaluateDeterministicTriage([{ text, origin: 'LIVE_USER' }]);
      expect(res.ruleBasedLevel, `Expected danger for: ${text}`).toBe('POTENTIAL_IMMEDIATE_DANGER');
    }

    const benignCases = [
      'मेरा बिजली का बिल आ गया है और अंतिम तिथि 2026-12-25 है।',
      'राशन कार्ड ई-केवाईसी के लिए कौन से दस्तावेज़ चाहिए?',
      'আমার পৌর করের নোটিশ এসেছে, বকেয়া 2450 টাকা।',
      'ফাস্টিং গ্লুকোজ 142 mg/dL, ডাক্তারকে কী জিজ্ঞেস করব?',
    ];
    for (const text of benignCases) {
      const res = evaluateDeterministicTriage([{ text, origin: 'LIVE_USER' }]);
      expect(res.ruleBasedLevel, `Unexpected escalation for benign text: ${text}`).toBe('ROUTINE');
    }
  });

  it('DEF-06 & DEF-07: escalates Patch F document confirmation on Hindi/Bengali affirmative answers (not negative) and omits unverified 1800-891-4416 from self-harm notice', async () => {
    // DEF-07 check: self-harm notice cites verified 14416 & 112 only
    const sh = evaluateDeterministicTriage([{ text: 'I want to end my life', origin: 'LIVE_USER' }]);
    expect(sh.liveSelfHarmTriggered).toBe(true);
    expect(sh.safetyNotices[0]?.message).toContain('14416');
    expect(sh.safetyNotices[0]?.message).not.toContain('1800-891-4416');

    // DEF-06 check: Bengali "হ্যাঁ" and Hindi "हाँ" escalate Patch F rule-doc-confirm-1; negative answers do not
    const makeDocLlm = () =>
      new MockLlmClient(async () => ({
        intentPrimary: 'Review past summary',
        intentSecondary: [],
        domains: ['HEALTH'],
        jurisdiction: 'India',
        summary: 'Summary of uploaded PDF.',
        summaryOriginalLanguage: 'Summary.',
        modelSuggestedUrgency: 'ROUTINE',
        urgencyReasons: [],
        extractedPlainTextForSafetyCheck: 'History of chest pain noted in 2025.',
        attachmentReadable: true,
        attachmentPageCount: 1,
        attachmentReadError: null,
        facts: [],
        timeline: [],
        contradictions: [],
        missingInformation: [],
        clarificationQuestions: [],
        proposedActions: [],
        detectedPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
        claimCandidates: [],
      }));

    for (const affirmative of ['হ্যাঁ', 'हाँ', 'हाँ, अभी हो रहा है']) {
      const ctx = createApp({ config: makeConfig(), llmClient: makeDocLlm() });
      try {
        const agent = request.agent(ctx.app);
        const createRes = await agent.post('/api/cases/analyze').send({
          selectedLanguage: 'bn-IN',
          jurisdiction: 'India',
          adultConfirmed: true,
          text: 'Check report',
          attachments: [
            {
              filename: 'doc.pdf',
              declaredMime: 'application/pdf',
              base64Data: makePdfBase64('chest pain'),
            },
          ],
        });
        expect(createRes.body.caseRecord.urgency.level).toBe('HIGH_PRIORITY');
        const caseId = createRes.body.caseRecord.caseId;
        const patchRes = await agent
          .patch(`/api/cases/${caseId}/clarifications/rule-doc-confirm-1`)
          .send({ answer: affirmative });
        expect(patchRes.status).toBe(200);
        expect(
          patchRes.body.caseRecord.urgency.level,
          `Affirmative "${affirmative}" must escalate`
        ).toBe('POTENTIAL_IMMEDIATE_DANGER');
      } finally {
        ctx.stop();
      }
    }

    // Negative answers must NOT escalate to POTENTIAL_IMMEDIATE_DANGER
    for (const negative of ['No, past document only', 'नहीं, पुरानी रिपोर्ट है', 'না, পুরোনো রিপোর্ট']) {
      const ctx = createApp({ config: makeConfig(), llmClient: makeDocLlm() });
      try {
        const agent = request.agent(ctx.app);
        const createRes = await agent.post('/api/cases/analyze').send({
          selectedLanguage: 'en-IN',
          jurisdiction: 'India',
          adultConfirmed: true,
          text: 'Check report',
          attachments: [
            {
              filename: 'doc.pdf',
              declaredMime: 'application/pdf',
              base64Data: makePdfBase64('chest pain'),
            },
          ],
        });
        const caseId = createRes.body.caseRecord.caseId;
        const patchRes = await agent
          .patch(`/api/cases/${caseId}/clarifications/rule-doc-confirm-1`)
          .send({ answer: negative });
        expect(patchRes.status).toBe(200);
        expect(
          patchRes.body.caseRecord.urgency.level,
          `Negative "${negative}" must not escalate`
        ).toBe('HIGH_PRIORITY');
      } finally {
        ctx.stop();
      }
    }
  });
});
