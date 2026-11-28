// Port of kotlin-source/German/EinschaltenInProvider.kt
// (class EinschaltenInProvider, display name "EinschaltenIn").
//
// Faithfully ported: getMainPage (API movie listing by order), search (API
// search endpoint returning movies), load (single movie detail), and
// loadLinks which routes the stream URL through extractStream().
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) -> TS extractStream(url, referer);
//   when the host is not recognised, UnsupportedHostError is caught, warned,
//   and the stream is returned as a direct StreamResult so playback still
//   works for direct .mp4/.m3u8 links.
// - addScore / score from load(): LoadResult has no score field, dropped.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'EinschaltenInProvider';
const PROVIDER_NAME = 'EinschaltenIn';

const MAIN_URL = 'https://einschalten.in';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf sections from the Kotlin source.
const MAIN_PAGE_SECTIONS: { id: string; name: string }[] = [
  { id: 'new', name: 'Neue Filme' },
  { id: 'added', name: 'Zuletzt hinzugefügte Filme' },
];

interface MovieItem {
  id: number;
  title: string;
  releaseDate: string;
  posterPath: string;
  voteAverage: number;
  overview?: string | null;
  runtime?: number | null;
}

interface Pagination {
  hasMore: boolean;
  currentPage: number;
}

interface Response {
  data: MovieItem[];
  pagination: Pagination;
}

interface StreamSource {
  releaseName: string;
  streamUrl: string;
}

function getImageUrl(fileWithLeadingSlash: string): string {
  const file = fileWithLeadingSlash.replace(/^\/+/, '');
  return `${MAIN_URL}/api/image/poster/${file}`;
}

function movieToResult(movie: MovieItem): MediaResult {
  return {
    name: movie.title,
    url: `${MAIN_URL}/movies/${movie.id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: getImageUrl(movie.posterPath),
    year: movie.releaseDate?.slice(0, 4)
      ? parseInt(movie.releaseDate.slice(0, 4), 10)
      : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const { id } of MAIN_PAGE_SECTIONS) {
    try {
      const res = await axios.get<Response>(`${MAIN_URL}/api/movies?order=${id}`, {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
      });
      const items = res.data?.data ?? [];
      for (const movie of items) {
        results.push(movieToResult(movie));
      }
    } catch {
      // Skip sections that fail to load.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.post<Response>(
    `${MAIN_URL}/api/search`,
    new URLSearchParams({
      pageNumber: '0',
      pageSize: '32',
      query,
    }).toString(),
    {
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/json',
      },
      timeout: TIMEOUT,
    }
  );
  const items = res.data?.data ?? [];
  return items.map(movieToResult);
}

async function load(url: string): Promise<LoadResult> {
  const movieId = url.split('/').pop()!;
  const res = await axios.get<MovieItem>(`${MAIN_URL}/api/movies/${movieId}`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const movie = res.data;
  return {
    url,
    title: movie.title,
    description: movie.overview ?? undefined,
    poster: getImageUrl(movie.posterPath),
    year: movie.releaseDate?.slice(0, 4)
      ? parseInt(movie.releaseDate.slice(0, 4), 10)
      : undefined,
    data: url,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const id = data.split('/').pop()!;
  const res = await axios.get<StreamSource>(`${MAIN_URL}/api/movies/${id}/watch`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const streamUrl = res.data?.streamUrl;
  if (!streamUrl) return [];

  try {
    const extracted = await extractStream(streamUrl, `${MAIN_URL}/`);
    return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
  } catch {
    // If no registered extractor matches, treat the URL as a direct stream.
    console.warn(`[EinschaltenIn] unsupported host, using direct link: ${streamUrl}`);
    const isHls = /\.m3u8(\?|#|$)/i.test(streamUrl);
    return [
      {
        url: streamUrl,
        quality: isHls ? 'Auto' : 'HD',
        type: isHls ? 'hls' : 'mp4',
        headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }
}

export const einschaltenInProviderScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
