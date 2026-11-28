// Port of kotlin-source/Multi/Movix.kt
// (class Movix, display name "Movix").
//
// Faithfully ported: TMDB-backed getMainPage (default "Nouveaux Films"
// section), search (/search/multi, persons skipped), load (movie/tv details
// with append_to_response, JP+animation-16 anime detection, per-season
// episode fetch, episode data "tv/<id>-<season>-<episode>"), loadLinks
// (endpoint fan-out: Movix/MovixTmdb/IMDB + FStream/Wiflix/J1F/Cpasmal/
// Purstream/SwiftFlow/KissKh/Frembed + Drama for series, live-tv data shape
// passthrough).
//
// Port-arounds / blockers:
// - CANDIDATE-BLOCKED (dynamic domain): Kotlin resolves mainUrl at runtime
//   via MovixHelper.updatemainurl(), which is NOT in this repo snapshot, and
//   no static fallback appears in the file. MAIN_URL defaults to the
//   MOVIX_URL env var with an RFC-2606 placeholder fallback; the api.*
//   backend and every loadLinks endpoint derive from it, so plain requests
//   fail until a real domain is configured.
// - CANDIDATE-BLOCKED (TMDB key): tmdbbase/tmdbkey/tmdblang are package-level
//   vals outside the snapshot. The port uses the public TMDB API
//   (https://api.themoviedb.org/3, language fr-FR) with the TMDB_API_KEY env
//   var and throws an informative error when unset — search/load/getMainPage
//   cannot run without a key.
// - MovixSettings (main-page categories) is not in the snapshot, so
//   getMainPage always uses the Kotlin empty-settings fallback
//   "movie/now_playing" -> "Nouveaux Films".
// - MovixLive (getMainPageLive/loadLive/loadLiveLinks) is not in the
//   snapshot: livetv/catalog/* main-page sections and /live/* load/loadLinks
//   return [] (with console.warn) instead of live streams.
// - MovixLinks.* parsers (parsepurstream/parsetmdb/parsewiflix/parsedrama/
//   parselinks/parsecpasmal/parseimdb/parsefstream/parsefrembed/parseJ1F/
//   parseswiftflow/isvalidresponse/processlinks/videolinks) and the anime
//   packs (MovixAnimeExtractor.fetchAnimeLinks, AnimeSama.fetchAnimeSamaLinks)
//   are closed-package code outside the snapshot. Each endpoint response is
//   instead scanned generically: inline .m3u8/.mp4 URLs resolve directly,
//   other http(s) URLs route best-effort through extractStream() with warn +
//   skip on UnsupportedHostError.
// - Kotlin amap/async fan-out => TS sequential for-loop with per-endpoint
//   try/catch (a single dead endpoint never aborts the rest).
// - Score/actors/trailer/tags/recommendations/showStatus from load(): the TS
//   LoadResult has no such fields, dropped. TvType.Live maps to 'Live'.

import axios from 'axios';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Movix';
const PROVIDER_NAME = 'Movix';

const FALLBACK_MAIN_URL = 'https://movix.invalid';
const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_LANG = 'fr-FR';
const IMG500 = 'https://image.tmdb.org/t/p/w500';
const TIMEOUT = 10000;
const LINK_TIMEOUT = 15000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:154.0) Gecko/20100101 Firefox/154.0';

function mainUrl(): string {
  const configured = (process.env['MOVIX_URL'] ?? '').trim().replace(/\/$/, '');
  return configured || FALLBACK_MAIN_URL;
}

function apiBase(): string {
  const domain = mainUrl()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/$/, '');
  return `https://api.${domain}/api`;
}

function apiHeaders(): Record<string, string> {
  const base = mainUrl().replace(/\/$/, '');
  return { 'User-Agent': UA, Origin: base, Referer: `${base}/` };
}

function tmdbKey(): string {
  const key = process.env['TMDB_API_KEY'] ?? '';
  if (!key) {
    throw new Error(`[${PROVIDER_ID}] missing TMDB API key: set TMDB_API_KEY (Kotlin: tmdbkey)`);
  }
  return key;
}

