import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import { MockLlmClient, withTransientRetry } from '../../src/server/services/llmClient.js';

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

function makeSimulatedApiError(status: number, body: string): Error & { status: number } {
  const err = new Error(body) as Error & { status: number };
  err.name = 'ApiError';
  err.status = status;
  return err;
}

describe('Analyze Diagnostic Logging — Safe Gemini Failure Telemetry', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('logs one structured SAHAAY_ANALYZE_FAILURE record for simulated Gemini 503 UNAVAILABLE without changing frontend response or retry count', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let callCount = 0;

    const failingLlm = new MockLlmClient(async (_req) => {
      return withTransientRetry(
        async () => {
          callCount += 1;
          throw makeSimulatedApiError(
            503,
            JSON.stringify({
              error: {
                code: 503,
                message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary.',
                status: 'UNAVAILABLE',
              },
            })
          );
        },
        { backoffMs: 1, model: 'gemini-4-hydrogen' }
      );
    });

    const ctx = createApp({ config: makeTestConfig(), llmClient: failingLlm });
    contexts.push(ctx);

    const res = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      jurisdiction: 'India — Maharashtra',
      adultConfirmed: true,
      text: 'Received synthetic municipal notice SYNTH-503-TEST.',
      attachments: [],
    });

    // Frontend response and retry behaviour remain strictly unchanged
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error:
        'The AI analysis service is temporarily busy (503). Your draft has been preserved; please try again shortly.',
    });
    expect(callCount).toBe(2);

    // Exactly one structured diagnostic log emitted
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const rawLog = String(errorSpy.mock.calls[0]?.[0] ?? '');
    const record = JSON.parse(rawLog) as Record<string, unknown>;

    expect(record).toMatchObject({
      event: 'SAHAAY_ANALYZE_FAILURE',
      route: '/api/cases/analyze',
      errorName: 'ApiError',
      upstreamHttpStatus: 503,
      providerErrorCode: 503,
      providerStatus: 'UNAVAILABLE',
      model: 'gemini-4-hydrogen',
      attempts: 2,
      hasAttachments: false,
    });
    expect(typeof record.elapsedMs).toBe('number');
    expect(record.elapsedMs as number).toBeGreaterThanOrEqual(0);
    // Provider message must never be logged
    expect(rawLog).not.toContain('high demand');
  });

  it('handles malformed and non-JSON error messages safely without crashing the error handler', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const malformedMessages = [
      '{not-valid-json',
      '503 UNAVAILABLE: plain text gateway failure',
      '',
    ];

    for (const rawMsg of malformedMessages) {
      errorSpy.mockClear();
      const llm = new MockLlmClient(async () => {
        throw makeSimulatedApiError(503, rawMsg);
      });
      const ctx = createApp({ config: makeTestConfig(), llmClient: llm });
      contexts.push(ctx);

      const res = await request(ctx.app).post('/api/cases/analyze').send({
        selectedLanguage: 'en-IN',
        adultConfirmed: true,
        text: 'Synthetic case for malformed error message handling.',
        attachments: [],
      });

      expect([502, 503]).toContain(res.status);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const record = JSON.parse(String(errorSpy.mock.calls[0]?.[0] ?? '')) as Record<string, unknown>;
      expect(record.event).toBe('SAHAAY_ANALYZE_FAILURE');
      expect(record.route).toBe('/api/cases/analyze');
      expect(record.errorName).toBe('ApiError');
      expect(record.upstreamHttpStatus).toBe(503);
      expect(record.providerErrorCode).toBeNull();
      expect(record.providerStatus).toBeNull();
      expect(record.model).toBeNull();
      expect(record.attempts).toBeNull();
    }
  });

  it('represents missing optional metadata cleanly as null for non-SDK errors', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const llm = new MockLlmClient(async () => {
      throw new Error('Unexpected opaque failure');
    });
    const ctx = createApp({ config: makeTestConfig(), llmClient: llm });
    contexts.push(ctx);

    const res = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Synthetic case for missing metadata.',
      attachments: [],
    });

    expect(res.status).toBe(502);
    expect(res.body).toEqual({
      error: 'The analysis service could not complete this request. Your draft has been preserved.',
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const record = JSON.parse(String(errorSpy.mock.calls[0]?.[0] ?? '')) as Record<string, unknown>;
    expect(record).toMatchObject({
      event: 'SAHAAY_ANALYZE_FAILURE',
      route: '/api/cases/analyze',
      errorName: 'Error',
      upstreamHttpStatus: null,
      providerErrorCode: null,
      providerStatus: null,
      model: null,
      attempts: null,
      hasAttachments: false,
    });
    expect(typeof record.elapsedMs).toBe('number');
  });

  it('never logs API keys, request text, attachment contents, raw provider messages, or PII', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fakeApiKey = 'AIzaSyFAKE_TEST_KEY_DO_NOT_LOG_987654321';
    const sensitiveUserText = 'My name is Rohan Sharma, Aadhaar 1234 5678 9012, phone +91 9876543210.';
    const sensitiveAttachmentText = 'CONFIDENTIAL_PDF_SECRET_PAYLOAD_ABC123';

    const leakyLlm = new MockLlmClient(async () => {
      return withTransientRetry(
        async () => {
          throw makeSimulatedApiError(
            503,
            JSON.stringify({
              error: {
                code: fakeApiKey,
                status: `UNAVAILABLE for ${fakeApiKey} ${sensitiveUserText}`,
                message: `Echoed prompt: ${sensitiveUserText} ${sensitiveAttachmentText} key=${fakeApiKey}`,
              },
            })
          );
        },
        { backoffMs: 1, model: 'gemini-4-hydrogen' }
      );
    });

    const ctx = createApp({
      config: makeTestConfig({ geminiApiKey: fakeApiKey }),
      llmClient: leakyLlm,
    });
    contexts.push(ctx);

    const res = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: sensitiveUserText,
      attachments: [
        {
          filename: 'private-notice.pdf',
          declaredMime: 'application/pdf',
          base64Data: makeSyntheticPdfBase64(sensitiveAttachmentText),
        },
      ],
    });

    expect(res.status).toBe(503);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const rawLog = String(errorSpy.mock.calls[0]?.[0] ?? '');

    expect(rawLog).not.toContain(fakeApiKey);
    expect(rawLog).not.toContain('Rohan Sharma');
    expect(rawLog).not.toContain('1234 5678 9012');
    expect(rawLog).not.toContain('9876543210');
    expect(rawLog).not.toContain(sensitiveAttachmentText);
    expect(rawLog).not.toContain('private-notice.pdf');
    expect(rawLog).not.toContain('Echoed prompt');

    const record = JSON.parse(rawLog) as Record<string, unknown>;
    expect(record).toMatchObject({
      event: 'SAHAAY_ANALYZE_FAILURE',
      route: '/api/cases/analyze',
      errorName: 'ApiError',
      upstreamHttpStatus: 503,
      providerErrorCode: null,
      providerStatus: null,
      model: 'gemini-4-hydrogen',
      attempts: 2,
      hasAttachments: true,
    });
  });

  it('preserves 429 classification and single-attempt non-retry behaviour while logging provider metadata', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let callCount = 0;

    const quotaLlm = new MockLlmClient(async () => {
      return withTransientRetry(
        async () => {
          callCount += 1;
          throw makeSimulatedApiError(
            429,
            JSON.stringify({
              error: {
                code: 429,
                message: 'Quota exceeded for metric generate_content_free_tier_requests.',
                status: 'RESOURCE_EXHAUSTED',
              },
            })
          );
        },
        { backoffMs: 1, model: 'gemini-4-hydrogen' }
      );
    });

    const ctx = createApp({ config: makeTestConfig(), llmClient: quotaLlm });
    contexts.push(ctx);

    const res = await request(ctx.app).post('/api/cases/analyze').send({
      selectedLanguage: 'en-IN',
      adultConfirmed: true,
      text: 'Synthetic case triggering 429 quota error.',
      attachments: [],
    });

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      error: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
    });
    expect(callCount).toBe(1);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const record = JSON.parse(String(errorSpy.mock.calls[0]?.[0] ?? '')) as Record<string, unknown>;
    expect(record).toMatchObject({
      event: 'SAHAAY_ANALYZE_FAILURE',
      route: '/api/cases/analyze',
      errorName: 'ApiError',
      upstreamHttpStatus: 429,
      providerErrorCode: 429,
      providerStatus: 'RESOURCE_EXHAUSTED',
      model: 'gemini-4-hydrogen',
      attempts: 1,
      hasAttachments: false,
    });
  });
});
