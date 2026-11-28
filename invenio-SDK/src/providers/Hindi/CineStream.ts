// Port of kotlin-source/Hindi/CineStreamProvider.kt (class CineStreamProvider,
// display name "CineStream").
//
// Faithfully ported: getMainPage (default "Top Movies" section), search
// (movie + series + kitsu-anime endpoints, interleaved), and load()
// (cinemeta/kitsu meta, haglund external IDs, per-episode LoadLinksData).
//
// Port-arounds / deliberate deviations:
// - The TS ProviderScraper.getMainPage(page?) takes no section argument, so
//   only the default "Top Movies" catalog is ported. Pagination maps to
//   skip=(page-1)*PAGE_SIZE; PAGE_SIZE=100 is an assumption (the Kotlin
//   provider accumulates skip from response sizes instead).
// - getTvdbData() (cast enrichment) lives in the closed plugin package and
//   needs a TVDB key, so cast is left unset.
// - TvType.Torrent has no equivalent in the TS MediaType union, so it is
//   dropped from `types`.
// - loadLinks(): the Kotlin implementation fans out to
//   CineStreamExtractors.invokeAllSources/invokeAllAnimeSources, a source pack
//   that is NOT part of this repo snapshot, and it never calls loadExtractor()
//   on a concrete URL — so there is no host URL to route through
//   extractStream(). loadLinks() therefore returns [] (with a console.warn).
//   The LoadLinksData payload shape is preserved so a future source pack can
//   consume it unchanged.

import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';

const PROVIDER_ID = 'CineStreamProvider';
const PROVIDER_NAME = 'CineStream';

const MAIN_URL = 'https://cinemeta-catalogs.strem.io';
const CINEMETA_URL = 'https://v3-cinemeta.strem.io';
const KITSU_URL = 'https://anime-kitsu.strem.fun';
const HAGLUND_URL = 'https://arm.haglund.dev/api/v2';
const IMAGE_PROXY = 'https://wsrv.nl/?url=';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
// Assumption: number of items per catalog page for skip-based pagination.
const PAGE_SIZE = 100;

function resolveUrl(url: string | undefined | null, base: string = MAIN_URL): string {
  if (url === undefined || url === null) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function getPosterUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  if (url.includes('metahub.space') || url.includes('kitsu.')) return IMAGE_PROXY + url;
  return resolveUrl(url);
}

interface PassData {
  id: string;
  type: string;
}

interface CatalogMedia {
  id: string;
  type: string;
  name?: string | null;
  poster?: string | null;
  description?: string | null;
  imdbRating?: string | null;
  aliases?: string[] | null;
}

interface CatalogResult {
  metas: CatalogMedia[];
  hasMore?: boolean;
}

interface EpisodeDetails {
  id?: string | null;
  name?: string | null;
  title?: string | null;
  season: number;
  episode: number;
  rating?: string | null;
  released?: string | null;
  firstAired?: string | null;
  overview?: string | null;
  thumbnail?: string | null;
  moviedb_id?: number | null;
  imdb_id?: string | null;
  imdbSeason?: number | null;
  imdbEpisode?: number | null;
}

interface Meta {
  id?: string | null;
  imdb_id?: string | null;
  awards?: string | null;
  type?: string | null;
  aliases?: string[] | null;
  poster?: string | null;
  logo?: string | null;
  background?: string | null;
  moviedb_id?: number | null;
  name?: string | null;
  description?: string | null;
  genre?: string[] | null;
  genres?: string[] | null;
  releaseInfo?: string | null;
  language?: string | null;
  country?: string | null;
  imdbRating?: string | null;
  year?: string | null;
  videos?: EpisodeDetails[] | null;
}

interface MetaResponse {
  meta: Meta;
}

interface ExternalIds {
  anilist?: number | null;
  imdb?: string | null;
  kitsu?: number | null;
  myanimelist?: number | null;
  simkl?: number | null;
  themoviedb?: number | null;
  thetvdb?: number | null;
  thetvdbSeason?: number | null;
}

