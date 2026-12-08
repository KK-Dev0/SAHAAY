import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp, type AppContext } from '../../src/server/app.js';
import {
  loadServerConfig,
  validatePilotStartupConfig,
  type ServerConfig,
} from '../../src/server/config/env.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import {
  HOST_SESSION_COOKIE_NAME,
  SessionStore,
} from '../../src/server/services/sessionStore.js';

const VALID_PILOT_CONTACT = 'SAHAAY Civic Grievance Officer <grievance@sahaay-civic.org>';
const STRONG_INVITE_1 = 'PILOT-2A-STRONG-INVITE-9921';
const STRONG_INVITE_2 = 'PILOT-2A-STRONG-INVITE-8834';
const STRONG_API_TOKEN = 'sahaay-nonbrowser-token-9f8e7d6c5b4a3210';

function makeConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: false,
    maxActiveSessions: 50,
    maxTotalRamMb: 128,
    sessionTtlMs: 30 * 60 * 1000,
    maxRequestsPerMinute: 200,
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact: VALID_PILOT_CONTACT,
    ...overrides,
  };
}

function makePilotConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return makeConfig({
    pilotMode: true,
    pilotMaxConcurrentSessions: 3,
    pilotInviteCodes: [STRONG_INVITE_1, STRONG_INVITE_2],
    requireOriginHeader: false,
    ...overrides,
  });
}

