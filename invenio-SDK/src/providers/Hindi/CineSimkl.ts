// Port of kotlin-source/Hindi/CineSimklProvider.kt (class CineSimklProvider,
// display name "CineSimkl").
//
// Faithfully ported (best-effort): search (movie + tv + anime endpoints,
// interleaved), getMainPage (default "Trending Movies Today" section), and
// load() (Simkl detail + tv episodes endpoints, AniList enrichment).
//
// Port-arounds / deliberate deviations:
// - BLOCKER: every Simkl API call needs BuildConfig.SIMKL_CLIENT_ID /
//   BuildConfig.SIMKL_API, Android-only build secrets. The port reads them from
//   SIMKL_CLIENT_ID / SIMKL_API env vars and throws an informative error when
//   unset — search/load/getMainPage cannot run without a key.
// - The "Personal" main-page section needs AccountManager/SyncRepo (Android
//   sync) and is skipped; getMainPage() serves the default trending section.
// - getTvdbData() and checkPosterAvailable() are closed-package helpers and are
//   skipped (poster URLs are used as-is).
// - getAniListInfo() is ported against the public keyless AniList GraphQL API
//   (best-effort, failures fall back to Simkl fields).
// - TvType.Torrent has no equivalent in the TS MediaType union, so it is
//   dropped from `types`.
// - loadLinks(): the Kotlin implementation fans out to
//   CineStreamExtractors.invokeAllSources/invokeAllAnimeSources, a source pack
//   that is NOT part of this repo snapshot, and never calls loadExtractor() on
//   a concrete URL — so there is nothing to route through extractStream().
//   loadLinks() therefore returns [] (with a console.warn).

import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';

const PROVIDER_ID = 'CineSimklProvider';
const PROVIDER_NAME = 'CineSimkl';

const MAIN_URL = 'https://simkl.com';
const API_URL = 'https://api.simkl.com';
const SIMKL_DATA_API = 'https://data.simkl.in';
const ANILIST_API = 'https://graphql.anilist.co';
const IMAGE_PROXY = 'https://wsrv.nl/?url=';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const MEDIA_LIMIT = 10;

function clientId(): string {
  const key = process.env['SIMKL_CLIENT_ID'] ?? '';
  if (!key) {
    throw new Error(
      `[${PROVIDER_NAME}] missing Simkl API key: set SIMKL_CLIENT_ID (Kotlin: BuildConfig.SIMKL_CLIENT_ID)`,
    );
  }
  return key;
}

function detailKey(): string {
  return process.env['SIMKL_API'] ?? process.env['SIMKL_CLIENT_ID'] ?? '';
}

function requireDetailKey(): string {
  const key = detailKey();
  if (!key) {
    throw new Error(
      `[${PROVIDER_NAME}] missing Simkl API key: set SIMKL_API or SIMKL_CLIENT_ID (Kotlin: BuildConfig.SIMKL_API)`,
    );
  }
  return key;
}

