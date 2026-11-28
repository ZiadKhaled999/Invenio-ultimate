// Port of kotlin-source/Hindi/CineTmdbProvider.kt (class CineTmdbProvider,
// display name "CineTmdb").
//
// Faithfully ported (best-effort): getMainPage (default "Trending" section),
// search (/search/multi, persons skipped), and load() (movie/tv details with
// append_to_response, per-season episode fetch, TMDB logo lookup).
//
// Port-arounds / deliberate deviations:
// - BLOCKER: every TMDB call needs BuildConfig.TMDB_KEY, an Android-only build
//   secret. The port reads it from the TMDB_API_KEY env var and throws an
//   informative error when unset — search/load/getMainPage cannot run without
//   a key.
// - fetchTmdbLogoUrl() is a closed-package helper; ported inline against the
//   public /{type}/{id}/images endpoint using the same key (best-effort).
// - TvType.Torrent has no equivalent in the TS MediaType union, so it is
//   dropped from `types`.
// - loadLinks(): the Kotlin implementation fans out to
//   CineStreamExtractors.invokeAllSources, a source pack that is NOT part of
//   this repo snapshot, and never calls loadExtractor() on a concrete URL — so
//   there is nothing to route through extractStream(). loadLinks() therefore
//   returns [] (with a console.warn).

import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';

const PROVIDER_ID = 'CineTmdbProvider';
const PROVIDER_NAME = 'CineTmdb';

const MAIN_URL = 'https://www.themoviedb.org';
const API_URL = 'https://api.themoviedb.org/3';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

