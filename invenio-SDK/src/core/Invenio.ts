import { RepositoryManager } from './RepositoryManager.js';
import { PluginRegistry } from './PluginRegistry.js';
import { ProviderRouter } from './ProviderRouter.js';
import { StreamResolver } from './StreamResolver.js';
import { resolveCloudflareAllowed } from '../cloudflare/capability.js';
import { DebugObserver } from '../debug/observer.js';
import type { RouterObserver } from '../debug/observer.js';
import { probeStream } from '../debug/probe.js';
import type { ProbeResult } from '../debug/probe.js';
import { SCRAPER_REGISTRY } from '../scrapers/index.js';
import type {
  DetailsParams,
  InvenioOptions,
  LoadResult,
  MediaResult,
  PluginMetadata,
  ProviderInfo,
  ProvidersFilter,
  ProviderScraper,
  SearchParams,
  StreamResult,
  StreamsParams,
  Subtitle,
  SubtitlesParams,
  TrendingParams,
  WatchParams,
} from '../types/index.js';

export class Invenio {
  private options: InvenioOptions;
  private repositoryManager: RepositoryManager;
  private pluginRegistry: PluginRegistry;
  private scrapers: Record<string, ProviderScraper>;
  private router!: ProviderRouter;
  private resolver!: StreamResolver;
  private observer?: RouterObserver;

  constructor(options?: InvenioOptions) {
    this.options = {
      language: options?.language,
      timeout: options?.timeout ?? 8000,
      cacheTtl: options?.cacheTtl,
      opensubtitlesKey: options?.opensubtitlesKey,
      useCloudflare: options?.useCloudflare,
      debug: options?.debug,
    };
    this.repositoryManager = new RepositoryManager(
      this.options.cacheTtl !== undefined ? { cacheTtl: this.options.cacheTtl } : undefined
    );
    this.pluginRegistry = new PluginRegistry([]);
    this.scrapers = { ...SCRAPER_REGISTRY };
    this.buildRouterResolver();
  }

  private buildRouterResolver(): void {
    const timeout = this.options.timeout;
    const observer = this.options.debug === true ? (this.observer ?? new DebugObserver()) : undefined;
    this.observer = observer;
    this.router = new ProviderRouter(this.scrapers, { timeout, observer });
    this.resolver = new StreamResolver(this.scrapers, { timeout, observer });
  }

  addScraper(s: ProviderScraper): void {
    this.scrapers[s.id] = s;
    this.buildRouterResolver();
  }

  addRepository(url: string): void {
    this.repositoryManager.addRepository(url);
  }

  async refreshPlugins(): Promise<PluginMetadata[]> {
    await this.repositoryManager.refresh();
    const plugins = await this.repositoryManager.getPlugins();
    this.pluginRegistry.setPlugins(plugins);
    return plugins;
  }

  async search(p: SearchParams): Promise<MediaResult[]> {
    if (p.provider) {
      return this.router.searchOne(p.provider, p.query, p.page);
    }
    return this.router.searchAll(p.query, {
      type: p.type,
      language: p.language ?? this.options.language,
      page: p.page,
      useCloudflare: p.useCloudflare ?? this.options.useCloudflare,
    });
  }

  async getDetails(p: DetailsParams): Promise<LoadResult> {
    const scraper = this.router.getScraper(p.provider);
    if (!scraper) {
      throw new Error(`Unknown provider: ${p.provider}`);
    }
    return scraper.load(p.url);
  }

  async getStreams(p: StreamsParams): Promise<StreamResult[]> {
    return this.resolver.resolve(
      p.provider,
      p.data,
      p.season,
      p.episode,
      p.useCloudflare ?? this.options.useCloudflare
    );
  }

  async getTrending(p?: TrendingParams): Promise<MediaResult[]> {
    const language = p?.language ?? this.options.language;
    const type = p?.type;
    const page = p?.page;
    const cfAllowed = resolveCloudflareAllowed(p?.useCloudflare ?? this.options.useCloudflare);
    const candidates = Object.values(this.scrapers).filter((s) => {
      if (s.enabled === false) {
        return false;
      }
      if (typeof s.getMainPage !== 'function') {
        return false;
      }
      if (!cfAllowed && s.requiresCloudflare === true) {
        return false;
      }
      if (language !== undefined && s.language !== language) {
        return false;
      }
      if (type !== undefined && !s.types.includes(type as string)) {
        return false;
      }
      return true;
    });
    if (candidates.length === 0) {
      return [];
    }
    const settled = await Promise.allSettled(candidates.map((s) => s.getMainPage!(page)));
    const merged: MediaResult[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') {
        merged.push(...r.value);
      }
    }
    return merged;
  }

  async watch(p: WatchParams): Promise<{ stream: StreamResult; subtitles: Subtitle[] } | null> {
    const results = await this.search(p);
    if (results.length === 0) {
      return null;
    }
    const first = results[0];
    const details = await this.getDetails({ url: first.url, provider: first.provider });
    const streams = await this.getStreams({
      data: details.data,
      provider: first.provider,
      season: p.season,
      episode: p.episode,
      subtitles: p.subtitles,
    });
    if (streams.length === 0) {
      return null;
    }
    const stream = streams[0];
    const subtitles =
      p.subtitles !== undefined
        ? stream.subtitles.filter((sub) => sub.lang.toLowerCase() === p.subtitles!.toLowerCase())
        : stream.subtitles;
    return { stream, subtitles };
  }

  // Phase 3.7 (OpenSubtitles source) is not built yet.
  async getSubtitles(_p: SubtitlesParams): Promise<Subtitle[]> {
    return [];
  }

  /** Probe a resolved stream URL to verify it is reachable/playable. */
  async probe(stream: StreamResult): Promise<ProbeResult> {
    return probeStream(stream);
  }

  /** The attached debug observer, if constructed with `debug: true`. */
  getObserver(): RouterObserver | undefined {
    return this.observer;
  }

  getProviders(f?: ProvidersFilter): ProviderInfo[] {
    return Object.values(this.scrapers)
      .filter((s) => {
        if (f?.language !== undefined && s.language !== f.language) {
          return false;
        }
        if (f?.type !== undefined && !s.types.includes(f.type as string)) {
          return false;
        }
        return true;
      })
      .map((s) => ({
        id: s.id,
        name: s.name,
        language: s.language,
        types: s.types,
        status: 'unknown' as const,
      }));
  }

  setLanguage(l: string): void {
    this.options.language = l;
  }

  setOptions(o: Partial<InvenioOptions>): void {
    const debugChanged = o.debug !== undefined && o.debug !== this.options.debug;
    this.options = { ...this.options, ...o };
    if (debugChanged) {
      this.buildRouterResolver();
    }
  }

  getStatus(): Record<string, 'ok' | 'blocked' | 'unknown'> {
    const status: Record<string, 'ok' | 'blocked' | 'unknown'> = {};
    for (const id of Object.keys(this.scrapers)) {
      status[id] = 'unknown';
    }
    return status;
  }
}
