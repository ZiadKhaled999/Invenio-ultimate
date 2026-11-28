// Port of kotlin-source/Arabic/Cee.kt
// (class CeeProvider, display name "cee (🇮🇶)").
//
// Faithfully ported: JSON Android API (newlyVideosItems, video/V/2
// listings, AdvancedSearch movies+series interleave, allVideoInfo
// details, videoSeason episodes, transcoddedFiles links + translations
// subtitles).
//
// Port-arounds:
// - Kotlin Log.d/Log.w/Log.e lines, dropped (console.warn kept for skips).
// - The 16-entry mainPageOf section model and HomePageList reflection
//   hacks have no TS equivalent; getMainPage flattens the "newly added"
//   feed (page-indexed) and getMainPage(page) callers paginate it.
// - Search scoring sort + fallback year range, dropped; movies/series
//   interleave kept.
// - ActorData/actors from load(): LoadResult has no such field, dropped.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult, Subtitle } from '../../types/index.js';

const PROVIDER_ID = 'CeeProvider';
const PROVIDER_NAME = 'cee (🇮🇶)';

const MAIN_URL = 'https://cee.buzz';
const API_V2 = `${MAIN_URL}/api/android`;
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';

interface CeeItem {
  nb?: string | number | null;
  en_title?: string | null;
  imgObjUrl?: string | null;
  img?: string | null;
  year?: string | null;
  ar_content?: string | null;
  stars?: string | null;
  kind?: string | number | null;
  episodeNummer?: string | null;
  season?: string | null;
}

interface CeeTranslation {
  file?: string;
  name?: string;
}

function idOf(item: CeeItem): string | null {
  if (typeof item.nb === 'string' && item.nb) return item.nb;
  if (typeof item.nb === 'number') return String(item.nb);
  return null;
}

function kindOf(item: CeeItem): number | null {
  if (typeof item.kind === 'number') return item.kind;
  if (typeof item.kind === 'string') {
    const n = parseInt(item.kind, 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function toSearchResponse(item: CeeItem): MediaResult | null {
  const id = idOf(item);
  if (!id) return null;
  const series = kindOf(item) === 2;
  return {
    name: item.en_title || 'No Title',
    url: `${MAIN_URL}/v/${id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: series ? 'TvSeries' : 'Movie',
    poster: item.imgObjUrl || item.img || undefined,
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await axios.get<T>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return res.data;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const items = await fetchJson<CeeItem[]>(`${API_V2}/newlyVideosItems/level/0/offset/12/page/${page}/`);
  if (!Array.isArray(items)) return [];
  return items.map(toSearchResponse).filter((r): r is MediaResult => r !== null);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const encoded = encodeURIComponent(query);
  const yearRange = `1900,${new Date().getFullYear()}`;
  const zeroBased = Math.max(0, page - 1);
  const [movies, series] = await Promise.all([
    fetchJson<CeeItem[]>(
      `${API_V2}/AdvancedSearch?level=0&videoTitle=${encoded}&staffTitle=${encoded}&year=${yearRange}&page=${zeroBased}&type=movies&itemsPerPage=30`,
    ).catch((): CeeItem[] => []),
    fetchJson<CeeItem[]>(
      `${API_V2}/AdvancedSearch?level=0&videoTitle=${encoded}&staffTitle=${encoded}&year=${yearRange}&page=${zeroBased}&type=series&itemsPerPage=30`,
    ).catch((): CeeItem[] => []),
  ]);
  const parsedMovies = (Array.isArray(movies) ? movies : []).map(toSearchResponse).filter((r): r is MediaResult => r !== null);
  const parsedSeries = (Array.isArray(series) ? series : []).map(toSearchResponse).filter((r): r is MediaResult => r !== null);
  const out: MediaResult[] = [];
  const max = Math.max(parsedMovies.length, parsedSeries.length);
  for (let i = 0; i < max; i++) {
    if (i < parsedMovies.length) out.push(parsedMovies[i] as MediaResult);
    if (i < parsedSeries.length) out.push(parsedSeries[i] as MediaResult);
  }
  const seen = new Set<string>();
  return out.filter((r) => {
    const key = `${r.url}-${r.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function load(url: string): Promise<LoadResult> {
  const id = url.split('/').filter(Boolean).pop() ?? url;
  const details = await fetchJson<CeeItem & { translations?: CeeTranslation[] }>(
    `${MAIN_URL}/api/android/allVideoInfo/id/${id}`,
  );
  const title = details.en_title;
  if (!title) throw new Error(`[${PROVIDER_ID}] no title for id ${id}`);
  const poster = details.imgObjUrl || details.img || undefined;
  const plot = details.ar_content || undefined;
  const year = details.year ? parseInt(details.year, 10) || undefined : undefined;

  if (kindOf(details) === 2) {
    const eps = await fetchJson<CeeItem[]>(`${MAIN_URL}/api/android/videoSeason/id/${id}`).catch(
      (): CeeItem[] => [],
    );
    const episodes = (Array.isArray(eps) ? eps : [])
      .map((ep) => {
        const epId = idOf(ep);
        if (!epId || !ep.en_title) return null;
        const episode = parseInt(ep.episodeNummer ?? '1', 10) || 1;
        const season = parseInt(ep.season ?? '1', 10) || 1;
        return {
          season,
          episode,
          name: `الموسم ${season} - الحلقة ${episode}`,
          url: `${MAIN_URL}/v/${epId}`,
          data: epId,
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null)
      .sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { url, title, description: plot, poster, year, data: id, type: 'TvSeries', episodes };
  }
  return { url, title, description: plot, poster, year, data: id, type: 'Movie' };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const id = data.split('/').filter(Boolean).pop() ?? data;
  const videos = await fetchJson<Array<{ videoUrl?: string; resolution?: string }>>(
    `${API_V2}/transcoddedFiles/id/${id}`,
  );
  const streams: StreamResult[] = [];
  if (Array.isArray(videos)) {
    for (const v of [...videos].reverse()) {
      if (!v.videoUrl) continue;
      streams.push({
        url: v.videoUrl,
        quality: v.resolution || 'Default',
        type: v.videoUrl.includes('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: MAIN_URL },
        subtitles: [],
        provider: PROVIDER_ID,
      });
    }
  }
  let subtitles: Subtitle[] = [];
  try {
    const details = await fetchJson<{ translations?: CeeTranslation[] }>(
      `${API_V2}/allVideoInfo/id/${id}`,
    );
    subtitles = (details.translations ?? [])
      .filter((t) => t.file && t.name)
      .map((t) => ({ url: t.file as string, lang: t.name as string, label: t.name as string, source: PROVIDER_NAME }));
  } catch {
    // Subtitles are best-effort.
  }
  return streams.map((s) => ({ ...s, subtitles }));
}

export const ceeScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
