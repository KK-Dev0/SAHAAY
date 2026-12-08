import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';
import { CapabilitiesSchema, CaseSchema, type Evidence, type GroundingState } from '../shared/schemas.js';
import type { KnownPiiEntities } from '../shared/piiScrubber.js';
import type { ServerConfig } from './config/env.js';
import { getVerifiedHelplines } from './config/helplines.js';
import {
  GeminiGroundingClient,
  UnconfiguredGroundingClient,
  type GroundingClient,
} from './services/groundingClient.js';
import { getLlmErrorDiagnostics, type LlmClient } from './services/llmClient.js';
import type { RedirectResolverDeps } from './services/redirectResolver.js';
import { verifySingleProposal } from './services/verificationEngine.js';
import {
  answerClarificationAndRecompute,
  confirmEmergencyLocation,
  editFactAndRecompute,
  resolveContradictionAndRecompute,
} from './services/incrementalDag.js';
import { AnalyzeCaseRequestSchema, runPhase1Pipeline } from './services/pipeline.js';
import { SessionStore } from './services/sessionStore.js';
import { ToolRegistry } from './services/toolRegistry.js';
import { isReplayDemoId, REPLAY_DEMOS } from '../shared/replayDemos.js';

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
}): AppContext {
  const { config, llmClient } = options;
  const analyzeTimeoutMs = options.analyzeTimeoutMs ?? 90_000;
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
  // Trust Render / reverse-proxy X-Forwarded-* headers for accurate per-client rate limiting & HTTPS detection
  app.set('trust proxy', 1);
  const casePiiMap = new Map<string, KnownPiiEntities>();
  const sessionPiiIds = new Map<string, string[]>();
  const clearSessionPii = (sid: string) => {
    for (const cid of sessionPiiIds.get(sid) ?? []) {
      casePiiMap.delete(cid);
    }
    sessionPiiIds.delete(sid);
  };
  const sessionStore = new SessionStore({
    maxActiveSessions: config.maxActiveSessions,
    maxTotalRamMb: config.maxTotalRamMb,
    sessionTtlMs: config.sessionTtlMs,
    maxRequestsPerMinute: config.maxRequestsPerMinute,
    onSessionPurged: clearSessionPii,
  });
  const toolRegistry = new ToolRegistry();

  // Strict security headers & CSP
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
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

  app.use(express.json({ limit: '50mb' }));

  // Handle malformed JSON or oversized body without leaking stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'status' in err) {
      const status = (err as { status?: number }).status ?? 400;
      if (status === 413) {
        res.status(413).json({ error: 'Request payload is too large. Keep files within shown limits.' });
        return;
      }
      res.status(400).json({ error: 'Malformed request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      phase: 4,
      runtime: 'node-express',
      llmMode: llmClient.mode,
      geminiKeyPresent: config.geminiApiKey !== null,
      groundingAvailable: groundingClient.available,
    });
  });

  app.get('/api/capabilities', (_req, res) => {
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
        healthcareModuleEnabled: true,
        emergencyModuleEnabled: true,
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
    });
    res.json(payload);
  });

  app.post('/api/cases/analyze', async (req, res) => {
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }

    const parsedReq = AnalyzeCaseRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      res.status(400).json({
        error: 'Please check your submission: confirm 18+ age and provide text or supported files.',
      });
      return;
    }

    const session = sessionStore.getOrCreateSession(req, res);
    if (!sessionStore.checkRateLimit(`session:${session.sessionId}`)) {
      res.status(429).json({ error: 'Session rate limit reached. Please pause briefly.' });
      return;
    }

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
      sessionStore.saveCase(session.sessionId, caseRecord);
      casePiiMap.set(caseRecord.caseId, knownPiiEntities);
      const list = sessionPiiIds.get(session.sessionId) ?? [];
      list.push(caseRecord.caseId);
      sessionPiiIds.set(session.sessionId, list);
      if (!canWriteResponse()) {
        return;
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
          error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in .env.',
        });
        return;
      }
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Gemini API rate limit or quota reached. Please wait a moment and try again.',
        });
        return;
      }
      if (/\b503\b|UNAVAILABLE/i.test(msg)) {
        res.status(503).json({
          error:
            'The AI analysis service is temporarily busy (503). Your draft has been preserved; please try again shortly.',
        });
        return;
      }
      if (msg.includes('SERVER_MEMORY_CAP_EXCEEDED')) {
        res.status(503).json({
          error: 'Server memory cap reached due to active sessions. Please retry shortly.',
        });
        return;
      }
      res.status(502).json({
        error: 'The analysis service could not complete this request. Your draft has been preserved.',
      });
    } finally {
      clearTimeout(executionTimeout);
    }
  });

  app.get('/api/cases/:caseId', (req, res) => {
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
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
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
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
      sessionStore.saveCase(sid, updatedCase);
    }

    res.json(result);
  });

  async function handleCasePatch(
    req: Request,
    res: Response,
    updater: (existing: import('../shared/schemas.js').CaseRecord) => Promise<import('../shared/schemas.js').CaseRecord>
  ) {
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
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
    try {
      const updatedCase = await updater(lookup.caseRecord);
      sessionStore.saveCase(sid, updatedCase);
      res.json({ caseRecord: updatedCase });
    } catch (err) {
      const msg = (err as Error).message;
      if (
        msg === 'FACT_NOT_FOUND' ||
        msg === 'CONTRADICTION_NOT_FOUND' ||
        msg === 'CLARIFICATION_NOT_FOUND'
      ) {
        res.status(404).json({ error: 'Requested item was not found in this case.' });
        return;
      }
      res.status(400).json({ error: 'Invalid update payload.' });
    }
  }

  app.patch('/api/cases/:caseId/facts/:factId', (req, res) =>
    handleCasePatch(req, res, (c) =>
      editFactAndRecompute(c, String(req.params.factId), req.body, llmClient)
    )
  );

  app.patch('/api/cases/:caseId/contradictions/:contradictionId', (req, res) =>
    handleCasePatch(req, res, (c) =>
      resolveContradictionAndRecompute(c, String(req.params.contradictionId), req.body, llmClient)
    )
  );

  app.patch('/api/cases/:caseId/clarifications/:questionId', (req, res) =>
    handleCasePatch(req, res, (c) =>
      answerClarificationAndRecompute(c, String(req.params.questionId), req.body, llmClient)
    )
  );

  app.patch('/api/cases/:caseId/location', (req, res) =>
    handleCasePatch(req, res, (c) => confirmEmergencyLocation(c, req.body))
  );

  // Phase 3 Lane B verification endpoint: Patch G #2 strictly requires explicit user approval
  app.post('/api/cases/:caseId/verify', async (req, res) => {
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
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
    const timeout = setTimeout(() => abortController.abort(), 45_000);
    try {
      const collectedEvidence: Evidence[] = [];
      let nextGroundingState: GroundingState = 'AVAILABLE';
      const updatedStatuses = new Map<string, 'EXECUTED' | 'BLOCKED_UNAVAILABLE'>();

      for (const proposal of targets) {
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
      sessionStore.saveCase(sid, updatedCase);
      res.status(200).json({ caseRecord: updatedCase });
    } catch {
      res.status(502).json({ error: 'Verification engine could not complete the request.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  app.post('/api/demos/replay/:demoId', (req, res) => {
    const ipKey = `ip:${req.ip || 'local'}`;
    if (!sessionStore.checkRateLimit(ipKey)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    const demoId = String(req.params.demoId || '');
    if (!isReplayDemoId(demoId)) {
      res.status(404).json({ error: 'Unknown replay demonstration ID.' });
      return;
    }
    const demo = REPLAY_DEMOS[demoId];
    const session = sessionStore.getOrCreateSession(req, res);
    const caseRecord = demo.buildCaseRecord();
    try {
      sessionStore.saveCase(session.sessionId, caseRecord);
    } catch {
      res.status(503).json({
        error: 'Server memory cap reached due to active sessions. Please retry shortly.',
      });
      return;
    }
    casePiiMap.set(caseRecord.caseId, demo.knownPiiEntities);
    const list = sessionPiiIds.get(session.sessionId) ?? [];
    list.push(caseRecord.caseId);
    sessionPiiIds.set(session.sessionId, list);
    res.status(200).json({
      caseRecord,
      replayMode: true,
      demoId: demo.id,
      simulatedNotice: demo.simulatedNotice,
      grievanceContact: config.grievanceContact,
    });
  });

  app.delete('/api/session', (req, res) => {
    const sid = sessionStore.readCookieSessionId(req);
    if (sid) {
      clearSessionPii(sid);
    }
    sessionStore.deleteSession(sid, res, req);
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

  return {
    app,
    sessionStore,
    toolRegistry,
    stop: () => sessionStore.stop(),
  };
}
