import crypto from 'node:crypto';
import type { CaseRecord } from '../../shared/schemas.js';
import { evaluateDeterministicTriage } from '../../shared/triage.js';
import { isValidPilotInviteCode } from '../config/env.js';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const PILOT_EXCLUDED_HEALTH_RE =
  /\b(?:prescription|lab\s+report|blood\s+test|hba1c|cholesterol|thyroid|tsh|dosage|mg\s+tablet|diagnos(?:is|e|ed)|symptom(?:s)?|ecg|ekg|mri|ct\s+scan|x-?ray|discharge\s+summary|biopsy|pathology|hemoglobin|haemoglobin|glucose|insulin|clinical\s+advice|medical\s+report|doctor\s+prescription|medicine\s+dose)\b/i;

const PILOT_EXCLUDED_FINANCE_LEGAL_RE =
  /\b(?:stock\s+(?:tip|pick|trade)|mutual\s+fund\s+advice|portfolio\s+allocation|crypto\s+trading|investment\s+decision|should\s+i\s+sue|binding\s+legal\s+opinion|legal\s+determination|loan\s+approval\s+decision|financial\s+advice)\b/i;

const INDIC_SCRIPT_RE = /[\u0900-\u097F\u0980-\u09FF]/g;

export interface PilotScopeRejection {
  status: number;
  body: {
    error: string;
    pilotScopeExcluded: true;
    excludedCategory: string;
    verifiedHelplines?: string[];
  };
}

