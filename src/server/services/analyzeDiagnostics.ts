import { getLlmErrorDiagnostics } from './llmClient.js';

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

export function extractProviderErrorMetadata(rawMessage: string): {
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

export interface AnalyzeFailureLogPayload {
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
}

export function buildAnalyzeFailureLog(
  err: unknown,
  context: { elapsedMs: number; hasAttachments: boolean }
): AnalyzeFailureLogPayload {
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
