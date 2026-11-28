// Port of kotlin-source/Arabic/CinemanaProvider.kt
// (class Cinemana, display name "Shabakaty Cinemana (🇮🇶)").
//
// Faithfully ported: JSON Android API (videoGroups home, newlyVideosItems
// + video/V/2 listings, AdvancedSearch movies+series interleave with
// scoring, allVideoInfo details, videoSeason episodes, transcoddedFiles
// links + translations subtitles).
//
// Port-arounds:
// - Kotlin Context/SharedPreferences-gated home sections (banner, dynamic
//   home, 25 static categories) have no TS equivalent; getMainPage
//   flattens the "newly added" feed (page-indexed).
// - Score/rate/likes/actors/recommendations from load(): LoadResult has
//   no such fields, dropped (year/plot/poster kept).
// - Kotlin Log lines, dropped (console.warn kept for skips).

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult, Subtitle } from '../../types/index.js';

const PROVIDER_ID = 'Cinemana';
const PROVIDER_NAME = 'Shabakaty Cinemana (🇮🇶)';

const MAIN_URL = 'https://cinemana.shabakaty.cc';
const API_V2 = `${MAIN_URL}/api/android`;
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';

interface CineItem {
  nb?: string | number | null;
  en_title?: string | null;
  ar_title?: string | null;
  imgObjUrl?: string | null;
  img?: string | null;
  year?: string | null;
  ar_content?: string | null;
  en_content?: string | null;
  stars?: string | null;
  kind?: string | number | null;
  episodeNummer?: string | null;
  season?: string | null;
  fileFile?: string | null;
  translations?: Array<{ file?: string; name?: string; extention?: string }>;
}

function str(v: unknown): string | null {
  if (typeof v === 'string' && v) return v;
  if (typeof v === 'number') return String(v);
  return null;
}

function kindOf(item: CineItem): number | null {
  if (typeof item.kind === 'number') return item.kind;
  if (typeof item.kind === 'string') {
    const n = parseInt(item.kind, 10);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function toSearchResponse(item: CineItem): MediaResult | null {
  const id = str(item.nb);
  if (!id) return null;
  return {
    name: item.ar_title || item.en_title || 'No Title',
    url: `${MAIN_URL}/v/${id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: kindOf(item) === 2 ? 'TvSeries' : 'Movie',
    poster: item.imgObjUrl || item.img || item.fileFile || undefined,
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
  const items = await fetchJson<CineItem[]>(`${API_V2}/newlyVideosItems/level/0/offset/12/page/${page}/`);
  if (!Array.isArray(items)) return [];
  return items.map(toSearchResponse).filter((r): r is MediaResult => r !== null);
}

function scoreItem(item: CineItem, query: string): number {
  const q = query.toLowerCase();
  const titles = [item.ar_title ?? '', item.en_title ?? ''].map((t) => t.toLowerCase());
  let best = 0;
  for (const t of titles) {
    if (!t) continue;
    if (t === q) best = Math.max(best, 100);
    else if (t.startsWith(q)) best = Math.max(best, 80);
    else if (t.includes(q)) best = Math.max(best, 60);
    else {
      const tokens = q.split(/\s+/).filter(Boolean);
      const hits = tokens.filter((tok) => t.includes(tok)).length;
      if (hits > 0) best = Math.max(best, 40 + hits);
    }
  }
  return best;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const encoded = encodeURIComponent(query);
  const year = `1900,${new Date().getFullYear()}`;
  const zeroBased = Math.max(0, page - 1);
  const [movies, series] = await Promise.all([
    fetchJson<CineItem[]>(
      `${API_V2}/AdvancedSearch?level=0&videoTitle=${encoded}&staffTitle=${encoded}&year=${year}&page=${zeroBased}&type=movies&itemsPerPage=12`,
    ).catch((): CineItem[] => []),
    fetchJson<CineItem[]>(
      `${API_V2}/AdvancedSearch?level=0&videoTitle=${encoded}&staffTitle=${encoded}&year=${year}&page=${zeroBased}&type=series&itemsPerPage=12`,
    ).catch((): CineItem[] => []),
  ]);
  const all = [...(movies ?? []), ...(series ?? [])];
  const scored = all
    .map((item, index) => ({ item, index, score: scoreItem(item, query) }))
    .filter((s) => s.score > 0 || query.trim().length === 0);
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const seen = new Set<string>();
  const out: MediaResult[] = [];
  for (const { item } of scored) {
    const r = toSearchResponse(item);
    if (!r) continue;
    const key = `${r.url}-${r.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

async function load(url: string): Promise<LoadResult> {
  const id = url.split('/').filter(Boolean).pop() ?? url;
  const details = await fetchJson<CineItem>(`${MAIN_URL}/api/android/allVideoInfo/id/${id}`);
  const title = details.ar_title || details.en_title;
  if (!title) throw new Error(`[${PROVIDER_ID}] no title for id ${id}`);
  const poster = details.imgObjUrl || details.img || undefined;
  const plot = details.ar_content || details.en_content || undefined;
  const year = details.year ? parseInt(details.year, 10) || undefined : undefined;

  if (kindOf(details) === 2) {
    const eps = await fetchJson<CineItem[]>(`${MAIN_URL}/api/android/videoSeason/id/${id}`).catch(
      (): CineItem[] => [],
    );
    const episodes = (Array.isArray(eps) ? eps : [])
      .map((ep) => {
        const epId = str(ep.nb);
        if (!epId || !(ep.en_title || ep.ar_title)) return null;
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

function extractQuality(resolution: string): string {
  const r = resolution.toLowerCase();
  if (r.includes('2160') || r.includes('4k')) return '2160p';
  if (r.includes('1440')) return '1440p';
  if (r.includes('1080')) return '1080p';
  if (r.includes('720')) return '720p';
  if (r.includes('480')) return '480p';
  if (r.includes('360')) return '360p';
  if (r.includes('240')) return '240p';
  return 'Unknown';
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
        quality: extractQuality(v.resolution ?? ''),
        type: v.videoUrl.includes('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: MAIN_URL },
        subtitles: [],
        provider: PROVIDER_ID,
      });
    }
  }
  let subtitles: Subtitle[] = [];
  try {
    const details = await fetchJson<CineItem>(`${API_V2}/allVideoInfo/id/${id}`);
    const order = (ext: string): number =>
      ext === 'ass' ? 0 : ext === 'vtt' ? 1 : 2;
    subtitles = (details.translations ?? [])
      .filter((t) => t.file && t.name)
      .sort((a, b) => order(a.extention ?? '') - order(b.extention ?? ''))
      .map((t) => ({
        url: t.file as string,
        lang: (t.extention === 'ass' ? 'arabic' : t.name) as string,
        label: t.name as string,
        source: PROVIDER_NAME,
      }));
  } catch {
    // Subtitles are best-effort.
  }
  return streams.map((s) => ({ ...s, subtitles }));
}

export const cinemanaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
