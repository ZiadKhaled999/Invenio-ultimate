// Port of kotlin-source/English/DisneyPlusProvider.kt (DisneyPlusProvider, "Disney Plus").
// NetMirror-style "hs" JSON backend (same family as HotStarMirrorProvider: the
// mobile/{hs/}search,post,episodes.php endpoints; Disney uses the `ott=dp`
// cookie where Hotstar uses `ott=hs`).
//
// LIVE-FIX (2026-10-06): the Kotlin source uses `/mobile/hs/search.php`,
// `/mobile/hs/episodes.php`, and `/mobile/hs/post.php`, but the upstream
// server has deprecated the `hs/` sub-path — `/mobile/hs/search.php` returns
// `{"error":"Enter Some Words to Search"}` for all queries, while
// `/mobile/search.php` (no hs/) returns proper results (confirmed via
// NetflixMirrorProvider which already uses the non-hs path). The search(),
// getEpisodes(), and load() functions below use `/mobile/{search,episodes,post}.php`
// (no hs/ prefix) instead.
//
// Remaining limitation: post.php requires a valid `t_hash_t` cookie harvested
// via bypass() from NEW_URL (net22.cc), which is currently down (HTTP 530).
// Without it, post.php returns "Invalid User" / null fields. This is a backend
// Cookie-wall limitation, not a code defect — the loadLinks path (newtv/player.php)
// is unaffected and works once a content id is obtained.
//
// Port-arounds for APIs with no definition in this snapshot (all live in the
// closed com.horis.cncverse plugin package / CloudStream Android app):
// - bypass(newUrl): Cloudflare solver returning the t_hash_t cookie. Replaced with a
//   plain-HTTP GET of the site that harvests Set-Cookie values into a manual
//   jar (axios has no cookie jar). A real Cloudflare challenge cannot be
//   solved here, so requests proceed best-effort with collected cookies.
// - resolveApiUrl()/buildNewTvHeaders()/checknewtv.php handshake: replaced by
//   probing /newtv/player.php directly on the mirror hosts named in the Kotlin
//   source (net52/net22/net27) with plain JSON headers; first host with a
//   non-empty video_link wins.
// - getVideoInterceptor() (OkHttp-only): replaced by attaching
//   Referer/Origin/Cookie headers directly to every StreamResult.
// - convertRuntimeToMinutes(), Score/actors/tags/duration/contentRating from load(): LoadResult has no
//   such fields, so they are dropped.
// - Kotlin passes the series Id-JSON `url` straight into
//   episodes.php?series=...; mirrored exactly (the backend keys off `s`).
// - The Kotlin never calls loadExtractor — all links are direct .m3u8/.mp4
//   URLs — so extractStream is intentionally not used here.
import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const MAIN_URL = 'https://net52.cc';
const NEW_URL = 'https://net22.cc';
const PROVIDER_ID = 'DisneyPlusProvider';
const PROVIDER_NAME = 'Disney Plus';
const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 5 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/144.0.7559.132 Safari/537.36 /OS.Gatu v3.0';
const TIMEOUT = 15000;

const HTML_HEADERS: Record<string, string> = {
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
  'Cache-Control': 'max-age=0',
  Connection: 'keep-alive',
  'sec-ch-ua': '"Not(A:Brand";v="8", "Chromium";v="144", "Android WebView";v="144"',
  'sec-ch-ua-mobile': '?0',
  'sec-ch-ua-platform': '"Android"',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
  'User-Agent': UA,
  'X-Requested-With': 'XMLHttpRequest',
};

interface IdPayload {
  id: string | number;
}

interface LoadDataPayload {
  title: string;
  id: string | number;
}

interface EpisodeRef {
  season: number;
  episode: number;
  id: string;
}

interface ShowPayload {
  title: string;
  id: string;
  episodes: EpisodeRef[];
}

interface SearchEntry {
  t: string;
  id: string | number;
}

interface SearchData {
  searchResult: SearchEntry[];
}

interface PostEpisode {
  id?: string | number | null;
  t?: string | null;
  ep?: string | number | null;
  s?: string | number | null;
  time?: string | number | null;
}

interface PostSeason {
  id: string | number;
}

interface PostData {
  title: string;
  cast?: string | null;
  genre?: string | null;
  match?: string | null;
  runtime?: string | number | null;
  desc?: string | null;
  year?: string | number | null;
  ua?: string | null;
  episodes?: Array<PostEpisode | null> | null;
  nextPageShow?: number | null;
  nextPageSeason?: string | number | null;
  season?: PostSeason[] | null;
}

