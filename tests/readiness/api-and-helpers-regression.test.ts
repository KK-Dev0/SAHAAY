import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import {
  evaluatePilotTextExclusion,
  isDevLoopbackOriginPair,
  parseStrictHostHeader,
  parseStrictOriginHeader,
} from '../../src/server/security/originAndPilot.js';
import {
  buildAnalyzeFailureLog,
  extractProviderErrorMetadata,
} from '../../src/server/services/analyzeDiagnostics.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';

function makeTestConfig(): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-3.5-flash-lite',
    modelStrong: 'gemini-3.5-flash-lite',
    groundingAvailable: false,
    maxActiveSessions: 20,
    maxTotalRamMb: 128,
    sessionTtlMs: 30 * 60 * 1000,
    maxRequestsPerMinute: 120,
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact: 'Synthetic Test Desk <desk@example.invalid>',
  };
}

describe('Readiness — API JSON 404 Consistency & Extracted Pure Helper Edge Cases', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('returns consistent JSON 404 with Cache-Control: no-store for unknown /api/* routes (never Express HTML 404)', async () => {
    const ctx = createApp({
      config: makeTestConfig(),
      llmClient: new MockLlmClient(),
    });
    contexts.push(ctx);

    const getRes = await request(ctx.app).get('/api/does-not-exist');
    expect(getRes.status).toBe(404);
    expect(getRes.headers['content-type']).toMatch(/application\/json/i);
    expect(getRes.headers['cache-control']).toContain('no-store');
    expect(getRes.body).toEqual({ error: 'API endpoint not found.' });

    const postRes = await request(ctx.app)
      .post('/api/does-not-exist')
      .set('Origin', 'http://127.0.0.1')
      .set('Host', '127.0.0.1')
      .send({});
    expect(postRes.status).toBe(404);
    expect(postRes.headers['content-type']).toMatch(/application\/json/i);
    expect(postRes.body).toEqual({ error: 'API endpoint not found.' });
  });

  it('strictly validates origin/host parsing edge cases (ports, userinfo, paths, IPv6, dev loopback)', () => {
    expect(parseStrictOriginHeader('https://sahaay.example.org')).toMatchObject({
      normalized: 'https://sahaay.example.org:443',
    });
    expect(parseStrictOriginHeader('http://localhost:5173')).toMatchObject({
      normalized: 'http://localhost:5173',
    });
    expect(parseStrictOriginHeader('https://user:pass@sahaay.example.org')).toBeNull();
    expect(parseStrictOriginHeader('https://sahaay.example.org/path')).toBeNull();
    expect(parseStrictOriginHeader('javascript:alert(1)')).toBeNull();
    expect(parseStrictOriginHeader('')).toBeNull();

    expect(parseStrictHostHeader('sahaay.example.org', 'https:')).toMatchObject({
      normalized: 'https://sahaay.example.org:443',
    });
    expect(parseStrictHostHeader('evil.example.com@trusted.example.com', 'https:')).toBeNull();
    expect(parseStrictHostHeader('trusted.example.com/inject', 'https:')).toBeNull();
    expect(parseStrictHostHeader(undefined, 'https:')).toBeNull();

    const originLoopback = parseStrictOriginHeader('http://localhost:5173')!;
    const hostLoopback = parseStrictHostHeader('127.0.0.1:3001', 'http:')!;
    expect(isDevLoopbackOriginPair(originLoopback.url, hostLoopback.url)).toBe(true);

    const httpsLoopback = parseStrictOriginHeader('https://localhost:5173')!;
    expect(isDevLoopbackOriginPair(httpsLoopback.url, hostLoopback.url)).toBe(false);
  });

  it('rejects out-of-scope pilot categories and sanitizes analyze failure metadata without leaking raw strings', () => {
    const indicRejection = evaluatePilotTextExclusion(
      [{ text: 'मेरा संपत्ति कर नोटिस', origin: 'LIVE_USER' }],
      'मेरा संपत्ति कर नोटिस'
    );
    expect(indicRejection?.status).toBe(400);
    expect(indicRejection?.body.excludedCategory).toBe('LANGUAGE');

    const financeRejection = evaluatePilotTextExclusion(
      [{ text: 'Give me mutual fund advice for retirement', origin: 'LIVE_USER' }],
      'Give me mutual fund advice for retirement'
    );
    expect(financeRejection?.status).toBe(403);
    expect(financeRejection?.body.excludedCategory).toBe('FINANCIAL_OR_LEGAL');

    const safeCivic = evaluatePilotTextExclusion(
      [{ text: 'Municipal property tax notice deadline 2026-12-20', origin: 'LIVE_USER' }],
      'Municipal property tax notice deadline 2026-12-20'
    );
    expect(safeCivic).toBeNull();

    // Provider error metadata strips freeform messages and rejects arbitrary non-allowlisted statuses
    const parsedMeta = extractProviderErrorMetadata(
      'Prefix {"error":{"code":503,"status":"UNAVAILABLE","message":"secret user text should never leak"}}'
    );
    expect(parsedMeta).toEqual({ providerErrorCode: 503, providerStatus: 'UNAVAILABLE' });

    const unsafeMeta = extractProviderErrorMetadata(
      '{"error":{"code":99999,"status":"custom leaked pii string"}}'
    );
    expect(unsafeMeta).toEqual({ providerErrorCode: null, providerStatus: null });

    const log = buildAnalyzeFailureLog(
      Object.assign(new Error('{"error":{"code":429,"status":"RESOURCE_EXHAUSTED"}}'), {
        name: 'ApiError',
        status: 429,
      }),
      { elapsedMs: 1234.6, hasAttachments: true }
    );
    expect(log).toMatchObject({
      event: 'SAHAAY_ANALYZE_FAILURE',
      route: '/api/cases/analyze',
      errorName: 'ApiError',
      upstreamHttpStatus: 429,
      providerErrorCode: 429,
      providerStatus: 'RESOURCE_EXHAUSTED',
      elapsedMs: 1235,
      hasAttachments: true,
    });
  });
});
