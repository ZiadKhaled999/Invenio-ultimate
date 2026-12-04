const RESOLVER_TTL_MS = 4 * 60 * 1000;
const PROBE_TIMEOUT_MS = 4500;
const MAX_CACHE_ENTRIES = 600;

interface CachedResolution {
  resolvedUrl: string;
  sourceIndex: number;
  needsProxy: boolean;
  expiresAt: number;
}

const resolutionCache = new Map<string, CachedResolution>();

export function isPublicHttpUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

    const rawHostname = parsed.hostname.toLowerCase();
    const hostname = rawHostname.replace(/^\[|\]$/g, '');

    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '::' ||
      hostname === '100.100.100.200' ||
      hostname === '169.254.169.254'
    ) {
      return false;
    }

    if (hostname.startsWith('127.')) return false;
    if (hostname.startsWith('10.')) return false;
    if (hostname.startsWith('192.168.')) return false;
    if (hostname.startsWith('169.254.')) return false;

    const m172 = hostname.match(/^172\.(\d+)\./);
    if (m172) {
      const second = parseInt(m172[1], 10);
      if (second >= 16 && second <= 31) return false;
    }

    if (hostname.startsWith('fe80:') || hostname.startsWith('fe80::')) return false;
    if ((hostname.startsWith('fc') || hostname.startsWith('fd')) && hostname.includes(':')) {
      return false;
    }

    if (/0x/i.test(hostname)) return false;
    if (/(^|\.)0\d/.test(hostname)) return false;
    if (/^\d+$/.test(hostname)) return false;

    if (
      hostname === 'internal' ||
      hostname === 'local' ||
      hostname === 'invalid' ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.invalid') ||
      hostname === 'nip.io' ||
      hostname.endsWith('.nip.io') ||
      hostname === 'sslip.io' ||
      hostname.endsWith('.sslip.io')
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

function setCachedResolution(key: string, entry: CachedResolution): void {
  if (resolutionCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = resolutionCache.keys().next().value;
    if (firstKey) resolutionCache.delete(firstKey);
  }
  resolutionCache.set(key, entry);
}

interface ProbeOutcome {
  resolvedUrl: string;
  needsProxy: boolean;
}

async function resolveSingleCandidate(candidateUrl: string): Promise<ProbeOutcome | null> {
  if (!isPublicHttpUrl(candidateUrl)) return null;

  try {
    let currentUrl = candidateUrl;
    for (let hops = 0; hops < 4; hops++) {
      if (!isPublicHttpUrl(currentUrl)) return null;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'application/vnd.apple.mpegurl, application/x-mpegURL, text/plain, */*',
          },
        });
      } catch {
        clearTimeout(timer);
        return null;
      }
      clearTimeout(timer);

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        const resolved = new URL(loc, currentUrl).toString();
        if (!isPublicHttpUrl(resolved)) return null;
        currentUrl = resolved;
        continue;
      }

      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410 || res.status >= 500) {
        return null;
      }

      if (res.ok || res.status === 206) {
        const acao = (res.headers.get('access-control-allow-origin') || '').trim();
        const needsProxy = /^https:\/\//i.test(currentUrl) && acao !== '*';
        const contentType = (res.headers.get('content-type') || '').toLowerCase();

        if (
          contentType.includes('mpegurl') ||
          contentType.includes('m3u') ||
          contentType.includes('octet-stream') ||
          /\.m3u8(\?|$)/i.test(currentUrl)
        ) {
          // Consume a small peek to make sure it isn't an HTML block page disguised as 200
          const text = await res.text();
          if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
            const m3u8Match = text.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/i);
            if (m3u8Match && isPublicHttpUrl(m3u8Match[0])) {
              return { resolvedUrl: m3u8Match[0], needsProxy: /^https:\/\//i.test(m3u8Match[0]) };
            }
            return null;
          }
          if (text.includes('#EXTM3U') || text.includes('#EXT-X-')) {
            return { resolvedUrl: currentUrl, needsProxy };
          }
        }

        const body = await res.text();
        if (body.includes('#EXTM3U') || body.includes('#EXT-X-')) {
          return { resolvedUrl: currentUrl, needsProxy };
        }
        const m3u8Match = body.match(/https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*/i);
        if (m3u8Match && isPublicHttpUrl(m3u8Match[0])) {
          return { resolvedUrl: m3u8Match[0], needsProxy: /^https:\/\//i.test(m3u8Match[0]) };
        }
      }

      return null;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Resolves a channel strictly from its own ranked candidates.
 * Never substitutes unrelated channels or movies on failure.
 */
export async function resolveLiveStreamUrl(
  channelId: string,
  candidates: string[],
  options?: { attempt?: number; forceRefresh?: boolean; proxy?: boolean }
): Promise<{ resolvedUrl: string; sourceIndex: number; needsProxy: boolean; cached: boolean } | null> {
  if (candidates.length === 0) return null;

  const attempt = Math.max(0, Math.min(options?.attempt ?? 0, candidates.length - 1));
  const cacheKey = `${channelId}:${attempt}`;
  const now = Date.now();

  if (!options?.forceRefresh) {
    const cached = resolutionCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return {
        resolvedUrl: cached.resolvedUrl,
        sourceIndex: cached.sourceIndex,
        needsProxy: Boolean(options?.proxy || cached.needsProxy),
        cached: true,
      };
    }
  } else {
    resolutionCache.delete(cacheKey);
  }

  for (let offset = 0; offset < candidates.length; offset++) {
    const idx = (attempt + offset) % candidates.length;
    const candidate = candidates[idx];
    const outcome = await resolveSingleCandidate(candidate);
    if (outcome && isPublicHttpUrl(outcome.resolvedUrl)) {
      setCachedResolution(cacheKey, {
        resolvedUrl: outcome.resolvedUrl,
        sourceIndex: idx,
        needsProxy: outcome.needsProxy,
        expiresAt: Date.now() + RESOLVER_TTL_MS,
      });
      return {
        resolvedUrl: outcome.resolvedUrl,
        sourceIndex: idx,
        needsProxy: Boolean(options?.proxy || outcome.needsProxy),
        cached: false,
      };
    }
  }

  return null;
}
