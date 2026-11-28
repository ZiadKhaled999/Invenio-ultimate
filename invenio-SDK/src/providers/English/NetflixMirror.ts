// Port of kotlin-source/English/NetflixMirrorProvider.kt
// (class NetflixMirrorProvider, display name "Netflix").
//
// Faithfully ported: getMainPage (via cheerio), search, load (+ paginated
// getEpisodes), and the three loadLinks flows in order — NewTV player API
// (primary), native play.php -> playlist.php, and the net27 TMDB-embed
// fallback — including request shapes/headers the backend needs.
//
// Port-arounds for APIs with no definition in this snapshot (all live in the
// closed com.horis.cncverse plugin package / CloudStream Android app):
// - bypass(): Cloudflare helper returning the t_hash_t cookie. Replaced with a
//   plain-HTTP GET of the site that harvests Set-Cookie values into a manual
//   jar (axios has no cookie jar). A real Cloudflare challenge cannot be
//   solved here, so requests proceed best-effort with collected cookies.
// - resolveApiUrl()/buildNewTvHeaders()/checknewtv.php handshake: replaced by
//   probing /newtv/player.php directly on the mirror hosts named in the Kotlin
//   source (net52/net77/net22/net27) with plain JSON headers; first host with a
//   non-empty video_link wins.
// - NetmirrorThrottler.throttle(): replaced with a small in-process
//   min-interval throttle applied on the same loadLinks request paths.
// - resolveTmdbId(): needs a TMDB key held inside the Kotlin app; the port
//   uses post.php's tmdb_id only, so the net27 fallback is skipped when the
//   backend supplies none.
// - getVideoInterceptor() (OkHttp-only): replaced by attaching
//   Referer/Origin/Cookie headers directly to every StreamResult.
// - Score/actors/tags/duration/contentRating from load(): LoadResult has no
//   such fields, so they are dropped.
// - Kotlin passes the series Id-JSON `url` straight into
//   episodes.php?series=...; mirrored exactly (the backend keys off `s`).
// - The Kotlin never calls loadExtractor — all links are direct .m3u8/.mp4
//   URLs — so extractStream is intentionally not used here.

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

const PROVIDER_ID = 'NetflixMirrorProvider';
const PROVIDER_NAME = 'Netflix';

const MAIN_URL = 'https://net52.cc';
const NEW_URL = 'https://net52.cc';
const PLAY_URL = 'https://net77.cc/play.php';
const PLAYLIST_BASE_URL = 'https://net52.cc/playlist.php';
const NATIVE_REFERER = 'https://net77.cc/home';
const NATIVE_ORIGIN = 'https://net77.cc';
const NET27_URL = 'https://net27.cc';
const NET27_REFERER = 'https://videodownloader.site/';

const UA =
  'Mozilla/5.0 (Linux; Android 13; Pixel 5 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/144.0.7559.132 Safari/537.36 /OS.Gatu v3.0';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';

