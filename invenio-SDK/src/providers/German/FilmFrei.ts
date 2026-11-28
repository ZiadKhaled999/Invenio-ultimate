// Port of kotlin-source/German/FilmFrei.kt
// (class FilmFrei, display name "FilmFrei24").
//
// Faithfully ported: getMainPage (hero films JSON embedded in homepage
// script), search (filter the full film list by query), load (movie by
// title -> video URL), and loadLinks which emits the data URL directly as a
// StreamResult.
//
// Port-arounds:
// - Kotlin parseJson<MovieList> from inline JS => TS regex extraction of the
//   JSON array string and JSON.parse.
// - Kotlin AppUtils.toJson for stream links => TS JSON string (the data field
//   for direct-URL movies is the URL itself).
// - loadLinks uses newExtractorLink => TS StreamResult with direct URL.
// - tags/addScore from load(): LoadResult has no such fields, dropped.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'FilmFrei';
const PROVIDER_NAME = 'FilmFrei24';

const MAIN_URL = 'https://filmfrei24.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

interface Movie {
  id: number;
  title: string;
  upload_date: string;
  thumbnail: string;
  banner: string;
  logo: string;
  video: string;
  language: string;
  duration: string;
  year: unknown;
  genres: string[];
  tmdb_rating?: number | null;
  tmdb_votes: number;
}

async function loadMovies(type = 'ALL_FILMS'): Promise<Movie[]> {
  const res = await axios.get<string>(MAIN_URL, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const doc = typeof res.data === 'string' ? res.data : String(res.data ?? '');

  // Extract the JSON array after "const $type =" up to the terminating ";"
  const afterMarker = `const ${type}`;
  const startIndex = doc.indexOf(afterMarker);
  if (startIndex < 0) return [];

  const afterMarkerText = doc.slice(startIndex + afterMarker.length);
  const eqIndex = afterMarkerText.indexOf('=');
  if (eqIndex < 0) return [];

  const afterEq = afterMarkerText.slice(eqIndex + 1);
  const semicolonIndex = afterEq.indexOf(';');
  const jsonStr = afterEq.slice(0, semicolonIndex >= 0 ? semicolonIndex : undefined).trim();

  try {
    return JSON.parse(jsonStr) as Movie[];
  } catch {
    return [];
  }
}

function resolveUrl(url: string | undefined, base: string): string {
  if (!url) return base;
  try {
    return new URL(url.trim(), base).href;
  } catch {
    return url;
  }
}

function movieToResult(movie: Movie): MediaResult {
  return {
    name: movie.title,
    url: `${MAIN_URL}/player/?s=${encodeURIComponent(movie.title)}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: resolveUrl(movie.thumbnail, MAIN_URL),
    year: {}.toString.call(movie.year) === '[object Number]'
      ? parseInt(String(movie.year), 10)
      : typeof movie.year === 'string'
        ? parseInt(movie.year, 10)
        : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const movies = await loadMovies('HERO_FILMS');
  return movies.map(movieToResult);
}

async function search(query: string): Promise<MediaResult[]> {
  const allMovies = await loadMovies();
  return allMovies
    .filter((m) => m.title.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (b.tmdb_rating ?? 0) - (a.tmdb_rating ?? 0))
    .map(movieToResult);
}

async function load(url: string): Promise<LoadResult> {
  const urlObj = new URL(url);
  const title = urlObj.searchParams.get('s') ?? '';
  const movies = await loadMovies();
  const movie = movies.find((m) => m.title === title);
  if (!movie) {
    throw new Error(`Film not found: ${title}`);
  }

  return {
    url,
    title: movie.title,
    poster: resolveUrl(movie.banner, MAIN_URL),
    year: typeof movie.year === 'number'
      ? movie.year
      : typeof movie.year === 'string'
        ? parseInt(movie.year, 10)
        : undefined,
    data: movie.video,
    type: 'Movie',
  };
}

function streamTypeForUrl(url: string): 'hls' | 'mp4' {
  return url.includes('.m3u8') ? 'hls' : 'mp4';
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  return [
    {
      url: data,
      quality: 'Unknown',
      type: streamTypeForUrl(data),
      headers: { Referer: `${MAIN_URL}/`, 'User-Agent': UA },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const filmFreiScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
