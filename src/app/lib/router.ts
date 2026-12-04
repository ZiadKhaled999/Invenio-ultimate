import type { LegalDocId } from './legalContent.js';
import type { DocsDocId } from './docsContent.js';
import type { Episode, MediaItem } from '../types.js';

export type AppRoute =
  | { kind: 'home'; category: string }
  | { kind: 'search'; query: string }
  | { kind: 'watchlist' }
  | { kind: 'details'; mediaType: 'movie' | 'series'; provider: string; id: string }
  | {
      kind: 'watch';
      mediaType: 'movie' | 'series';
      provider: string;
      id: string;
      season?: number;
      episode?: number;
    }
  | { kind: 'person'; personId: string }
  | { kind: 'settings' }
  | { kind: 'legal'; doc: LegalDocId }
  | { kind: 'docs'; doc: DocsDocId }
  | { kind: 'profiles' }
  | { kind: 'sharedList'; slug: string }
  | { kind: 'live'; category?: string; league?: string };

export type MediaSnapshot = Pick<
  MediaItem,
  | 'id'
  | 'provider'
  | 'type'
  | 'title'
  | 'poster'
  | 'backdrop'
  | 'banner'
  | 'logo'
  | 'year'
  | 'overview'
  | 'rating'
  | 'genre'
  | 'genreIds'
  | 'originalLanguage'
  | 'originCountry'
  | 'isAnime'
  | 'adult'
  | 'certification'
>;

export interface InvenioHistoryState {
  __invenio: true;
  idx: number;
  media?: MediaSnapshot;
  episode?: Episode | null;
}

const LEGAL_DOCS = new Set<LegalDocId>([
  'privacy',
  'terms-of-service',
  'terms-and-conditions',
  'dmca',
]);

const DOCS_PAGES = new Set<DocsDocId>([
  'public-lists',
  'remixing-and-privacy',
]);

// Keep lightweight in-memory snapshots so Back/Forward stays instant within a session
const mediaSnapshotCache = new Map<string, MediaSnapshot>();

function cacheKey(provider: string, id: string): string {
  return `${provider || 'tmdb'}:${id}`;
}

export function snapshotMedia(item: MediaItem): MediaSnapshot {
  const snap: MediaSnapshot = {
    id: item.id,
    provider: item.provider || 'tmdb',
    type: item.type === 'series' || item.id.toLowerCase().includes('-tv-') ? 'series' : 'movie',
    title: item.title || '',
    poster: item.poster || '',
    backdrop: item.backdrop,
    banner: item.banner,
    logo: item.logo,
    year: item.year,
    overview: item.overview,
    rating: item.rating,
    genre: item.genre,
    genreIds: item.genreIds,
    originalLanguage: item.originalLanguage,
    originCountry: item.originCountry,
    ...(typeof item.isAnime === 'boolean' ? { isAnime: item.isAnime } : {}),
    adult: item.adult,
    certification: item.certification,
  };
  mediaSnapshotCache.set(cacheKey(snap.provider, snap.id), snap);
  return snap;
}

export function getCachedMediaSnapshot(provider: string, id: string): MediaSnapshot | undefined {
  return mediaSnapshotCache.get(cacheKey(provider, id));
}

function inferMediaTypeFromId(id: string): 'movie' | 'series' {
  const lower = id.toLowerCase();
  if (lower.includes('-tv-') || lower.startsWith('tv-') || lower.includes('series')) {
    return 'series';
  }
  return 'movie';
}

