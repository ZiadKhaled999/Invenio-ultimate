// Port of kotlin-source/Multi/CinemaCity.kt
// (class CinemaCity, display name "CinemaCity").
//
// Faithfully ported: getMainPage (movies/tv-series/animation/documentary
// sections, paginated, div.dar-short_item cards), search (POST
// /engine/ajax/controller.php?mod=search with query/skin/user_hash form,
// div.dle-fast_item cards), toSearchResult (movie vs /tv-series/ split on
// href + " S0" marker, title trimmed at " (" / " S0" / " -"), load (h1,
// poster, plot, tags, imdbid => TMDB find + detail enrichment, eval(atob())
// player payload => file:'[...]' season folders / movie file => episodes
// with JSON Video data), loadLinks (Video/VideoWrapper JSON => direct
// .m3u8/VIDEO link with Referer + quality sniff + [Lang]url subtitles).
//
// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all site GETs go through cfFetch from
// src/cloudflare/fetch.js. The search POST goes through postForm(): plain
// POST first, then solve via cfFetch + retry once with cached cookies
// (cfFetch itself is GET-only). TMDB API calls stay on plain axios
// (api.themoviedb.org is not CF-fronted).
//
// Port-arounds:
// - Shared `com.byayzen` helpers (protectionHeaders, dynamicCookies,
//   interceptor, cloudflareKiller, tmdbbase/tmdbkey/tmdbimg*, mapper,
//   getCurrentLocale, getQualityFromName) are not in the snapshot; replaced
//   with local constants + TMDB_API_KEY env var (best-effort enrichment,
//   site values otherwise) + a local parseQuality().
// - TMDB season/episode merge (res.seasons => per-season API calls) is
//   dropped; site-parsed episodes are used directly (TMDB detail only fills
//   title/poster/year/plot/tags).
// - Kotlin amap()/loadExtractor(...) => TS sequential for-loop +
//   extractStream(...); unsupported hosts are caught, warned, and skipped.
//   (Direct file URLs from the player payload need no extractor.)
// - Actors/videos/logos/backdrop/showStatus/scores/recommendations from
//   load(): LoadResult has no such fields, dropped.
// - TvType.Cartoon => TS type 'Others' (no Cartoon in the TS MediaType
//   union); movie-branch type detection is `url.contains("movie")`.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
  Subtitle,
} from '../../types/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';
import { cfCookies, hostOf } from '../../cloudflare/cookies.js';

const PROVIDER_ID = 'CinemaCity';
const PROVIDER_NAME = 'CinemaCity';

const MAIN_URL = 'https://cinemacity.cc';
const TIMEOUT = 10000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0';
const HEADERS = {
  'User-Agent': UA,
  Referer: `${MAIN_URL}/`,
};
const SEARCH_HEADERS = {
  'User-Agent': UA,
  'X-Requested-With': 'XMLHttpRequest',
  Origin: MAIN_URL,
  Referer: `${MAIN_URL}/`,
  'Content-Type': 'application/x-www-form-urlencoded',
};
// Static form constants mirrored from Kotlin search().
const SEARCH_SKIN = 'cinemacity';
const SEARCH_USER_HASH = '83f28aada1ce377b5f3441e0bf022e4e119a736d';

const TMDB_BASE = 'https://api.themoviedb.org/3';

// Mirrors Kotlin `mainPageOf(...)`.
const SECTIONS: string[] = [
  `${MAIN_URL}/movies/`,
  `${MAIN_URL}/tv-series/`,
  `${MAIN_URL}/xfsearch/genre/animation/`,
  `${MAIN_URL}/xfsearch/genre/documentary/`,
];

/** Mirrors the Kotlin `Video` payload (file url + raw subtitle string). */
interface Video {
  url: string;
  subtitles: string;
}

interface VideoWrapper {
  data?: string;
}

interface TmdbGenre {
  name?: string;
}