interface LoadLinksData {
  title: string;
  id: string;
  tmdbId: number | null;
  tvtype: string;
  year?: string | null;
  season?: number | null;
  episode?: number | null;
  firstAired?: string | null;
  isAnime: boolean;
  isBollywood: boolean;
  isAsian: boolean;
  isCartoon: boolean;
  imdb_id?: string | null;
  imdbSeason?: number | null;
  imdbEpisode?: number | null;
  isKitsu: boolean;
  anilistId?: number | null;
  malId?: number | null;
  kitsuId?: string | null;
}

function toMediaResult(item: CatalogMedia, searchMode = false): MediaResult | null {
  if (!item?.id) return null;
  const title = item.aliases?.[0] ?? item.name ?? '';
  if (!title) return null;
  let poster = item.poster ?? undefined;
  // Kotlin only applies the tt -> metahub poster substitution in search().
  if (searchMode && item.id.startsWith('tt')) {
    poster = `https://images.metahub.space/poster/medium/${item.id}/img`;
  }
  return {
    name: title,
    url: JSON.stringify({ id: item.id, type: item.type } as PassData),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: item.type === 'movie' ? 'Movie' : 'TvSeries',
    poster: getPosterUrl(poster),
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const skip = Math.max(page - 1, 0) * PAGE_SIZE;
  const res = await axios.get<CatalogResult>(`${MAIN_URL}/top/catalog/movie/top/skip=${skip}.json`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return (res.data?.metas ?? [])
    .map((item) => toMediaResult(item))
    .filter((m): m is MediaResult => m !== null);
}

async function fetchSearchResults(url: string): Promise<MediaResult[]> {
  try {
    const res = await axios.get<CatalogResult>(url, {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    });
    return (res.data?.metas ?? [])
      .map((item) => toMediaResult(item, true))
      .filter((m): m is MediaResult => m !== null);
  } catch {
    return [];
  }
}

async function search(query: string): Promise<MediaResult[]> {
  if (!query.trim()) return [];
  const q = encodeURIComponent(query.trim());
  const endpoints = [
    `${CINEMETA_URL}/catalog/movie/top/search=${q}.json`,
    `${CINEMETA_URL}/catalog/series/top/search=${q}.json`,
    `${KITSU_URL}/catalog/anime/kitsu-anime-airing/search=${q}.json`,
  ];
  const lists = await Promise.all(endpoints.map((url) => fetchSearchResults(url)));
  const maxSize = lists.reduce((max, list) => Math.max(max, list.length), 0);
  const combined: MediaResult[] = [];
  for (let i = 0; i < maxSize; i++) {
    for (const list of lists) {
      if (i < list.length) combined.push(list[i]);
    }
  }
  return combined;
}

async function getExternalIds(id: string | null, source: string): Promise<ExternalIds | null> {
  if (!id) return null;
  try {
    const res = await axios.get<ExternalIds>(`${HAGLUND_URL}/ids?source=${source}&id=${id}`, {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    });
    return res.data ?? null;
  } catch {
    return null;
  }
}

async function load(url: string): Promise<LoadResult> {
  const pass = JSON.parse(url) as PassData;
  if (!pass?.id) throw new Error(`[${PROVIDER_NAME}] invalid url: missing id`);
  const tvtype = pass.type;
  let id = pass.id;
  const metaBase = id.includes('kitsu') || id.includes('mal') ? KITSU_URL : CINEMETA_URL;
  const isKitsu = metaBase === KITSU_URL;
  const kitsuId = isKitsu ? id.split('kitsu:')[1] ?? null : null;
  if (isKitsu) id = id.replace(/:/g, '%3A');

  const res = await axios.get<MetaResponse>(`${metaBase}/meta/${tvtype}/${id}.json`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const meta = res.data?.meta;
  if (!meta) throw new Error(`[${PROVIDER_NAME}] no metadata for ${pass.id}`);
  if (isKitsu && id.includes('mal') && meta.id) id = meta.id;

  const externalIds = isKitsu ? await getExternalIds(kitsuId, 'kitsu') : null;
  const malId = externalIds?.myanimelist ?? null;
  const anilistId = externalIds?.anilist ?? null;

  const title = String(meta.name ?? '');
  const engTitle = meta.aliases?.[0] ?? title;
  const year = meta.year ?? meta.releaseInfo ?? null;
  // The Kotlin source assigns movieData.imdb_id directly (yielding the string
  // "null" when absent); only adopt it when actually present.
  if (!isKitsu && meta.imdb_id) id = meta.imdb_id;
  if (isKitsu && externalIds?.imdb) id = externalIds.imdb;
  // Kotlin quirk (line ~198): tmdbId survives only via externalIds for kitsu;
  // for non-kitsu entries the result is always null. Replicated as-is.
  const tmdbId = isKitsu ? (externalIds?.themoviedb ?? null) : null;

  const description = meta.awards ? `[${meta.awards}] ${meta.description ?? ''}` : (meta.description ?? undefined);
  const country = meta.country ?? '';
  const genre = meta.genre ?? meta.genres ?? [];
  const isCartoon = genre.some((g) => /animation/i.test(g));
  let isAnime =
    (country.includes('Japan') || country.includes('China')) && isCartoon;
  if (isKitsu) isAnime = true;
  const isBollywood = country.includes('India');
  const isAsian = (country.includes('Korea') || country.includes('China')) && !isAnime;

  if (tvtype === 'movie') {
    const data: LoadLinksData = {
      title,
      id,
      tmdbId,
      tvtype,
      year,
      season: null,
      episode: null,
      firstAired: null,
      isAnime,
      isBollywood,
      isAsian,
      isCartoon,
      imdb_id: null,
      imdbSeason: null,
      imdbEpisode: null,
      isKitsu,
      anilistId,
      malId,
      kitsuId,
    };
    const result: LoadResult = {
      url,
      title: engTitle,
      poster: getPosterUrl(meta.poster),
      data: JSON.stringify(data),
      type: 'Movie',
    };
    if (description) result.description = description;
    return result;
  }

  const episodes: Episode[] = (meta.videos ?? [])
    .filter((ep) => ep.season !== 0)
    .map((ep) => {
      const epData: LoadLinksData = {
        title,
        id,
        tmdbId,
        tvtype,
        year,
        season: ep.season,
        episode: ep.episode,
        firstAired: ep.firstAired ?? ep.released ?? null,
        isAnime,
        isBollywood,
        isAsian,
        isCartoon,
        imdb_id: ep.imdb_id ?? id,
        imdbSeason: ep.imdbSeason ?? externalIds?.thetvdbSeason ?? ep.season,
        imdbEpisode: ep.imdbEpisode ?? ep.episode,
        isKitsu,
        anilistId,
        malId,
        kitsuId,
      };
      const entry: Episode = {
        season: ep.season,
        episode: ep.episode,
        data: JSON.stringify(epData),
      };
      const epName = ep.name ?? ep.title;
      if (epName) entry.name = epName;
      return entry;
    });

  const result: LoadResult = {
    url,
    title: engTitle,
    poster: getPosterUrl(meta.poster),
    data: JSON.stringify({
      title,
      id,
      tmdbId,
      tvtype,
      year,
      season: null,
      episode: null,
      isAnime,
      isBollywood,
      isAsian,
      isCartoon,
      isKitsu,
      anilistId,
      malId,
      kitsuId,
    } as LoadLinksData),
    type: isAnime ? 'Anime' : 'TvSeries',
    episodes,
  };
  if (description) result.description = description;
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

export const cineStreamScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'hi',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
