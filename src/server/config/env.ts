import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

export const BANNED_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-4-argon',
] as const;

export const FREE_TIER_ZERO_QUOTA_MODELS = ['gemini-4-carbon'] as const;

export const DEFAULT_GEMINI_MODEL_FAST = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_MODEL_STRONG = 'gemini-3.5-flash-lite';

export const PILOT_HARD_MAX_CONCURRENT_SESSIONS = 10;

export interface ServerConfig {
  port: number;
  geminiApiKey: string | null;
  modelFast: string;
  modelStrong: string;
  modelFallback?: string | null;
  groundingAvailable: boolean;
  maxActiveSessions: number;
  maxTotalRamMb: number;
  sessionTtlMs: number;
  maxRequestsPerMinute: number;
  maxAttachments: number;
  maxImageBytes: number;
  maxPdfBytes: number;
  maxAudioBytes: number;
  maxAudioDurationSec: number;
  maxBase64RequestBytes: number;
  grievanceContact: string;
  pilotMode?: boolean;
  pilotMaxConcurrentSessions?: number;
  pilotInviteCodes?: string[];
  pilotSingleUseInvites?: boolean;
  pilotConsumedInvitesFile?: string | null;
  rejectOnSessionCap?: boolean;
  rejectOnReplayCap?: boolean;
  maxSessionLifetimeMs?: number;
  maxCasesPerSession?: number;
  maxBytesPerSession?: number;
  publicOrigin?: string | null;
  trustProxy?: boolean | number | string;
  isProduction?: boolean;
  requireOriginHeader?: boolean;
  nonBrowserApiToken?: string | null;
}

export interface GrievanceContactValidationResult {
  valid: boolean;
  reason?: string;
}

const RESERVED_OR_PLACEHOLDER_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.edu',
  'example.in',
  'test.com',
  'test.org',
  'test.net',
  'dummy.com',
  'dummy.org',
  'fake.com',
  'fake.org',
  'sample.com',
  'sample.org',
  'placeholder.com',
  'placeholder.org',
  'localhost',
]);

const RESERVED_DOMAIN_SUFFIXES = [
  '.invalid',
  '.example',
  '.test',
  '.localhost',
  '.local',
  '.internal',
  '.example.com',
  '.example.org',
  '.example.net',
];

const PLACEHOLDER_LOCAL_PARTS = new Set([
  'placeholder',
  'tbd',
  'todo',
  'fixme',
  'changeme',
  'dummy',
  'fake',
  'sample',
  'test',
  'example',
  'none',
  'null',
  'undefined',
  'noreply',
  'no-reply',
  'asdf',
  'qwerty',
  'your-email',
  'youremail',
]);

const PLACEHOLDER_PHRASE_RE =
  /configure[-_\s]+(?:before[-_\s]+public[-_\s]+launch|grievance[-_\s]+contact)|not[-_\s]+configured|\bunconfigured\b|\bplaceholder\b|\btbd\b|\btodo\b|\bfixme\b|\bchangeme\b|replace[-_\s]+me|appoint[-_\s]+before[-_\s]+pilot|\bsynthetic\b|\bdummy\b|\bfake\b|\bpending\b|your[-_\s]+(?:email|name|contact)|\[[^\]]*(?:appoint|pending|replace|configure|todo|tbd)[^\]]*\]|\{\{[^}]+\}\}/i;

const EMAIL_RE =
  /([a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?)@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)/gi;

const PHONE_CANDIDATE_RE =
  /(?:\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?[\d\s.-]{7,15}\d|\b0\d{2,4}[\s.-]?\d{6,8}\b|\b[6-9]\d{9}\b)/g;

const DUMMY_PHONE_PATTERNS = new Set([
  '0000000000',
  '1111111111',
  '1234567890',
  '0123456789',
  '9876543210',
  '9999999999',
  '919876543210',
  '911234567890',
  '910000000000',
  '919999999999',
]);

function isPlaceholderEmailDomain(domain: string): boolean {
  const lower = domain.toLowerCase().replace(/\.$/, '');
  if (RESERVED_OR_PLACEHOLDER_DOMAINS.has(lower)) return true;
  if (RESERVED_DOMAIN_SUFFIXES.some((suffix) => lower.endsWith(suffix))) return true;
  const tld = lower.split('.').pop() ?? '';
  if (tld.length < 2 || /^\d+$/.test(tld)) return true;
  return false;
}

function isValidOperationalPhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  if (DUMMY_PHONE_PATTERNS.has(digits)) return false;
  const last10 = digits.slice(-10);
  if (DUMMY_PHONE_PATTERNS.has(last10) || /^(\d)\1{9}$/.test(last10)) return false;
  if (/^55501\d{2}$/.test(digits.slice(-7))) return false;
  return true;
}

/**
 * Strictly validates that GRIEVANCE_CONTACT contains an operational email and/or phone
 * contact and rejects blank, malformed, synthetic, RFC 2606, or placeholder values.
 */
export function validateGrievanceContact(
  contact: string | null | undefined
): GrievanceContactValidationResult {
  const trimmed = (contact ?? '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'contact value is empty' };
  }
  if (trimmed.length < 6 || trimmed.length > 200) {
    return { valid: false, reason: 'contact length must be between 6 and 200 characters' };
  }
  if (/[\r\n\0]/.test(trimmed)) {
    return { valid: false, reason: 'contact contains invalid control characters' };
  }
  if (PLACEHOLDER_PHRASE_RE.test(trimmed)) {
    return { valid: false, reason: 'contact contains a placeholder or template marker' };
  }

  // Reject template angle-bracket placeholders like <configure-me> or <real email>
  // while permitting RFC 5322 format like "Desk Name <real@organization.org>".
  const angleMatches = trimmed.match(/<[^>]*>/g) ?? [];
  for (const bracketed of angleMatches) {
    const inner = bracketed.slice(1, -1).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inner)) {
      return { valid: false, reason: 'angle-bracket segment is not a valid email address' };
    }
  }

  const emails = Array.from(trimmed.matchAll(EMAIL_RE));
  let validEmailCount = 0;
  for (const match of emails) {
    const localPart = (match[1] ?? '').toLowerCase();
    const domain = (match[2] ?? '').toLowerCase();
    if (PLACEHOLDER_LOCAL_PARTS.has(localPart)) {
      return { valid: false, reason: 'email local part uses a placeholder identifier' };
    }
    if (isPlaceholderEmailDomain(domain)) {
      return { valid: false, reason: 'email domain is a reserved or synthetic domain' };
    }
    validEmailCount++;
  }

  // If the string contains '@' but no valid email matched, it is malformed (e.g., "foo@bar" or "@domain.org")
  if (trimmed.includes('@') && validEmailCount === 0) {
    return { valid: false, reason: 'malformed email address' };
  }

  const phones = trimmed.match(PHONE_CANDIDATE_RE) ?? [];
  const validPhoneCount = phones.filter((p) => isValidOperationalPhone(p)).length;

  if (validEmailCount === 0 && validPhoneCount === 0) {
    return {
      valid: false,
      reason: 'must include a valid non-placeholder email address or operational phone number',
    };
  }

  return { valid: true };
}

/**
 * Returns true only when GRIEVANCE_CONTACT has been replaced with a real operational contact
 * rather than a default, malformed, RFC 2606, or synthetic placeholder.
 */
export function isGrievanceContactConfigured(contact: string | null | undefined): boolean {
  return validateGrievanceContact(contact).valid;
}

/**
 * Normalizes a configured PUBLIC_ORIGIN / APP_ORIGIN string to scheme://hostname:effectivePort.
 * Throws STARTUP_FAIL_CLOSED if malformed or non-http/https.
 */
export function normalizeOriginString(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('STARTUP_FAIL_CLOSED: PUBLIC_ORIGIN must be a valid http(s) origin URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('STARTUP_FAIL_CLOSED: PUBLIC_ORIGIN must use http: or https: scheme.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
    throw new Error(
      'STARTUP_FAIL_CLOSED: PUBLIC_ORIGIN must contain only scheme, host, and optional port (no path, query, hash, or credentials).'
    );
  }
  const effectivePort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  return `${parsed.protocol}//${parsed.hostname.toLowerCase()}:${effectivePort}`;
}

const TRIVIAL_SEQUENCE_SUBSTRINGS = [
  '0123456789',
  '9876543210',
  'abcdefghij',
  'qwertyuiop',
];

