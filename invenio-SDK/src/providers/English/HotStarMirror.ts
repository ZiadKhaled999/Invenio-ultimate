// Port of kotlin-source/English/HotStarMirrorProvider.kt (class HotStarMirrorProvider, display name "Hotstar").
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
// Unportable Android-only / out-of-snapshot APIs and how they were worked around:
// - bypass(newUrl): t_hash_t cookie-wall helper from the plugin's shared utils
//   (com.horis.cncverse, not present in this snapshot). Replaced with a best-effort
//   plain-HTTP GET of NEW_URL that harvests t_hash_t from Set-Cookie headers and
//   caches it in memory; requests proceed with ott/hd cookies even when empty.
// - resolveApiUrl(): dynamic newtv API-base discovery helper, not in snapshot.
//   Worked around by trying the known mirror bases (MAIN_URL, then NEW_URL).
// - buildNewTvHeaders("hs", ...): helper not in snapshot. Approximated with plain
//   HTTP headers (UA + Accept: application/json + Referer + empty Usertoken).
// - getVideoInterceptor(): Android OkHttp interceptor API, unportable as such. Its
//   only effect (Cookie: hd=on on .m3u8 requests) is folded into the stream headers.
// - convertRuntimeToMinutes()/Score/actors/tags/year: LoadResult has no fields for
//   them, so they are dropped; only plot -> description is carried over.
// - getMainPage(): ported, but the TS ProviderScraper interface returns a flat
//   MediaResult[] so the Kotlin home-page sections are flattened (titles dropped).
// - Kotlin load() passes its own `url` payload as the `series` query param to
//   episodes.php (upstream quirk); mirrored faithfully here.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';

const MAIN_URL = 'https://net52.cc';
const NEW_URL = 'https://net22.cc';
const OTT = 'hs';
const PROVIDER_NAME = 'Hotstar';
const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 5 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/144.0.7559.132 Safari/537.36 /OS.Gatu v3.0';

const HEADERS: Record<string, string> = {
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

interface HsId {
  id: string;
}

interface HsLoadData {
  title: string;
  id: string;
}

interface HsSearchItem {
  id?: string;
  t?: string;
}

interface HsSearchData {
  searchResult?: HsSearchItem[];
}

interface HsEpisodeItem {
  id: string;
  t?: string;
  ep?: string;
  s?: string;
  time?: string;
}

interface HsSeasonItem {
  id: string;
}

interface HsPostData {
  title?: string;
  desc?: string;
  year?: string;
  cast?: string;
  genre?: string;
  match?: string;
  runtime?: string | number;
  ua?: string;
  episodes?: Array<HsEpisodeItem | null>;
  nextPageShow?: number;
  nextPageSeason?: string;
  season?: HsSeasonItem[];
}

interface HsEpisodesData {
  episodes?: HsEpisodeItem[] | null;
  nextPageShow?: number;
}

interface NewTvPlayerResponse {
  status?: string;
  video_link?: string;
  referer?: string;
}

let cookieValue = '';

function unixTime(): number {
  return Math.floor(Date.now() / 1000);
}

function cookieHeader(): string {
  const parts: string[] = [];
  if (cookieValue) parts.push(`t_hash_t=${cookieValue}`);
  parts.push(`ott=${OTT}`, 'hd=on');
  return parts.join('; ');
}

/** Best-effort stand-in for the plugin's bypass(): harvest t_hash_t via plain HTTP. */
async function ensureCookie(): Promise<void> {
  if (cookieValue) return;
  try {
    const res = await axios.get(NEW_URL, { headers: { 'User-Agent': UA } });
    const setCookies = res.headers['set-cookie'];
    if (Array.isArray(setCookies)) {
      for (const entry of setCookies) {
        const m = entry.match(/^t_hash_t=([^;]+)/);
        if (m) {
          cookieValue = m[1];
          break;
        }
      }
    }
  } catch {
    // Proceed without the cookie; backend calls still carry ott/hd.
  }
}

/** First integer found in a prefixed Kotlin value such as "E12", "S2" or "45m". */
function digits(value: string | undefined): number | undefined {
  const m = value?.match(/\d+/);
  return m ? parseInt(m[0], 10) : undefined;
}

function toEpisode(title: string, ep: HsEpisodeItem): Episode {
  return {
    season: digits(ep.s) ?? 1,
    episode: digits(ep.ep) ?? 1,
    name: ep.t ?? title,
    data: JSON.stringify({ title, id: ep.id } as HsLoadData),
  };
}

function toMediaResult(id: string, name: string): MediaResult {
  return {
    name,
    url: JSON.stringify({ id } as HsId),
    provider: PROVIDER_NAME,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: `https://imgcdn.kim/hs/v/${id}.jpg`,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  await ensureCookie();
  const res = await axios.get<string>(`${MAIN_URL}/mobile/home?app=1`, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/mobile/home?app=1`, Cookie: cookieHeader() },
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);
  const results: MediaResult[] = [];
  $('.tray-container, #top10').each((_, section) => {
    $(section)
      .find('article, .top10-post')
      .each((_, card) => {
        const el = $(card);
        const id = el.find('a').first().attr('data-post') ?? el.attr('data-post') ?? '';
        if (!id) return;
        results.push(toMediaResult(id, ''));
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  await ensureCookie();
  const res = await axios.get<HsSearchData>(`${MAIN_URL}/mobile/search.php`, {
    params: { s: query, t: unixTime() },
    headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/home`, Cookie: cookieHeader() },
  });
  const items = Array.isArray(res.data?.searchResult) ? res.data.searchResult : [];
  const results: MediaResult[] = [];
  for (const item of items) {
    if (!item?.id) continue;
    results.push(toMediaResult(item.id, item.t ?? ''));
  }
  return results;
}

