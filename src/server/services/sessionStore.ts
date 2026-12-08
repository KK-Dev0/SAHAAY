import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import type { CaseRecord } from '../../shared/schemas.js';

export const SESSION_COOKIE_NAME = 'sahaay_session';
export const HOST_SESSION_COOKIE_NAME = '__Host-sahaay_session';

export type SessionPool = 'live' | 'replay';

export interface SessionRecord {
  sessionId: string;
  pool: SessionPool;
  pilotAuthorized: boolean;
  promotedToLive: boolean;
  parentLiveSessionId: string | null;
  inFlightCount: number;
  createdAt: number;
  lastAccessAt: number;
  expiresAt: number;
  hardExpiresAt: number;
  cases: Map<string, CaseRecord>;
  estimatedBytes: number;
}

/**
 * Translates an Express `trust proxy` setting into the trusted proxy hop count
 * used to align X-Forwarded-Proto inspection with req.ip extraction.
 */
export function resolveTrustedProxyHopCount(
  trustProxy: boolean | number | string | undefined
): number {
  if (trustProxy === undefined || trustProxy === false || trustProxy === 0) {
    return 0;
  }
  if (trustProxy === true) {
    return 1;
  }
  if (typeof trustProxy === 'number') {
    if (!Number.isFinite(trustProxy) || trustProxy <= 0) return 0;
    return Math.min(Math.floor(trustProxy), 3);
  }
  const trimmed = trustProxy.trim();
  if (!trimmed) return 0;
  return 1;
}

/**
 * Determines whether a request arrived over HTTPS using native TLS or — ONLY when
 * trustProxy is enabled — the proxy hop aligned with the configured trust proxy depth.
 * Rejects client-injected leftmost entries beyond the trusted hop depth.
 */
export function isTrustedHttpsRequest(
  req: Request | undefined,
  trustProxy: boolean | number | string
): boolean {
  if (!req) return false;
  if (Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted)) {
    return true;
  }
  const hopCount = resolveTrustedProxyHopCount(trustProxy);
  if (hopCount <= 0) {
    return false;
  }
  const raw = req.headers['x-forwarded-proto'];
  if (typeof raw !== 'string') return false;
  const hops = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  if (hops.length === 0) return false;
  if (!hops.every((proto) => proto === 'http' || proto === 'https')) {
    return false;
  }
  const trustedIndex = Math.max(0, hops.length - hopCount);
  return hops[trustedIndex] === 'https';
}

interface LockoutState {
  buckets: Map<string, number[]>;
  globalHits: number[];
  maxBuckets: number;
  maxPerBucket: number;
  maxGlobal: number;
  windowMs: number;
}

function pruneLockoutState(state: LockoutState, now: number): void {
  const cutoff = now - state.windowMs;
  if (state.globalHits.length > 0) {
    state.globalHits = state.globalHits.filter((t) => t > cutoff);
  }
  for (const [key, timestamps] of state.buckets.entries()) {
    const recent = timestamps.filter((t) => t > cutoff);
    if (recent.length === 0) {
      state.buckets.delete(key);
    } else if (recent.length !== timestamps.length) {
      state.buckets.set(key, recent);
    }
  }
}

function isLockoutAttemptAllowed(state: LockoutState, key: string, now: number): boolean {
  const cutoff = now - state.windowMs;
  if (state.globalHits.length > 0) {
    state.globalHits = state.globalHits.filter((t) => t > cutoff);
  }
  if (state.globalHits.length >= state.maxGlobal) {
    return false;
  }

  const existing = state.buckets.get(key);
  if (existing) {
    const recent = existing.filter((t) => t > cutoff);
    if (recent.length === 0) {
      state.buckets.delete(key);
      return true;
    }
    state.buckets.set(key, recent);
    return recent.length < state.maxPerBucket;
  }

  // Absent key: if table is at capacity, prune and check whether an evictable non-locked bucket exists.
  // If saturated with locked-out buckets, FAIL CLOSED rather than allowing unlimited attempts.
  if (state.buckets.size >= state.maxBuckets) {
    pruneLockoutState(state, now);
    if (state.buckets.size >= state.maxBuckets) {
      for (const hits of state.buckets.values()) {
        if (hits.length < state.maxPerBucket) {
          return true;
        }
      }
      return false;
    }
  }
  return true;
}

