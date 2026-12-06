import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import type { CaseRecord } from '../../shared/schemas.js';

export const SESSION_COOKIE_NAME = 'sahaay_session';

export interface SessionRecord {
  sessionId: string;
  createdAt: number;
  lastAccessAt: number;
  expiresAt: number;
  cases: Map<string, CaseRecord>;
  estimatedBytes: number;
}

export class SessionStore {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly rateHits = new Map<string, number[]>();
  private readonly maxActiveSessions: number;
  private readonly maxTotalRamBytes: number;
  private readonly ttlMs: number;
  private readonly maxRequestsPerMinute: number;
  private readonly onSessionPurged?: (sessionId: string) => void;
  private readonly sweepTimer: ReturnType<typeof setInterval>;

  constructor(options: {
    maxActiveSessions: number;
    maxTotalRamMb: number;
    sessionTtlMs: number;
    maxRequestsPerMinute: number;
    onSessionPurged?: (sessionId: string) => void;
  }) {
    this.maxActiveSessions = options.maxActiveSessions;
    this.maxTotalRamBytes = options.maxTotalRamMb * 1024 * 1024;
    this.ttlMs = options.sessionTtlMs;
    this.maxRequestsPerMinute = options.maxRequestsPerMinute;
    this.onSessionPurged = options.onSessionPurged;

    this.sweepTimer = setInterval(() => this.purgeExpired(), 60_000);
    this.sweepTimer.unref();
  }

  public stop(): void {
    clearInterval(this.sweepTimer);
  }

  public purgeExpired(now = Date.now()): number {
    let purged = 0;
    for (const [sid, session] of this.sessions.entries()) {
      if (session.expiresAt <= now) {
        this.sessions.delete(sid);
        this.onSessionPurged?.(sid);
        purged++;
      }
    }
    return purged;
  }

  public totalEstimatedBytes(): number {
    let total = 0;
    for (const session of this.sessions.values()) {
      total += session.estimatedBytes;
    }
    return total;
  }

  public activeSessionCount(): number {
    this.purgeExpired();
    return this.sessions.size;
  }

  public checkRateLimit(bucketKey: string, now = Date.now()): boolean {
    const windowStart = now - 60_000;
    const timestamps = (this.rateHits.get(bucketKey) ?? []).filter((t) => t > windowStart);
    if (timestamps.length >= this.maxRequestsPerMinute) {
      this.rateHits.set(bucketKey, timestamps);
      return false;
    }
    timestamps.push(now);
    this.rateHits.set(bucketKey, timestamps);
    return true;
  }

  public readCookieSessionId(req: Request): string | null {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;
    const parts = cookieHeader.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const name = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      if (name === SESSION_COOKIE_NAME && /^[0-9a-f-]{36}$/i.test(val)) {
        return val;
      }
    }
    return null;
  }

  public getOrCreateSession(req: Request, res: Response): SessionRecord {
    const now = Date.now();
    this.purgeExpired(now);

    const existingId = this.readCookieSessionId(req);
    if (existingId) {
      const existing = this.sessions.get(existingId);
      if (existing && existing.expiresAt > now) {
        existing.lastAccessAt = now;
        existing.expiresAt = now + this.ttlMs;
        return existing;
      }
    }

    if (this.sessions.size >= this.maxActiveSessions) {
      // Evict oldest inactive session first if over cap, or reject cleanly
      let oldestId: string | null = null;
      let oldestTime = Infinity;
      for (const [sid, s] of this.sessions.entries()) {
        if (s.lastAccessAt < oldestTime) {
          oldestTime = s.lastAccessAt;
          oldestId = sid;
        }
      }
      if (oldestId) {
        this.sessions.delete(oldestId);
        this.onSessionPurged?.(oldestId);
      }
    }

    const sessionId = crypto.randomUUID();
    const record: SessionRecord = {
      sessionId,
      createdAt: now,
      lastAccessAt: now,
      expiresAt: now + this.ttlMs,
      cases: new Map(),
      estimatedBytes: 256,
    };
    this.sessions.set(sessionId, record);

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    const cookieParts = [
      `${SESSION_COOKIE_NAME}=${sessionId}`,
      'HttpOnly',
      'SameSite=Strict',
      'Path=/',
    ];
    if (isHttps) cookieParts.push('Secure');
    res.setHeader('Set-Cookie', cookieParts.join('; '));

    return record;
  }

  public saveCase(sessionId: string, caseRecord: CaseRecord): void {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error('SESSION_NOT_FOUND');
    }
    const serializedBytes = Buffer.byteLength(JSON.stringify(caseRecord), 'utf8');
    const previous = session.cases.get(caseRecord.caseId);
    const prevBytes = previous ? Buffer.byteLength(JSON.stringify(previous), 'utf8') : 0;
    const projectedTotal = this.totalEstimatedBytes() - prevBytes + serializedBytes;

    if (projectedTotal > this.maxTotalRamBytes) {
      throw new Error('SERVER_MEMORY_CAP_EXCEEDED');
    }

    session.cases.set(caseRecord.caseId, caseRecord);
    session.estimatedBytes = session.estimatedBytes - prevBytes + serializedBytes;
    session.lastAccessAt = Date.now();
    session.expiresAt = Date.now() + this.ttlMs;
  }

  public getCase(
    sessionId: string | null,
    caseId: string
  ): { status: 'OK'; caseRecord: CaseRecord } | { status: 'FORBIDDEN' | 'NOT_FOUND' } {
    this.purgeExpired();
    if (!sessionId) {
      // Check if case exists in another session -> explicit isolation denial
      for (const s of this.sessions.values()) {
        if (s.cases.has(caseId)) return { status: 'FORBIDDEN' };
      }
      return { status: 'NOT_FOUND' };
    }

    const session = this.sessions.get(sessionId);
    if (!session) {
      for (const s of this.sessions.values()) {
        if (s.cases.has(caseId)) return { status: 'FORBIDDEN' };
      }
      return { status: 'NOT_FOUND' };
    }

    const owned = session.cases.get(caseId);
    if (owned) {
      session.lastAccessAt = Date.now();
      return { status: 'OK', caseRecord: owned };
    }

    for (const [otherSid, otherSession] of this.sessions.entries()) {
      if (otherSid !== sessionId && otherSession.cases.has(caseId)) {
        return { status: 'FORBIDDEN' };
      }
    }
    return { status: 'NOT_FOUND' };
  }

  public deleteSession(sessionId: string | null, res: Response, req?: Request): boolean {
    let deleted = false;
    if (sessionId) {
      deleted = this.sessions.delete(sessionId);
      this.onSessionPurged?.(sessionId);
    }
    const isHttps = Boolean(req && (req.secure || req.headers['x-forwarded-proto'] === 'https'));
    const cookieParts = [
      `${SESSION_COOKIE_NAME}=`,
      'HttpOnly',
      'SameSite=Strict',
      'Path=/',
      'Max-Age=0',
    ];
    if (isHttps) cookieParts.push('Secure');
    res.setHeader('Set-Cookie', cookieParts.join('; '));
    return deleted;
  }
}
