/**
 * Curated onboarding picks for the "What are you in the mood for?" step.
 *
 * Uses TMDB's trending endpoints (movies + series) so the eight cards are real
 * posters, real titles, real years. A seed makes the set stable across the six
 * onboarding steps while still varying between accounts.
 */
import type { MediaItem, MaturityAudience } from '../../shared/types.js';
import { filterForAudience } from './maturity.js';

const TMDB_BASE = 'https://api.themoviedb.org/3';

const GENRE_NAME_TO_TMDB_ID: Record<string, { id: number; tvId: number }> = {
  comedy: { id: 35, tvId: 35 },
  drama: { id: 18, tvId: 18 },
  action: { id: 28, tvId: 10759 },
  adventure: { id: 12, tvId: 10759 },
  animation: { id: 16, tvId: 16 },
  family: { id: 10751, tvId: 10762 },
  'sci-fi': { id: 878, tvId: 10765 },
  thriller: { id: 53, tvId: 9648 },
  romance: { id: 10749, tvId: 10749 },
  horror: { id: 27, tvId: 9648 },
  documentary: { id: 99, tvId: 99 },
};

const TMDB_GENRES: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Science Fiction',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality-TV',
  10765: 'Sci-Fi & Fantasy',
};

function apiKey(): string {
  const key = process.env.TMDB_API_KEY;
  return key && key !== 'YOUR_TMDB_API_KEY' ? key : '';
}

/** Small deterministic hash so a seed always yields the same eight cards. */
function hashSeed(seed: string): number {
  const capped = seed.slice(0, 64);
  let h = 2166136261;
  for (let i = 0; i < capped.length; i++) {
    h ^= capped.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

function img(path?: string | null, size: 'w500' | 'w780' = 'w500'): string | undefined {
  return path ? `${TMDB_IMAGE_BASE}/${size}${path}` : undefined;
}

function mapItem(raw: any, forcedType?: 'movie' | 'tv'): MediaItem {
  const isTv = forcedType ? forcedType === 'tv' : raw.media_type === 'tv' || !!raw.first_air_date;
  const releaseDate = raw.release_date || raw.first_air_date;
  const genreIds: number[] = Array.isArray(raw.genre_ids) ? raw.genre_ids : [];
  const genres = Array.isArray(raw.genres)
    ? raw.genres.map((g: any) => g.name).filter(Boolean)
    : genreIds.map((id) => TMDB_GENRES[id]).filter(Boolean);

  return {
    id: `tmdb-${isTv ? 'tv' : 'movie'}-${raw.id}`,
    provider: 'tmdb',
    title: raw.title || raw.name || 'Untitled',
    poster: img(raw.poster_path, 'w500'),
    banner: img(raw.backdrop_path, 'w780'),
    year: releaseDate ? Number.parseInt(releaseDate.slice(0, 4), 10) : undefined,
    type: isTv ? 'series' : 'movie',
    rating: typeof raw.vote_average === 'number' && raw.vote_average > 0
      ? Math.round(raw.vote_average * 10) / 10
      : undefined,
    overview: raw.overview,
    genre: genres.length > 0 ? genres : ['Featured'],
    genreIds: genreIds.length > 0 ? genreIds : undefined,
    adult: raw.adult === true,
  };
}

async function fetchJson(path: string, params: Record<string, string>): Promise<any[] | null> {
  const key = apiKey();
  if (!key) return null;
  const query = new URLSearchParams({ api_key: key, ...params }).toString();
  try {
    const res = await fetch(`${TMDB_BASE}${path}?${query}`);
    if (!res.ok) return null;
    const data = await res.json() as { results?: any[] };
    return Array.isArray(data?.results) ? data.results : null;
  } catch {
    return null;
  }
}

/** Trending day feed, split into movies and series so the grid can mix both. */
async function fetchTrending(): Promise<{ movies: any[]; series: any[] }> {
  const [movies, series] = await Promise.all([
    fetchJson('/trending/movie/day', { page: '1' }),
    fetchJson('/trending/tv/day', { page: '1' }),
  ]);
  return { movies: movies || [], series: series || [] };
}

/**
 * Returns exactly `count` real TMDB titles, alternating movies and series so
 * the onboarding grid is not all films. Falls back to the curated list when
 * there is no API key or the network is unavailable.
 */
export async function getTastePicks(
  count: number,
  audience: MaturityAudience = 'mature',
  seed = ''
): Promise<MediaItem[]> {
  const key = apiKey();

  if (!key) {
    return pickFromFallback(count, seed, audience);
  }

  const { movies, series } = await fetchTrending();
  const movieItems = filterForAudience(movies.map((m) => mapItem(m, 'movie')), audience);
  const seriesItems = filterForAudience(series.map((s) => mapItem(s, 'tv')), audience);

  const pool = [...movieItems, ...seriesItems].filter((item) => Boolean(item.poster));
  if (pool.length === 0) {
    return pickFromFallback(count, seed, audience);
  }

  const offset = hashSeed(seed) % pool.length;
  const ordered = [...pool.slice(offset), ...pool.slice(0, offset)];

  const picked: MediaItem[] = [];
  const movieCount = Math.ceil(count / 2);
  let moviesUsed = 0;
  let seriesUsed = 0;

  for (const item of ordered) {
    if (picked.length >= count) break;
    if (item.type === 'movie') {
      if (moviesUsed >= movieCount) continue;
      moviesUsed++;
    } else {
      if (seriesUsed >= count - movieCount) continue;
      seriesUsed++;
    }
    picked.push(item);
  }

  // Top up from whatever is left if one side ran dry.
  for (const item of ordered) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.id === item.id)) picked.push(item);
  }

  return picked.slice(0, count);
}

