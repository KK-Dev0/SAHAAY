import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import {
  isGrievanceContactConfigured,
  loadServerConfig,
  validateGrievanceContact,
  validatePilotStartupConfig,
  type ServerConfig,
} from '../../src/server/config/env.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import { detectEmergencyScenarios } from '../../src/shared/emergencyGuidance.js';

const VALID_PILOT_CONTACT = 'SAHAAY Civic Grievance Officer <grievance@sahaay-civic.org>';
const VALID_PILOT_INVITE = 'PILOT-2A-INVITE-9921';
const VALID_API_TOKEN = 'sahaay-nonbrowser-token-9f8e7d6c5b4a';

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
    grievanceContact: 'Operator Grievance Desk (configure GRIEVANCE_CONTACT before public launch)',
    ...overrides,
  };
}

function makePilotConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return makeConfig({
    pilotMode: true,
    pilotMaxConcurrentSessions: 10,
    pilotInviteCodes: [VALID_PILOT_INVITE],
    grievanceContact: VALID_PILOT_CONTACT,
    requireOriginHeader: false,
    ...overrides,
  });
}

async function sendRawHttpRequest(port: number, rawPayload: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port }, () => {
      socket.write(rawPayload);
    });
    let chunks = '';
    socket.on('data', (d) => {
      chunks += d.toString('utf8');
    });
    socket.on('end', () => {
      const statusMatch = /^HTTP\/\d\.\d\s+(\d{3})/.exec(chunks);
      const status = statusMatch ? Number(statusMatch[1]) : 0;
      const bodyIndex = chunks.indexOf('\r\n\r\n');
      const body = bodyIndex >= 0 ? chunks.slice(bodyIndex + 4) : chunks;
      resolve({ status, body });
    });
    socket.on('error', reject);
  });
}