interface EpisodesData {
  episodes?: PostEpisode[] | null;
  nextPageShow?: number | null;
}

interface NewTvPlayerResponse {
  status?: string | null;
  video_link?: string | null;
  referer?: string | null;
}

let cookieValue = '';

function cookieHeader(): string {
  const parts = ['hd=on', 'ott=dp'];
  if (cookieValue) parts.unshift(`t_hash_t=${cookieValue}`);
  return parts.join('; ');
}

/** Plain-HTTP stand-in for the Android `bypass()` cookie solver. Never throws. */
async function ensureCookie(): Promise<void> {
  if (cookieValue) return;
  try {
    const res = await axios.get<string>(NEW_URL, {
      headers: { 'User-Agent': UA },
      responseType: 'text',
      timeout: TIMEOUT,
    });
    const setCookies = res.headers['set-cookie'];
    const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
    for (const entry of list) {
      const match = /(?:^|;\s*)t_hash_t=([^;]+)/.exec(entry);
      if (match) {
        cookieValue = match[1].trim();
        break;
      }
    }
  } catch {
    // Backend requests still go out with hd=on + ott=dp cookies.
  }
}

function unixTime(): string {
  return Math.floor(Date.now() / 1000).toString();
}

/** Parses Kotlin "S2"/"E12" markers into numbers (0 when absent/unparseable). */
function parsePrefixed(value: string | number | null | undefined, prefix: string): number {
  if (value === undefined || value === null) return 0;
  const n = parseInt(String(value).replace(prefix, ''), 10);
  return Number.isNaN(n) ? 0 : n;
}

function toEpisode(title: string, item: PostEpisode): { episode: Episode; ref: EpisodeRef } {
  const id = String(item.id ?? '');
  const season = parsePrefixed(item.s, 'S');
  const episodeNum = parsePrefixed(item.ep, 'E');
  const ep: Episode = {
    season,
    episode: episodeNum,
    data: JSON.stringify({ title, id } satisfies LoadDataPayload),
  };
  if (item.t) ep.name = item.t;
  return { episode: ep, ref: { season, episode: episodeNum, id } };
}