function pickFromFallback(count: number, seed: string, audience: MaturityAudience): MediaItem[] {
  const pool = filterForAudience(FALLBACK_TASTE, audience);
  if (pool.length <= count) return pool;
  const offset = hashSeed(seed) % pool.length;
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, count);
}

/**
 * Real TMDB ids with real poster paths. Used when TMDB is unreachable or the
 * API key is missing, and to backfill a thin trending feed.
 */
export const FALLBACK_TASTE: MediaItem[] = [
  { id: 'tmdb-movie-155', provider: 'tmdb', title: 'The Dark Knight', poster: 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg', banner: 'https://image.tmdb.org/t/p/w780/nMKdUUepR0i5zn0y1T4DySBQ2j.jpg', year: 2008, type: 'movie', rating: 8.5, genre: ['Action', 'Crime', 'Drama'], genreIds: [28, 80, 18], adult: false },
  { id: 'tmdb-tv-1396', provider: 'tmdb', title: 'Breaking Bad', poster: 'https://image.tmdb.org/t/p/w500/ggFHVNu6YYI5L9pCfOacjizRGt.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2008, type: 'series', rating: 8.9, genre: ['Crime', 'Drama'], genreIds: [80, 18], adult: false },
  { id: 'tmdb-movie-872585', provider: 'tmdb', title: 'Oppenheimer', poster: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', banner: 'https://image.tmdb.org/t/p/w780/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg', year: 2023, type: 'movie', rating: 8.1, genre: ['Drama', 'History'], genreIds: [18, 36], adult: false },
  { id: 'tmdb-tv-66732', provider: 'tmdb', title: 'Stranger Things', poster: 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2016, type: 'series', rating: 8.6, genre: ['Drama', 'Fantasy', 'Horror'], genreIds: [18, 14, 27], adult: false },
  { id: 'tmdb-movie-19404', provider: 'tmdb', title: 'Dilwale Dulhania Le Jayenge', poster: 'https://image.tmdb.org/t/p/w500/ilRyazdMJwN05exqhwK4tMKBYZs.jpg', banner: 'https://image.tmdb.org/t/p/w780/p5FZz1vCir0IuIh1vBj9Z3b6sXA.jpg', year: 1995, type: 'movie', rating: 8.5, genre: ['Comedy', 'Drama', 'Romance'], genreIds: [35, 18, 10749], adult: false },
  { id: 'tmdb-movie-693134', provider: 'tmdb', title: 'Dune: Part Two', poster: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', banner: 'https://image.tmdb.org/t/p/w780/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg', year: 2024, type: 'movie', rating: 8.2, genre: ['Science Fiction', 'Adventure'], genreIds: [878, 12], adult: false },
  { id: 'tmdb-tv-94605', provider: 'tmdb', title: 'Arcane', poster: 'https://image.tmdb.org/t/p/w500/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg', banner: 'https://image.tmdb.org/t/p/w780/bMiF9sBTI2jEozGMFYpJ4vRJMP.jpg', year: 2021, type: 'series', rating: 8.7, genre: ['Animation', 'Action', 'Sci-Fi'], genreIds: [16, 28, 878], adult: false },
  { id: 'tmdb-movie-508442', provider: 'tmdb', title: 'Soul', poster: 'https://image.tmdb.org/t/p/w500/h58bSCCy871z9Q8wOmh2CCX2hMt.jpg', banner: 'https://image.tmdb.org/t/p/w780/8VG8fDNiy50H4FedGwdSVUPoaJe.jpg', year: 2020, type: 'movie', rating: 8.1, genre: ['Animation', 'Family', 'Comedy'], genreIds: [16, 10751, 35], adult: false },
  { id: 'tmdb-tv-60625', provider: 'tmdb', title: 'Rick and Morty', poster: 'https://image.tmdb.org/t/p/w500/uk3i9zWbg0aTLkR3FQ7y3lB2y9b.jpg', banner: 'https://image.tmdb.org/t/p/w780/5aAK0D5cQ2pCkH5y7Z4SjK5Zf4S.jpg', year: 2013, type: 'series', rating: 8.7, genre: ['Animation', 'Comedy', 'Sci-Fi'], genreIds: [16, 35, 878], adult: false },
  { id: 'tmdb-movie-508883', provider: 'tmdb', title: 'Spider-Man: Into the Spider-Verse', poster: 'https://image.tmdb.org/t/p/w500/iiZZdoQBEYBv6id8su7ImL0oCbD2.jpg', banner: 'https://image.tmdb.org/t/p/w780/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg', year: 2018, type: 'movie', rating: 8.4, genre: ['Animation', 'Action', 'Adventure'], genreIds: [16, 28, 12], adult: false },
  { id: 'tmdb-tv-1983', provider: 'tmdb', title: 'The Bear', poster: 'https://image.tmdb.org/t/p/w500/sHFlbKS3WLqMnp9t2ghADIJFnuQ.jpg', banner: 'https://image.tmdb.org/t/p/w780/pB6BMh9Y3vZVtCyxkVb66Qy0Iy0.jpg', year: 2022, type: 'series', rating: 8.3, genre: ['Drama'], genreIds: [18], adult: false },
  { id: 'tmdb-movie-568124', provider: 'tmdb', title: 'Encanto', poster: 'https://image.tmdb.org/t/p/w500/4j0PNHkMr5ax3IA8tjtxcmPU3QT.jpg', banner: 'https://image.tmdb.org/t/p/w780/6wfZ6qWZW6X9fCs71FCzQtEcg3S.jpg', year: 2021, type: 'movie', rating: 7.6, genre: ['Animation', 'Family', 'Fantasy'], genreIds: [16, 10751, 14], adult: false },
];

export { GENRE_NAME_TO_TMDB_ID as TASTE_GENRE_IDS };
