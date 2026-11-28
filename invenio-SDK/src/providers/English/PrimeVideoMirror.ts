// Port of kotlin-source/English/PrimeVideoMirrorProvider.kt (class PrimeVideoMirrorProvider).
//
// Faithfully ports search/load/getMainPage/loadLinks over plain HTTP (axios + cheerio).
//
// Unportable Android-only APIs (ported around, best-effort):
// - bypass(url): the Kotlin helper resolves a Cloudflare/WebView `t_hash_t` cookie
//   (Android WebView challenge + `Context`). Here it is a plain GET that scrapes
//   `t_hash_t` out of `Set-Cookie` and falls back to an empty value on failure.
// - resolveApiUrl() / buildNewTvHeaders(): plugin-local helpers whose source is not
//   in kotlin-source (they back the `newtv/player.php` flow via mobiledetect.* /
//   checknewtv.php token discovery). resolveApiUrl() returns NEW_URL directly and
//   buildNewTvHeaders() sends a best-effort JSON/XHR header set incl. `Usertoken`.
// - getVideoInterceptor(): OkHttp interceptor that adds `Cookie: hd=on` to .m3u8
//   requests. Folded directly into the StreamResult headers instead.
// - Score/duration/tags/actors/contentRating from load(): LoadResult has no fields
//   for these, so they are dropped (title/description/poster/year are kept where
//   representable; year is parsed but LoadResult has no year field either, so it is
//   dropped as well).
// - Poster `Referer` headers: MediaResult/LoadResult carry no per-poster headers,
//   so `posterHeaders` from the Kotlin is dropped.
// - Episode posterUrl/runTime: TS Episode has no such fields, so they are dropped;
//   each Episode keeps `data` (LoadData JSON) exactly as the Kotlin data flow does.
// - Pagination quirk: Kotlin passes the raw load-url JSON string as the `series`
//   query param of episodes.php. This port passes the parsed content id instead
//   (functionally equivalent or strictly more correct server-side).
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
const ID = 'PrimeVideoMirrorProvider';
const DISPLAY_NAME = 'Prime Video';

const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 5 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/144.0.7559.132 Safari/537.36 /OS.Gatu v3.0';

const BASE_HEADERS: Record<string, string> = {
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

let cookieValue = '';

/** Plain-HTTP stand-in for the Android WebView Cloudflare bypass. */
async function bypass(base: string): Promise<string> {
  try {
    const res = await axios.get(base, {
      headers: { ...BASE_HEADERS, Referer: base + '/home' },
      maxRedirects: 5,
      validateStatus: (s) => s < 500,
    });
    const setCookies = res.headers['set-cookie'] ?? [];
    for (const c of setCookies) {
      const m = /t_hash_t=([^;]+)/.exec(c);
      if (m) return m[1];
    }
  } catch {
    // No cookie wall bypass possible here; callers proceed without it.
  }
  return '';
}

async function ensureCookie(): Promise<void> {
  if (!cookieValue) cookieValue = await bypass(NEW_URL);
}

function cookieHeader(): string {
  const parts = ['ott=pv', 'hd=on'];
  if (cookieValue) parts.unshift(`t_hash_t=${cookieValue}`);
  return parts.join('; ');
}

function unixTime(): number {
  return Math.floor(Date.now() / 1000);
}

/** Best-effort stand-in: the Kotlin helper discovers this dynamically. */
function resolveApiUrl(): string {
  return NEW_URL;
}

/** Best-effort stand-in: exact Kotlin header builder source is unavailable. */
function buildNewTvHeaders(ott: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
    'User-Agent': UA,
    Referer: MAIN_URL + '/home',
    'X-Requested-With': 'XMLHttpRequest',
    'X-Ott': ott,
    ...extra,
  };
}

function parsePrefixed(value: string | undefined, prefix: string): number | undefined {
  if (!value) return undefined;
  const n = parseInt(value.replace(prefix, ''), 10);
  return Number.isNaN(n) ? undefined : n;
}

// --- Backend payload shapes (inferred from usage; entities source unavailable) ---

interface SearchItem {
  id: string;
  t: string;
}

interface SearchData {
  searchResult: SearchItem[];
}

interface PostEpisode {
  id: string;
  t: string;
  ep: string;
  s: string;
  time: string;
}

interface SeasonRef {
  id: string;
}

interface PostData {
  title: string;
  desc?: string;
  cast?: string;
  genre?: string;
  match?: string;
  runtime?: string | number;
  year?: string | number;
  ua?: string;
  episodes: Array<PostEpisode | null>;
  nextPageShow?: number;
  nextPageSeason?: string;
  season?: Array<SeasonRef | null> | null;
}

interface EpisodesData {
  episodes?: PostEpisode[] | null;
  nextPageShow?: number;
}

interface NewTvPlayerResponse {
  status?: string;
  video_link?: string;
  referer?: string;
}

interface IdPayload {
  id: string;
}

interface LoadDataPayload {
  title: string;
  id: string;
}

interface EpisodeRef {
  s: number;
  e: number;
  id: string;
}

interface LoadStatePayload {
  title: string;
  id: string;
  episodes: EpisodeRef[];
}

function toEpisode(title: string, ep: PostEpisode, fallbackEpisode: number): Episode {
  const payload: LoadDataPayload = { title, id: ep.id };
  return {
    season: parsePrefixed(ep.s, 'S') ?? 1,
    episode: parsePrefixed(ep.ep, 'E') ?? fallbackEpisode,
    name: ep.t || title,
    data: JSON.stringify(payload),
  };
}

