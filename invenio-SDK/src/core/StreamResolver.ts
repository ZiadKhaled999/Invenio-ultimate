import type { ProviderScraper, StreamResult } from '../types/index.js';
import { CLOUDFLARE_CAPABILITY } from '../cloudflare/capability.js';
import type { RouterObserver } from '../debug/observer.js';

/**
 * Parse a quality label into a comparable number.
 * '1080p' -> 1080, '4K' -> 4000, unparseable -> 0.
 */
export function parseQuality(q: string): number {
  const n = parseInt(q, 10);
  if (Number.isNaN(n)) {
    return 0;
  }
  if (/^\s*\d+\s*k/i.test(q)) {
    return n * 1000;
  }
  return n;
}

/** Return a new array sorted by quality, highest first. */
export function sortByQuality(streams: StreamResult[]): StreamResult[] {
  return [...streams].sort((a, b) => parseQuality(b.quality) - parseQuality(a.quality));
}

export interface ResolverOptions {
  timeout?: number;
  observer?: RouterObserver;
}

/**
 * Resolves streams for a provider via its scraper, with a per-call
 * timeout and quality-descending sort.
 */
export class StreamResolver {
  private readonly scrapers: Record<string, ProviderScraper>;
  private readonly timeout: number;
  private readonly observer?: RouterObserver;

  constructor(scrapers: Record<string, ProviderScraper>, options?: ResolverOptions) {
    this.scrapers = { ...scrapers };
    this.timeout = options?.timeout ?? 8000;
    this.observer = options?.observer;
  }

  getScraper(id: string): ProviderScraper | undefined {
    return this.scrapers[id];
  }

  async resolve(
    providerId: string,
    data: string,
    season?: number,
    episode?: number,
    useCloudflare?: boolean
  ): Promise<StreamResult[]> {
    const scraper = this.getScraper(providerId);
    if (scraper === undefined) {
      throw new Error(`Unknown provider: ${providerId}`);
    }

    // Short-circuit: a CF-requiring provider cannot run on an unsupported
    // runtime, and the user explicitly opted out. Return empty rather than
    // throwing — the router will surface other providers' results.
    const cfAllowed = CLOUDFLARE_CAPABILITY === 'full' && useCloudflare !== false;
    if (scraper.requiresCloudflare === true && !cfAllowed) {
      return [];
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Stream resolve timed out after ${this.timeout}ms`));
        }, this.timeout);
      });
      const result = await Promise.race([scraper.loadLinks(data, season, episode), timeoutPromise]);
      const sorted = sortByQuality(result ?? []);
      this.observer?.onProviderAttempt({
        providerId,
        providerName: scraper.name,
        phase: 'loadLinks',
        startedAtMs: started,
        durationMs: Date.now() - started,
        status: sorted.length > 0 ? 'ok' : 'empty',
        resultCount: sorted.length,
      });
      return sorted;
    } catch (err) {
      const isTimeout = err instanceof Error && err.message.includes('timed out');
      this.observer?.onProviderAttempt({
        providerId,
        providerName: scraper.name,
        phase: 'loadLinks',
        startedAtMs: started,
        durationMs: Date.now() - started,
        status: isTimeout ? 'timeout' : 'error',
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }
}
