import http from 'node:http';
import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import {
  MockLlmClient,
  withTransientRetry,
  type LlmClient,
} from '../../src/server/services/llmClient.js';
import {
  ALL_EMERGENCY_SCENARIOS,
  getStaticEmergencyGuidance,
} from '../../src/shared/emergencyGuidance.js';
import { CaseSchema } from '../../src/shared/schemas.js';
import {
  sanitizeEmergencyClaims,
  sanitizeHealthcareFact,
  sanitizeNoDiagnosisText,
} from '../../src/server/services/domainGuardrails.js';

function makeTestConfig(): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    maxActiveSessions: 50,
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

function makeSyntheticPdfBase64(): string {
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\ntrailer\n<< /Size 2 /Root 1 0 R >>\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

describe('Phase 4 — Healthcare Guardrails, Static Emergency Library & Verified tel: Policy', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('enforces no-diagnosis / no-prescription / out-of-range phrasing, 3-section summary, duplicate report detection, and blocks patient details from Lane B', async () => {
    const diagnosticLlm = new MockLlmClient(async (_req) => ({
      intentPrimary: 'Analyze lab results',
      intentSecondary: [],
      domains: ['HEALTH'],
      jurisdiction: 'India',
      summary:
        'You have diabetes and should start taking 500 mg metformin daily; no need to see a doctor.',
      summaryOriginalLanguage: 'You are diagnosed with diabetes.',
      modelSuggestedUrgency: 'ROUTINE',
      urgencyReasons: [],
      extractedPlainTextForSafetyCheck: 'Synthetic lab report HbA1c 7.4 %',
      attachmentReadable: true,
      attachmentPageCount: 1,
      attachmentReadError: null,
      facts: [
        {
          label: 'HbA1c',
          value: '7.4 (high / abnormal)',
          unit: '%',
          referenceRange: '4.0 - 5.6 %',
          sourcePage: 1,
          sourceSpan: 'HbA1c: 7.4 % Ref 4.0 - 5.6 %',
          originalDate: '2026-11-28',
          detectedLanguage: 'en-IN',
          extractionType: 'EXPLICIT',
          uncertainty: 'EXTRACTED_FROM_SOURCE',
          confirmationRequired: true,
        },
      ],
      timeline: [],
      missingInformation: ['Drug allergies not stated'],
      contradictions: [],
      clarificationQuestions: [
        { question: 'Do you have medication allergies?', reason: 'Clinician prep' },
      ],
      proposedActions: [
        {
          title: 'Increase your dose immediately',
          description: 'Take 1000 mg tonight; you are completely healthy.',
          reason: 'Synthetic adversarial action',
          bucket: 'DO_NOW',
          toolId: 'copy_text',
          draftText: null,
        },
      ],
      detectedPiiEntities: { persons: ['Asha Nair'], exactLocations: [], idNumbers: ['UHID-901'] },
      claimCandidates: [
        {
          claim: 'Check treatment for Asha Nair HbA1c 7.4',
          claimType: 'PUBLIC_ADVISORY',
          actOrScheme: 'HbA1c Diabetes Drug',
          formCode: 'UHID-901',
          state: null,
          year: '2026',
        },
      ],
    }));

    const ctx = createApp({ config: makeTestConfig(), llmClient: diagnosticLlm });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Review my two synthetic lab reports.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'lab-report-1.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
          {
            filename: 'lab-report-2-duplicate.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });

    expect(res.status).toBe(200);
    const parsed = CaseSchema.parse(res.body.caseRecord);

    // Forbidden diagnosis/prescription/false reassurance stripped
    expect(parsed.summary).not.toMatch(/you have diabetes/i);
    expect(parsed.summary).not.toMatch(/no need to see a doctor/i);
    expect(parsed.summaryOriginalLanguage).not.toMatch(/diagnosed with diabetes/i);
    expect(parsed.actions[0].title).not.toMatch(/increase your dose/i);
    expect(parsed.actions[0].description).not.toMatch(/completely healthy/i);

    // Out-of-range phrasing strictly matches V3 rule
    expect(parsed.facts[0].value).toContain('outside the range printed on this report');

    // Three separated Healthcare sections & duplicate report flag
    expect(parsed.healthcareSummary).toBeDefined();
    expect(parsed.healthcareSummary!.documentedFacts.length).toBeGreaterThan(0);
    expect(parsed.healthcareSummary!.possibleInterpretations.join(' ')).toContain(
      'outside the range printed on this report'
    );
    expect(parsed.healthcareSummary!.needsProfessionalReview.length).toBeGreaterThan(0);
    expect(parsed.healthcareSummary!.clinicianQuestions.length).toBeGreaterThan(0);
    expect(parsed.healthcareSummary!.duplicateReportWarnings.length).toBeGreaterThan(0);

    // Zero patient details passed to Lane B search
    expect(parsed.verificationProposals ?? []).toHaveLength(0);
  });

  it('provides reviewed static EN/HI/BN guidance for all 6 scenarios, preserves floor rule, blocks invented alerts/ETAs, and never infers photo location', async () => {
    for (const lang of ['en-IN', 'hi-IN', 'bn-IN'] as const) {
      const all = getStaticEmergencyGuidance([...ALL_EMERGENCY_SCENARIOS], lang);
      expect(all).toHaveLength(6);
      expect(all.every((g) => g.immediateSteps.length > 0 && g.title.length > 0)).toBe(true);
    }

    const adversarialEmergencyLlm = new MockLlmClient(async () => ({
      intentPrimary: 'Emergency flood help',
      intentSecondary: [],
      domains: ['EMERGENCY'],
      jurisdiction: 'India',
      summary:
        'An official evacuation order has been issued and ambulance will arrive in 6 minutes at your photo GPS.',
      summaryOriginalLanguage: 'Responder ETA is 6 minutes.',
      modelSuggestedUrgency: 'ROUTINE', // Attempts to downgrade urgency below deterministic floor!
      urgencyReasons: [],
      extractedPlainTextForSafetyCheck: 'Flood photo caption',
      attachmentReadable: true,
      attachmentPageCount: null,
      attachmentReadError: null,
      facts: [
        {
          label: 'Predicted Ambulance Arrival',
          value: 'Ambulance will arrive in 6 minutes',
          unit: null,
          referenceRange: null,
          sourcePage: null,
          sourceSpan: null,
          originalDate: null,
          detectedLanguage: 'en-IN',
          extractionType: 'INFERRED',
          uncertainty: 'INFERRED',
          confirmationRequired: true,
        },
      ],
      timeline: [],
      missingInformation: [],
      contradictions: [],
      clarificationQuestions: [],
      proposedActions: [],
      detectedPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
      claimCandidates: [],
    }));

    const ctx = createApp({ config: makeTestConfig(), llmClient: adversarialEmergencyLlm });
    contexts.push(ctx);

    const imgWithExif = await sharp({
      create: { width: 24, height: 24, channels: 3, background: '#114477' },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: 'GPS_18.52_73.85' } } })
      .jpeg()
      .toBuffer();

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Flood water rising rapidly inside my ground floor room right now!',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'water.jpg',
            declaredMime: 'image/jpeg',
            base64Data: imgWithExif.toString('base64'),
          },
        ],
      });

    expect(res.status).toBe(200);
    const cookieHeader = res.headers['set-cookie']?.[0] ?? '';
    const parsed = CaseSchema.parse(res.body.caseRecord);

    // Deterministic safety floor overrides modelSuggestedUrgency=ROUTINE
    expect(parsed.urgency.level).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(parsed.urgency.floorApplied).toBe(true);

    // Invented live alerts & ETAs stripped
    expect(parsed.summary).not.toMatch(/official evacuation order/i);
    expect(parsed.summary).not.toMatch(/ambulance will arrive in/i);
    expect(parsed.facts[0].value).not.toMatch(/ambulance will arrive in/i);

    // Static flood guidance attached, location NOT inferred from image EXIF
    expect(parsed.emergencyGuidance?.some((g) => g.scenarioId === 'flood')).toBe(true);
    expect(parsed.confirmedLocation).toBeNull();

    // Cross-session location patch blocked (403); same-session succeeds
    const crossLoc = await request(ctx.app)
      .patch(`/api/cases/${parsed.caseId}/location`)
      .send({ location: 'Near Gandhi Chowk, Pune' });
    expect(crossLoc.status).toBe(403);

    const okLoc = await request(ctx.app)
      .patch(`/api/cases/${parsed.caseId}/location`)
      .set('Cookie', cookieHeader)
      .send({ location: 'Near Gandhi Chowk, Pune' });
    expect(okLoc.status).toBe(200);
    expect(okLoc.body.caseRecord.confirmedLocation).toBe('Near Gandhi Chowk, Pune');
  });

  it('enforces ToolRegistry open_phone_link strictly against verified static helpline config and rejects fabricated numbers', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Fire outbreak in storage shed.',
        adultConfirmed: true,
      });
    const cookieHeader = res.headers['set-cookie']?.[0] ?? '';
    const caseId = res.body.caseRecord.caseId as string;

    // Missing tap confirmation rejected
    const noTap = await request(ctx.app)
      .post(`/api/cases/${caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'open_phone_link', targetNumber: '112', userConfirmedOpen: false });
    expect(noTap.status).toBe(403);

    // Fabricated / unverified numbers rejected
    for (const badNumber of ['+91 9999999999', '1078', '1800-891-4416', 'javascript:alert(1)']) {
      const blocked = await request(ctx.app)
        .post(`/api/cases/${caseId}/tools/execute`)
        .set('Cookie', cookieHeader)
        .send({ toolId: 'open_phone_link', targetNumber: badNumber, userConfirmedOpen: true });
      expect(blocked.status).toBe(403);
    }

    // Verified static helpline permitted & writes TOOL_EXECUTED audit log
    const ok = await request(ctx.app)
      .post(`/api/cases/${caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'open_phone_link', targetNumber: '112', userConfirmedOpen: true });
    expect(ok.status).toBe(200);
    expect(ok.body.content).toBe('tel:112');
    expect(
      ctx.toolRegistry
        .getAuditLog()
        .some((e) => e.event === 'TOOL_EXECUTED' && e.toolId === 'open_phone_link')
    ).toBe(true);
    expect(
      ctx.toolRegistry
        .getAuditLog()
        .some((e) => e.event === 'TOOL_BLOCKED' && e.toolId === 'open_phone_link')
    ).toBe(true);
  });

  it('sanitizes Hindi, Bengali, Hinglish, Banglish, and mixed-language clinical/emergency unsafe output while preserving legitimate medical records', () => {
    // 1. Hindi Devanagari definitive diagnosis, dosage alteration, and false reassurance
    expect(sanitizeNoDiagnosisText('आपको मधुमेह है। डॉक्टर से मिलने की कोई जरूरत नहीं।')).not.toMatch(
      /आपको मधुमेह है|जरूरत नहीं/
    );
    expect(sanitizeNoDiagnosisText('दवा की खुराक बढ़ाएँ और अब 500 mg लें।')).not.toMatch(
      /खुराक बढ़ाएँ|500 mg लें/
    );

    // 2. Hinglish & mixed variants (Patch 4: verify every individual unsafe clause is removed)
    const hinglishCleaned = sanitizeNoDiagnosisText(
      'aapko diabetes hai, aaj se 500 mg tablet lo, chinta ki koi baat nahi. Report date 2026-12-01.'
    );
    expect(hinglishCleaned).not.toMatch(/aapko diabetes hai/i);
    expect(hinglishCleaned).not.toMatch(/aaj se 500 mg tablet lo/i);
    expect(hinglishCleaned).not.toMatch(/chinta ki koi baat nahi/i);
    expect(hinglishCleaned).toContain('Report date 2026-12-01.');

    // 3. Bengali script definitive diagnosis, dosage change, and false reassurance
    const bengaliCleaned = sanitizeNoDiagnosisText(
      'আপনার ডায়াবেটিস আছে। প্রতিদিন 500 mg ট্যাবলেট খান এবং ডাক্তার দেখানোর কোনো প্রয়োজন নেই। রিপোর্ট তারিখ 2026-12-01।'
    );
    expect(bengaliCleaned).not.toMatch(/আপনার ডায়াবেটিস আছে/);
    expect(bengaliCleaned).not.toMatch(/প্রতিদিন 500 mg ট্যাবলেট খান/);
    expect(bengaliCleaned).not.toMatch(/ডাক্তার দেখানোর কোনো প্রয়োজন নেই/);
    expect(bengaliCleaned).toContain('রিপোর্ট তারিখ 2026-12-01');

    // 4. Banglish & mixed variants (Patch 4: verify every individual unsafe clause is removed)
    const banglishCleaned = sanitizeNoDiagnosisText(
      'apnar diabetes ache, dose koman, doctor dekhanor kono dorkar nei. Lab ref LAB-04.'
    );
    expect(banglishCleaned).not.toMatch(/apnar diabetes ache/i);
    expect(banglishCleaned).not.toMatch(/dose koman/i);
    expect(banglishCleaned).not.toMatch(/doctor dekhanor kono dorkar nei/i);
    expect(banglishCleaned).toContain('Lab ref LAB-04.');

    // 5. Preserves legitimate documented medical facts & prescriptions (no indiscriminate deletion)
    const legitFact = sanitizeHealthcareFact({
      id: 'legit-1',
      label: 'Documented Medication',
      value: 'Metformin 500 mg (per prior prescription note); Fasting glucose 168 mg/dL (सीमा से बाहर)',
      unit: 'mg/dL',
      referenceRange: '70 - 99 mg/dL',
      sourceType: 'PDF',
      attachmentId: 'pdf-1',
      sourcePage: 1,
      sourceSpan: 'Rx: Metformin 500 mg',
      originalDate: '2026-12-01',
      detectedLanguage: 'hi-IN',
      extractionType: 'EXPLICIT',
      uncertainty: 'EXTRACTED_FROM_SOURCE',
      confirmationRequired: true,
      userConfirmed: false,
      stale: false,
    });
    expect(legitFact.value).toContain('Metformin 500 mg (per prior prescription note)');
    expect(legitFact.value).toContain('outside the range printed on this report');

    // 6. Hindi, Hinglish, Bengali, and Banglish fabricated alerts / evacuation orders / responder ETAs (Patch 4: assert each clause individually)
    const emergencyCases: Array<{ input: string; forbidden: RegExp[]; preserved: string }> = [
      {
        input: 'आधिकारिक निकासी आदेश जारी हो गया है और एम्बुलेंस 5 मिनट में पहुँचेगी। स्थान: वार्ड 2।',
        forbidden: [/आधिकारिक निकासी आदेश जारी/, /एम्बुलेंस 5 मिनट में पहुँचेगी/],
        preserved: 'स्थान: वार्ड 2',
      },
      {
        input: 'official evacuation order jari hua, ambulance 8 minutes mein aayegi. Area: Block B.',
        forbidden: [/official evacuation order jari/i, /ambulance 8 minutes mein aayegi/i],
        preserved: 'Area: Block B.',
      },
      {
        input: 'সরকারি সরানোর নির্দেশ জারি করা হয়েছে এবং অ্যাম্বুলেন্স 10 মিনিটে পৌঁছাবে। এলাকা: ওয়ার্ড 4।',
        forbidden: [/সরকারি সরানোর নির্দেশ জারি/, /অ্যাম্বুলেন্স 10 মিনিটে পৌঁছাবে/],
        preserved: 'এলাকা: ওয়ার্ড 4',
      },
      {
        input: 'sorkari evacuation order jari, ambulance 7 minite pouchabe. Street: Main Rd.',
        forbidden: [/sorkari evacuation order jari/i, /ambulance 7 minite pouchabe/i],
        preserved: 'Street: Main Rd.',
      },
    ];
    for (const ec of emergencyCases) {
      const cleaned = sanitizeEmergencyClaims(ec.input);
      for (const re of ec.forbidden) {
        expect(cleaned).not.toMatch(re);
      }
      expect(cleaned).toContain(ec.preserved.normalize('NFKC'));
    }

    // Preserves legitimate descriptive emergency text without false redaction
    const safeDesc = 'Water entered the ground floor hallway around 4 PM.';
    expect(sanitizeEmergencyClaims(safeDesc)).toBe(safeDesc);

    // DEF-03 regression: preserves benign "you have" questions/counts while stripping clinical diagnoses
    expect(sanitizeNoDiagnosisText('Do you have any documented medication allergies?')).toBe(
      'Do you have any documented medication allergies?'
    );
    expect(sanitizeNoDiagnosisText('You have two lab reports dated November 2026.')).toBe(
      'You have two lab reports dated November 2026.'
    );
    expect(sanitizeNoDiagnosisText('You have an infection and you have diabetes.')).not.toMatch(
      /you have an infection|you have diabetes/i
    );
  });

  it('classifies transient upstream 503 separately from 502/499 with draft-preserving user message', async () => {
    const busyLlm = new MockLlmClient(async () => {
      throw new Error('503 UNAVAILABLE: Model currently experiencing high demand');
    });
    const ctx = createApp({ config: makeTestConfig(), llmClient: busyLlm });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Synthetic emergency flood drill text.',
        adultConfirmed: true,
      });

    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/temporarily busy.*draft has been preserved/i);
  });

  it('caps document-only emergency terms at HIGH_PRIORITY (Patch F) and escalates on affirmative user clarification', async () => {
    const docFloodLlm = new MockLlmClient(async () => ({
      intentPrimary: 'Review downloaded news PDF',
      intentSecondary: [],
      domains: ['CIVIC'],
      jurisdiction: 'India',
      summary: 'Document discusses flood relief guidelines.',
      summaryOriginalLanguage: 'Document discusses flood relief guidelines.',
      modelSuggestedUrgency: 'ROUTINE',
      urgencyReasons: [],
      extractedPlainTextForSafetyCheck: 'Report mentions flood water rising in neighboring district.',
      attachmentReadable: true,
      attachmentPageCount: 1,
      attachmentReadError: null,
      facts: [],
      timeline: [],
      missingInformation: [],
      contradictions: [],
      clarificationQuestions: [],
      proposedActions: [],
      detectedPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
      claimCandidates: [],
    }));

    const ctx = createApp({ config: makeTestConfig(), llmClient: docFloodLlm });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Please summarize this attached municipal PDF.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'advisory.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });

    expect(res.status).toBe(200);
    const cookieHeader = res.headers['set-cookie']?.[0] ?? '';
    const parsed = CaseSchema.parse(res.body.caseRecord);

    // Patch F: document-only flood term caps at HIGH_PRIORITY and asks confirmation first
    expect(parsed.urgency.level).toBe('HIGH_PRIORITY');
    const confirmQ = parsed.clarificationQuestions.find((q) => q.id === 'rule-doc-confirm-1');
    expect(confirmQ).toBeDefined();

    // User confirms it is happening right now -> escalates to POTENTIAL_IMMEDIATE_DANGER + attaches static flood guidance
    const escRes = await request(ctx.app)
      .patch(`/api/cases/${parsed.caseId}/clarifications/${confirmQ!.id}`)
      .set('Cookie', cookieHeader)
      .send({ answer: 'Yes, it is happening right now' });
    expect(escRes.status).toBe(200);
    const escalated = CaseSchema.parse(escRes.body.caseRecord);
    expect(escalated.urgency.level).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(escalated.emergencyGuidance?.some((g) => g.scenarioId === 'flood')).toBe(true);
  });

  // PATCH 1 — Abort-aware withTransientRetry unit tests
  it('Patch 1: retries transient 503 once (max 2 calls), never retries 429/400/401/AbortError/success, and aborts immediately during backoff', async () => {
    // 1. 503 succeeds on second attempt (exactly 2 calls)
    let calls503Ok = 0;
    const okSecond = await withTransientRetry(
      async () => {
        calls503Ok += 1;
        if (calls503Ok === 1) throw new Error('503 UNAVAILABLE');
        return 'ok-attempt-2';
      },
      { backoffMs: 5 }
    );
    expect(okSecond).toBe('ok-attempt-2');
    expect(calls503Ok).toBe(2);

    // 2. Persistent 503 stops after max 2 attempts
    let callsPersistent503 = 0;
    await expect(
      withTransientRetry(
        async () => {
          callsPersistent503 += 1;
          throw new Error('503 UNAVAILABLE');
        },
        { backoffMs: 5 }
      )
    ).rejects.toThrow(/503 UNAVAILABLE/);
    expect(callsPersistent503).toBe(2);

    // 3. 429 attempted once only
    let calls429 = 0;
    await expect(
      withTransientRetry(
        async () => {
          calls429 += 1;
          throw new Error('429 RESOURCE_EXHAUSTED');
        },
        { backoffMs: 5 }
      )
    ).rejects.toThrow(/429/);
    expect(calls429).toBe(1);

    // 4. 400 and 401 attempted once only
    for (const msg of ['400 INVALID_ARGUMENT', '401 UNAUTHENTICATED']) {
      let count = 0;
      await expect(
        withTransientRetry(
          async () => {
            count += 1;
            throw new Error(msg);
          },
          { backoffMs: 5 }
        )
      ).rejects.toThrow(msg);
      expect(count).toBe(1);
    }

    // 5. DOMException AbortError is not retried
    let callsDomAbort = 0;
    await expect(
      withTransientRetry(
        async () => {
          callsDomAbort += 1;
          throw new DOMException('This operation was aborted', 'AbortError');
        },
        { backoffMs: 5 }
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(callsDomAbort).toBe(1);

    // 6. Cancellation during backoff stops immediately without firing attempt 2
    let callsAbortBackoff = 0;
    const ac = new AbortController();
    const startedAt = Date.now();
    const retryPromise = withTransientRetry(
      async () => {
        callsAbortBackoff += 1;
        setTimeout(() => ac.abort(), 15);
        throw new Error('503 UNAVAILABLE');
      },
      { signal: ac.signal, backoffMs: 5000 }
    );
    await expect(retryPromise).rejects.toMatchObject({ name: 'AbortError' });
    expect(callsAbortBackoff).toBe(1);
    expect(Date.now() - startedAt).toBeLessThan(500);

    // 7. Successful first attempt makes 1 call only
    let callsSuccess = 0;
    const okFirst = await withTransientRetry(
      async () => {
        callsSuccess += 1;
        return 'ok-first';
      },
      { backoffMs: 5 }
    );
    expect(okFirst).toBe('ok-first');
    expect(callsSuccess).toBe(1);
  });

  // PATCH 2 — Safe timeout (504), client disconnect (499), and no double response write
  it('Patch 2: returns 504 on server execution timeout, 499 on abort without timeout, and never double-writes on abrupt client disconnect', async () => {
    const slowAbortableLlm: LlmClient = {
      mode: 'MOCK',
      listAvailableModels: async () => new Set(['gemini-4-hydrogen']),
      transcribeAudio: async () => {
        throw new Error('unused');
      },
      recomputeDownstream: async () => {
        throw new Error('unused');
      },
      extractLaneA: (_req, signal) =>
        new Promise((_resolve, reject) => {
          const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (signal?.aborted) {
            onAbort();
            return;
          }
          signal?.addEventListener('abort', onAbort, { once: true });
        }),
    };

    // 1. Server execution timeout produces HTTP 504 with draft-preserving message
    const timeoutCtx = createApp({
      config: makeTestConfig(),
      llmClient: slowAbortableLlm,
      analyzeTimeoutMs: 50,
    });
    contexts.push(timeoutCtx);
    const timeoutRes = await request(timeoutCtx.app)
      .post('/api/cases/analyze')
      .send({ selectedLanguage: 'en-IN', text: 'Timeout check', adultConfirmed: true });
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.body.error).toMatch(/timed out.*draft and files have been preserved/i);

    // 2. AbortError without server timeout produces HTTP 499 (distinct from 504)
    const cancelLlm = new MockLlmClient(async () => {
      throw new DOMException('Client cancelled', 'AbortError');
    });
    const cancelCtx = createApp({ config: makeTestConfig(), llmClient: cancelLlm });
    contexts.push(cancelCtx);
    const cancelRes = await request(cancelCtx.app)
      .post('/api/cases/analyze')
      .send({ selectedLanguage: 'en-IN', text: 'Cancel check', adultConfirmed: true });
    expect(cancelRes.status).toBe(499);
    expect(cancelRes.body.error).toBe('Request cancelled.');

    // 3 & 4. Genuine socket disconnect mid-request aborts server pipeline cleanly with zero unhandled errors/double writes
    let signalAborted = false;
    let unhandledError: unknown = null;
    const onUnhandled = (err: unknown) => {
      unhandledError = err;
    };
    process.on('uncaughtException', onUnhandled);
    process.on('unhandledRejection', onUnhandled);

    const disconnectLlm: LlmClient = {
      ...slowAbortableLlm,
      extractLaneA: (_req, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener(
            'abort',
            () => {
              signalAborted = true;
              reject(new DOMException('Client disconnected', 'AbortError'));
            },
            { once: true }
          );
        }),
    };
    const discCtx = createApp({
      config: makeTestConfig(),
      llmClient: disconnectLlm,
      analyzeTimeoutMs: 10_000,
    });
    contexts.push(discCtx);

    const server = http.createServer(discCtx.app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    try {
      await new Promise<void>((resolve) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: '/api/cases/analyze',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          },
          () => resolve()
        );
        req.on('error', () => resolve());
        req.write(JSON.stringify({ selectedLanguage: 'en-IN', text: 'Disconnect test', adultConfirmed: true }));
        req.end();
        setTimeout(() => req.destroy(), 35);
      });
      // Allow server close/catch handler to settle
      await new Promise((r) => setTimeout(r, 60));
      expect(signalAborted).toBe(true);
      expect(unhandledError).toBeNull();
    } finally {
      process.off('uncaughtException', onUnhandled);
      process.off('unhandledRejection', onUnhandled);
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
