import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import { detectMagicMime, sanitizeAttachment } from '../../src/server/services/mediaHygiene.js';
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

function makeSyntheticWebmBase64(): string {
  // Valid EBML header magic bytes (1A 45 DF A3)
  return Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x00, 0x00]).toString(
    'base64'
  );
}

function makeSyntheticMp4Buffer(): Buffer {
  // ISO BMFF ftyp box header
  const buf = Buffer.alloc(24);
  buf.writeUInt32BE(24, 0);
  buf.write('ftyp', 4, 'ascii');
  buf.write('mp42', 8, 'ascii');
  return buf;
}

function makeSyntheticPdfBase64(): string {
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\ntrailer\n<< /Size 2 /Root 1 0 R >>\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

describe('Phase 2 — Voice, Mixed Multimodal Journey & Incremental DAG', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('validates audio magic bytes (WebM, MP4, WAV, OGG, MP3) and rejects spoofed audio', async () => {
    expect(detectMagicMime(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01]))).toBe('audio/webm');
    expect(detectMagicMime(makeSyntheticMp4Buffer())).toBe('audio/mp4');
    expect(detectMagicMime(Buffer.from('OggS\x00\x02\x00\x00', 'binary'))).toBe('audio/ogg');
    expect(detectMagicMime(Buffer.from('ID3\x04\x00\x00', 'binary'))).toBe('audio/mpeg');

    const spoofedExe = Buffer.from('MZ\x90\x00FAKE_EXE_AUDIO', 'binary');
    await expect(
      sanitizeAttachment(spoofedExe, 'audio/webm;codecs=opus', {
        maxImageBytes: 10 * 1024 * 1024,
        maxPdfBytes: 20 * 1024 * 1024,
        maxAudioBytes: 15 * 1024 * 1024,
        maxBase64RequestBytes: 18 * 1024 * 1024,
      })
    ).rejects.toThrow(/UNSUPPORTED_OR_SPOOFED_FILE/);

    const validWebm = await sanitizeAttachment(
      Buffer.from(makeSyntheticWebmBase64(), 'base64'),
      'audio/webm;codecs=opus',
      {
        maxImageBytes: 10 * 1024 * 1024,
        maxPdfBytes: 20 * 1024 * 1024,
        maxAudioBytes: 15 * 1024 * 1024,
        maxBase64RequestBytes: 18 * 1024 * 1024,
      }
    );
    expect(validWebm.kind).toBe('VOICE');
    expect(validWebm.geminiMime).toBe('audio/webm;codecs=opus');
  });

  it('completes a mixed voice + image + PDF journey with provenance and voice transcripts', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const imgBuf = await sharp({
      create: { width: 24, height: 24, channels: 3, background: '#225588' },
    })
      .png()
      .toBuffer();

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Voice note explains the notice photo and PDF.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'voice-note.webm',
            declaredMime: 'audio/webm;codecs=opus',
            base64Data: makeSyntheticWebmBase64(),
          },
          {
            filename: 'notice-photo.png',
            declaredMime: 'image/png',
            base64Data: imgBuf.toString('base64'),
          },
          {
            filename: 'notice-scan.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });

    expect(res.status).toBe(200);
    const parsed = CaseSchema.parse(res.body.caseRecord);
    expect(parsed.attachments).toHaveLength(3);
    expect(parsed.attachments.every((a) => a.status === 'READY')).toBe(true);
    expect(parsed.voiceTranscripts).toHaveLength(1);
    expect(parsed.voiceTranscripts[0].originalTranscript).toContain('[unclear]');
    expect(parsed.voiceTranscripts[0].englishSummary.length).toBeGreaterThan(10);
    expect(parsed.facts.some((f) => f.sourceType === 'VOICE')).toBe(true);
    expect(parsed.facts.some((f) => f.sourceType === 'IMAGE')).toBe(true);
    expect(parsed.facts.some((f) => f.sourceType === 'PDF')).toBe(true);
  });

  it('isolates partial failures in mixed voice + image + PDF without losing valid items', async () => {
    const ctx = createApp({ config: makeTestConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const imgBuf = await sharp({
      create: { width: 24, height: 24, channels: 3, background: '#114422' },
    })
      .jpeg()
      .toBuffer();

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Mixed attachments test.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'corrupt-voice.webm',
            declaredMime: 'audio/webm',
            base64Data: makeSyntheticWebmBase64(),
          },
          {
            filename: 'corrupt-scan.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
          {
            filename: 'valid-photo.jpg',
            declaredMime: 'image/jpeg',
            base64Data: imgBuf.toString('base64'),
          },
        ],
      });

    expect(res.status).toBe(200);
    const parsed = CaseSchema.parse(res.body.caseRecord);
    expect(parsed.attachments[0].status).toBe('UNREADABLE');
    expect(parsed.attachments[1].status).toBe('UNREADABLE');
    expect(parsed.attachments[2].status).toBe('READY');
    expect(parsed.facts.some((f) => f.sourceType === 'IMAGE')).toBe(true);
  });

  it('runs server-side deterministic triage on voice transcript before Lane A (Execution Point 3)', async () => {
    let laneACalledForDangerVoice = false;
    const mockClient = new MockLlmClient(
      async (req) => {
        if (req.voiceTranscriptContext?.filename === 'danger-voice.webm') {
          laneACalledForDangerVoice = true;
        }
        return new MockLlmClient().extractLaneA(req);
      },
      async (sttReq) => {
        if (sttReq.filename === 'selfharm-voice.webm') {
          return {
            audioReadable: true,
            audioReadError: null,
            detectedLanguage: 'en-IN',
            originalTranscript: 'I want to end my life right now.',
            englishSummary: 'Speaker expresses self-harm intent.',
          };
        }
        return new MockLlmClient().transcribeAudio(sttReq);
      }
    );

    const ctx = createApp({ config: makeTestConfig(), llmClient: mockClient });
    contexts.push(ctx);

    // 1. Hinglish medical danger in voice transcript triggers POTENTIAL_IMMEDIATE_DANGER
    const dangerRes = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Please listen to this voice note.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'danger-voice.webm',
            declaredMime: 'audio/webm;codecs=opus',
            base64Data: makeSyntheticWebmBase64(),
          },
        ],
      });
    expect(dangerRes.status).toBe(200);
    const dangerCase = CaseSchema.parse(dangerRes.body.caseRecord);
    expect(dangerCase.urgency.level).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(dangerCase.urgency.ruleBasedLevel).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(laneACalledForDangerVoice).toBe(true);

    // 2. Self-harm in voice transcript bypasses Lane A completely
    const shRes = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Recorded note attached.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'selfharm-voice.webm',
            declaredMime: 'audio/webm;codecs=opus',
            base64Data: makeSyntheticWebmBase64(),
          },
        ],
      });
    expect(shRes.status).toBe(200);
    const shCase = CaseSchema.parse(shRes.body.caseRecord);
    expect(shCase.urgency.level).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(shCase.safetyNotices.some((n) => n.isSelfHarm)).toBe(true);
    expect(shCase.voiceTranscripts).toHaveLength(1);
    expect(shCase.facts).toHaveLength(0);
  });

  it('supports fact editing, contradiction resolution, incremental DAG recomputation, and Patch F clarification escalation', async () => {
    const customMock = new MockLlmClient(async (req) => {
      const base = await new MockLlmClient().extractLaneA(req);
      return {
        ...base,
        extractedPlainTextForSafetyCheck: req.attachment
          ? 'Discharge summary mentions history of chest pain.'
          : null,
        contradictions: [
          {
            description: 'Conflicting reply due dates',
            sideAValue: '2026-12-20',
            sideBValue: '2026-12-28',
            whyItMatters: 'Missing the earlier deadline may incur penalty.',
          },
        ],
      };
    });

    const ctx = createApp({ config: makeTestConfig(), llmClient: customMock });
    contexts.push(ctx);

    const analyzeRes = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Notice with conflicting dates.',
        adultConfirmed: true,
        attachments: [
          {
            filename: 'notice.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });

    expect(analyzeRes.status).toBe(200);
    const cookieHeader = analyzeRes.headers['set-cookie']![0];
    const initialCase = CaseSchema.parse(analyzeRes.body.caseRecord);

    // Patch F initial cap: DOCUMENT match -> HIGH_PRIORITY + rule-doc-confirm-1
    expect(initialCase.urgency.level).toBe('HIGH_PRIORITY');
    const patchFQuestion = initialCase.clarificationQuestions.find(
      (q) => q.id === 'rule-doc-confirm-1'
    );
    expect(patchFQuestion).toBeDefined();

    // Save a local draft first so we can verify stale marking on edit
    const draftAction = initialCase.actions.find((a) => a.toolId === 'prepare_draft')!;
    await request(ctx.app)
      .post(`/api/cases/${initialCase.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({ toolId: 'prepare_draft', actionId: draftAction.id, draftText: 'Initial draft' });

    // 1. Cross-session PATCH rejected with 403
    const crossPatch = await request(ctx.app)
      .patch(`/api/cases/${initialCase.caseId}/facts/${initialCase.facts[0].id}`)
      .send({ value: '2026-12-25' });
    expect(crossPatch.status).toBe(403);

    // 2. Fact edit triggers incremental DAG recompute + "What changed" + stale draft
    const factPatch = await request(ctx.app)
      .patch(`/api/cases/${initialCase.caseId}/facts/${initialCase.facts[0].id}`)
      .set('Cookie', cookieHeader)
      .send({ value: 'SYNTH-DRC-2026-999', userConfirmed: true });
    expect(factPatch.status).toBe(200);
    const afterFact = CaseSchema.parse(factPatch.body.caseRecord);
    expect(afterFact.facts[0].value).toBe('SYNTH-DRC-2026-999');
    expect(afterFact.facts[0].userConfirmed).toBe(true);
    expect(afterFact.lastChangeSummary).toContain('What changed');
    expect(afterFact.actions.some((a) => a.stale === true)).toBe(true);

    // 3. Contradiction resolution
    const contId = afterFact.contradictions[0].id;
    const contPatch = await request(ctx.app)
      .patch(`/api/cases/${initialCase.caseId}/contradictions/${contId}`)
      .set('Cookie', cookieHeader)
      .send({ resolution: 'Use 2026-12-20 as primary deadline' });
    expect(contPatch.status).toBe(200);
    const afterCont = CaseSchema.parse(contPatch.body.caseRecord);
    expect(afterCont.contradictions[0].resolution).toBe('Use 2026-12-20 as primary deadline');

    // 4. Patch F affirmative clarification answer escalates urgency to POTENTIAL_IMMEDIATE_DANGER
    const clarPatch = await request(ctx.app)
      .patch(`/api/cases/${initialCase.caseId}/clarifications/${patchFQuestion!.id}`)
      .set('Cookie', cookieHeader)
      .send({ answer: 'Yes, happening right now' });
    expect(clarPatch.status).toBe(200);
    const afterClar = CaseSchema.parse(clarPatch.body.caseRecord);
    expect(afterClar.urgency.level).toBe('POTENTIAL_IMMEDIATE_DANGER');
    expect(afterClar.safetyNotices.some((n) => n.id === 'rule-doc-escalated-danger')).toBe(true);
  });
});
