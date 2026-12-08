import crypto from 'node:crypto';
import {
  EvidenceSchema,
  type Evidence,
  type EvidenceStatus,
  type GroundingState,
  type VerificationProposal,
} from '../../shared/schemas.js';
import type { GroundingClient, GroundingSearchResponse } from './groundingClient.js';
import {
  getRegistrableDomainKey,
  isSafePublicHttpsUrl,
  resolveGroundingRedirect,
  type RedirectResolutionResult,
  type RedirectResolverDeps,
} from './redirectResolver.js';

const GENERAL_ELIGIBILITY_NOTE =
  'Verifying a general rule does not verify your personal eligibility.';

interface SupportedChunkCandidate {
  chunkIndex: number;
  title: string;
  uri: string;
  excerpts: string[];
  resolution: RedirectResolutionResult;
}

function extractRuleDatesOrDayCounts(text: string): string[] {
  const matches = new Set<string>();
  const dayMatches = text.match(/\b\d{1,3}\s+(?:days?|months?|years?)\b/gi) ?? [];
  for (const m of dayMatches) matches.add(m.toLowerCase().replace(/\s+/g, ' '));
  const dateMatches =
    text.match(/\b(?:\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|(?:19|20)\d{2}-\d{2}-\d{2})\b/g) ?? [];
  for (const d of dateMatches) matches.add(d.toLowerCase());
  return Array.from(matches);
}

function detectSourceConflict(candidates: SupportedChunkCandidate[]): boolean {
  if (candidates.length < 2) return false;
  const signatures = candidates.map((c) => extractRuleDatesOrDayCounts(c.excerpts.join(' ')));
  const nonEmpty = signatures.filter((s) => s.length > 0);
  if (nonEmpty.length < 2) return false;

  const firstSet = new Set(nonEmpty[0]);
  for (let i = 1; i < nonEmpty.length; i++) {
    const other = nonEmpty[i];
    const hasOverlap = other.some((token) => firstSet.has(token));
    if (!hasOverlap) {
      return true;
    }
  }
  return false;
}

function isOutdatedMetadata(
  response: GroundingSearchResponse,
  caseDateIso: string
): boolean {
  const caseYear = Number(caseDateIso.slice(0, 4)) || 2026;
  const rawDateStr =
    typeof response.updatedAt === 'string'
      ? response.updatedAt
      : typeof response.publishedAt === 'string'
        ? response.publishedAt
        : null;
  if (rawDateStr) {
    const parsedYear = Number(rawDateStr.slice(0, 4));
    if (Number.isFinite(parsedYear) && parsedYear > 1990 && parsedYear <= caseYear - 2) {
      return true;
    }
  }
  const safeSupports = Array.isArray(response.supports) ? response.supports : [];
  const combinedExcerpts = safeSupports
    .map((s) => (typeof s?.segmentText === 'string' ? s.segmentText : ''))
    .join(' ');
  if (/\b(?:superseded|repealed|withdrawn|expired\s+(?:circular|rule|scheme))\b/i.test(combinedExcerpts)) {
    return true;
  }
  return false;
}

/**
 * Deterministic Lane B Step B2 metadata parser and status classifier.
 *
 * Strictly ignores any URLs written in model prose (groundedProse) and uses
 * ONLY groundingChunks tied to groundingSupports text spans.
 */