const BROWSER_HEADERS: Record<string, string> = {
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

const REQUEST_TIMEOUT_MS = 15000;
// Stand-in for NetmirrorThrottler.throttle(); the Kotlin interval is unknown.
const MIN_REQUEST_INTERVAL_MS = 500;
// Safety cap for the episodes.php pagination loop (Kotlin loops until
// nextPageShow == 0 with no cap).
const MAX_EPISODE_PAGES = 100;

// Hosts named in the Kotlin source, probed for the NewTV player endpoint.
const NEW_TV_BASE_CANDIDATES = [
  'https://net52.cc',
  'https://net77.cc',
  'https://net22.cc',
  'https://net27.cc',
];

// ---------------------------------------------------------------------------
// Backend JSON shapes (entities live in the closed plugin package; field names
// below are exactly those touched by the Kotlin provider).
// ---------------------------------------------------------------------------

interface IdPayload {
  id: string;
}

interface LoadDataPayload {
  title: string;
  id: string;
  tmdbId?: string | null;
  season?: number | null;
  episode?: number | null;
}

interface EpisodeIndexEntry {
  id: string;
  season: number | null;
  episode: number | null;
}

interface SeriesLoadDataPayload {
  title: string;
  id: string;
  tmdbId?: string | null;
  episodes: EpisodeIndexEntry[];
}

interface SearchItem {
  id: string;
  t: string;
}

interface SearchData {
  searchResult: SearchItem[];
}

interface PostEpisodeJson {
  id: string;
  t?: string;
  s: string;
  ep: string;
  time?: string;
}

interface PostData {
  title?: string;
  tmdb_id?: string | number | null;
  year?: string | number | null;
  desc?: string | null;
  genre?: string | null;
  cast?: string | null;
  match?: string | null;
  runtime?: string | number | null;
  ua?: string | null;
  episodes?: Array<PostEpisodeJson | null> | null;
  nextPageShow?: number | null;
  nextPageSeason?: string | null;
  season?: Array<{ id: string }> | null;
}

interface EpisodesData {
  episodes?: Array<PostEpisodeJson | null> | null;
  nextPageShow?: number | null;
}

interface NewTvPlayerResponse {
  status?: string | null;
  video_link?: string | null;
  referer?: string | null;
}

interface PlayResponse {
  h?: string | null;
}

interface PlaylistSource {
  file: string;
  label: string;
  type: string;
  default?: string | null;
}

interface PlaylistTrack {
  kind: string;
  file: string;
  label: string;
  language?: string | null;
}

interface PlaylistResponse {
  title?: string | null;
  image2?: string | null;
  sources?: PlaylistSource[] | null;
  tracks?: PlaylistTrack[] | null;
}

interface Net27Stream {
  url: string;
  resolution: number | string;
}

interface Net27Caption {
  lang?: string | null;
  name?: string | null;
  url: string;
}

interface Net27Response {
  ok?: boolean | null;
  mp4?: string | null;
  resolution?: string | number | null;
  streams?: Net27Stream[] | null;
  captions?: Net27Caption[] | null;
  noSource?: boolean | null;
  error?: string | null;
}

// ---------------------------------------------------------------------------
// Cookie jar + throttle (axios persists no cookies; Cloudflare helpers from the
// Kotlin app are unavailable, so this is best-effort plain HTTP).
// ---------------------------------------------------------------------------

let cookieValue = '';
const nativeCookies: Record<string, string> = {};
let lastRequestAt = 0;

function parseSetCookies(setCookie: unknown): Record<string, string> {
  const jar: Record<string, string> = {};
  const lines = Array.isArray(setCookie)
    ? setCookie.filter((v): v is string => typeof v === 'string')
    : typeof setCookie === 'string'
      ? [setCookie]
      : [];
  for (const line of lines) {
    const pair = line.split(';')[0]?.trim() ?? '';
    const eq = pair.indexOf('=');
    if (eq > 0) {
      jar[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
    }
  }
  return jar;
}

function mergeCookies(setCookie: unknown): void {
  Object.assign(nativeCookies, parseSetCookies(setCookie));
}

function withCookie(headers: Record<string, string>, cookie: string): Record<string, string> {
  return cookie ? { ...headers, Cookie: cookie } : headers;
}

/** Cookies for the mobile JSON backend: t_hash_t + hd + ott=nf. */
function backendCookieHeader(): string {
  const parts: string[] = [];
  if (cookieValue) parts.push(`t_hash_t=${cookieValue}`);
  parts.push('hd=on');
  parts.push('ott=nf');
  return parts.join('; ');
}

/** Cookies for the native play.php/playlist.php flow (mirrors the OkHttp
 * interceptor, which merges t_hash_t with the warmed-up jar). */
function nativeCookieHeader(): string {
  const jar: Record<string, string> = { ...nativeCookies };
  if (cookieValue) jar['t_hash_t'] = cookieValue;
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/** Port-around for bypass(): harvest t_hash_t via a plain site fetch. */
async function ensureCookieValue(): Promise<void> {
  if (cookieValue) return;
  try {
    const res = await axios.get<string>(NEW_URL, {
      headers: BROWSER_HEADERS,
      timeout: REQUEST_TIMEOUT_MS,
    });
    const jar = parseSetCookies(res.headers['set-cookie']);
    if (jar['t_hash_t']) cookieValue = jar['t_hash_t'];
    Object.assign(nativeCookies, jar);
  } catch {
    // Proceed without cookies; the backend calls below may still succeed.
  }
}

async function throttle(): Promise<void> {
  const now = Date.now();
  const wait = MIN_REQUEST_INTERVAL_MS - (now - lastRequestAt);
  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  lastRequestAt = Date.now();
}

function unixTime(): number {
  return Math.floor(Date.now() / 1000);
}

/** Mirrors Kotlin's `it.s.replace("S", "").toIntOrNull()`. */
function parseSeasonEp(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const n = parseInt(raw.replace(/S/gi, '').replace(/E/gi, '').trim(), 10);
  return Number.isNaN(n) ? null : n;
}

function streamTypeForUrl(url: string): 'hls' | 'mp4' {
  return url.includes('.m3u8') ? 'hls' : 'mp4';
}

/** Mirrors the Kotlin label -> Qualities mapping. */
function mapLabelToQuality(label: string): string {
  if (label.includes('1080')) return '1080p';
  if (label.includes('720')) return '720p';
  if (label.includes('480')) return '480p';
  if (label.includes('360')) return '360p';
  if (label.includes('Full HD')) return '1080p';
  if (label.includes('Mid HD')) return '720p';
  if (label.includes('Low HD')) return '480p';
  return 'Unknown';
}

function posterFor(id: string): string {
  return `https://imgcdn.kim/poster/v/${id}.jpg`;
}

function toMediaResult(id: string, name: string): MediaResult {
  return {
    name,
    url: JSON.stringify({ id }),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: posterFor(id),
  };
}

// ---------------------------------------------------------------------------
// getMainPage / search / load
// ---------------------------------------------------------------------------

async function getMainPage(): Promise<MediaResult[]> {
  await ensureCookieValue();
  const res = await axios.get<string>(`${MAIN_URL}/mobile/home?app=1`, {
    headers: withCookie(
      { ...BROWSER_HEADERS, Referer: `${MAIN_URL}/mobile/home?app=1` },
      backendCookieHeader(),
    ),
    timeout: REQUEST_TIMEOUT_MS,
  });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('.tray-container, #top10').each((_, section) => {
    const sectionEl = $(section);
    const sectionName = sectionEl.find('h2, span').first().text().trim();
    sectionEl.find('article, .top10-post').each((_, card) => {
      const cardEl = $(card);
      const id =
        cardEl.find('a').first().attr('data-post') ?? cardEl.attr('data-post') ?? '';
      if (!id) return;
      // Home cards are poster-only in the Kotlin provider (name is ""); fall
      // back through card metadata so TS consumers get something displayable.
      const name =
        cardEl.find('a').first().attr('title')?.trim() ||
        cardEl.find('img').first().attr('alt')?.trim() ||
        sectionName ||
        `Netflix ${id}`;
      results.push(toMediaResult(id, name));
    });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  await ensureCookieValue();
  const res = await axios.get<SearchData>(`${MAIN_URL}/mobile/search.php`, {
    params: { s: query, t: unixTime() },
    headers: withCookie(
      { Referer: `${MAIN_URL}/home`, 'User-Agent': UA },
      backendCookieHeader(),
    ),
    timeout: REQUEST_TIMEOUT_MS,
  });
  return (res.data?.searchResult ?? [])
    .filter((item) => item?.id)
    .map((item) => toMediaResult(item.id, item.t));
}

function toEpisode(title: string, ep: PostEpisodeJson, tmdbId: string | null): Episode | null {
  if (!ep?.id) return null;
  const season = parseSeasonEp(ep.s);
  const episode = parseSeasonEp(ep.ep);
  const payload: LoadDataPayload = { title, id: ep.id, tmdbId, season, episode };
  return {
    season: season ?? 1,
    episode: episode ?? 1,
    name: ep.t ?? title,
    data: JSON.stringify(payload),
  };
}

async function getEpisodes(
  title: string,
  eid: string,
  sid: string,
  page: number,
  tmdbId: string | null,
): Promise<Episode[]> {
  const episodes: Episode[] = [];
  let pg = page;
  for (let guard = 0; guard < MAX_EPISODE_PAGES; guard++) {
    const res = await axios.get<EpisodesData>(`${MAIN_URL}/mobile/episodes.php`, {
      params: { s: sid, series: eid, t: unixTime(), page: pg },
      headers: withCookie(
        { ...BROWSER_HEADERS, Referer: `${MAIN_URL}/home` },
        backendCookieHeader(),
      ),
      timeout: REQUEST_TIMEOUT_MS,
    });
    for (const ep of res.data?.episodes ?? []) {
      if (!ep) continue;
      const parsed = toEpisode(title, ep, tmdbId);
      if (parsed) episodes.push(parsed);
    }
    if ((res.data?.nextPageShow ?? 0) === 0) break;
    pg += 1;
  }
  return episodes;
}

async function load(url: string): Promise<LoadResult> {
  await ensureCookieValue();
  const { id } = JSON.parse(url) as IdPayload;
  if (!id) throw new Error(`Invalid ${PROVIDER_NAME} url: missing id`);
  const res = await axios.get<PostData>(`${MAIN_URL}/mobile/post.php`, {
    params: { id, t: unixTime() },
    headers: withCookie(
      { ...BROWSER_HEADERS, Referer: `${MAIN_URL}/home` },
      backendCookieHeader(),
    ),
    timeout: REQUEST_TIMEOUT_MS,
  });
  const data = res.data;
  const title = data.title ?? '';
  const rawEpisodes = Array.isArray(data.episodes) ? data.episodes : [];
  const present = rawEpisodes.filter((e): e is PostEpisodeJson => e !== null && e !== undefined);
  const isMovie = present.length === 0;
  // resolveTmdbId() needs a TMDB key held inside the Kotlin app; use the
  // backend value only.
  const tmdbId =
    data.tmdb_id === null || data.tmdb_id === undefined || data.tmdb_id === ''
      ? null
      : String(data.tmdb_id);

  const episodes: Episode[] = [];
  let topLevelData: string;
  if (isMovie) {
    const payload: LoadDataPayload = { title, id, tmdbId, season: null, episode: null };
    topLevelData = JSON.stringify(payload);
  } else {
    for (const ep of present) {
      const parsed = toEpisode(title, ep, tmdbId);
      if (parsed) episodes.push(parsed);
    }
    if (data.nextPageShow === 1 && data.nextPageSeason) {
      episodes.push(...(await getEpisodes(title, url, data.nextPageSeason, 2, tmdbId)));
    }
    const seasons = Array.isArray(data.season) ? data.season.slice(0, -1) : [];
    if (seasons.length > 0) {
      const pages = await Promise.all(
        seasons.map((s) => getEpisodes(title, url, s.id, 1, tmdbId)),
      );
      for (const page of pages) episodes.push(...page);
    }
    const index: SeriesLoadDataPayload = {
      title,
      id,
      tmdbId,
      episodes: episodes
        .filter((e) => e.data)
        .map((e) => {
          const payload = JSON.parse(e.data as string) as LoadDataPayload;
          return { id: payload.id, season: payload.season ?? null, episode: payload.episode ?? null };
        }),
    };
    topLevelData = JSON.stringify(index);
  }

  const result: LoadResult = {
    url,
    title,
    poster: posterFor(id),
    data: topLevelData,
    type: isMovie ? 'Movie' : 'TvSeries',
  };
  if (data.desc) result.description = data.desc;
  if (!isMovie) result.episodes = episodes;
  return result;
}

// ---------------------------------------------------------------------------
// loadLinks: NewTV API -> native play.php/playlist.php -> net27 fallback
// ---------------------------------------------------------------------------

function asNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && !Number.isNaN(value)) return value;
  return null;
}

/**
 * Resolve the episode-level LoadData the player flows need.
 * Accepts episode-level JSON (as stored on each Episode), series-level JSON
 * carrying an episode index (as stored on LoadResult for series, paired with
 * season/episode args), or a bare content id.
 */
function resolveLoadData(
  data: string,
  season?: number,
  episode?: number,
): LoadDataPayload | null {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(data);
  } catch {
    parsed = null;
  }
  if (typeof parsed === 'object' && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj['episodes'])) {
      const index = (obj['episodes'] as Array<Partial<EpisodeIndexEntry>>).filter(
        (e): e is EpisodeIndexEntry => typeof e?.id === 'string',
      );
      let pick: EpisodeIndexEntry | undefined;
      if (season !== undefined || episode !== undefined) {
        pick = index.find(
          (e) =>
            (season === undefined || e.season === season) &&
            (episode === undefined || e.episode === episode),
        );
        if (!pick) return null;
      } else {
        pick = index[0];
      }
      if (!pick) return null;
      return {
        title: typeof obj['title'] === 'string' ? obj['title'] : '',
        id: pick.id,
        tmdbId: typeof obj['tmdbId'] === 'string' ? obj['tmdbId'] : null,
        season: pick.season,
        episode: pick.episode,
      };
    }
    if (typeof obj['id'] === 'string' && obj['id']) {
      return {
        title: typeof obj['title'] === 'string' ? obj['title'] : '',
        id: obj['id'],
        tmdbId: typeof obj['tmdbId'] === 'string' ? obj['tmdbId'] : null,
        season: asNumberOrNull(obj['season']) ?? season ?? null,
        episode: asNumberOrNull(obj['episode']) ?? episode ?? null,
      };
    }
  }
  const raw = data.trim();
  if (!raw) return null;
  return { title: '', id: raw, tmdbId: null, season: season ?? null, episode: episode ?? null };
}