export function routeToPath(route: AppRoute): string {
  switch (route.kind) {
    case 'home': {
      if (!route.category || route.category === 'all') return '/';
      if (route.category === 'movie') return '/movies';
      if (route.category === 'series') return '/tv';
      return `/browse/${encodeURIComponent(route.category)}`;
    }
    case 'search': {
      const q = route.query.trim();
      return q ? `/search?q=${encodeURIComponent(route.query)}` : '/search';
    }
    case 'watchlist':
      return '/watchlist';
    case 'details': {
      const seg = route.mediaType === 'series' ? 'tv' : 'movie';
      const base = `/${seg}/${encodeURIComponent(route.id)}/details`;
      if (route.provider && route.provider !== 'tmdb') {
        return `${base}?provider=${encodeURIComponent(route.provider)}`;
      }
      return base;
    }
    case 'watch': {
      if (route.provider === 'live') {
        return `/live/${encodeURIComponent(route.id)}/watch`;
      }
      const seg = route.mediaType === 'series' ? 'tv' : 'movie';
      const base = `/${seg}/${encodeURIComponent(route.id)}/watch`;
      const params = new URLSearchParams();
      if (route.provider && route.provider !== 'tmdb') {
        params.set('provider', route.provider);
      }
      if (route.season !== undefined) params.set('s', String(route.season));
      if (route.episode !== undefined) params.set('e', String(route.episode));
      const qs = params.toString();
      return qs ? `${base}?${qs}` : base;
    }
    case 'person':
      return `/person/${encodeURIComponent(route.personId)}`;
    case 'settings':
      return '/settings';
    case 'legal':
      return `/legal/${encodeURIComponent(route.doc)}`;
    case 'docs':
      return `/docs/${encodeURIComponent(route.doc)}`;
    case 'profiles':
      return '/profiles';
    case 'sharedList':
      return `/l/${encodeURIComponent(route.slug)}`;
    case 'live': {
      const params = new URLSearchParams();
      if (route.category && route.category !== 'All channels') {
        params.set('category', route.category);
      }
      if (route.league) {
        params.set('league', route.league);
      }
      const qs = params.toString();
      return qs ? `/live?${qs}` : '/live';
    }
  }
}

export function parseLocationToRoute(loc: {
  pathname: string;
  search: string;
  hash?: string;
}): AppRoute {
  // Support legacy hash share links: #/:provider/:id
  const hash = (loc.hash || '').trim();
  if (hash.startsWith('#/')) {
    const hashParts = hash
      .slice(2)
      .split('/')
      .filter(Boolean)
      .map((s) => decodeURIComponent(s));
    if (hashParts.length >= 2) {
      const [provider, id] = hashParts;
      return {
        kind: 'details',
        mediaType: inferMediaTypeFromId(id),
        provider: provider || 'tmdb',
        id,
      };
    }
  }

  const rawSegments = (loc.pathname || '/')
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });

  const params = new URLSearchParams(loc.search || '');

  if (rawSegments.length === 0) {
    return { kind: 'home', category: 'all' };
  }

  const first = rawSegments[0].toLowerCase();

  if (first === 'movies') {
    return { kind: 'home', category: 'movie' };
  }
  if ((first === 'tv' || first === 'series') && rawSegments.length === 1) {
    return { kind: 'home', category: 'series' };
  }
  if (first === 'browse' && rawSegments[1]) {
    return { kind: 'home', category: rawSegments[1] };
  }
  if (first === 'search') {
    return { kind: 'search', query: params.get('q') || '' };
  }
  if (first === 'watchlist') {
    return { kind: 'watchlist' };
  }
  if (first === 'settings') {
    return { kind: 'settings' };
  }
  if (first === 'profiles') {
    return { kind: 'profiles' };
  }
  if (first === 'person' && rawSegments[1]) {
    return { kind: 'person', personId: rawSegments[1] };
  }
  if (first === 'legal' && rawSegments[1] && LEGAL_DOCS.has(rawSegments[1] as LegalDocId)) {
    return { kind: 'legal', doc: rawSegments[1] as LegalDocId };
  }
  if (first === 'docs' && rawSegments[1] && DOCS_PAGES.has(rawSegments[1] as DocsDocId)) {
    return { kind: 'docs', doc: rawSegments[1] as DocsDocId };
  }
  if (first === 'l' && rawSegments[1]) {
    return { kind: 'sharedList', slug: rawSegments[1] };
  }
  if (first === 'live') {
    if (rawSegments.length >= 2 && rawSegments[1]) {
      const channelId = rawSegments[1];
      return {
        kind: 'watch',
        mediaType: 'movie',
        provider: 'live',
        id: channelId,
      };
    }
    return {
      kind: 'live',
      category: params.get('category') || undefined,
      league: params.get('league') || undefined,
    };
  }

  // Details & Watch routes:
  //   /movie/:id/details  | /tv/:id/details  | /series/:id/details
  //   /movie/:provider/:id/details | /tv/:provider/:id/details
  //   /movie/:id/watch    | /tv/:id/watch    | /series/:id/watch
  //   /movie/:provider/:id/watch   | /tv/:provider/:id/watch
  //   /movie/:id          | /tv/:id
  if (first === 'movie' || first === 'tv' || first === 'series') {
    const mediaType: 'movie' | 'series' = first === 'movie' ? 'movie' : 'series';
    const tail = rawSegments[rawSegments.length - 1]?.toLowerCase();
    const isWatch = tail === 'watch';
    const isDetails = tail === 'details';

    let provider = params.get('provider') || 'tmdb';
    let id = '';

    if (isWatch || isDetails) {
      if (rawSegments.length === 3) {
        id = rawSegments[1];
      } else if (rawSegments.length >= 4) {
        provider = rawSegments[1] || provider;
        id = rawSegments[2];
      }
    } else if (rawSegments.length === 2) {
      id = rawSegments[1];
    } else if (rawSegments.length >= 3) {
      provider = rawSegments[1] || provider;
      id = rawSegments[2];
    }

    if (id) {
      if (!params.get('provider') && provider === 'tmdb' && id.toLowerCase().startsWith('anilist-')) {
        provider = 'anilist';
      }
      if (isWatch) {
        const sRaw = params.get('s');
        const eRaw = params.get('e');
        const season = sRaw !== null && /^\d+$/.test(sRaw) ? Number(sRaw) : undefined;
        const episode = eRaw !== null && /^\d+$/.test(eRaw) ? Number(eRaw) : undefined;
        return { kind: 'watch', mediaType, provider, id, season, episode };
      }
      return { kind: 'details', mediaType, provider, id };
    }
  }

  return { kind: 'home', category: 'all' };
}