export async function verifySingleProposal(params: {
  proposal: VerificationProposal;
  groundingClient: GroundingClient;
  caseDateIso: string;
  redirectDeps?: RedirectResolverDeps;
  signal?: AbortSignal;
}): Promise<{
  evidenceItems: Evidence[];
  groundingStateHint: GroundingState;
}> {
  const retrievedAt = new Date().toISOString();
  let response: GroundingSearchResponse;
  try {
    const raw = await params.groundingClient.searchClaim(params.proposal.query, params.signal);
    if (!raw || typeof raw !== 'object') {
      throw new Error('INVALID_GROUNDING_RESPONSE');
    }
    response = raw;
  } catch {
    const unverified = EvidenceSchema.parse({
      id: crypto.randomUUID(),
      claim: params.proposal.claim,
      factIds: params.proposal.factIds,
      sourceTitle: 'Live verification was not performed',
      resolvedPublisher: null,
      url: null,
      canonicalUrl: null,
      publishedAt: null,
      updatedAt: null,
      retrievedAt,
      supportingExcerpt: null,
      status: 'UNVERIFIED',
      isOfficialDomain: false,
      limitations: `Verification provider encountered an unexpected error. ${GENERAL_ELIGIBILITY_NOTE}`,
      queryUsed: params.proposal.query,
      stale: false,
    });
    return { evidenceItems: [unverified], groundingStateHint: 'FAILED' };
  }

  if (!response.ok) {
    const stateHint: GroundingState =
      response.errorCode === 'NO_BILLING_429' || response.errorCode === 'UNCONFIGURED'
        ? 'UNAVAILABLE_NO_BILLING'
        : 'FAILED';

    const unverified = EvidenceSchema.parse({
      id: crypto.randomUUID(),
      claim: params.proposal.claim,
      factIds: params.proposal.factIds,
      sourceTitle: 'Live verification was not performed',
      resolvedPublisher: null,
      url: null,
      canonicalUrl: null,
      publishedAt: null,
      updatedAt: null,
      retrievedAt,
      supportingExcerpt: null,
      status: 'UNVERIFIED',
      isOfficialDomain: false,
      limitations: `${typeof response.errorMessage === 'string' && response.errorMessage.trim() ? response.errorMessage : 'Grounding service unavailable.'} ${GENERAL_ELIGIBILITY_NOTE}`,
      queryUsed: params.proposal.query,
      stale: false,
    });
    return { evidenceItems: [unverified], groundingStateHint: stateHint };
  }

  const safeChunks = Array.isArray(response.chunks) ? response.chunks : [];
  const safeSupports = Array.isArray(response.supports) ? response.supports : [];
  const safeQueries = Array.isArray(response.webSearchQueries)
    ? response.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
    : [];
  const safePublishedAt =
    typeof response.publishedAt === 'string' && response.publishedAt.trim().length > 0
      ? response.publishedAt.trim()
      : null;
  const safeUpdatedAt =
    typeof response.updatedAt === 'string' && response.updatedAt.trim().length > 0
      ? response.updatedAt.trim()
      : null;

  // Group excerpts STRICTLY by chunk index cited in groundingSupports (never keyword overlap or prose URLs).
  const chunkExcerptsMap = new Map<number, string[]>();
  for (const sup of safeSupports) {
    if (!sup || typeof sup !== 'object') continue;
    const excerpt = typeof sup.segmentText === 'string' ? sup.segmentText.trim() : '';
    if (!excerpt) continue;
    const indices = Array.isArray(sup.chunkIndices) ? sup.chunkIndices : [];
    for (const idx of indices) {
      if (typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < safeChunks.length) {
        const list = chunkExcerptsMap.get(idx) ?? [];
        list.push(excerpt);
        chunkExcerptsMap.set(idx, list);
      }
    }
  }

  if (chunkExcerptsMap.size === 0) {
    const noSpanEvidence = EvidenceSchema.parse({
      id: crypto.randomUUID(),
      claim: params.proposal.claim,
      factIds: params.proposal.factIds,
      sourceTitle: 'No grounded span matched claim',
      resolvedPublisher: null,
      url: null,
      canonicalUrl: null,
      publishedAt: safePublishedAt,
      updatedAt: safeUpdatedAt,
      retrievedAt,
      supportingExcerpt: null,
      status: 'UNVERIFIED',
      isOfficialDomain: false,
      limitations: `No groundingSupport span linked an authoritative source to this claim. Model prose URLs were discarded. ${GENERAL_ELIGIBILITY_NOTE}`,
      queryUsed: safeQueries[0] || params.proposal.query,
      stale: false,
    });
    return { evidenceItems: [noSpanEvidence], groundingStateHint: 'AVAILABLE' };
  }

  const candidates: SupportedChunkCandidate[] = [];
  for (const [chunkIndex, excerpts] of chunkExcerptsMap.entries()) {
    const chunk = safeChunks[chunkIndex];
    if (!chunk || typeof chunk.uri !== 'string' || !chunk.uri.trim()) continue;
    const resolution = await resolveGroundingRedirect(chunk.uri, params.redirectDeps);
    candidates.push({
      chunkIndex,
      title: typeof chunk.title === 'string' && chunk.title.trim() ? chunk.title.trim() : 'External source',
      uri: chunk.uri,
      excerpts,
      resolution,
    });
  }

  if (candidates.length === 0) {
    const noValidChunk = EvidenceSchema.parse({
      id: crypto.randomUUID(),
      claim: params.proposal.claim,
      factIds: params.proposal.factIds,
      sourceTitle: 'No valid grounded source returned',
      resolvedPublisher: null,
      url: null,
      canonicalUrl: null,
      publishedAt: safePublishedAt,
      updatedAt: safeUpdatedAt,
      retrievedAt,
      supportingExcerpt: null,
      status: 'UNVERIFIED',
      isOfficialDomain: false,
      limitations: `Grounding metadata contained no usable source URLs. ${GENERAL_ELIGIBILITY_NOTE}`,
      queryUsed: safeQueries[0] || params.proposal.query,
      stale: false,
    });
    return { evidenceItems: [noValidChunk], groundingStateHint: 'AVAILABLE' };
  }

  const distinctNonOfficialDomains = new Set<string>();
  for (const c of candidates) {
    if (c.resolution.resolved && c.resolution.canonicalUrl && !c.resolution.isOfficialDomain) {
      distinctNonOfficialDomains.add(getRegistrableDomainKey(new URL(c.resolution.canonicalUrl).hostname));
    }
  }

  const hasConflict = detectSourceConflict(candidates);
  const outdated = isOutdatedMetadata(response, params.caseDateIso);
  const queryUsed = safeQueries[0] || params.proposal.query;

  const evidenceItems: Evidence[] = candidates.map((c) => {
    let status: EvidenceStatus;
    const limitationNotes: string[] = [];

    if (hasConflict) {
      status = 'CONFLICTING_INFORMATION';
      limitationNotes.push(
        'Grounded sources state differing rules, dates, or thresholds; both sides are preserved for your review.'
      );
    } else if (outdated) {
      status = 'OUTDATED_INFORMATION';
      limitationNotes.push(
        'Retrieved source appears outdated or superseded relative to the case timeline.'
      );
    } else if (!c.resolution.resolved || !c.resolution.canonicalUrl) {
      // Patch G #3: if redirect inspection fails, status is PARTIALLY_VERIFIED, NEVER VERIFIED_BY_OFFICIAL_SOURCE
      status = 'PARTIALLY_VERIFIED';
      limitationNotes.push(
        `Redirect inspection did not confirm a canonical destination (${c.resolution.error || 'unresolved redirect'}).`
      );
    } else if (c.resolution.isOfficialDomain) {
      status = 'VERIFIED_BY_OFFICIAL_SOURCE';
      limitationNotes.push(
        'Canonical hostname matched the official domain allowlist after redirect verification.'
      );
    } else if (distinctNonOfficialDomains.size >= 2) {
      status = 'CORROBORATED_BY_INDEPENDENT_SOURCES';
      limitationNotes.push(
        'Supported across at least two independent non-official domains; not an official government domain.'
      );
    } else {
      status = 'PARTIALLY_VERIFIED';
      limitationNotes.push(
        'Supported by a non-official domain only; official government confirmation not yet established.'
      );
    }

    limitationNotes.push(GENERAL_ELIGIBILITY_NOTE);

    return EvidenceSchema.parse({
      id: crypto.randomUUID(),
      claim: params.proposal.claim,
      factIds: params.proposal.factIds,
      sourceTitle: c.title,
      resolvedPublisher: c.resolution.resolvedPublisher,
      url: isSafePublicHttpsUrl(c.uri).safe ? c.uri : null,
      canonicalUrl: c.resolution.canonicalUrl,
      publishedAt: safePublishedAt,
      updatedAt: safeUpdatedAt,
      retrievedAt,
      supportingExcerpt: c.excerpts.join(' ... '),
      status,
      isOfficialDomain: c.resolution.isOfficialDomain,
      limitations: limitationNotes.join(' '),
      queryUsed,
      stale: false,
    });
  });

  return { evidenceItems, groundingStateHint: 'AVAILABLE' };
}