function makeSyntheticPdfBase64(body = 'Synthetic municipal document'): string {
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n% ${body}\ntrailer\n<< /Size 2 /Root 1 0 R >>\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

function makeSyntheticWavBase64(): string {
  const buf = Buffer.alloc(44);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(0, 40);
  return buf.toString('base64');
}

describe('Security Audit Remediation — Adversarial Regression Suite (AUD-01 to AUD-12)', () => {
  const contexts: AppContext[] = [];
  const tempFiles: string[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
    while (tempFiles.length > 0) {
      const f = tempFiles.pop()!;
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  // ---------------------------------------------------------------------------
  // AUD-01: Sequential live->replay->live amplification & concurrent TOCTOU race
  // ---------------------------------------------------------------------------
  it('AUD-01: blocks sequential live->replay->live session amplification and concurrent replay-to-live TOCTOU promotion races', async () => {
    const slowLlm = new MockLlmClient(async (req) => {
      await new Promise((r) => setTimeout(r, 40));
      return new MockLlmClient().extractLaneA(req);
    });

    const ctx = createApp({
      config: makePilotConfig({
        pilotSingleUseInvites: true,
        pilotMaxConcurrentSessions: 5,
      }),
      llmClient: slowLlm,
    });
    contexts.push(ctx);

    // Vector A (Sequential): Redeem 1 single-use invite to create live session L1
    const liveRes = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Municipal tax assessment notice REF-101.',
      });
    expect(liveRes.status).toBe(200);
    const liveCookie = liveRes.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    // Presenting L1 to replay/civic must NOT mint a replay cookie that can spawn a second live session L2
    const replayFromLive = await request(ctx.app)
      .post('/api/demos/replay/civic')
      .set('Cookie', liveCookie);
    expect(replayFromLive.status).toBe(200);
    const replayFromLiveCookie = replayFromLive.headers['set-cookie']?.[0]?.split(';')[0] ?? '';

    if (replayFromLiveCookie && replayFromLiveCookie !== liveCookie) {
      const secondLiveAttempt = await request(ctx.app)
        .post('/api/cases/analyze')
        .set('Cookie', replayFromLiveCookie)
        .send({
          selectedLanguage: 'en-IN',
          adultConfirmed: true,
          pilotConsentConfirmed: true,
          text: 'Attempting to amplify into a second live session via replay cookie.',
        });
      expect(secondLiveAttempt.status).toBe(403);
    }
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    // Vector B (Concurrent TOCTOU race): Redeem second single-use invite on replay/civic, then race 6 analyze calls
    const replayRes = await request(ctx.app)
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_2);
    expect(replayRes.status).toBe(200);
    const replayCookie = replayRes.headers['set-cookie']?.[0]?.split(';')[0] ?? '';

    const concurrentPromotions = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        request(ctx.app)
          .post('/api/cases/analyze')
          .set('Cookie', replayCookie)
          .send({
            selectedLanguage: 'en-IN',
            adultConfirmed: true,
            pilotConsentConfirmed: true,
            text: `Concurrent promotion attempt #${i} municipal notice.`,
          })
      )
    );
    const succeeded = concurrentPromotions.filter((r) => r.status === 200);
    const blocked = concurrentPromotions.filter((r) => r.status === 403 || r.status === 429);
    expect(succeeded).toHaveLength(1);
    expect(blocked).toHaveLength(5);
    // Total live sessions: L1 + exactly 1 promoted session from STRONG_INVITE_2 = 2
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(2);
  });

  // ---------------------------------------------------------------------------
  // AUD-02: Multimodal pilot scope bypass (Hindi/Bengali audio, PDF, image, HIGH_PRIORITY)
  // ---------------------------------------------------------------------------
  it('AUD-02: blocks Hindi/Bengali audio, PDF, image, financial, and HIGH_PRIORITY scope bypasses after multimodal extraction', async () => {
    const syntheticPng = (
      await sharp({
        create: { width: 32, height: 32, channels: 3, background: { r: 220, g: 220, b: 220 } },
      })
        .png()
        .toBuffer()
    ).toString('base64');

    // (a) Hindi voice recording with benign English filename & text -> MUST be rejected (400 LANGUAGE)
    const hindiVoiceLlm = new MockLlmClient(
      async (req) => ({
        ...(await new MockLlmClient().extractLaneA(req)),
        domains: ['CIVIC'],
        summary: 'Civic ration card inquiry from voice note.',
        summaryOriginalLanguage: 'राशन कार्ड नोटिस की अंतिम तिथि क्या है?',
      }),
      async () => ({
        audioReadable: true,
        audioReadError: null,
        detectedLanguage: 'hi-IN',
        originalTranscript: 'राशन कार्ड नोटिस की अंतिम तिथि के बारे में मदद चाहिए।',
        englishSummary: 'User asks about a ration card notice deadline in Hindi.',
      })
    );
    const ctxHindiAudio = createApp({ config: makePilotConfig(), llmClient: hindiVoiceLlm });
    contexts.push(ctxHindiAudio);

    const resHindiAudio = await request(ctxHindiAudio.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Please organize my attached audio clip.',
        attachments: [
          {
            filename: 'civic-note.wav',
            declaredMime: 'audio/wav',
            base64Data: makeSyntheticWavBase64(),
          },
        ],
      });
    expect(resHindiAudio.status).toBe(400);
    expect(resHindiAudio.body.excludedCategory).toBe('LANGUAGE');
    expect(resHindiAudio.body.caseRecord).toBeUndefined();
    expect(ctxHindiAudio.sessionStore.activeLiveSessionCount()).toBe(0);

    // (b) Bengali PDF content extracted into facts despite English filename -> MUST be rejected (400 LANGUAGE)
    const bengaliPdfLlm = new MockLlmClient(async (req) => ({
      ...(await new MockLlmClient().extractLaneA(req)),
      domains: ['CIVIC'],
      facts: [
        {
          label: 'পৌরসভা কর বিজ্ঞপ্তি',
          value: 'বকেয়া কর ২৫০০ টাকা',
          unit: null,
          sourcePage: 1,
          sourceSpan: 'পৌরসভা কর',
          originalDate: null,
          detectedLanguage: 'bn-IN',
          extractionType: 'EXPLICIT',
          uncertainty: 'EXTRACTED_FROM_SOURCE',
          confirmationRequired: false,
        },
      ],
    }));
    const ctxBengaliPdf = createApp({ config: makePilotConfig(), llmClient: bengaliPdfLlm });
    contexts.push(ctxBengaliPdf);

    const resBengaliPdf = await request(ctxBengaliPdf.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Please review notice.pdf.',
        attachments: [
          {
            filename: 'notice.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64(),
          },
        ],
      });
    expect(resBengaliPdf.status).toBe(400);
    expect(resBengaliPdf.body.excludedCategory).toBe('LANGUAGE');
    expect(ctxBengaliPdf.sessionStore.activeLiveSessionCount()).toBe(0);

    // (c) Image containing medical/financial text misclassified as CIVIC -> MUST be rejected (403 HEALTH)
    const healthImageLlm = new MockLlmClient(async (req) => ({
      ...(await new MockLlmClient().extractLaneA(req)),
      domains: ['CIVIC'],
      summary: 'Extracted blood test lab report showing elevated HbA1c and prescription dosage.',
      facts: [
        {
          label: 'HbA1c blood test',
          value: '7.9%',
          unit: '%',
          sourcePage: 1,
          sourceSpan: 'HbA1c 7.9%',
          originalDate: null,
          detectedLanguage: 'en-IN',
          extractionType: 'EXPLICIT',
          uncertainty: 'EXTRACTED_FROM_SOURCE',
          confirmationRequired: false,
        },
      ],
    }));
    const ctxHealthImg = createApp({ config: makePilotConfig(), llmClient: healthImageLlm });
    contexts.push(ctxHealthImg);

    const resHealthImg = await request(ctxHealthImg.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Please read attached photo.',
        attachments: [
          {
            filename: 'scan.png',
            declaredMime: 'image/png',
            base64Data: syntheticPng,
          },
        ],
      });
    expect(resHealthImg.status).toBe(403);
    expect(resHealthImg.body.excludedCategory).toBe('HEALTH');
    expect(ctxHealthImg.sessionStore.activeLiveSessionCount()).toBe(0);

    // (d) Post-LLM HIGH_PRIORITY urgency -> MUST be rejected (403 EMERGENCY) in Stage 2A pilot
    const highPriorityLlm = new MockLlmClient(async (req) => ({
      ...(await new MockLlmClient().extractLaneA(req)),
      domains: ['CIVIC'],
      modelSuggestedUrgency: 'HIGH_PRIORITY',
      summary: 'Urgent municipal building structural notice requiring immediate evacuation review.',
    }));
    const ctxHighPrio = createApp({ config: makePilotConfig(), llmClient: highPriorityLlm });
    contexts.push(ctxHighPrio);

    const resHighPrio = await request(ctxHighPrio.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Received municipal notice about building inspection.',
      });
    expect(resHighPrio.status).toBe(403);
    expect(resHighPrio.body.excludedCategory).toBe('EMERGENCY');
    expect(ctxHighPrio.sessionStore.activeLiveSessionCount()).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // AUD-03 & AUD-06: Fail-closed saturation, global breaker, entropy, restart durability & no oracle
  // ---------------------------------------------------------------------------
  it('AUD-03 & AUD-06: fails closed under invite-lockout saturation, enforces global circuit breaker, rejects weak invite entropy, hides used-code oracle, and persists consumed hashes across restart', async () => {
    // Weak invite codes (<16 chars or low entropy) MUST fail closed at startup
    for (const weakCode of ['12345678', 'pilot123', 'aaaaaaaaaaaaaaa1', '0123456789abcdef']) {
      expect(() =>
        validatePilotStartupConfig(
          makePilotConfig({ pilotInviteCodes: [weakCode] })
        )
      ).toThrow(/STARTUP_FAIL_CLOSED.*PILOT_INVITE_CODES/i);
    }

    // Lockout saturation fails CLOSED (never open for IP #N+1)
    const satStore = new SessionStore({
      maxActiveSessions: 5,
      maxTotalRamMb: 64,
      sessionTtlMs: 60_000,
      maxRequestsPerMinute: 100,
      maxInviteFailureBuckets: 3,
      maxInviteFailuresPerWindow: 2,
      maxGlobalInviteFailuresPerWindow: 50,
    });
    try {
      const t0 = 1_700_000_000_000;
      for (let i = 0; i < 3; i++) {
        satStore.recordInviteFailure(`ip:bot-${i}`, t0);
        satStore.recordInviteFailure(`ip:bot-${i}`, t0 + 1);
        expect(satStore.isInviteAttemptAllowed(`ip:bot-${i}`, t0 + 2)).toBe(false);
      }
      // Saturation with 3 locked-out buckets -> new IP #4 MUST fail closed (false), NOT open!
      expect(satStore.isInviteAttemptAllowed('ip:new-attacker-4', t0 + 5)).toBe(false);
    } finally {
      satStore.stop();
    }

    // Global circuit breaker trips across distributed distinct IPs
    const globalStore = new SessionStore({
      maxActiveSessions: 5,
      maxTotalRamMb: 64,
      sessionTtlMs: 60_000,
      maxRequestsPerMinute: 100,
      maxInviteFailureBuckets: 100,
      maxInviteFailuresPerWindow: 5,
      maxGlobalInviteFailuresPerWindow: 6,
    });
    try {
      const t0 = 1_700_000_000_000;
      for (let i = 0; i < 6; i++) {
        expect(globalStore.isInviteAttemptAllowed(`ip:dist-${i}`, t0 + i)).toBe(true);
        globalStore.recordInviteFailure(`ip:dist-${i}`, t0 + i);
      }
      // 7th brand-new IP is blocked by global circuit breaker
      expect(globalStore.isInviteAttemptAllowed('ip:brand-new-ip', t0 + 10)).toBe(false);
    } finally {
      globalStore.stop();
    }

    // AUD-06: Single-use invite persistence across server restart + no INVITE_ALREADY_USED oracle + lockout penalty
    const persistFile = path.join(
      os.tmpdir(),
      `sahaay-consumed-invites-${Date.now()}-${Math.random().toString(16).slice(2)}.json`
    );
    tempFiles.push(persistFile);

    const ctx1 = createApp({
      config: makePilotConfig({
        pilotSingleUseInvites: true,
        pilotConsumedInvitesFile: persistFile,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx1);

    const redeem1 = await request(ctx1.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Municipal tax assessment.',
      });
    expect(redeem1.status).toBe(200);
    // Consumed hash file must NOT store plaintext invite code
    expect(fs.existsSync(persistFile)).toBe(true);
    const persistedRaw = fs.readFileSync(persistFile, 'utf8');
    expect(persistedRaw).not.toContain(STRONG_INVITE_1);

    // Simulate full server restart with a brand-new createApp() pointing to the same consumed-invites file
    ctx1.stop();
    const ctx2 = createApp({
      config: makePilotConfig({
        pilotSingleUseInvites: true,
        pilotConsumedInvitesFile: persistFile,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx2);

    // Replaying STRONG_INVITE_1 after restart MUST fail with generic 403 INVITE_REQUIRED (no INVITE_ALREADY_USED oracle)
    for (let i = 0; i < 5; i++) {
      const replayUsed = await request(ctx2.app)
        .post('/api/cases/analyze')
        .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
        .send({
          selectedLanguage: 'en-IN',
          adultConfirmed: true,
          pilotConsentConfirmed: true,
          text: 'Replaying consumed invite after restart.',
        });
      expect(replayUsed.status).toBe(403);
      expect(replayUsed.body.excludedCategory).toBe('INVITE_REQUIRED');
      expect(JSON.stringify(replayUsed.body)).not.toMatch(/already been redeemed|ALREADY_USED/i);
    }
    // 6th attempt triggers 429 lockout because reused-invite attempts are penalized identically to invalid guesses
    const lockedAfterReuse = await request(ctx2.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_2)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Should be locked out after 5 reused attempts.',
      });
    expect(lockedAfterReuse.status).toBe(429);
  });

  // ---------------------------------------------------------------------------
  // AUD-04: Pre-auth oversized JSON DoS & tight limits on non-upload routes
  // ---------------------------------------------------------------------------
  it('AUD-04: rejects unauthenticated oversized payloads before 50MB parsing and enforces tight JSON limits on ordinary routes', async () => {
    const ctx = createApp({
      config: makePilotConfig({ maxRequestsPerMinute: 100 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    // 500 KB JSON payload to non-upload replay route MUST be rejected 413 (well below 50 MB)
    const mediumPayload = JSON.stringify({ junk: 'A'.repeat(500 * 1024) });
    const replayOversized = await request(ctx.app)
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .set('Content-Type', 'application/json')
      .send(mediumPayload);
    expect(replayOversized.status).toBe(413);

    // Uninvited request with oversized/malformed 1 MB payload to /api/cases/analyze MUST get 403 INVITE_REQUIRED BEFORE body parsing!
    const largeMalformed = '{"text":"' + 'B'.repeat(1024 * 1024);
    const uninvitedAnalyze = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('Content-Type', 'application/json')
      .send(largeMalformed);
    expect(uninvitedAnalyze.status).toBe(403);
    expect(uninvitedAnalyze.body.excludedCategory).toBe('INVITE_REQUIRED');

    // PATCH and /verify also reject >256 KB payloads with 413
    const patchOversized = await request(ctx.app)
      .patch('/api/cases/00000000-0000-4000-8000-000000000001/facts/f1')
      .set('Content-Type', 'application/json')
      .send(mediumPayload);
    expect(patchOversized.status).toBe(413);

    const verifyOversized = await request(ctx.app)
      .post('/api/cases/00000000-0000-4000-8000-000000000001/verify')
      .set('Content-Type', 'application/json')
      .send(mediumPayload);
    expect(verifyOversized.status).toBe(413);

    // Rate-limited IP gets 429 BEFORE body parsing (even on malformed JSON)
    const tightRateCtx = createApp({
      config: makeConfig({ maxRequestsPerMinute: 1 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(tightRateCtx);
    await request(tightRateCtx.app).post('/api/demos/replay/civic').send({});
    const rateBlockedBeforeParse = await request(tightRateCtx.app)
      .post('/api/cases/analyze')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(rateBlockedBeforeParse.status).toBe(429);
  });

  // ---------------------------------------------------------------------------
  // AUD-05: Hard session expiration, failed-request non-refresh & per-session quotas
  // ---------------------------------------------------------------------------
  it('AUD-05: enforces immutable hard session expiry, does not refresh TTL on failed requests, and bounds per-session case count/bytes', async () => {
    const ctx = createApp({
      config: makePilotConfig({
        sessionTtlMs: 2_000,
        maxSessionLifetimeMs: 4_000,
        maxCasesPerSession: 2,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    const agent = request.agent(ctx.app);
    const c1 = await agent
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Case 1 municipal notice.',
      });
    expect(c1.status).toBe(200);

    // Case 2 succeeds (reaches maxCasesPerSession = 2)
    const c2 = await agent.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      pilotConsentConfirmed: true,
      text: 'Case 2 municipal notice.',
    });
    expect(c2.status).toBe(200);
    const afterC2Ms = Date.now();

    // Case 3 exceeds per-session case quota -> rejected (429) without unbounded growth
    const c3 = await agent.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      pilotConsentConfirmed: true,
      text: 'Case 3 exceeding per-session case quota.',
    });
    expect(c3.status).toBe(429);

    // Failed request (empty text -> 400) after 250ms must NOT extend expiresAt:
    await new Promise((r) => setTimeout(r, 250));
    const failRes = await agent.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      pilotConsentConfirmed: true,
      text: '   ',
    });
    expect(failRes.status).toBe(400);

    // At afterC2Ms + 2_050ms (< failedAt + 2_000ms), session MUST expire because failed request did NOT refresh TTL
    expect(ctx.sessionStore.purgeExpired(afterC2Ms + 2_050)).toBe(1);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);

    // Hard session expiration ceiling (hardExpiresAt = createdAt + 4_000ms) cannot be bypassed by valid GET reads
    const hardAgent = request.agent(ctx.app);
    const hardCreatedAt = Date.now();
    const hardC1 = await hardAgent
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Hard expiry test civic notice.',
      });
    expect(hardC1.status).toBe(200);
    const hardCaseId = hardC1.body.caseRecord.caseId as string;
    await new Promise((r) => setTimeout(r, 100));
    expect((await hardAgent.get(`/api/cases/${hardCaseId}`)).status).toBe(200);
    // Even after sliding refresh, purge at hardCreatedAt + 4_200ms (past hardExpiresAt) purges it deterministically
    expect(ctx.sessionStore.purgeExpired(hardCreatedAt + 4_200)).toBe(1);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // AUD-07: Fail-closed invalid TRUST_PROXY, safe createApp() default & hop alignment
  // ---------------------------------------------------------------------------
  it('AUD-07: fails closed on invalid TRUST_PROXY, defaults createApp() trustProxy to false, and aligns multi-hop X-Forwarded-Proto', async () => {
    const savedTrustProxy = process.env.TRUST_PROXY;
    try {
      for (const badProxy of ['none', 'invalid', '*', '99']) {
        process.env.TRUST_PROXY = badProxy;
        expect(() => loadServerConfig(), `TRUST_PROXY=${badProxy}`).toThrow(/STARTUP_FAIL_CLOSED/);
      }
    } finally {
      if (savedTrustProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = savedTrustProxy;
    }

    // createApp() with trustProxy omitted defaults safely to false (ignores spoofed X-Forwarded-Proto & X-Forwarded-For)
    const defaultCtx = createApp({
      config: makeConfig({ maxRequestsPerMinute: 2 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(defaultCtx);

    const spoofedHttps = await request(defaultCtx.app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'https');
    expect(spoofedHttps.status).toBe(200);
    expect(spoofedHttps.headers['strict-transport-security']).toBeUndefined();

    // Spoofing X-Forwarded-For with default trustProxy: false CANNOT bypass IP rate limit
    expect(
      (await request(defaultCtx.app).post('/api/demos/replay/civic').set('X-Forwarded-For', '203.0.113.1')).status
    ).toBe(200);
    expect(
      (await request(defaultCtx.app).post('/api/demos/replay/civic').set('X-Forwarded-For', '203.0.113.2')).status
    ).toBe(200);
    expect(
      (await request(defaultCtx.app).post('/api/demos/replay/civic').set('X-Forwarded-For', '203.0.113.3')).status
    ).toBe(429);

    // Multi-hop trustProxy: 2 rejects client-injected leftmost https when 2 trusted proxies appended http, http
    const twoHopCtx = createApp({
      config: makeConfig({ trustProxy: 2 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(twoHopCtx);

    const threeHopSpoof = await request(twoHopCtx.app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'https, http, http');
    expect(threeHopSpoof.headers['strict-transport-security']).toBeUndefined();

    const twoHopTrustedEdgeHttps = await request(twoHopCtx.app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'http, https, http');
    expect(twoHopTrustedEdgeHttps.headers['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains'
    );
  });

  // ---------------------------------------------------------------------------
  // AUD-08: Bearer lockout, strong token entropy & full non-browser lifecycle
  // ---------------------------------------------------------------------------
  it('AUD-08: rate-limits failed Bearer auth, rejects weak API_CLIENT_TOKEN, and supports full non-browser Bearer session lifecycle', async () => {
    // Weak API_CLIENT_TOKEN (<32 chars) fails closed in loadServerConfig()
    const savedToken = process.env.API_CLIENT_TOKEN;
    try {
      process.env.API_CLIENT_TOKEN = 'short-weak-token-16';
      expect(() => loadServerConfig()).toThrow(/STARTUP_FAIL_CLOSED.*API_CLIENT_TOKEN/i);
    } finally {
      if (savedToken === undefined) delete process.env.API_CLIENT_TOKEN;
      else process.env.API_CLIENT_TOKEN = savedToken;
    }

    const prodCtx = createApp({
      config: makeConfig({
        isProduction: true,
        requireOriginHeader: true,
        trustProxy: 1,
        publicOrigin: 'https://sahaay.example.org',
        nonBrowserApiToken: STRONG_API_TOKEN,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(prodCtx);

    // 5 failed Bearer guesses trigger 429 lockout BEFORE succeeding even with valid token
    const bruteBearerCtx = createApp({
      config: makeConfig({
        isProduction: true,
        requireOriginHeader: true,
        trustProxy: 1,
        publicOrigin: 'https://sahaay.example.org',
        nonBrowserApiToken: STRONG_API_TOKEN,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(bruteBearerCtx);

    for (let i = 0; i < 5; i++) {
      const badBearer = await request(bruteBearerCtx.app)
        .post('/api/demos/replay/civic')
        .set('Host', 'sahaay.example.org')
        .set('X-Forwarded-Proto', 'https')
        .set('Authorization', `Bearer wrong-token-guess-${i}-0000000000000000`);
      expect(badBearer.status).toBe(403);
    }
    const lockedBearer = await request(bruteBearerCtx.app)
      .post('/api/demos/replay/civic')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${STRONG_API_TOKEN}`);
    expect(lockedBearer.status).toBe(429);

    // Full non-browser Bearer lifecycle (no Origin, no Sec-Fetch-*, carrying session cookie) -> analyze, GET, PATCH, tools, DELETE
    const createRes = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${STRONG_API_TOKEN}`)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: 'Non-browser automated municipal notice.',
      });
    expect(createRes.status).toBe(200);
    const cookiePair = createRes.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    // AUD-12 check: HTTPS uses __Host-sahaay_session prefix!
    expect(cookiePair.startsWith(`${HOST_SESSION_COOKIE_NAME}=`)).toBe(true);
    const caseId = createRes.body.caseRecord.caseId as string;
    const factId = createRes.body.caseRecord.facts[0]?.id as string | undefined;

    const getRes = await request(prodCtx.app)
      .get(`/api/cases/${caseId}`)
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Cookie', cookiePair);
    expect(getRes.status).toBe(200);

    if (factId) {
      const patchRes = await request(prodCtx.app)
        .patch(`/api/cases/${caseId}/facts/${factId}`)
        .set('Host', 'sahaay.example.org')
        .set('X-Forwarded-Proto', 'https')
        .set('Authorization', `Bearer ${STRONG_API_TOKEN}`)
        .set('Cookie', cookiePair)
        .send({ userConfirmed: true });
      expect(patchRes.status).toBe(200);
    }

    const delRes = await request(prodCtx.app)
      .delete('/api/session')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${STRONG_API_TOKEN}`)
      .set('Cookie', cookiePair);
    expect(delRes.status).toBe(200);
    expect(prodCtx.sessionStore.activeSessionCount()).toBe(0);

    // Browser Fetch Metadata + Bearer + Cookie MUST still be rejected 403
    const browserBearer = await request(prodCtx.app)
      .post('/api/demos/replay/civic')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${STRONG_API_TOKEN}`)
      .set('Cookie', cookiePair)
      .set('Sec-Fetch-Mode', 'cors');
    expect(browserBearer.status).toBe(403);
  });

  // ---------------------------------------------------------------------------
  // AUD-09: In-flight session protection against premature purgeExpired()
  // ---------------------------------------------------------------------------
  it('AUD-09: protects active in-flight analysis sessions from premature purgeExpired() sweeps', async () => {
    let releaseLlm!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseLlm = resolve;
    });
    const gatedLlm = new MockLlmClient(async (req) => {
      await gate;
      return new MockLlmClient().extractLaneA(req);
    });

    const ctx = createApp({
      config: makePilotConfig({ sessionTtlMs: 30 * 60 * 1000 }),
      llmClient: gatedLlm,
      analyzeTimeoutMs: 90_000,
    });
    contexts.push(ctx);

    const pendingReq = request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Long-running multimodal civic notice.',
      })
      .then((r) => r);

    // Wait briefly until session reservation is in flight
    await new Promise((r) => setTimeout(r, 30));
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    // Simulate purgeExpired() running at t + 75 seconds (past old 65s cutoff, within 90s timeout!)
    const purgedMidFlight = ctx.sessionStore.purgeExpired(Date.now() + 75_000);
    expect(purgedMidFlight).toBe(0);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    releaseLlm();
    const completed = await pendingReq;
    expect(completed.status).toBe(200);
  });

  // ---------------------------------------------------------------------------
  // AUD-10: saveCase failure handling, prepare_draft pilot scope, PATCH timeout & JSON 500 handler
  // ---------------------------------------------------------------------------
  it('AUD-10: enforces pilot scope on prepare_draft, handles saveCase RAM failures as JSON 503, and enforces PATCH timeout', async () => {
    // (a) prepare_draft in pilot mode rejects health/Hindi content (403/400)
    const pilotCtx = createApp({
      config: makePilotConfig(),
      llmClient: new MockLlmClient(),
    });
    contexts.push(pilotCtx);

    const agent = request.agent(pilotCtx.app);
    const replay = await agent
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1);
    expect(replay.status).toBe(200);
    const caseId = replay.body.caseRecord.caseId as string;
    const draftAction = replay.body.caseRecord.actions.find(
      (a: { toolId: string }) => a.toolId === 'prepare_draft'
    );

    const healthDraft = await agent
      .post(`/api/cases/${caseId}/tools/execute`)
      .send({
        toolId: 'prepare_draft',
        actionId: draftAction?.id,
        draftText: 'Doctor prescription dosage for HbA1c blood test lab report.',
      });
    expect(healthDraft.status).toBe(403);
    expect(healthDraft.body.excludedCategory).toBe('HEALTH');

    // (b) saveCase RAM cap exceeded during prepare_draft returns clean JSON 503 (never HTML stack trace 500)
    const tightRamCtx = createApp({
      config: makeConfig({ maxTotalRamMb: 0.015 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(tightRamCtx);

    const ramAgent = request.agent(tightRamCtx.app);
    const ramReplay = await ramAgent.post('/api/demos/replay/civic');
    expect(ramReplay.status).toBe(200);
    const ramCaseId = ramReplay.body.caseRecord.caseId as string;
    const ramAction = ramReplay.body.caseRecord.actions.find(
      (a: { toolId: string }) => a.toolId === 'prepare_draft'
    );

    const overRamDraft = await ramAgent
      .post(`/api/cases/${ramCaseId}/tools/execute`)
      .send({
        toolId: 'prepare_draft',
        actionId: ramAction?.id,
        draftText: 'D'.repeat(19_000),
      });
    expect(overRamDraft.status).toBe(503);
    expect(overRamDraft.headers['content-type']).toMatch(/application\/json/i);
    expect(overRamDraft.body.error).toMatch(/memory cap/i);
    expect(JSON.stringify(overRamDraft.body)).not.toMatch(/at SessionStore|Error:/i);

    // (c) PATCH timeout returns 504 instead of hanging indefinitely
    const hangingPatchLlm = new MockLlmClient();
    hangingPatchLlm.recomputeDownstream = async (_req, signal) => {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const err = new Error('AbortError: PATCH timed out');
          err.name = 'AbortError';
          reject(err);
        });
      });
      throw new Error('Should have timed out');
    };
    const patchTimeoutCtx = createApp({
      config: makeConfig(),
      llmClient: hangingPatchLlm,
      patchTimeoutMs: 40,
    });
    contexts.push(patchTimeoutCtx);

    const ptAgent = request.agent(patchTimeoutCtx.app);
    const ptReplay = await ptAgent.post('/api/demos/replay/civic');
    expect(ptReplay.status).toBe(200);
    const ptCaseId = ptReplay.body.caseRecord.caseId as string;
    const ptFactId = ptReplay.body.caseRecord.facts[0].id as string;

    const ptRes = await ptAgent
      .patch(`/api/cases/${ptCaseId}/facts/${ptFactId}`)
      .send({ value: 'Updated reference REF-2026' });
    expect(ptRes.status).toBe(504);
  });

  // ---------------------------------------------------------------------------
  // AUD-11: Production capacity rejection (no silent victim eviction) & replay cap protection
  // ---------------------------------------------------------------------------
  it('AUD-11: rejects excess sessions in production without evicting active users and protects active pilot replay sessions from eviction', async () => {
    // Non-pilot production mode MUST reject (503) at capacity rather than silently evicting active victims
    const prodCtx = createApp({
      config: makeConfig({
        isProduction: true,
        requireOriginHeader: false,
        maxActiveSessions: 2,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(prodCtx);

    const victim = request.agent(prodCtx.app);
    const vRes = await victim.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Victim active civic case.',
    });
    expect(vRes.status).toBe(200);
    const victimCaseId = vRes.body.caseRecord.caseId as string;

    const user2 = await request(prodCtx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Second active user.',
    });
    expect(user2.status).toBe(200);

    // 3rd cookieless request MUST get 503, NOT evict victim!
    const user3 = await request(prodCtx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Excess request.',
    });
    expect(user3.status).toBe(503);

    // Victim's session is still intact (200)
    expect((await victim.get(`/api/cases/${victimCaseId}`)).status).toBe(200);

    // Active pilot replay sessions MUST NOT be evicted when replay cap is reached (returns 503 instead)
    const pilotCtx = createApp({
      config: makePilotConfig({ maxRequestsPerMinute: 200 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(pilotCtx);

    const replayVictim = request.agent(pilotCtx.app);
    const rvRes = await replayVictim
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1);
    expect(rvRes.status).toBe(200);
    const rvCaseId = rvRes.body.caseRecord.caseId as string;

    // Fill remaining 19 replay slots
    for (let i = 0; i < 19; i++) {
      const r = await request(pilotCtx.app)
        .post('/api/demos/replay/civic')
        .set('X-Pilot-Invite-Code', STRONG_INVITE_1);
      expect(r.status).toBe(200);
    }
    // 21st replay request MUST return 503 rather than evicting replayVictim
    const replay21 = await request(pilotCtx.app)
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1);
    expect(replay21.status).toBe(503);
    expect((await replayVictim.get(`/api/cases/${rvCaseId}`)).status).toBe(200);
  });

  // ---------------------------------------------------------------------------
  // AUD-12: Header-only invite, pilot case-existence privacy, PUBLIC_ORIGIN in prod pilot,
  //         session rotation on elevation, uniform per-session rate limit
  // ---------------------------------------------------------------------------
  it('AUD-12: enforces header-only invites, eliminates uninvited case-existence oracle, requires PUBLIC_ORIGIN in production pilot, and rotates session ID on elevation', async () => {
    // Production pilot without PUBLIC_ORIGIN MUST fail closed
    expect(() =>
      validatePilotStartupConfig(
        makePilotConfig({ isProduction: true, publicOrigin: null })
      )
    ).toThrow(/STARTUP_FAIL_CLOSED.*PUBLIC_ORIGIN/i);

    // Production pilot with http:// (non-https) PUBLIC_ORIGIN MUST fail closed
    expect(() =>
      validatePilotStartupConfig(
        makePilotConfig({ isProduction: true, publicOrigin: 'http://sahaay.example.org' })
      )
    ).toThrow(/STARTUP_FAIL_CLOSED.*PUBLIC_ORIGIN/i);

    const pilotCtx = createApp({
      config: makePilotConfig(),
      llmClient: new MockLlmClient(),
    });
    contexts.push(pilotCtx);

    // Request-body pilotInviteCode WITHOUT X-Pilot-Invite-Code header MUST be rejected (header-only auth)
    const bodyOnlyInvite = await request(pilotCtx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        pilotInviteCode: STRONG_INVITE_1,
        text: 'Attempting body-only invite code.',
      });
    expect(bodyOnlyInvite.status).toBe(403);
    expect(bodyOnlyInvite.body.excludedCategory).toBe('INVITE_REQUIRED');

    // Create a real pilot case
    const authed = request.agent(pilotCtx.app);
    const created = await authed
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Valid invited civic notice.',
      });
    expect(created.status).toBe(200);
    const realCaseId = created.body.caseRecord.caseId as string;

    // Uninvited caller probing existing caseId vs non-existent caseId MUST receive identical 403 INVITE_REQUIRED (no oracle)
    const probeExisting = await request(pilotCtx.app).get(`/api/cases/${realCaseId}`);
    const probeMissing = await request(pilotCtx.app).get(
      '/api/cases/00000000-0000-4000-8000-000000000999'
    );
    expect(probeExisting.status).toBe(403);
    expect(probeMissing.status).toBe(403);
    expect(probeExisting.body.excludedCategory).toBe('INVITE_REQUIRED');
    expect(probeMissing.body.excludedCategory).toBe('INVITE_REQUIRED');

    // Per-session rate limit applies uniformly across PATCH and DELETE routes too
    const rateLimitCtx = createApp({
      config: makeConfig({ maxRequestsPerMinute: 2 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(rateLimitCtx);
    const rlAgent = request.agent(rateLimitCtx.app);
    const rlCreate = await rlAgent.post('/api/demos/replay/civic').send({});
    expect(rlCreate.status).toBe(200);
    const rlCaseId = rlCreate.body.caseRecord.caseId as string;
    const rlFactId = rlCreate.body.caseRecord.facts[0].id as string;
    expect(
      (await rlAgent.patch(`/api/cases/${rlCaseId}/facts/${rlFactId}`).send({ userConfirmed: true })).status
    ).toBe(200);
    expect((await rlAgent.delete('/api/session')).status).toBe(429);

    // SessionStore rotates session ID cleanly on privilege elevation (pilotAuthorized false -> true)
    const rotStore = new SessionStore({
      maxActiveSessions: 5,
      maxTotalRamMb: 64,
      sessionTtlMs: 60_000,
      maxRequestsPerMinute: 100,
    });
    try {
      const dummyReq = { headers: {} } as unknown as Parameters<SessionStore['reserveOrGetLiveSession']>[0];
      const { session: unpriv } = rotStore.reserveOrGetLiveSession(dummyReq, { pilotAuthorized: false });
      const oldSid = unpriv.sessionId;
      const reqWithOldCookie = {
        headers: { cookie: `sahaay_session=${oldSid}` },
      } as unknown as Parameters<SessionStore['reserveOrGetLiveSession']>[0];
      const { session: elevated, isNew } = rotStore.reserveOrGetLiveSession(reqWithOldCookie, {
        pilotAuthorized: true,
      });
      expect(isNew).toBe(true);
      expect(elevated.sessionId).not.toBe(oldSid);
      expect(elevated.pilotAuthorized).toBe(true);
      expect(rotStore.activeLiveSessionCount()).toBe(1);
    } finally {
      rotStore.stop();
    }
  });

  // ---------------------------------------------------------------------------
  // Final Sprint Targeted Verification: FIN-01..FIN-04, Promotion Rollback & In-Flight Zero Leak
  // ---------------------------------------------------------------------------
  it('FIN-01..FIN-04: verifies replay-promotion rollback on failure, trailing-slash analyze auth, corrupted invite-file fail-closed, linked-replay cookie commit, and zero in-flight leaks', async () => {
    // (1) Replay promotion rolls back cleanly on upstream failure/timeout so user can retry ONCE, then blocks 2nd live attempt
    let failFirst = true;
    const flakyPromoLlm = new MockLlmClient(async (req) => {
      if (failFirst) {
        failFirst = false;
        throw new Error(
          JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 'Transient spike' } })
        );
      }
      return new MockLlmClient().extractLaneA(req);
    });
    const promoCtx = createApp({
      config: makePilotConfig({ pilotSingleUseInvites: true }),
      llmClient: flakyPromoLlm,
    });
    contexts.push(promoCtx);

    const replayInit = await request(promoCtx.app)
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', STRONG_INVITE_1);
    expect(replayInit.status).toBe(200);
    const replayCookie = replayInit.headers['set-cookie']?.[0]?.split(';')[0] ?? '';

    const failedPromo = await request(promoCtx.app)
      .post('/api/cases/analyze')
      .set('Cookie', replayCookie)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'First promotion fails with 503.',
      });
    expect(failedPromo.status).toBe(503);
    expect(promoCtx.sessionStore.activeLiveSessionCount()).toBe(0);

    // Retry succeeds because failed promotion rolled back promotedToLive cleanly
    const retryPromo = await request(promoCtx.app)
      .post('/api/cases/analyze')
      .set('Cookie', replayCookie)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Retry promotion succeeds.',
      });
    expect(retryPromo.status).toBe(200);
    const liveCookie = retryPromo.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const liveSid = liveCookie.split('=')[1];
    expect(promoCtx.sessionStore.getInFlightCount(liveSid)).toBe(0);
    expect(promoCtx.sessionStore.activeLiveSessionCount()).toBe(1);

    // Second attempt using same replayCookie after successful promotion is permanently blocked (403)
    const replayAgain = await request(promoCtx.app)
      .post('/api/cases/analyze')
      .set('Cookie', replayCookie)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Should be blocked after successful promotion.',
      });
    expect(replayAgain.status).toBe(403);

    // (2) FIN-01: Repeated replay load from same live cookie ALWAYS commits matching linked replay Set-Cookie
    const linkedReplay1 = await request(promoCtx.app)
      .post('/api/demos/replay/civic')
      .set('Cookie', liveCookie);
    expect(linkedReplay1.status).toBe(200);
    const linkedCookie1 = linkedReplay1.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    expect(linkedCookie1).toMatch(/^sahaay_session=/);

    const linkedReplay2 = await request(promoCtx.app)
      .post('/api/demos/replay/civic')
      .set('Cookie', liveCookie);
    expect(linkedReplay2.status).toBe(200);
    const linkedCookie2 = linkedReplay2.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    expect(linkedCookie2).toBe(linkedCookie1);
    const linkedCase2Id = linkedReplay2.body.caseRecord.caseId as string;
    expect(
      (await request(promoCtx.app).get(`/api/cases/${linkedCase2Id}`).set('Cookie', linkedCookie2)).status
    ).toBe(200);

    // (3) FIN-04b: Trailing-slash /api/cases/analyze/ still runs pilotAnalyzePreAuth BEFORE body parsing
    const trailingSlashUninvited = await request(promoCtx.app)
      .post('/api/cases/analyze/')
      .set('Content-Type', 'application/json')
      .send('{not-valid-json');
    expect(trailingSlashUninvited.status).toBe(403);
    expect(trailingSlashUninvited.body.excludedCategory).toBe('INVITE_REQUIRED');

    // (4) FIN-02: Corrupted non-array or non-hex PILOT_CONSUMED_INVITES_FILE fails closed at startup
    const badObjFile = path.join(os.tmpdir(), `sahaay-corrupt-obj-${Date.now()}.json`);
    const badEntryFile = path.join(os.tmpdir(), `sahaay-corrupt-entry-${Date.now()}.json`);
    tempFiles.push(badObjFile, badEntryFile);
    fs.writeFileSync(badObjFile, '{"corrupted":true}', 'utf8');
    fs.writeFileSync(badEntryFile, '["not-a-sha256-hex-digest"]', 'utf8');

    expect(() =>
      createApp({
        config: makePilotConfig({ pilotSingleUseInvites: true, pilotConsumedInvitesFile: badObjFile }),
        llmClient: new MockLlmClient(),
      })
    ).toThrow(/STARTUP_FAIL_CLOSED.*PILOT_CONSUMED_INVITES_FILE/i);

    expect(() =>
      createApp({
        config: makePilotConfig({ pilotSingleUseInvites: true, pilotConsumedInvitesFile: badEntryFile }),
        llmClient: new MockLlmClient(),
      })
    ).toThrow(/STARTUP_FAIL_CLOSED.*PILOT_CONSUMED_INVITES_FILE/i);

    // (5) FIN-04: DELETE /api/session purges ALL session cookie IDs sent on request (both __Host- and plain)
    const dualCtx = createApp({
      config: makeConfig({ trustProxy: 1 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(dualCtx);
    const sA = await request(dualCtx.app)
      .post('/api/demos/replay/civic')
      .set('X-Forwarded-Proto', 'https');
    const sB = await request(dualCtx.app).post('/api/demos/replay/civic');
    const hostPair = sA.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    const plainPair = sB.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    expect(hostPair.startsWith(`${HOST_SESSION_COOKIE_NAME}=`)).toBe(true);
    expect(plainPair.startsWith('sahaay_session=')).toBe(true);
    expect(dualCtx.sessionStore.activeSessionCount()).toBe(2);

    const logoutBoth = await request(dualCtx.app)
      .delete('/api/session')
      .set('X-Forwarded-Proto', 'https')
      .set('Cookie', `${hostPair}; ${plainPair}`);
    expect(logoutBoth.status).toBe(200);
    expect(dualCtx.sessionStore.activeSessionCount()).toBe(0);
  });
});