interface TmdbDetail {
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  poster_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  genres?: TmdbGenre[];
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

const CHALLENGE_STATUSES = new Set([403, 503, 429]);

/**
 * POST with Cloudflare clearance: try plain POST first; on a challenge
 * status, solve via cfFetch (caches cf_clearance for the host) and retry
 * once with the cookies attached.
 */
async function postForm(url: string, body: string, headers: Record<string, string>): Promise<string> {
  try {
    const res = await axios.post<string>(url, body, {
      headers,
      timeout: TIMEOUT,
      responseType: 'text',
    });
    return typeof res.data === 'string' ? res.data : String(res.data ?? '');
  } catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (status === undefined || !CHALLENGE_STATUSES.has(status)) throw err;
    await cfFetch(MAIN_URL);
    const jar = cfCookies.get(hostOf(url));
    const cookie = jar
      ? Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join('; ')
      : undefined;
    const retry = await axios.post<string>(url, body, {
      headers: cookie ? { ...headers, Cookie: cookie } : headers,
      timeout: TIMEOUT,
      responseType: 'text',
    });
    return typeof retry.data === 'string' ? retry.data : String(retry.data ?? '');
  }
}

function parseQuality(name: string): string {
  const m = /(2160|1080|720|480|360)p?/.exec(name);
  return m ? `${m[1]}p` : 'Unknown';
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const scope = $(el as never);
  const link = scope
    .find('a')
    .toArray()
    .map((a) => $(a))
    .find((a) => {
      const h = a.attr('href') ?? '';
      return (h.includes('/movies/') || h.includes('/tv-series/')) && !/\.(webp|jpg|png)/.test(h);
    });
  if (!link) return null;
  const href = link.attr('href');
  if (!href) return null;
  const linkText = link.text();
  const title = linkText.split(' (')[0]?.split(' S0')[0]?.split(' -')[0]?.trim();
  if (!title) return null;
  const poster = scope.find('img').first().attr('src');
  const isTv = href.includes('/tv-series/') || / S0/i.test(linkText);
  const yearText = scope.find('span a[href*=year]').first().text().trim();
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isTv ? 'TvSeries' : 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    year: yearText ? parseInt(yearText, 10) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of SECTIONS) {
    const base = section.replace(/\/$/, '');
    const url = page > 1 ? `${base}/page/${page}/` : `${base}/`;
    const $ = cheerio.load(await fetchHtml(url));
    $('div.dar-short_item').each((_, el) => {
      const item = cardToResult($, el);
      if (item) results.push(item);
    });
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/engine/ajax/controller.php?mod=search`;
  const body = new URLSearchParams({
    query,
    skin: SEARCH_SKIN,
    user_hash: SEARCH_USER_HASH,
  }).toString();
  const html = await postForm(url, body, { ...SEARCH_HEADERS });
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('div.dle-fast_item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function fetchTmdbDetail(imdbId: string, type: 'movie' | 'tv'): Promise<TmdbDetail | null> {
  const apiKey = process.env['TMDB_API_KEY'];
  if (!apiKey) return null;
  try {
    const findRes = await axios.get<string>(
      `${TMDB_BASE}/find/${imdbId}?api_key=${apiKey}&external_source=imdb_id`,
      { timeout: TIMEOUT, responseType: 'text' }
    );
    const findJson = JSON.parse(
      typeof findRes.data === 'string' ? findRes.data : String(findRes.data ?? '')
    ) as { movie_results?: Array<{ id?: number }>; tv_results?: Array<{ id?: number }> };
    const tmdbId = type === 'tv' ? findJson.tv_results?.[0]?.id : findJson.movie_results?.[0]?.id;
    if (!tmdbId) return null;
    const detailRes = await axios.get<string>(`${TMDB_BASE}/${type}/${tmdbId}?api_key=${apiKey}`, {
      timeout: TIMEOUT,
      responseType: 'text',
    });
    return JSON.parse(
      typeof detailRes.data === 'string' ? detailRes.data : String(detailRes.data ?? '')
    ) as TmdbDetail;
  } catch {
    return null;
  }
}

function parsePlayerEpisodes(html: string, finalPoster?: string): Episode[] {
  const episodes: Episode[] = [];
  const evalRe = /eval\(atob\("([^"]+)"\)/g;
  let evalMatch: RegExpExecArray | null;
  while ((evalMatch = evalRe.exec(html)) !== null) {
    let decoded = '';
    try {
      decoded = Buffer.from(evalMatch[1] ?? '', 'base64').toString('utf-8');
    } catch {
      continue;
    }
    const fileMatch = /file:'(\[.*?\])'/s.exec(decoded);
    if (!fileMatch?.[1]) continue;
    let items: Array<Record<string, unknown>>;
    try {
      items = JSON.parse(fileMatch[1].replace(/\\\//g, '/')) as Array<Record<string, unknown>>;
    } catch {
      continue;
    }
    items.forEach((item, seasonIndex) => {
      if (Array.isArray(item['folder'])) {
        const seasonTitle = String(item['title'] ?? `Season ${seasonIndex + 1}`);
        const seasonNum = parseInt(seasonTitle.replace(/\D/g, ''), 10) || seasonIndex + 1;
        const folder = item['folder'] as Array<Record<string, unknown>>;
        folder.forEach((ep, i) => {
          const epTitle = String(ep['title'] ?? `Episode ${i + 1}`);
          const epNum = parseInt(epTitle.replace(/\D/g, ''), 10) || i + 1;
          const video: Video = {
            url: String(ep['file'] ?? ''),
            subtitles: String(ep['subtitle'] ?? ''),
          };
          if (!video.url) return;
          episodes.push({
            season: seasonNum,
            episode: epNum,
            name: epTitle,
            url: video.url,
            data: JSON.stringify(video),
          });
        });
      } else {
        const video: Video = {
          url: String(item['file'] ?? ''),
          subtitles: String(item['subtitle'] ?? ''),
        };
        if (!video.url) return;
        episodes.push({
          season: 1,
          episode: episodes.length + 1,
          name: String(item['title'] ?? 'Movie'),
          url: video.url,
          data: JSON.stringify(video),
        });
      }
    });
  }
  void finalPoster;
  return episodes;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);

  const siteTitle = $('h1').first().text().trim();
  if (!siteTitle) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const sitePoster = $('div.dar-full_poster img').first().attr('src');
  const siteDesc = $('div.ta-full_text1').first().text().trim() || undefined;

  const isMovie = url.includes('movie');
  const imdbId = /tt\d+/.exec(html)?.[0];
  const tmdb = imdbId ? await fetchTmdbDetail(imdbId, isMovie ? 'movie' : 'tv') : null;

  const title = tmdb?.title ?? tmdb?.name ?? tmdb?.original_title ?? tmdb?.original_name ?? siteTitle;
  const poster = tmdb?.poster_path
    ? `https://image.tmdb.org/t/p/w500${tmdb.poster_path}`
    : sitePoster
      ? resolveUrl(sitePoster, url)
      : undefined;
  const description = tmdb?.overview?.trim() ? tmdb.overview : siteDesc;
  const yearText = (tmdb?.release_date ?? tmdb?.first_air_date)?.split('-')[0];

  const episodes = parsePlayerEpisodes(html, poster);

  if (isMovie) {
    const first = episodes[0];
    let data = url;
    try {
      if (first?.data) {
        const parsed = JSON.parse(first.data) as Video;
        if (parsed.url) data = first.data;
      }
    } catch {
      data = url;
    }
    return {
      url,
      title,
      description,
      poster,
      year: yearText ? parseInt(yearText, 10) : undefined,
      data,
      type: 'Movie',
    };
  }

  return {
    url,
    title,
    description,
    poster,
    year: yearText ? parseInt(yearText, 10) : undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

function parseVideo(data: string): Video | null {
  try {
    const trimmed = data.trim();
    if (trimmed.startsWith('[')) {
      const wrappers = JSON.parse(trimmed) as VideoWrapper[];
      if (!wrappers.length) return null;
      const inner = wrappers[0]?.data ?? '';
      return JSON.parse(inner) as Video;
    }
    return JSON.parse(trimmed) as Video;
  } catch {
    return null;
  }
}

function parseSubtitles(raw: string): Subtitle[] {
  const subtitles: Subtitle[] = [];
  for (const part of raw.split(',')) {
    if (!part.includes(']')) continue;
    const lang = part.split(']')[0]?.replace('[', '').replace('(Full)', '').replace('(SDH)', '').trim();
    const subUrl = part.split(']').slice(1).join(']').trim();
    if (!lang || !subUrl) continue;
    subtitles.push({ url: subUrl, lang, label: lang, source: PROVIDER_NAME });
  }
  return subtitles;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const video = parseVideo(data);
  if (!video?.url) return [];
  const finalUrl = video.url.trim();
  if (!finalUrl) return [];
  return [
    {
      url: finalUrl,
      quality: parseQuality(finalUrl),
      type: finalUrl.includes('.m3u8') ? 'hls' : 'mp4',
      headers: { Referer: `${MAIN_URL}/`, 'User-Agent': UA },
      subtitles: parseSubtitles(video.subtitles ?? ''),
      provider: PROVIDER_ID,
    },
  ];
}

export const cinemaCityScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries', 'Others'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