function recordLockoutFailure(state: LockoutState, key: string, now: number): boolean {
  const cutoff = now - state.windowMs;
  state.globalHits = state.globalHits.filter((t) => t > cutoff);
  if (state.globalHits.length < state.maxGlobal + 1000) {
    state.globalHits.push(now);
  }

  const recent = (state.buckets.get(key) ?? []).filter((t) => t > cutoff);
  if (!state.buckets.has(key) && state.buckets.size >= state.maxBuckets) {
    pruneLockoutState(state, now);
    if (state.buckets.size >= state.maxBuckets) {
      let victim: string | undefined;
      let victimCount = Infinity;
      for (const [k, hits] of state.buckets.entries()) {
        if (hits.length < state.maxPerBucket && hits.length < victimCount) {
          victim = k;
          victimCount = hits.length;
        }
      }
      if (victim !== undefined) {
        state.buckets.delete(victim);
      } else {
        return false;
      }
    }
  }
  recent.push(now);
  state.buckets.set(key, recent);
  return recent.length < state.maxPerBucket && state.globalHits.length < state.maxGlobal;
}

export class SessionStore {
  private readonly liveSessions = new Map<string, SessionRecord>();
  private readonly replaySessions = new Map<string, SessionRecord>();
  private readonly rateHits = new Map<string, number[]>();
  private readonly inviteLockout: LockoutState;
  private readonly bearerLockout: LockoutState;
  private readonly consumedInviteHashes = new Set<string>();
  private readonly consumedInvitesFile: string | null;
  private readonly maxActiveSessions: number;
  private readonly maxReplaySessions: number;
  private readonly maxTotalRamBytes: number;
  private readonly maxReplayRamBytes: number;
  private readonly maxCasesPerSession: number;
  private readonly maxBytesPerSession: number;
  private readonly ttlMs: number;
  private readonly maxSessionLifetimeMs: number;
  private readonly abandonedReservationMs: number;
  private readonly maxRequestsPerMinute: number;
  private readonly rejectOnSessionCap: boolean;
  private readonly rejectOnReplayCap: boolean;
  private readonly maxRateBuckets: number;
  private readonly trustProxy: boolean | number | string;
  private readonly onSessionPurged?: (sessionId: string) => void;
  private readonly onSessionRotated?: (oldSid: string, newSid: string) => void;
  private readonly sweepTimer: ReturnType<typeof setInterval>;

