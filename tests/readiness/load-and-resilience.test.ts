import http from 'node:http';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import { attachGracefulShutdown } from '../../src/server/index.js';
import { MockLlmClient, withTransientRetry } from '../../src/server/services/llmClient.js';
import { SessionStore } from '../../src/server/services/sessionStore.js';

const VALID_PILOT_CONTACT = 'SAHAAY Civic Grievance Officer <grievance@sahaay-civic.org>';
const VALID_PILOT_INVITE = 'PILOT-2A-INVITE-9921';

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
    pilotMaxConcurrentSessions: 2,
    pilotInviteCodes: [VALID_PILOT_INVITE],
    requireOriginHeader: false,
    ...overrides,
  });
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

describe('Readiness — Session Capacity, Abuse Resistance, Rate-Limit Integrity, Load & Shutdown', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  // ---------------------------------------------------------------------------
  // 1. Capacity reached, active session preservation, concurrent slot race,
  //    and unauthenticated replay isolation (§5 #1, #2, #3, #7)
  // ---------------------------------------------------------------------------
  it('enforces atomic pilot capacity under concurrent races, preserves active users, and isolates replay traffic', async () => {
    // Slow mock LLM to guarantee concurrent requests overlap while racing for the last slot
    const slowLlm = new MockLlmClient(async (req) => {
      await new Promise((r) => setTimeout(r, 35));
      return new MockLlmClient().extractLaneA(req);
    });

    const ctx = createApp({
      config: makePilotConfig({ pilotMaxConcurrentSessions: 2, maxRequestsPerMinute: 200 }),
      llmClient: slowLlm,
    });
    contexts.push(ctx);

    // (3a) In PILOT_MODE=true, uninvited replay traffic is rejected (403) and invited replay traffic
    //      stays strictly in replaySessions without consuming real pilot participant slots
    const uninvitedReplay = await request(ctx.app).post('/api/demos/replay/civic');
    expect(uninvitedReplay.status).toBe(403);
    expect(uninvitedReplay.body.excludedCategory).toBe('INVITE_REQUIRED');

    for (let i = 0; i < 15; i++) {
      const replayRes = await request(ctx.app)
        .post('/api/demos/replay/civic')
        .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE);
      expect(replayRes.status).toBe(200);
    }
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);
    expect(ctx.sessionStore.activeReplaySessionCount()).toBe(15);

    // (3b) In non-pilot public demo mode, unauthenticated replay traffic ALSO stays strictly isolated
    //      from liveSessions and never consumes live session capacity
    const publicDemoCtx = createApp({
      config: makeConfig({
        pilotMode: false,
        maxActiveSessions: 2,
        rejectOnSessionCap: true,
        requireOriginHeader: false,
      }),
      llmClient: slowLlm,
    });
    contexts.push(publicDemoCtx);
    for (let i = 0; i < 5; i++) {
      expect((await request(publicDemoCtx.app).post('/api/demos/replay/civic')).status).toBe(200);
    }
    expect(publicDemoCtx.sessionStore.activeLiveSessionCount()).toBe(0);
    expect(publicDemoCtx.sessionStore.activeReplaySessionCount()).toBe(5);

    // Occupy slot 1 of 2
    const p1 = request.agent(ctx.app);
    const r1 = await p1
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Pilot participant 1 municipal property tax notice.',
      });
    expect(r1.status).toBe(200);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    // (2) 8 concurrent requests race for the single remaining slot #2 -> EXACTLY 1 wins, 7 get 503
    const racers = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        request
          .agent(ctx.app)
          .post('/api/cases/analyze')
          .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
          .send({
            selectedLanguage: 'en-IN',
            adultConfirmed: true,
            pilotConsentConfirmed: true,
            text: `Pilot racer #${idx} municipal notice.`,
          })
      )
    );
    const winners = racers.filter((r) => r.status === 200);
    const rejected = racers.filter((r) => r.status === 503);
    expect(winners).toHaveLength(1);
    expect(rejected).toHaveLength(7);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(2);

    // (1) Additional request at capacity returns clean 503
    const overCap = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Participant after capacity reached.',
      });
    expect(overCap.status).toBe(503);
    expect(overCap.body.error).toMatch(/Pilot session capacity reached/i);

    // (7) Active participant #1's session was NOT evicted and remains accessible
    const p1Check = await p1.get(`/api/cases/${r1.body.caseRecord.caseId}`);
    expect(p1Check.status).toBe(200);

    // Deleting participant #1 frees a slot cleanly
    expect((await p1.delete('/api/session')).status).toBe(200);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    const retryRes = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'New participant after slot freed.',
      });
    expect(retryRes.status).toBe(200);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(2);
  });

  // ---------------------------------------------------------------------------
  // 2. Failed analysis cleanup, abandoned session cleanup, repeated malformed requests (§5 #4, #5, #11)
  // ---------------------------------------------------------------------------
  it('rolls back empty sessions on failed, timed-out, aborted, and malformed analyses without leaking pilot capacity', async () => {
    const failingLlm = new MockLlmClient(async () => {
      throw new Error(
        JSON.stringify({ error: { code: 503, status: 'UNAVAILABLE', message: 'Upstream busy' } })
      );
    });
    const ctx = createApp({
      config: makePilotConfig({ pilotMaxConcurrentSessions: 2 }),
      llmClient: failingLlm,
    });
    contexts.push(ctx);

    // (4) Repeated upstream 503 failures leave ZERO leaked empty sessions
    for (let i = 0; i < 5; i++) {
      const res = await request(ctx.app)
        .post('/api/cases/analyze')
        .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
        .send({
          selectedLanguage: 'en-IN',
          adultConfirmed: true,
          pilotConsentConfirmed: true,
          text: `Municipal tax notice attempt ${i}.`,
        });
      expect(res.status).toBe(503);
      expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);
    }

    // (4b) Empty case (400) leaves ZERO leaked empty sessions
    const emptyCase = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: '   ',
      });
    expect(emptyCase.status).toBe(400);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);

    // (11) Repeated malformed JSON and invalid schema requests (with valid invite) leave ZERO sessions
    for (let i = 0; i < 6; i++) {
      const badJson = await request(ctx.app)
        .post('/api/cases/analyze')
        .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
        .set('Content-Type', 'application/json')
        .send('{not-valid-json');
      expect(badJson.status).toBe(400);

      const badSchema = await request(ctx.app)
        .post('/api/cases/analyze')
        .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
        .send({ selectedLanguage: 'en-IN', adultConfirmed: false, text: 'No 18+ consent' });
      expect(badSchema.status).toBe(400);
    }
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);

    // (5) Timeout & abandoned reservation cleanup
    const slowCtx = createApp({
      config: makePilotConfig({ pilotMaxConcurrentSessions: 2 }),
      llmClient: new MockLlmClient(async (req) => {
        await new Promise((r) => setTimeout(r, 200));
        return new MockLlmClient().extractLaneA(req);
      }),
      analyzeTimeoutMs: 25,
    });
    contexts.push(slowCtx);

    const timedOutRes = await request(slowCtx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Municipal notice that times out.',
      });
    expect(timedOutRes.status).toBe(504);
    expect(slowCtx.sessionStore.activeLiveSessionCount()).toBe(0);

    // Stale unpopulated session reservation is also deterministically swept by purgeExpired()
    const fakeReq = { headers: {} } as unknown as Parameters<SessionStore['reserveOrGetLiveSession']>[0];
    slowCtx.sessionStore.reserveOrGetLiveSession(fakeReq);
    expect(slowCtx.sessionStore.activeLiveSessionCount()).toBe(1);
    const swept = slowCtx.sessionStore.purgeExpired(Date.now() + 70_000);
    expect(swept).toBe(1);
    expect(slowCtx.sessionStore.activeLiveSessionCount()).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // 3. Rate-limit expiration, map max ceiling, and bucket-eviction anti-reset (§5 #8, #9, #10)
  // ---------------------------------------------------------------------------
  it('bounds rateHits map strictly, prunes expired buckets, and prevents bucket-eviction throttling resets', () => {
    const store = new SessionStore({
      maxActiveSessions: 10,
      maxTotalRamMb: 64,
      sessionTtlMs: 30 * 60 * 1000,
      maxRequestsPerMinute: 3,
      maxRateBuckets: 15,
    });

    try {
      const t0 = 1_700_000_000_000;

      // Attacker hits limit on ip:attacker (3 allowed, 4th blocked)
      expect(store.checkRateLimit('ip:attacker', t0)).toBe(true);
      expect(store.checkRateLimit('ip:attacker', t0 + 10)).toBe(true);
      expect(store.checkRateLimit('ip:attacker', t0 + 20)).toBe(true);
      expect(store.checkRateLimit('ip:attacker', t0 + 30)).toBe(false);

      // (9 & 10) Attacker floods 60 distinct spoofed keys in the same 60s window
      for (let i = 0; i < 60; i++) {
        store.checkRateLimit(`ip:spoof-${i}`, t0 + 40 + i);
        expect(store.activeRateBucketCount()).toBeLessThanOrEqual(15);
      }

      // Attacker's throttled bucket MUST STILL BE THROTTLED (never evicted/reset!)
      expect(store.checkRateLimit('ip:attacker', t0 + 500)).toBe(false);

      // Even if all 15 slots are filled with actively throttled keys, new key fails closed (false)
      const saturatedStore = new SessionStore({
        maxActiveSessions: 10,
        maxTotalRamMb: 64,
        sessionTtlMs: 30 * 60 * 1000,
        maxRequestsPerMinute: 2,
        maxRateBuckets: 5,
      });
      try {
        for (let i = 0; i < 5; i++) {
          expect(saturatedStore.checkRateLimit(`ip:heavy-${i}`, t0)).toBe(true);
          expect(saturatedStore.checkRateLimit(`ip:heavy-${i}`, t0 + 1)).toBe(true);
          expect(saturatedStore.checkRateLimit(`ip:heavy-${i}`, t0 + 2)).toBe(false);
        }
        // 6th distinct key fails closed rather than evicting any throttled bucket
        expect(saturatedStore.checkRateLimit('ip:new-6', t0 + 5)).toBe(false);
        expect(saturatedStore.activeRateBucketCount()).toBe(5);
        expect(saturatedStore.checkRateLimit('ip:heavy-0', t0 + 10)).toBe(false);
      } finally {
        saturatedStore.stop();
      }

      // (8) Expired buckets prune cleanly past 60s window
      store.purgeExpired(t0 + 61_000);
      expect(store.activeRateBucketCount()).toBe(0);
      expect(store.checkRateLimit('ip:attacker', t0 + 61_001)).toBe(true);
    } finally {
      store.stop();
    }
  });

  // ---------------------------------------------------------------------------
  // 4. 25 concurrent isolated sessions + real PNG image (sharp) synthetic load (§5 #12)
  // ---------------------------------------------------------------------------
  it('handles 25 concurrent isolated sessions and concurrent sharp image uploads with bounded memory and zero leaks', async () => {
    const ctx = createApp({
      config: makeConfig({ maxActiveSessions: 30, maxRequestsPerMinute: 500 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    const syntheticPng = (
      await sharp({
        create: { width: 64, height: 64, channels: 3, background: { r: 240, g: 240, b: 240 } },
      })
        .png()
        .toBuffer()
    ).toString('base64');

    const heapBeforeMb = process.memoryUsage().heapUsed / (1024 * 1024);
    const latencies: number[] = [];

    const results = await Promise.all(
      Array.from({ length: 25 }, async (_, idx) => {
        const agent = request.agent(ctx.app);
        const start = performance.now();
        const res = await agent.post('/api/cases/analyze').send({
          selectedLanguage: idx % 3 === 0 ? 'en-IN' : idx % 3 === 1 ? 'hi-IN' : 'bn-IN',
          adultConfirmed: true,
          text: `Synthetic load case #${idx}: municipal property tax notice due 2026-12-28.`,
          attachments:
            idx < 5
              ? [
                  {
                    filename: `notice-${idx}.png`,
                    declaredMime: 'image/png',
                    base64Data: syntheticPng,
                  },
                ]
              : [],
        });
        latencies.push(performance.now() - start);
        return { agent, res };
      })
    );

    expect(results.every((r) => r.res.status === 200)).toBe(true);
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(25);

    const case0Id = results[0].res.body.caseRecord.caseId as string;
    expect((await results[1].agent.get(`/api/cases/${case0Id}`)).status).toBe(403);
    expect((await results[0].agent.get(`/api/cases/${case0Id}`)).status).toBe(200);

    await Promise.all(results.map((r) => r.agent.delete('/api/session')));
    expect(ctx.sessionStore.activeSessionCount()).toBe(0);
    expect(ctx.sessionStore.totalEstimatedBytes()).toBe(0);

    const heapAfterMb = process.memoryUsage().heapUsed / (1024 * 1024);
    expect(percentile(latencies, 50)).toBeLessThan(2000);
    expect(percentile(latencies, 95)).toBeLessThan(5000);
    expect(heapAfterMb - heapBeforeMb).toBeLessThan(120);
  });

  // ---------------------------------------------------------------------------
  // 5. Rate limit (429), RAM ceiling (503), and TTL expiration (§5 #6)
  // ---------------------------------------------------------------------------
  it('enforces per-IP rate limiting (429), RAM ceiling (503), and session TTL expiration under burst load', async () => {
    const rateCtx = createApp({
      config: makeConfig({ maxRequestsPerMinute: 5 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(rateCtx);

    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      const r = await request(rateCtx.app).post('/api/demos/replay/civic');
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(5).every((s) => s === 429)).toBe(true);

    const ramCtx = createApp({
      config: makeConfig({ maxTotalRamMb: 0.0005 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ramCtx);

    const overCap = await request(ramCtx.app).post('/api/demos/replay/civic');
    expect(overCap.status).toBe(503);
    expect(overCap.body.error).toMatch(/memory cap/i);
    // Over-cap replay did not leave an orphaned empty replay session
    expect(ramCtx.sessionStore.activeSessionCount()).toBe(0);

    const healthAfter = await request(ramCtx.app).get('/api/health');
    expect(healthAfter.status).toBe(200);

    const ttlCtx = createApp({
      config: makeConfig({ sessionTtlMs: 25 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ttlCtx);

    const ttlAgent = request.agent(ttlCtx.app);
    const created = await ttlAgent.post('/api/demos/replay/healthcare');
    expect(created.status).toBe(200);
    const caseId = created.body.caseRecord.caseId as string;

    const purged = ttlCtx.sessionStore.purgeExpired(Date.now() + 1000);
    expect(purged).toBe(1);
    expect(ttlCtx.sessionStore.activeSessionCount()).toBe(0);
    expect((await ttlAgent.get(`/api/cases/${caseId}`)).status).toBe(404);
  });

  // ---------------------------------------------------------------------------
  // 6. Transient 503 retry recovery + real index.ts attachGracefulShutdown
  // ---------------------------------------------------------------------------
  it('recovers automatically from transient 503 on retry and executes src/server/index.ts graceful shutdown cleanly', async () => {
    let attempts = 0;
    const flakyLlm = new MockLlmClient(async (req) => {
      return withTransientRetry(
        async () => {
          attempts += 1;
          if (attempts === 1) {
            throw new Error(
              JSON.stringify({
                error: { code: 503, status: 'UNAVAILABLE', message: 'Temporary spike' },
              })
            );
          }
          return new MockLlmClient().extractLaneA(req);
        },
        { backoffMs: 5, model: 'gemini-4-hydrogen' }
      );
    });

    const ctx = createApp({ config: makeConfig(), llmClient: flakyLlm });
    contexts.push(ctx);

    const server = http.createServer(ctx.app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;

    const res = await fetch(`http://127.0.0.1:${port}/api/cases/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: `http://127.0.0.1:${port}`,
      },
      body: JSON.stringify({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: 'Synthetic notice for transient 503 recovery verification.',
      }),
    });
    expect(res.status).toBe(200);
    expect(attempts).toBe(2);

    // Exercise actual src/server/index.ts attachGracefulShutdown handler (idempotent on duplicate signals)
    let exitCode: number | null = null;
    const shutdownComplete = new Promise<void>((resolve) => {
      const shutdown = attachGracefulShutdown(server, ctx.stop, {
        forceExitTimeoutMs: 2000,
        onExit: (code) => {
          exitCode = code;
          resolve();
        },
      });
      shutdown('SIGTERM');
      shutdown('SIGINT'); // duplicate signal ignored cleanly
    });
    await shutdownComplete;
    expect(exitCode).toBe(0);
    expect(server.listening).toBe(false);
  });
});
