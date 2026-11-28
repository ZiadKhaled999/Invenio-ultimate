/**
 * In-memory / response header cache utility adhering to Cloudflare Cache API pattern.
 */
const MAX_ENTRIES = 500;

const memoryCache = new Map<string, { body: string; headers: Record<string, string>; status: number; expiresAt: number }>();

const inFlight = new Map<string, Promise<Response>>();

export function normalizeKey(reqUrl: string): string {
  try {
    // Handle relative URLs by using a dummy base; preserve path + sorted query.
    const base = 'http://localhost';
    const u = new URL(reqUrl, base);
    const params = new URLSearchParams(u.search);
    const sorted = new URLSearchParams(
      [...params.entries()].sort(([a, ak], [b, bk]) => (a < b ? -1 : a > b ? 1 : ak < bk ? -1 : ak > bk ? 1 : 0))
    );
    const qs = sorted.toString();
    return `${u.pathname}${qs ? `?${qs}` : ''}`;
  } catch {
    return reqUrl;
  }
}

function evictIfNeeded(): void {
  if (memoryCache.size < MAX_ENTRIES) return;
  // LRU-ish eviction: delete entry with oldest expiresAt
  let oldestKey: string | null = null;
  let oldestAt = Infinity;
  for (const [key, entry] of memoryCache) {
    if (entry.expiresAt < oldestAt) {
      oldestAt = entry.expiresAt;
      oldestKey = key;
    }
  }
  if (oldestKey !== null) memoryCache.delete(oldestKey);
}

export async function cachedResponse(
  reqUrl: string,
  ttlSeconds: number,
  fetcher: () => Promise<Response>
): Promise<Response> {
  const key = normalizeKey(reqUrl);
  const cached = memoryCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    // Refresh LRU position
    memoryCache.delete(key);
    memoryCache.set(key, cached);
    const res = new Response(cached.body, {
      status: cached.status,
      headers: {
        ...cached.headers,
        'X-Cache': 'HIT',
      },
    });
    return res;
  } else if (cached) {
    memoryCache.delete(key);
  }

  const ongoing = inFlight.get(key);
  if (ongoing) {
    return (await ongoing).clone();
  }

  const task = (async (): Promise<Response> => {
    const fresh = await fetcher();
    if (fresh.ok) {
      const text = await fresh.clone().text();
      // Don't cache empty result sets
      if (text.includes('"items":[]') || text.includes('"streams":[]')) {
        return new Response(text, {
          status: fresh.status,
          headers: {
            'Content-Type': fresh.headers.get('Content-Type') || 'application/json',
            'X-Cache': 'MISS',
          },
        });
      }
      const headersObj: Record<string, string> = {
        'Content-Type': fresh.headers.get('Content-Type') || 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 2}`,
      };

      evictIfNeeded();
      memoryCache.set(key, {
        body: text,
        headers: headersObj,
        status: fresh.status,
        expiresAt: Date.now() + ttlSeconds * 1000,
      });

      const res = new Response(text, {
        status: fresh.status,
        headers: {
          ...headersObj,
          'X-Cache': 'MISS',
        },
      });
      return res;
    }

    return fresh;
  })();

  inFlight.set(key, task);
  try {
    const result = await task;
    return result.clone();
  } finally {
    inFlight.delete(key);
  }
}
