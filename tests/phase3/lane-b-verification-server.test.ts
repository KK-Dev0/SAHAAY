import { describe, it, expect, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createApp, type AppContext } from '../../src/server/app.js';
import type { ServerConfig } from '../../src/server/config/env.js';
import {
  buildTemplatedSearchQuery,
  buildVerificationProposals,
  sanitizePublicTemplateParam,
} from '../../src/server/services/claimTemplates.js';
import {
  GeminiGroundingClient,
  MockGroundingClient,
  UnconfiguredGroundingClient,
} from '../../src/server/services/groundingClient.js';
import { MockLlmClient } from '../../src/server/services/llmClient.js';
import {
  isOfficialAllowlistHostname,
  isPrivateOrReservedIp,
  resolveGroundingRedirect,
  VERTEX_REDIRECT_PREFIX,
} from '../../src/server/services/redirectResolver.js';
import { verifySingleProposal } from '../../src/server/services/verificationEngine.js';
import { CaseSchema, type VerificationProposal } from '../../src/shared/schemas.js';

function makeTestConfig(groundingAvailable = false): ServerConfig {
  return {
    port: 0,
    geminiApiKey: null,
    modelFast: 'gemini-4-hydrogen',
    modelStrong: 'gemini-4-hydrogen',
    groundingAvailable,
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

describe('Phase 3 — Lane B Verification, PII Scrubbing, SSRF Redirect & Offline Degradation', () => {
  const contexts: AppContext[] = [];

  afterEach(() => {
    while (contexts.length > 0) {
      contexts.pop()!.stop();
    }
  });

  it('enforces Patch G #1 query templating: <=120 chars, safe charset, zero PII, rejects digit runs >4', () => {
    // Rejects PII / digit runs > 4 smuggled into public fields
    const smuggledPhone = buildTemplatedSearchQuery({
      claim: 'Check GST notice deadline',
      claimType: 'STATUTORY_DEADLINE',
      actOrScheme: 'GST +91 9876543210',
      formCode: 'DRC-01',
      state: 'Maharashtra',
      year: '2026',
    });
    expect(smuggledPhone?.query).not.toContain('9876543210');

    const smuggledDigits = buildTemplatedSearchQuery({
      claim: 'Check deadline',
      claimType: 'STATUTORY_DEADLINE',
      actOrScheme: null,
      formCode: 'Aadhaar 234567890123',
      state: null,
      year: null,
    });
    expect(smuggledDigits).toBeNull();

    const injectionChars = buildTemplatedSearchQuery({
      claim: 'Check portal',
      claimType: 'OFFICIAL_PORTAL',
      actOrScheme: '<script>alert(1)</script>',
      formCode: 'DRC-01; DROP TABLE cases',
      state: null,
      year: null,
    });
    expect(injectionChars).toBeNull();

    // Known Lane A PERSON/LOCATION/ID stripped cleanly
    const proposals = buildVerificationProposals({
      laneAResults: [
        {
          intentPrimary: 'Check tax notice',
          intentSecondary: [],
          domains: ['CIVIC'],
          jurisdiction: 'India — Karnataka',
          summary: 'Summary',
          summaryOriginalLanguage: 'Summary',
          modelSuggestedUrgency: 'IMPORTANT',
          urgencyReasons: [],
          extractedPlainTextForSafetyCheck: null,
          attachmentReadable: true,
          attachmentPageCount: null,
          attachmentReadError: null,
          facts: [],
          timeline: [],
          missingInformation: [],
          contradictions: [],
          clarificationQuestions: [],
          proposedActions: [],
          detectedPiiEntities: {
            persons: ['Rohan Verma'],
            exactLocations: ['12 MG Road Bengaluru'],
            idNumbers: ['ABCDE1234F'],
          },
          claimCandidates: [
            {
              claim: 'Official deadline for Rohan Verma ABCDE1234F under GST DRC-01 at 12 MG Road Bengaluru',
              claimType: 'STATUTORY_DEADLINE',
              actOrScheme: 'Central GST Act 2017 and very long statutory reference string exceeding limit',
              formCode: 'DRC-01',
              state: 'Karnataka',
              year: '2026',
            },
          ],
        },
      ],
      facts: [],
      jurisdiction: 'India — Karnataka',
      knownEntities: {
        persons: ['Rohan Verma'],
        exactLocations: ['12 MG Road Bengaluru'],
        idNumbers: ['ABCDE1234F'],
      },
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0].query.length).toBeLessThanOrEqual(120);
    expect(proposals[0].query).not.toMatch(/\d{5,}/);
    expect(proposals[0].claim).not.toContain('Rohan Verma');
    expect(proposals[0].claim).not.toContain('ABCDE1234F');
    expect(proposals[0].status).toBe('PENDING_APPROVAL');
  });

  it('resolves exact Vertex redirect safely (HEAD -> GET manual, Location only, never fetches next hop) and blocks SSRF/spoofs', async () => {
    const fetchedUrls: string[] = [];
    const redirectFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
      fetchedUrls.push(`${init?.method ?? 'GET'} ${String(input)}`);
      expect(init?.redirect).toBe('manual');
      if (init?.method === 'HEAD') {
        return new Response(null, { status: 405 });
      }
      return new Response(null, {
        status: 302,
        headers: { location: 'https://www.cbic.gov.in/resources/htdocs-cbec/gst/drc01.pdf' },
      });
    }) as unknown as typeof fetch;

    const publicLookup = async () => ['142.250.190.14'];

    const okRes = await resolveGroundingRedirect(`${VERTEX_REDIRECT_PREFIX}abc123`, {
      fetchImpl: redirectFetch,
      lookupFn: publicLookup,
    });

    expect(okRes.resolved).toBe(true);
    expect(okRes.canonicalUrl).toBe('https://www.cbic.gov.in/resources/htdocs-cbec/gst/drc01.pdf');
    expect(okRes.isOfficialDomain).toBe(true);
    // Must probe Vertex redirect once via HEAD -> GET, and NEVER fetch cbic.gov.in
    expect(fetchedUrls).toEqual([
      `HEAD ${VERTEX_REDIRECT_PREFIX}abc123`,
      `GET ${VERTEX_REDIRECT_PREFIX}abc123`,
    ]);

    // Spoofed hostname check
    expect(isOfficialAllowlistHostname('gov.in')).toBe(true);
    expect(isOfficialAllowlistHostname('cbic.gov.in')).toBe(true);
    expect(isOfficialAllowlistHostname('maharashtra.nic.in')).toBe(true);
    expect(isOfficialAllowlistHostname('www.who.int')).toBe(true);
    expect(isOfficialAllowlistHostname('gov.in.attacker.example')).toBe(false);
    expect(isOfficialAllowlistHostname('mygov.in.fake.org')).toBe(false);

    // Private IP checks
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.20.30.40')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('142.250.190.14')).toBe(false);

    // SSRF redirect to AWS metadata / RFC 1918 / javascript: / DNS rebinding must fail cleanly
    for (const badLocation of [
      'http://169.254.169.254/latest/meta-data',
      'https://127.0.0.1/admin',
      'javascript:alert(1)',
      'https://internal.local/secret',
    ]) {
      const badFetch = vi.fn(async () => {
        return new Response(null, { status: 302, headers: { location: badLocation } });
      }) as unknown as typeof fetch;

      const blocked = await resolveGroundingRedirect(`${VERTEX_REDIRECT_PREFIX}ssrf`, {
        fetchImpl: badFetch,
        lookupFn: publicLookup,
      });
      expect(blocked.resolved).toBe(false);
      expect(blocked.canonicalUrl).toBeNull();
      expect(blocked.isOfficialDomain).toBe(false);
    }

    // DNS rebinding to loopback IP blocked even on HTTPS domain
    const rebindFetch = vi.fn(async () => {
      return new Response(null, {
        status: 302,
        headers: { location: 'https://rebind.gov.in/trap' },
      });
    }) as unknown as typeof fetch;
    const rebindRes = await resolveGroundingRedirect(`${VERTEX_REDIRECT_PREFIX}rebind`, {
      fetchImpl: rebindFetch,
      lookupFn: async (host) => (host === 'rebind.gov.in' ? ['127.0.0.1'] : ['142.250.190.14']),
    });
    expect(rebindRes.resolved).toBe(false);
    expect(rebindRes.isOfficialDomain).toBe(false);
  });

  it('discards model-prose URLs, rejects chunk.web.title-only spoofs, downgrades failed redirects to PARTIALLY_VERIFIED, and preserves conflicts', async () => {
    const baseProposal: VerificationProposal = {
      id: 'prop-1',
      claim: 'Official deadline to respond to GST DRC-01 notice',
      claimType: 'STATUTORY_DEADLINE',
      factIds: ['f1'],
      query: 'official deadline to reply DRC-01 GST Act India official',
      parameters: { actOrScheme: 'GST Act', formCode: 'DRC-01', state: null, year: '2026' },
      status: 'APPROVED',
    };

    // Case A: Model prose contains fake official URL, but groundingSupports is empty -> UNVERIFIED
    const noSupportClient = new MockGroundingClient(() => ({
      ok: true,
      groundedProse: 'Confirmed at https://fake-prose.gov.in/rule123 — 30 days.',
      webSearchQueries: [baseProposal.query],
      chunks: [{ uri: `${VERTEX_REDIRECT_PREFIX}uncited`, title: 'gov.in Official' }],
      supports: [],
    }));
    const noSupportOut = await verifySingleProposal({
      proposal: baseProposal,
      groundingClient: noSupportClient,
      caseDateIso: '2026-12-06T00:00:00Z',
    });
    expect(noSupportOut.evidenceItems).toHaveLength(1);
    expect(noSupportOut.evidenceItems[0].status).toBe('UNVERIFIED');
    expect(noSupportOut.evidenceItems[0].canonicalUrl).toBeNull();
    expect(noSupportOut.evidenceItems[0].url).toBeNull();

    // Case B: chunk.web.title says "gov.in Portal" but redirect resolves to non-official domain + redirect fails -> PARTIALLY_VERIFIED (Patch G #3)
    const redirectFailsClient = new MockGroundingClient(() => ({
      ok: true,
      groundedProse: 'Reply window is stated in the rule.',
      webSearchQueries: [baseProposal.query],
      chunks: [{ uri: `${VERTEX_REDIRECT_PREFIX}timeout`, title: 'gov.in Official Portal' }],
      supports: [{ segmentText: 'Reply period may vary by notice clause.', chunkIndices: [0] }],
    }));
    const redirectFailOut = await verifySingleProposal({
      proposal: baseProposal,
      groundingClient: redirectFailsClient,
      caseDateIso: '2026-12-06T00:00:00Z',
      redirectDeps: {
        fetchImpl: vi.fn(async () => new Response(null, { status: 504 })) as unknown as typeof fetch,
        lookupFn: async () => ['142.250.190.14'],
      },
    });
    expect(redirectFailOut.evidenceItems[0].status).toBe('PARTIALLY_VERIFIED');
    expect(redirectFailOut.evidenceItems[0].isOfficialDomain).toBe(false);

    // Case C: Two independent non-official sources agreeing -> CORROBORATED_BY_INDEPENDENT_SOURCES
    const twoBlogsClient = new MockGroundingClient(() => ({
      ok: true,
      groundedProse: 'Two sources confirm 30 days.',
      webSearchQueries: [baseProposal.query],
      chunks: [
        { uri: `${VERTEX_REDIRECT_PREFIX}ind1`, title: 'TaxGuru Guide' },
        { uri: `${VERTEX_REDIRECT_PREFIX}ind2`, title: 'ClearTax Help' },
      ],
      supports: [
        { segmentText: 'Assessee must respond within 30 days under rule 142.', chunkIndices: [0, 1] },
      ],
    }));
    const indFetch = vi.fn(async (url: string | URL) => {
      const loc = String(url).endsWith('ind1')
        ? 'https://taxguru.in/goods-and-service-tax/drc01.html'
        : 'https://cleartax.in/s/gst-drc-01';
      return new Response(null, { status: 302, headers: { location: loc } });
    }) as unknown as typeof fetch;
    const indOut = await verifySingleProposal({
      proposal: baseProposal,
      groundingClient: twoBlogsClient,
      caseDateIso: '2026-12-06T00:00:00Z',
      redirectDeps: { fetchImpl: indFetch, lookupFn: async () => ['104.18.1.1'] },
    });
    expect(indOut.evidenceItems).toHaveLength(2);
    expect(indOut.evidenceItems.every((e) => e.status === 'CORROBORATED_BY_INDEPENDENT_SOURCES')).toBe(
      true
    );

    // Case D: Conflicting sources (15 days vs 30 days) -> CONFLICTING_INFORMATION preserving both sides
    const conflictClient = new MockGroundingClient(() => ({
      ok: true,
      groundedProse: 'Sources differ.',
      webSearchQueries: [baseProposal.query],
      chunks: [
        { uri: `${VERTEX_REDIRECT_PREFIX}c1`, title: 'CBIC Circular A' },
        { uri: `${VERTEX_REDIRECT_PREFIX}c2`, title: 'State Portal B' },
      ],
      supports: [
        { segmentText: 'Reply must be submitted within 15 days of DRC-01.', chunkIndices: [0] },
        { segmentText: 'Reply period specified is 30 days from notice date.', chunkIndices: [1] },
      ],
    }));
    const conflictFetch = vi.fn(async (url: string | URL) => {
      const loc = String(url).endsWith('c1')
        ? 'https://cbic.gov.in/rule-a'
        : 'https://gst.gov.in/rule-b';
      return new Response(null, { status: 302, headers: { location: loc } });
    }) as unknown as typeof fetch;
    const conflictOut = await verifySingleProposal({
      proposal: baseProposal,
      groundingClient: conflictClient,
      caseDateIso: '2026-12-06T00:00:00Z',
      redirectDeps: { fetchImpl: conflictFetch, lookupFn: async () => ['142.250.190.14'] },
    });
    expect(conflictOut.evidenceItems).toHaveLength(2);
    expect(conflictOut.evidenceItems.every((e) => e.status === 'CONFLICTING_INFORMATION')).toBe(true);
    expect(conflictOut.evidenceItems[0].supportingExcerpt).toContain('15 days');
    expect(conflictOut.evidenceItems[1].supportingExcerpt).toContain('30 days');

    // Case E: Outdated metadata -> OUTDATED_INFORMATION
    const outdatedClient = new MockGroundingClient(() => ({
      ok: true,
      groundedProse: 'Old rule.',
      webSearchQueries: [baseProposal.query],
      chunks: [{ uri: `${VERTEX_REDIRECT_PREFIX}old`, title: 'Old Gazette' }],
      supports: [{ segmentText: 'Superseded circular issued in 2022.', chunkIndices: [0] }],
      publishedAt: '2022-04-01',
    }));
    const outdatedOut = await verifySingleProposal({
      proposal: baseProposal,
      groundingClient: outdatedClient,
      caseDateIso: '2026-12-06T00:00:00Z',
      redirectDeps: {
        fetchImpl: vi.fn(
          async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'https://cbic.gov.in/old-2022' },
            })
        ) as unknown as typeof fetch,
        lookupFn: async () => ['142.250.190.14'],
      },
    });
    expect(outdatedOut.evidenceItems[0].status).toBe('OUTDATED_INFORMATION');
  });

  it('requires Patch G #2 user approval before searching, degrades cleanly on 429/offline, marks evidence stale on PATCH, and gates open_official_site', async () => {
    const searchSpy = vi.fn(async (query: string) => ({
      ok: true,
      groundedProse: 'Verified rule.',
      webSearchQueries: [query],
      chunks: [{ uri: `${VERTEX_REDIRECT_PREFIX}official`, title: 'CBIC GST Portal' }],
      supports: [
        {
          segmentText: 'Form GST DRC-01 allows submitting a written reply before the due date.',
          chunkIndices: [0],
        },
      ],
    }));

    const ctx = createApp({
      config: makeTestConfig(true),
      llmClient: new MockLlmClient(),
      groundingClient: new MockGroundingClient(searchSpy),
      redirectDeps: {
        fetchImpl: vi.fn(
          async () =>
            new Response(null, {
              status: 302,
              headers: { location: 'https://www.gst.gov.in/help/drc01' },
            })
        ) as unknown as typeof fetch,
        lookupFn: async () => ['142.250.190.14'],
      },
    });
    contexts.push(ctx);

    const analyzeRes = await request(ctx.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Received GST DRC-01 notice due 2026-12-20.',
        adultConfirmed: true,
      });
    expect(analyzeRes.status).toBe(200);
    const cookieHeader = analyzeRes.headers['set-cookie']?.[0] ?? '';
    const analyzed = CaseSchema.parse(analyzeRes.body.caseRecord);

    // Patch G #2: analyzing NEVER runs Google Search automatically without user approval
    expect(searchSpy).not.toHaveBeenCalled();
    expect(analyzed.groundingState).toBe('SKIPPED');
    expect(analyzed.verificationProposals?.length ?? 0).toBeGreaterThan(0);

    // Unapproved verify call rejected with HTTP 400
    const unapprovedRes = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/verify`)
      .set('Cookie', cookieHeader)
      .send({ approve: false });
    expect(unapprovedRes.status).toBe(400);
    expect(searchSpy).not.toHaveBeenCalled();

    // Cross-session verify call rejected with HTTP 403
    const crossSessionRes = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/verify`)
      .send({ approve: true });
    expect(crossSessionRes.status).toBe(403);

    // Approved verify call runs Lane B -> VERIFIED_BY_OFFICIAL_SOURCE
    const verifyRes = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/verify`)
      .set('Cookie', cookieHeader)
      .send({ approve: true });
    expect(verifyRes.status).toBe(200);
    expect(searchSpy).toHaveBeenCalledTimes(1);

    const verifiedCase = CaseSchema.parse(verifyRes.body.caseRecord);
    expect(verifiedCase.groundingState).toBe('AVAILABLE');
    expect(verifiedCase.evidence).toHaveLength(1);
    expect(verifiedCase.evidence[0].status).toBe('VERIFIED_BY_OFFICIAL_SOURCE');
    expect(verifiedCase.evidence[0].canonicalUrl).toBe('https://www.gst.gov.in/help/drc01');
    expect(verifiedCase.evidence[0].isOfficialDomain).toBe(true);
    expect(verifiedCase.evidence[0].limitations).toContain(
      'Verifying a general rule does not verify your personal eligibility.'
    );

    // ToolRegistry: open_official_site requires userConfirmedOpen=true and verified evidence canonicalUrl
    const unconfirmedTool = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({
        toolId: 'open_official_site',
        evidenceId: verifiedCase.evidence[0].id,
        targetUrl: 'https://www.gst.gov.in/help/drc01',
        userConfirmedOpen: false,
      });
    expect(unconfirmedTool.status).toBe(403);

    const jsSchemeTool = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({
        toolId: 'open_official_site',
        targetUrl: 'javascript:alert(1)',
        userConfirmedOpen: true,
      });
    expect(jsSchemeTool.status).toBe(403);

    const ungroundedUrlTool = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({
        toolId: 'open_official_site',
        targetUrl: 'https://not-in-evidence.gov.in',
        userConfirmedOpen: true,
      });
    expect(ungroundedUrlTool.status).toBe(403);

    const allowedSiteTool = await request(ctx.app)
      .post(`/api/cases/${analyzed.caseId}/tools/execute`)
      .set('Cookie', cookieHeader)
      .send({
        toolId: 'open_official_site',
        evidenceId: verifiedCase.evidence[0].id,
        targetUrl: 'https://www.gst.gov.in/help/drc01',
        userConfirmedOpen: true,
      });
    expect(allowedSiteTool.status).toBe(200);
    expect(allowedSiteTool.body.content).toBe('https://www.gst.gov.in/help/drc01');

    // Editing a fact marks existing evidence stale and resets verification proposal to PENDING_APPROVAL
    const patchRes = await request(ctx.app)
      .patch(`/api/cases/${analyzed.caseId}/facts/${verifiedCase.facts[0].id}`)
      .set('Cookie', cookieHeader)
      .send({ value: 'SYNTH-DRC-2026-999' });
    expect(patchRes.status).toBe(200);
    const patchedCase = CaseSchema.parse(patchRes.body.caseRecord);
    expect(patchedCase.evidence[0].stale).toBe(true);
    expect(patchedCase.verificationProposals?.[0]?.status).toBe('PENDING_APPROVAL');

    // Offline / 429 degradation test
    const unavailableApp = createApp({
      config: makeTestConfig(false),
      llmClient: new MockLlmClient(),
      groundingClient: new GeminiGroundingClient({
        apiKey: 'synthetic-disabled-key',
        model: 'gemini-4-hydrogen',
        available: false,
      }),
    });
    contexts.push(unavailableApp);

    const a2 = await request(unavailableApp.app)
      .post('/api/cases/analyze')
      .send({
        selectedLanguage: 'en-IN',
        text: 'Received GST DRC-01 notice.',
        adultConfirmed: true,
      });
    const cookie2 = a2.headers['set-cookie']?.[0] ?? '';
    const v2 = await request(unavailableApp.app)
      .post(`/api/cases/${a2.body.caseRecord.caseId}/verify`)
      .set('Cookie', cookie2)
      .send({ approve: true });
    expect(v2.status).toBe(200);
    const degradedCase = CaseSchema.parse(v2.body.caseRecord);
    expect(degradedCase.groundingState).toBe('UNAVAILABLE_NO_BILLING');
    expect(degradedCase.evidence[0].status).toBe('UNVERIFIED');
    expect(degradedCase.evidence[0].canonicalUrl).toBeNull();
    expect(degradedCase.evidence[0].url).toBeNull();

    // UnconfiguredGroundingClient also returns honest UNVERIFIED
    const unconf = new UnconfiguredGroundingClient();
    const unconfRes = await unconf.searchClaim();
    expect(unconfRes.ok).toBe(false);
    expect(unconfRes.errorCode).toBe('UNCONFIGURED');
  });

  it('preserves legitimate scholarship scheme names in Lane B template sanitisation and proposals while rejecting genuine addresses', () => {
    expect(sanitizePublicTemplateParam('State Student Scholarship Portal')).toBe(
      'State Student Scholarship Portal'
    );
    expect(sanitizePublicTemplateParam('Flat 4B, 12 MG Road')).toBeNull();
    expect(sanitizePublicTemplateParam('House No. 42, Gandhi Nagar')).toBeNull();

    const proposals = buildVerificationProposals({
      laneAResults: [
        {
          intentPrimary: 'Understand documents required for student scholarship',
          intentSecondary: [],
          domains: ['CIVIC'],
          jurisdiction: 'India — Maharashtra',
          summary:
            'I need help understanding the documents required to apply for a student scholarship.',
          summaryOriginalLanguage:
            'I need help understanding the documents required to apply for a student scholarship.',
          modelSuggestedUrgency: 'ROUTINE',
          urgencyReasons: [],
          extractedPlainTextForSafetyCheck: null,
          attachmentReadable: true,
          attachmentPageCount: null,
          attachmentReadError: null,
          facts: [],
          timeline: [],
          missingInformation: [],
          contradictions: [],
          clarificationQuestions: [],
          proposedActions: [],
          detectedPiiEntities: {
            persons: ['Aarav Testuser'],
            exactLocations: [],
            idNumbers: [],
          },
          claimCandidates: [
            {
              claim:
                'Documents required to apply for a student scholarship on State Student Scholarship Portal',
              claimType: 'DOCUMENT_REQUIREMENT',
              actOrScheme: 'State Student Scholarship Portal',
              formCode: null,
              state: 'Maharashtra',
              year: '2026',
            },
          ],
        },
      ],
      facts: [],
      jurisdiction: 'India — Maharashtra',
      knownEntities: { persons: ['Aarav Testuser'], exactLocations: [], idNumbers: [] },
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0].parameters.actOrScheme).toBe('State Student Scholarship Portal');
    expect(proposals[0].query).toContain('State Student Scholarship Portal');
    expect(proposals[0].claim).toContain('student scholarship');
    expect(proposals[0].claim).not.toContain('[REDACTED_ADDRESS]');
  });
});
