import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import {
  GeminiGroundingClient,
  MockGroundingClient,
  UnconfiguredGroundingClient,
  type GroundingClient,
  type GroundingGenerateContentLike,
} from '../../src/server/services/groundingClient.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import {
  resolveGroundingRedirect,
  VERTEX_REDIRECT_PREFIX,
} from '../../src/server/services/redirectResolver.js';
import { verifySingleProposal } from '../../src/server/services/verificationEngine.js';
import type { VerificationProposal } from '../../src/shared/schemas.js';

function makeProposal(overrides: Partial<VerificationProposal> = {}): VerificationProposal {
  return {
    id: 'prop-rel-1',
    claim: 'Official deadline for GST DRC-01 reply in Maharashtra',
    claimType: 'STATUTORY_DEADLINE',
    factIds: ['fact-1'],
    query: 'GST DRC-01 statutory deadline Maharashtra 2026 India official',
    parameters: {
      actOrScheme: 'GST',
      formCode: 'DRC-01',
      state: 'Maharashtra',
      year: '2026',
    },
    status: 'APPROVED',
    ...overrides,
  };
}

function makeConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable: true,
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
    grievanceContact: 'SAHAAY Civic Grievance Officer <grievance@sahaay-civic.org>',
    ...overrides,
  };
}

function makeGeminiClientWithFakeModels(
  impl: GroundingGenerateContentLike['generateContent'],
  available = true
): GeminiGroundingClient {
  return new GeminiGroundingClient({
    apiKey: 'synthetic-test-only-key',
    model: 'gemini-4-hydrogen',
    available,
    modelsClient: { generateContent: impl },
  });
}