/**
 * Enforces baseline secret entropy: length, character-class diversity, distinct characters,
 * and rejection of trivial repeated or sequential patterns.
 */
export function hasAdequateSecretEntropy(
  secret: string,
  minLength: number,
  minDistinctChars: number
): boolean {
  const trimmed = secret.trim();
  if (trimmed.length < minLength || /[\s\r\n\0]/.test(trimmed)) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  if (/(.)\1{5,}/.test(lower)) {
    return false;
  }
  if (TRIVIAL_SEQUENCE_SUBSTRINGS.some((seq) => lower.includes(seq))) {
    return false;
  }
  let classes = 0;
  if (/[a-z]/.test(trimmed)) classes++;
  if (/[A-Z]/.test(trimmed)) classes++;
  if (/[0-9]/.test(trimmed)) classes++;
  if (/[^a-zA-Z0-9]/.test(trimmed)) classes++;
  if (classes < 2) {
    return false;
  }
  if (new Set(trimmed).size < minDistinctChars) {
    return false;
  }
  return true;
}

export function isValidPilotInviteCode(code: string): boolean {
  return hasAdequateSecretEntropy(code, 16, 8);
}

export function isValidApiClientToken(token: string): boolean {
  return hasAdequateSecretEntropy(token, 32, 10);
}

/**
 * Enforces fail-closed invariants when PILOT_MODE=true.
 * Never logs or includes secret values in error messages.
 */
export function validatePilotStartupConfig(config: ServerConfig): void {
  if (!config.pilotMode) return;

  const contactCheck = validateGrievanceContact(config.grievanceContact);
  if (!contactCheck.valid) {
    throw new Error(
      `STARTUP_FAIL_CLOSED: PILOT_MODE cannot start without a valid, non-placeholder GRIEVANCE_CONTACT (${contactCheck.reason}).`
    );
  }

  const pilotCap = config.pilotMaxConcurrentSessions ?? PILOT_HARD_MAX_CONCURRENT_SESSIONS;
  if (!Number.isInteger(pilotCap) || pilotCap < 1 || pilotCap > PILOT_HARD_MAX_CONCURRENT_SESSIONS) {
    throw new Error(
      `STARTUP_FAIL_CLOSED: PILOT_MODE requires PILOT_MAX_CONCURRENT_SESSIONS to be an integer between 1 and ${PILOT_HARD_MAX_CONCURRENT_SESSIONS}.`
    );
  }

  const rawCodes = (config.pilotInviteCodes ?? []).map((c) => c.trim()).filter((c) => c.length > 0);
  if (rawCodes.length === 0 || !rawCodes.every((c) => isValidPilotInviteCode(c))) {
    throw new Error(
      'STARTUP_FAIL_CLOSED: PILOT_MODE requires PILOT_INVITE_CODES with at least one high-entropy code (>= 16 characters, mixed character classes, no trivial sequences).'
    );
  }

  if (config.isProduction) {
    const rawOrigin = config.publicOrigin?.trim() ?? '';
    if (!rawOrigin) {
      throw new Error(
        'STARTUP_FAIL_CLOSED: PILOT_MODE in production requires an explicit https:// PUBLIC_ORIGIN.'
      );
    }
    const normalizedOrigin = normalizeOriginString(rawOrigin);
    if (!normalizedOrigin.startsWith('https://')) {
      throw new Error(
        'STARTUP_FAIL_CLOSED: PILOT_MODE in production requires an https:// PUBLIC_ORIGIN.'
      );
    }
  }
}

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  if (!raw || raw.trim() === '') return fallback;
  const parsed = Number(raw.trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const VALID_TRUST_PROXY_KEYWORDS = new Set(['loopback', 'linklocal', 'uniquelocal']);
const IPV4_OR_CIDR_RE =
  /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\/(?:3[0-2]|[12]?\d))?$/;
const IPV6_OR_CIDR_RE = /^[0-9a-f:]+(?:\/(?:12[0-8]|1[01]\d|[1-9]?\d))?$/i;

