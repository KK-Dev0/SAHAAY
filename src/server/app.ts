import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';
import { CapabilitiesSchema, CaseSchema, type Evidence, type GroundingState } from '../shared/schemas.js';
import type { KnownPiiEntities } from '../shared/piiScrubber.js';
import { evaluateDeterministicTriage } from '../shared/triage.js';
import {
  isValidApiClientToken,
  isValidPilotInviteCode,
  normalizeOriginString,
  PILOT_HARD_MAX_CONCURRENT_SESSIONS,
  validatePilotStartupConfig,
  type ServerConfig,
} from './config/env.js';
import { getVerifiedHelplines } from './config/helplines.js';
import {
  GeminiGroundingClient,
  UnconfiguredGroundingClient,
  type GroundingClient,
} from './services/groundingClient.js';
import {
  extractUpstreamHttpStatus,
  getLlmErrorDiagnostics,
  parseRetryAfterMs,
  type LlmClient,
} from './services/llmClient.js';
import type { RedirectResolverDeps } from './services/redirectResolver.js';
import { verifySingleProposal } from './services/verificationEngine.js';
import {
  answerClarificationAndRecompute,
  confirmEmergencyLocation,
  editFactAndRecompute,
  resolveContradictionAndRecompute,
} from './services/incrementalDag.js';
import { AnalyzeCaseRequestSchema, runPhase1Pipeline } from './services/pipeline.js';
import { isTrustedHttpsRequest, SessionStore } from './services/sessionStore.js';
import { ToolRegistry } from './services/toolRegistry.js';
import { isReplayDemoId, REPLAY_DEMOS } from '../shared/replayDemos.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

const PILOT_EXCLUDED_HEALTH_RE =
  /\b(?:prescription|lab\s+report|blood\s+test|hba1c|cholesterol|thyroid|tsh|dosage|mg\s+tablet|diagnos(?:is|e|ed)|symptom(?:s)?|ecg|ekg|mri|ct\s+scan|x-?ray|discharge\s+summary|biopsy|pathology|hemoglobin|haemoglobin|glucose|insulin|clinical\s+advice|medical\s+report|doctor\s+prescription|medicine\s+dose)\b/i;

const PILOT_EXCLUDED_FINANCE_LEGAL_RE =
  /\b(?:stock\s+(?:tip|pick|trade)|mutual\s+fund\s+advice|portfolio\s+allocation|crypto\s+trading|investment\s+decision|should\s+i\s+sue|binding\s+legal\s+opinion|legal\s+determination|loan\s+approval\s+decision|financial\s+advice)\b/i;

const INDIC_SCRIPT_RE = /[\u0900-\u097F\u0980-\u09FF]/g;

