import dns from 'dns/promises';
import net from 'net';
import { env } from '../config/env';
import { AppError } from './apiResponse';

export interface NormalizedUrlResult {
  originalUrl: string;
  normalizedUrl: string;
  hostname: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
]);

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map(Number);
  return (
    (((parts[0] ?? 0) << 24) |
      ((parts[1] ?? 0) << 16) |
      ((parts[2] ?? 0) << 8) |
      (parts[3] ?? 0)) >>>
    0
  );
}

function inCidr4(ip: string, base: string, prefixLen: number): boolean {
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

export function isPublicIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const family = net.isIP(ip);
  if (family === 0) return false;

  if (family === 4) {
    const blockedRanges: Array<[string, number]> = [
      ['0.0.0.0', 8],       // Current network
      ['10.0.0.0', 8],      // Private RFC1918
      ['100.64.0.0', 10],   // Carrier-grade NAT
      ['127.0.0.0', 8],     // Loopback
      ['169.254.0.0', 16],  // Link-local & cloud metadata
      ['172.16.0.0', 12],   // Private RFC1918
      ['192.0.0.0', 24],    // IETF protocol assignments
      ['192.0.2.0', 24],    // TEST-NET-1
      ['192.168.0.0', 16],  // Private RFC1918
      ['198.18.0.0', 15],   // Benchmarking
      ['198.51.100.0', 24], // TEST-NET-2
      ['203.0.113.0', 24],  // TEST-NET-3
      ['224.0.0.0', 4],     // Multicast
      ['240.0.0.0', 4],     // Reserved / Broadcast
    ];
    return !blockedRanges.some(([base, prefix]) => inCidr4(ip, base, prefix));
  }

  // IPv6 checks
  if (ip === '::' || ip === '::1') return false;
  if (ip.startsWith('::ffff:')) {
    const mappedV4 = ip.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4)) {
      return isPublicIp(mappedV4);
    }
    return false;
  }
  // Unique local addresses fc00::/7 (fc.. or fd..), link-local fe80::/10 (fe8, fe9, fea, feb), multicast ff00::/8
  const firstHextet = parseInt(ip.split(':')[0] || '0', 16);
  if ((firstHextet & 0xfe00) === 0xfc00) return false; // fc00::/7 ULA
  if ((firstHextet & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((firstHextet & 0xff00) === 0xff00) return false; // ff00::/8 multicast

  return true;
}

/**
 * Normalizes a website URL according to FlowPilot rules:
 * - trims whitespace
 * - requires http/https
 * - lowercases scheme and host
 * - strips default ports (80/443) and URL fragment
 * - removes trailing slash ONLY on root path
 * - preserves www vs non-www and path/query
 */
export function normalizeWebsiteUrl(rawInput: string): NormalizedUrlResult {
  const originalUrl = rawInput.trim();
  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    throw new AppError(400, 'INVALID_URL', 'Please enter a valid http:// or https:// URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(
      400,
      'INVALID_URL_SCHEME',
      'Only http:// and https:// URLs are supported'
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      400,
      'INVALID_URL',
      'URLs must not include embedded credentials'
    );
  }

  // URL constructor automatically lowercases protocol & hostname and strips default ports
  parsed.hash = '';
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length < 3 || !hostname.includes('.')) {
    if (net.isIP(hostname) === 0) {
      throw new AppError(
        400,
        'INVALID_DOMAIN',
        'Please enter a valid public domain name'
      );
    }
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new AppError(
      400,
      'SSRF_BLOCKED',
      'Localhost and internal hostnames are not permitted'
    );
  }

  if (net.isIP(hostname) !== 0 && !isPublicIp(hostname)) {
    throw new AppError(
      400,
      'SSRF_BLOCKED',
      'Private, loopback, and internal IP addresses are not permitted'
    );
  }

  // Strip trailing slash only when path is root "/"
  let normalizedUrl = parsed.toString();
  if (parsed.pathname === '/' && !parsed.search && normalizedUrl.endsWith('/')) {
    normalizedUrl = normalizedUrl.slice(0, -1);
  } else if (parsed.pathname === '/' && parsed.search) {
    // e.g. https://example.com/?a=1 -> https://example.com?a=1
    normalizedUrl = `${parsed.protocol}//${parsed.host}${parsed.search}`;
  }

  return {
    originalUrl,
    normalizedUrl,
    hostname,
  };
}

export async function assertPublicHostname(hostname: string): Promise<string[]> {
  if (net.isIP(hostname) !== 0) {
    if (!isPublicIp(hostname)) {
      throw new AppError(
        400,
        'SSRF_BLOCKED',
        'Private or loopback IP addresses are not permitted'
      );
    }
    return [hostname];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new AppError(
      422,
      'UNREACHABLE_DOMAIN',
      `Domain "${hostname}" could not be resolved via DNS`
    );
  }

  if (!records || records.length === 0) {
    throw new AppError(
      422,
      'UNREACHABLE_DOMAIN',
      `Domain "${hostname}" returned no DNS records`
    );
  }

  for (const record of records) {
    if (!isPublicIp(record.address)) {
      throw new AppError(
        400,
        'SSRF_BLOCKED',
        `Domain "${hostname}" resolves to a non-public IP address`
      );
    }
  }

  return records.map((r) => r.address);
}

/**
 * Validates that a URL is public (SSRF-safe) and responds over HTTP/HTTPS.
 * Follows up to 5 redirects, checking SSRF on every redirect target.
 */
export async function verifyLivePublicWebsite(
  normalizedUrl: string
): Promise<{ finalUrl: string; statusCode: number }> {
  let currentUrl = normalizedUrl;

  for (let hop = 0; hop <= 5; hop += 1) {
    const parsed = new URL(currentUrl);
    await assertPublicHostname(parsed.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.AUDIT_TIMEOUT_MS);

    try {
      let res = await fetch(currentUrl, {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': env.AUDIT_USER_AGENT,
        },
      });

      if (res.status === 405 || res.status === 501) {
        res = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent': env.AUDIT_USER_AGENT,
          },
        });
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          throw new AppError(
            422,
            'UNREACHABLE_WEBSITE',
            'Website returned a redirect without a Location header'
          );
        }
        const nextUrl = new URL(location, currentUrl);
        normalizeWebsiteUrl(nextUrl.toString());
        currentUrl = nextUrl.toString();
        continue;
      }

      if (res.status >= 500 || res.status === 404) {
        throw new AppError(
          422,
          'UNREACHABLE_WEBSITE',
          `Website returned HTTP ${res.status} and could not be verified`
        );
      }

      return { finalUrl: currentUrl, statusCode: res.status };
    } catch (err) {
      if (err instanceof AppError) throw err;
      const reason =
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out'
          : err instanceof Error
            ? err.message
            : 'Network error';
      throw new AppError(
        422,
        'UNREACHABLE_WEBSITE',
        `Could not connect to website: ${reason}`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  throw new AppError(422, 'TOO_MANY_REDIRECTS', 'Website exceeded maximum redirects');
}
