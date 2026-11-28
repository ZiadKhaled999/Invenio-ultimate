/** Content types, 1:1 with CloudStream's TvType. */
export type MediaType =
  'Movie' | 'TvSeries' | 'Anime' | 'AsianDrama' | 'Documentary' | 'Live' | 'Music' | 'Others';

export interface Episode {
  season: number;
  episode: number;
  name?: string;
  url?: string;
  data?: string;
}

export interface Subtitle {
  url: string;
  lang: string;
  label: string;
  /** Where the subtitle came from: provider name or 'OpenSubtitles' etc. */
  source: string;
}

export interface MediaResult {
  name: string;
  url: string;
  /** Scraper id, e.g. 'Egydead'. */
  provider: string;
  providerName: string;
  type: string;
  poster?: string;
  year?: number;
  language?: string;
}

export interface LoadResult {
  url: string;
  title: string;
  description?: string;
  poster?: string;
  year?: number;
  /** Token passed to loadLinks/getStreams. For series, pair with season/episode. */
  data: string;
  type: string;
  /** Required for TvSeries / Anime. Carried straight from Kotlin load(). */
  episodes?: Episode[];
}

export interface StreamResult {
  url: string;
  quality: string;
  type: 'hls' | 'mp4';
  headers: Record<string, string>;
  subtitles: Subtitle[];
  provider: string;
}

export interface PluginMetadata {
  name: string;
  internalName: string;
  description: string;
  authors: string[];
  tvTypes: string[];
  language?: string;
  version: number;
  status: number;
  repositoryUrl: string;
  url: string;
  jarUrl: string;
  iconUrl: string;
  sourceAvailable?: boolean;
  kotlinPath?: string;
  repoType?: 'source' | 'binary' | 'unknown';
}

export interface InvenioOptions {
  language?: string;
  /** Per-provider timeout in ms. */
  timeout?: number;
  /** Cache TTL in ms for repo.json / plugins.json. */
  cacheTtl?: number;
  /** Free API key from opensubtitles.com. Without it the OpenSubtitles source is skipped. */
  opensubtitlesKey?: string;
  /** Global toggle for CF solving. Defaults to true on Node, false on edge. */
  useCloudflare?: boolean;
  /** Attach a DebugObserver to the router/resolver for per-provider diagnostics. */
  debug?: boolean;
}

export interface SearchParams {
  query: string;
  type?: MediaType | string;
  language?: string;
  provider?: string;
  page?: number;
  /** Set false to skip CF-protected providers entirely. Ignored on edge runtimes. */
  useCloudflare?: boolean;
}

export interface DetailsParams {
  url: string;
  provider: string;
}

export interface StreamsParams {
  data: string;
  provider: string;
  season?: number;
  episode?: number;
  subtitles?: string;
  useCloudflare?: boolean;
}

export interface TrendingParams {
  type?: MediaType | string;
  language?: string;
  page?: number;
  useCloudflare?: boolean;
}

export interface WatchParams extends SearchParams {
  season?: number;
  episode?: number;
  subtitles?: string;
}

export interface SubtitlesParams {
  query: string;
  year?: number;
  season?: number;
  episode?: number;
  language: string;
}

export interface ProvidersFilter {
  language?: string;
  type?: MediaType | string;
}

export interface ProviderInfo {
  id: string;
  name: string;
  language: string;
  types: string[];
  status: 'ok' | 'blocked' | 'unknown';
}

export interface ProviderScraper {
  id: string;
  name: string;
  language: string;
  types: string[];
  /** If true, this provider uses cfFetch and is skipped on edge runtimes. */
  requiresCloudflare?: boolean;
  /** If false, router skips this provider entirely. Default true. */
  enabled?: boolean;
  getMainPage?(page?: number): Promise<MediaResult[]>;
  search(query: string, page?: number): Promise<MediaResult[]>;
  load(url: string): Promise<LoadResult>;
  loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]>;
}
