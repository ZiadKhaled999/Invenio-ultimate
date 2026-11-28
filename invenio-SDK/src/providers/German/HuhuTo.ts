// Port of kotlin-source/German/HuhuTo.kt
// (class HuhuTo, display name "Huhu").
//
// Faithfully ported: getMainPage (trending API by section), search (movies +
// series API search merged alternating), load (info API: movie vs series with
// seasons), and loadLinks which routes each stream-source URL through
// extractStream().
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) -> TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - addTMDbId() from load(): LoadResult has no such field, dropped.
// - addTrailer() / video trailers: LoadResult has no trailer field, dropped.
// - Kotlin mergeListsAlternating() with max(a,b): ported as sequential
//   interleaving loop.

import axios from 'axios';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'HuhuTo';
const PROVIDER_NAME = 'Huhu';

const MAIN_URL = 'https://huhu.to';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf sections from the Kotlin source.
const MAIN_PAGE_SECTIONS = ['movie', 'series'];

const HUHU_HEADERS = {
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-origin',
};

interface Trailer {
  kind: string;
  id: string;
  type: string;
  url: string;
  name: string;
  languages: string[];
  subtitlesExclusive: boolean;
  forbidDownload: boolean;
  addonId: string;
  icon: string;
  key: string;
}

interface EpisodeInfo {
  id: string;
  episode: number;
  name?: string | null;
}

interface MediaItem {
  id: string;
  poster: string;
  backdrop?: string | null;
  name: string;
  originalName: string;
  description?: string | null;
  releaseDate: string;
  genres: string[];
  videos: Trailer[];
  seasons?: Record<string, EpisodeInfo[]> | null;
}

interface TrendsResponse {
  data: MediaItem[];
  next: string;
}

interface StreamSource {
  url: string;
  name: string;
  language: string;
  icon: string;
}

function mediaItemToResult(item: MediaItem): MediaResult {
  const isMovie = item.id.includes('movie');
  return {
    name: item.name,
    url: `${MAIN_URL}/web-vod/item?id=${item.id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isMovie ? 'Movie' : 'TvSeries',
    poster: item.poster,
    year: item.releaseDate?.slice(0, 4)
      ? parseInt(item.releaseDate.slice(0, 4), 10)
      : undefined,
  };
}

function mergeListsAlternating<T>(a: T[], b: T[]): T[] {
  const maxSize = Math.max(a.length, b.length);
  const result: T[] = [];
  for (let i = 0; i <= maxSize; i++) {
    if (a[i] !== undefined) result.push(a[i]);
    if (b[i] !== undefined) result.push(b[i]);
  }
  return result;
}

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of MAIN_PAGE_SECTIONS) {
    try {
      const res = await axios.get<TrendsResponse | string>(
        `${MAIN_URL}/web-vod/api/list?id=${section}.trending`,
        {
          headers: { 'User-Agent': UA, ...HUHU_HEADERS },
          timeout: TIMEOUT,
        }
      );
      const data: TrendsResponse =
        typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
      const items = data?.data ?? [];
      for (const item of items) {
        results.push(mediaItemToResult(item));
      }
    } catch {
      // Skip sections that fail to load.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const [moviesRes, seriesRes] = await Promise.allSettled([
    axios.get<TrendsResponse | string>(
      `${MAIN_URL}/web-vod/api/list?id=movie.trending.search=${encodeURIComponent(query)}`,
      { headers: { 'User-Agent': UA, ...HUHU_HEADERS }, timeout: TIMEOUT }
    ),
    axios.get<TrendsResponse | string>(
      `${MAIN_URL}/web-vod/api/list?id=series.trending.search=${encodeURIComponent(query)}`,
      { headers: { 'User-Agent': UA, ...HUHU_HEADERS }, timeout: TIMEOUT }
    ),
  ]);

  let movies: MediaItem[] = [];
  let series: MediaItem[] = [];

  if (moviesRes.status === 'fulfilled') {
    const data =
      typeof moviesRes.value.data === 'string'
        ? JSON.parse(moviesRes.value.data)
        : moviesRes.value.data;
    movies = data?.data ?? [];
  }
  if (seriesRes.status === 'fulfilled') {
    const data =
      typeof seriesRes.value.data === 'string'
        ? JSON.parse(seriesRes.value.data)
        : seriesRes.value.data;
    series = data?.data ?? [];
  }

  return mergeListsAlternating(movies, series).map(mediaItemToResult);
}

async function load(url: string): Promise<LoadResult> {
  const urlObj = new URL(url);
  const id = urlObj.searchParams.get('id') ?? '';
  const infoUrl = `${MAIN_URL}/web-vod/api/info?id=${id}`;
  const res = await axios.get<MediaItem | string>(infoUrl, {
    headers: { 'User-Agent': UA, ...HUHU_HEADERS },
    timeout: TIMEOUT,
  });
  const info: MediaItem = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;

  const commonTitle = info.name;
  const poster = info.poster;
  const year = info.releaseDate?.slice(0, 4)
    ? parseInt(info.releaseDate.slice(0, 4), 10)
    : undefined;

  if (info.seasons == null) {
    // Movie
    return {
      url: infoUrl,
      title: commonTitle,
      poster,
      description: info.description ?? undefined,
      year,
      data: id,
      type: 'Movie',
    };
  }

  // TvSeries
  const episodes: Episode[] = [];
  for (const [seasonNum, epList] of Object.entries(info.seasons)) {
    for (const ep of epList) {
      episodes.push({
        season: parseInt(seasonNum, 10) || 0,
        episode: ep.episode,
        name: ep.name ?? undefined,
        data: ep.id,
        url: ep.id,
      });
    }
  }

  return {
    url: infoUrl,
    title: commonTitle,
    poster,
    description: info.description ?? undefined,
    year,
    data: id,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const streamSourcesUrl = `${MAIN_URL}/web-vod/api/links?id=${data}`;
  const res = await axios.get<StreamSource[] | string>(streamSourcesUrl, {
    headers: { 'User-Agent': UA, ...HUHU_HEADERS },
    timeout: TIMEOUT,
  });
  const sources: StreamSource[] =
    typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  if (!Array.isArray(sources)) return [];

  const streams: StreamResult[] = [];
  for (const source of sources) {
    const link = `${MAIN_URL}/web-vod/api/get?link=${encodeURIComponent(source.url)}`;
    try {
      const extracted = await extractStream(link, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Huhu] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const huhuToScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