function isValidTrustProxySubnetToken(token: string): boolean {
  const lower = token.trim().toLowerCase();
  if (!lower) return false;
  if (VALID_TRUST_PROXY_KEYWORDS.has(lower)) return true;
  if (IPV4_OR_CIDR_RE.test(lower)) return true;
  if (lower.includes(':') && IPV6_OR_CIDR_RE.test(lower)) return true;
  return false;
}

export function parseTrustProxySetting(raw: string | undefined): boolean | number | string {
  if (!raw || raw.trim() === '') {
    // Behind Render or Google Cloud Run, trust the single platform ingress hop.
    if (process.env.RENDER || process.env.K_SERVICE) return 1;
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'false' || normalized === '0' || normalized === 'off') return false;
  if (normalized === 'true') return 1;
  if (/^\d+$/.test(normalized)) {
    const hops = Number(normalized);
    if (hops === 0) return false;
    if (hops >= 1 && hops <= 3) return hops;
    throw new Error(
      'STARTUP_FAIL_CLOSED: Invalid TRUST_PROXY hop count; expected 0, 1, 2, or 3.'
    );
  }
  const tokens = raw
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
  if (tokens.length > 0 && tokens.every((t) => isValidTrustProxySubnetToken(t))) {
    return tokens.join(', ');
  }
  throw new Error(
    'STARTUP_FAIL_CLOSED: Invalid TRUST_PROXY value; use false, 0..3, loopback/linklocal/uniquelocal, or explicit IP/CIDR.'
  );
}

