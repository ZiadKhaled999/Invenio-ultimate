import type { LoadResult, ProviderScraper, StreamResult } from '../types/index.js';
import { CLOUDFLARE_CAPABILITY } from '../cloudflare/capability.js';
import { probeStream } from './probe.js';

export interface DoctorReport {
  providerId: string;
  providerName: string;
  language: string;
  types: string[];
  requiresCloudflare: boolean;
  status: 'ok' | 'empty' | 'timeout' | 'error' | 'skipped-cf' | 'skipped-unsupported';
  resultCount: number;
  durationMs: number;
  error?: string;
}

export interface DoctorOptions {
  /** Only check providers serving one of these content types (e.g. ['Movie']). */
  types?: string[];
  /** Max in-flight provider checks. Defaults to 8. */
  concurrency?: number;
}

/**
 * Doctor: runs one search per registered provider and reports health.
 * Bounded concurrency (default 8 in flight); reports keep registry order.
 */
export async function runDoctor(
  scrapers: Record<string, ProviderScraper>,
  query: string,
  timeoutMs = 8000,
  options?: DoctorOptions
): Promise<DoctorReport[]> {
  const candidates = Object.values(scrapers).filter(
    (s) => options?.types === undefined || s.types.some((t) => options.types!.includes(t))
  );
  const limit = Math.max(1, options?.concurrency ?? 8);
  const reports: DoctorReport[] = new Array(candidates.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (next < candidates.length) {
      const i = next;
      next += 1;
      reports[i] = await checkProvider(candidates[i] as ProviderScraper, query, timeoutMs);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, candidates.length) }, () => worker()));
  return reports;
}

async function checkProvider(
  scraper: ProviderScraper,
  query: string,
  timeoutMs: number
): Promise<DoctorReport> {
  const started = Date.now();
  const base = {
    providerId: scraper.id,
    providerName: scraper.name,
    language: scraper.language,
    types: scraper.types,
    requiresCloudflare: scraper.requiresCloudflare === true,
  };

  if (scraper.requiresCloudflare === true && CLOUDFLARE_CAPABILITY !== 'full') {
    return { ...base, status: 'skipped-unsupported', resultCount: 0, durationMs: 0 };
  }

  try {
    const result = await Promise.race([
      scraper.search(query),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs)
      ),
    ]);
    return {
      ...base,
      status: result.length > 0 ? 'ok' : 'empty',
      resultCount: result.length,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ...base,
      status: err instanceof Error && err.message.includes('timeout') ? 'timeout' : 'error',
      resultCount: 0,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export interface ChainReport extends DoctorReport {
  detailsOk: boolean;
  streamsOk: boolean;
  streamsCount: number;
  probeOk: boolean;
  probeIsPlaylist: boolean;
  firstStreamUrl?: string;
  failureLayer?: 'search' | 'load' | 'streams' | 'probe';
}

/**
 * Chain doctor: runs the full search → load → loadLinks → probe pipeline
 * per provider and reports which layer each provider fails at.
 * Sequential (one provider at a time); skips disabled and CF-blocked providers.
 */
export async function runChainDoctor(
  scrapers: Record<string, ProviderScraper>,
  query: string,
  timeoutMs = 15000,
): Promise<ChainReport[]> {
  const reports: ChainReport[] = [];

  for (const scraper of Object.values(scrapers)) {
    if (scraper.enabled === false) continue;
    if (scraper.requiresCloudflare === true && CLOUDFLARE_CAPABILITY !== 'full') continue;

    const base: ChainReport = {
      providerId: scraper.id,
      providerName: scraper.name,
      language: scraper.language,
      types: scraper.types,
      requiresCloudflare: scraper.requiresCloudflare === true,
      status: 'ok',
      resultCount: 0,
      durationMs: 0,
      detailsOk: false,
      streamsOk: false,
      streamsCount: 0,
      probeOk: false,
      probeIsPlaylist: false,
    };

    const started = Date.now();
    try {
      // Layer 1: search
      const results = await Promise.race([
        scraper.search(query),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('search timeout')), timeoutMs),
        ),
      ]);
      base.resultCount = results.length;
      if (results.length === 0) {
        base.status = 'empty';
        base.failureLayer = 'search';
        reports.push({ ...base, durationMs: Date.now() - started });
        continue;
      }

      // Layer 2: load
      const first = results[0];
      let details: LoadResult;
      try {
        details = await Promise.race([
          scraper.load(first.url),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('load timeout')), timeoutMs),
          ),
        ]);
        base.detailsOk = true;
      } catch (err) {
        base.status = 'error';
        base.failureLayer = 'load';
        base.error = err instanceof Error ? err.message : String(err);
        reports.push({ ...base, durationMs: Date.now() - started });
        continue;
      }

      // Layer 3: streams
      let streams: StreamResult[];
      try {
        streams = await Promise.race([
          scraper.loadLinks(details.data),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('streams timeout')), timeoutMs),
          ),
        ]);
        base.streamsCount = streams.length;
        base.streamsOk = streams.length > 0;
        if (streams.length === 0) {
          base.status = 'empty';
          base.failureLayer = 'streams';
          reports.push({ ...base, durationMs: Date.now() - started });
          continue;
        }
      } catch (err) {
        base.status = 'error';
        base.failureLayer = 'streams';
        base.error = err instanceof Error ? err.message : String(err);
        reports.push({ ...base, durationMs: Date.now() - started });
        continue;
      }

      // Layer 4: probe
      const firstStream = streams[0];
      base.firstStreamUrl = firstStream.url;
      try {
        const probe = await probeStream(firstStream);
        base.probeOk = probe.reachable;
        base.probeIsPlaylist = probe.isPlaylist === true;
        if (!probe.reachable) {
          base.status = 'error';
          base.failureLayer = 'probe';
          base.error = probe.error || `HTTP ${probe.status}`;
        }
      } catch (err) {
        base.status = 'error';
        base.failureLayer = 'probe';
        base.error = err instanceof Error ? err.message : String(err);
      }

      reports.push({ ...base, durationMs: Date.now() - started });
    } catch (err) {
      base.status = 'error';
      base.failureLayer = 'search';
      base.error = err instanceof Error ? err.message : String(err);
      reports.push({ ...base, durationMs: Date.now() - started });
    }
  }

  return reports;
}
