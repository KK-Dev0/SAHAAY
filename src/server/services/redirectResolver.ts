import dns from 'node:dns/promises';
import net from 'node:net';

export const VERTEX_REDIRECT_PREFIX =
  'https://vertexaisearch.cloud.google.com/grounding-api-redirect/';

export const OFFICIAL_DOMAIN_ALLOWLIST = ['gov.in', 'nic.in', 'who.int'] as const;

export interface RedirectResolutionResult {
  resolved: boolean;
  canonicalUrl: string | null;
  resolvedPublisher: string | null;
  isOfficialDomain: boolean;
  error: string | null;
}

export interface RedirectResolverDeps {
  fetchImpl?: typeof fetch;
  lookupFn?: (hostname: string) => Promise<string[]>;
  timeoutMs?: number;
}

/**
 * Checks whether an IPv4/IPv6 address belongs to loopback, private (RFC 1918),
 * link-local (169.254/16, fe80::/10), CGNAT, or unspecified ranges.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    return false;
  }

  return true;
}

/**
 * Validates that a URL strictly uses HTTPS, carries no credentials, and does not
 * point to IP literals, localhost, or internal host suffixes.
 */
export function isSafePublicHttpsUrl(rawUrl: string): {
  safe: boolean;
  url?: URL;
  reason?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, reason: 'Invalid URL syntax.' };
  }

  if (parsed.protocol !== 'https:') {
    return { safe: false, reason: `Blocked non-HTTPS URL scheme (${parsed.protocol}).` };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, reason: 'Blocked URL containing embedded credentials.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) {
    return { safe: false, reason: 'URL hostname missing.' };
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { safe: false, reason: 'Blocked internal/local hostname.' };
  }

  const unbracketed = host.replace(/^\[|\]$/g, '');
  if (net.isIP(unbracketed) !== 0) {
    return { safe: false, reason: 'Blocked IP-literal URL destination.' };
  }
  if (/^\d+$/.test(unbracketed) || /^0x[0-9a-f]+$/i.test(unbracketed)) {
    return { safe: false, reason: 'Blocked numeric/hex IP representation.' };
  }

  return { safe: true, url: parsed };
}

/**
 * Checks whether a canonical hostname matches the official allowlist (gov.in, nic.in, who.int).
 */
export function isOfficialAllowlistHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized || net.isIP(normalized) !== 0) return false;

  return OFFICIAL_DOMAIN_ALLOWLIST.some(
    (allowed) => normalized === allowed || normalized.endsWith(`.${allowed}`)
  );
}

/**
 * Extracts a coarse registrable domain key for independent-source deduplication
 * (e.g., news.example.co.in -> example.co.in, portal.prsindia.org -> prsindia.org).
 */
