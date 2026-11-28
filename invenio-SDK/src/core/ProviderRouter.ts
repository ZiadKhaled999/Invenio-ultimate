import type { MediaResult, ProviderScraper } from '../types/index.js';
import { CLOUDFLARE_CAPABILITY, resolveCloudflareAllowed } from '../cloudflare/capability.js';
import type { RouterObserver } from '../debug/observer.js';

export interface RouterOptions {
  timeout?: number;
  observer?: RouterObserver;
}

export class ProviderRouter {
  private readonly scrapers: Record<string, ProviderScraper>;
  private readonly timeout: number;
  private readonly observer?: RouterObserver;

  constructor(scrapers: Record<string, ProviderScraper>, options?: RouterOptions) {
    this.scrapers = { ...scrapers };
    this.timeout = options?.timeout ?? 8000;
    this.observer = options?.observer;
  }

  getScraper(id: string): ProviderScraper | undefined {
    return this.scrapers[id];
  }

  getScraperIds(): string[] {
    return Object.keys(this.scrapers);
  }

  private withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<T>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Timeout ${label} after ${ms}ms`));
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    });
  }

  async searchAll(
    query: string,
    opts?: { type?: string; language?: string; page?: number; useCloudflare?: boolean }
  ): Promise<MediaResult[]> {
    const cfAllowed = resolveCloudflareAllowed(opts?.useCloudflare);

    let selected = Object.values(this.scrapers);

    if (!cfAllowed) {
      const skipped = selected.filter((s) => s.requiresCloudflare === true);
      for (const s of skipped) {
        this.observer?.onProviderAttempt({
          providerId: s.id,
          providerName: s.name,
          phase: 'search',
          startedAtMs: Date.now(),
          durationMs: 0,
          status: CLOUDFLARE_CAPABILITY === 'unsupported' ? 'skipped-unsupported' : 'skipped-cf',
        });
      }
      selected = selected.filter((s) => s.requiresCloudflare !== true);
    }

    if (opts?.language !== undefined) {
      const language = opts.language.toLowerCase();
      selected = selected.filter((scraper) => scraper.language.toLowerCase() === language);
    }

    if (opts?.type !== undefined) {
      const type = opts.type.toLowerCase();
      selected = selected.filter((scraper) => scraper.types.some((t) => t.toLowerCase() === type));
    }

    selected = selected.filter((s) => s.enabled !== false);

    this.observer?.onSearchStart(query, selected.length);
    const searchStart = Date.now();

    const settled = await Promise.allSettled(
      selected.map(async (scraper) => {
        const started = Date.now();
        try {
          const result = await this.withTimeout(
            scraper.search(query, opts?.page),
            this.timeout,
            `search ${scraper.id}`
          );
          this.observer?.onProviderAttempt({
            providerId: scraper.id,
            providerName: scraper.name,
            phase: 'search',
            startedAtMs: started,
            durationMs: Date.now() - started,
            status: result.length > 0 ? 'ok' : 'empty',
            resultCount: result.length,
          });
          return result;
        } catch (err) {
          const isTimeout = err instanceof Error && err.message.includes('Timeout');
          this.observer?.onProviderAttempt({
            providerId: scraper.id,
            providerName: scraper.name,
            phase: 'search',
            startedAtMs: started,
            durationMs: Date.now() - started,
            status: isTimeout ? 'timeout' : 'error',
            error: err instanceof Error ? err.message : String(err),
          });
          throw err;
        }
      })
    );

    const merged: MediaResult[] = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') {
        merged.push(...result.value);
      }
    }

    const seen = new Set<string>();
    const deduped: MediaResult[] = [];
    for (const item of merged) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        deduped.push(item);
      }
    }

    this.observer?.onSearchEnd(query, deduped.length, Date.now() - searchStart);
    return deduped;
  }

  async searchOne(providerId: string, query: string, page?: number): Promise<MediaResult[]> {
    const scraper = this.scrapers[providerId];
    if (scraper === undefined) {
      throw new Error(`Unknown provider: ${providerId}`);
    }
    return this.withTimeout(scraper.search(query, page), this.timeout, `search ${providerId}`);
  }
}