async function tryNewTvFlow(id: string): Promise<StreamResult[] | null> {
  for (const base of NEW_TV_BASE_CANDIDATES) {
    try {
      await throttle();
      const res = await axios.get<NewTvPlayerResponse>(`${base}/newtv/player.php`, {
        params: { id },
        headers: {
          Accept: 'application/json',
          Referer: `${base}/`,
          'User-Agent': UA,
        },
        timeout: REQUEST_TIMEOUT_MS,
      });
      const link = res.data?.video_link?.trim();
      if (link) {
        return [
          {
            url: link,
            quality: 'Unknown',
            type: streamTypeForUrl(link),
            headers: {
              Referer: res.data?.referer || base,
              'User-Agent': UA,
            },
            subtitles: [],
            provider: PROVIDER_NAME,
          },
        ];
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function ensureNativeCookies(contentId: string): Promise<void> {
  if (nativeCookies['user_token'] && nativeCookies['t_hash_p'] && nativeCookies['cf_clearance']) {
    return;
  }
  try {
    const home = await axios.get<string>(`${NATIVE_ORIGIN}/home`, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
      },
      timeout: REQUEST_TIMEOUT_MS,
    });
    mergeCookies(home.headers['set-cookie']);
    const post = await axios.get<string>(`${MAIN_URL}/mobile/post.php`, {
      params: { id: contentId, t: unixTime() },
      headers: withCookie(
        { ...BROWSER_HEADERS, Referer: `${MAIN_URL}/home` },
        backendCookieHeader(),
      ),
      timeout: REQUEST_TIMEOUT_MS,
    });
    mergeCookies(post.headers['set-cookie']);
  } catch {
    // Cookie warmup is best-effort; the play.php call below still runs.
  }
}

async function tryNativeFlow(
  id: string,
  title: string,
): Promise<{ streams: StreamResult[]; subtitles: Subtitle[] } | null> {
  await ensureNativeCookies(id);

  let h: string | null = null;
  try {
    await throttle();
    const res = await axios.post<PlayResponse>(
      PLAY_URL,
      new URLSearchParams({ id }).toString(),
      {
        headers: withCookie(
          {
            Accept: 'application/json, text/javascript, */*; q=0.01',
            'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            Origin: NATIVE_ORIGIN,
            Referer: NATIVE_REFERER,
            'X-Requested-With': 'XMLHttpRequest',
            'User-Agent': UA,
          },
          nativeCookieHeader(),
        ),
        timeout: REQUEST_TIMEOUT_MS,
      },
    );
    mergeCookies(res.headers['set-cookie']);
    h = res.data?.h ?? null;
  } catch {
    return null;
  }
  if (!h) return null;

  const playlistUrl =
    `${PLAYLIST_BASE_URL}?id=${encodeURIComponent(id)}` +
    `&t=${encodeURIComponent(title)}&tm=${unixTime()}&h=${encodeURIComponent(h)}`;
  let playlist: PlaylistResponse | null = null;
  try {
    await throttle();
    const res = await axios.get<PlaylistResponse | PlaylistResponse[] | string>(playlistUrl, {
      headers: withCookie(
        {
          Accept: 'application/json, text/javascript, */*; q=0.01',
          'Accept-Language': 'en-IN,en-US;q=0.9,en;q=0.8',
          Referer: NATIVE_REFERER,
          Origin: NATIVE_ORIGIN,
          'X-Requested-With': 'XMLHttpRequest',
          'User-Agent': UA,
        },
        nativeCookieHeader(),
      ),
      timeout: REQUEST_TIMEOUT_MS,
    });
    mergeCookies(res.headers['set-cookie']);
    const body = res.data;
    // The server returns either a bare object or a single-element array,
    // sometimes as a text/plain string.
    if (typeof body === 'string') {
      const parsed = JSON.parse(body.trim()) as PlaylistResponse | PlaylistResponse[];
      playlist = Array.isArray(parsed) ? (parsed[0] ?? null) : parsed;
    } else if (Array.isArray(body)) {
      playlist = body[0] ?? null;
    } else {
      playlist = body;
    }
  } catch {
    return null;
  }
  if (!playlist) return null;

  const subtitles: Subtitle[] = [];
  for (const track of playlist.tracks ?? []) {
    if (!track || !/^(captions|subtitles)$/i.test(track.kind ?? '')) continue;
    const file = track.file ?? '';
    const subUrl = file.startsWith('//')
      ? `https:${file}`
      : file.startsWith('http')
        ? file
        : `https://subscdn.top${file}`;
    subtitles.push({
      url: subUrl,
      lang: track.language ?? track.label ?? '',
      label: track.label ?? '',
      source: PROVIDER_NAME,
    });
  }

  const streams: StreamResult[] = [];
  for (const source of playlist.sources ?? []) {
    if (!source?.file) continue;
    const streamUrl = source.file.startsWith('http') ? source.file : `${MAIN_URL}${source.file}`;
    streams.push({
      url: streamUrl,
      quality: mapLabelToQuality(source.label ?? ''),
      type: streamTypeForUrl(streamUrl),
      headers: withCookie(
        {
          Referer: NATIVE_REFERER,
          Origin: NATIVE_ORIGIN,
          'User-Agent': UA,
        },
        nativeCookieHeader(),
      ),
      subtitles,
      provider: PROVIDER_NAME,
    });
  }
  return { streams, subtitles };
}

async function tryNet27Fallback(target: LoadDataPayload): Promise<StreamResult[]> {
  if (!target.tmdbId) return [];
  const isMovie = target.season === null || target.season === undefined;
  const embedUrl = isMovie
    ? `${NET27_URL}/api/embed-tmdb/${target.tmdbId}`
    : `${NET27_URL}/api/embed-tmdb/${target.tmdbId}?type=tv&s=${target.season}&e=${target.episode ?? 1}`;

  let response: Net27Response;
  try {
    const res = await axios.get<Net27Response>(embedUrl, {
      headers: {
        Accept: 'application/json',
        Referer: NET27_REFERER,
        'User-Agent': DESKTOP_UA,
      },
      timeout: REQUEST_TIMEOUT_MS,
    });
    response = res.data;
  } catch {
    return [];
  }
  if (response?.ok !== true) return [];

  const subtitles: Subtitle[] = (response.captions ?? [])
    .filter((c) => c?.url)
    .map((c) => ({
      url: c.url,
      lang: c.lang ?? c.name ?? '',
      label: c.name ?? '',
      source: PROVIDER_NAME,
    }));

  const headers = { Referer: NET27_REFERER, 'User-Agent': DESKTOP_UA };
  const streams: StreamResult[] = [];
  for (const stream of response.streams ?? []) {
    if (!stream?.url) continue;
    streams.push({
      url: stream.url,
      quality: `${stream.resolution}p`,
      type: streamTypeForUrl(stream.url),
      headers: { ...headers },
      subtitles,
      provider: PROVIDER_NAME,
    });
  }
  if (streams.length === 0 && response.mp4) {
    streams.push({
      url: response.mp4,
      quality:
        response.resolution === null || response.resolution === undefined
          ? 'Unknown'
          : `${response.resolution}p`,
      type: streamTypeForUrl(response.mp4),
      headers: { ...headers },
      subtitles,
      provider: PROVIDER_NAME,
    });
  }
  if (streams.length === 0 && response.noSource === true) {
    throw new Error(response.error || 'This title is still being added. Check back later.');
  }
  return streams;
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  const target = resolveLoadData(data, season, episode);
  if (!target) return [];

  const newTv = await tryNewTvFlow(target.id);
  if (newTv && newTv.length > 0) return newTv;

  const native = await tryNativeFlow(target.id, target.title);
  if (native && native.streams.length > 0) return native.streams;

  return tryNet27Fallback(target);
}

export const netflixMirrorScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