function resolveUrl(url: string | undefined | null, base: string = MAIN_URL): string {
  if (url === undefined || url === null) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function decodeHtmlEntities(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/&#0*39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(parseInt(code, 10)));
}

function getPosterUrl(id: string | undefined | null, type: string): string | undefined {
  const baseUrl = `${IMAGE_PROXY}https://simkl.in`;
  if (!id) return undefined;
  if (type === 'imdb:lg') return `${IMAGE_PROXY}https://live.metahub.space/logo/medium/${id}/img`;
  if (type === 'episode') return `${baseUrl}/episodes/${id}_w.webp`;
  if (type === 'poster') return `${baseUrl}/posters/${id}_m.webp`;
  if (type === 'imdb:bg') return `${IMAGE_PROXY}https://images.metahub.space/background/large/${id}/img`;
  if (type === 'youtube') return `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  return `${baseUrl}/fanart/${id}_medium.webp`;
}

interface Ids {
  simkl_id?: number | null;
  tmdb?: string | null;
  imdb?: string | null;
  slug?: string | null;
  mal?: string | null;
  anilist?: string | null;
  kitsu?: string | null;
  anidb?: string | null;
  simkl?: number | null;
  tvdb?: string | null;
}

interface Rating {
  rating?: number | null;
  votes?: number | null;
}

interface Ratings {
  simkl?: Rating | null;
  imdb?: Rating | null;
  mal?: Rating | null;
}

interface Trailer {
  name?: string | null;
  youtube?: string | null;
}

interface RelatedEntry {
  title?: string | null;
  en_title?: string | null;
  year?: number | null;
  poster?: string | null;
  type?: string | null;
  anime_type?: string | null;
  relation_type?: string | null;
  ids: Ids;
}

interface SimklResponse {
  title?: string | null;
  en_title?: string | null;
  title_en?: string | null;
  year?: number | null;
  released?: string | null;
  type?: string | null;
  url?: string | null;
  poster?: string | null;
  fanart?: string | null;
  ids?: Ids | null;
  ratings?: Ratings | null;
  country?: string | null;
  certification?: string | null;
  runtime?: unknown;
  status?: string | null;
  total_episodes?: number | null;
  overview?: string | null;
  anime_type?: string | null;
  season?: string | null;
  genres?: string[] | null;
  users_recommendations?: RelatedEntry[] | null;
  relations?: RelatedEntry[] | null;
  trailers?: Trailer[] | null;
}

interface SimklEpisode {
  title?: string | null;
  season?: number | null;
  episode?: number | null;
  type?: string | null;
  description?: string | null;
  aired?: boolean;
  img?: string | null;
  date?: string | null;
  tvdb?: { season?: number | null; episode?: number | null } | null;
}

interface LoadLinksData {
  title?: string | null;
  original_title?: string | null;
  tvtype?: string | null;
  simklId?: number | null;
  imdbId?: string | null;
  tmdbId?: number | null;
  year?: number | null;
  anilistId?: number | null;
  malId?: number | null;
  kitsuId?: string | null;
  season?: number | null;
  episode?: number | null;
  airedYear?: number | null;
  isAnime: boolean;
  isBollywood: boolean;
  isAsian: boolean;
  isCartoon: boolean;
  imdbSeason?: number | null;
  imdbEpisode?: number | null;
}

interface AniListInfo {
  title?: string | null;
  romajiTitle?: string | null;
  description?: string | null;
  banner?: string | null;
}

async function fetchSearchResults(kind: string, query: string, page: number): Promise<MediaResult[]> {
  try {
    const res = await axios.get<SimklResponse[]>(
      `${API_URL}/search/${kind}?q=${encodeURIComponent(query)}&page=${page}&limit=${MEDIA_LIMIT}&extended=full&client_id=${clientId()}`,
      { headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, timeout: TIMEOUT },
    );
    return (res.data ?? []).flatMap((item) => {
      const title = item.title_en ?? item.title;
      if (!title || !item.url) return [];
      return [
        {
          name: decodeHtmlEntities(title),
          url: resolveUrl(item.url),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Movie',
          poster: getPosterUrl(item.poster, 'poster'),
        } satisfies MediaResult,
      ];
    });
  } catch {
    return [];
  }
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  if (!query.trim()) return [];
  const lists = await Promise.all(
    ['movie', 'tv', 'anime'].map((kind) => fetchSearchResults(kind, query.trim(), page)),
  );
  const maxSize = lists.reduce((max, list) => Math.max(max, list.length), 0);
  const combined: MediaResult[] = [];
  for (let i = 0; i < maxSize; i++) {
    for (const list of lists) {
      if (i < list.length) combined.push(list[i]);
    }
  }
  return combined;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  // Default section only ("Trending Movies Today"); the "Personal" section
  // needs the Android AccountManager/SyncRepo and is skipped.
  const res = await axios.get<SimklResponse[]>(
    `${SIMKL_DATA_API}/discover/trending/movies/today_500.json`,
    {
      params: { page },
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      timeout: TIMEOUT,
    },
  );
  return (res.data ?? []).flatMap((item) => {
    if (!item.title) return [];
    return [
      {
        name: decodeHtmlEntities(item.title),
        url: item.url ? resolveUrl(item.url.replace('movie', 'movies')) : MAIN_URL,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Movie',
        poster: getPosterUrl(item.poster, 'poster'),
      } satisfies MediaResult,
    ];
  });
}

function getSimklIdAndType(url: string): { simklId: string; simklType: string } {
  const simklId = url.split('/').filter((part) => /^\d+$/.test(part))[0] ?? '';
  const simklType = url.includes('/movies/') ? 'movies' : url.includes('/anime/') ? 'anime' : 'tv';
  return { simklId, simklType };
}

async function getAniListInfo(anilistId: number): Promise<AniListInfo | null> {
  try {
    const res = await axios.post<{ data?: { Media?: Record<string, unknown> } }>(
      ANILIST_API,
      {
        query:
          'query ($id: Int) { Media (id: $id, type: ANIME) { title { english romaji } description(asHtml: false) bannerImage } }',
        variables: { id: anilistId },
      },
      {
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
        timeout: TIMEOUT,
      },
    );
    const media = res.data?.data?.Media;
    if (!media || typeof media !== 'object') return null;
    const title = media['title'] as { english?: string; romaji?: string } | undefined;
    return {
      title: typeof title?.english === 'string' ? title.english : null,
      romajiTitle: typeof title?.romaji === 'string' ? title.romaji : null,
      description: typeof media['description'] === 'string' ? (media['description'] as string) : null,
      banner: typeof media['bannerImage'] === 'string' ? (media['bannerImage'] as string) : null,
    };
  } catch {
    return null;
  }
}

function toIntOrNull(value: string | number | undefined | null): number | null {
  if (value === undefined || value === null) return null;
  const n = typeof value === 'number' ? value : parseInt(String(value), 10);
  return Number.isNaN(n) ? null : n;
}

async function load(url: string): Promise<LoadResult> {
  const { simklId, simklType } = getSimklIdAndType(url);
  if (!simklId) throw new Error(`[${PROVIDER_NAME}] invalid url: no numeric Simkl id in ${url}`);
  const key = requireDetailKey();
  const headers = { 'Content-Type': 'application/json', 'User-Agent': UA };
  // Kotlin uses allowRedirects = false and follows the Location header
  // manually, appending extended=full when the redirect target lacks it.
  let res = await axios.get<SimklResponse>(
    `${API_URL}/${simklType}/${simklId}?client_id=${key}&extended=full`,
    {
      headers,
      timeout: TIMEOUT,
      maxRedirects: 0,
      validateStatus: (status) => status >= 200 && status < 400,
    },
  );
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers['location'];
    if (location) {
      const target = location.includes('extended=full') ? location : `${location}&extended=full`;
      res = await axios.get<SimklResponse>(resolveUrl(target, API_URL), { headers, timeout: TIMEOUT });
    }
  }
  const json = res.data;
  const genres = json.genres ?? undefined;
  const tvType = json.type ?? '';
  const country = json.country ?? '';
  const isAnime = tvType === 'anime';
  const isBollywood = country === 'IN';
  const isCartoon = genres?.includes('Animation') === true;
  const isAsian = !isAnime && ['JP', 'KR', 'CN'].includes(country);
  const ids = json.ids ?? {};
  const anilistId = toIntOrNull(ids.anilist);
  const malId = toIntOrNull(ids.mal);
  const tmdbId = toIntOrNull(ids.tmdb);
  const imdbId = ids.imdb ?? null;
  const anilistMeta = anilistId !== null ? await getAniListInfo(anilistId) : null;
  const enTitle = decodeHtmlEntities(anilistMeta?.title ?? json.en_title ?? json.title ?? '');
  const originalTitle = decodeHtmlEntities(anilistMeta?.romajiTitle ?? json.title ?? '');
  if (!enTitle) throw new Error(`[${PROVIDER_NAME}] no title for ${url}`);

  const plot =
    tvType === 'anime'
      ? (() => {
          const altTitles = [anilistMeta?.title, json.en_title, json.title]
            .filter((t): t is string => !!t && t.trim().length > 0)
            .filter((t, i, arr) => arr.indexOf(t) === i);
          const alt = altTitles.length > 0 ? `[Alt Titles: ${altTitles.join(', ')}]` : null;
          const description =
            anilistMeta?.description && anilistMeta.description.trim()
              ? anilistMeta.description
              : (json.overview ?? null);
          if (alt && description) return `${alt}<br><br>${description}`;
          return alt ?? description ?? '';
        })()
      : (json.overview ?? '');

  // checkPosterAvailable()/getTvdbData() are closed-package helpers and are
  // skipped; backdrop art has no LoadResult field and is dropped.
  const poster = getPosterUrl(json.poster, 'poster');

  const isMovie = tvType === 'movie' || (tvType === 'anime' && json.anime_type === 'movie');
  if (isMovie) {
    const data: LoadLinksData = {
      title: enTitle,
      original_title: originalTitle,
      tvtype: tvType,
      simklId: toIntOrNull(simklId),
      imdbId,
      tmdbId,
      year: json.year ?? null,
      anilistId,
      malId,
      kitsuId: ids.kitsu ?? null,
      season: null,
      episode: null,
      airedYear: null,
      isAnime,
      isBollywood,
      isAsian,
      isCartoon,
      imdbSeason: null,
      imdbEpisode: null,
    };
    const result: LoadResult = {
      url,
      title: enTitle,
      poster,
      data: JSON.stringify(data),
      type: isAnime ? 'Anime' : 'Movie',
    };
    if (plot) result.description = plot;
    return result;
  }

  const epsRes = await axios.get<SimklEpisode[]>(
    `${API_URL}/tv/episodes/${simklId}?client_id=${key}&extended=full`,
    { headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, timeout: TIMEOUT },
  );
  const episodes: Episode[] = (epsRes.data ?? [])
    .filter((ep) => ep.type !== 'special' && ep.season !== undefined && ep.episode !== undefined)
    .map((ep) => {
      const epData: LoadLinksData = {
        title: enTitle,
        original_title: originalTitle,
        tvtype: tvType,
        simklId: toIntOrNull(simklId),
        imdbId,
        tmdbId,
        year: json.year ?? null,
        anilistId,
        malId,
        kitsuId: ids.kitsu ?? null,
        season: ep.season ?? null,
        episode: ep.episode ?? null,
        airedYear: ep.date ? toIntOrNull(ep.date.split('-')[0]) : null,
        isAnime,
        isBollywood,
        isAsian,
        isCartoon,
        imdbSeason: ep.tvdb?.season ?? toIntOrNull(json.season),
        imdbEpisode: ep.tvdb?.episode ?? null,
      };
      const entry: Episode = {
        season: ep.season ?? 1,
        episode: ep.episode ?? 1,
        data: JSON.stringify(epData),
      };
      const epName = ep.title ? `${ep.title}${ep.aired === false ? ' • [UPCOMING]' : ''}` : undefined;
      if (epName) entry.name = epName;
      return entry;
    });

  const result: LoadResult = {
    url,
    title: enTitle,
    poster,
    data: JSON.stringify({
      title: enTitle,
      original_title: originalTitle,
      tvtype: tvType,
      simklId: toIntOrNull(simklId),
      imdbId,
      tmdbId,
      year: json.year ?? null,
      anilistId,
      malId,
      kitsuId: ids.kitsu ?? null,
      season: null,
      episode: null,
      airedYear: null,
      isAnime,
      isBollywood,
      isAsian,
      isCartoon,
      imdbSeason: null,
      imdbEpisode: null,
    } as LoadLinksData),
    type: tvType === 'anime' ? 'Anime' : 'TvSeries',
    episodes,
  };
  if (plot) result.description = plot;
  return result;
}

async function loadLinks(
  _data: string,
  _season?: number,
  _episode?: number,
): Promise<StreamResult[]> {
  // The Kotlin loadLinks() delegates to the CineStreamExtractors source pack
  // (invokeAllSources / invokeAllAnimeSources), which is not part of this repo
  // snapshot, and never resolves a concrete host URL — so there is nothing to
  // pass to extractStream(). Best-effort: resolve no streams.
  console.warn(`[${PROVIDER_NAME}] loadLinks needs the CineStreamExtractors source pack; skipping`);
  return [];
}

export const cineSimklScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'hi',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