export function getCurrentRelativeUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}`;
}

export function getHistoryIdx(): number {
  if (typeof window === 'undefined') return 0;
  const st = window.history.state as Partial<InvenioHistoryState> | null;
  return st && st.__invenio && typeof st.idx === 'number' ? st.idx : 0;
}

export function ensureInitialHistoryState(): void {
  if (typeof window === 'undefined') return;
  const st = window.history.state as Partial<InvenioHistoryState> | null;
  if (!st || !st.__invenio) {
    const nextState: InvenioHistoryState = { __invenio: true, idx: 0 };
    window.history.replaceState(nextState, '', window.location.href);
  }
}

export function pushAppRoute(
  route: AppRoute,
  extra?: { media?: MediaItem; episode?: Episode | null }
): void {
  if (typeof window === 'undefined') return;
  const targetUrl = routeToPath(route);
  const currentUrl = getCurrentRelativeUrl();
  const mediaSnap = extra?.media ? snapshotMedia(extra.media) : undefined;

  if (currentUrl === targetUrl && !window.location.hash) {
    // Update state in place if URL is already identical
    const currentIdx = getHistoryIdx();
    const nextState: InvenioHistoryState = {
      __invenio: true,
      idx: currentIdx,
      media: mediaSnap,
      episode: extra?.episode ?? undefined,
    };
    window.history.replaceState(nextState, '', targetUrl);
    return;
  }

  const nextIdx = getHistoryIdx() + 1;
  const nextState: InvenioHistoryState = {
    __invenio: true,
    idx: nextIdx,
    media: mediaSnap,
    episode: extra?.episode ?? undefined,
  };
  window.history.pushState(nextState, '', targetUrl);
}

export function replaceAppRoute(
  route: AppRoute,
  extra?: { media?: MediaItem; episode?: Episode | null }
): void {
  if (typeof window === 'undefined') return;
  const targetUrl = routeToPath(route);
  const mediaSnap = extra?.media ? snapshotMedia(extra.media) : undefined;
  const currentIdx = getHistoryIdx();
  const nextState: InvenioHistoryState = {
    __invenio: true,
    idx: currentIdx,
    media: mediaSnap,
    episode: extra?.episode ?? undefined,
  };
  window.history.replaceState(nextState, '', targetUrl);
}
