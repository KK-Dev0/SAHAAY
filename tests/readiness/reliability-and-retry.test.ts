import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import { loadServerConfig, type ServerConfig } from '../../src/server/config/env.js';
import {
  GeminiLlmClient,
  MockLlmClient,
  getLlmErrorDiagnostics,
  parseRetryAfterMs,
  withTransientRetry,
} from '../../src/server/services/llmClient.js';
import { GeminiGroundingClient } from '../../src/server/services/groundingClient.js';

function makeTestConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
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
    ...overrides,
  };
}

function makeSyntheticPdfBase64(body: string): string {
  const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n% ${body}\ntrailer\n<< /Size 2 /Root 1 0 R >>\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8').toString('base64');
}

function makeApiError(
  status: number,
  message: string,
  extra?: { headers?: Record<string, string> }
): Error & { status: number; headers?: Record<string, string> } {
  const err = new Error(message) as Error & { status: number; headers?: Record<string, string> };
  err.name = 'ApiError';
  err.status = status;
  if (extra?.headers) {
    err.headers = extra.headers;
  }
  return err;
}

describe('Gemini Reliability — Bounded Exponential Backoff, Jitter, Retry-After & Error Propagation', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('retries transient 503 with bounded exponential backoff + jitter up to maxAttempts and succeeds', async () => {
    const delays: number[] = [];
    const origSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      fn: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      delays.push(Number(ms ?? 0));
      return origSetTimeout(fn, 0, ...args);
    }) as typeof setTimeout);

    let attempts = 0;
    const result = await withTransientRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw makeApiError(503, '503 UNAVAILABLE: transient demand spike');
        }
        return 'ok-on-3rd';
      },
      {
        maxAttempts: 3,
        backoffMs: 100,
        maxBackoffMs: 1000,
        jitterRatio: 0.25,
        random: () => 0.5, // +12.5% deterministic jitter -> 113ms, 225ms
        model: 'gemini-4-hydrogen',
      }
    );

    expect(result).toBe('ok-on-3rd');
    expect(attempts).toBe(3);
    expect(delays).toEqual([113, 225]);
  });

  it('respects Retry-After headers and Google RPC retryDelay within maxBackoffMs', async () => {
    expect(parseRetryAfterMs(makeApiError(429, 'rate limit', { headers: { 'Retry-After': '3' } }))).toBe(
      3000
    );
    expect(
      parseRetryAfterMs(
        makeApiError(
          429,
          JSON.stringify({
            error: {
              code: 429,
              status: 'RESOURCE_EXHAUSTED',
              details: [{ retryDelay: '1.5s' }],
            },
          })
        )
      )
    ).toBe(1500);

    const delays: number[] = [];
    const origSetTimeout = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      fn: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      delays.push(Number(ms ?? 0));
      return origSetTimeout(fn, 0, ...args);
    }) as typeof setTimeout);

    let attempts = 0;
    const result = await withTransientRetry(
      async () => {
        attempts += 1;
        if (attempts === 1) {
          throw makeApiError(429, 'RESOURCE_EXHAUSTED: temporary RPM burst', {
            headers: { 'Retry-After': '2' },
          });
        }
        return 'recovered-from-transient-429';
      },
      {
        maxAttempts: 3,
        backoffMs: 500,
        maxBackoffMs: 6000,
        retryOn429: true,
        model: 'gemini-4-hydrogen',
      }
    );

    expect(result).toBe('recovered-from-transient-429');
    expect(attempts).toBe(2);
    expect(delays).toEqual([2000]);
  });

  it('does NOT retry hard zero-quota/billing 429s, oversized Retry-After 429s, or 4xx client errors', async () => {
    const nonRetryableErrors = [
      makeApiError(429, 'RESOURCE_EXHAUSTED: Quota exceeded for metric, limit: 0. Check your plan and billing details.'),
      makeApiError(429, 'RESOURCE_EXHAUSTED: PerDay quota reached'),
      makeApiError(429, 'RESOURCE_EXHAUSTED: temporary burst', { headers: { 'Retry-After': '45' } }),
      makeApiError(400, 'INVALID_ARGUMENT: malformed payload'),
      makeApiError(401, 'UNAUTHENTICATED: invalid key'),
      makeApiError(403, 'PERMISSION_DENIED: forbidden'),
    ];

    for (const err of nonRetryableErrors) {
      let calls = 0;
      await expect(
        withTransientRetry(
          async () => {
            calls += 1;
            throw err;
          },
          { maxAttempts: 3, backoffMs: 1, maxBackoffMs: 6000, retryOn429: true, model: 'gemini-4-hydrogen' }
        )
      ).rejects.toThrow();
      expect(calls).toBe(1);
    }

    const diag = getLlmErrorDiagnostics(nonRetryableErrors[2]);
    expect(diag.attempts).toBe(1);
    expect(diag.retryAfterSec).toBe(45);
  });

  it('aborts immediately during retry backoff when AbortSignal fires', async () => {
    const controller = new AbortController();
    let calls = 0;
    const started = Date.now();

    const pending = withTransientRetry(
      async () => {
        calls += 1;
        setTimeout(() => controller.abort(), 15);
        throw makeApiError(503, '503 UNAVAILABLE');
      },
      { signal: controller.signal, maxAttempts: 3, backoffMs: 5000, maxBackoffMs: 6000 }
    );

    await expect(pending).rejects.toThrow(/cancelled|Abort/i);
    expect(calls).toBe(1);
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it('GeminiGroundingClient retries transient 503 once but never retries 429 NO_BILLING_429', async () => {
    let transientCalls = 0;
    const recoveringGrounding = new GeminiGroundingClient({
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      available: true,
      retryBackoffMs: 1,
      modelsClient: {
        async generateContent() {
          transientCalls += 1;
          if (transientCalls === 1) {
            throw makeApiError(503, '503 UNAVAILABLE');
          }
          return {
            text: 'Official filing guidance confirmed.',
            candidates: [{ groundingMetadata: { groundingChunks: [], groundingSupports: [], webSearchQueries: ['test'] } }],
          };
        },
      },
    });
    const okRes = await recoveringGrounding.searchClaim('official municipal notice rules');
    expect(okRes.ok).toBe(true);
    expect(transientCalls).toBe(2);

    let billing429Calls = 0;
    const unbilledGrounding = new GeminiGroundingClient({
      apiKey: 'test-key',
      model: 'gemini-4-hydrogen',
      available: true,
      retryBackoffMs: 1,
      modelsClient: {
        async generateContent() {
          billing429Calls += 1;
          throw makeApiError(429, 'RESOURCE_EXHAUSTED: Search grounding requires billing');
        },
      },
    });
    const blockedRes = await unbilledGrounding.searchClaim('official municipal notice rules');
    expect(blockedRes.ok).toBe(false);
    expect(blockedRes.errorCode).toBe('NO_BILLING_429');
    expect(billing429Calls).toBe(1);
  });

  it('propagates Retry-After header and 503 status on attachment-only upstream failure without leaking raw JSON', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const llm = new MockLlmClient(async () => {
      throw makeApiError(
        503,
        JSON.stringify({
          error: {
            code: 503,
            message: 'Internal upstream high demand message',
            status: 'UNAVAILABLE',
            details: [{ retryDelay: '7s' }],
          },
        })
      );
    });

    const ctx = createApp({ config: makeTestConfig(), llmClient: llm });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: '',
        attachments: [
          {
            filename: 'synthetic-notice.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64('Synthetic PDF body'),
          },
        ],
      });

    expect(res.status).toBe(503);
    expect(res.headers['retry-after']).toBe('7');
    expect(res.body).toEqual({
      error:
        'The AI analysis service is temporarily busy (503). Your draft has been preserved; please try again shortly.',
    });
  });

  it('sanitizes upstream error text stored on a failed sibling attachment when text fallback succeeds', async () => {
    const llm = new MockLlmClient(async (req) => {
      if (req.attachment) {
        throw makeApiError(
          503,
          JSON.stringify({
            error: {
              code: 503,
              message: 'SECRET_PROVIDER_INTERNAL_DETAIL_DO_NOT_EXPOSURE',
              status: 'UNAVAILABLE',
            },
          })
        );
      }
      return {
        domains: ['CIVIC'],
        jurisdiction: 'India',
        intentPrimary: 'Review synthetic municipal notice',
        intentSecondary: [],
        summary: 'Synthetic text-only fallback succeeded.',
        summaryOriginalLanguage: 'Synthetic text-only fallback succeeded.',
        modelSuggestedUrgency: 'ROUTINE',
        urgencyReasons: [],
        facts: [],
        timeline: [],
        missingInformation: [],
        contradictions: [],
        clarificationQuestions: [],
        claimCandidates: [],
        proposedActions: [],
        attachmentReadable: true,
        attachmentReadError: null,
        attachmentPageCount: null,
        extractedPlainTextForSafetyCheck: '',
        detectedPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
      };
    });

    const ctx = createApp({ config: makeTestConfig(), llmClient: llm });
    contexts.push(ctx);

    const res = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: 'Synthetic municipal notice reference SYNTH-1001.',
        attachments: [
          {
            filename: 'notice.pdf',
            declaredMime: 'application/pdf',
            base64Data: makeSyntheticPdfBase64('Synthetic PDF body'),
          },
        ],
      });

    expect(res.status).toBe(200);
    const failedAtt = res.body.caseRecord.attachments[0];
    expect(failedAtt.status).toBe('FAILED');
    expect(failedAtt.error).toContain('temporarily busy (503)');
    expect(failedAtt.error).not.toContain('SECRET_PROVIDER_INTERNAL_DETAIL');
  });

  it('returns HTTP 504 with draft-preserved message on upstream 504 DEADLINE_EXCEEDED', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const llm = new MockLlmClient(async () => {
      throw makeApiError(
        504,
        JSON.stringify({
          error: {
            code: 504,
            message: 'Deadline expired before operation could complete.',
            status: 'DEADLINE_EXCEEDED',
          },
        })
      );
    });
    const ctx = createApp({ config: makeTestConfig(), llmClient: llm });
    contexts.push(ctx);

    const res = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Synthetic municipal notice SYNTH-504-TEST.',
      attachments: [],
    });

    expect(res.status).toBe(504);
    expect(res.body).toEqual({
      error:
        'The AI analysis service timed out (504). Your draft has been preserved; please try again shortly.',
    });
  });

  it('GeminiLlmClient falls back to explicitly configured fallbackModel only on transient 503/504, never on 4xx', async () => {
    const calledModels: string[] = [];
    const validLaneAJson = JSON.stringify({
      domains: ['CIVIC'],
      jurisdiction: 'India',
      intentPrimary: 'Review notice',
      intentSecondary: [],
      summary: 'Fallback model structured summary.',
      summaryOriginalLanguage: 'Fallback model structured summary.',
      modelSuggestedUrgency: 'ROUTINE',
      urgencyReasons: [],
      facts: [],
      timeline: [],
      missingInformation: [],
      contradictions: [],
      clarificationQuestions: [],
      claimCandidates: [],
      proposedActions: [],
      attachmentReadable: true,
      attachmentReadError: null,
      attachmentPageCount: null,
      extractedPlainTextForSafetyCheck: '',
      detectedPiiEntities: { persons: [], exactLocations: [], idNumbers: [] },
    });

    const fakeAiRecovering = {
      models: {
        generateContent: async (params: { model: string }) => {
          calledModels.push(params.model);
          if (params.model === 'gemini-4-hydrogen') {
            throw makeApiError(503, '503 UNAVAILABLE');
          }
          return { text: validLaneAJson };
        },
      },
    };

    const client = new GeminiLlmClient({
      apiKey: 'test-key',
      modelFast: 'gemini-4-hydrogen',
      modelStrong: 'gemini-4-hydrogen',
      modelFallback: 'gemini-3.5-flash-lite',
      retryBackoffMs: 1,
      aiClient: fakeAiRecovering as unknown as import('@google/genai').GoogleGenAI,
    });

    const out = await client.extractLaneA({
      selectedLanguage: 'en-IN',
      jurisdiction: 'India',
      userText: 'Synthetic notice SYNTH-FALLBACK-01.',
    });
    expect(out.summary).toBe('Fallback model structured summary.');
    expect(calledModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-4-hydrogen',
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
    ]);

    const authFailModels: string[] = [];
    const fakeAiAuthFail = {
      models: {
        generateContent: async (params: { model: string }) => {
          authFailModels.push(params.model);
          throw makeApiError(401, 'UNAUTHENTICATED: bad key');
        },
      },
    };
    const authFailClient = new GeminiLlmClient({
      apiKey: 'test-key',
      modelFast: 'gemini-4-hydrogen',
      modelStrong: 'gemini-4-hydrogen',
      modelFallback: 'gemini-3.5-flash-lite',
      retryBackoffMs: 1,
      aiClient: fakeAiAuthFail as unknown as import('@google/genai').GoogleGenAI,
    });
    await expect(
      authFailClient.extractLaneA({
        selectedLanguage: 'en-IN',
        jurisdiction: 'India',
        userText: 'Synthetic notice SYNTH-FALLBACK-02.',
      })
    ).rejects.toThrow(/UNAUTHENTICATED/);
    expect(authFailModels).toEqual(['gemini-4-hydrogen']);
  });

  it('loadServerConfig defaults to gemini-3.5-flash-lite with opt-in validated fallback and fails closed on banned/zero-quota fallback', () => {
    const prevFast = process.env.GEMINI_MODEL_FAST;
    const prevStrong = process.env.GEMINI_MODEL_STRONG;
    const prevFallback = process.env.GEMINI_FALLBACK_MODEL;
    try {
      delete process.env.GEMINI_MODEL_FAST;
      delete process.env.GEMINI_MODEL_STRONG;
      delete process.env.GEMINI_FALLBACK_MODEL;

      const defaults = loadServerConfig();
      expect(defaults.modelFast).toBe('gemini-3.5-flash-lite');
      expect(defaults.modelStrong).toBe('gemini-3.5-flash-lite');
      expect(defaults.modelFallback).toBeNull();

      process.env.GEMINI_FALLBACK_MODEL = 'gemini-4-hydrogen';
      const withFallback = loadServerConfig();
      expect(withFallback.modelFast).toBe('gemini-3.5-flash-lite');
      expect(withFallback.modelFallback).toBe('gemini-4-hydrogen');

      process.env.GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash';
      expect(() => loadServerConfig()).toThrow(/banned deprecated list/i);

      process.env.GEMINI_FALLBACK_MODEL = 'gemini-4-carbon';
      expect(() => loadServerConfig()).toThrow(/zero Free Tier quota/i);
    } finally {
      if (prevFast === undefined) delete process.env.GEMINI_MODEL_FAST;
      else process.env.GEMINI_MODEL_FAST = prevFast;
      if (prevStrong === undefined) delete process.env.GEMINI_MODEL_STRONG;
      else process.env.GEMINI_MODEL_STRONG = prevStrong;
      if (prevFallback === undefined) {
        delete process.env.GEMINI_FALLBACK_MODEL;
      } else {
        process.env.GEMINI_FALLBACK_MODEL = prevFallback;
      }
    }
  });
});