interface TmdbResult {
  id?: number | null;
  title?: string | null;
  name?: string | null;
  original_title?: string | null;
  original_name?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number | null;
  media_type?: string | null;
}

interface TmdbMainResponse {
  results?: TmdbResult[] | null;
  total_pages?: number | null;
}

interface TmdbGenre {
  id?: number | null;
  name?: string | null;
}

interface TmdbSeason {
  season_number?: number | null;
}

interface TmdbSeasonEpisode {
  episode_number?: number | null;
  name?: string | null;
  overview?: string | null;
  still_path?: string | null;
  air_date?: string | null;
}

interface TmdbDetailResponse {
  title?: string | null;
  name?: string | null;
  original_title?: string | null;
  original_name?: string | null;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  imdb_id?: string | null;
  origin_country?: string[] | null;
  genres?: TmdbGenre[] | null;
  seasons?: TmdbSeason[] | null;
}

interface TmdbSeasonDetail {
  episodes?: TmdbSeasonEpisode[] | null;
}

function titleOf(r: TmdbResult | TmdbDetailResponse): string | null {
  return r.title ?? r.name ?? r.original_title ?? r.original_name ?? null;
}

function posterOf(path: string | null | undefined, size: string = IMG500): string | undefined {
  return path ? `${size}${path}` : undefined;
}

function toSearchResult(item: TmdbResult, type: string): MediaResult | null {
  const title = titleOf(item);
  if (!title || item.id === null || item.id === undefined) return null;
  const poster = item.poster_path ?? item.backdrop_path;
  return {
    name: title,
    url: `${type}/${item.id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: type === 'movie' ? 'Movie' : 'TvSeries',
    poster: posterOf(poster),
  };
}

async function tmdbGet<T>(url: string): Promise<T> {
  const res = await axios.get<T>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return res.data;
}

// Mirrors the Kotlin empty-settings fallback; MovixSettings is out of snapshot.
async function getMainPage(page = 1): Promise<MediaResult[]> {
  const d = 'movie/now_playing';
  const key = tmdbKey();
  if (d.startsWith('livetv/catalog/')) {
    console.warn(`[${PROVIDER_ID}] MovixLive is outside the snapshot; live section skipped`);
    return [];
  }
  const t = d.includes('movie') ? 'movie' : 'tv';
  const url = `${TMDB_BASE}/${d}?api_key=${key}&language=${TMDB_LANG}&page=${page}`;
  const res = await tmdbGet<TmdbMainResponse>(url);
  const out: MediaResult[] = [];
  for (const item of res.results ?? []) {
    const r = toSearchResult(item, t);
    if (r) out.push(r);
  }
  return out;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const key = tmdbKey();
  const url = `${TMDB_BASE}/search/multi?api_key=${key}&query=${encodeURIComponent(query)}&language=${TMDB_LANG}&page=${page}`;
  const res = await tmdbGet<TmdbMainResponse>(url);
  const out: MediaResult[] = [];
  for (const item of res.results ?? []) {
    const type = item.media_type;
    if (!type || type === 'person') continue;
    const r = toSearchResult(item, type);
    if (r) out.push(r);
  }
  return out;
}

function isAnimeDetail(res: TmdbDetailResponse): boolean {
  return res.origin_country?.includes('JP') === true && res.genres?.some((g) => g.id === 16) === true;
}

async function load(url: string): Promise<LoadResult> {
  if (url.includes('/live/') || url.startsWith('live/')) {
    throw new Error(`[${PROVIDER_ID}] live load needs MovixLive.loadLive, which is outside the snapshot`);
  }
  const key = tmdbKey();
  const id = url.split('/').pop() ?? '';
  if (!id) throw new Error(`[${PROVIDER_ID}] cannot parse id from ${url}`);
  const type = url.includes('movie') ? 'movie' : 'tv';
  const currentLang = TMDB_LANG.split('-')[0] ?? 'fr';
  const detailUrl =
    `${TMDB_BASE}/${type}/${id}?api_key=${key}&language=${TMDB_LANG}` +
    `&append_to_response=credits,recommendations,videos,images` +
    `&include_image_language=${currentLang},en,null`;
  const res = await tmdbGet<TmdbDetailResponse>(detailUrl);
  const title = titleOf(res);
  if (!title) throw new Error(`[${PROVIDER_ID}] no title for ${url}`);
  const poster = posterOf(res.poster_path);
  const yearText = (res.release_date ?? res.first_air_date)?.split('-')[0];
  const year = yearText ? parseInt(yearText, 10) : undefined;
  const anime = isAnimeDetail(res);

  if (type === 'movie') {
    return {
      url,
      title,
      description: res.overview ?? undefined,
      poster,
      year: Number.isNaN(year) ? undefined : year,
      data: url,
      type: anime ? 'Anime' : 'Movie',
    };
  }

  const episodes: Episode[] = [];
  for (const s of res.seasons ?? []) {
    const sn = s.season_number ?? 0;
    if (sn <= 0) continue;
    try {
      const season = await tmdbGet<TmdbSeasonDetail>(
        `${TMDB_BASE}/tv/${id}/season/${sn}?api_key=${key}&language=${TMDB_LANG}`
      );
      for (const e of season.episodes ?? []) {
        if (e.episode_number === null || e.episode_number === undefined) continue;
        episodes.push({
          season: sn,
          episode: e.episode_number,
          name: e.name ?? `Episode ${e.episode_number}`,
          url: `${type}/${id}-${sn}-${e.episode_number}`,
          data: `${type}/${id}-${sn}-${e.episode_number}`,
        });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] failed to fetch season ${sn} for tv/${id}, skipping`);
    }
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return {
    url,
    title,
    description: res.overview ?? undefined,
    poster,
    year: Number.isNaN(year) ? undefined : year,
    data: url,
    type: anime ? 'Anime' : 'TvSeries',
    episodes,
  };
}

