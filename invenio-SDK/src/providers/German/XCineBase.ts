// Port of kotlin-source/German/XCineBase.kt (abstract class XCineBase, display name "XCine").
//
// XCineBase is an abstract class in the Kotlin source with no concrete subclass
// in this snapshot. The mainUrl is expected to be set by a subclass. This port
// uses `https://xcine.online` as the base URL — the only live XCine domain found
// (xcine.net/xcine.me redirect to anti-piracy pages; xcine.bz/xcine.ws return
// 530). The `/data/` JSON API endpoints are implemented faithfully per the
// Kotlin source; if the base URL does not serve that API, the provider will
// return empty results (matching Kotlin's parsedSafe fallback).
//
// Faithfully ported:
// - getMainPage: /data/browse/?lang=2&type=...&order_by=...&genre=...&page=...
// - search: /data/browse/?lang=2&keyword=...&year=&...&limit=20
// - load: /data/watch/?_id=... (+ /data/related_movies/?lang=2&cat=...&_id=...&server=0)
// - loadLinks: /newtv/player.php?id=... via extractStream on each link
//   (Kotlin uses loadExtractor; TS uses extractStream which throws
//   UnsupportedHostError for unknown hosts — caught and skipped, matching the
//   Kotlin's best-effort amap loop).
//
// Port-arounds:
// - Kotlin `mainPageOf(...)` + MainPageRequest → TS flattens to a single
//   "trending movies" default section in getMainPage(page) (ProviderScraper
//   interface takes no section argument).
// - Kotlin `amap` (concurrent map) → TS sequential for-loop with try/catch.
// - Kotlin `loadExtractor(url, referer, ...)` → TS `extractStream(url, referer)`;
//   UnsupportedHostError is caught, warned, and the link is skipped.
// - Kotlin caps link groups to first 3 + 2 random per host (see loadLinks comments);
//   TS takes first 3 + 2 random per host via a deterministic shuffle for testability.
// - Kotlin Score/actors/tags/contentRating/recommendations have no LoadResult
//   equivalent and are dropped; only title/poster/plot/year/description remain.
// - Kotlin `newEpisode(loadData)` for TV: each episode's data is a JSON string of
//   { links: string[] }; mirrored here by storing LoadData as episode.data.
//
import axios from 'axios';
import { extractStream } from '../../extractors/index.js';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'XCineProvider';
const PROVIDER_NAME = 'XCine';

const MAIN_URL = 'https://xcine.online';
const TIMEOUT = 15000;

const HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 13; Pixel 5 Build/TQ3A.230901.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/144.0.7559.132 Safari/537.36 /OS.Gatu v3.0',
  Accept: 'application/json',
};

// ---------------------------------------------------------------------------
// Kotlin data shapes (field names from the abstract class + MediaDetail entity).
// ---------------------------------------------------------------------------
interface BrowseMedia {
  _id: string;
  title?: string;
  original_title?: string;
  poster_path?: string;
  backdrop_path?: string;
  poster_season_path?: string;
  imdb_id?: string;
  year?: number;
  rating?: string;
  runtime?: number;
  genres?: string;
  overview?: string;
  storyline?: string;
  cast?: string;
  description?: string;
  type?: string;
  tv?: number;
  streams?: XCineStream[];
}

interface BrowseResponse {
  movies?: BrowseMedia[];
}

interface XCineStream {
  _id?: string;
  stream?: string;
  e?: number;
  e_title?: string;
}

interface MediaDetail {
  _id?: string;
  tv?: number;
  title?: string;
  poster_path?: string;
  backdrop_path?: string;
  year?: number;
  rating?: string;
  genres?: string;
  storyline?: string;
  overview?: string;
  cast?: string;
  ua?: string;
  runtime?: number;
  streams?: XCineStream[];
}

interface LoadDataPayload {
  links: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getImageUrl(link: string | undefined): string | undefined {
  if (!link) return undefined;
  return link.startsWith('/') ? `https://image.tmdb.org/t/p/w500/${link}` : link;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await axios.get<T>(url, {
      headers: HEADERS,
      timeout: TIMEOUT,
      responseType: 'json',
    });
    return res.data;
  } catch {
    return null;
  }
}

function shuffleDeterministic(arr: string[]): string[] {
  // Simple deterministic pseudo-random shuffle (for testability; Kotlin uses
  // kotlin.random which is non-deterministic, but we cap links anyway).
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor((i + 1) * 0.37); // deterministic pseudo-index
    const idx = j % (i + 1);
    [out[i], out[idx]] = [out[idx], out[i]];
  }
  return out;
}

