import type {
  SearchResponse,
  MediaDetails,
  StreamsResponse,
  ProviderInfo,
  TasteResponse,
  MaturityAudience,
  LiveChannelsResponse,
  LiveEpgResponse,
  LiveSportsResponse,
} from '../types.js';

const FETCH_TIMEOUT = 10_000;

/**
 * AbortSignal.timeout is missing in older browsers/WebViews and throws
 * synchronously, which used to break every data screen at once. Fall back to
 * an AbortController timer when it isn't available.
 */
function timeoutSignal(ms: number = FETCH_TIMEOUT): AbortSignal {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    try {
      return AbortSignal.timeout(ms);
    } catch {
      /* fall through */
    }
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

export async function fetchProviders(): Promise<ProviderInfo[]> {
  const res = await fetch('/api/providers', { signal: timeoutSignal() });
  if (!res.ok) throw new Error('Failed to fetch providers');
  return res.json();
}

export async function fetchSearch(
  query: string,
  provider = 'all',
  page = 1,
  category = 'all',
  audience: MaturityAudience = 'mature',
  languages: string[] = [],
  countryIso = ''
): Promise<SearchResponse> {
  const params = new URLSearchParams({ q: query, provider, page: page.toString(), category, audience });
  if (languages.length > 0) {
    params.set('languages', languages.join(','));
  }
  if (countryIso) {
    params.set('countryIso', countryIso);
  }
  const res = await fetch(`/api/search?${params.toString()}`, { signal: timeoutSignal() });
  if (!res.ok) throw new Error('Search failed');
  return res.json();
}

/** Real TMDB posters for the onboarding "What are you in the mood for?" step. */
export async function fetchTaste(
  count = 8,
  audience: MaturityAudience = 'mature',
  seed = '',
  languages: string[] = [],
  countryIso = '',
  countryName = ''
): Promise<TasteResponse> {
  const params = new URLSearchParams({ count: String(count), audience });
  if (seed) params.set('seed', seed);
  if (languages && languages.length > 0) {
    params.set('languages', languages.join(','));
  }
  if (countryIso) params.set('countryIso', countryIso);
  if (countryName) params.set('countryName', countryName);
  const res = await fetch(`/api/taste?${params.toString()}`, { signal: timeoutSignal() });
  if (!res.ok) throw new Error('Failed to load taste picks');
  return res.json();
}

export async function fetchDetails(provider: string, id: string, season?: number): Promise<MediaDetails> {
  const url = `/api/details/${provider}/${id}${season !== undefined ? `?season=${season}` : ''}`;
  const res = await fetch(url, { signal: timeoutSignal() });
  if (!res.ok) throw new Error('Failed to fetch details');
  return res.json();
}

export async function fetchTrailer(provider: string, id: string): Promise<{ id: string; title: string; trailerKey?: string; trailerUrl?: string; videos?: import('../types.js').VideoItem[] }> {
  const url = `/api/trailer/${provider}/${id}`;
  const res = await fetch(url, { signal: timeoutSignal() });
  if (!res.ok) throw new Error('Failed to fetch trailer');
  return res.json();
}

const STREAM_TIMEOUT = 30_000;

export async function fetchStreams(
  provider: string,
  id: string,
  season?: number,
  episode?: number,
  hint?: {
    title?: string;
    originalTitle?: string;
    year?: number;
    type?: string;
    languages?: string[];
    isAnime?: boolean;
    animeChecked?: boolean;
    logo?: string;
    originalLanguage?: string;
    originCountry?: string;
    genreIds?: number[];
  }
): Promise<StreamsResponse> {
  const params = new URLSearchParams();
  if (season !== undefined) params.set('season', season.toString());
  if (episode !== undefined) params.set('episode', episode.toString());
  if (hint?.title) params.set('title', hint.title);
  if (hint?.originalTitle) params.set('originalTitle', hint.originalTitle);
  if (hint?.year) params.set('year', String(hint.year));
  if (hint?.type) params.set('type', hint.type);
  if (hint?.languages && hint.languages.length > 0) {
    params.set('languages', hint.languages.join(','));
  }
  if (typeof hint?.isAnime === 'boolean') params.set('isAnime', hint.isAnime ? '1' : '0');
  if (typeof hint?.animeChecked === 'boolean') params.set('animeChecked', hint.animeChecked ? '1' : '0');
  if (hint?.logo && hint.logo.startsWith('https://')) params.set('logo', hint.logo);
  if (hint?.originalLanguage) params.set('originalLanguage', hint.originalLanguage);
  if (hint?.originCountry) params.set('originCountry', hint.originCountry);
  if (hint?.genreIds && hint.genreIds.length > 0) {
    params.set('genreIds', hint.genreIds.join(','));
  }

  const url = `/api/streams/${provider}/${id}${params.toString() ? `?${params.toString()}` : ''}`;
  const res = await fetch(url, { signal: timeoutSignal(STREAM_TIMEOUT) });
  if (!res.ok) throw new Error('Failed to fetch streams');
  return res.json();
}

export async function fetchCollections(
  countryIso = '',
  audience?: MaturityAudience
): Promise<{ collections: import('../types.js').MovieCollection[] }> {
  const params = new URLSearchParams();
  if (countryIso) params.set('countryIso', countryIso);
  if (audience) params.set('audience', audience);
  const query = params.toString();
  const res = await fetch(`/api/collections${query ? `?${query}` : ''}`, { signal: timeoutSignal() });
  if (!res.ok) return { collections: [] };
  return res.json();
}

export async function fetchCollectionDetails(
  id: string,
  audience?: MaturityAudience
): Promise<import('../types.js').MovieCollection | null> {
  const params = new URLSearchParams();
  if (audience) params.set('audience', audience);
  const query = params.toString();
  const res = await fetch(`/api/collection/${id}${query ? `?${query}` : ''}`, { signal: timeoutSignal() });
  if (!res.ok) return null;
  return res.json();
}

export async function fetchPersonDetails(id: string | number): Promise<import('../types.js').PersonDetails | null> {
  const res = await fetch(`/api/person/${encodeURIComponent(String(id))}`, { signal: timeoutSignal() });
  if (!res.ok) return null;
  return res.json();
}

export async function fetchLiveChannels(options?: {
  audience?: MaturityAudience;
  category?: string;
  q?: string;
  sort?: string;
  limit?: number;
}): Promise<LiveChannelsResponse> {
  const params = new URLSearchParams();
  if (options?.audience) params.set('audience', options.audience);
  if (options?.category) params.set('category', options.category);
  if (options?.q) params.set('q', options.q);
  if (options?.sort) params.set('sort', options.sort);
  if (options?.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  const res = await fetch(`/api/live/channels${qs ? `?${qs}` : ''}`, {
    signal: timeoutSignal(15_000),
  });
  if (!res.ok) throw new Error('Failed to load live channels');
  return res.json();
}

export async function fetchLiveEpg(channelId: string, date?: string): Promise<LiveEpgResponse> {
  const params = new URLSearchParams({ channelId });
  if (date) params.set('date', date);
  const res = await fetch(`/api/live/epg?${params.toString()}`, {
    signal: timeoutSignal(10_000),
  });
  if (!res.ok) throw new Error('Failed to fetch channel EPG');
  return res.json();
}

export async function fetchLiveSports(audience: MaturityAudience = 'mature'): Promise<LiveSportsResponse> {
  const params = new URLSearchParams({ audience });
  const res = await fetch(`/api/live/sports?${params.toString()}`, {
    signal: timeoutSignal(12_000),
  });
  if (!res.ok) throw new Error('Failed to fetch live sports');
  return res.json();
}

/**
 * Resolver-First URL builder: client NEVER embeds raw stream URLs.
 * Browser & hls.js follow the HTTP 302 redirect from /api/live/play/:channelId.
 */
export function getLivePlayUrl(
  channelId: string,
  options?: {
    audience?: MaturityAudience;
    attempt?: number;
    refresh?: boolean;
    proxy?: boolean;
  }
): string {
  const params = new URLSearchParams();
  if (options?.audience) params.set('audience', options.audience);
  if (options?.attempt !== undefined && options.attempt > 0) {
    params.set('attempt', String(options.attempt));
  }
  if (options?.refresh) params.set('refresh', '1');
  if (options?.proxy) params.set('proxy', '1');
  const qs = params.toString();
  return `/api/live/play/${encodeURIComponent(channelId)}${qs ? `?${qs}` : ''}`;
}