export function constantTimeEqualsSecret(candidate: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function verifyPilotInviteCode(
  candidate: string | null | undefined,
  configuredCodes: string[]
): { valid: boolean; matchedHash: string | null } {
  const trimmed = (candidate ?? '').trim();
  if (!trimmed || configuredCodes.length === 0) {
    return { valid: false, matchedHash: null };
  }
  let matchedHash: string | null = null;
  for (const code of configuredCodes) {
    const validCode = code.trim();
    if (isValidPilotInviteCode(validCode) && constantTimeEqualsSecret(trimmed, validCode)) {
      matchedHash = sha256Hex(validCode);
    }
  }
  return { valid: matchedHash !== null, matchedHash };
}

export function evaluatePilotTextExclusion(
  triageItems: Array<{ text: string; origin: 'LIVE_USER' | 'DOCUMENT' }>,
  combinedText: string
): PilotScopeRejection | null {
  const indicChars = (combinedText.match(INDIC_SCRIPT_RE) ?? []).length;
  if (indicChars >= 4) {
    return {
      status: 400,
      body: {
        error:
          'Stage 2A controlled pilot accepts English civic notices only. Unreviewed Hindi and Bengali content is excluded from this initial pilot.',
        pilotScopeExcluded: true,
        excludedCategory: 'LANGUAGE',
      },
    };
  }

  const preTriage = evaluateDeterministicTriage(triageItems);
  if (
    preTriage.liveSelfHarmTriggered ||
    preTriage.matches.some((m) => m.category === 'SELF_HARM')
  ) {
    return {
      status: 403,
      body: {
        error:
          'Crisis and self-harm support is excluded from this civic-only controlled pilot. If you are in distress, please contact Tele-MANAS (14416) or India Emergency (112) directly.',
        pilotScopeExcluded: true,
        excludedCategory: 'SELF_HARM',
        verifiedHelplines: ['14416', '112'],
      },
    };
  }
  if (
    preTriage.ruleBasedLevel === 'POTENTIAL_IMMEDIATE_DANGER' ||
    preTriage.ruleBasedLevel === 'HIGH_PRIORITY'
  ) {
    return {
      status: 403,
      body: {
        error:
          'Emergency, disaster-response, and acute medical workflows are excluded from this civic-only controlled pilot. If anyone is in immediate danger, dial 112 (India Emergency) directly.',
        pilotScopeExcluded: true,
        excludedCategory: 'EMERGENCY',
        verifiedHelplines: ['112'],
      },
    };
  }

  if (PILOT_EXCLUDED_HEALTH_RE.test(combinedText)) {
    return {
      status: 403,
      body: {
        error:
          'Healthcare, medical reports, prescriptions, and clinical guidance are excluded from this Stage 2A civic-only controlled pilot. Please consult a qualified clinician directly.',
        pilotScopeExcluded: true,
        excludedCategory: 'HEALTH',
      },
    };
  }

  if (PILOT_EXCLUDED_FINANCE_LEGAL_RE.test(combinedText)) {
    return {
      status: 403,
      body: {
        error:
          'Financial investment decisions and binding legal determinations are excluded from this Stage 2A civic-only controlled pilot.',
        pilotScopeExcluded: true,
        excludedCategory: 'FINANCIAL_OR_LEGAL',
      },
    };
  }

  return null;
}

export function evaluatePilotCaseExclusion(caseRecord: CaseRecord): PilotScopeRejection | null {
  // 1. Check detected languages across transcripts and extracted facts (Stage 2A is en-IN only)
  const hasNonEnglishTranscript = (caseRecord.voiceTranscripts ?? []).some(
    (vt) => vt.detectedLanguage !== 'en-IN'
  );
  const hasNonEnglishFact = caseRecord.facts.some((f) => f.detectedLanguage !== 'en-IN');
  if (hasNonEnglishTranscript || hasNonEnglishFact || caseRecord.selectedLanguage !== 'en-IN') {
    return {
      status: 400,
      body: {
        error:
          'Stage 2A controlled pilot accepts English civic notices only. Unreviewed Hindi and Bengali content is excluded from this initial pilot.',
        pilotScopeExcluded: true,
        excludedCategory: 'LANGUAGE',
      },
    };
  }

  // 2. Inspect ALL extracted multimodal text (transcripts, summaries, facts, timeline, conflicts, clarifications)
  const extractedParts: string[] = [
    caseRecord.summary,
    caseRecord.summaryOriginalLanguage,
    caseRecord.intent.primary,
    ...caseRecord.intent.secondary,
    ...(caseRecord.voiceTranscripts ?? []).flatMap((vt) => [
      vt.originalTranscript,
      vt.englishSummary,
    ]),
    ...caseRecord.facts.flatMap((f) => [f.label, f.value, f.sourceSpan ?? '']),
    ...caseRecord.timeline.flatMap((t) => [t.label, t.description]),
    ...caseRecord.contradictions.flatMap((c) => [
      c.description,
      c.sideA.value,
      c.sideB.value,
      c.whyItMatters,
      c.resolution ?? '',
    ]),
    ...caseRecord.missingInformation,
    ...caseRecord.clarificationQuestions.flatMap((q) => [q.question, q.answer ?? '']),
  ].filter((s) => typeof s === 'string' && s.trim().length > 0);

  if (extractedParts.length > 0) {
    const combinedExtracted = extractedParts.join(' ');
    const extractedRejection = evaluatePilotTextExclusion(
      [{ text: combinedExtracted, origin: 'DOCUMENT' }],
      combinedExtracted
    );
    if (extractedRejection) {
      return extractedRejection;
    }
  }

  // 3. Enforce approved Stage 2A domain and urgency ceiling (exclude HEALTH, EMERGENCY, HIGH_PRIORITY, DANGER)
  const hasExcludedDomain =
    caseRecord.domains.includes('HEALTH') ||
    caseRecord.domains.includes('EMERGENCY') ||
    !caseRecord.domains.includes('CIVIC') ||
    Boolean(caseRecord.healthcareSummary) ||
    (caseRecord.emergencyGuidance?.length ?? 0) > 0 ||
    caseRecord.urgency.level === 'POTENTIAL_IMMEDIATE_DANGER' ||
    caseRecord.urgency.level === 'HIGH_PRIORITY';
  if (!hasExcludedDomain) {
    return null;
  }
  const isEmergencyOrUrgent =
    caseRecord.domains.includes('EMERGENCY') ||
    caseRecord.urgency.level === 'POTENTIAL_IMMEDIATE_DANGER' ||
    caseRecord.urgency.level === 'HIGH_PRIORITY';
  return {
    status: 403,
    body: {
      error: isEmergencyOrUrgent
        ? 'Emergency, disaster, and urgent medical situations are excluded from this Stage 2A civic-only controlled pilot. If anyone is in immediate danger, dial 112 (India Emergency) or 14416 (Tele-MANAS) directly.'
        : 'This submission falls outside the Stage 2A English civic-only controlled pilot scope (healthcare, emergency, clinical, financial, and non-civic cases are excluded).',
      pilotScopeExcluded: true,
      excludedCategory: isEmergencyOrUrgent
        ? 'EMERGENCY'
        : caseRecord.domains.includes('HEALTH') || Boolean(caseRecord.healthcareSummary)
          ? 'HEALTH'
          : 'OUT_OF_SCOPE',
      ...(isEmergencyOrUrgent ? { verifiedHelplines: ['112', '14416'] } : {}),
    },
  };
}

export function parseStrictOriginHeader(raw: string): { normalized: string; url: URL } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
    return null;
  }
  const effectivePort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  const portNum = Number(effectivePort);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return null;
  }
  return {
    normalized: `${parsed.protocol}//${parsed.hostname.toLowerCase()}:${effectivePort}`,
    url: parsed,
  };
}

export function parseStrictHostHeader(
  rawHost: unknown,
  scheme: 'http:' | 'https:'
): { normalized: string; url: URL } | null {
  if (typeof rawHost !== 'string') return null;
  const trimmed = rawHost.trim();
  if (!trimmed || /[\s,@/\\]/.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(`${scheme}//${trimmed}`);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    return null;
  }
  if (!parsed.hostname) return null;
  const effectivePort = parsed.port || (scheme === 'https:' ? '443' : '80');
  const portNum = Number(effectivePort);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return null;
  }
  return {
    normalized: `${scheme}//${parsed.hostname.toLowerCase()}:${effectivePort}`,
    url: parsed,
  };
}

export function isDevLoopbackOriginPair(originUrl: URL, expectedUrl: URL): boolean {
  if (originUrl.protocol !== 'http:' || expectedUrl.protocol !== 'http:') {
    return false;
  }
  return (
    LOOPBACK_HOSTS.has(originUrl.hostname.toLowerCase()) &&
    LOOPBACK_HOSTS.has(expectedUrl.hostname.toLowerCase())
  );
}