describe('Readiness — GeminiGroundingClient, Redirects, Verification Engine & HTTP /verify Reliability (Mocked Provider)', () => {
  const caseDateIso = '2026-12-08T10:00:00.000Z';
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  // ---------------------------------------------------------------------------
  // 1. Direct unit tests of production GeminiGroundingClient.searchClaim (§7, HIGH-03)
  // ---------------------------------------------------------------------------
  it('handles missing/unexpected groundingChunks, groundingSupports, and malformed/null provider payloads safely in GeminiGroundingClient', async () => {
    // 1a. Disabled client returns NO_BILLING_429 without calling SDK
    let calledWhenDisabled = false;
    const disabledClient = makeGeminiClientWithFakeModels(async () => {
      calledWhenDisabled = true;
      return {};
    }, false);
    const disabledRes = await disabledClient.searchClaim('GST DRC-01 official');
    expect(calledWhenDisabled).toBe(false);
    expect(disabledRes.ok).toBe(false);
    expect(disabledRes.errorCode).toBe('NO_BILLING_429');

    // 1b. Null or primitive provider responses -> ok: false, NETWORK_ERROR (never throws)
    for (const badPayload of [null, undefined, 'raw-string', 42]) {
      const client = makeGeminiClientWithFakeModels(async () => badPayload);
      const res = await client.searchClaim('GST DRC-01 official');
      expect(res.ok).toBe(false);
      expect(res.errorCode).toBe('NETWORK_ERROR');
      expect(res.chunks).toEqual([]);
      expect(res.supports).toEqual([]);
    }

    // 1c. Missing groundingChunks / missing groundingSupports / malformed candidates
    const missingMetaClient = makeGeminiClientWithFakeModels(async () => ({
      text: 'Some prose with https://www.cbic.gov.in/prose-only',
      candidates: [{}],
    }));
    const missingMetaRes = await missingMetaClient.searchClaim('GST DRC-01 official');
    expect(missingMetaRes.ok).toBe(true);
    expect(missingMetaRes.chunks).toEqual([]);
    expect(missingMetaRes.supports).toEqual([]);
    expect(missingMetaRes.webSearchQueries).toEqual(['GST DRC-01 official']);

    // 1d. Unexpected types on groundingChunks, groundingSupports, webSearchQueries, and text
    const badTypesClient = makeGeminiClientWithFakeModels(async () => ({
      text: 12345,
      candidates: [
        {
          groundingMetadata: {
            groundingChunks: 'not-an-array',
            groundingSupports: { invalid: true },
            webSearchQueries: 999,
          },
        },
      ],
    }));
    const badTypesRes = await badTypesClient.searchClaim('GST DRC-01 official');
    expect(badTypesRes.ok).toBe(true);
    expect(badTypesRes.groundedProse).toBe('');
    expect(badTypesRes.chunks).toEqual([]);
    expect(badTypesRes.supports).toEqual([]);
    expect(badTypesRes.webSearchQueries).toEqual(['GST DRC-01 official']);

    // 1e. Mixed valid + malformed entries inside groundingChunks & groundingSupports arrays
    const mixedEntriesClient = makeGeminiClientWithFakeModels(async () => ({
      text: 'Grounded answer',
      candidates: [
        {
          groundingMetadata: {
            groundingChunks: [
              null,
              42,
              { web: { uri: '   ', title: 'Blank URI' } },
              { web: { uri: 123, title: 'Numeric URI' } },
              { web: { uri: 'https://www.cbic.gov.in/rule', title: '   ', domain: 777 } },
            ],
            groundingSupports: [
              null,
              'bad-support',
              { segment: { text: 123 }, groundingChunkIndices: [0] },
              { segment: { text: 'Valid span' }, groundingChunkIndices: 'not-an-array' },
              { segment: { text: 'Valid span with filtered indices' }, groundingChunkIndices: [0, -1, 1.5, '0', NaN] },
            ],
            webSearchQueries: ['', 123, 'CBIC DRC-01 rule'],
          },
        },
      ],
    }));
    const mixedRes = await mixedEntriesClient.searchClaim('GST DRC-01 official');
    expect(mixedRes.ok).toBe(true);
    expect(mixedRes.chunks).toEqual([
      { uri: 'https://www.cbic.gov.in/rule', title: 'External source', domain: undefined },
    ]);
    expect(mixedRes.supports).toEqual([
      { segmentText: 'Valid span with filtered indices', chunkIndices: [0] },
    ]);
    expect(mixedRes.webSearchQueries).toEqual(['CBIC DRC-01 rule']);
  });

  it('classifies provider 429, 503, timeout, network error, and unexpected exceptions safely in GeminiGroundingClient', async () => {
    const cases: Array<{
      name: string;
      throwVal: unknown;
      expectedCode: 'NO_BILLING_429' | 'PROVIDER_UNAVAILABLE' | 'TIMEOUT' | 'NETWORK_ERROR';
    }> = [
      {
        name: 'HTTP 429 RESOURCE_EXHAUSTED',
        throwVal: Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 }),
        expectedCode: 'NO_BILLING_429',
      },
      {
        name: 'HTTP 503 UNAVAILABLE',
        throwVal: Object.assign(new Error('503 UNAVAILABLE overloaded'), { status: 503 }),
        expectedCode: 'PROVIDER_UNAVAILABLE',
      },
      {
        name: 'TimeoutError',
        throwVal: new DOMException('Request timed out', 'TimeoutError'),
        expectedCode: 'TIMEOUT',
      },
      {
        name: 'Network ECONNREFUSED',
        throwVal: new Error('connect ECONNREFUSED 127.0.0.1:443'),
        expectedCode: 'NETWORK_ERROR',
      },
      {
        name: 'Unexpected non-Error throw (string)',
        throwVal: 'unexpected-string-exception',
        expectedCode: 'NETWORK_ERROR',
      },
      {
        name: 'Unexpected null throw',
        throwVal: null,
        expectedCode: 'NETWORK_ERROR',
      },
    ];

    for (const tc of cases) {
      const client = makeGeminiClientWithFakeModels(async () => {
        throw tc.throwVal;
      });
      const res = await client.searchClaim('GST DRC-01 official');
      expect(res.ok, tc.name).toBe(false);
      expect(res.errorCode, tc.name).toBe(tc.expectedCode);
      expect(res.chunks, tc.name).toEqual([]);
      expect(res.supports, tc.name).toEqual([]);
      // Never leak raw exception string into user-facing errorMessage
      expect(res.errorMessage, tc.name).not.toContain('unexpected-string-exception');
      expect(res.errorMessage, tc.name).not.toContain('ECONNREFUSED');
    }

    // Aborted signal returns TIMEOUT before calling SDK
    const ac = new AbortController();
    ac.abort();
    let invokedAfterAbort = false;
    const abortClient = makeGeminiClientWithFakeModels(async () => {
      invokedAfterAbort = true;
      return {};
    });
    const abortRes = await abortClient.searchClaim('GST DRC-01 official', ac.signal);
    expect(invokedAfterAbort).toBe(false);
    expect(abortRes.ok).toBe(false);
    expect(abortRes.errorCode).toBe('TIMEOUT');
  });

  // ---------------------------------------------------------------------------
  // 2. Verification Engine: missing/partial/invalid metadata, unsupported domains, unexpected exceptions
  // ---------------------------------------------------------------------------
  it('never converts absent/invalid/throwing grounding into verified evidence and distinguishes unsupported domains', async () => {
    const publicLookup = async () => ['164.100.128.10'];

    // Unexpected exception thrown directly by GroundingClient -> caught cleanly as UNVERIFIED + FAILED
    const throwingClient: GroundingClient = {
      mode: 'MOCK',
      available: true,
      searchClaim: async () => {
        throw new Error('Catastrophic SDK bug with internal_token_xyz');
      },
    };
    const throwRes = await verifySingleProposal({
      proposal: makeProposal(),
      groundingClient: throwingClient,
      caseDateIso,
    });
    expect(throwRes.groundingStateHint).toBe('FAILED');
    expect(throwRes.evidenceItems[0].status).toBe('UNVERIFIED');
    expect(throwRes.evidenceItems[0].limitations).not.toContain('internal_token_xyz');

    // Unconfigured client -> UNAVAILABLE_NO_BILLING + UNVERIFIED
    const uncfgRes = await verifySingleProposal({
      proposal: makeProposal(),
      groundingClient: new UnconfiguredGroundingClient(),
      caseDateIso,
    });
    expect(uncfgRes.groundingStateHint).toBe('UNAVAILABLE_NO_BILLING');
    expect(uncfgRes.evidenceItems[0].status).toBe('UNVERIFIED');

    // Invalid provider metadata (non-array chunks/supports, non-string publishedAt) -> UNVERIFIED
    const corruptMetaClient: GroundingClient = {
      mode: 'MOCK',
      available: true,
      searchClaim: async () =>
        ({
          ok: true,
          groundedProse: 'Verified at https://www.cbic.gov.in/fake-prose',
          webSearchQueries: null,
          chunks: 'bad',
          supports: 123,
          publishedAt: 20260101,
          updatedAt: { bad: true },
        }) as unknown as Awaited<ReturnType<GroundingClient['searchClaim']>>,
    };
    const corruptRes = await verifySingleProposal({
      proposal: makeProposal(),
      groundingClient: corruptMetaClient,
      caseDateIso,
    });
    expect(corruptRes.evidenceItems[0].status).toBe('UNVERIFIED');
    expect(corruptRes.evidenceItems[0].canonicalUrl).toBeNull();

    // Unsupported / non-official domain -> PARTIALLY_VERIFIED (never VERIFIED_BY_OFFICIAL_SOURCE)
    const unsupportedDomainClient = new MockGroundingClient(async () => ({
      ok: true,
      groundedProse: 'Blog says 30 days.',
      webSearchQueries: ['GST DRC-01 official'],
      chunks: [{ uri: 'https://tax-blog.example.org/drc-01', title: 'Private Tax Blog' }],
      supports: [{ segmentText: 'Reply due within 30 days.', chunkIndices: [0] }],
      publishedAt: '2026-04-01',
    }));
    const unsupportedRes = await verifySingleProposal({
      proposal: makeProposal(),
      groundingClient: unsupportedDomainClient,
      caseDateIso,
      redirectDeps: { lookupFn: publicLookup },
    });
    expect(unsupportedRes.evidenceItems[0].status).toBe('PARTIALLY_VERIFIED');
    expect(unsupportedRes.evidenceItems[0].isOfficialDomain).toBe(false);

    // Outdated & conflicting rules
    const outdatedClient = new MockGroundingClient(async () => ({
      ok: true,
      groundedProse: 'Old circular.',
      webSearchQueries: ['GST DRC-01 official'],
      chunks: [{ uri: 'https://www.cbic.gov.in/old-circular', title: 'CBIC Circular 2019' }],
      supports: [{ segmentText: 'Superseded by 2024 notification.', chunkIndices: [0] }],
      publishedAt: '2019-06-01',
    }));
    const outdatedRes = await verifySingleProposal({
      proposal: makeProposal(),
      groundingClient: outdatedClient,
      caseDateIso,
      redirectDeps: { lookupFn: publicLookup },
    });
    expect(outdatedRes.evidenceItems[0].status).toBe('OUTDATED_INFORMATION');

    const conflictClient = new MockGroundingClient(async () => ({
      ok: true,
      groundedProse: 'Conflicting.',
      webSearchQueries: ['GST DRC-01 official'],
      chunks: [
        { uri: 'https://www.cbic.gov.in/rule-a', title: 'CBIC Portal A' },
        { uri: 'https://gst.gov.in/rule-b', title: 'GST Portal B' },
      ],
      supports: [
        { segmentText: 'Reply within 15 days of notice.', chunkIndices: [0] },
        { segmentText: 'Reply window is 30 days from service.', chunkIndices: [1] },
      ],
      publishedAt: '2026-01-15',
    }));
    const conflictRes = await verifySingleProposal({
      proposal: makeProposal(),
      groundingClient: conflictClient,
      caseDateIso,
      redirectDeps: { lookupFn: publicLookup },
    });
    expect(conflictRes.evidenceItems.every((e) => e.status === 'CONFLICTING_INFORMATION')).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // 3. Redirect Resolver: malformed URLs, unsafe SSRF destinations, and redirect loops (§7)
  // ---------------------------------------------------------------------------
  it('blocks malformed URLs, unsafe SSRF destinations, and redirect loops without ever marking VERIFIED_BY_OFFICIAL_SOURCE', async () => {
    const vertexUrl = `${VERTEX_REDIRECT_PREFIX}token-reliability-test`;

    // Direct malformed & unsafe URLs
    for (const badUrl of [
      'not-a-url',
      'javascript:alert(1)',
      'http://www.cbic.gov.in/insecure',
      'https://user:pass@www.cbic.gov.in/creds',
      'https://127.0.0.1/loopback',
      'https://localhost/internal',
      'https://169.254.169.254/latest/meta-data',
    ]) {
      const r = await resolveGroundingRedirect(badUrl);
      expect(r.resolved, badUrl).toBe(false);
      expect(r.canonicalUrl, badUrl).toBeNull();
      expect(r.isOfficialDomain, badUrl).toBe(false);
    }

    const redirectFailureCases: Array<{
      name: string;
      deps: Parameters<typeof resolveGroundingRedirect>[1];
    }> = [
      {
        name: 'HTTP 503 without Location',
        deps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () => new Response(null, { status: 503 })) as unknown as typeof fetch,
        },
      },
      {
        name: 'Malformed Location header',
        deps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'http://[::1:bad-url' },
            })) as unknown as typeof fetch,
        },
      },
      {
        name: 'HTTP downgrade Location',
        deps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'http://www.cbic.gov.in/notice' },
            })) as unknown as typeof fetch,
        },
      },
      {
        name: 'Cloud metadata SSRF IP (169.254.169.254)',
        deps: {
          lookupFn: async (host) =>
            host.includes('vertexaisearch') ? ['142.250.190.14'] : ['169.254.169.254'],
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'https://metadata.example.org/latest' },
            })) as unknown as typeof fetch,
        },
      },
      {
        name: 'Redirect loop back to same Vertex URL',
        deps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: vertexUrl },
            })) as unknown as typeof fetch,
        },
      },
      {
        name: 'Chained Vertex redirect loop to another Vertex redirect token',
        deps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: `${VERTEX_REDIRECT_PREFIX}token-hop-2` },
            })) as unknown as typeof fetch,
        },
      },
      {
        name: 'DNS resolution failure',
        deps: {
          lookupFn: async (host) => {
            if (host.includes('vertexaisearch')) return ['142.250.190.14'];
            throw new Error('ENOTFOUND');
          },
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'https://nonexistent.gov.in/rule' },
            })) as unknown as typeof fetch,
        },
      },
      {
        name: 'Fetch timeout error',
        deps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () => {
            throw new DOMException('Timed out', 'TimeoutError');
          }) as unknown as typeof fetch,
        },
      },
    ];

    for (const tc of redirectFailureCases) {
      const client = new MockGroundingClient(async () => ({
        ok: true,
        groundedProse: 'Official excerpt.',
        webSearchQueries: ['GST DRC-01 official'],
        chunks: [{ uri: vertexUrl, title: 'Vertex Redirect Source' }],
        supports: [{ segmentText: 'Reply due within 30 days.', chunkIndices: [0] }],
        publishedAt: '2026-05-01',
      }));

      const res = await verifySingleProposal({
        proposal: makeProposal(),
        groundingClient: client,
        caseDateIso,
        redirectDeps: tc.deps,
      });

      expect(res.evidenceItems, tc.name).toHaveLength(1);
      expect(res.evidenceItems[0].status, tc.name).toBe('PARTIALLY_VERIFIED');
      expect(res.evidenceItems[0].isOfficialDomain, tc.name).toBe(false);
      expect(res.evidenceItems[0].canonicalUrl, tc.name).toBeNull();
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Real HTTP integration tests against POST /api/cases/:caseId/verify wired with GeminiGroundingClient (§7)
  // ---------------------------------------------------------------------------
  it('exercises POST /api/cases/:caseId/verify end-to-end across 429, 503, timeout, malformed metadata, and resolved official gov.in (mocked provider)', async () => {
    const scenarios: Array<{
      label: string;
      modelsImpl: GroundingGenerateContentLike['generateContent'];
      expectedGroundingState: 'UNAVAILABLE_NO_BILLING' | 'FAILED' | 'AVAILABLE';
      expectedEvidenceStatus: 'UNVERIFIED' | 'VERIFIED_BY_OFFICIAL_SOURCE';
      expectedOfficial: boolean;
    }> = [
      {
        label: 'HTTP 429 NO_BILLING',
        modelsImpl: async () => {
          throw Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
        },
        expectedGroundingState: 'UNAVAILABLE_NO_BILLING',
        expectedEvidenceStatus: 'UNVERIFIED',
        expectedOfficial: false,
      },
      {
        label: 'HTTP 503 UNAVAILABLE',
        modelsImpl: async () => {
          throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
        },
        expectedGroundingState: 'FAILED',
        expectedEvidenceStatus: 'UNVERIFIED',
        expectedOfficial: false,
      },
      {
        label: 'Provider timeout',
        modelsImpl: async () => {
          throw new DOMException('Timed out', 'TimeoutError');
        },
        expectedGroundingState: 'FAILED',
        expectedEvidenceStatus: 'UNVERIFIED',
        expectedOfficial: false,
      },
      {
        label: 'Malformed groundingChunks/groundingSupports',
        modelsImpl: async () => ({
          text: 'Prose https://www.cbic.gov.in/fake',
          candidates: [
            {
              groundingMetadata: {
                groundingChunks: 'bad-type',
                groundingSupports: 123,
              },
            },
          ],
        }),
        expectedGroundingState: 'AVAILABLE',
        expectedEvidenceStatus: 'UNVERIFIED',
        expectedOfficial: false,
      },
      {
        label: 'Valid mocked Vertex redirect resolving to official gov.in',
        modelsImpl: async () => ({
          text: 'Official GST rule.',
          candidates: [
            {
              groundingMetadata: {
                groundingChunks: [
                  {
                    web: {
                      uri: `${VERTEX_REDIRECT_PREFIX}official-gov-token`,
                      title: 'CBIC GST Circular',
                    },
                  },
                ],
                groundingSupports: [
                  {
                    segment: { text: 'Reply due within 30 days under GST DRC-01.' },
                    groundingChunkIndices: [0],
                  },
                ],
                webSearchQueries: ['GST DRC-01 deadline India official'],
              },
            },
          ],
        }),
        expectedGroundingState: 'AVAILABLE',
        expectedEvidenceStatus: 'VERIFIED_BY_OFFICIAL_SOURCE',
        expectedOfficial: true,
      },
    ];

    for (const sc of scenarios) {
      const ctx = createApp({
        config: makeConfig(),
        llmClient: new MockLlmClient(),
        groundingClient: makeGeminiClientWithFakeModels(sc.modelsImpl, true),
        redirectDeps: {
          lookupFn: async () => ['142.250.190.14'],
          fetchImpl: (async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'https://www.cbic.gov.in/drc01-guide' },
            })) as unknown as typeof fetch,
        },
      });
      contexts.push(ctx);

      const agent = request.agent(ctx.app);
      // Load civic replay case which includes a pre-built Lane B verification proposal
      const loaded = await agent.post('/api/demos/replay/civic');
      expect(loaded.status, sc.label).toBe(200);
      const caseId = loaded.body.caseRecord.caseId as string;

      // Without explicit approve: true -> 400
      const unapproved = await agent
        .post(`/api/cases/${caseId}/verify`)
        .send({ approve: false });
      expect(unapproved.status, sc.label).toBe(400);

      // Approved verify hits real HTTP route + real GeminiGroundingClient + verificationEngine + redirectResolver
      const verified = await agent
        .post(`/api/cases/${caseId}/verify`)
        .send({ approve: true });
      expect(verified.status, sc.label).toBe(200);
      expect(verified.body.caseRecord.groundingState, sc.label).toBe(sc.expectedGroundingState);
      expect(verified.body.caseRecord.evidence.length, sc.label).toBeGreaterThanOrEqual(1);
      expect(verified.body.caseRecord.evidence[0].status, sc.label).toBe(sc.expectedEvidenceStatus);
      expect(verified.body.caseRecord.evidence[0].isOfficialDomain, sc.label).toBe(
        sc.expectedOfficial
      );
      if (sc.expectedOfficial) {
        expect(verified.body.caseRecord.evidence[0].canonicalUrl).toBe(
          'https://www.cbic.gov.in/drc01-guide'
        );
      } else {
        expect(verified.body.caseRecord.evidence[0].canonicalUrl).toBeNull();
      }
    }
  });
});