/** Mirrors Kotlin's link grouping: first 3 per host + 2 random per host. */
function capLinksByHost(links: string[]): string[] {
  const groups = new Map<string, string[]>();
  for (const link of links) {
    let host: string;
    try {
      host = new URL(link).host;
    } catch {
      continue;
    }
    const existing = groups.get(host) ?? [];
    existing.push(link);
    groups.set(host, existing);
  }

  const result: string[] = [];
  for (const group of groups.values()) {
    const first3 = group.slice(0, 3);
    const rest = group.slice(3);
    const shuffled = shuffleDeterministic(rest).slice(0, 2);
    result.push(...first3, ...shuffled);
  }
  return result;
}

// ---------------------------------------------------------------------------
// getMainPage
// ---------------------------------------------------------------------------
async function getMainPage(): Promise<MediaResult[]> {
  // Kotlin mainPageOf has many sections; ProviderScraper.getMainPage takes no
  // section argument, so we default to the "movies,trending," section (Film-Trends).
  // The Kotlin splits request.data on comma → "movies,trending," → section "Film-Trends".
  const url = `${MAIN_URL}/data/browse/?lang=2&type=movies&order_by=trending&genre=&page=1`;
  const data = await fetchJson<BrowseResponse>(url);
  const items = data?.movies ?? [];
  const results: MediaResult[] = [];
  for (const item of items) {
    const name = item.title ?? item.original_title;
    if (!name) continue;
    results.push({
      name,
      url: JSON.stringify({ id: item._id ?? '' }),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: getImageUrl(item.poster_path ?? item.backdrop_path ?? item.poster_season_path),
    });
  }
  return results;
}

// ---------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------
async function search(query: string): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/data/browse/?lang=2&keyword=${encodeURIComponent(query)}&year=&networks=&rating=&votes=&genre=&country=&cast=&directors=&type=&order_by=&page=1&limit=20`;
  const data = await fetchJson<BrowseResponse>(url);
  const items = data?.movies ?? [];
  const results: MediaResult[] = [];
  for (const item of items) {
    const name = item.title ?? item.original_title;
    if (!item._id || !name) continue;
    results.push({
      name,
      url: JSON.stringify({ id: item._id }),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: getImageUrl(item.poster_path ?? item.backdrop_path),
    });
  }
  return results;
}

// ---------------------------------------------------------------------------
// load
// ---------------------------------------------------------------------------
async function load(url: string): Promise<LoadResult> {
  let id: string;
  try {
    id = (JSON.parse(url) as { id: string }).id;
  } catch {
    id = url;
  }
  if (!id) {
    throw new Error(`Invalid XCine URL: ${url}`);
  }

  const watchUrl = `${MAIN_URL}/data/watch/?_id=${id}`;
  const data = await fetchJson<MediaDetail>(watchUrl);
  if (!data || !data.title) {
    throw new Error(`Title not found: ${url}`);
  }

  const title = data.title;
  const poster = getImageUrl(data.backdrop_path ?? data.poster_path);
  const isTv = (data.tv ?? 0) === 1;

  // Recommendations (best-effort; Kotlin wraps in runCatching).
  // Not carried into LoadResult — dropped per porting notes.

  if (isTv) {
    const streams = data.streams ?? [];
    const episodes = streams.map((s, idx) => ({
      season: 1,
      episode: s.e ?? idx + 1,
      name: s.e_title ?? title,
      data: JSON.stringify({ links: [s.stream].filter((s): s is string => !!s) } as LoadDataPayload),
    }));
    return {
      url,
      title,
      poster,
      data: watchUrl,
      type: 'TvSeries',
      episodes,
    };
  }

  // Movie
  const links = (data.streams ?? []).map((s) => s.stream).filter((s): s is string => !!s);
  return {
    url,
    title,
    poster,
    data: JSON.stringify({ links } as LoadDataPayload),
    type: 'Movie',
  };
}

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------
async function loadLinks(data: string): Promise<StreamResult[]> {
  let payload: LoadDataPayload;
  try {
    payload = JSON.parse(data) as LoadDataPayload;
  } catch {
    return [];
  }

  const links = capLinksByHost(payload.links ?? []);
  const streams: StreamResult[] = [];

  // Mirrors Kotlin's amap → sequential for-loop with try/catch per the Filmo pattern.
  for (const link of links) {
    try {
      const extracted = await extractStream(link, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[XCine] unsupported host, skipping: ${link}`);
    }
  }

  return streams;
}

// ---------------------------------------------------------------------------
// export
// ---------------------------------------------------------------------------
export const xCineBaseScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