async function getEpisodes(
  title: string,
  eid: string,
  sid: string,
  startPage: number,
): Promise<Episode[]> {
  const episodes: Episode[] = [];
  let pg = startPage;
  for (;;) {
    const res = await axios.get<HsEpisodesData>(`${MAIN_URL}/mobile/episodes.php`, {
      params: { s: sid, series: eid, t: unixTime(), page: pg },
      headers: { ...HEADERS, Referer: `${MAIN_URL}/home`, Cookie: cookieHeader() },
    });
    for (const ep of res.data?.episodes ?? []) {
      if (!ep) continue;
      episodes.push(toEpisode(title, ep));
    }
    if ((res.data?.nextPageShow ?? 0) === 0) break;
    pg++;
    if (pg > startPage + 500) break; // Safety cap; backend normally ends via nextPageShow.
  }
  return episodes;
}

async function load(url: string): Promise<LoadResult> {
  await ensureCookie();
  let id: string;
  try {
    id = (JSON.parse(url) as HsId).id;
  } catch {
    id = url;
  }
  const res = await axios.get<HsPostData>(`${MAIN_URL}/mobile/post.php`, {
    params: { id, t: unixTime() },
    headers: { ...HEADERS, Referer: `${MAIN_URL}/home`, Cookie: cookieHeader() },
  });
  const data = res.data;
  const title = data.title ?? '';
  const episodes: Episode[] = [];
  const first = data.episodes?.[0] ?? null;

  if (!first) {
    episodes.push({
      season: 1,
      episode: 1,
      name: title,
      data: JSON.stringify({ title, id } as HsLoadData),
    });
  } else {
    for (const ep of data.episodes ?? []) {
      if (!ep) continue;
      episodes.push(toEpisode(title, ep));
    }
    if (data.nextPageShow === 1 && data.nextPageSeason) {
      episodes.push(...(await getEpisodes(title, url, data.nextPageSeason, 2)));
    }
    const seasons = data.season ?? [];
    for (const s of seasons.slice(0, Math.max(0, seasons.length - 1))) {
      episodes.push(...(await getEpisodes(title, url, s.id, 1)));
    }
  }

  return {
    url,
    title,
    description: data.desc,
    poster: `https://imgcdn.kim/hs/v/${id}.jpg`,
    data: JSON.stringify({ title, id } as HsLoadData),
    type: first ? 'TvSeries' : 'Movie',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let id: string;
  try {
    id = (JSON.parse(data) as HsLoadData).id;
  } catch {
    id = data;
  }
  // resolveApiUrl() is unavailable; try the known mirror bases in order.
  for (const apiBase of [MAIN_URL, NEW_URL]) {
    try {
      const res = await axios.get<NewTvPlayerResponse>(`${apiBase}/newtv/player.php`, {
        params: { id },
        headers: {
          'User-Agent': UA,
          Accept: 'application/json',
          Referer: `${MAIN_URL}/home`,
          Usertoken: '',
        },
      });
      const body = res.data;
      if (body?.status !== 'ok' || !body.video_link) continue;
      const referer = body.referer && body.referer.length > 0 ? body.referer : apiBase;
      return [
        {
          url: body.video_link,
          quality: 'Auto',
          type: body.video_link.includes('.m3u8') ? 'hls' : 'mp4',
          headers: { 'User-Agent': UA, Referer: referer, Cookie: 'hd=on' },
          subtitles: [],
          provider: PROVIDER_NAME,
        },
      ];
    } catch {
      continue;
    }
  }
  return [];
}

export const hotStarMirrorScraper: ProviderScraper = {
  id: 'HotStarMirrorProvider',
  name: 'Hotstar',
  language: 'en',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