  constructor(options: {
    maxActiveSessions: number;
    maxReplaySessions?: number;
    maxTotalRamMb: number;
    maxCasesPerSession?: number;
    maxBytesPerSession?: number;
    sessionTtlMs: number;
    maxSessionLifetimeMs?: number;
    abandonedReservationMs?: number;
    maxRequestsPerMinute: number;
    rejectOnSessionCap?: boolean;
    rejectOnReplayCap?: boolean;
    maxRateBuckets?: number;
    maxInviteFailureBuckets?: number;
    maxInviteFailuresPerWindow?: number;
    maxGlobalInviteFailuresPerWindow?: number;
    inviteFailureWindowMs?: number;
    maxBearerFailureBuckets?: number;
    maxBearerFailuresPerWindow?: number;
    maxGlobalBearerFailuresPerWindow?: number;
    bearerFailureWindowMs?: number;
    consumedInvitesFile?: string | null;
    trustProxy?: boolean | number | string;
    trustProxyEnabled?: boolean;
    onSessionPurged?: (sessionId: string) => void;
    onSessionRotated?: (oldSid: string, newSid: string) => void;
  }) {
    this.maxActiveSessions = options.maxActiveSessions;
    this.maxReplaySessions = options.maxReplaySessions ?? 20;
    this.maxTotalRamBytes = options.maxTotalRamMb * 1024 * 1024;
    this.maxReplayRamBytes = Math.min(this.maxTotalRamBytes, 16 * 1024 * 1024);
    this.maxCasesPerSession = Math.max(1, options.maxCasesPerSession ?? 10);
    this.maxBytesPerSession = Math.max(64 * 1024, options.maxBytesPerSession ?? 4 * 1024 * 1024);
    this.ttlMs = options.sessionTtlMs;
    this.maxSessionLifetimeMs = Math.max(
      this.ttlMs,
      options.maxSessionLifetimeMs ?? this.ttlMs * 2
    );
    this.abandonedReservationMs = Math.max(1_000, options.abandonedReservationMs ?? 65_000);
    this.maxRequestsPerMinute = options.maxRequestsPerMinute;
    this.rejectOnSessionCap = options.rejectOnSessionCap ?? false;
    this.rejectOnReplayCap = options.rejectOnReplayCap ?? false;
    this.maxRateBuckets = options.maxRateBuckets ?? 5000;
    this.inviteLockout = {
      buckets: new Map(),
      globalHits: [],
      maxBuckets: options.maxInviteFailureBuckets ?? 5000,
      maxPerBucket: options.maxInviteFailuresPerWindow ?? 5,
      maxGlobal: options.maxGlobalInviteFailuresPerWindow ?? 100,
      windowMs: options.inviteFailureWindowMs ?? 15 * 60 * 1000,
    };
    this.bearerLockout = {
      buckets: new Map(),
      globalHits: [],
      maxBuckets: options.maxBearerFailureBuckets ?? 5000,
      maxPerBucket: options.maxBearerFailuresPerWindow ?? 5,
      maxGlobal: options.maxGlobalBearerFailuresPerWindow ?? 100,
      windowMs: options.bearerFailureWindowMs ?? 15 * 60 * 1000,
    };
    this.consumedInvitesFile = options.consumedInvitesFile?.trim() || null;
    this.trustProxy =
      options.trustProxy !== undefined
        ? options.trustProxy
        : options.trustProxyEnabled !== undefined
          ? options.trustProxyEnabled
          : false;
    this.onSessionPurged = options.onSessionPurged;
    this.onSessionRotated = options.onSessionRotated;

    if (this.consumedInvitesFile) {
      this.loadConsumedInviteHashesFromFile(this.consumedInvitesFile);
    }

    this.sweepTimer = setInterval(() => this.purgeExpired(), 60_000);
    this.sweepTimer.unref();
  }