export function loadServerConfig(): ServerConfig {
  const rawKey = process.env.GEMINI_API_KEY?.trim() ?? '';
  // Default competition demo primary model (verified live on Free Tier; never default to gemini-4-carbon which has Free Tier limit: 0).
  const modelFast = process.env.GEMINI_MODEL_FAST?.trim() || DEFAULT_GEMINI_MODEL_FAST;
  const modelStrong = process.env.GEMINI_MODEL_STRONG?.trim() || DEFAULT_GEMINI_MODEL_STRONG;
  const rawFallback = process.env.GEMINI_FALLBACK_MODEL?.trim() || '';
  const modelFallback = rawFallback.length > 0 ? rawFallback : null;

  validateConfiguredModelNames(
    modelFallback ? [modelFast, modelStrong, modelFallback] : [modelFast, modelStrong]
  );
  if (modelFallback && (FREE_TIER_ZERO_QUOTA_MODELS as readonly string[]).includes(modelFallback)) {
    throw new Error(
      `STARTUP_FAIL_CLOSED: Configured fallback model "${modelFallback}" has zero Free Tier quota.`
    );
  }

  const sessionTtlMs = process.env.SESSION_TTL_MS?.trim()
    ? parsePositiveNumber(process.env.SESSION_TTL_MS, 30 * 60 * 1000)
    : parsePositiveNumber(process.env.SESSION_TTL_MINUTES, 30) * 60 * 1000;

  const pilotMode = process.env.PILOT_MODE?.trim().toLowerCase() === 'true';
  const rawPilotCap = process.env.PILOT_MAX_CONCURRENT_SESSIONS?.trim();
  let pilotMaxConcurrentSessions = PILOT_HARD_MAX_CONCURRENT_SESSIONS;
  if (rawPilotCap) {
    const parsedCap = Number(rawPilotCap);
    if (pilotMode && (!Number.isInteger(parsedCap) || parsedCap < 1 || parsedCap > PILOT_HARD_MAX_CONCURRENT_SESSIONS)) {
      throw new Error(
        `STARTUP_FAIL_CLOSED: PILOT_MODE requires PILOT_MAX_CONCURRENT_SESSIONS to be an integer between 1 and ${PILOT_HARD_MAX_CONCURRENT_SESSIONS}.`
      );
    }
    if (Number.isInteger(parsedCap) && parsedCap >= 1) {
      pilotMaxConcurrentSessions = parsedCap;
    }
  }

  const pilotInviteCodes = (process.env.PILOT_INVITE_CODES ?? '')
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  const pilotSingleUseInvites =
    process.env.PILOT_SINGLE_USE_INVITES?.trim().toLowerCase() === 'true';
  const pilotConsumedInvitesFile = process.env.PILOT_CONSUMED_INVITES_FILE?.trim() || null;

  const isProduction = process.env.NODE_ENV?.trim().toLowerCase() === 'production';
  const rejectOnSessionCap =
    process.env.REJECT_ON_SESSION_CAP?.trim().toLowerCase() === 'true' || pilotMode || isProduction;
  const rejectOnReplayCap = pilotMode || isProduction;
  const maxActiveSessions = pilotMode
    ? Math.min(parsePositiveNumber(process.env.MAX_ACTIVE_SESSIONS, 50), pilotMaxConcurrentSessions)
    : parsePositiveNumber(process.env.MAX_ACTIVE_SESSIONS, 50);

  const rawPublicOrigin = (process.env.PUBLIC_ORIGIN ?? process.env.APP_ORIGIN ?? '').trim();
  const publicOrigin = rawPublicOrigin ? normalizeOriginString(rawPublicOrigin) : null;
  const rawApiToken = process.env.API_CLIENT_TOKEN?.trim() ?? '';
  if (rawApiToken.length > 0 && !isValidApiClientToken(rawApiToken)) {
    throw new Error(
      'STARTUP_FAIL_CLOSED: API_CLIENT_TOKEN must be at least 32 high-entropy characters with mixed character classes.'
    );
  }

  const maxSessionLifetimeMs = process.env.MAX_SESSION_LIFETIME_MINUTES?.trim()
    ? parsePositiveNumber(process.env.MAX_SESSION_LIFETIME_MINUTES, 60) * 60 * 1000
    : Math.max(sessionTtlMs * 2, sessionTtlMs);
  const maxCasesPerSession = Math.max(
    1,
    Math.floor(parsePositiveNumber(process.env.MAX_CASES_PER_SESSION, 10))
  );
  const maxBytesPerSession =
    parsePositiveNumber(process.env.MAX_BYTES_PER_SESSION_MB, 4) * 1024 * 1024;

  const config: ServerConfig = {
    port: parsePositiveNumber(process.env.PORT, 3001),
    geminiApiKey: rawKey.length > 0 ? rawKey : null,
    modelFast,
    modelStrong,
    modelFallback,
    groundingAvailable: process.env.GROUNDING_AVAILABLE?.trim().toLowerCase() === 'true',
    maxActiveSessions,
    maxTotalRamMb: parsePositiveNumber(process.env.MAX_TOTAL_RAM_MB, 128),
    sessionTtlMs,
    maxRequestsPerMinute: parsePositiveNumber(process.env.MAX_REQUESTS_PER_MINUTE, 30),
    maxAttachments: 6,
    maxImageBytes: 10 * 1024 * 1024,
    maxPdfBytes: 20 * 1024 * 1024,
    maxAudioBytes: 15 * 1024 * 1024,
    maxAudioDurationSec: 300,
    // Patch D: keep per-request base64-encoded payload under 18 MB (within 20 MB inline limit)
    maxBase64RequestBytes: 18 * 1024 * 1024,
    grievanceContact:
      process.env.GRIEVANCE_CONTACT?.trim() ||
      'Operator Grievance Desk (configure GRIEVANCE_CONTACT before public launch)',
    pilotMode,
    pilotMaxConcurrentSessions,
    pilotInviteCodes,
    pilotSingleUseInvites,
    pilotConsumedInvitesFile,
    rejectOnSessionCap,
    rejectOnReplayCap,
    maxSessionLifetimeMs,
    maxCasesPerSession,
    maxBytesPerSession,
    publicOrigin,
    trustProxy: parseTrustProxySetting(process.env.TRUST_PROXY),
    isProduction,
    requireOriginHeader: isProduction || pilotMode,
    nonBrowserApiToken: rawApiToken.length > 0 ? rawApiToken : null,
  };

  validatePilotStartupConfig(config);
  return config;
}

export function validateConfiguredModelNames(
  models: string[],
  availableModelIds?: Set<string>
): void {
  for (const model of models) {
    if ((BANNED_MODELS as readonly string[]).includes(model)) {
      throw new Error(
        `STARTUP_FAIL_CLOSED: Configured model "${model}" is in the banned deprecated list.`
      );
    }
    if (availableModelIds && !availableModelIds.has(model)) {
      throw new Error(
        `STARTUP_FAIL_CLOSED: Configured model "${model}" was not found in Gemini models.list().`
      );
    }
  }
}