function sniffQuality(url: string): string {
  const q = /(1080|720|480|360)p/i.exec(url)?.[1];
  if (q) return `${q.toLowerCase()}p`;
  return /\.m3u8(\?|#|$)/i.test(url) ? 'Auto' : 'HD';
}

function collectUrls(payload: unknown, into: string[]): void {
  if (typeof payload === 'string') {
    const s = payload.trim();
    if (/^https?:\/\//i.test(s)) into.push(s);
    return;
  }
  if (Array.isArray(payload)) {
    for (const v of payload) collectUrls(v, into);
    return;
  }
  if (payload && typeof payload === 'object') {
    for (const v of Object.values(payload as Record<string, unknown>)) collectUrls(v, into);
  }
}

function extractRawUrls(text: string): string[] {
  const found: string[] = [];
  try {
    collectUrls(JSON.parse(text) as unknown, found);
  } catch {
    // Not JSON — fall through to regex scan below.
  }
  const re = /https?:\/\/[^\s"'<>\\]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) found.push(m[0].replace(/[.,;!?)]+$/, ''));
  return [...new Set(found)];
}

function isValidResponse(text: string): boolean {
  // Best-effort stand-in for the closed MovixLinks.isvalidresponse: the
  // endpoint answered with something that actually contains links.
  return text.trim().length > 0 && /https?:\/\//i.test(text);
}

async function fetchEndpointText(targetUrl: string): Promise<string | null> {
  try {
    const res = await axios.get<string>(targetUrl, {
      headers: apiHeaders(),
      timeout: LINK_TIMEOUT,
      responseType: 'text',
      maxRedirects: 5,
    });
    return typeof res.data === 'string' ? res.data : String(res.data ?? '');
  } catch (e) {
    console.warn(`[${PROVIDER_ID}] endpoint failed, skipping: ${targetUrl}`);
    return null;
  }
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  if (data.includes('/live/') || data.startsWith('live/')) {
    console.warn(`[${PROVIDER_ID}] MovixLive.loadLiveLinks is outside the snapshot; no live links`);
    return [];
  }
  const base = apiBase();
  const headers = apiHeaders();
  const referer = `${mainUrl().replace(/\/$/, '')}/`;

  const parts = data.split('-');
  const rawpath = parts[0] ?? data;
  const id = rawpath.substring(rawpath.lastIndexOf('/') + 1);
  const type = rawpath.includes('movie') ? 'movie' : 'tv';
  const sn = parts[1] ?? (season !== undefined ? String(season) : undefined);
  const ep = parts[2] ?? (episode !== undefined ? String(episode) : undefined);
  const query = type === 'tv' && sn !== undefined && ep !== undefined ? `?season=${sn}&episode=${ep}` : '';

  let imdbId = id;
  try {
    const detail = await tmdbGet<TmdbDetailResponse>(`${TMDB_BASE}/${type}/${id}?api_key=${tmdbKey()}`);
    if (detail.imdb_id) imdbId = detail.imdb_id;
  } catch {
    // Keep numeric TMDB id; mirrors Kotlin falling back to `id`.
  }

  const movieRequests: Array<[string, string]> =
    type === 'movie'
      ? [
          ['FStream', `${base}/fstream/${type}/${id}`],
          ['Wiflix', `${base}/wiflix/${type}/${id}`],
          ['J1F', `${base}/j1f/${type}/${id}`],
          ['Cpasmal', `${base}/cpasmal/${type}/${id}`],
          ['Purstream', `${base}/purstream/movie/${id}/stream`],
          ['SwiftFlow', `${base}/swiftflow/movie/${id}`],
          ['KissKh', `${base}/kisskh/${type}/${id}`],
          ['Frembed', `https://frembed.surf/api/public/v1/movies/${id}`],
        ]
      : [
          ['FStream', `${base}/fstream/${type}/${id}/season/${sn}?episode=${ep}`],
          ['Wiflix', `${base}/wiflix/${type}/${id}/${sn}?episode=${ep}`],
          ['Cpasmal', `${base}/cpasmal/${type}/${id}/${sn}/${ep}`],
          ['Purstream', `${base}/purstream/tv/${id}/stream?season=${sn}&episode=${ep}`],
          ['SwiftFlow', `${base}/swiftflow/tv/${id}/season/${sn}?episode=${ep}`],
          ['J1F', `${base}/j1f/${type}/${id}/season/${sn}?episode=${ep}`],
          ['KissKh', `${base}/kisskh/${type}/${id}${query}`],
          ['Frembed', `https://frembed.surf/api/public/v1/tv/${id}?sa=${sn}&epi=${ep}`],
        ];

  const targets: Array<[string, string]> = [
    ['Movix', `${base}/links/${type}/${id}${query}`],
    ['MovixTmdb', `${base}/tmdb/${type}/${id}${query}`],
    ['IMDB', `${base}/imdb/${type}/${imdbId}`],
    ...movieRequests,
    ...(type === 'tv' ? [['Drama', `${base}/drama/${type}/${id}${query}`] as [string, string]] : []),
  ];

  // NOTE: MovixLinks.videolinks(), MovixAnimeExtractor.fetchAnimeLinks() and
  // AnimeSama.fetchAnimeSamaLinks() are closed-package code outside the
  // snapshot and are skipped here.

  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  for (const target of targets) {
    const targetUrl = target[1];
    const text = await fetchEndpointText(targetUrl);
    if (!text || !isValidResponse(text)) continue;
    for (const link of extractRawUrls(text)) {
      if (seen.has(link)) continue;
      seen.add(link);
      if (/\.(m3u8|mp4)(\?|#|$)/i.test(link)) {
        const isHls = /\.m3u8(\?|#|$)/i.test(link);
        streams.push({
          url: link,
          quality: sniffQuality(link),
          type: isHls ? 'hls' : 'mp4',
          headers: { ...headers, Referer: referer },
          subtitles: [],
          provider: PROVIDER_ID,
        });
        continue;
      }
      try {
        const extracted = await extractStream(link, referer);
        for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${link}`);
      }
    }
  }
  return streams;
}

export const movixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'fr',
  types: ['Movie', 'TvSeries', 'Anime', 'Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