function apiKey(): string {
  const key = process.env['TMDB_API_KEY'] ?? '';
  if (!key) {
    throw new Error(
      `[${PROVIDER_NAME}] missing TMDB API key: set TMDB_API_KEY (Kotlin: BuildConfig.TMDB_KEY)`,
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

function getImageUrl(link: string | undefined | null): string | undefined {
  if (!link) return undefined;
  return link.startsWith('/') ? `https://image.tmdb.org/t/p/w500/${link}` : resolveUrl(link);
}

function getOriImageUrl(link: string | undefined | null): string | undefined {
  if (!link) return undefined;
  return link.startsWith('/') ? `https://image.tmdb.org/t/p/original/${link}` : resolveUrl(link);
}

interface Data {
  id?: number | null;
  type?: string | null;
  aniId?: string | null;
  malId?: number | null;
}

interface LinkData {
  id?: number | null;
  imdbId?: string | null;
  tvdbId?: number | null;
  type?: string | null;
  season?: number | null;
  episode?: number | null;
  epid?: number | null;
  aniId?: string | null;
  animeId?: string | null;
  title?: string | null;
  year?: number | null;
  orgTitle?: string | null;
  isAnime: boolean;
  airedYear?: number | null;
  lastSeason?: number | null;
  epsTitle?: string | null;
  jpTitle?: string | null;
  date?: string | null;
  airedDate?: string | null;
  isAsian: boolean;
  isBollywood: boolean;
  isCartoon?: boolean;
  alttitle?: string | null;
  nametitle?: string | null;
}

interface Media {
  id?: number | null;
  name?: string | null;
  title?: string | null;
  originalTitle?: string | null;
  mediaType?: string | null;
  posterPath?: string | null;
  voteAverage?: number | null;
}

interface Results {
  results?: Media[] | null;
}

interface SeasonEntry {
  id?: number | null;
  name?: string | null;
  seasonNumber?: number | null;
  airDate?: string | null;
}

interface EpisodeEntry {
  id?: number | null;
  name?: string | null;
  overview?: string | null;
  airDate?: string | null;
  stillPath?: string | null;
  voteAverage?: number | null;
  episodeNumber?: number | null;
  seasonNumber?: number | null;
  runtime?: number | null;
}

interface SeasonDetail {
  episodes?: EpisodeEntry[] | null;
}

interface MediaDetail {
  id?: number | null;
  title?: string | null;
  name?: string | null;
  originalTitle?: string | null;
  originalName?: string | null;
  posterPath?: string | null;
  backdropPath?: string | null;
  releaseDate?: string | null;
  firstAirDate?: string | null;
  overview?: string | null;
  runtime?: number | null;
  vote_average?: unknown;
  original_language?: string | null;
  status?: string | null;
  genres?: Array<{ name?: string | null }> | null;
  last_episode_to_air?: { season_number?: number | null } | null;
  seasons?: SeasonEntry[] | null;
  external_ids?: { imdb_id?: string | null; tvdb_id?: number | null } | null;
  alternative_titles?: { results?: Array<{ iso_3166_1?: string | null; title?: string | null }> | null } | null;
  production_countries?: Array<{ name?: string | null }> | null;
}

function toMediaResult(media: Media, fallbackType?: string): MediaResult | null {
  const title = media.title ?? media.name ?? media.originalTitle;
  if (!title || media.id === undefined || media.id === null) return null;
  return {
    name: title,
    url: JSON.stringify({ id: media.id, type: media.mediaType ?? fallbackType } as Data),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: getImageUrl(media.posterPath),
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  // Default section only ("Trending"); the TS contract takes no section arg.
  const key = apiKey();
  const res = await axios.get<Results>(
    `${API_URL}/trending/all/day?api_key=${key}&region=US&without_keywords=190370|13059|226161|195669&page=${page}`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT },
  );
  return (res.data?.results ?? [])
    .map((media) => toMediaResult(media, 'tv'))
    .filter((m): m is MediaResult => m !== null);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  if (!query.trim()) return [];
  const key = apiKey();
  try {
    const res = await axios.get<Results>(
      `${API_URL}/search/multi?api_key=${key}&language=en-US&query=${encodeURIComponent(query.trim())}&page=${page}`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT },
    );
    return (res.data?.results ?? [])
      .filter((media) => media.mediaType !== 'person')
      .map((media) => toMediaResult(media))
      .filter((m): m is MediaResult => m !== null);
  } catch {
    return [];
  }
}

async function fetchTmdbLogoUrl(
  kind: string,
  tmdbId: number,
  key: string,
): Promise<string | undefined> {
  // Inline port of the closed-package fetchTmdbLogoUrl() helper.
  try {
    const res = await axios.get<{ logos?: Array<{ file_path?: string; iso_639_1?: string | null }> }>(
      `${API_URL}/${kind}/${tmdbId}/images?api_key=${key}`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT },
    );
    const logos = res.data?.logos ?? [];
    const pick =
      logos.find((l) => l.iso_639_1 === 'en' && l.file_path) ?? logos.find((l) => l.file_path);
    return pick?.file_path ? getOriImageUrl(pick.file_path) : undefined;
  } catch {
    return undefined;
  }
}

function parseYear(date: string | undefined | null): number | undefined {
  if (!date) return undefined;
  const n = parseInt(date.split('-')[0] ?? '', 10);
  return Number.isNaN(n) ? undefined : n;
}

async function load(url: string): Promise<LoadResult> {
  const data = JSON.parse(url) as Data;
  if (data?.id === undefined || data?.id === null) {
    throw new Error(`[${PROVIDER_NAME}] invalid url: missing id`);
  }
  const key = apiKey();
  const kind = data.type === 'movie' ? 'movie' : 'tv';
  const append =
    'alternative_titles,credits,external_ids,videos,recommendations,content_ratings,release_dates';
  const res = await axios.get<MediaDetail>(`${API_URL}/${kind}/${data.id}?api_key=${key}&append_to_response=${append}`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const detail = res.data;
  const title = detail.title ?? detail.name;
  if (!title) throw new Error(`[${PROVIDER_NAME}] no title for id ${data.id}`);

  const logo =
    detail.id !== undefined && detail.id !== null
      ? await fetchTmdbLogoUrl(kind, detail.id, key)
      : undefined;
  // bgPoster/logo have no LoadResult fields; logo doubles as a poster fallback.
  const poster = getOriImageUrl(detail.posterPath) ?? logo;
  const orgTitle = detail.originalTitle ?? detail.originalName ?? null;
  const releaseDate = detail.releaseDate ?? detail.firstAirDate ?? null;
  const year = parseYear(releaseDate);
  const genres = (detail.genres ?? []).map((g) => g.name).filter((g): g is string => !!g);
  const imdbId = detail.external_ids?.imdb_id ?? null;
  const isCartoon = genres.includes('Animation');
  const lang = detail.original_language ?? '';
  const isAnime = isCartoon && ['zh', 'ja', 'ko'].includes(lang);
  const isAsian = !isAnime && ['zh', 'ko'].includes(lang);
  const isBollywood = (detail.production_countries ?? []).some((c) => c.name === 'India');

  if (kind === 'tv') {
    const episodes: Episode[] = [];
    for (const season of (detail.seasons ?? []).filter((s) => s.seasonNumber !== 0)) {
      if (season.seasonNumber === undefined || season.seasonNumber === null) continue;
      let seasonDetail: SeasonDetail | null = null;
      try {
        const seasonRes = await axios.get<SeasonDetail>(
          `${API_URL}/${data.type}/${data.id}/season/${season.seasonNumber}?api_key=${key}`,
          { headers: { 'User-Agent': UA }, timeout: TIMEOUT },
        );
        seasonDetail = seasonRes.data;
      } catch {
        continue;
      }
      for (const eps of seasonDetail?.episodes ?? []) {
        if (eps.seasonNumber === undefined || eps.seasonNumber === null) continue;
        if (eps.episodeNumber === undefined || eps.episodeNumber === null) continue;
        const epData: LinkData = {
          id: data.id ?? null,
          imdbId,
          tvdbId: detail.external_ids?.tvdb_id ?? null,
          type: data.type ?? null,
          season: eps.seasonNumber,
          episode: eps.episodeNumber,
          epid: eps.id ?? null,
          title,
          year: parseYear(season.airDate) ?? null,
          orgTitle,
          isAnime,
          airedYear: year ?? null,
          lastSeason: detail.last_episode_to_air?.season_number ?? null,
          epsTitle: eps.name ?? null,
          jpTitle:
            detail.alternative_titles?.results?.find((t) => t.iso_3166_1 === 'JP')?.title ?? null,
          date: season.airDate ?? null,
          airedDate: releaseDate,
          isAsian,
          isBollywood,
          isCartoon,
          alttitle: detail.title ?? null,
          nametitle: detail.name ?? null,
        };
        const entry: Episode = {
          season: eps.seasonNumber,
          episode: eps.episodeNumber,
          data: JSON.stringify(epData),
        };
        if (eps.name) entry.name = eps.name;
        episodes.push(entry);
      }
    }
    const result: LoadResult = {
      url,
      title,
      poster,
      data: JSON.stringify({
        id: data.id ?? null,
        type: data.type ?? null,
        title,
        year: year ?? null,
        orgTitle,
        isAnime,
        airedYear: year ?? null,
        isAsian,
        isBollywood,
        isCartoon,
      } as LinkData),
      type: isAnime ? 'Anime' : 'TvSeries',
      episodes,
    };
    if (detail.overview) result.description = detail.overview;
    // bgPoster/logo have no LoadResult fields, so they are dropped.
    return result;
  }

  const movieData: LinkData = {
    id: data.id ?? null,
    imdbId,
    tvdbId: detail.external_ids?.tvdb_id ?? null,
    type: data.type ?? null,
    title,
    year: year ?? null,
    orgTitle,
    isAnime,
    jpTitle: detail.alternative_titles?.results?.find((t) => t.iso_3166_1 === 'JP')?.title ?? null,
    airedDate: releaseDate,
    isAsian,
    isBollywood,
    alttitle: detail.title ?? null,
    nametitle: detail.name ?? null,
  };
  const result: LoadResult = {
    url,
    title,
    poster,
    data: JSON.stringify(movieData),
    type: isAnime ? 'Anime' : 'Movie',
  };
  if (detail.overview) result.description = detail.overview;
  return result;
}

async function loadLinks(
  _data: string,
  _season?: number,
  _episode?: number,
): Promise<StreamResult[]> {
  // The Kotlin loadLinks() delegates to the CineStreamExtractors source pack
  // (invokeAllSources), which is not part of this repo snapshot, and never
  // resolves a concrete host URL — so there is nothing to pass to
  // extractStream(). Best-effort: resolve no streams.
  console.warn(`[${PROVIDER_NAME}] loadLinks needs the CineStreamExtractors source pack; skipping`);
  return [];
}

export const cineTmdbScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'hi',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