function toMediaResult(id: string, name: string): MediaResult {
  return {
    name,
    url: JSON.stringify({ id } satisfies IdPayload),
    provider: ID,
    providerName: DISPLAY_NAME,
    type: 'TvSeries',
    poster: `https://imgcdn.kim/pv/341/${id}.jpg`,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  await ensureCookie();
  const url = MAIN_URL + '/mobile/home?app=1';
  const res = await axios.get<string>(url, {
    headers: { ...BASE_HEADERS, Referer: url, Cookie: cookieHeader() },
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);
  const out: MediaResult[] = [];
  $('.tray-container, #top10').each((_i, section) => {
    $(section)
      .find('article, .top10-post')
      .each((_j, card) => {
        const c = $(card);
        const id = c.find('a').attr('data-post') ?? c.attr('data-post') ?? '';
        if (!id.trim()) return;
        out.push(toMediaResult(id, id));
      });
  });
  return out;
}

async function search(query: string, _page = 1): Promise<MediaResult[]> {
  void _page;
  await ensureCookie();
  const res = await axios.get<SearchData>(MAIN_URL + '/mobile/pv/search.php', {
    params: { s: query, t: unixTime() },
    headers: { 'User-Agent': UA, Referer: MAIN_URL + '/home', Cookie: cookieHeader() },
  });
  return (res.data?.searchResult ?? []).map((it) => toMediaResult(it.id, it.t));
}

async function getEpisodes(seriesId: string, sid: string, page: number): Promise<PostEpisode[]> {
  const out: PostEpisode[] = [];
  let pg = page;
  for (;;) {
    const res = await axios.get<EpisodesData>(MAIN_URL + '/mobile/pv/episodes.php', {
      params: { s: sid, series: seriesId, t: unixTime(), page: pg },
      headers: { ...BASE_HEADERS, Referer: MAIN_URL + '/home', Cookie: cookieHeader() },
    });
    for (const ep of res.data?.episodes ?? []) out.push(ep);
    if ((res.data?.nextPageShow ?? 0) === 0) break;
    pg++;
  }
  return out;
}

async function load(url: string): Promise<LoadResult> {
  await ensureCookie();
  const { id } = JSON.parse(url) as IdPayload;
  const res = await axios.get<PostData>(MAIN_URL + '/mobile/pv/post.php', {
    params: { id, t: unixTime() },
    headers: { ...BASE_HEADERS, Referer: MAIN_URL + '/home', Cookie: cookieHeader() },
  });
  const data = res.data;
  const title = data.title;
  const rawEps = data.episodes ?? [];
  const isMovie = rawEps.length === 0 || rawEps[0] == null;

  const episodes: Episode[] = [];
  const refs: EpisodeRef[] = [];
  if (isMovie) {
    const payload: LoadDataPayload = { title, id };
    episodes.push({ season: 1, episode: 1, name: title, data: JSON.stringify(payload) });
    refs.push({ s: 1, e: 1, id });
  } else {
    let n = 0;
    for (const ep of rawEps) {
      if (!ep) continue;
      n++;
      episodes.push(toEpisode(title, ep, n));
      refs.push({
        s: parsePrefixed(ep.s, 'S') ?? 1,
        e: parsePrefixed(ep.ep, 'E') ?? n,
        id: ep.id,
      });
    }
    if ((data.nextPageShow ?? 0) === 1 && data.nextPageSeason) {
      for (const ep of await getEpisodes(id, data.nextPageSeason, 2)) {
        n++;
        episodes.push(toEpisode(title, ep, n));
        refs.push({
          s: parsePrefixed(ep.s, 'S') ?? 1,
          e: parsePrefixed(ep.ep, 'E') ?? n,
          id: ep.id,
        });
      }
    }
    for (const sref of (data.season ?? []).slice(0, -1)) {
      if (!sref) continue;
      for (const ep of await getEpisodes(id, sref.id, 1)) {
        n++;
        episodes.push(toEpisode(title, ep, n));
        refs.push({
          s: parsePrefixed(ep.s, 'S') ?? 1,
          e: parsePrefixed(ep.ep, 'E') ?? n,
          id: ep.id,
        });
      }
    }
  }

  const state: LoadStatePayload = { title, id, episodes: refs };
  return {
    url,
    title,
    description: data.desc,
    poster: `https://imgcdn.kim/pv/v/${id}.jpg`,
    data: JSON.stringify(state),
    type: isMovie ? 'Movie' : 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let state: LoadStatePayload;
  try {
    const parsed = JSON.parse(data) as LoadStatePayload | LoadDataPayload;
    if ('episodes' in parsed && Array.isArray(parsed.episodes)) {
      state = parsed;
    } else {
      const single = parsed as LoadDataPayload;
      state = { title: single.title, id: single.id, episodes: [{ s: 1, e: 1, id: single.id }] };
    }
  } catch {
    return [];
  }

  let ref = state.episodes[0];
  if (season !== undefined && episode !== undefined) {
    ref = state.episodes.find((r) => r.s === season && r.e === episode) ?? ref;
  }
  if (!ref) return [];

  const apiBase = resolveApiUrl();
  let player: NewTvPlayerResponse;
  try {
    const res = await axios.get<NewTvPlayerResponse>(apiBase + '/newtv/player.php', {
      params: { id: ref.id },
      headers: buildNewTvHeaders('pv', { Usertoken: '' }),
    });
    player = res.data;
  } catch {
    return [];
  }
  if (player.status !== 'ok' || !player.video_link) return [];

  const referer = player.referer ?? apiBase;
  return [
    {
      url: player.video_link,
      quality: 'Auto',
      type: player.video_link.includes('.m3u8') ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA, Referer: referer, Cookie: 'hd=on' },
      subtitles: [],
      provider: ID,
    },
  ];
}

export const primeVideoMirrorScraper: ProviderScraper = {
  id: ID,
  name: DISPLAY_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