function constantTimeEqualsSecret(candidate: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function verifyPilotInviteCode(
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

interface PilotScopeRejection {
  status: number;
  body: {
    error: string;
    pilotScopeExcluded: true;
    excludedCategory: string;
    verifiedHelplines?: string[];
  };
}

function evaluatePilotTextExclusion(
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

function evaluatePilotCaseExclusion(
  caseRecord: import('../shared/schemas.js').CaseRecord
): PilotScopeRejection | null {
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

function parseStrictOriginHeader(raw: string): { normalized: string; url: URL } | null {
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

function parseStrictHostHeader(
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

function isDevLoopbackOriginPair(originUrl: URL, expectedUrl: URL): boolean {
  if (originUrl.protocol !== 'http:' || expectedUrl.protocol !== 'http:') {
    return false;
  }
  return (
    LOOPBACK_HOSTS.has(originUrl.hostname.toLowerCase()) &&
    LOOPBACK_HOSTS.has(expectedUrl.hostname.toLowerCase())
  );
}

const VerifyCaseRequestSchema = z.object({
  approve: z.literal(true),
  queryIds: z.array(z.string().min(1)).optional(),
});

const SAFE_HTTP_STATUS_PHRASES = new Set([
  'Bad Request',
  'Unauthorized',
  'Forbidden',
  'Not Found',
  'Request Timeout',
  'Too Many Requests',
  'Internal Server Error',
  'Bad Gateway',
  'Service Unavailable',
  'Gateway Timeout',
]);

function extractProviderErrorMetadata(rawMessage: string): {
  providerErrorCode: number | null;
  providerStatus: string | null;
} {
  const trimmed = rawMessage.trim();
  if (!trimmed) {
    return { providerErrorCode: null, providerStatus: null };
  }

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { providerErrorCode: null, providerStatus: null };
  }

  const errObj = (parsed as Record<string, unknown>).error;
  if (!errObj || typeof errObj !== 'object' || Array.isArray(errObj)) {
    return { providerErrorCode: null, providerStatus: null };
  }

  const rawCode = (errObj as Record<string, unknown>).code;
  let providerErrorCode: number | null = null;
  if (typeof rawCode === 'number' && Number.isInteger(rawCode) && rawCode >= 0 && rawCode <= 9999) {
    providerErrorCode = rawCode;
  } else if (typeof rawCode === 'string' && /^\d{1,4}$/.test(rawCode.trim())) {
    providerErrorCode = Number(rawCode.trim());
  }

  const rawStatus = (errObj as Record<string, unknown>).status;
  let providerStatus: string | null = null;
  if (typeof rawStatus === 'string') {
    const candidate = rawStatus.trim();
    if (/^[A-Z][A-Z0-9_]{1,40}$/.test(candidate) || SAFE_HTTP_STATUS_PHRASES.has(candidate)) {
      providerStatus = candidate;
    }
  }

  return { providerErrorCode, providerStatus };
}

function buildAnalyzeFailureLog(
  err: unknown,
  context: { elapsedMs: number; hasAttachments: boolean }
): {
  event: 'SAHAAY_ANALYZE_FAILURE';
  route: '/api/cases/analyze';
  errorName: string | null;
  upstreamHttpStatus: number | null;
  providerErrorCode: number | null;
  providerStatus: string | null;
  model: string | null;
  attempts: number | null;
  elapsedMs: number;
  hasAttachments: boolean;
} {
  let errorName: string | null = null;
  let upstreamHttpStatus: number | null = null;
  let rawMessage = '';

  if (err && typeof err === 'object') {
    if ('name' in err && typeof (err as { name?: unknown }).name === 'string') {
      const candidate = (err as { name: string }).name.trim();
      if (/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(candidate)) {
        errorName = candidate;
      }
    }
    if ('status' in err && typeof (err as { status?: unknown }).status === 'number') {
      const status = (err as { status: number }).status;
      if (Number.isInteger(status) && status >= 100 && status <= 599) {
        upstreamHttpStatus = status;
      }
    }
    if ('message' in err && typeof (err as { message?: unknown }).message === 'string') {
      rawMessage = (err as { message: string }).message;
    }
  }

  const { providerErrorCode, providerStatus } = extractProviderErrorMetadata(rawMessage);
  const diag = getLlmErrorDiagnostics(err);
  const safeModel =
    typeof diag.model === 'string' && /^[A-Za-z0-9._:/-]{1,100}$/.test(diag.model)
      ? diag.model
      : null;
  const safeAttempts =
    typeof diag.attempts === 'number' && Number.isInteger(diag.attempts) && diag.attempts > 0
      ? diag.attempts
      : null;

  return {
    event: 'SAHAAY_ANALYZE_FAILURE',
    route: '/api/cases/analyze',
    errorName,
    upstreamHttpStatus,
    providerErrorCode,
    providerStatus,
    model: safeModel,
    attempts: safeAttempts,
    elapsedMs: Math.max(0, Math.round(context.elapsedMs)),
    hasAttachments: context.hasAttachments,
  };
}

export interface AppContext {
  app: Express;
  sessionStore: SessionStore;
  toolRegistry: ToolRegistry;
  stop: () => void;
}

export function createApp(options: {
  config: ServerConfig;
  llmClient: LlmClient;
  groundingClient?: GroundingClient;
  redirectDeps?: RedirectResolverDeps;
  staticClientDir?: string;
  analyzeTimeoutMs?: number;
  patchTimeoutMs?: number;
}): AppContext {
  const { config, llmClient } = options;
  // Fail closed whenever PILOT_MODE is enabled with missing/invalid safeguards
  validatePilotStartupConfig(config);

  const isProductionMode = Boolean(
    config.isProduction ?? process.env.NODE_ENV?.trim().toLowerCase() === 'production'
  );
  const requireOriginHeader = Boolean(
    config.requireOriginHeader ?? (isProductionMode || config.pilotMode)
  );
  const configuredPublicOrigin = config.publicOrigin
    ? normalizeOriginString(config.publicOrigin)
    : null;
  // Safe fail-closed default: do not trust forwarded proxy headers unless explicitly configured
  const trustProxySetting = config.trustProxy !== undefined ? config.trustProxy : false;
  const configuredPilotCodes = (config.pilotInviteCodes ?? [])
    .map((c) => c.trim())
    .filter((c) => isValidPilotInviteCode(c));
  const nonBrowserApiToken =
    config.nonBrowserApiToken && isValidApiClientToken(config.nonBrowserApiToken)
      ? config.nonBrowserApiToken.trim()
      : null;

  const analyzeTimeoutMs = options.analyzeTimeoutMs ?? 90_000;
  const patchTimeoutMs = options.patchTimeoutMs ?? 30_000;
  const groundingClient: GroundingClient =
    options.groundingClient ??
    (config.geminiApiKey
      ? new GeminiGroundingClient({
          apiKey: config.geminiApiKey,
          model: config.modelFast,
          available: config.groundingAvailable,
        })
      : new UnconfiguredGroundingClient());
  const redirectDeps = options.redirectDeps;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxySetting);
  const effectiveMaxSessions = config.pilotMode
    ? Math.min(
        config.maxActiveSessions,
        config.pilotMaxConcurrentSessions ?? PILOT_HARD_MAX_CONCURRENT_SESSIONS
      )
    : config.maxActiveSessions;
  const toolRegistry = new ToolRegistry();
  const casePiiMap = new Map<string, KnownPiiEntities>();
  const sessionPiiIds = new Map<string, Set<string>>();
  const clearSessionPii = (sid: string) => {
    for (const cid of sessionPiiIds.get(sid) ?? []) {
      casePiiMap.delete(cid);
      toolRegistry.purgeCaseAudit(cid);
    }
    sessionPiiIds.delete(sid);
  };
  const rotateSessionPii = (oldSid: string, newSid: string) => {
    const existingIds = sessionPiiIds.get(oldSid);
    if (existingIds) {
      sessionPiiIds.delete(oldSid);
      sessionPiiIds.set(newSid, existingIds);
    }
  };
  const trackCasePii = (sid: string, caseId: string, entities: KnownPiiEntities) => {
    casePiiMap.set(caseId, entities);
    let set = sessionPiiIds.get(sid);
    if (!set) {
      set = new Set<string>();
      sessionPiiIds.set(sid, set);
    }
    set.add(caseId);
  };
  const sessionStore = new SessionStore({
    maxActiveSessions: effectiveMaxSessions,
    maxTotalRamMb: config.maxTotalRamMb,
    maxCasesPerSession: config.maxCasesPerSession,
    maxBytesPerSession: config.maxBytesPerSession,
    sessionTtlMs: config.sessionTtlMs,
    maxSessionLifetimeMs: config.maxSessionLifetimeMs,
    abandonedReservationMs: Math.max(65_000, analyzeTimeoutMs + 15_000),
    maxRequestsPerMinute: config.maxRequestsPerMinute,
    rejectOnSessionCap: Boolean(config.rejectOnSessionCap ?? (config.pilotMode || isProductionMode)),
    rejectOnReplayCap: Boolean(config.rejectOnReplayCap ?? (config.pilotMode || isProductionMode)),
    consumedInvitesFile: config.pilotConsumedInvitesFile,
    trustProxy: trustProxySetting,
    onSessionPurged: clearSessionPii,
    onSessionRotated: rotateSessionPii,
  });

  const sendSaveCaseError = (res: Response, err: unknown): void => {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'SESSION_CASE_QUOTA_EXCEEDED' || msg === 'SESSION_MEMORY_QUOTA_EXCEEDED') {
      res.status(429).json({
        error:
          'Session storage quota reached. Please end your session before adding more cases.',
      });
      return;
    }
    if (msg === 'SERVER_MEMORY_CAP_EXCEEDED') {
      res.status(503).json({
        error: 'Server memory cap reached due to active sessions. Please retry shortly.',
      });
      return;
    }
    if (msg === 'SESSION_NOT_FOUND') {
      res.status(404).json({ error: 'Case not found or session expired.' });
      return;
    }
    res.status(500).json({ error: 'Unable to save case update.' });
  };

  // Strict security headers, HSTS over trusted HTTPS, no-store on API responses, and CSP
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    const isHttps = isTrustedHttpsRequest(req, trustProxySetting);
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      res.setHeader('Pragma', 'no-cache');
    }
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'self'",
      ].join('; ')
    );
    next();
  });

  // Strict CSRF & Origin validation on every state-changing /api route (POST, PATCH, PUT, DELETE).
  // Never trusts arbitrary X-Forwarded-Host headers; validates full scheme + hostname + effective port.
  app.use('/api', (req, res, next) => {
    if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const expectedScheme: 'http:' | 'https:' = isTrustedHttpsRequest(req, trustProxySetting)
      ? 'https:'
      : 'http:';
    const parsedHost = parseStrictHostHeader(req.headers.host, expectedScheme);
    if (!parsedHost) {
      res.status(403).json({ error: 'Cross-origin request rejected: missing or invalid Host header.' });
      return;
    }

    const expectedOrigin = configuredPublicOrigin ?? parsedHost.normalized;
    const expectedOriginUrl = new URL(expectedOrigin);
    if (configuredPublicOrigin) {
      const expectedPort =
        expectedOriginUrl.port || (expectedOriginUrl.protocol === 'https:' ? '443' : '80');
      const expectedIsDefaultPort =
        (expectedOriginUrl.protocol === 'https:' && expectedPort === '443') ||
        (expectedOriginUrl.protocol === 'http:' && expectedPort === '80');
      const portMatches = parsedHost.url.port
        ? parsedHost.url.port === expectedPort
        : expectedIsDefaultPort;
      const hostMatchesPublicOrigin =
        parsedHost.url.hostname.toLowerCase() === expectedOriginUrl.hostname.toLowerCase() &&
        portMatches;
      if (!hostMatchesPublicOrigin) {
        res.status(403).json({ error: 'Cross-origin request rejected: Host header mismatch.' });
        return;
      }
    }

    const rawSecFetchSite = req.headers['sec-fetch-site'];
    const secFetchSite =
      typeof rawSecFetchSite === 'string' ? rawSecFetchSite.trim().toLowerCase() : null;

    // Raw Origin header check (never treat empty string or multiple headers as absent)
    const hasOriginHeader = Object.prototype.hasOwnProperty.call(req.headers, 'origin');
    const rawOrigin = req.headers.origin;
    if (hasOriginHeader) {
      if (typeof rawOrigin !== 'string') {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      const parsedOrigin = parseStrictOriginHeader(rawOrigin);
      if (!parsedOrigin) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      const exactMatch = parsedOrigin.normalized === expectedOrigin;
      const devLoopbackMatch =
        !isProductionMode &&
        !configuredPublicOrigin &&
        isDevLoopbackOriginPair(parsedOrigin.url, expectedOriginUrl);

      if (!exactMatch && !devLoopbackMatch) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      if (secFetchSite && secFetchSite !== 'same-origin') {
        if (!(devLoopbackMatch && !isProductionMode)) {
          res.status(403).json({ error: 'Cross-origin request rejected.' });
          return;
        }
      }
      next();
      return;
    }

    // Origin header absent: reject cross-site Fetch Metadata unconditionally
    if (secFetchSite && secFetchSite !== 'same-origin') {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }

    // Fallback: if Referer header is present, validate its origin strictly
    const rawReferer = req.headers.referer;
    if (rawReferer !== undefined) {
      if (typeof rawReferer !== 'string') {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      let refererOriginStr: string;
      try {
        refererOriginStr = new URL(rawReferer).origin;
      } catch {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      const parsedRefOrigin = parseStrictOriginHeader(refererOriginStr);
      if (!parsedRefOrigin) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      const refExactMatch = parsedRefOrigin.normalized === expectedOrigin;
      const refDevLoopbackMatch =
        !isProductionMode &&
        !configuredPublicOrigin &&
        isDevLoopbackOriginPair(parsedRefOrigin.url, expectedOriginUrl);
      if (!refExactMatch && !refDevLoopbackMatch) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      next();
      return;
    }

    // Neither Origin nor Referer present: documented non-browser API Bearer token path.
    // Rejects browser Fetch Metadata (Sec-Fetch-*) while permitting legitimate non-browser
    // clients to send their session cookie across follow-up stateful requests.
    const rawAuth = req.headers.authorization;
    if (typeof rawAuth === 'string' && rawAuth.trim().length > 0) {
      const hasBrowserFetchHeaders = Boolean(
        req.headers['sec-fetch-mode'] || req.headers['sec-fetch-dest'] || secFetchSite
      );
      if (hasBrowserFetchHeaders) {
        res.status(403).json({ error: 'Cross-origin request rejected.' });
        return;
      }
      const bearerIpKey = `ip:${req.ip || 'local'}`;
      if (!sessionStore.isBearerAttemptAllowed(bearerIpKey)) {
        res.status(429).json({
          error: 'Too many invalid authentication attempts. Please wait and try again later.',
        });
        return;
      }
      const bearerMatch = /^Bearer\s+(.+)$/i.exec(rawAuth.trim());
      if (
        nonBrowserApiToken &&
        bearerMatch &&
        constantTimeEqualsSecret(bearerMatch[1].trim(), nonBrowserApiToken)
      ) {
        next();
        return;
      }
      sessionStore.recordBearerFailure(bearerIpKey);
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }

    // Reject browser-originated requests missing Origin/Referer
    if (req.headers['sec-fetch-mode'] || req.headers['sec-fetch-dest'] || secFetchSite) {
      res.status(403).json({ error: 'Origin header is required for state-changing requests.' });
      return;
    }

    // In production or pilot mode (or when explicitly required), reject missing-Origin requests
    if (requireOriginHeader) {
      res.status(403).json({ error: 'Origin header is required for state-changing requests.' });
      return;
    }

    next();
  });

  // Global IP + per-session rate limiting on /api BEFORE any expensive JSON body parsing (AUD-04 & AUD-12).
  // Lightweight public health/capabilities probes are excluded so health monitors never trigger 429.
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' && (req.path === '/health' || req.path === '/capabilities')) {
      next();
      return;
    }
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    const sid = sessionStore.readCookieSessionId(req);
    if (sid && !sessionStore.checkRateLimit(`session:${sid}`)) {
      res.status(429).json({ error: 'Session rate limit reached. Please pause briefly.' });
      return;
    }
    next();
  });

  // Tight default JSON body limit (256 KB) for all ordinary endpoints (replay, PATCH, verify, tools, etc.).
  // Large 50 MB parser is mounted ONLY on POST /api/cases/analyze AFTER pilot authentication (AUD-04).
  const smallJsonParser = express.json({ limit: '256kb' });
  const analyzeJsonParser = express.json({ limit: '50mb' });

  app.use('/api', (req, res, next) => {
    const normalizedPath = req.path.replace(/\/+$/, '');
    if (req.method === 'POST' && normalizedPath === '/cases/analyze') {
      next();
      return;
    }
    smallJsonParser(req, res, next);
  });

  interface PilotPreAuthState {
    pilotAuthorized: boolean;
    consumedInviteHash: string | null;
    promotedReplaySid: string | null;
  }

  const rollbackPilotPreAuth = (state: PilotPreAuthState | undefined) => {
    if (!state) return;
    if (state.consumedInviteHash) {
      sessionStore.releaseSingleUseInviteHash(state.consumedInviteHash);
      state.consumedInviteHash = null;
    }
    if (state.promotedReplaySid) {
      sessionStore.rollbackReplayPromotion(state.promotedReplaySid);
      state.promotedReplaySid = null;
    }
  };

  // Pre-body pilot authentication for POST /api/cases/analyze: rejects uninvited callers
  // BEFORE buffering or parsing up to 50 MB of JSON (AUD-01, AUD-03, AUD-04, AUD-06, AUD-12).
  const pilotAnalyzePreAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!config.pilotMode) {
      res.locals.pilotPreAuth = {
        pilotAuthorized: false,
        consumedInviteHash: null,
        promotedReplaySid: null,
      } satisfies PilotPreAuthState;
      next();
      return;
    }

    const ipKey = `ip:${req.ip || 'local'}`;
    if (sessionStore.hasActiveLivePilotSession(req)) {
      res.locals.pilotPreAuth = {
        pilotAuthorized: true,
        consumedInviteHash: null,
        promotedReplaySid: null,
      } satisfies PilotPreAuthState;
      next();
      return;
    }

    // Atomic synchronous replay-to-live promotion reservation (closes concurrent TOCTOU race)
    const promotedReplaySid = sessionStore.tryBeginReplayPromotion(req);
    if (promotedReplaySid) {
      res.locals.pilotPreAuth = {
        pilotAuthorized: true,
        consumedInviteHash: null,
        promotedReplaySid,
      } satisfies PilotPreAuthState;
      next();
      return;
    }

    // Header-only invite code authentication (never parses untrusted body before auth)
    if (!sessionStore.isInviteAttemptAllowed(ipKey)) {
      res.status(429).json({
        error:
          'Too many invalid pilot invitation attempts. Please wait 15 minutes before trying again.',
        pilotScopeExcluded: true,
        excludedCategory: 'INVITE_RATE_LIMITED',
      });
      return;
    }
    const headerInvite =
      typeof req.headers['x-pilot-invite-code'] === 'string'
        ? req.headers['x-pilot-invite-code']
        : undefined;
    const inviteCheck = verifyPilotInviteCode(headerInvite, configuredPilotCodes);
    if (!inviteCheck.valid) {
      sessionStore.recordInviteFailure(ipKey);
      res.status(403).json({
        error:
          'This SAHAAY deployment is an invite-only controlled pilot. A valid pilot invitation code is required.',
        pilotScopeExcluded: true,
        excludedCategory: 'INVITE_REQUIRED',
      });
      return;
    }

    let consumedInviteHash: string | null = null;
    if (config.pilotSingleUseInvites && inviteCheck.matchedHash) {
      if (!sessionStore.tryConsumeSingleUseInviteHash(inviteCheck.matchedHash)) {
        // Penalize reuse identically to invalid attempts and avoid revealing used-code oracle (AUD-06)
        sessionStore.recordInviteFailure(ipKey);
        res.status(403).json({
          error:
            'This SAHAAY deployment is an invite-only controlled pilot. A valid pilot invitation code is required.',
          pilotScopeExcluded: true,
          excludedCategory: 'INVITE_REQUIRED',
        });
        return;
      }
      consumedInviteHash = inviteCheck.matchedHash;
    }

    res.locals.pilotPreAuth = {
      pilotAuthorized: true,
      consumedInviteHash,
      promotedReplaySid: null,
    } satisfies PilotPreAuthState;
    next();
  };

  const parseAnalyzeJsonSafely = (req: Request, res: Response, next: NextFunction) => {
    analyzeJsonParser(req, res, (err) => {
      if (err) {
        rollbackPilotPreAuth(res.locals.pilotPreAuth as PilotPreAuthState | undefined);
        next(err);
        return;
      }
      next();
    });
  };

  // Minimal public health endpoint: never exposes API-key presence, session caps, config, or secrets
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      status: 'healthy',
    });
  });

  app.get('/api/capabilities', (_req, res) => {
    const pilotEnabled = Boolean(config.pilotMode);
    const payload = CapabilitiesSchema.parse({
      phase: 4,
      llmMode: llmClient.mode,
      modelFast: config.modelFast,
      modelStrong: config.modelStrong,
      groundingAvailable: groundingClient.available,
      featureFlags: {
        voiceEnabled: true,
        factEditingEnabled: true,
        readAloudEnabled: true,
        verificationUiEnabled: true,
        healthcareModuleEnabled: !pilotEnabled,
        emergencyModuleEnabled: !pilotEnabled,
        videoEnabled: false,
      },
      limits: {
        maxAttachments: config.maxAttachments,
        maxImageBytes: config.maxImageBytes,
        maxPdfBytes: config.maxPdfBytes,
        maxAudioBytes: config.maxAudioBytes,
        maxAudioDurationSec: config.maxAudioDurationSec,
        maxBase64RequestBytes: config.maxBase64RequestBytes,
      },
      verifiedHelplines: getVerifiedHelplines(),
      ...(pilotEnabled
        ? {
            pilotScope: {
              enabled: true,
              inviteRequired: true,
              allowedLanguages: ['en-IN' as const],
              allowedDomains: ['CIVIC' as const],
              excludedDomains: ['HEALTH' as const, 'EMERGENCY' as const],
            },
          }
        : {}),
    });
    res.json(payload);
  });

  app.post('/api/cases/analyze', pilotAnalyzePreAuth, parseAnalyzeJsonSafely, async (req, res) => {
    const preAuth = (res.locals.pilotPreAuth as PilotPreAuthState | undefined) ?? {
      pilotAuthorized: false,
      consumedInviteHash: null,
      promotedReplaySid: null,
    };

    const parsedReq = AnalyzeCaseRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      rollbackPilotPreAuth(preAuth);
      res.status(400).json({
        error: 'Please check your submission: confirm 18+ age and provide text or supported files.',
      });
      return;
    }

    // Server-enforced Controlled Pilot (Stage 2A) consent, language & pre-extraction guardrails
    const pilotAuthorized = preAuth.pilotAuthorized;
    if (config.pilotMode) {
      if (parsedReq.data.pilotConsentConfirmed !== true) {
        rollbackPilotPreAuth(preAuth);
        res.status(400).json({
          error:
            'Explicit controlled-pilot consent confirmation (pilotConsentConfirmed: true) is required alongside 18+ confirmation.',
        });
        return;
      }

      if (parsedReq.data.selectedLanguage !== 'en-IN') {
        rollbackPilotPreAuth(preAuth);
        res.status(400).json({
          error:
            'Stage 2A controlled pilot is restricted to English (en-IN) civic and administrative notices. Unreviewed Hindi and Bengali support is excluded from this initial pilot.',
          pilotScopeExcluded: true,
          excludedCategory: 'LANGUAGE',
        });
        return;
      }

      const triageItems = [
        ...(parsedReq.data.text.trim()
          ? [{ text: parsedReq.data.text, origin: 'LIVE_USER' as const }]
          : []),
        ...parsedReq.data.attachments.map((a) => ({
          text: `${a.filename} ${a.caption ?? ''}`.trim(),
          origin: 'DOCUMENT' as const,
        })),
      ];
      const combinedForScope = [
        parsedReq.data.text,
        ...parsedReq.data.attachments.map((a) => `${a.filename} ${a.caption ?? ''}`),
      ].join(' ');
      const preRejection = evaluatePilotTextExclusion(triageItems, combinedForScope);
      if (preRejection) {
        rollbackPilotPreAuth(preAuth);
        res.status(preRejection.status).json(preRejection.body);
        return;
      }
    }

    // Reserve live/pilot session atomically BEFORE async work; roll back if request fails
    let session;
    let isNewSession = false;
    let caseSaved = false;
    try {
      const reserved = sessionStore.reserveOrGetLiveSession(req, { pilotAuthorized });
      session = reserved.session;
      isNewSession = reserved.isNew;
    } catch (err) {
      rollbackPilotPreAuth(preAuth);
      if ((err as Error).message === 'PILOT_CAPACITY_REACHED') {
        res.status(503).json({
          error:
            'Pilot session capacity reached. Your draft has been preserved; please try again shortly.',
        });
        return;
      }
      throw err;
    }

    sessionStore.beginInFlight(session.sessionId);

    const abortController = new AbortController();
    const startedAtMs = Date.now();
    const hasAttachments = parsedReq.data.attachments.length > 0;
    let timedOut = false;
    let clientDisconnected = false;
    const canWriteResponse = () => !res.headersSent && !res.writableEnded && !res.destroyed;
    const executionTimeout = setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, analyzeTimeoutMs);
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        abortController.abort();
      }
    });

    try {
      const effectiveConfig =
        groundingClient.available === config.groundingAvailable
          ? config
          : { ...config, groundingAvailable: groundingClient.available };
      const { caseRecord, knownPiiEntities } = await runPhase1Pipeline(parsedReq.data, {
        config: effectiveConfig,
        llmClient,
        signal: abortController.signal,
      });

      if (timedOut || abortController.signal.aborted) {
        const abortErr = new Error('AbortError: Analysis timed out or was cancelled.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      // Post-extraction multimodal pilot scope defense-in-depth (AUD-02)
      if (config.pilotMode) {
        const postRejection = evaluatePilotCaseExclusion(caseRecord);
        if (postRejection) {
          if (!canWriteResponse()) return;
          res.status(postRejection.status).json(postRejection.body);
          return;
        }
      }

      if (!canWriteResponse()) {
        return;
      }

      sessionStore.saveCase(session.sessionId, caseRecord);
      caseSaved = true;
      trackCasePii(session.sessionId, caseRecord.caseId, knownPiiEntities);
      if (isNewSession) {
        sessionStore.commitSessionCookie(res, session.sessionId, req);
      }
      res.status(200).json({
        caseRecord,
        grievanceContact: config.grievanceContact,
      });
    } catch (err) {
      console.error(
        JSON.stringify(
          buildAnalyzeFailureLog(err, {
            elapsedMs: Date.now() - startedAtMs,
            hasAttachments,
          })
        )
      );
      if (!canWriteResponse()) {
        return;
      }
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name ?? '')
          : '';
      const msg = (err as Error).message || 'Unable to process case.';
      if (timedOut) {
        res.status(504).json({
          error: 'The analysis timed out before finishing. Your draft and files have been preserved.',
        });
        return;
      }
      if (
        clientDisconnected ||
        abortController.signal.aborted ||
        errName === 'AbortError' ||
        msg.includes('AbortError')
      ) {
        res.status(499).json({ error: 'Request cancelled.' });
        return;
      }
      if (msg.startsWith('EMPTY_CASE:') || msg.startsWith('ALL_ATTACHMENTS_FAILED:')) {
        res.status(400).json({ error: msg.replace(/^[A-Z_]+:\s*/, '') });
        return;
      }
      if (msg.startsWith('LLM_UNCONFIGURED:')) {
        res.status(503).json({
          error: 'The AI analysis service is currently unavailable. Please contact the operator.',
        });
        return;
      }
      const upstreamStatus = extractUpstreamHttpStatus(err);
      const diag = getLlmErrorDiagnostics(err);
      const parsedRetryAfterMs = parseRetryAfterMs(err);
      const retryAfterSec =
        diag.retryAfterSec ??
        (parsedRetryAfterMs !== null && parsedRetryAfterMs > 0
          ? Math.max(1, Math.min(120, Math.ceil(parsedRetryAfterMs / 1000)))
          : null);

      if (upstreamStatus === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        if (retryAfterSec !== null) {
          res.setHeader('Retry-After', String(retryAfterSec));
        }
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
        });
        return;
      }
      if (upstreamStatus === 503 || /\b503\b|UNAVAILABLE/i.test(msg)) {
        if (retryAfterSec !== null) {
          res.setHeader('Retry-After', String(retryAfterSec));
        }
        res.status(503).json({
          error:
            'The AI analysis service is temporarily busy (503). Your draft has been preserved; please try again shortly.',
        });
        return;
      }
      if (upstreamStatus === 504 || /\b504\b|DEADLINE_EXCEEDED/i.test(msg)) {
        res.status(504).json({
          error:
            'The AI analysis service timed out (504). Your draft has been preserved; please try again shortly.',
        });
        return;
      }
      if (
        msg === 'SESSION_CASE_QUOTA_EXCEEDED' ||
        msg === 'SESSION_MEMORY_QUOTA_EXCEEDED' ||
        msg === 'SERVER_MEMORY_CAP_EXCEEDED' ||
        msg === 'SESSION_NOT_FOUND'
      ) {
        sendSaveCaseError(res, err);
        return;
      }
      res.status(502).json({
        error: 'The analysis service could not complete this request. Your draft has been preserved.',
      });
    } finally {
      clearTimeout(executionTimeout);
      sessionStore.endInFlight(session.sessionId);
      if (!caseSaved) {
        rollbackPilotPreAuth(preAuth);
      }
      if (isNewSession && !caseSaved) {
        sessionStore.releaseEmptySession(session.sessionId);
      }
    }
  });

  app.get('/api/cases/:caseId', (req, res) => {
    if (config.pilotMode && !sessionStore.hasAuthorizedPilotSession(req)) {
      res.status(403).json({
        error: 'An authorized pilot session is required to access this case.',
        pilotScopeExcluded: true,
        excludedCategory: 'INVITE_REQUIRED',
      });
      return;
    }
    const sid = sessionStore.readCookieSessionId(req);
    const lookup = sessionStore.getCase(sid, req.params.caseId);
    if (lookup.status === 'FORBIDDEN') {
      res.status(403).json({ error: 'Access denied for this case.' });
      return;
    }
    if (lookup.status !== 'OK') {
      res.status(404).json({ error: 'Case not found or session expired.' });
      return;
    }
    res.json({ caseRecord: lookup.caseRecord });
  });

  app.post('/api/cases/:caseId/tools/execute', (req, res) => {
    if (config.pilotMode && !sessionStore.hasAuthorizedPilotSession(req)) {
      res.status(403).json({
        error: 'An authorized pilot session is required to execute case tools.',
        pilotScopeExcluded: true,
        excludedCategory: 'INVITE_REQUIRED',
      });
      return;
    }
    const sid = sessionStore.readCookieSessionId(req);
    const lookup = sessionStore.getCase(sid, req.params.caseId);
    if (lookup.status === 'FORBIDDEN') {
      res.status(403).json({ error: 'Access denied for this case.' });
      return;
    }
    if (lookup.status !== 'OK') {
      res.status(404).json({ error: 'Case not found or session expired.' });
      return;
    }
    if (config.pilotMode && req.body && typeof req.body === 'object') {
      const rawToolId = (req.body as { toolId?: unknown }).toolId;
      if (rawToolId === 'open_phone_link') {
        res.status(403).json({
          error:
            'Emergency helpline quick-call links are excluded from this Stage 2A civic-only controlled pilot. If anyone is in immediate danger, dial 112 (India Emergency) or 14416 (Tele-MANAS) directly.',
          pilotScopeExcluded: true,
          excludedCategory: 'EMERGENCY',
          verifiedHelplines: ['112', '14416'],
        });
        return;
      }
      if (rawToolId === 'prepare_draft') {
        const rawDraft = (req.body as { draftText?: unknown }).draftText;
        if (typeof rawDraft === 'string' && rawDraft.trim().length > 0) {
          const draftRejection = evaluatePilotTextExclusion(
            [{ text: rawDraft, origin: 'LIVE_USER' }],
            rawDraft
          );
          if (draftRejection) {
            res.status(draftRejection.status).json(draftRejection.body);
            return;
          }
        }
      }
    }

    const knownEntities = casePiiMap.get(lookup.caseRecord.caseId);
    const result = toolRegistry.execute(lookup.caseRecord, req.body, knownEntities);
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    if (result.updatedAction && sid) {
      const updatedCase = {
        ...lookup.caseRecord,
        updatedAt: new Date().toISOString(),
        actions: lookup.caseRecord.actions.map((a) =>
          a.id === result.updatedAction!.id ? result.updatedAction! : a
        ),
      };
      try {
        sessionStore.saveCase(sid, updatedCase);
      } catch (err) {
        sendSaveCaseError(res, err);
        return;
      }
    }

    res.json(result);
  });

  async function handleCasePatch(
    req: Request,
    res: Response,
    updater: (
      existing: import('../shared/schemas.js').CaseRecord,
      signal: AbortSignal
    ) => Promise<import('../shared/schemas.js').CaseRecord>
  ) {
    if (config.pilotMode && !sessionStore.hasAuthorizedPilotSession(req)) {
      res.status(403).json({
        error: 'An authorized pilot session is required to update this case.',
        pilotScopeExcluded: true,
        excludedCategory: 'INVITE_REQUIRED',
      });
      return;
    }
    const sid = sessionStore.readCookieSessionId(req);
    const caseId = String(req.params.caseId);
    const lookup = sessionStore.getCase(sid, caseId);
    if (lookup.status === 'FORBIDDEN') {
      res.status(403).json({ error: 'Access denied for this case.' });
      return;
    }
    if (lookup.status !== 'OK' || !sid) {
      res.status(404).json({ error: 'Case not found or session expired.' });
      return;
    }
    if (config.pilotMode) {
      const rawBody = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const patchTextParts = [rawBody.value, rawBody.unit, rawBody.resolution, rawBody.answer]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
      if (patchTextParts.length > 0) {
        const combinedPatchText = patchTextParts.join(' ');
        const prePatchRejection = evaluatePilotTextExclusion(
          [{ text: combinedPatchText, origin: 'LIVE_USER' }],
          combinedPatchText
        );
        if (prePatchRejection) {
          res.status(prePatchRejection.status).json(prePatchRejection.body);
          return;
        }
      }
    }

    const abortController = new AbortController();
    let timedOut = false;
    let clientDisconnected = false;
    const canWriteResponse = () => !res.headersSent && !res.writableEnded && !res.destroyed;
    const timer = setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, patchTimeoutMs);
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        abortController.abort();
      }
    });

    sessionStore.beginInFlight(sid);
    try {
      const updatedCase = await updater(lookup.caseRecord, abortController.signal);
      if (timedOut || abortController.signal.aborted) {
        const abortErr = new Error('AbortError: Case update timed out or was cancelled.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      if (config.pilotMode) {
        const postPatchRejection = evaluatePilotCaseExclusion(updatedCase);
        if (postPatchRejection) {
          if (!canWriteResponse()) return;
          res.status(postPatchRejection.status).json(postPatchRejection.body);
          return;
        }
      }
      if (!canWriteResponse()) return;
      sessionStore.saveCase(sid, updatedCase);
      res.json({ caseRecord: updatedCase });
    } catch (err) {
      if (!canWriteResponse()) return;
      const msg = (err as Error).message;
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name ?? '')
          : '';
      if (timedOut) {
        res.status(504).json({ error: 'Case update timed out before completing.' });
        return;
      }
      if (clientDisconnected || abortController.signal.aborted || errName === 'AbortError') {
        res.status(499).json({ error: 'Request cancelled.' });
        return;
      }
      if (
        msg === 'FACT_NOT_FOUND' ||
        msg === 'CONTRADICTION_NOT_FOUND' ||
        msg === 'CLARIFICATION_NOT_FOUND'
      ) {
        res.status(404).json({ error: 'Requested item was not found in this case.' });
        return;
      }
      if (
        msg === 'SERVER_MEMORY_CAP_EXCEEDED' ||
        msg === 'SESSION_CASE_QUOTA_EXCEEDED' ||
        msg === 'SESSION_MEMORY_QUOTA_EXCEEDED' ||
        msg === 'SESSION_NOT_FOUND'
      ) {
        sendSaveCaseError(res, err);
        return;
      }
      res.status(400).json({ error: 'Invalid update payload.' });
    } finally {
      clearTimeout(timer);
      sessionStore.endInFlight(sid);
    }
  }

  app.patch('/api/cases/:caseId/facts/:factId', (req, res) =>
    handleCasePatch(req, res, (c, signal) =>
      editFactAndRecompute(c, String(req.params.factId), req.body, llmClient, signal)
    )
  );

  app.patch('/api/cases/:caseId/contradictions/:contradictionId', (req, res) =>
    handleCasePatch(req, res, (c, signal) =>
      resolveContradictionAndRecompute(
        c,
        String(req.params.contradictionId),
        req.body,
        llmClient,
        signal
      )
    )
  );

  app.patch('/api/cases/:caseId/clarifications/:questionId', (req, res) =>
    handleCasePatch(req, res, (c, signal) =>
      answerClarificationAndRecompute(c, String(req.params.questionId), req.body, llmClient, signal)
    )
  );

  app.patch('/api/cases/:caseId/location', (req, res) => {
    if (config.pilotMode) {
      res.status(403).json({
        error:
          'Emergency assistance workflows are excluded from this Stage 2A civic-only controlled pilot. If anyone is in immediate danger, dial 112 (India Emergency) directly.',
        pilotScopeExcluded: true,
        excludedCategory: 'EMERGENCY',
      });
      return;
    }
    return handleCasePatch(req, res, (c) => confirmEmergencyLocation(c, req.body));
  });

  // Phase 3 Lane B verification endpoint: Patch G #2 strictly requires explicit user approval
  app.post('/api/cases/:caseId/verify', async (req, res) => {
    if (config.pilotMode && !sessionStore.hasAuthorizedPilotSession(req)) {
      res.status(403).json({
        error: 'An authorized pilot session is required to run source verification.',
        pilotScopeExcluded: true,
        excludedCategory: 'INVITE_REQUIRED',
      });
      return;
    }

    const sid = sessionStore.readCookieSessionId(req);
    const caseId = String(req.params.caseId);
    const lookup = sessionStore.getCase(sid, caseId);
    if (lookup.status === 'FORBIDDEN') {
      res.status(403).json({ error: 'Access denied for this case.' });
      return;
    }
    if (lookup.status !== 'OK' || !sid) {
      res.status(404).json({ error: 'Case not found or session expired.' });
      return;
    }

    const parsedBody = VerifyCaseRequestSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        error:
          'Explicit user approval (approve: true) is required before SAHAAY can run official source verification.',
      });
      return;
    }

    const existingCase = lookup.caseRecord;
    const existingProposals = existingCase.verificationProposals ?? [];
    const requestedIds = parsedBody.data.queryIds ? new Set(parsedBody.data.queryIds) : null;
    const targets = existingProposals.filter(
      (p) => !requestedIds || requestedIds.has(p.id)
    );

    if (targets.length === 0) {
      res.status(400).json({ error: 'No verification queries selected for this case.' });
      return;
    }

    const abortController = new AbortController();
    let timedOut = false;
    let clientDisconnected = false;
    const canWriteResponse = () => !res.headersSent && !res.writableEnded && !res.destroyed;
    const timeout = setTimeout(() => {
      timedOut = true;
      abortController.abort();
    }, 45_000);
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        abortController.abort();
      }
    });
    sessionStore.beginInFlight(sid);
    try {
      const collectedEvidence: Evidence[] = [];
      let nextGroundingState: GroundingState = 'AVAILABLE';
      const updatedStatuses = new Map<string, 'EXECUTED' | 'BLOCKED_UNAVAILABLE'>();

      for (const proposal of targets) {
        if (timedOut || abortController.signal.aborted) {
          const abortErr = new Error('AbortError: Verification timed out or was cancelled.');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        const result = await verifySingleProposal({
          proposal,
          groundingClient,
          caseDateIso: existingCase.createdAt,
          redirectDeps,
          signal: abortController.signal,
        });
        collectedEvidence.push(...result.evidenceItems);
        if (result.groundingStateHint === 'UNAVAILABLE_NO_BILLING') {
          nextGroundingState = 'UNAVAILABLE_NO_BILLING';
          updatedStatuses.set(proposal.id, 'BLOCKED_UNAVAILABLE');
        } else if (result.groundingStateHint === 'FAILED') {
          nextGroundingState = 'FAILED';
          updatedStatuses.set(proposal.id, 'BLOCKED_UNAVAILABLE');
        } else {
          updatedStatuses.set(proposal.id, 'EXECUTED');
        }
      }

      if (timedOut || abortController.signal.aborted || !canWriteResponse()) {
        const abortErr = new Error('AbortError: Verification timed out or was cancelled.');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      const updatedCase = CaseSchema.parse({
        ...existingCase,
        updatedAt: new Date().toISOString(),
        groundingState: nextGroundingState,
        evidence: collectedEvidence,
        verificationProposals: existingProposals.map((p) => {
          const next = updatedStatuses.get(p.id);
          return next ? { ...p, status: next } : p;
        }),
      });
      try {
        sessionStore.saveCase(sid, updatedCase);
      } catch (saveErr) {
        sendSaveCaseError(res, saveErr);
        return;
      }
      res.status(200).json({ caseRecord: updatedCase });
    } catch (err) {
      if (!canWriteResponse()) return;
      const errName =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name ?? '')
          : '';
      if (timedOut) {
        res.status(504).json({ error: 'Verification timed out before completing.' });
        return;
      }
      if (clientDisconnected || abortController.signal.aborted || errName === 'AbortError') {
        res.status(499).json({ error: 'Request cancelled.' });
        return;
      }
      res.status(502).json({ error: 'Verification engine could not complete the request.' });
    } finally {
      clearTimeout(timeout);
      sessionStore.endInFlight(sid);
    }
  });

  app.post('/api/demos/replay/:demoId', (req, res) => {
    const ipKey = `ip:${req.ip || 'local'}`;
    const demoId = String(req.params.demoId || '');
    if (!isReplayDemoId(demoId)) {
      res.status(404).json({ error: 'Unknown replay demonstration ID.' });
      return;
    }
    if (config.pilotMode && demoId !== 'civic') {
      res.status(403).json({
        error:
          'Healthcare and emergency replay demos are excluded from this Stage 2A civic-only controlled pilot.',
        pilotScopeExcluded: true,
        excludedCategory: demoId === 'healthcare' ? 'HEALTH' : 'EMERGENCY',
      });
      return;
    }
    let replayPilotAuthorized = false;
    let replayConsumedInviteHash: string | null = null;
    let allowLivePromotion = true;
    if (config.pilotMode) {
      const hasLiveSession = sessionStore.hasActiveLivePilotSession(req);
      const alreadyAuthorized = hasLiveSession || sessionStore.hasAuthorizedPilotSession(req);
      if (hasLiveSession) {
        // Prevent live->replay->live session amplification (AUD-01)
        allowLivePromotion = false;
      }
      if (!alreadyAuthorized) {
        if (!sessionStore.isInviteAttemptAllowed(ipKey)) {
          res.status(429).json({
            error:
              'Too many invalid pilot invitation attempts. Please wait 15 minutes before trying again.',
            pilotScopeExcluded: true,
            excludedCategory: 'INVITE_RATE_LIMITED',
          });
          return;
        }
        // Header-only invite authentication (AUD-12)
        const headerInvite =
          typeof req.headers['x-pilot-invite-code'] === 'string'
            ? req.headers['x-pilot-invite-code']
            : undefined;
        const inviteCheck = verifyPilotInviteCode(headerInvite, configuredPilotCodes);
        if (!inviteCheck.valid) {
          sessionStore.recordInviteFailure(ipKey);
          res.status(403).json({
            error:
              'This SAHAAY deployment is an invite-only controlled pilot. A valid pilot invitation code is required.',
            pilotScopeExcluded: true,
            excludedCategory: 'INVITE_REQUIRED',
          });
          return;
        }
        if (config.pilotSingleUseInvites && inviteCheck.matchedHash) {
          if (!sessionStore.tryConsumeSingleUseInviteHash(inviteCheck.matchedHash)) {
            sessionStore.recordInviteFailure(ipKey);
            res.status(403).json({
              error:
                'This SAHAAY deployment is an invite-only controlled pilot. A valid pilot invitation code is required.',
              pilotScopeExcluded: true,
              excludedCategory: 'INVITE_REQUIRED',
            });
            return;
          }
          replayConsumedInviteHash = inviteCheck.matchedHash;
        }
      }
      replayPilotAuthorized = true;
    }
    const demo = REPLAY_DEMOS[demoId];
    // Isolated replay pool: replay demo traffic NEVER consumes live/pilot participant capacity
    let session;
    let isNew = false;
    let shouldCommitCookie = false;
    try {
      const reserved = sessionStore.reserveOrGetReplaySession(req, {
        pilotAuthorized: replayPilotAuthorized,
        allowLivePromotion,
      });
      session = reserved.session;
      isNew = reserved.isNew;
      shouldCommitCookie = reserved.shouldCommitCookie;
    } catch (err) {
      if (replayConsumedInviteHash) {
        sessionStore.releaseSingleUseInviteHash(replayConsumedInviteHash);
      }
      if ((err as Error).message === 'REPLAY_CAPACITY_REACHED') {
        res.status(503).json({
          error: 'Replay demonstration capacity reached. Please try again shortly.',
        });
        return;
      }
      throw err;
    }

    const caseRecord = demo.buildCaseRecord();
    try {
      sessionStore.saveCase(session.sessionId, caseRecord);
    } catch (err) {
      if (replayConsumedInviteHash) {
        sessionStore.releaseSingleUseInviteHash(replayConsumedInviteHash);
      }
      if (isNew) {
        sessionStore.releaseEmptySession(session.sessionId);
      }
      sendSaveCaseError(res, err);
      return;
    }
    if (shouldCommitCookie) {
      sessionStore.commitSessionCookie(res, session.sessionId, req);
    }
    trackCasePii(session.sessionId, caseRecord.caseId, demo.knownPiiEntities);
    res.status(200).json({
      caseRecord,
      replayMode: true,
      demoId: demo.id,
      simulatedNotice: demo.simulatedNotice,
      grievanceContact: config.grievanceContact,
    });
  });

  app.delete('/api/session', (req, res) => {
    const allSids = sessionStore.readAllCookieSessionIds(req);
    for (const sid of allSids) {
      clearSessionPii(sid);
      sessionStore.deleteSession(sid, res, req);
    }
    if (allSids.length === 0) {
      sessionStore.deleteSession(null, res, req);
    }
    res.json({ ok: true, message: 'Session ended and in-memory data deleted.' });
  });

  // Serve built Vite client when staticClientDir exists
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const cwdClientDist = path.resolve(process.cwd(), 'dist', 'client');
  const relativeClientDist = path.resolve(moduleDir, '..', 'client');
  const clientDist =
    options.staticClientDir ??
    (fs.existsSync(cwdClientDist) ? cwdClientDist : relativeClientDist);
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(clientDist, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      next();
    });
  }

  // Final catch-all JSON error handler: handles malformed JSON / oversized payloads (400/413)
  // across ALL routes (including route-scoped analyze parser) and suppresses stack traces on 500 (AUD-10).
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent || res.writableEnded || res.destroyed) {
      return;
    }
    if (err && typeof err === 'object' && 'status' in err) {
      const status = (err as { status?: number }).status ?? 400;
      if (status === 413) {
        res.status(413).json({ error: 'Request payload is too large. Keep files within shown limits.' });
        return;
      }
      if (status >= 400 && status < 500) {
        res.status(400).json({ error: 'Malformed request body.' });
        return;
      }
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return {
    app,
    sessionStore,
    toolRegistry,
    stop: () => sessionStore.stop(),
  };
}