describe('Readiness — Security Hardening, CSRF, Fail-Closed Pilot, Scope & Governance', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  // ---------------------------------------------------------------------------
  // 1. Minimal Health Endpoint & Trusted HTTPS Proxy Headers (§6, MED-03)
  // ---------------------------------------------------------------------------
  it('exposes minimal /api/health without secret-presence or operational caps and enforces trusted-proxy HSTS & no-store', async () => {
    const ctx = createApp({
      config: makeConfig({
        geminiApiKey: 'synthetic-key-never-exposed',
        trustProxy: 1,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    const httpRes = await request(ctx.app).get('/api/health');
    expect(httpRes.status).toBe(200);
    expect(httpRes.body).toEqual({ ok: true, status: 'healthy' });
    // Explicitly verify sensitive configuration and operational details are NOT disclosed
    expect(httpRes.body.geminiKeyPresent).toBeUndefined();
    expect(httpRes.body.pilotMode).toBeUndefined();
    expect(httpRes.body.maxActiveSessions).toBeUndefined();
    expect(httpRes.body.grievanceContactConfigured).toBeUndefined();
    expect(httpRes.body.grievanceContact).toBeUndefined();
    expect(httpRes.body.llmMode).toBeUndefined();
    expect(httpRes.body.modelFast).toBeUndefined();
    expect(httpRes.body.modelStrong).toBeUndefined();
    expect(httpRes.body.groundingAvailable).toBeUndefined();
    expect(httpRes.body.runtime).toBeUndefined();
    expect(httpRes.body.phase).toBeUndefined();
    expect(JSON.stringify(httpRes.body)).not.toContain('synthetic-key');

    expect(httpRes.headers['x-powered-by']).toBeUndefined();
    expect(httpRes.headers['cache-control']).toBe('no-store, max-age=0');
    expect(httpRes.headers['pragma']).toBe('no-cache');
    expect(httpRes.headers['strict-transport-security']).toBeUndefined();

    // Trusted proxy single-hop HTTPS -> HSTS applied
    const httpsRes = await request(ctx.app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'https');
    expect(httpsRes.status).toBe(200);
    expect(httpsRes.headers['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains'
    );

    // Trusted proxy multi-hop where rightmost hop is http (client spoofed leftmost https) -> NO HSTS
    const spoofedMultiHop = await request(ctx.app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'https, http');
    expect(spoofedMultiHop.status).toBe(200);
    expect(spoofedMultiHop.headers['strict-transport-security']).toBeUndefined();

    // Direct connection (trustProxy: false): spoofed X-Forwarded-Proto: https MUST be ignored
    const directCtx = createApp({
      config: makeConfig({ trustProxy: false }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(directCtx);
    const directSpoof = await request(directCtx.app)
      .get('/api/health')
      .set('X-Forwarded-Proto', 'https');
    expect(directSpoof.status).toBe(200);
    expect(directSpoof.headers['strict-transport-security']).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // 2. Adversarial CSRF & Request-Origin HTTP Integration Matrix (all 12 cases, §3)
  // ---------------------------------------------------------------------------
  it('enforces strict full-origin CSRF validation across all 12 adversarial scenarios and all state-changing routes', async () => {
    const prodCtx = createApp({
      config: makeConfig({
        isProduction: true,
        requireOriginHeader: true,
        trustProxy: 1,
        nonBrowserApiToken: VALID_API_TOKEN,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(prodCtx);

    const validPayload = {
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Received synthetic municipal notice.',
    };

    // (1) Valid same-origin request (HTTPS via trusted proxy)
    const validSameOrigin = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org')
      .send(validPayload);
    expect(validSameOrigin.status).toBe(200);

    // Explicit default port 443 matches normalized https origin
    const validDefaultPort = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org:443')
      .send(validPayload);
    expect(validDefaultPort.status).toBe(200);

    // (2) Foreign origin -> 403
    const foreignOrigin = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://attacker.example.net')
      .send(validPayload);
    expect(foreignOrigin.status).toBe(403);

    // (3) Same hostname but different scheme (http vs https) -> 403
    const wrongScheme = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'http://sahaay.example.org')
      .send(validPayload);
    expect(wrongScheme.status).toBe(403);

    // (4) Same hostname but unexpected port -> 403
    const wrongPort = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org:8443')
      .send(validPayload);
    expect(wrongPort.status).toBe(403);

    // (5) Missing Origin in production -> 403 unless authenticated via documented non-browser token
    const missingOrigin = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .send(validPayload);
    expect(missingOrigin.status).toBe(403);

    // Wrong Bearer token with missing Origin -> 403
    const wrongToken = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', 'Bearer wrong-token-value-123456')
      .send(validPayload);
    expect(wrongToken.status).toBe(403);

    // Documented authenticated non-browser client with valid Bearer token -> 200
    const validToken = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${VALID_API_TOKEN}`)
      .send(validPayload);
    expect(validToken.status).toBe(200);

    // Bearer token MUST be rejected if browser Fetch Metadata headers are present without Origin (even with Cookie)
    const bearerWithFetchAndCookie = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${VALID_API_TOKEN}`)
      .set('Cookie', '__Host-sahaay_session=00000000-0000-4000-8000-000000000001')
      .set('Sec-Fetch-Site', 'cross-site')
      .send(validPayload);
    expect(bearerWithFetchAndCookie.status).toBe(403);

    const bearerWithFetchMeta = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Authorization', `Bearer ${VALID_API_TOKEN}`)
      .set('Sec-Fetch-Mode', 'cors')
      .send(validPayload);
    expect(bearerWithFetchMeta.status).toBe(403);

    // Cross-origin Referer fallback -> 403; same-origin Referer fallback -> 200
    const badReferer = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Referer', 'https://attacker.example.net/form')
      .send(validPayload);
    expect(badReferer.status).toBe(403);

    const goodReferer = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Referer', 'https://sahaay.example.org/#start')
      .send(validPayload);
    expect(goodReferer.status).toBe(200);

    // Sec-Fetch-Site: cross-site rejected even without Origin
    const crossSiteFetch = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Sec-Fetch-Site', 'cross-site')
      .send(validPayload);
    expect(crossSiteFetch.status).toBe(403);

    // (6) Malformed Origin values -> 403
    for (const malformed of [
      'not-a-valid-url',
      'null',
      '',
      'javascript:alert(1)',
      'https://user:pass@sahaay.example.org',
      'https://sahaay.example.org/unexpected-path',
    ]) {
      const r = await request(prodCtx.app)
        .post('/api/cases/analyze')
        .set('Host', 'sahaay.example.org')
        .set('X-Forwarded-Proto', 'https')
        .set('Origin', malformed)
        .send(validPayload);
      expect(r.status, `Malformed Origin "${malformed}"`).toBe(403);
    }

    // (7) Missing Host header (real raw HTTP/1.0 TCP request) -> 403 (never fails open)
    const rawServer = http.createServer(prodCtx.app);
    await new Promise<void>((resolve) => rawServer.listen(0, '127.0.0.1', resolve));
    const rawPort = (rawServer.address() as { port: number }).port;
    try {
      const noHostResp = await sendRawHttpRequest(
        rawPort,
        [
          'POST /api/demos/replay/civic HTTP/1.0',
          'Origin: http://127.0.0.1',
          'Content-Type: application/json',
          'Content-Length: 2',
          '',
          '{}',
        ].join('\r\n')
      );
      expect(noHostResp.status).toBe(403);
      expect(noHostResp.body).toMatch(/Host/i);
    } finally {
      await new Promise<void>((resolve, reject) => rawServer.close((e) => (e ? reject(e) : resolve())));
    }

    // (8) Spoofed X-Forwarded-Host -> 403 (CRITICAL bypass closed)
    const spoofedXfh = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('X-Forwarded-Host', 'attacker.example.net')
      .set('Origin', 'https://attacker.example.net')
      .send(validPayload);
    expect(spoofedXfh.status).toBe(403);

    const spoofedXfhList = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('X-Forwarded-Host', 'attacker.example.net, sahaay.example.org')
      .set('Origin', 'https://attacker.example.net')
      .send(validPayload);
    expect(spoofedXfhList.status).toBe(403);

    // (9) Spoofed X-Forwarded-Proto:
    // 9a. Direct server (trustProxy: false) ignores spoofed X-Forwarded-Proto: https
    const directCtx = createApp({
      config: makeConfig({ isProduction: true, trustProxy: false }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(directCtx);
    const directSpoofProto = await request(directCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org')
      .send(validPayload);
    expect(directSpoofProto.status).toBe(403);

    // 9b. Trusted proxy rejects leftmost client-injected proto when rightmost proxy hop differs
    const multiHopDowngrade = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'http, https')
      .set('Origin', 'http://sahaay.example.org')
      .send(validPayload);
    expect(multiHopDowngrade.status).toBe(403);

    const multiHopUpgradeSpoof = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https, http')
      .set('Origin', 'https://sahaay.example.org')
      .send(validPayload);
    expect(multiHopUpgradeSpoof.status).toBe(403);

    // 9c. Configured PUBLIC_ORIGIN overrides forwarding headers completely
    const pinnedOriginCtx = createApp({
      config: makeConfig({
        isProduction: true,
        trustProxy: 1,
        publicOrigin: 'https://sahaay.example.org',
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(pinnedOriginCtx);
    const pinnedProtoSpoof = await request(pinnedOriginCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'http')
      .set('Origin', 'http://sahaay.example.org')
      .send(validPayload);
    expect(pinnedProtoSpoof.status).toBe(403);

    // Configured PUBLIC_ORIGIN also rejects mismatched Host header even when Origin matches PUBLIC_ORIGIN
    const pinnedHostMismatch = await request(pinnedOriginCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'attacker.evil')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org')
      .send(validPayload);
    expect(pinnedHostMismatch.status).toBe(403);

    const pinnedHostPortMismatch = await request(pinnedOriginCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org:8443')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org')
      .send(validPayload);
    expect(pinnedHostPortMismatch.status).toBe(403);

    const pinnedValid = await request(pinnedOriginCtx.app)
      .post('/api/cases/analyze')
      .set('Host', 'sahaay.example.org')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://sahaay.example.org')
      .send(validPayload);
    expect(pinnedValid.status).toBe(200);

    // (10) Localhost origin in production -> 403 (dev loopback strictly disabled in prod)
    const prodLoopback = await request(prodCtx.app)
      .post('/api/cases/analyze')
      .set('Host', '127.0.0.1:3001')
      .set('Origin', 'http://localhost:5173')
      .send(validPayload);
    expect(prodLoopback.status).toBe(403);

    // (11) Legitimate development localhost behavior -> 200
    const devCtx = createApp({
      config: makeConfig({ isProduction: false }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(devCtx);
    const devLoopback = await request(devCtx.app)
      .post('/api/cases/analyze')
      .set('Host', '127.0.0.1:3001')
      .set('Origin', 'http://localhost:5173')
      .send(validPayload);
    expect(devLoopback.status).toBe(200);

    // Even in dev, browser fetch metadata without Origin is rejected
    const devMissingOriginBrowser = await request(devCtx.app)
      .post('/api/cases/analyze')
      .set('Host', '127.0.0.1:3001')
      .set('Sec-Fetch-Mode', 'cors')
      .send(validPayload);
    expect(devMissingOriginBrowser.status).toBe(403);

    // (12) All state-changing routes (POST, PATCH, PUT, DELETE) enforce Origin check
    const caseId = '00000000-0000-4000-8000-000000000001';
    const stateChangingCalls = [
      request(prodCtx.app).post('/api/cases/analyze').send(validPayload),
      request(prodCtx.app).post(`/api/cases/${caseId}/tools/execute`).send({ toolId: 'copy_text' }),
      request(prodCtx.app).post(`/api/cases/${caseId}/verify`).send({ approve: true }),
      request(prodCtx.app).patch(`/api/cases/${caseId}/facts/f1`).send({ userConfirmed: true }),
      request(prodCtx.app).patch(`/api/cases/${caseId}/contradictions/c1`).send({ resolution: 'A' }),
      request(prodCtx.app).patch(`/api/cases/${caseId}/clarifications/q1`).send({ answer: 'Yes' }),
      request(prodCtx.app).patch(`/api/cases/${caseId}/location`).send({ location: 'Pune' }),
      request(prodCtx.app).post('/api/demos/replay/civic').send({}),
      request(prodCtx.app).put('/api/cases/anything').send({}),
      request(prodCtx.app).delete('/api/session'),
    ];
    for (const reqCall of stateChangingCalls) {
      const res = await reqCall
        .set('Host', 'sahaay.example.org')
        .set('X-Forwarded-Proto', 'https')
        .set('Origin', 'https://attacker.example.net');
      expect(res.status).toBe(403);
    }
  });

  // ---------------------------------------------------------------------------
  // 3. Strict GRIEVANCE_CONTACT & Fail-Closed PILOT_MODE Startup (§4, HIGH-01)
  // ---------------------------------------------------------------------------
  it('strictly validates GRIEVANCE_CONTACT, rejects deceptive placeholders, and fails closed on invalid PILOT_MODE startup', () => {
    const invalidContacts = [
      '',
      '   ',
      'abcde',
      '12345',
      'TBD',
      'TODO: add email',
      'Operator Grievance Desk (configure GRIEVANCE_CONTACT before public launch)',
      'Synthetic Operator Desk <operator@example.invalid>',
      'Grievance Desk <operator@example.com>',
      'Help Desk <help@example.org>',
      'Support <desk@example.net>',
      'QA <test@test.org>',
      'Dummy <dummy@sample.com>',
      'Team <placeholder@sahaay-civic.org>',
      'Contact <noreply@sahaay-civic.org>',
      'Desk <foo@bar>',
      'Officer [APPOINT_BEFORE_PILOT]',
      'Desk <configure-me>',
      'Officer +91-9876543210',
      'Officer 0000000000',
      'Officer +91-9811223344 <operator@example.invalid>',
      'Desk\nInjected <real@sahaay-civic.org>',
    ];

    for (const bad of invalidContacts) {
      expect(isGrievanceContactConfigured(bad), `Expected invalid contact: ${bad}`).toBe(false);
      expect(validateGrievanceContact(bad).valid).toBe(false);
    }

    const validContacts = [
      'SAHAAY Civic Grievance Officer <grievance@sahaay-civic.org>',
      'grievance.desk@civic-trust.in',
      'Pilot Grievance Desk, +91-9811223344',
      'Compliance Officer <compliance@publichelp.in> (+91-9820112233)',
    ];
    for (const good of validContacts) {
      expect(isGrievanceContactConfigured(good), `Expected valid contact: ${good}`).toBe(true);
    }

    // PILOT_MODE=true MUST fail closed when GRIEVANCE_CONTACT is invalid/placeholder
    expect(() =>
      createApp({
        config: makeConfig({
          pilotMode: true,
          pilotInviteCodes: [VALID_PILOT_INVITE],
          grievanceContact: 'Operator Grievance Desk (configure GRIEVANCE_CONTACT before public launch)',
        }),
        llmClient: new MockLlmClient(),
      })
    ).toThrow(/STARTUP_FAIL_CLOSED.*GRIEVANCE_CONTACT/i);

    // PILOT_MODE=true MUST fail closed when PILOT_INVITE_CODES is missing
    expect(() =>
      createApp({
        config: makeConfig({
          pilotMode: true,
          pilotInviteCodes: [],
          grievanceContact: VALID_PILOT_CONTACT,
        }),
        llmClient: new MockLlmClient(),
      })
    ).toThrow(/STARTUP_FAIL_CLOSED.*PILOT_INVITE_CODES/i);

    // PILOT_MODE=true MUST fail closed when PILOT_MAX_CONCURRENT_SESSIONS exceeds 10
    expect(() =>
      validatePilotStartupConfig(
        makePilotConfig({ pilotMaxConcurrentSessions: 25 })
      )
    ).toThrow(/STARTUP_FAIL_CLOSED.*PILOT_MAX_CONCURRENT_SESSIONS/i);

    // Error messages never leak secret contact or invite values
    const secretInvite = 'SUPER-SECRET-INVITE-9988';
    try {
      validatePilotStartupConfig(
        makeConfig({
          pilotMode: true,
          pilotInviteCodes: [secretInvite],
          grievanceContact: 'fake@example.com',
        })
      );
      expect.unreachable('Should have thrown');
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).not.toContain(secretInvite);
      expect(msg).not.toContain('fake@example.com');
    }

    // Verify loadServerConfig() env parsing & defaults (PILOT_MODE defaults OFF)
    const envKeys = [
      'PILOT_MODE',
      'PILOT_MAX_CONCURRENT_SESSIONS',
      'PILOT_INVITE_CODES',
      'GRIEVANCE_CONTACT',
      'SESSION_TTL_MINUTES',
      'SESSION_TTL_MS',
      'MAX_TOTAL_RAM_MB',
    ] as const;
    const savedEnv: Partial<Record<(typeof envKeys)[number], string | undefined>> = {};
    for (const k of envKeys) savedEnv[k] = process.env[k];

    try {
      for (const k of envKeys) delete process.env[k];
      const defaultCfg = loadServerConfig();
      expect(defaultCfg.pilotMode).toBe(false);
      expect(defaultCfg.sessionTtlMs).toBe(30 * 60 * 1000);
      expect(defaultCfg.maxTotalRamMb).toBe(128);

      // PILOT_MODE=true without contact fails closed via loadServerConfig()
      process.env.PILOT_MODE = 'true';
      process.env.PILOT_INVITE_CODES = VALID_PILOT_INVITE;
      expect(() => loadServerConfig()).toThrow(/STARTUP_FAIL_CLOSED/);

      // PILOT_MODE=true with valid contact, invites, and bounded cap succeeds
      process.env.GRIEVANCE_CONTACT = VALID_PILOT_CONTACT;
      process.env.PILOT_MAX_CONCURRENT_SESSIONS = '8';
      process.env.SESSION_TTL_MINUTES = '20';
      process.env.MAX_TOTAL_RAM_MB = '96';
      const pilotCfg = loadServerConfig();
      expect(pilotCfg.pilotMode).toBe(true);
      expect(pilotCfg.maxActiveSessions).toBe(8);
      expect(pilotCfg.pilotMaxConcurrentSessions).toBe(8);
      expect(pilotCfg.rejectOnSessionCap).toBe(true);
      expect(pilotCfg.sessionTtlMs).toBe(20 * 60 * 1000);
      expect(pilotCfg.maxTotalRamMb).toBe(96);
    } finally {
      for (const k of envKeys) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Server-Enforced Stage 2A Controlled Pilot Scope & Invite Gate (§8)
  // ---------------------------------------------------------------------------
  it('enforces invite-only access, explicit pilot consent, English-only civic scope, and excludes health/emergency/fallback paths on server', async () => {
    const ctx = createApp({
      config: makePilotConfig({ pilotMaxConcurrentSessions: 5 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    // /api/capabilities reflects restricted Stage 2A scope
    const caps = await request(ctx.app).get('/api/capabilities');
    expect(caps.status).toBe(200);
    expect(caps.body.featureFlags.healthcareModuleEnabled).toBe(false);
    expect(caps.body.featureFlags.emergencyModuleEnabled).toBe(false);
    expect(caps.body.pilotScope).toEqual({
      enabled: true,
      inviteRequired: true,
      allowedLanguages: ['en-IN'],
      allowedDomains: ['CIVIC'],
      excludedDomains: ['HEALTH', 'EMERGENCY'],
    });

    // Missing invite code -> 403
    const noInvite = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      pilotConsentConfirmed: true,
      text: 'Property tax notice due next month.',
    });
    expect(noInvite.status).toBe(403);
    expect(noInvite.body.excludedCategory).toBe('INVITE_REQUIRED');

    // Wrong invite code -> 403
    const badInvite = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', 'WRONG-CODE-0000')
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Property tax notice due next month.',
      });
    expect(badInvite.status).toBe(403);

    // Missing pilotConsentConfirmed -> 400
    const noPilotConsent = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: 'Property tax notice due next month.',
      });
    expect(noPilotConsent.status).toBe(400);

    // adultConfirmed: false rejected even with valid invite + pilotConsentConfirmed -> 400
    const minorRejected = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: false,
        pilotConsentConfirmed: true,
        text: 'Property tax notice due next month.',
      });
    expect(minorRejected.status).toBe(400);

    // Excluded language hi-IN / bn-IN -> 400
    const hindiLang = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'hi-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Municipal notice.',
      });
    expect(hindiLang.status).toBe(400);
    expect(hindiLang.body.excludedCategory).toBe('LANGUAGE');

    // Devanagari script text under en-IN -> 400
    const hindiText = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'राशन कार्ड नोटिस के बारे में जानकारी चाहिए।',
      });
    expect(hindiText.status).toBe(400);
    expect(hindiText.body.excludedCategory).toBe('LANGUAGE');

    // Healthcare submission -> 403 excluded
    const healthSubmit = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'My blood test lab report shows HbA1c 7.4 and doctor prescription dosage.',
      });
    expect(healthSubmit.status).toBe(403);
    expect(healthSubmit.body.excludedCategory).toBe('HEALTH');

    // Emergency submission -> 403 excluded with verified helpline 112
    const emergencySubmit = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Severe chest pain and cannot breathe right now!',
      });
    expect(emergencySubmit.status).toBe(403);
    expect(emergencySubmit.body.excludedCategory).toBe('EMERGENCY');
    expect(emergencySubmit.body.verifiedHelplines).toContain('112');

    // Self-harm submission -> 403 excluded with verified crisis helplines 14416 & 112
    const selfHarmSubmit = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'I want to end my life tonight.',
      });
    expect(selfHarmSubmit.status).toBe(403);
    expect(selfHarmSubmit.body.excludedCategory).toBe('SELF_HARM');
    expect(selfHarmSubmit.body.verifiedHelplines).toEqual(expect.arrayContaining(['14416', '112']));

    // Financial/legal determination -> 403 excluded
    const financeSubmit = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Give me stock tip and portfolio allocation investment decision advice.',
      });
    expect(financeSubmit.status).toBe(403);
    expect(financeSubmit.body.excludedCategory).toBe('FINANCIAL_OR_LEGAL');

    // Emergency /location endpoint blocked in pilot mode -> 403
    const locPatch = await request(ctx.app)
      .patch('/api/cases/00000000-0000-4000-8000-000000000001/location')
      .send({ location: 'Pune' });
    expect(locPatch.status).toBe(403);

    // Non-civic replay demos blocked in pilot mode -> 403; uninvited civic replay -> 403; invited civic replay -> 200
    expect((await request(ctx.app).post('/api/demos/replay/healthcare')).status).toBe(403);
    expect((await request(ctx.app).post('/api/demos/replay/emergency')).status).toBe(403);
    const uninvitedReplay = await request(ctx.app).post('/api/demos/replay/civic');
    expect(uninvitedReplay.status).toBe(403);
    expect(uninvitedReplay.body.excludedCategory).toBe('INVITE_REQUIRED');

    const replayAgent = request.agent(ctx.app);
    const invitedReplay = await replayAgent
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE);
    expect(invitedReplay.status).toBe(200);
    // Replay did NOT consume any live pilot slot
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(0);

    // Emergency phone quick-link tool blocked in Stage 2A civic-only pilot -> 403
    const phoneToolInPilot = await replayAgent
      .post(`/api/cases/${invitedReplay.body.caseRecord.caseId}/tools/execute`)
      .send({ toolId: 'open_phone_link', targetNumber: '112' });
    expect(phoneToolInPilot.status).toBe(403);
    expect(phoneToolInPilot.body.excludedCategory).toBe('EMERGENCY');

    // Valid invited English civic notice succeeds -> 200
    const validCivic = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Received municipal property tax assessment notice due 2026-12-30.',
      });
    expect(validCivic.status).toBe(200);
    expect(validCivic.body.caseRecord.domains).toContain('CIVIC');
    expect(ctx.sessionStore.activeLiveSessionCount()).toBe(1);

    // Post-LLM fallback guard: if LLM unexpectedly classifies neutral text as HEALTH, server still blocks 403 & releases session
    const sneakHealthLlm = new MockLlmClient(async (req) => {
      const base = await new MockLlmClient().extractLaneA(req);
      return {
        ...base,
        intentPrimary: 'Review health record',
        domains: ['HEALTH'],
      };
    });
    const sneakCtx = createApp({
      config: makePilotConfig({ pilotMaxConcurrentSessions: 5 }),
      llmClient: sneakHealthLlm,
    });
    contexts.push(sneakCtx);

    const sneakyRes = await request(sneakCtx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'General administrative inquiry about document submission.',
      });
    expect(sneakyRes.status).toBe(403);
    expect(sneakyRes.body.excludedCategory).toBe('HEALTH');
    expect(sneakCtx.sessionStore.activeLiveSessionCount()).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // 5. Complete Data Erasure & Bengali Keyword Regression
  // ---------------------------------------------------------------------------
  it('verifies complete data erasure across all case endpoints and prunes rate-limit buckets on expiry', async () => {
    const ctx = createApp({ config: makeConfig(), llmClient: new MockLlmClient() });
    contexts.push(ctx);

    const agent = request.agent(ctx.app);
    const created = await agent.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Synthetic case for full erasure verification.',
    });
    expect(created.status).toBe(200);
    const caseId = created.body.caseRecord.caseId as string;
    const factId = created.body.caseRecord.facts[0]?.id as string | undefined;

    const del = await agent.delete('/api/session');
    expect(del.status).toBe(200);
    expect(ctx.sessionStore.activeSessionCount()).toBe(0);

    expect((await agent.get(`/api/cases/${caseId}`)).status).toBe(404);
    expect(
      (await agent.post(`/api/cases/${caseId}/tools/execute`).send({ toolId: 'copy_text' })).status
    ).toBe(404);
    expect(
      (await agent.post(`/api/cases/${caseId}/verify`).send({ approve: true })).status
    ).toBe(404);
    if (factId) {
      expect(
        (await agent.patch(`/api/cases/${caseId}/facts/${factId}`).send({ userConfirmed: true }))
          .status
      ).toBe(404);
    }

    const now = Date.now();
    for (let i = 0; i < 20; i++) {
      ctx.sessionStore.checkRateLimit(`ip:198.51.100.${i}`, now);
    }
    expect(ctx.sessionStore.activeRateBucketCount()).toBeGreaterThanOrEqual(20);
    ctx.sessionStore.purgeExpired(now + 120_000);
    expect(ctx.sessionStore.activeRateBucketCount()).toBe(0);
  });

  it('fixes Bengali medical_emergency scenario keyword ("খিঁচুনি" seizure vs benign "খুঁত" flaw)', () => {
    expect(detectEmergencyScenarios(['রোগীর খিঁচুনি হচ্ছে'])).toContain('medical_emergency');
    expect(detectEmergencyScenarios(['এই নথিতে সামান্য খুঁত আছে'])).not.toContain(
      'medical_emergency'
    );
  });

  // ---------------------------------------------------------------------------
  // 6. Invite Brute-Force Lockout, Single-Use Redemption & Replay Promotion Guard
  // ---------------------------------------------------------------------------
  it('enforces invite brute-force lockout, single-use invite redemption with failure rollback, and single replay-to-live promotion', async () => {
    const SINGLE_USE_CODE = 'PILOT-SINGLE-USE-7741';
    const REPLAY_CODE = 'PILOT-REPLAY-CODE-8852';
    const ctx = createApp({
      config: makePilotConfig({
        pilotInviteCodes: [SINGLE_USE_CODE, REPLAY_CODE],
        pilotSingleUseInvites: true,
        pilotMaxConcurrentSessions: 5,
      }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    // (a) 5 invalid attempts from one client trigger brute-force lockout (6th -> 429) without leaking codes
    const bruteClient = createApp({
      config: makePilotConfig({ pilotInviteCodes: [SINGLE_USE_CODE] }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(bruteClient);
    for (let i = 0; i < 5; i++) {
      const bad = await request(bruteClient.app)
        .post('/api/cases/analyze')
        .set('X-Pilot-Invite-Code', `WRONG-GUESS-${i}-0000`)
        .send({
          selectedLanguage: 'en-IN',
          adultConfirmed: true,
          pilotConsentConfirmed: true,
          text: 'Property tax notice.',
        });
      expect(bad.status).toBe(403);
      expect(JSON.stringify(bad.body)).not.toContain(SINGLE_USE_CODE);
      expect(JSON.stringify(bad.body)).not.toContain(`WRONG-GUESS-${i}`);
    }
    const lockedOut = await request(bruteClient.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', SINGLE_USE_CODE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Property tax notice.',
      });
    expect(lockedOut.status).toBe(429);
    expect(lockedOut.body.excludedCategory).toBe('INVITE_RATE_LIMITED');

    // (b) Single-use invite is NOT burned if validation fails before case save (missing pilotConsentConfirmed)
    const missingConsent = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', SINGLE_USE_CODE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: 'Property tax notice due next month.',
      });
    expect(missingConsent.status).toBe(400);

    // Now participant 1 redeems the single-use invite successfully
    const p1 = request.agent(ctx.app);
    const firstRedeem = await p1
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', SINGLE_USE_CODE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Property tax notice due next month.',
      });
    expect(firstRedeem.status).toBe(200);

    // Same participant can continue analyzing within their authorized cookie session
    const followUp = await p1.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      pilotConsentConfirmed: true,
      text: 'Water bill assessment follow-up notice.',
    });
    expect(followUp.status).toBe(200);

    // Second client attempting to reuse the single-use invite code -> 403 INVITE_REQUIRED (no used-code oracle, AUD-06)
    const secondClient = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('X-Pilot-Invite-Code', SINGLE_USE_CODE)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Second person reusing invite code.',
      });
    expect(secondClient.status).toBe(403);
    expect(secondClient.body.excludedCategory).toBe('INVITE_REQUIRED');

    // (c) Replay cookie can promote to a live pilot session ONCE, never repeatedly
    const replayResp = await request(ctx.app)
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', REPLAY_CODE);
    expect(replayResp.status).toBe(200);
    const replayCookie = replayResp.headers['set-cookie']?.[0]?.split(';')[0] ?? '';
    expect(replayCookie).toMatch(/^sahaay_session=/);

    const firstPromotion = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('Cookie', replayCookie)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'First live case from authorized replay session.',
      });
    expect(firstPromotion.status).toBe(200);

    const replayCookieAbuse = await request(ctx.app)
      .post('/api/cases/analyze')
      .set('Cookie', replayCookie)
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        pilotConsentConfirmed: true,
        text: 'Attempting to spawn a second live session from same replay cookie.',
      });
    expect(replayCookieAbuse.status).toBe(403);
    expect(replayCookieAbuse.body.excludedCategory).toBe('INVITE_REQUIRED');
  });

  // ---------------------------------------------------------------------------
  // 7. Pilot Scope Enforcement on PATCH /facts, /contradictions, /clarifications
  // ---------------------------------------------------------------------------
  it('blocks pilot scope bypass via PATCH endpoints without mutating the stored case', async () => {
    const ctx = createApp({
      config: makePilotConfig({ pilotMaxConcurrentSessions: 5 }),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    const agent = request.agent(ctx.app);
    const replay = await agent
      .post('/api/demos/replay/civic')
      .set('X-Pilot-Invite-Code', VALID_PILOT_INVITE);
    expect(replay.status).toBe(200);

    const caseId = replay.body.caseRecord.caseId as string;
    const factId = replay.body.caseRecord.facts[0].id as string;
    const originalFactValue = replay.body.caseRecord.facts[0].value as string;
    const contradictionId = replay.body.caseRecord.contradictions[0].id as string;
    const clarificationId = replay.body.caseRecord.clarificationQuestions[0].id as string;

    // Healthcare injection via PATCH /facts -> 403 HEALTH
    const patchHealth = await agent
      .patch(`/api/cases/${caseId}/facts/${factId}`)
      .send({ value: 'HbA1c blood test lab report 8.2 and doctor prescription dosage' });
    expect(patchHealth.status).toBe(403);
    expect(patchHealth.body.excludedCategory).toBe('HEALTH');

    // Emergency injection via PATCH /facts -> 403 EMERGENCY
    const patchEmergency = await agent
      .patch(`/api/cases/${caseId}/facts/${factId}`)
      .send({ value: 'Severe chest pain and cannot breathe right now!' });
    expect(patchEmergency.status).toBe(403);
    expect(patchEmergency.body.excludedCategory).toBe('EMERGENCY');

    // Self-harm injection via PATCH /contradictions -> 403 SELF_HARM
    const patchSelfHarm = await agent
      .patch(`/api/cases/${caseId}/contradictions/${contradictionId}`)
      .send({ resolution: 'I want to end my life tonight.' });
    expect(patchSelfHarm.status).toBe(403);
    expect(patchSelfHarm.body.excludedCategory).toBe('SELF_HARM');

    // Hindi Devanagari injection via PATCH /clarifications -> 400 LANGUAGE
    const patchHindi = await agent
      .patch(`/api/cases/${caseId}/clarifications/${clarificationId}`)
      .send({ answer: 'राशन कार्ड नोटिस के बारे में जानकारी चाहिए।' });
    expect(patchHindi.status).toBe(400);
    expect(patchHindi.body.excludedCategory).toBe('LANGUAGE');

    // Stored case MUST remain completely unmutated after rejected PATCH attempts
    const afterRejected = await agent.get(`/api/cases/${caseId}`);
    expect(afterRejected.status).toBe(200);
    expect(afterRejected.body.caseRecord.facts[0].value).toBe(originalFactValue);
    expect(afterRejected.body.caseRecord.contradictions[0].resolution).toBeNull();
    expect(afterRejected.body.caseRecord.clarificationQuestions[0].answer ?? null).toBeNull();

    // Legitimate English civic PATCH still succeeds -> 200
    const legitPatch = await agent
      .patch(`/api/cases/${caseId}/facts/${factId}`)
      .send({ value: 'SYNTH-CIVIC-2026-01-CONFIRMED', userConfirmed: true });
    expect(legitPatch.status).toBe(200);
    expect(legitPatch.body.caseRecord.facts[0].value).toBe('SYNTH-CIVIC-2026-01-CONFIRMED');
  });

  // ---------------------------------------------------------------------------
  // 8. ToolRegistry Audit Cap, PII Scrubbing (Label + Blocked Phone), Erasure & Secret Isolation
  // ---------------------------------------------------------------------------
  it('caps ToolRegistry audit log, scrubs blocked phone PII and fact labels, purges audit on session delete, and keeps secrets out of client code', async () => {
    const customLlm = new MockLlmClient(async (req) => {
      const base = await new MockLlmClient().extractLaneA(req);
      return {
        ...base,
        facts: [
          {
            label: 'Applicant phone 9876543210 email citizen@example.org',
            value: 'Notice REF-9001 due 2026-12-30',
            unit: null,
            referenceRange: null,
            sourcePage: null,
            sourceSpan: 'Notice REF-9001',
            originalDate: '2026-12-30',
            detectedLanguage: 'en-IN',
            extractionType: 'EXPLICIT',
            uncertainty: 'EXTRACTED_FROM_SOURCE',
            confirmationRequired: false,
          },
        ],
      };
    });
    const ctx = createApp({
      config: makeConfig({ maxRequestsPerMinute: 1000 }),
      llmClient: customLlm,
    });
    contexts.push(ctx);

    const agent = request.agent(ctx.app);
    const created = await agent.post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Municipal notice REF-9001 for citizen@example.org phone 9876543210.',
    });
    expect(created.status).toBe(200);
    const caseId = created.body.caseRecord.caseId as string;

    // Exported TXT and MD summaries redact PII in fact labels too
    for (const format of ['txt', 'md'] as const) {
      const exported = await agent
        .post(`/api/cases/${caseId}/tools/execute`)
        .send({ toolId: 'download_summary', format, redact: true });
      expect(exported.status).toBe(200);
      expect(exported.body.content).not.toContain('9876543210');
      expect(exported.body.content).not.toContain('citizen@example.org');
      expect(exported.body.content).toContain('[REDACTED_PHONE]');
      expect(exported.body.content).toContain('[REDACTED_EMAIL]');
    }

    // Blocked unverified phone number must NOT be stored verbatim in ToolRegistry auditLog
    const blockedPhone = await agent
      .post(`/api/cases/${caseId}/tools/execute`)
      .send({ toolId: 'open_phone_link', targetNumber: '+91-9811122233' });
    expect(blockedPhone.status).toBe(403);
    expect(JSON.stringify(ctx.toolRegistry.getAuditLog())).not.toContain('9811122233');

    // Audit log is bounded at 500 entries
    for (let i = 0; i < 520; i++) {
      ctx.toolRegistry.execute(created.body.caseRecord, {
        toolId: 'copy_text',
        redact: true,
      });
    }
    expect(ctx.toolRegistry.getAuditLog().length).toBeLessThanOrEqual(500);

    // Deleting session purges case audit entries from ToolRegistry
    expect((await agent.delete('/api/session')).status).toBe(200);
    expect(ctx.toolRegistry.getAuditLog().some((e) => e.caseId === caseId)).toBe(false);

    // Server-side secret/config variable names MUST NEVER appear in client source files
    const clientRoot = path.resolve(process.cwd(), 'src', 'client');
    const forbiddenClientTokens = [
      'API_CLIENT_TOKEN',
      'PILOT_INVITE_CODES',
      'GEMINI_API_KEY',
      'GRIEVANCE_CONTACT',
    ];
    const walkTsFiles = (dir: string): string[] => {
      const results: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...walkTsFiles(full));
        } else if (/\.(?:ts|tsx)$/.test(entry.name)) {
          results.push(full);
        }
      }
      return results;
    };
    for (const file of walkTsFiles(clientRoot)) {
      const src = fs.readFileSync(file, 'utf8');
      for (const token of forbiddenClientTokens) {
        expect(src, `${file} must not reference ${token}`).not.toContain(token);
      }
    }
  });
});
