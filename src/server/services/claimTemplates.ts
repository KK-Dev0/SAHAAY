import crypto from 'node:crypto';
import { scrubPersonalDetails, type KnownPiiEntities } from '../../shared/piiScrubber.js';
import type {
  ClaimType,
  Fact,
  LaneAOutput,
  VerificationProposal,
} from '../../shared/schemas.js';

export const MAX_SEARCH_QUERY_LENGTH = 120;
const ALLOWED_PARAM_CHARS_RE = /^[A-Za-z0-9\s\-/.():,]+$/;
const LONG_DIGIT_RUN_RE = /\d{5,}/;
const REDACTION_MARKER_RE = /\[REDACTED_[A-Z_]+\]/;

export interface RawClaimCandidate {
  claim: string;
  claimType: ClaimType;
  actOrScheme: string | null;
  formCode: string | null;
  state: string | null;
  year: string | null;
}

/**
 * Validates a single public template parameter per Patch G #1 and Section 7:
 * 1) Runs two-layer PII scrubbing (regex + Lane A PERSON/LOCATION_EXACT/ID_NUMBER).
 * 2) Rejects tainted/smuggled values, disallowed characters, or digit runs longer than 4.
 */
export function sanitizePublicTemplateParam(
  rawValue: string | null | undefined,
  knownEntities?: KnownPiiEntities,
  options?: { isYear?: boolean }
): string | null {
  if (!rawValue) return null;
  const trimmed = rawValue.replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;

  const scrubbed = scrubPersonalDetails(trimmed, knownEntities);
  if (REDACTION_MARKER_RE.test(scrubbed) || scrubbed !== trimmed) {
    return null;
  }

  if (LONG_DIGIT_RUN_RE.test(trimmed)) {
    return null;
  }

  if (!ALLOWED_PARAM_CHARS_RE.test(trimmed)) {
    return null;
  }

  if (options?.isYear) {
    const yearMatch = trimmed.match(/^(19|20)\d{2}$/);
    return yearMatch ? yearMatch[0] : null;
  }

  return trimmed.slice(0, 48).trim() || null;
}

/**
 * Builds a deterministic, jurisdiction-scoped Lane B search query strictly from server templates.
 * Enforces Patch G #1 limits: <= 120 chars, restricted character set, and no digit run > 4.
 */
export function buildTemplatedSearchQuery(
  candidate: RawClaimCandidate,
  knownEntities?: KnownPiiEntities
): {
  query: string;
  parameters: VerificationProposal['parameters'];
} | null {
  const actOrScheme = sanitizePublicTemplateParam(candidate.actOrScheme, knownEntities);
  const formCode = sanitizePublicTemplateParam(candidate.formCode, knownEntities);
  const state = sanitizePublicTemplateParam(candidate.state, knownEntities);
  const year = sanitizePublicTemplateParam(candidate.year, knownEntities, { isYear: true });

  // Require at least one valid public anchor (actOrScheme or formCode) so generic personal text never triggers search.
  if (!actOrScheme && !formCode) {
    return null;
  }

  const scopeSuffix = [state, year, 'India official'].filter(Boolean).join(' ');
  const subject = [formCode, actOrScheme].filter(Boolean).join(' ');

  let template: string;
  switch (candidate.claimType) {
    case 'STATUTORY_DEADLINE':
      template = `official deadline to reply ${subject} ${scopeSuffix}`;
      break;
    case 'FILING_PROCEDURE':
      template = `official filing process ${subject} ${scopeSuffix}`;
      break;
    case 'OFFICIAL_PORTAL':
      template = `official government portal ${subject} ${scopeSuffix}`;
      break;
    case 'PENALTY_CONSEQUENCE':
      template = `official rules penalty ${subject} ${scopeSuffix}`;
      break;
    case 'PUBLIC_ADVISORY':
      template = `official public advisory ${subject} ${scopeSuffix}`;
      break;
    case 'DOCUMENT_REQUIREMENT':
      template = `required documents ${subject} ${scopeSuffix}`;
      break;
  }

  const normalized = template.replace(/\s+/g, ' ').trim();
  if (LONG_DIGIT_RUN_RE.test(normalized) || !ALLOWED_PARAM_CHARS_RE.test(normalized)) {
    return null;
  }

  const capped =
    normalized.length <= MAX_SEARCH_QUERY_LENGTH
      ? normalized
      : normalized.slice(0, MAX_SEARCH_QUERY_LENGTH).replace(/\s+\S*$/, '').trim();

  if (!capped || LONG_DIGIT_RUN_RE.test(capped)) {
    return null;
  }

  return {
    query: capped,
    parameters: {
      actOrScheme,
      formCode,
      state,
      year,
    },
  };
}

