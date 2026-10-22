import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';
import { TMDBProvider } from './tmdb.js';
import { VidriftProvider } from './vidrift.js';
import { CircleFTPProvider } from './circleftp.js';
import { DramachiProvider } from './dramachi.js';
import { StremioProvider } from './stremio.js';
import { DhakaFlixProvider } from './dhakaflix.js';
import { FourKHDHubProvider } from './4khdhub.js';
import { GeminiAIProvider } from './gemini_ai.js';

export class ProviderRegistry {
  private tmdb = new TMDBProvider();
  private vidrift = new VidriftProvider();
  private circle = new CircleFTPProvider();
  private dramachi = new DramachiProvider();
  private stremio = new StremioProvider();
  private dhakaflix = new DhakaFlixProvider();
  private fourkhd = new FourKHDHubProvider();
  private gemini = new GeminiAIProvider();

  // Simple in-memory server cache to avoid re-fetching repeat queries
  private cache = new Map<string, { data: any; timestamp: number }>();
  private CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (entry && Date.now() - entry.timestamp < this.CACHE_TTL_MS) {
      return entry.data as T;
    }
    return null;
  }

  private setCached<T>(key: string, data: T): void {
    this.cache.set(key, { data, timestamp: Date.now() });
  }

  async searchAll(query: string, providerFilter = 'all', typeFilter = 'all'): Promise<MediaItem[]> {
    const cacheKey = `search:${query}:${providerFilter}:${typeFilter}`;
    const cached = this.getCached<MediaItem[]>(cacheKey);
    if (cached) return cached;

    let results: MediaItem[] = [];

    if (providerFilter === 'all') {
      const [tmdbRes, circleRes, dramaRes, stremioRes, dhakaRes, fourkRes] = await Promise.all([
        this.tmdb.search(query).catch(() => []),
        this.circle.search(query).catch(() => []),
        this.dramachi.search(query).catch(() => []),
        this.stremio.search(query).catch(() => []),
        this.dhakaflix.search(query).catch(() => []),
        this.fourkhd.search(query).catch(() => [])
      ]);

      results = [...tmdbRes, ...stremioRes, ...circleRes, ...fourkRes, ...dramaRes, ...dhakaRes];

      // If query is longer than 3 chars and user asks AI/recommendation prompt, query Gemini
      if (query.trim().length > 3) {
        const aiResults = await this.gemini.recommendOrSearch(query).catch(() => []);
        results = [...results, ...aiResults];
      }
    } else if (providerFilter === 'vidrift') {
      results = await this.vidrift.search(query);
    } else if (providerFilter === 'tmdb') {
      results = await this.tmdb.search(query);
    } else if (providerFilter === 'circleftp') {
      results = await this.circle.search(query);
    } else if (providerFilter === 'dramachi') {
      results = await this.dramachi.search(query);
    } else if (providerFilter === 'stremio') {
      results = await this.stremio.search(query);
    } else if (providerFilter === 'dhakaflix') {
      results = await this.dhakaflix.search(query);
    } else if (providerFilter === '4khdhub') {
      results = await this.fourkhd.search(query);
    } else if (providerFilter === 'gemini_ai') {
      results = await this.gemini.recommendOrSearch(query);
    }

    // Filter by type if requested
    if (typeFilter !== 'all') {
      results = results.filter(i => i.type === typeFilter);
    }

    // Deduplicate by title/id
    const seen = new Set<string>();
    const deduplicated = results.filter(item => {
      const key = `${item.title.toLowerCase().trim()}-${item.year || ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    this.setCached(cacheKey, deduplicated);
    return deduplicated;
  }

  async getTrending(): Promise<MediaItem[]> {
    const cacheKey = 'trending:all';
    const cached = this.getCached<MediaItem[]>(cacheKey);
    if (cached) return cached;

    const [tmdb, circle, drama, stremio, dhaka, fourk] = await Promise.all([
      this.tmdb.getTrending().catch(() => []),
      this.circle.getTrending().catch(() => []),
      this.dramachi.getTrending().catch(() => []),
      this.stremio.getTrending().catch(() => []),
      this.dhakaflix.getTrending().catch(() => []),
      this.fourkhd.getTrending().catch(() => [])
    ]);

    const combined = [...tmdb, ...stremio, ...circle, ...fourk, ...drama, ...dhaka];
    const seen = new Set<string>();
    const deduplicated = combined.filter(item => {
      const key = `${item.title.toLowerCase().trim()}-${item.year || ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    this.setCached(cacheKey, deduplicated);
    return deduplicated;
  }

  async getDetails(provider: string, id: string): Promise<MediaDetails | null> {
    const cacheKey = `details:${provider}:${id}`;
    const cached = this.getCached<MediaDetails>(cacheKey);
    if (cached) return cached;

    let details: MediaDetails | null = null;
    if (provider === 'vidrift' || id.startsWith('vidrift-')) details = await this.vidrift.getDetails(id);
    else if (provider === 'tmdb' || id.startsWith('tmdb-')) details = await this.tmdb.getDetails(id);
    else if (provider === 'circleftp') details = await this.circle.getDetails(id);
    else if (provider === 'dramachi') details = await this.dramachi.getDetails(id);
    else if (provider === 'stremio') details = await this.stremio.getDetails(id);
    else if (provider === 'dhakaflix') details = await this.dhakaflix.getDetails(id);
    else if (provider === '4khdhub') details = await this.fourkhd.getDetails(id);
    else details = await this.tmdb.getDetails(id) || await this.circle.getDetails(id);

    if (details) this.setCached(cacheKey, details);
    return details;
  }

  async getStream(provider: string, id: string): Promise<StreamInfo> {
    if (provider === 'vidrift' || id.startsWith('vidrift-')) return this.vidrift.getStream(id);
    if (provider === 'tmdb' || id.startsWith('tmdb-')) return this.tmdb.getStream(id);
    if (provider === 'circleftp') return this.circle.getStream(id);
    if (provider === 'dramachi') return this.dramachi.getStream(id);
    if (provider === 'stremio') return this.stremio.getStream(id);
    if (provider === 'dhakaflix') return this.dhakaflix.getStream(id);
    if (provider === '4khdhub') return this.fourkhd.getStream(id);
    if (provider === 'gemini_ai') return this.gemini.getStream(id);

    return this.tmdb.getStream(id);
  }
}

export const registry = new ProviderRegistry();
