// StreamFlix — Brazilian Portuguese Xtream-Codes based provider (streamflix.live).
// Ported from kotlin-source/Brazilian/StreamFlix.kt (MainAPI class StreamFlix).
//
// Notes / deliberate deviations:
// - No HTML scraping is involved: the Kotlin provider talks to a JSON
//   Xtream-style backend through api_proxy.php, so cheerio is not needed.
// - TMDB enrichment (searchMovieOnTMDB / searchSeriesOnTMDB / per-season and
//   per-episode lookups) requires API credentials baked into the Android
//   BuildConfig (TMDB_API_KEY / TMDB_ACCESS_TOKEN), which are unavailable
//   outside the APK. Ported around: title/poster/plot metadata comes straight
//   from the Xtream get_vod_info / get_series_info responses.
// - loadLinks() resolution sniffing (tkhd-box scan over a Range request) is
//   ported with axios + arraybuffer instead of response.body.bytes().
// - Kotlin-only concepts (DubStatus, SearchQuality, Score, actors, trailers,
//   withContext/Dispatchers) have no equivalent in the TS types and are
//   dropped; only the cleaned display title is kept.

import axios from 'axios';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const MAIN_URL = 'https://streamflix.live';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';
const PAGE_SIZE = 30;
const TIMEOUT = 10000;
const PROVIDER = 'StreamFlix';

const client = axios.create({
  headers: { 'User-Agent': UA },
  timeout: TIMEOUT,
});

interface VodStream {
  stream_id: number;
  name: string;
  stream_icon?: string;
  rating_5based?: number;
  category_id?: string | number;
  category_ids?: number[];
}

interface SeriesStream {
  series_id: number;
  name: string;
  cover?: string;
  rating_5based?: number;
  category_id?: string | number;
  category_ids?: number[];
}

interface CategoryRaw {
  category_id: string | number;
  category_name: string;
}

interface Category {
  id: string;
  name: string;
  count: number;
}

interface VodInfo {
  name?: string;
  cover_big?: string;
  plot?: string;
  genre?: string;
  releaseDate?: string;
  rating_5based?: number;
  duration_secs?: number;
}

interface SeriesInfo {
  name?: string;
  cover?: string;
  plot?: string;
  genre?: string;
  releaseDate?: string;
  rating_5based?: number;
}

interface SeriesEpisodeRaw {
  id: number | string;
  episode_num: number;
  title: string;
  info?: {
    plot?: string;
    movie_image?: string;
    duration_secs?: number;
  };
}

interface SeriesInfoResponse {
  info?: SeriesInfo;
  episodes?: Record<string, SeriesEpisodeRaw[]>;
}

let cachedMovies: VodStream[] | null = null;
let cachedSeries: SeriesStream[] | null = null;

function fixImageUrl(url: string | undefined | null): string | undefined {
  if (!url || url.trim() === '') return undefined;
  if (url.startsWith('data:')) return undefined;
  let fixed = url.trim();
  if (fixed.startsWith('//')) fixed = 'https:' + fixed;
  if (!fixed.startsWith('http') && fixed.startsWith('/')) fixed = MAIN_URL + fixed;
  return fixed;
}

function cleanCategoryName(name: string): string {
  let cleaned = name.replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
  cleaned = cleaned.replace(/[☑✅⚡✏️🔞🎬📺🇰🇷🇯🇵⭐]/gu, '');
  cleaned = cleaned.replace(/[[()\]]/g, '');
  cleaned = cleaned.trim().replace(/\s+/g, ' ');
  cleaned = cleaned
    .split(' ')
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
  return cleaned;
}

function isAdultContent(title: string): boolean {
  const adultKeywords = [
    'XXX',
    'ADULTOS',
    'PORN',
    'SEXO',
    'ERÓTICO',
    'ERÓTICA',
    'HARDCORE',
    '18+',
    'ADULT',
    'EROTICO',
    '18 ANOS',
  ];
  const upper = title.toUpperCase();
  return adultKeywords.some((kw) => upper.includes(kw));
}

/** Mirrors Kotlin processTitle + cleanTitle: strips the [L] (legendado) marker
 *  and quality/container tags, keeping only the display title. DubStatus and
 *  SearchQuality metadata have no TS equivalent and are dropped. */
