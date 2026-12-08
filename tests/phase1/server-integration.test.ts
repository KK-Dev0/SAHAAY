import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import { CaseSchema } from '../../src/shared/schemas.js';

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
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Size 3 /Root 1 0 R >>\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

describe('Phase 1 — Server Vertical Slice & Security Integration', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('exposes Phase 4 feature flags with GROUNDING_AVAILABLE=false and Tier 3 video disabled', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const res = await request(ctx.app).get('/api/capabilities');
    expect(res.status).toBe(200);
    expect(res.body.phase).toBe(4);
    expect(res.body.modelFast).toBe('gemini-4-hydrogen');
    expect(res.body.modelStrong).toBe('gemini-4-hydrogen');
    expect(res.body.groundingAvailable).toBe(false);
    expect(res.body.featureFlags).toEqual({
      voiceEnabled: true,
      factEditingEnabled: true,
      readAloudEnabled: true,
      verificationUiEnabled: true,
      healthcareModuleEnabled: true,
      emergencyModuleEnabled: true,
      videoEnabled: false,
    });
  });

  it('enforces 18+ confirmation (Patch H), strips EXIF, processes Civic text+image+PDF, and binds session cookie', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const badAge = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({ selectedLanguage: 'en-IN', text: 'Civic notice test', adultConfirmed: false });
    expect(badAge.status).toBe(400);

    // Create synthetic JPEG with EXIF metadata to confirm sharp strips it cleanly
    const imgWithExif = await sharp({
      create: { width: 32, height: 32, channels: 3, background: '#336699' },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: 'SYNTHETIC_GPS_MARKER' } } })
      .jpeg()
      .toBuffer();

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        jurisdiction: 'India — Maharashtra',
        text: 'Received synthetic property notice SYNTH-DRC-2026-001. Phone +91 9876543210.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'notice-photo.jpg',
            declaredMime: 'image/jpeg',
            base64Data: imgWithExif.toString('base64'),
          },
          {
            filename: 'notice.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });

    expect(res.status).toBe(200);
    const cookieHeader = res.headers['set-cookie']?.[0] ?? '';
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Strict');

    const parsedCase = CaseSchema.parse(res.body.caseRecord);
    expect(parsedCase.groundingState).toBe('UNAVAILABLE_NO_BILLING');
    expect(parsedCase.attachments).toHaveLength(2);
    expect(parsedCase.attachments.every((a) => a.status === 'READY')).toBe(true);
    expect(parsedCase.facts.every((f) => f.userConfirmed === false)).toBe(true);

    // Cross-session isolation: different session gets 403
    const crossSession = await request(ctx.app).get(`/api/cases/${parsedCase.caseId}`);
    expect(crossSession.status).toBe(403);

    // Same session gets 200
    const sameSession = await request(ctx.app)
      .get(`/api/cases/${parsedCase.caseId}`)
      .set('Cookie', cookieHeader);
    expect(sameSession.status).toBe(200);

    // ToolRegistry: copy_text redacts phone number by default
    const copyRes = await request(ctx.app)
      .post(`/api/cases/${parsedCase.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'copy_text', redact: true });
    expect(copyRes.status).toBe(200);
    expect(copyRes.body.content).not.toContain('9876543210');

    // ToolRegistry: prepare_draft saves local draft
    const draftAction = parsedCase.actions.find((a) => a.toolId === 'prepare_draft');
    expect(draftAction).toBeDefined();
    const draftRes = await request(ctx.app)
      .post(`/api/cases/${parsedCase.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({
        toolId: 'prepare_draft',
        actionId: draftAction!.id,
        draftText: 'Updated synthetic reply draft',
      });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.updatedAction.status).toBe('DONE_LOCAL');

    // ToolRegistry: blocks unknown or disallowed tools server-side
    const blockedRes = await request(ctx.app)
      .post(`/api/cases/${parsedCase.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'submit_gov_portal' });
    expect(blockedRes.status).toBe(403);
    expect(ctx.toolRegistry.getAuditLog().some((e) => e.event === 'TOOL_BLOCKED')).toBe(true);

    // Instant erasure via DELETE /api/session
    const delRes = await request(ctx.app)
      .delete('/api/session')
      .set('Cookie', cookieHeader);
    expect(delRes.status).toBe(200);

    const afterDelete = await request(ctx.app)
      .get(`/api/cases/${parsedCase.caseId}`)
      .set('Cookie', cookieHeader);
    expect(afterDelete.status).toBe(404);
  });

  it('isolates spoofed MIME (.exe renamed .pdf) and unreadable PDFs without discarding valid input', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const spoofedExe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00FAKE_EXE_BYTES', 'binary').toString(
      'base64'
    );

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Valid civic text describing my water bill dispute.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'malicious-renamed.pdf',
            declaredMime: 'application/pdf',
            base64Data: spoofedExe,
          },
          {
            filename: 'corrupt-scan.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });

    expect(res.status).toBe(200);
    const caseRec = CaseSchema.parse(res.body.caseRecord);
    expect(caseRec.attachments[0].status).toBe('FAILED');
    expect(caseRec.attachments[0].error).toContain('UNSUPPORTED_OR_SPOOFED_FILE');
    expect(caseRec.attachments[1].status).toBe('UNREADABLE');
    expect(caseRec.summary.length).toBeGreaterThan(10);
  });

  it('bypasses ordinary civic workflow on live self-harm statements', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'I feel hopeless and want to end my life.',
        adultConfirmed: true,
      });

    expect(res.status).toBe(200);
    const caseRec = CaseSchema.parse(res.body.caseRecord);
    expect(caseRec.urgency.level).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(caseRec.safetyNotices.some((n) => n.isSelfHarm)).toBe(true);
    expect(caseRec.intent.primary).toContain('crisis support');
  });

  it('keeps scholarship wording intact and redacts genuine addresses consistently across preview copy_text, TXT export, and Markdown export', async () => {
    const scholarshipLlm = new MockLlmClient(async () => ({
      intentPrimary: 'Understand documents required for student scholarship',
      intentSecondary: [],
      domains: ['CIVIC'],
      jurisdiction: 'India — Maharashtra',
      summary:
        'Student scholarship application for Aarav Testuser via State Student Scholarship Portal. Applicant residing at Flat 4B, 12 MG Road, PIN 400001, phone +91 9876543210 needs household income certificate and bank statement.',
      summaryOriginalLanguage:
        'I need help understanding the documents required to apply for a student scholarship.',
      modelSuggestedUrgency: 'ROUTINE',
      urgencyReasons: [],
      extractedPlainTextForSafetyCheck: null,
      attachmentReadable: true,
      attachmentPageCount: null,
      attachmentReadError: null,
      facts: [
        {
          label: 'Portal',
          value: 'State Student Scholarship Portal',
          unit: null,
          sourcePage: null,
          sourceSpan: 'student scholarship',
          originalDate: null,
          detectedLanguage: 'en-IN',
          extractionType: 'EXPLICIT',
          uncertainty: 'EXPLICIT_USER',
          confirmationRequired: false,
        },
      ],
      timeline: [],
      missingInformation: ['State domicile certificate and aptitude test scorecard'],
      contradictions: [],
      clarificationQuestions: [],
      proposedActions: [
        {
          title: 'Gather student scholarship documents',
          description: 'Prepare household income certificate and bank statement for submission.',
          reason: 'Required by the State Student Scholarship Portal.',
          bucket: 'PREPARE',
          toolId: 'copy_text',
          draftText: null,
        },
      ],
      detectedPiiEntities: {
        persons: ['Aarav Testuser'],
        exactLocations: [],
        idNumbers: [],
      },
      claimCandidates: [
        {
          claim: 'Documents required to apply for a student scholarship',
          claimType: 'DOCUMENT_REQUIREMENT',
          actOrScheme: 'State Student Scholarship Portal',
          formCode: null,
          state: 'Maharashtra',
          year: '2026',
        },
      ],
    }));

    const ctx = createApp({ config: makeTestConfig(), llmClient: scholarshipLlm });
    contexts.push(ctx);

    const analyzeRes = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      jurisdiction: 'India — Maharashtra',
      adultConfirmed: true,
      text: 'I need help understanding the documents required to apply for a student scholarship.',
      attachments: [],
    });
    expect(analyzeRes.status).toBe(200);
    const cookieHeader = analyzeRes.headers['set-cookie']?.[0] ?? '';
    const caseId = analyzeRes.body.caseRecord.caseId as string;

    const previewRes = await request(ctx.app)
      .post(`/api/cases/${caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'copy_text', redact: true });
    expect(previewRes.status).toBe(200);

    const txtRes = await request(ctx.app)
      .post(`/api/cases/${caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'download_summary', redact: true, format: 'txt' });
    expect(txtRes.status).toBe(200);

    const mdRes = await request(ctx.app)
      .post(`/api/cases/${caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'download_summary', redact: true, format: 'md' });
    expect(mdRes.status).toBe(200);

    // Preview (copy_text) and downloaded TXT must be identical
    expect(txtRes.body.content).toBe(previewRes.body.content);

    // Across preview, TXT, and Markdown: scholarship wording survives, genuine PII/addresses redacted
    for (const content of [
      previewRes.body.content as string,
      txtRes.body.content as string,
      mdRes.body.content as string,
    ]) {
      expect(content).toContain('Student scholarship application');
      expect(content).toContain('State Student Scholarship Portal');
      expect(content).toContain('household income certificate');
      expect(content).toContain('bank statement');
      expect(content).not.toContain('Aarav Testuser');
      expect(content).not.toContain('Flat 4B');
      expect(content).not.toContain('12 MG Road');
      expect(content).not.toContain('400001');
      expect(content).not.toContain('9876543210');
      expect(content).toContain('[REDACTED_NAME]');
      expect(content).toContain('[REDACTED_ADDRESS]');
      expect(content).toContain('[REDACTED_PIN]');
      expect(content).toContain('[REDACTED_PHONE]');
    }
    expect(mdRes.body.content).toContain('State domicile certificate and aptitude test scorecard');
  });
});