/**
 * Generates server-templated VerificationProposal objects from Lane A claim candidates
 * (or safe public civic rule patterns detected in facts) with PII stripped.
 */
export function buildVerificationProposals(params: {
  laneAResults: LaneAOutput[];
  facts: Fact[];
  jurisdiction: string | null;
  knownEntities: KnownPiiEntities;
}): VerificationProposal[] {
  const proposals: VerificationProposal[] = [];
  const seenQueries = new Set<string>();

  // Section 9 item 2: Never pass patient-identifiable healthcare details to Lane B search.
  const hasHealthcareDomain = params.laneAResults.some((r) => r.domains.includes('HEALTH'));
  if (hasHealthcareDomain) {
    return [];
  }

  const normalizedState = (() => {
    if (!params.jurisdiction) return null;
    const match = params.jurisdiction.match(/India\s*[—–-]\s*([A-Za-z\s]+)/i);
    if (match?.[1]) return match[1].trim();
    return params.jurisdiction.toLowerCase() === 'india' ? null : params.jurisdiction;
  })();

  const allCandidates: RawClaimCandidate[] = [];
  for (const res of params.laneAResults) {
    for (const c of res.claimCandidates ?? []) {
      allCandidates.push({
        ...c,
        state: c.state ?? normalizedState,
      });
    }
  }

  // Deterministic civic public-code fallback when Lane A returns civic facts (e.g. DRC-01 / RTI / tax assessment) without explicit claimCandidates
  if (allCandidates.length === 0) {
    const joinedFacts = params.facts.map((f) => `${f.label} ${f.value}`).join(' ');
    const codeMatch = joinedFacts.match(/\b(DRC-01|ASMT-10|RTI|GSTR-\d+[A-Z]?|Section\s+\d{1,3}[A-Z]?)\b/i);
    if (codeMatch?.[1]) {
      allCandidates.push({
        claim: `Verify official rules and response timeline for ${codeMatch[1]} in India.`,
        claimType: 'STATUTORY_DEADLINE',
        actOrScheme: /DRC|ASMT|GSTR/i.test(codeMatch[1]) ? 'GST' : null,
        formCode: codeMatch[1],
        state: normalizedState,
        year: '2026',
      });
    }
  }

  for (const candidate of allCandidates) {
    const built = buildTemplatedSearchQuery(candidate, params.knownEntities);
    if (!built) continue;
    const dedupeKey = built.query.toLowerCase();
    if (seenQueries.has(dedupeKey)) continue;
    seenQueries.add(dedupeKey);

    const scrubbedClaim = scrubPersonalDetails(candidate.claim, params.knownEntities)
      .replace(/\d{5,}/g, '[REDACTED_NUMBER]')
      .trim();
    if (!scrubbedClaim) continue;

    const matchingFactIds = params.facts
      .filter((f) => {
        const hay = `${f.label} ${f.value}`.toLowerCase();
        return (
          (built.parameters.formCode && hay.includes(built.parameters.formCode.toLowerCase())) ||
          (built.parameters.actOrScheme && hay.includes(built.parameters.actOrScheme.toLowerCase()))
        );
      })
      .map((f) => f.id);

    proposals.push({
      id: crypto.randomUUID(),
      claim: scrubbedClaim,
      claimType: candidate.claimType,
      factIds: matchingFactIds,
      query: built.query,
      parameters: built.parameters,
      status: 'PENDING_APPROVAL',
    });

    if (proposals.length >= 4) break;
  }

  return proposals;
}