function cleanDisplayTitle(rawTitle: string): string {
  let cleaned = rawTitle.trim();
  cleaned = cleaned.replace(/\s*\[L\]\s*/gi, ' ');
  cleaned = cleaned.replace(/\b4K\b/gi, '');
  cleaned = cleaned.replace(/\s*\(\d{4}\)\s*/g, ' ');
  cleaned = cleaned.replace(/\s*\[[^\]]+\]\s*/g, ' ');
  cleaned = cleaned.replace(/\s*HYBRID\s*/gi, ' ');
  cleaned = cleaned.replace(/\s*FULLHD\s*/gi, ' ');
  cleaned = cleaned.replace(/\s*UHD\s*/gi, ' ');
  cleaned = cleaned.replace(/\s*HDR\s*/gi, ' ');
  cleaned = cleaned.replace(/\s*HD\s*/gi, ' ');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned;
}

function getCategoryIds(obj: {
  category_ids?: number[];
  category_id?: string | number;
}): Set<string> {
  const ids = new Set<string>();
  if (Array.isArray(obj.category_ids)) {
    for (const id of obj.category_ids) ids.add(String(id));
  }
  if (obj.category_id !== undefined && obj.category_id !== null) {
    const raw = String(obj.category_id);
    if (raw !== '' && raw !== 'null' && raw !== '-1') ids.add(raw);
  }
  return ids;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function getAllMovies(): Promise<VodStream[]> {
  if (cachedMovies) return cachedMovies;
  const res = await client.get<VodStream[]>(MAIN_URL + '/api_proxy.php', {
    params: { action: 'get_vod_streams' },
  });
  cachedMovies = Array.isArray(res.data) ? res.data : [];
  return cachedMovies;
}

async function getAllSeries(): Promise<SeriesStream[]> {
  if (cachedSeries) return cachedSeries;
  const res = await client.get<SeriesStream[]>(MAIN_URL + '/api_proxy.php', {
    params: { action: 'get_series' },
  });
  cachedSeries = Array.isArray(res.data) ? res.data : [];
  return cachedSeries;
}

async function getMovieCategories(): Promise<Category[]> {
  try {
    const res = await client.get<CategoryRaw[]>(MAIN_URL + '/api_proxy.php', {
      params: { action: 'get_vod_categories' },
    });
    const raw = Array.isArray(res.data) ? res.data : [];
    const allMovies = await getAllMovies();
    const countMap = new Map<string, number>();
    for (const movie of allMovies) {
      for (const catId of getCategoryIds(movie)) {
        countMap.set(catId, (countMap.get(catId) ?? 0) + 1);
      }
    }
    const categories: Category[] = [];
    for (const obj of raw) {
      const id = String(obj.category_id);
      const name = cleanCategoryName(String(obj.category_name ?? ''));
      const count = countMap.get(id) ?? 0;
      if (count >= 25) categories.push({ id, name, count });
    }
    const deduped = new Map<string, Category>();
    for (const cat of categories) {
      if (!deduped.has(cat.name.toLowerCase())) deduped.set(cat.name.toLowerCase(), cat);
    }
    return shuffle([...deduped.values()].sort((a, b) => b.count - a.count)).slice(0, 4);
  } catch {
    return [];
  }
}

async function getSeriesCategories(): Promise<Category[]> {
  try {
    const res = await client.get<CategoryRaw[]>(MAIN_URL + '/api_proxy.php', {
      params: { action: 'get_series_categories' },
    });
    const raw = Array.isArray(res.data) ? res.data : [];
    const allSeries = await getAllSeries();
    const countMap = new Map<string, number>();
    for (const series of allSeries) {
      for (const catId of getCategoryIds(series)) {
        countMap.set(catId, (countMap.get(catId) ?? 0) + 1);
      }
    }
    const categories: Category[] = [];
    for (const obj of raw) {
      const id = String(obj.category_id);
      const name = cleanCategoryName(String(obj.category_name ?? ''));
      const count = countMap.get(id) ?? 0;
      if (count >= 25) categories.push({ id, name, count });
    }
    const deduped = new Map<string, Category>();
    for (const cat of categories) {
      if (!deduped.has(cat.name.toLowerCase())) deduped.set(cat.name.toLowerCase(), cat);
    }
    return shuffle([...deduped.values()].sort((a, b) => b.count - a.count)).slice(0, 4);
  } catch {
    return [];
  }
}

function toMovieResult(movie: VodStream): MediaResult | null {
  const rawName = movie.name ?? '';
  if (isAdultContent(rawName)) return null;
  return {
    name: cleanDisplayTitle(rawName),
    url: MAIN_URL + '/movie?id=' + movie.stream_id,
    provider: PROVIDER,
    providerName: PROVIDER,
    type: 'Movie',
    poster: fixImageUrl(movie.stream_icon),
  };
}

function toSeriesResult(series: SeriesStream): MediaResult | null {
  const rawName = series.name ?? '';
  if (isAdultContent(rawName)) return null;
  return {
    name: cleanDisplayTitle(rawName),
    url: MAIN_URL + '/series?id=' + series.series_id,
    provider: PROVIDER,
    providerName: PROVIDER,
    type: 'TvSeries',
    poster: fixImageUrl(series.cover),
  };
}

async function getMoviesByCategory(categoryId: string, page: number): Promise<MediaResult[]> {
  const allMovies = await getAllMovies();
  const filtered = allMovies.filter((movie) => getCategoryIds(movie).has(categoryId));
  const start = page * PAGE_SIZE;
  if (start >= filtered.length) return [];
  const results: MediaResult[] = [];
  for (const movie of filtered.slice(start, start + PAGE_SIZE)) {
    const item = toMovieResult(movie);
    if (item) results.push(item);
  }
  return results;
}

async function getSeriesByCategory(categoryId: string, page: number): Promise<MediaResult[]> {
  const allSeries = await getAllSeries();
  const filtered = allSeries.filter((series) => getCategoryIds(series).has(categoryId));
  const start = page * PAGE_SIZE;
  if (start >= filtered.length) return [];
  const results: MediaResult[] = [];
  for (const series of filtered.slice(start, start + PAGE_SIZE)) {
    const item = toSeriesResult(series);
    if (item) results.push(item);
  }
  return results;
}

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  const movieCategories = await getMovieCategories();
  for (const category of movieCategories.slice(0, 4)) {
    results.push(...(await getMoviesByCategory(category.id, 0)));
  }
  const seriesCategories = await getSeriesCategories();
  for (const category of seriesCategories.slice(0, 4)) {
    results.push(...(await getSeriesByCategory(category.id, 0)));
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  if (query.length < 2) return [];
  const results: MediaResult[] = [];
  const queryLower = query.toLowerCase();
  const allMovies = await getAllMovies();
  for (const movie of allMovies) {
    const rawName = movie.name ?? '';
    if (rawName.toLowerCase().includes(queryLower)) {
      const item = toMovieResult(movie);
      if (item) results.push(item);
    }
  }
  const allSeries = await getAllSeries();
  for (const series of allSeries) {
    const rawName = series.name ?? '';
    if (rawName.toLowerCase().includes(queryLower)) {
      const item = toSeriesResult(series);
      if (item) results.push(item);
    }
  }
  return results;
}

async function fetchStreamUrl(type: 'movie' | 'series', id: string): Promise<string> {
  const res = await client.get<{ stream_url?: string }>(MAIN_URL + '/api_proxy.php', {
    params: { action: 'get_stream_url', type, id },
  });
  const streamUrl = res.data?.stream_url;
  if (!streamUrl) throw new Error(`No stream URL for ${type} id=${id}`);
  return streamUrl;
}

async function loadMovie(id: string): Promise<LoadResult> {
  const infoRes = await client.get<{ info?: VodInfo }>(MAIN_URL + '/api_proxy.php', {
    params: { action: 'get_vod_info', vod_id: id },
  });
  const info = infoRes.data?.info ?? {};
  const rawTitle = info.name ?? 'Título indisponível';
  const title = cleanDisplayTitle(rawTitle);
  const poster = fixImageUrl(info.cover_big);
  const plot = info.plot && info.plot !== '' ? info.plot : 'Sinopse não disponível.';
  const videoUrl = await fetchStreamUrl('movie', id);
  return {
    url: MAIN_URL + '/movie?id=' + id,
    title,
    description: plot,
    poster,
    data: videoUrl,
    type: 'Movie',
  };
}

async function fetchSeriesEpisodes(id: string): Promise<{ title: string; plot?: string; poster?: string; episodes: Episode[] }> {
  const infoRes = await client.get<SeriesInfoResponse>(MAIN_URL + '/api_proxy.php', {
    params: { action: 'get_series_info', series_id: id },
  });
  const info = infoRes.data?.info ?? {};
  const rawTitle = info.name ?? 'Título indisponível';
  const title = cleanDisplayTitle(rawTitle);
  const plot = info.plot && info.plot !== '' ? info.plot : 'Sinopse não disponível.';
  const poster = fixImageUrl(info.cover);
  const episodes: Episode[] = [];
  const episodesJson = infoRes.data?.episodes ?? {};
  for (const seasonKey of Object.keys(episodesJson)) {
    const seasonNum = parseInt(seasonKey, 10);
    if (Number.isNaN(seasonNum)) continue;
    const seasonArray = episodesJson[seasonKey] ?? [];
    for (const ep of seasonArray) {
      const epId = String(ep.id);
      const videoUrl = await fetchStreamUrl('series', epId);
      episodes.push({
        season: seasonNum,
        episode: ep.episode_num,
        name: ep.title,
        url: videoUrl,
        data: videoUrl,
      });
    }
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { title, plot, poster, episodes };
}

async function loadSeries(id: string): Promise<LoadResult> {
  const { title, plot, poster, episodes } = await fetchSeriesEpisodes(id);
  if (episodes.length === 0) throw new Error(`No episodes found for series id=${id}`);
  return {
    url: MAIN_URL + '/series?id=' + id,
    title,
    description: plot,
    poster,
    data: 'series?id=' + id,
    type: 'TvSeries',
    episodes,
  };
}

function stripToPath(url: string): string {
  return url
    .replace(/^https?:\/\/streamflix\.live\//, '')
    .replace(/^streamflix\.live\//, '')
    .replace(/^https?:\/\/[^/]+\//, '');
}

async function load(url: string): Promise<LoadResult> {
  let cleanUrl = stripToPath(url);
  if (cleanUrl.startsWith('movie?id=')) {
    return loadMovie(cleanUrl.substring('movie?id='.length));
  }
  if (cleanUrl.startsWith('series?id=')) {
    return loadSeries(cleanUrl.substring('series?id='.length));
  }
  // Accept bare numeric ids as movie ids when the prefix was lost.
  if (/^\d+$/.test(cleanUrl.trim())) {
    return loadMovie(cleanUrl.trim());
  }
  throw new Error(`Unsupported StreamFlix URL: ${url}`);
}

/** Ports the Kotlin tkhd-box scan: fetches the first bytes of the file and
 *  reads the fixed-point width/height to derive a quality label. */
async function sniffQuality(streamUrl: string): Promise<string> {
  try {
    const res = await axios.get<ArrayBuffer>(streamUrl, {
      headers: {
        Range: 'bytes=0-5242880',
        'User-Agent': UA,
        Referer: MAIN_URL,
      },
      responseType: 'arraybuffer',
      timeout: TIMEOUT,
    });
    const bytes = new Uint8Array(res.data);
    for (let i = 0; i < bytes.length - 20; i++) {
      if (bytes[i] === 0x74 && bytes[i + 1] === 0x6b && bytes[i + 2] === 0x68 && bytes[i + 3] === 0x64) {
        for (let offset = 48; offset <= 80; offset++) {
          if (i + offset + 8 <= bytes.length) {
            const widthFixed =
              bytes[i + offset] * 16777216 +
              bytes[i + offset + 1] * 65536 +
              bytes[i + offset + 2] * 256 +
              bytes[i + offset + 3];
            const heightFixed =
              bytes[i + offset + 4] * 16777216 +
              bytes[i + offset + 5] * 65536 +
              bytes[i + offset + 6] * 256 +
              bytes[i + offset + 7];
            const width = Math.round(widthFixed / 65536);
            const height = Math.round(heightFixed / 65536);
            if (width >= 640 && width <= 7680 && height >= 360 && height <= 4320) {
              const pixels = width * height;
              if (pixels >= 6000000) return '4K';
              if (pixels >= 1400000) return '1080p';
              if (pixels >= 700000) return '720p';
              return '480p';
            }
          }
        }
        break;
      }
    }
  } catch {
    // Fall through to unknown quality.
  }
  return '?';
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let streamUrl = data;
  if (!/^https?:\/\//.test(data)) {
    const ref = stripToPath(data);
    if (ref.startsWith('series?id=')) {
      const id = ref.substring('series?id='.length);
      const { episodes } = await fetchSeriesEpisodes(id);
      const match =
        season !== undefined && episode !== undefined
          ? (episodes.find((e) => e.season === season && e.episode === episode) ?? episodes[0])
          : episodes[0];
      if (!match?.url) throw new Error(`Episode not found for data: ${data}`);
      streamUrl = match.url;
    } else if (ref.startsWith('movie?id=')) {
      streamUrl = await fetchStreamUrl('movie', ref.substring('movie?id='.length));
    } else if (/^\d+$/.test(ref.trim())) {
      streamUrl = await fetchStreamUrl('movie', ref.trim());
    } else {
      throw new Error(`Unsupported StreamFlix data: ${data}`);
    }
  }

  const isHls = streamUrl.includes('.m3u8') || streamUrl.includes('/hls/');
  const quality = isHls ? 'auto' : await sniffQuality(streamUrl);
  return [
    {
      url: streamUrl,
      quality,
      type: isHls ? 'hls' : 'mp4',
      headers: {
        'User-Agent': UA,
        Referer: MAIN_URL,
      },
      subtitles: [],
      provider: PROVIDER,
    },
  ];
}

export const streamFlixScraper: ProviderScraper = {
  id: 'StreamFlix',
  name: 'StreamFlix',
  language: 'pt',
  types: ['Movie', 'TvSeries'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