export function getRegistrableDomainKey(hostname: string): string {
  const parts = hostname.trim().toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  if (/^(co|gov|nic|org|ac|edu|net)\.in$/i.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

async function defaultLookupFn(hostname: string): Promise<string[]> {
  const records = await dns.lookup(hostname, { all: true });
  return records.map((r) => r.address);
}

/**
 * SSRF-safe Vertex grounding redirect inspector (Section 7 + Patch G #3).
 *
 * Rules:
 * - Only probes exact https://vertexaisearch.cloud.google.com/grounding-api-redirect/... URLs.
 * - Uses HEAD with redirect: 'manual' and 3s timeout; falls back to GET (redirect: 'manual')
 *   if HEAD is rejected (405/501/400) or omits Location.
 * - Reads ONLY the Location header of the first response and NEVER fetches the next hop.
 * - Enforces DNS private/loopback/link-local IP blocking as defense in depth.
 */
export async function resolveGroundingRedirect(
  rawUrl: string,
  deps: RedirectResolverDeps = {}
): Promise<RedirectResolutionResult> {
  const safeCheck = isSafePublicHttpsUrl(rawUrl);
  if (!safeCheck.safe || !safeCheck.url) {
    return {
      resolved: false,
      canonicalUrl: null,
      resolvedPublisher: null,
      isOfficialDomain: false,
      error: safeCheck.reason ?? 'Unsafe URL.',
    };
  }

  // Non-Vertex direct HTTPS URL (validated safely without fetching external host)
  if (!rawUrl.startsWith(VERTEX_REDIRECT_PREFIX)) {
    if (deps.lookupFn) {
      try {
        const ips = await deps.lookupFn(safeCheck.url.hostname);
        if (ips.length === 0 || ips.some((ip) => isPrivateOrReservedIp(ip))) {
          return {
            resolved: false,
            canonicalUrl: null,
            resolvedPublisher: null,
            isOfficialDomain: false,
            error: 'Blocked URL resolving to private/reserved IP.',
          };
        }
      } catch {
        return {
          resolved: false,
          canonicalUrl: null,
          resolvedPublisher: null,
          isOfficialDomain: false,
          error: 'DNS resolution check failed.',
        };
      }
    }

    const host = safeCheck.url.hostname.toLowerCase();
    return {
      resolved: true,
      canonicalUrl: safeCheck.url.toString(),
      resolvedPublisher: host,
      isOfficialDomain: isOfficialAllowlistHostname(host),
      error: null,
    };
  }

  const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
  const lookupFn = deps.lookupFn ?? defaultLookupFn;
  const timeoutMs = deps.timeoutMs ?? 3000;

  try {
    // Defense in depth: ensure Vertex redirect host resolves to public IP before probing
    const vertexIps = await lookupFn(safeCheck.url.hostname);
    if (vertexIps.length === 0 || vertexIps.some((ip) => isPrivateOrReservedIp(ip))) {
      return {
        resolved: false,
        canonicalUrl: null,
        resolvedPublisher: null,
        isOfficialDomain: false,
        error: 'Blocked redirect host resolving to private/reserved IP.',
      };
    }

    const probeOnce = async (method: 'HEAD' | 'GET') => {
      const res = await fetchImpl(safeCheck.url!.toString(), {
        method,
        redirect: 'manual',
        credentials: 'omit',
        headers: {},
        signal: AbortSignal.timeout(timeoutMs),
      });
      await res.body?.cancel?.();
      return res;
    };

    let response = await probeOnce('HEAD');
    let location = response.headers.get('location');

    if (
      !location ||
      response.status === 405 ||
      response.status === 501 ||
      response.status === 400
    ) {
      response = await probeOnce('GET');
      location = response.headers.get('location');
    }

    if (!location) {
      return {
        resolved: false,
        canonicalUrl: null,
        resolvedPublisher: null,
        isOfficialDomain: false,
        error: `Redirect endpoint returned HTTP ${response.status} without a Location header.`,
      };
    }

    let resolvedUrl: URL;
    try {
      resolvedUrl = new URL(location, safeCheck.url);
    } catch {
      return {
        resolved: false,
        canonicalUrl: null,
        resolvedPublisher: null,
        isOfficialDomain: false,
        error: 'Redirect returned malformed Location header.',
      };
    }

    const destSafety = isSafePublicHttpsUrl(resolvedUrl.toString());
    if (!destSafety.safe || !destSafety.url) {
      return {
        resolved: false,
        canonicalUrl: null,
        resolvedPublisher: null,
        isOfficialDomain: false,
        error: destSafety.reason ?? 'Unsafe redirect destination.',
      };
    }

    // Prevent redirect loops and unresolvable chained Vertex redirects (single-hop policy)
    if (
      destSafety.url.toString() === safeCheck.url.toString() ||
      destSafety.url.toString().startsWith(VERTEX_REDIRECT_PREFIX) ||
      destSafety.url.hostname.toLowerCase() === safeCheck.url.hostname.toLowerCase()
    ) {
      return {
        resolved: false,
        canonicalUrl: null,
        resolvedPublisher: null,
        isOfficialDomain: false,
        error: 'Blocked redirect loop or chained redirect back to redirect host.',
      };
    }

    // Defense in depth: check resolved destination hostname if lookupFn is provided or live
    try {
      const destIps = await lookupFn(destSafety.url.hostname);
      if (destIps.length === 0 || destIps.some((ip) => isPrivateOrReservedIp(ip))) {
        return {
          resolved: false,
          canonicalUrl: null,
          resolvedPublisher: null,
          isOfficialDomain: false,
          error: 'Blocked redirect destination resolving to private/reserved IP.',
        };
      }
    } catch {
      return {
        resolved: false,
        canonicalUrl: null,
        resolvedPublisher: null,
        isOfficialDomain: false,
        error: 'Could not verify public DNS for redirect destination.',
      };
    }

    const canonicalHost = destSafety.url.hostname.toLowerCase();
    return {
      resolved: true,
      canonicalUrl: destSafety.url.toString(),
      resolvedPublisher: canonicalHost,
      isOfficialDomain: isOfficialAllowlistHostname(canonicalHost),
      error: null,
    };
  } catch (err) {
    return {
      resolved: false,
      canonicalUrl: null,
      resolvedPublisher: null,
      isOfficialDomain: false,
      error: (err as Error).message || 'Redirect inspection failed or timed out.',
    };
  }
}