  private loadConsumedInviteHashesFromFile(filePath: string): void {
    try {
      if (!fs.existsSync(filePath)) return;
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error('Corrupted consumed-invites format: expected JSON array.');
      }
      for (const item of parsed) {
        if (typeof item !== 'string' || !/^[0-9a-f]{64}$/i.test(item)) {
          throw new Error('Corrupted consumed-invites entry: expected 64-char hex SHA-256 hash.');
        }
        this.consumedInviteHashes.add(item.toLowerCase());
        if (this.consumedInviteHashes.size >= 10_000) break;
      }
    } catch {
      // Fail closed if persistence file is unreadable, non-array, or contains invalid entries
      throw new Error(
        'STARTUP_FAIL_CLOSED: Unable to read PILOT_CONSUMED_INVITES_FILE; refusing to reset single-use invite state.'
      );
    }
  }

  private persistConsumedInviteHashes(): void {
    if (!this.consumedInvitesFile) return;
    const dir = path.dirname(this.consumedInvitesFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const tmpPath = `${this.consumedInvitesFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
    const serialized = JSON.stringify(Array.from(this.consumedInviteHashes));
    try {
      fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, this.consumedInvitesFile);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // Ignore temp cleanup failure
      }
      throw err;
    }
  }

  public stop(): void {
    clearInterval(this.sweepTimer);
  }

  private getSessionById(sessionId: string): SessionRecord | undefined {
    return this.liveSessions.get(sessionId) ?? this.replaySessions.get(sessionId);
  }

  private deleteFromMap(map: Map<string, SessionRecord>, sid: string): boolean {
    const existed = map.delete(sid);
    if (existed) {
      this.rateHits.delete(`session:${sid}`);
      this.onSessionPurged?.(sid);
    }
    return existed;
  }

  public beginInFlight(sessionId: string): void {
    const session = this.getSessionById(sessionId);
    if (session) {
      session.inFlightCount += 1;
    }
  }

  public endInFlight(sessionId: string): void {
    const session = this.getSessionById(sessionId);
    if (session && session.inFlightCount > 0) {
      session.inFlightCount -= 1;
    }
  }

  public purgeExpired(now = Date.now()): number {
    let purged = 0;
    const abandonedCutoff = now - Math.min(this.ttlMs, this.abandonedReservationMs);

    for (const map of [this.liveSessions, this.replaySessions]) {
      for (const [sid, session] of map.entries()) {
        // Never sweep a session with active in-flight work unless far beyond hard ceiling
        if (session.inFlightCount > 0 && now < session.hardExpiresAt + this.abandonedReservationMs) {
          continue;
        }
        const isExpired = session.expiresAt <= now || session.hardExpiresAt <= now;
        const isAbandonedEmpty =
          session.cases.size === 0 &&
          session.inFlightCount === 0 &&
          session.createdAt <= abandonedCutoff;
        if (isExpired || isAbandonedEmpty) {
          this.deleteFromMap(map, sid);
          purged++;
        }
      }
    }

    // Prune expired sliding-window rate buckets deterministically
    const windowStart = now - 60_000;
    for (const [key, timestamps] of this.rateHits.entries()) {
      const recent = timestamps.filter((t) => t > windowStart);
      if (recent.length === 0) {
        this.rateHits.delete(key);
      } else if (recent.length !== timestamps.length) {
        this.rateHits.set(key, recent);
      }
    }

    pruneLockoutState(this.inviteLockout, now);
    pruneLockoutState(this.bearerLockout, now);
    return purged;
  }

  public isInviteAttemptAllowed(ipKey: string, now = Date.now()): boolean {
    return isLockoutAttemptAllowed(this.inviteLockout, ipKey, now);
  }

  public recordInviteFailure(ipKey: string, now = Date.now()): boolean {
    return recordLockoutFailure(this.inviteLockout, ipKey, now);
  }

  public isBearerAttemptAllowed(ipKey: string, now = Date.now()): boolean {
    return isLockoutAttemptAllowed(this.bearerLockout, ipKey, now);
  }

  public recordBearerFailure(ipKey: string, now = Date.now()): boolean {
    return recordLockoutFailure(this.bearerLockout, ipKey, now);
  }

  public tryConsumeSingleUseInviteHash(hashHex: string): boolean {
    const normalized = hashHex.toLowerCase();
    if (this.consumedInviteHashes.has(normalized)) {
      return false;
    }
    if (this.consumedInviteHashes.size >= 10_000) {
      return false;
    }
    this.consumedInviteHashes.add(normalized);
    try {
      this.persistConsumedInviteHashes();
    } catch {
      this.consumedInviteHashes.delete(normalized);
      return false;
    }
    return true;
  }

  public releaseSingleUseInviteHash(hashHex: string): void {
    const normalized = hashHex.toLowerCase();
    if (this.consumedInviteHashes.delete(normalized)) {
      try {
        this.persistConsumedInviteHashes();
      } catch {
        // Best-effort rollback persistence
      }
    }
  }

  public activeRateBucketCount(): number {
    return this.rateHits.size;
  }

  public totalEstimatedBytes(): number {
    let total = 0;
    for (const session of this.liveSessions.values()) {
      total += session.estimatedBytes;
    }
    for (const session of this.replaySessions.values()) {
      total += session.estimatedBytes;
    }
    return total;
  }

  public replayEstimatedBytes(): number {
    let total = 0;
    for (const session of this.replaySessions.values()) {
      total += session.estimatedBytes;
    }
    return total;
  }

  public activeLiveSessionCount(): number {
    this.purgeExpired();
    return this.liveSessions.size;
  }

  public activeReplaySessionCount(): number {
    this.purgeExpired();
    return this.replaySessions.size;
  }

  public activeSessionCount(): number {
    this.purgeExpired();
    return this.liveSessions.size + this.replaySessions.size;
  }

  /**
   * Sliding-window rate limit with bounded bucket map.
   * Never evicts an actively throttled (or high-activity) bucket to prevent bucket-flood
   * counter-reset attacks; fails closed (returns false) if saturated with active buckets.
   */
  public checkRateLimit(bucketKey: string, now = Date.now()): boolean {
    const windowStart = now - 60_000;
    const timestamps = (this.rateHits.get(bucketKey) ?? []).filter((t) => t > windowStart);
    if (timestamps.length >= this.maxRequestsPerMinute) {
      this.rateHits.set(bucketKey, timestamps);
      return false;
    }

    if (!this.rateHits.has(bucketKey) && this.rateHits.size >= this.maxRateBuckets) {
      this.purgeExpired(now);
      if (this.rateHits.size >= this.maxRateBuckets) {
        const protectedThreshold = Math.max(
          2,
          Math.min(this.maxRequestsPerMinute, Math.ceil(this.maxRequestsPerMinute / 2))
        );
        let victimKey: string | undefined;
        let victimCount = Infinity;
        let victimLatestTs = Infinity;

        for (const [key, hits] of this.rateHits.entries()) {
          const activeHits = hits.filter((t) => t > windowStart);
          if (activeHits.length === 0) {
            victimKey = key;
            break;
          }
          if (activeHits.length >= protectedThreshold) {
            continue;
          }
          const latest = activeHits[activeHits.length - 1] ?? 0;
          if (
            activeHits.length < victimCount ||
            (activeHits.length === victimCount && latest < victimLatestTs)
          ) {
            victimKey = key;
            victimCount = activeHits.length;
            victimLatestTs = latest;
          }
        }

        if (victimKey !== undefined) {
          this.rateHits.delete(victimKey);
        } else {
          return false;
        }
      }
    }

    timestamps.push(now);
    this.rateHits.set(bucketKey, timestamps);
    return true;
  }

  public readCookieSessionId(
    req: Request,
    options?: { allowPlainFallbackForErasure?: boolean }
  ): string | null {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;
    const isHttps = isTrustedHttpsRequest(req, this.trustProxy);
    let hostCookieVal: string | null = null;
    let plainCookieVal: string | null = null;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (!/^[0-9a-f-]{36}$/i.test(val)) continue;
      if (name === HOST_SESSION_COOKIE_NAME && !hostCookieVal) {
        hostCookieVal = val;
      } else if (name === SESSION_COOKIE_NAME && !plainCookieVal) {
        plainCookieVal = val;
      }
    }
    if (isHttps && !options?.allowPlainFallbackForErasure) {
      return hostCookieVal;
    }
    return hostCookieVal ?? plainCookieVal;
  }

  public readAllCookieSessionIds(req: Request): string[] {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return [];
    const ids = new Set<string>();
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (
        (name === HOST_SESSION_COOKIE_NAME || name === SESSION_COOKIE_NAME) &&
        /^[0-9a-f-]{36}$/i.test(val)
      ) {
        ids.add(val);
      }
    }
    return Array.from(ids);
  }

  public getInFlightCount(sessionId: string): number {
    return this.getSessionById(sessionId)?.inFlightCount ?? 0;
  }

  public hasActiveLivePilotSession(req: Request): boolean {
    const now = Date.now();
    this.purgeExpired(now);
    const sid = this.readCookieSessionId(req);
    if (!sid) return false;
    const existing = this.liveSessions.get(sid);
    return Boolean(
      existing && existing.expiresAt > now && existing.hardExpiresAt > now && existing.pilotAuthorized
    );
  }

  public hasAuthorizedPilotSession(
    req: Request,
    options?: { forLiveAnalysis?: boolean }
  ): boolean {
    const now = Date.now();
    this.purgeExpired(now);
    const sid = this.readCookieSessionId(req);
    if (!sid) return false;
    const existing = this.liveSessions.get(sid) ?? this.replaySessions.get(sid);
    if (!existing || existing.expiresAt <= now || existing.hardExpiresAt <= now || !existing.pilotAuthorized) {
      return false;
    }
    if (options?.forLiveAnalysis && existing.pool === 'replay' && existing.promotedToLive) {
      return false;
    }
    return true;
  }

  /**
   * Synchronously claims the one-time replay-to-live promotion grant BEFORE any async work
   * so concurrent requests with the same replay cookie cannot spawn multiple live sessions.
   */
  public tryBeginReplayPromotion(req: Request): string | null {
    const now = Date.now();
    this.purgeExpired(now);
    const sid = this.readCookieSessionId(req);
    if (!sid) return null;
    const replay = this.replaySessions.get(sid);
    if (
      !replay ||
      replay.expiresAt <= now ||
      replay.hardExpiresAt <= now ||
      !replay.pilotAuthorized ||
      replay.promotedToLive
    ) {
      return null;
    }
    replay.promotedToLive = true;
    return replay.sessionId;
  }

  public rollbackReplayPromotion(replaySessionId: string): void {
    const replay = this.replaySessions.get(replaySessionId);
    if (replay) {
      replay.promotedToLive = false;
    }
  }

  public commitSessionCookie(res: Response, sessionId: string, req?: Request): void {
    const isHttps = isTrustedHttpsRequest(req, this.trustProxy);
    const cookieName = isHttps ? HOST_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
    const cookieParts = [
      `${cookieName}=${sessionId}`,
      'HttpOnly',
      'SameSite=Strict',
      'Path=/',
    ];
    if (isHttps) cookieParts.push('Secure');
    res.setHeader('Set-Cookie', cookieParts.join('; '));
  }

  private rotateSessionRecord(
    map: Map<string, SessionRecord>,
    existing: SessionRecord
  ): SessionRecord {
    const oldSid = existing.sessionId;
    const newSid = crypto.randomUUID();
    map.delete(oldSid);
    existing.sessionId = newSid;
    map.set(newSid, existing);
    const oldRate = this.rateHits.get(`session:${oldSid}`);
    if (oldRate) {
      this.rateHits.delete(`session:${oldSid}`);
      this.rateHits.set(`session:${newSid}`, oldRate);
    }
    this.onSessionRotated?.(oldSid, newSid);
    return existing;
  }

  /**
   * Synchronously reserves or reuses a live/pilot session slot BEFORE async work starts,
   * preventing concurrent races for the final slot. Does NOT extend sliding TTL on failed requests.
   */
  public reserveOrGetLiveSession(
    req: Request,
    options?: { pilotAuthorized?: boolean }
  ): { session: SessionRecord; isNew: boolean } {
    const now = Date.now();
    this.purgeExpired(now);

    const existingId = this.readCookieSessionId(req);
    if (existingId) {
      const existing = this.liveSessions.get(existingId);
      if (existing && existing.expiresAt > now && existing.hardExpiresAt > now) {
        if (!existing.pilotAuthorized && options?.pilotAuthorized) {
          existing.pilotAuthorized = true;
          const rotated = this.rotateSessionRecord(this.liveSessions, existing);
          return { session: rotated, isNew: true };
        }
        return { session: existing, isNew: false };
      }
    }

    if (this.liveSessions.size >= this.maxActiveSessions) {
      if (this.rejectOnSessionCap) {
        throw new Error('PILOT_CAPACITY_REACHED');
      }
      let oldestId: string | null = null;
      let oldestTime = Infinity;
      for (const [sid, s] of this.liveSessions.entries()) {
        if (s.inFlightCount === 0 && s.lastAccessAt < oldestTime) {
          oldestTime = s.lastAccessAt;
          oldestId = sid;
        }
      }
      if (oldestId) {
        this.deleteFromMap(this.liveSessions, oldestId);
      } else {
        throw new Error('PILOT_CAPACITY_REACHED');
      }
    }

    const sessionId = crypto.randomUUID();
    const record: SessionRecord = {
      sessionId,
      pool: 'live',
      pilotAuthorized: Boolean(options?.pilotAuthorized),
      promotedToLive: false,
      parentLiveSessionId: null,
      inFlightCount: 0,
      createdAt: now,
      lastAccessAt: now,
      expiresAt: now + this.ttlMs,
      hardExpiresAt: now + this.maxSessionLifetimeMs,
      cases: new Map(),
      estimatedBytes: 256,
    };
    this.liveSessions.set(sessionId, record);
    return { session: record, isNew: true };
  }

  /**
   * Allocates or reuses a replay/demo session strictly inside the isolated replay pool,
   * never consuming live/pilot participant capacity and never enabling live->replay->live amplification.
   */
  public reserveOrGetReplaySession(
    req: Request,
    options?: { pilotAuthorized?: boolean; allowLivePromotion?: boolean }
  ): { session: SessionRecord; isNew: boolean; shouldCommitCookie: boolean } {
    const now = Date.now();
    this.purgeExpired(now);

    const existingId = this.readCookieSessionId(req);
    if (existingId) {
      const existing = this.replaySessions.get(existingId);
      if (existing && existing.expiresAt > now && existing.hardExpiresAt > now) {
        if (!existing.pilotAuthorized && options?.pilotAuthorized) {
          existing.pilotAuthorized = true;
          const rotated = this.rotateSessionRecord(this.replaySessions, existing);
          return { session: rotated, isNew: true, shouldCommitCookie: true };
        }
        return { session: existing, isNew: false, shouldCommitCookie: false };
      }

      // If caller already holds an active live session, reuse its single linked replay session
      // and permanently disallow promoting that replay session into another live session (AUD-01/AUD-11).
      // Commit the replay session cookie because the caller presented their live session ID (FIN-01).
      const parentLive = this.liveSessions.get(existingId);
      if (parentLive && parentLive.expiresAt > now && parentLive.hardExpiresAt > now) {
        for (const existingReplay of this.replaySessions.values()) {
          if (
            existingReplay.parentLiveSessionId === parentLive.sessionId &&
            existingReplay.expiresAt > now &&
            existingReplay.hardExpiresAt > now
          ) {
            return { session: existingReplay, isNew: false, shouldCommitCookie: true };
          }
        }
      }
    }

    const parentLiveSession =
      existingId && this.liveSessions.has(existingId) ? this.liveSessions.get(existingId)! : null;

    if (this.replaySessions.size >= this.maxReplaySessions) {
      if (this.rejectOnReplayCap) {
        throw new Error('REPLAY_CAPACITY_REACHED');
      }
      let oldestId: string | null = null;
      let oldestTime = Infinity;
      for (const [sid, s] of this.replaySessions.entries()) {
        if (s.inFlightCount === 0 && s.lastAccessAt < oldestTime) {
          oldestTime = s.lastAccessAt;
          oldestId = sid;
        }
      }
      if (oldestId) {
        this.deleteFromMap(this.replaySessions, oldestId);
      } else {
        throw new Error('REPLAY_CAPACITY_REACHED');
      }
    }

    const sessionId = crypto.randomUUID();
    const record: SessionRecord = {
      sessionId,
      pool: 'replay',
      pilotAuthorized: Boolean(options?.pilotAuthorized),
      // Disallow live promotion when caller already holds a live session or explicitly disallowed
      promotedToLive: Boolean(parentLiveSession) || options?.allowLivePromotion === false,
      parentLiveSessionId: parentLiveSession ? parentLiveSession.sessionId : null,
      inFlightCount: 0,
      createdAt: now,
      lastAccessAt: now,
      expiresAt: now + this.ttlMs,
      hardExpiresAt: now + this.maxSessionLifetimeMs,
      cases: new Map(),
      estimatedBytes: 256,
    };
    this.replaySessions.set(sessionId, record);
    return { session: record, isNew: true, shouldCommitCookie: true };
  }

  public releaseEmptySession(sessionId: string): boolean {
    for (const map of [this.liveSessions, this.replaySessions]) {
      const existing = map.get(sessionId);
      if (existing && existing.cases.size === 0 && existing.inFlightCount === 0) {
        return this.deleteFromMap(map, sessionId);
      }
    }
    return false;
  }

  public getOrCreateSession(req: Request, res: Response): SessionRecord {
    const { session, isNew } = this.reserveOrGetLiveSession(req);
    if (isNew) {
      this.commitSessionCookie(res, session.sessionId, req);
    }
    return session;
  }

  public saveCase(sessionId: string, caseRecord: CaseRecord): void {
    const session = this.getSessionById(sessionId);
    if (!session) {
      throw new Error('SESSION_NOT_FOUND');
    }
    const now = Date.now();
    if (session.expiresAt <= now || session.hardExpiresAt <= now) {
      throw new Error('SESSION_NOT_FOUND');
    }

    const previous = session.cases.get(caseRecord.caseId);
    if (!previous && session.cases.size >= this.maxCasesPerSession) {
      throw new Error('SESSION_CASE_QUOTA_EXCEEDED');
    }

    const serializedBytes = Buffer.byteLength(JSON.stringify(caseRecord), 'utf8');
    const prevBytes = previous ? Buffer.byteLength(JSON.stringify(previous), 'utf8') : 0;
    const projectedSessionBytes = session.estimatedBytes - prevBytes + serializedBytes;
    if (projectedSessionBytes > this.maxBytesPerSession) {
      throw new Error('SESSION_MEMORY_QUOTA_EXCEEDED');
    }

    const projectedTotal = this.totalEstimatedBytes() - prevBytes + serializedBytes;
    if (projectedTotal > this.maxTotalRamBytes) {
      throw new Error('SERVER_MEMORY_CAP_EXCEEDED');
    }

    if (session.pool === 'replay') {
      const projectedReplay = this.replayEstimatedBytes() - prevBytes + serializedBytes;
      if (projectedReplay > this.maxReplayRamBytes) {
        throw new Error('SERVER_MEMORY_CAP_EXCEEDED');
      }
    }

    session.cases.set(caseRecord.caseId, caseRecord);
    session.estimatedBytes = projectedSessionBytes;
    session.lastAccessAt = now;
    session.expiresAt = Math.min(now + this.ttlMs, session.hardExpiresAt);
  }

  public getCase(
    sessionId: string | null,
    caseId: string
  ):
    | { status: 'OK'; caseRecord: CaseRecord; pool: SessionPool; pilotAuthorized: boolean }
    | { status: 'FORBIDDEN' | 'NOT_FOUND' } {
    this.purgeExpired();
    const caseExistsAnywhere = (): boolean => {
      for (const s of this.liveSessions.values()) {
        if (s.cases.has(caseId)) return true;
      }
      for (const s of this.replaySessions.values()) {
        if (s.cases.has(caseId)) return true;
      }
      return false;
    };

    if (!sessionId) {
      return caseExistsAnywhere() ? { status: 'FORBIDDEN' } : { status: 'NOT_FOUND' };
    }

    const session = this.getSessionById(sessionId);
    if (!session) {
      return caseExistsAnywhere() ? { status: 'FORBIDDEN' } : { status: 'NOT_FOUND' };
    }

    const owned = session.cases.get(caseId);
    if (owned) {
      const now = Date.now();
      session.lastAccessAt = now;
      session.expiresAt = Math.min(now + this.ttlMs, session.hardExpiresAt);
      return {
        status: 'OK',
        caseRecord: owned,
        pool: session.pool,
        pilotAuthorized: session.pilotAuthorized,
      };
    }

    for (const map of [this.liveSessions, this.replaySessions]) {
      for (const [otherSid, otherSession] of map.entries()) {
        if (otherSid !== sessionId && otherSession.cases.has(caseId)) {
          return { status: 'FORBIDDEN' };
        }
      }
    }
    return { status: 'NOT_FOUND' };
  }

  public deleteSession(sessionId: string | null, res: Response, req?: Request): boolean {
    let deleted = false;
    if (sessionId) {
      deleted =
        this.deleteFromMap(this.liveSessions, sessionId) ||
        this.deleteFromMap(this.replaySessions, sessionId);
    }
    const isHttps = isTrustedHttpsRequest(req, this.trustProxy);
    const clearCookies: string[] = [
      `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${isHttps ? '; Secure' : ''}`,
    ];
    if (isHttps) {
      clearCookies.unshift(
        `${HOST_SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure`
      );
    }
    res.setHeader('Set-Cookie', clearCookies.length === 1 ? clearCookies[0] : clearCookies);
    return deleted;
  }
}