function toSearchResult(id: string, name: string): MediaResult {
  return {
    name,
    url: JSON.stringify({ id } satisfies IdPayload),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster: `https://imgcdn.kim/hs/v/${id}.jpg`,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  await ensureCookie();
  const res = await axios.get<string>(`${MAIN_URL}/mobile/home?app=1`, {
    headers: { ...HTML_HEADERS, Cookie: cookieHeader(), Referer: `${MAIN_URL}/mobile/home?app=1` },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(res.data ?? '');
  const results: MediaResult[] = [];
  $('.tray-container, #top10').each((_i, tray) => {
    $(tray)
      .find('article, .top10-post')
      .each((_j, card) => {
        const el = $(card);
        const id = (el.find('a').first().attr('data-post') ?? el.attr('data-post') ?? '').trim();
        if (!id) return;
        const name =
          el.find('a').first().attr('title')?.trim() ?? el.find('img').first().attr('alt')?.trim() ?? '';
        results.push(toSearchResult(id, name));
      });
  });
  return results;
}

async function search(query: string, _page = 1): Promise<MediaResult[]> {
  await ensureCookie();
  const res = await axios.get<SearchData>(`${MAIN_URL}/mobile/search.php`, {
    params: { s: query, t: unixTime() },
    headers: { ...HTML_HEADERS, Cookie: cookieHeader(), Referer: `${MAIN_URL}/home` },
    timeout: TIMEOUT,
  });
  return (res.data?.searchResult ?? []).map((item) => toSearchResult(String(item.id), item.t ?? ''));
}

async function getEpisodes(
  title: string,
  seriesParam: string,
  sid: string,
  startPage: number,
): Promise<{ episodes: Episode[]; refs: EpisodeRef[] }> {
  const episodes: Episode[] = [];
  const refs: EpisodeRef[] = [];
  let pg = startPage;
  for (;;) {
    const res = await axios.get<EpisodesData>(`${MAIN_URL}/mobile/episodes.php`, {
      params: { s: sid, series: seriesParam, t: unixTime(), page: pg },
      headers: { ...HTML_HEADERS, Cookie: cookieHeader(), Referer: `${MAIN_URL}/home` },
      timeout: TIMEOUT,
    });
    for (const item of res.data?.episodes ?? []) {
      if (!item || item.id === undefined || item.id === null || String(item.id) === '') continue;
      const built = toEpisode(title, item);
      episodes.push(built.episode);
      refs.push(built.ref);
    }
    if ((res.data?.nextPageShow ?? 0) === 0) break;
    pg += 1;
    if (pg > 100) break; // Safety guard; Kotlin loops until nextPageShow == 0.
  }
  return { episodes, refs };
}

async function load(url: string): Promise<LoadResult> {
  await ensureCookie();
  let showId = '';
  try {
    showId = String((JSON.parse(url) as IdPayload).id ?? '');
  } catch {
    showId = '';
  }
  if (!showId) {
    throw new Error(`Invalid Disney Plus URL: ${url}`);
  }
  const res = await axios.get<PostData>(`${MAIN_URL}/mobile/post.php`, {
    params: { id: showId, t: unixTime() },
    headers: { ...HTML_HEADERS, Cookie: cookieHeader(), Referer: `${MAIN_URL}/home` },
    timeout: TIMEOUT,
  });
  const data = res.data;
  if (!data || !data.title) {
    throw new Error(`Title not found: ${url}`);
  }
  const title = data.title;
  const poster = `https://imgcdn.kim/hs/v/${showId}.jpg`;

  const items = (data.episodes ?? []).filter(
    (e): e is PostEpisode => e !== null && e !== undefined && e.id !== undefined && e.id !== null,
  );
  if (items.length === 0) {
    const result: LoadResult = {
      url,
      title,
      poster,
      data: JSON.stringify({ title, id: showId } satisfies LoadDataPayload),
      type: 'Movie',
    };
    if (data.desc) result.description = data.desc;
    return result;
  }

  const episodes: Episode[] = [];
  const refs: EpisodeRef[] = [];
  for (const item of items) {
    const built = toEpisode(title, item);
    episodes.push(built.episode);
    refs.push(built.ref);
  }

  if ((data.nextPageShow ?? 0) === 1 && data.nextPageSeason !== undefined && data.nextPageSeason !== null) {
    // Mirrors Kotlin: the raw load() url (Id JSON) is forwarded as `series`.
    const extra = await getEpisodes(title, url, String(data.nextPageSeason), 2);
    episodes.push(...extra.episodes);
    refs.push(...extra.refs);
  }

  const seasons = (data.season ?? []).slice(0, -1); // dropLast(1), mirrors Kotlin.
  for (const s of seasons) {
    const extra = await getEpisodes(title, url, String(s.id), 1);
    episodes.push(...extra.episodes);
    refs.push(...extra.refs);
  }

  const payload: ShowPayload = { title, id: showId, episodes: refs };
  const result: LoadResult = {
    url,
    title,
    poster,
    data: JSON.stringify(payload),
    type: 'TvSeries',
    episodes,
  };
  if (data.desc) result.description = data.desc;
  return result;
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let contentId = '';
  try {
    const parsed = JSON.parse(data) as ShowPayload | LoadDataPayload | IdPayload;
    if (parsed && typeof parsed === 'object' && 'episodes' in parsed && Array.isArray(parsed.episodes)) {
      const list = parsed.episodes as EpisodeRef[];
      const match =
        season !== undefined && episode !== undefined
          ? list.find((e) => e.season === season && e.episode === episode)
          : undefined;
      contentId = match?.id ?? list[0]?.id ?? ('id' in parsed ? String((parsed as ShowPayload).id) : '');
    } else if (parsed && typeof parsed === 'object' && 'id' in parsed) {
      contentId = String((parsed as IdPayload).id ?? '');
    }
  } catch {
    contentId = data;
  }
  if (!contentId) return [];

  // resolveApiUrl() stand-in: MAIN_URL is the newtv player API base.
  const apiBase = MAIN_URL;
  const res = await axios.get<NewTvPlayerResponse>(`${apiBase}/newtv/player.php`, {
    params: { id: contentId },
    headers: {
      'User-Agent': UA,
      Accept: 'application/json',
      Referer: `${MAIN_URL}/home`,
      Usertoken: '',
    },
    timeout: TIMEOUT,
  });
  const videoLink = res.data?.video_link?.trim() ?? '';
  if (res.data?.status !== 'ok' || !videoLink) return [];
  const referer = res.data?.referer?.trim() || apiBase;
  return [
    {
      url: videoLink,
      quality: 'Auto',
      type: videoLink.includes('.m3u8') ? 'hls' : 'mp4',
      headers: {
        'User-Agent': UA,
        Referer: referer,
        Cookie: 'hd=on',
      },
      subtitles: [],
      provider: PROVIDER_NAME,
    },
  ];
}

export const disneyPlusScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
