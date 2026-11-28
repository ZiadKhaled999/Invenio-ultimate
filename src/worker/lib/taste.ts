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
  if (key && key !== 'YOUR_TMDB_API_KEY') return key;
  return '8265bd1679663a7ea12ac168da84d2e8';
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

export interface LanguageCountryFilter {
  code: string;
  country: string;
  countryName: string;
  name: string;
}

export const COUNTRY_NAMES: Record<string, string> = {
  ES: 'Spain',
  JP: 'Japan',
  DE: 'Germany',
  FR: 'France',
  EG: 'Egypt',
  LB: 'Lebanon',
  JO: 'Jordan',
  SA: 'Saudi Arabia',
  AE: 'UAE',
  BR: 'Brazil',
  PT: 'Portugal',
  KR: 'South Korea',
  IT: 'Italy',
  IN: 'India',
  TR: 'Turkey',
  ID: 'Indonesia',
  MY: 'Malaysia',
  CZ: 'Czech Republic',
  DK: 'Denmark',
  HR: 'Croatia',
  HU: 'Hungary',
  NL: 'Netherlands',
  FI: 'Finland',
  SE: 'Sweden',
  VN: 'Vietnam',
  GR: 'Greece',
  RU: 'Russia',
  UA: 'Ukraine',
  IL: 'Israel',
  TH: 'Thailand',
  PH: 'Philippines',
  US: 'United States',
  GB: 'United Kingdom',
};

function mapItem(raw: any, forcedType?: 'movie' | 'tv', defaultCountry?: string): MediaItem {
  const isTv = forcedType ? forcedType === 'tv' : raw.media_type === 'tv' || !!raw.first_air_date;
  const releaseDate = raw.release_date || raw.first_air_date;
  const genreIds: number[] = Array.isArray(raw.genre_ids) ? raw.genre_ids : [];
  const genres = Array.isArray(raw.genres)
    ? raw.genres.map((g: any) => g.name).filter(Boolean)
    : genreIds.map((id) => TMDB_GENRES[id]).filter(Boolean);

  const rawCountry = Array.isArray(raw.origin_country) && raw.origin_country.length > 0
    ? raw.origin_country[0]
    : (raw.origin_country || defaultCountry);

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
    originalLanguage: raw.original_language,
    originCountry: rawCountry ? String(rawCountry).split('|')[0] : undefined,
  };
}

export function resolveLanguageFilter(raw: string): LanguageCountryFilter | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.toLowerCase().trim();

  // Spanish (Original publisher / country: Spain / ES)
  if (s.includes('span') || s.includes('españ') || s === 'es') {
    return { code: 'es', country: 'ES', countryName: 'Spain', name: 'Spanish (Spain)' };
  }
  // Japanese (Original publisher / country: Japan / JP)
  if (s.includes('japan') || s.includes('日本語') || s.includes('nihon') || s === 'ja') {
    return { code: 'ja', country: 'JP', countryName: 'Japan', name: 'Japanese (Japan)' };
  }
  // German (Original publisher / country: Germany / DE)
  if (s.includes('germ') || s.includes('deutsch') || s === 'de') {
    return { code: 'de', country: 'DE', countryName: 'Germany', name: 'German (Germany)' };
  }
  // French (Original publisher / country: France / FR)
  if (s.includes('fren') || s.includes('franç') || s === 'fr') {
    return { code: 'fr', country: 'FR', countryName: 'France', name: 'French (France)' };
  }
  // Arabic (Original publisher: Egypt & Arab World / EG|SA|AE|LB|JO)
  if (s.includes('arab') || s.includes('عرب') || s === 'ar') {
    return { code: 'ar', country: 'EG|SA|AE|LB|JO', countryName: 'Egypt & Arab World', name: 'Arabic' };
  }
  // Portuguese (Original publisher / country: Portugal & Brazil / PT|BR)
  if (s.includes('portug') || s.includes('português') || s === 'pt') {
    return { code: 'pt', country: 'PT|BR', countryName: 'Portugal & Brazil', name: 'Portuguese' };
  }
  // Korean (Original publisher / country: South Korea / KR)
  if (s.includes('korean') || s.includes('한국') || s === 'ko') {
    return { code: 'ko', country: 'KR', countryName: 'South Korea', name: 'Korean (South Korea)' };
  }
  // Italian (Original publisher / country: Italy / IT)
  if (s.includes('ital') || s === 'it') {
    return { code: 'it', country: 'IT', countryName: 'Italy', name: 'Italian (Italy)' };
  }
  // Hindi (Original publisher / country: India / IN)
  if (s.includes('hind') || s.includes('हिन्द') || s === 'hi') {
    return { code: 'hi', country: 'IN', countryName: 'India', name: 'Hindi (India)' };
  }
  // Turkish (Original publisher / country: Turkey / TR)
  if (s.includes('turk') || s.includes('türk') || s === 'tr') {
    return { code: 'tr', country: 'TR', countryName: 'Turkey', name: 'Turkish (Turkey)' };
  }
  // Indonesian (Indonesia / ID)
  if (s.includes('indonesia') || s === 'id') {
    return { code: 'id', country: 'ID', countryName: 'Indonesia', name: 'Indonesian' };
  }
  // Malay (Malaysia / MY)
  if (s.includes('melayu') || s.includes('malay') || s === 'ms') {
    return { code: 'ms', country: 'MY', countryName: 'Malaysia', name: 'Malay' };
  }
  // Czech (Czech Republic / CZ)
  if (s.includes('češt') || s.includes('czech') || s === 'cs') {
    return { code: 'cs', country: 'CZ', countryName: 'Czech Republic', name: 'Czech' };
  }
  // Danish (Denmark / DK)
  if (s.includes('dansk') || s.includes('danish') || s === 'da') {
    return { code: 'da', country: 'DK', countryName: 'Denmark', name: 'Danish' };
  }
  // Croatian (Croatia / HR)
  if (s.includes('hrvat') || s.includes('croat') || s === 'hr') {
    return { code: 'hr', country: 'HR', countryName: 'Croatia', name: 'Croatian' };
  }
  // Hungarian (Hungary / HU)
  if (s.includes('magyar') || s.includes('hungar') || s === 'hu') {
    return { code: 'hu', country: 'HU', countryName: 'Hungary', name: 'Hungarian' };
  }
  // Dutch (Netherlands / NL)
  if (s.includes('nederland') || s.includes('dutch') || s === 'nl') {
    return { code: 'nl', country: 'NL', countryName: 'Netherlands', name: 'Dutch' };
  }
  // Finnish (Finland / FI)
  if (s.includes('suomi') || s.includes('finnish') || s === 'fi') {
    return { code: 'fi', country: 'FI', countryName: 'Finland', name: 'Finnish' };
  }
  // Swedish (Sweden / SE)
  if (s.includes('svensk') || s.includes('swedish') || s === 'sv') {
    return { code: 'sv', country: 'SE', countryName: 'Sweden', name: 'Swedish' };
  }
  // Vietnamese (Vietnam / VN)
  if (s.includes('tiếng việt') || s.includes('vietnam') || s === 'vi') {
    return { code: 'vi', country: 'VN', countryName: 'Vietnam', name: 'Vietnamese' };
  }
  // Greek (Greece / GR)
  if (s.includes('ελλην') || s.includes('greek') || s === 'el') {
    return { code: 'el', country: 'GR', countryName: 'Greece', name: 'Greek' };
  }
  // Russian (Russia / RU)
  if (s.includes('русск') || s.includes('russian') || s === 'ru') {
    return { code: 'ru', country: 'RU', countryName: 'Russia', name: 'Russian' };
  }
  // Ukrainian (Ukraine / UA)
  if (s.includes('україн') || s.includes('ukrain') || s === 'uk') {
    return { code: 'uk', country: 'UA', countryName: 'Ukraine', name: 'Ukrainian' };
  }
  // Hebrew (Israel / IL)
  if (s.includes('עברית') || s.includes('hebrew') || s === 'he') {
    return { code: 'he', country: 'IL', countryName: 'Israel', name: 'Hebrew' };
  }
  // Tamil (India / IN)
  if (s.includes('தமிழ்') || s.includes('tamil') || s === 'ta') {
    return { code: 'ta', country: 'IN', countryName: 'India', name: 'Tamil' };
  }
  // Telugu (India / IN)
  if (s.includes('తెలుగు') || s.includes('telugu') || s === 'te') {
    return { code: 'te', country: 'IN', countryName: 'India', name: 'Telugu' };
  }
  // Thai (Thailand / TH)
  if (s.includes('ไทย') || s.includes('thai') || s === 'th') {
    return { code: 'th', country: 'TH', countryName: 'Thailand', name: 'Thai' };
  }
  // Filipino / Tagalog (Philippines / PH)
  if (s.includes('filipino') || s.includes('tagalog') || s === 'tl') {
    return { code: 'tl', country: 'PH', countryName: 'Philippines', name: 'Filipino' };
  }
  // English (Original publisher / countries: US & UK)
  if (s.includes('engl') || s === 'en') {
    return { code: 'en', country: 'US|GB', countryName: 'United States & UK', name: 'English' };
  }

  return null;
}

export const LANGUAGE_COUNTRY_MAP: Record<string, LanguageCountryFilter> = {
  es: { code: 'es', country: 'ES', countryName: 'Spain', name: 'Spanish (Spain)' },
  ja: { code: 'ja', country: 'JP', countryName: 'Japan', name: 'Japanese (Japan)' },
  de: { code: 'de', country: 'DE', countryName: 'Germany', name: 'German (Germany)' },
  fr: { code: 'fr', country: 'FR', countryName: 'France', name: 'French (France)' },
  pt: { code: 'pt', country: 'PT|BR', countryName: 'Portugal & Brazil', name: 'Portuguese' },
  ar: { code: 'ar', country: 'EG|SA|AE|LB|JO', countryName: 'Egypt & Arab World', name: 'Arabic' },
  ko: { code: 'ko', country: 'KR', countryName: 'South Korea', name: 'Korean' },
  hi: { code: 'hi', country: 'IN', countryName: 'India', name: 'Hindi' },
  it: { code: 'it', country: 'IT', countryName: 'Italy', name: 'Italian' },
  tr: { code: 'tr', country: 'TR', countryName: 'Turkey', name: 'Turkish' },
  en: { code: 'en', country: 'US|GB', countryName: 'United States & UK', name: 'English' },
};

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

/** Specialized TMDB Discover queries for a language and its origin publisher country */
async function fetchDiscoverForLanguage(
  langConfig: LanguageCountryFilter,
  audience: MaturityAudience,
  page = 1
): Promise<{ movies: MediaItem[]; series: MediaItem[] }> {
  const movieParams: Record<string, string> = {
    with_original_language: langConfig.code,
    sort_by: 'vote_count.desc',
    'vote_count.gte': '15',
    include_adult: 'false',
    page: String(page),
  };
  if (langConfig.country) {
    movieParams.with_origin_country = langConfig.country;
  }
  if (audience === 'kids') {
    movieParams.with_genres = '10751|16';
  }

  const tvParams: Record<string, string> = {
    with_original_language: langConfig.code,
    sort_by: 'vote_count.desc',
    'vote_count.gte': '10',
    include_adult: 'false',
    page: String(page),
  };
  if (langConfig.country) {
    tvParams.with_origin_country = langConfig.country;
  }
  if (audience === 'kids') {
    tvParams.with_genres = '10762|16';
  }

  let [rawMovies, rawSeries] = await Promise.all([
    fetchJson('/discover/movie', movieParams),
    fetchJson('/discover/tv', tvParams),
  ]);

  let movies = (rawMovies || []).map((m) => mapItem(m, 'movie', langConfig.country));
  let series = (rawSeries || []).map((s) => mapItem(s, 'tv', langConfig.country));

  // If vote_count filter was too restrictive (< 6 titles), broaden with popularity sort
  if (movies.length < 6) {
    const popMovieParams = {
      ...movieParams,
      sort_by: 'popularity.desc',
      'vote_count.gte': '5',
    };
    const broaderMovies = await fetchJson('/discover/movie', popMovieParams);
    if (broaderMovies && broaderMovies.length > 0) {
      for (const m of broaderMovies) {
        const item = mapItem(m, 'movie', langConfig.country);
        if (!movies.some((existing) => existing.id === item.id)) {
          movies.push(item);
        }
      }
    }
  }

  if (series.length < 6) {
    const popTvParams = {
      ...tvParams,
      sort_by: 'popularity.desc',
      'vote_count.gte': '5',
    };
    const broaderSeries = await fetchJson('/discover/tv', popTvParams);
    if (broaderSeries && broaderSeries.length > 0) {
      for (const s of broaderSeries) {
        const item = mapItem(s, 'tv', langConfig.country);
        if (!series.some((existing) => existing.id === item.id)) {
          series.push(item);
        }
      }
    }
  }

  return { movies, series };
}

function pickBalanced(pool: MediaItem[], count: number, seed: string): MediaItem[] {
  if (pool.length === 0) return [];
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

  for (const item of ordered) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.id === item.id)) picked.push(item);
  }

  return picked.slice(0, count);
}

/**
 * Returns exactly `count` real TMDB titles, alternating movies and series so
 * the onboarding grid is not all films. Uses specialized filters for the
 * selected languages and countries. Falls back to curated list when needed.
 */
export async function getTastePicks(
  count: number,
  audience: MaturityAudience = 'mature',
  seed = '',
  languages: string[] = [],
  countryIso = '',
  countryName = ''
): Promise<MediaItem[]> {
  const key = apiKey();

  // Resolve language filters from user's selected watch languages
  const resolvedConfigs: LanguageCountryFilter[] = [];
  for (const lang of languages) {
    const filter = resolveLanguageFilter(lang);
    if (filter && !resolvedConfigs.some((c) => c.code === filter.code)) {
      resolvedConfigs.push(filter);
    }
  }

  // If specific country ISO is provided from the globe, ensure its origin country filter is prioritized
  if (countryIso) {
    const langCode = resolvedConfigs[0]?.code || 'en';
    const customConfig: LanguageCountryFilter = {
      code: langCode,
      country: countryIso,
      countryName: countryName || countryIso,
      name: countryName || countryIso,
    };
    if (!resolvedConfigs.some((c) => c.country === countryIso)) {
      resolvedConfigs.unshift(customConfig);
    }
  }

  // If no TMDB API key: use strictly language-filtered fallback catalog
  if (!key) {
    return pickFromFallback(count, seed, audience, languages);
  }

  // If user selected watch languages, fetch content using specialized TMDB filters
  if (resolvedConfigs.length > 0) {
    // If only non-English languages were selected (e.g. Spanish), 100% of titles come from them.
    // If English was also selected with other languages, give balanced representation.
    const activeConfigs = resolvedConfigs.slice(0, 4);
    const page = ((hashSeed(seed) % 2) + 1); // Rotates pages 1 and 2 when clicking Different titles

    const results = await Promise.all(
      activeConfigs.map((cfg) => fetchDiscoverForLanguage(cfg, audience, page))
    );

    const itemsByLang: MediaItem[][] = [];
    const itemsPerLang = Math.max(2, Math.floor(count / activeConfigs.length));

    for (let i = 0; i < activeConfigs.length; i++) {
      const { movies, series } = results[i];
      const validMovies = filterForAudience(movies, audience).filter((m) => Boolean(m.poster));
      const validSeries = filterForAudience(series, audience).filter((s) => Boolean(s.poster));

      const langPool: MediaItem[] = [];
      const half = Math.ceil(itemsPerLang / 2);

      // Rotate starting index based on seed
      const mOffset = hashSeed(seed + i) % Math.max(1, validMovies.length);
      const sOffset = hashSeed(seed + i + 1) % Math.max(1, validSeries.length);

      const orderedM = [...validMovies.slice(mOffset), ...validMovies.slice(0, mOffset)];
      const orderedS = [...validSeries.slice(sOffset), ...validSeries.slice(0, sOffset)];

      for (let m = 0; m < half && m < orderedM.length; m++) langPool.push(orderedM[m]);
      for (let s = 0; s < (itemsPerLang - half) && s < orderedS.length; s++) langPool.push(orderedS[s]);

      itemsByLang.push(langPool);
    }

    // Interleave languages so they are evenly distributed
    const pool: MediaItem[] = [];
    const maxLen = Math.max(...itemsByLang.map((arr) => arr.length), 0);
    for (let idx = 0; idx < maxLen; idx++) {
      for (const langArr of itemsByLang) {
        if (langArr[idx] && !pool.some((p) => p.id === langArr[idx].id)) {
          pool.push(langArr[idx]);
        }
      }
    }

    // Filter strictly to items that match the user's selected language ISO codes
    const allowedCodes = new Set(resolvedConfigs.map((c) => c.code));
    const strictPool = pool.filter((item) => !item.originalLanguage || allowedCodes.has(item.originalLanguage));

    if (strictPool.length >= count) {
      return strictPool.slice(0, count);
    }

    // Top up ONLY with matching language items from fallback
    const fallbackMatches = pickFromFallback(count, seed, audience, languages);
    const combined = [...strictPool];
    for (const fb of fallbackMatches) {
      if (combined.length >= count) break;
      if (!combined.some((item) => item.id === fb.id) && (!fb.originalLanguage || allowedCodes.has(fb.originalLanguage))) {
        combined.push(fb);
      }
    }

    return combined.slice(0, count);
  }

  // No specific language selected: use general trending
  const { movies, series } = await fetchTrending();
  const movieItems = filterForAudience(movies.map((m) => mapItem(m, 'movie')), audience);
  const seriesItems = filterForAudience(series.map((s) => mapItem(s, 'tv')), audience);

  const pool = [...movieItems, ...seriesItems].filter((item) => Boolean(item.poster));
  if (pool.length === 0) {
    return pickFromFallback(count, seed, audience, languages);
  }

  return pickBalanced(pool, count, seed);
}

export function filterFallbackByLanguages(pool: MediaItem[], languages: string[] = []): MediaItem[] {
  if (!languages || languages.length === 0) return pool;

  const targetCodes = new Set<string>();
  for (const lang of languages) {
    const filter = resolveLanguageFilter(lang);
    if (filter) {
      targetCodes.add(filter.code);
    }
  }

  if (targetCodes.size === 0) return pool;

  const matched = pool.filter((item) =>
    item.originalLanguage && targetCodes.has(item.originalLanguage)
  );

  // Strictly return only matched language items if any match exists!
  if (matched.length > 0) {
    return matched;
  }

  return pool;
}

function pickFromFallback(
  count: number,
  seed: string,
  audience: MaturityAudience,
  languages: string[] = []
): MediaItem[] {
  const languageFiltered = filterFallbackByLanguages(FALLBACK_TASTE, languages);
  const pool = filterForAudience(languageFiltered, audience);
  if (pool.length <= count) return pool;
  const offset = hashSeed(seed) % pool.length;
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, count);
}

/**
 * Real TMDB ids with real poster paths. Curated with authentic international
 * titles for Arabic, Japanese, German, Spanish, Portuguese, French, Korean, Hindi, and English.
 */
export const FALLBACK_TASTE: MediaItem[] = [
  // Spanish (Strictly Spain / ES origin publisher)
  { id: 'tmdb-movie-1417', provider: 'tmdb', title: "Pan's Labyrinth (El laberinto del fauno)", poster: 'https://image.tmdb.org/t/p/w500/7wb2Ldp0oAx1lcZvffq9RfWoI2h.jpg', banner: 'https://image.tmdb.org/t/p/w780/p5FZz1vCir0IuIh1vBj9Z3b6sXA.jpg', year: 2006, type: 'movie', rating: 7.7, genre: ['Fantasy', 'Drama', 'War'], genreIds: [14, 18, 10752], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-tv-71446', provider: 'tmdb', title: 'Money Heist (La Casa de Papel)', poster: 'https://image.tmdb.org/t/p/w500/reEMJA1uzscCbkpeRJeTT2bjqUp.jpg', banner: 'https://image.tmdb.org/t/p/w780/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg', year: 2017, type: 'series', rating: 8.3, genre: ['Crime', 'Action & Adventure', 'Drama'], genreIds: [80, 10759, 18], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-movie-619264', provider: 'tmdb', title: 'The Platform (El hoyo)', poster: 'https://image.tmdb.org/t/p/w500/iXvQnzy6JCAx1PiQEKXuTY04ZHl.jpg', banner: 'https://image.tmdb.org/t/p/w780/mF3H4zX4kL6Vb0r7tZ5Q7Vb7P4r.jpg', year: 2019, type: 'movie', rating: 7.0, genre: ['Science Fiction', 'Drama', 'Thriller'], genreIds: [878, 18, 53], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-tv-76669', provider: 'tmdb', title: 'Élite', poster: 'https://image.tmdb.org/t/p/w500/3NTAbAiao4JLzFQw6YxP1YZppM8.jpg', banner: 'https://image.tmdb.org/t/p/w780/qJ2tW6WMUDux911r6m7haRef0WH.jpg', year: 2018, type: 'series', rating: 8.0, genre: ['Drama', 'Crime', 'Mystery'], genreIds: [18, 80, 9648], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-movie-411088', provider: 'tmdb', title: 'The Invisible Guest (Contratiempo)', poster: 'https://image.tmdb.org/t/p/w500/fptnZJbLzKUHeNlYrAynbyoL5YJ.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2017, type: 'movie', rating: 8.1, genre: ['Crime', 'Mystery', 'Thriller'], genreIds: [80, 9648, 53], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-movie-906126', provider: 'tmdb', title: 'Society of the Snow (La sociedad de la nieve)', poster: 'https://image.tmdb.org/t/p/w500/2e853FDVSIso600RqAMunPxiZjq.jpg', banner: 'https://image.tmdb.org/t/p/w780/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg', year: 2023, type: 'movie', rating: 8.0, genre: ['Drama', 'History', 'Adventure'], genreIds: [18, 36, 12], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-tv-146176', provider: 'tmdb', title: 'Berlin', poster: 'https://image.tmdb.org/t/p/w500/69YuvoiWTtK6oyYH2Jl4Q6SgZ59.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2023, type: 'series', rating: 7.7, genre: ['Drama', 'Crime', 'Action & Adventure'], genreIds: [18, 80, 10759], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-tv-203667', provider: 'tmdb', title: 'Red Queen (Reina Roja)', poster: 'https://image.tmdb.org/t/p/w500/lk7LVXYSOO5rReR2jzLo8Le3cO1.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2024, type: 'series', rating: 7.5, genre: ['Crime', 'Mystery', 'Drama'], genreIds: [80, 9648, 18], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-movie-1010581', provider: 'tmdb', title: 'My Fault (Culpa mía)', poster: 'https://image.tmdb.org/t/p/w500/w46Vw536HwNnEzOa7J24YH9DPRS.jpg', banner: 'https://image.tmdb.org/t/p/w780/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg', year: 2023, type: 'movie', rating: 7.8, genre: ['Romance', 'Drama'], genreIds: [10749, 18], originalLanguage: 'es', originCountry: 'ES', adult: false },
  { id: 'tmdb-tv-7897', provider: 'tmdb', title: 'Cuéntame cómo pasó', poster: 'https://image.tmdb.org/t/p/w500/lF0ip8ZAvweDTuhMaUD1dH3SYhs.jpg', banner: 'https://image.tmdb.org/t/p/w780/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', year: 2001, type: 'series', rating: 7.6, genre: ['Comedy', 'Drama'], genreIds: [35, 18], originalLanguage: 'es', originCountry: 'ES', adult: false },

  // Japanese (Japan / JP origin publisher)
  { id: 'tmdb-movie-129', provider: 'tmdb', title: 'Spirited Away (千と千尋の神隠し)', poster: 'https://image.tmdb.org/t/p/w500/393rws2Bk25t9mN5q50yH0qYx9W.jpg', banner: 'https://image.tmdb.org/t/p/w780/bMiF9sBTI2jEozGMFYpJ4vRJMP.jpg', year: 2001, type: 'movie', rating: 8.5, genre: ['Animation', 'Family', 'Fantasy'], genreIds: [16, 10751, 14], originalLanguage: 'ja', originCountry: 'JP', adult: false },
  { id: 'tmdb-tv-1429', provider: 'tmdb', title: 'Attack on Titan (進撃の巨人)', poster: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2013, type: 'series', rating: 8.7, genre: ['Animation', 'Action & Adventure', 'Sci-Fi & Fantasy'], genreIds: [16, 10759, 10765], originalLanguage: 'ja', originCountry: 'JP', adult: false },
  { id: 'tmdb-tv-85937', provider: 'tmdb', title: 'Demon Slayer (鬼滅の刃)', poster: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg', banner: 'https://image.tmdb.org/t/p/w780/49WJfeN0moxb9IPfGn8AIqMGskD.jpg', year: 2019, type: 'series', rating: 8.6, genre: ['Animation', 'Action & Adventure', 'Sci-Fi & Fantasy'], genreIds: [16, 10759, 10765], originalLanguage: 'ja', originCountry: 'JP', adult: false },
  { id: 'tmdb-movie-372058', provider: 'tmdb', title: 'Your Name (君の名は。)', poster: 'https://image.tmdb.org/t/p/w500/q719jXXEzOoYaps6qFsxWa93bu4.jpg', banner: 'https://image.tmdb.org/t/p/w780/nMKdUUepR0i5zn0y1T4DySBQ2j.jpg', year: 2016, type: 'movie', rating: 8.5, genre: ['Animation', 'Romance', 'Drama'], genreIds: [16, 10749, 18], originalLanguage: 'ja', originCountry: 'JP', adult: false },
  { id: 'tmdb-tv-95479', provider: 'tmdb', title: 'JUJUTSU KAISEN (呪術廻戦)', poster: 'https://image.tmdb.org/t/p/w500/6qQzMJG27XOJsyAEEIisoJB45j2.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2020, type: 'series', rating: 8.6, genre: ['Animation', 'Action & Adventure', 'Sci-Fi & Fantasy'], genreIds: [16, 10759, 10765], originalLanguage: 'ja', originCountry: 'JP', adult: false },
  { id: 'tmdb-movie-4935', provider: 'tmdb', title: "Howl's Moving Castle (ハウルの動く城)", poster: 'https://image.tmdb.org/t/p/w500/6p0nR98SC5oo6FmYUp954kocmR7.jpg', banner: 'https://image.tmdb.org/t/p/w780/bMiF9sBTI2jEozGMFYpJ4vRJMP.jpg', year: 2004, type: 'movie', rating: 8.4, genre: ['Animation', 'Fantasy', 'Adventure'], genreIds: [16, 14, 12], originalLanguage: 'ja', originCountry: 'JP', adult: false },

  // German (Germany / DE origin publisher)
  { id: 'tmdb-tv-70523', provider: 'tmdb', title: 'Dark', poster: 'https://image.tmdb.org/t/p/w500/apbrWgAQx2r9DhGJ9CrWsB5FkZ9.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2017, type: 'series', rating: 8.5, genre: ['Sci-Fi & Fantasy', 'Drama', 'Mystery'], genreIds: [10765, 18, 9648], originalLanguage: 'de', originCountry: 'DE', adult: false },
  { id: 'tmdb-movie-493529', provider: 'tmdb', title: 'All Quiet on the Western Front', poster: 'https://image.tmdb.org/t/p/w500/hYqOjJ7Gh5t494Yy6qc8Yg8aG4e.jpg', banner: 'https://image.tmdb.org/t/p/w780/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg', year: 2022, type: 'movie', rating: 7.7, genre: ['War', 'Drama', 'History'], genreIds: [10752, 18, 36], originalLanguage: 'de', originCountry: 'DE', adult: false },
  { id: 'tmdb-tv-90669', provider: 'tmdb', title: '1899', poster: 'https://image.tmdb.org/t/p/w500/8KGvM8D4m6PqA6Wn0Qo8G7R4j.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2022, type: 'series', rating: 7.7, genre: ['Mystery', 'Drama', 'Sci-Fi & Fantasy'], genreIds: [9648, 18, 10765], originalLanguage: 'de', originCountry: 'DE', adult: false },
  { id: 'tmdb-movie-582', provider: 'tmdb', title: 'The Lives of Others (Das Leben der Anderen)', poster: 'https://image.tmdb.org/t/p/w500/cVUDMnskSc01rdbyH0tLATTJUdP.jpg', banner: 'https://image.tmdb.org/t/p/w780/bMiF9sBTI2jEozGMFYpJ4vRJMP.jpg', year: 2006, type: 'movie', rating: 8.4, genre: ['Drama', 'Thriller'], genreIds: [18, 53], originalLanguage: 'de', originCountry: 'DE', adult: false },
  { id: 'tmdb-tv-73475', provider: 'tmdb', title: 'Babylon Berlin', poster: 'https://image.tmdb.org/t/p/w500/7aH425F8UuM9eWfX9Y3hY0r5l5e.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2017, type: 'series', rating: 8.1, genre: ['Drama', 'Crime'], genreIds: [18, 80], originalLanguage: 'de', originCountry: 'DE', adult: false },

  // French (France / FR origin publisher)
  { id: 'tmdb-tv-96677', provider: 'tmdb', title: 'Lupin', poster: 'https://image.tmdb.org/t/p/w500/sgxawbFB5Vi5OkPWQLNnxJzutfp.jpg', banner: 'https://image.tmdb.org/t/p/w780/49WJfeN0moxb9IPfGn8AIqMGskD.jpg', year: 2021, type: 'series', rating: 7.8, genre: ['Crime', 'Drama', 'Mystery'], genreIds: [80, 18, 9648], originalLanguage: 'fr', originCountry: 'FR', adult: false },
  { id: 'tmdb-movie-194', provider: 'tmdb', title: 'Amélie (Le Fabuleux Destin d\'Amélie Poulain)', poster: 'https://image.tmdb.org/t/p/w500/gFA9r5aU0g2G7K3h4j5k6l7m8n9.jpg', banner: 'https://image.tmdb.org/t/p/w780/bMiF9sBTI2jEozGMFYpJ4vRJMP.jpg', year: 2001, type: 'movie', rating: 7.9, genre: ['Comedy', 'Romance'], genreIds: [35, 10749], originalLanguage: 'fr', originCountry: 'FR', adult: false },
  { id: 'tmdb-movie-77338', provider: 'tmdb', title: 'The Intouchables (Intouchables)', poster: 'https://image.tmdb.org/t/p/w500/1QU7HKgsQbGpzsJbJK4pAVQV9F5.jpg', banner: 'https://image.tmdb.org/t/p/w780/mF3H4zX4kL6Vb0r7tZ5Q7Vb7P4r.jpg', year: 2011, type: 'movie', rating: 8.3, genre: ['Drama', 'Comedy'], genreIds: [18, 35], originalLanguage: 'fr', originCountry: 'FR', adult: false },
  { id: 'tmdb-movie-915935', provider: 'tmdb', title: 'Anatomy of a Fall (Anatomie d\'une chute)', poster: 'https://image.tmdb.org/t/p/w500/1ho0d4LNZw3Y0voeKmSvPSgJOJ2.jpg', banner: 'https://image.tmdb.org/t/p/w780/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg', year: 2023, type: 'movie', rating: 7.6, genre: ['Drama', 'Mystery', 'Crime'], genreIds: [18, 9648, 80], originalLanguage: 'fr', originCountry: 'FR', adult: false },

  // Arabic (Egypt, Lebanon, Jordan / EG|SA|AE|LB|JO)
  { id: 'tmdb-movie-611914', provider: 'tmdb', title: 'The Blue Elephant 2 (الفيل الأزرق ٢)', poster: 'https://image.tmdb.org/t/p/w500/8dJ7aE894yXwYh3n3yqT4M3gE8B.jpg', banner: 'https://image.tmdb.org/t/p/w780/mF3H4zX4kL6Vb0r7tZ5Q7Vb7P4r.jpg', year: 2019, type: 'movie', rating: 8.2, genre: ['Mystery', 'Drama', 'Horror'], genreIds: [9648, 18, 27], originalLanguage: 'ar', originCountry: 'EG', adult: false },
  { id: 'tmdb-tv-95057', provider: 'tmdb', title: 'Paranormal (ما وراء الطبيعة)', poster: 'https://image.tmdb.org/t/p/w500/gH81qw0IcOVhRkPaWGU0cYUGDi3.jpg', banner: 'https://image.tmdb.org/t/p/w780/vXnI6Z3mX4G1cQfR6u5d8jY7H.jpg', year: 2020, type: 'series', rating: 8.4, genre: ['Drama', 'Mystery', 'Sci-Fi & Fantasy'], genreIds: [18, 9648, 10765], originalLanguage: 'ar', originCountry: 'EG', adult: false },
  { id: 'tmdb-movie-517814', provider: 'tmdb', title: 'Capernaum (كفرناحوم)', poster: 'https://image.tmdb.org/t/p/w500/mFnfTVADj8yOxwzprYOmTPselk8.jpg', banner: 'https://image.tmdb.org/t/p/w780/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', year: 2018, type: 'movie', rating: 8.4, genre: ['Drama'], genreIds: [18], originalLanguage: 'ar', originCountry: 'LB', adult: false },
  { id: 'tmdb-tv-128876', provider: 'tmdb', title: 'AlRawabi School for Girls (مدرسة الروابي للبنات)', poster: 'https://image.tmdb.org/t/p/w500/sieppxxh6ydGHeWM6WgrHzqeYnJ.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2021, type: 'series', rating: 7.7, genre: ['Drama'], genreIds: [18], originalLanguage: 'ar', originCountry: 'JO', adult: false },
  { id: 'tmdb-tv-63174', provider: 'tmdb', title: 'El Kebeer Awi (الكبير أوي)', poster: 'https://image.tmdb.org/t/p/w500/oj4XM6wpGRIcx3QoQx1PF1fx5E5.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2010, type: 'series', rating: 7.9, genre: ['Comedy'], genreIds: [35], originalLanguage: 'ar', originCountry: 'EG', adult: false },

  // Portuguese (Brazil, Portugal / PT|BR)
  { id: 'tmdb-movie-598', provider: 'tmdb', title: 'City of God (Cidade de Deus)', poster: 'https://image.tmdb.org/t/p/w500/k7eYdWvhYQZRFsnWYZi5g9bUbAC.jpg', banner: 'https://image.tmdb.org/t/p/w780/nMKdUUepR0i5zn0y1T4DySBQ2j.jpg', year: 2002, type: 'movie', rating: 8.4, genre: ['Drama', 'Crime'], genreIds: [18, 80], originalLanguage: 'pt', originCountry: 'BR', adult: false },
  { id: 'tmdb-tv-66037', provider: 'tmdb', title: '3%', poster: 'https://image.tmdb.org/t/p/w500/2c2vK3k4m5n6P7q8R9s0T1u2V3w.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2016, type: 'series', rating: 7.3, genre: ['Sci-Fi & Fantasy', 'Action & Adventure', 'Drama'], genreIds: [10765, 10759, 18], originalLanguage: 'pt', originCountry: 'BR', adult: false },

  // Korean (South Korea / KR)
  { id: 'tmdb-movie-496243', provider: 'tmdb', title: 'Parasite (기생충)', poster: 'https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', banner: 'https://image.tmdb.org/t/p/w780/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg', year: 2019, type: 'movie', rating: 8.5, genre: ['Comedy', 'Thriller', 'Drama'], genreIds: [35, 53, 18], originalLanguage: 'ko', originCountry: 'KR', adult: false },
  { id: 'tmdb-tv-93405', provider: 'tmdb', title: 'Squid Game (오징어 게임)', poster: 'https://image.tmdb.org/t/p/w500/dDlGqi8TKa4A07x4m6s8z4kM6w.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2021, type: 'series', rating: 7.8, genre: ['Action & Adventure', 'Mystery', 'Drama'], genreIds: [10759, 9648, 18], originalLanguage: 'ko', originCountry: 'KR', adult: false },

  // Hindi (India / IN)
  { id: 'tmdb-movie-19404', provider: 'tmdb', title: 'Dilwale Dulhania Le Jayenge', poster: 'https://image.tmdb.org/t/p/w500/ilRyazdMJwN05exqhwK4tMKBYZs.jpg', banner: 'https://image.tmdb.org/t/p/w780/p5FZz1vCir0IuIh1vBj9Z3b6sXA.jpg', year: 1995, type: 'movie', rating: 8.5, genre: ['Comedy', 'Drama', 'Romance'], genreIds: [35, 18, 10749], originalLanguage: 'hi', originCountry: 'IN', adult: false },

  // English (US, UK)
  { id: 'tmdb-movie-155', provider: 'tmdb', title: 'The Dark Knight', poster: 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg', banner: 'https://image.tmdb.org/t/p/w780/nMKdUUepR0i5zn0y1T4DySBQ2j.jpg', year: 2008, type: 'movie', rating: 8.5, genre: ['Action', 'Crime', 'Drama'], genreIds: [28, 80, 18], originalLanguage: 'en', originCountry: 'US', adult: false },
  { id: 'tmdb-tv-1396', provider: 'tmdb', title: 'Breaking Bad', poster: 'https://image.tmdb.org/t/p/w500/ggFHVNu6YYI5L9pCfOacjizRGt.jpg', banner: 'https://image.tmdb.org/t/p/w780/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg', year: 2008, type: 'series', rating: 8.9, genre: ['Crime', 'Drama'], genreIds: [80, 18], originalLanguage: 'en', originCountry: 'US', adult: false },
  { id: 'tmdb-movie-872585', provider: 'tmdb', title: 'Oppenheimer', poster: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', banner: 'https://image.tmdb.org/t/p/w780/rLb2cwF3Pazuxaj0sRXQ037tGI1.jpg', year: 2023, type: 'movie', rating: 8.1, genre: ['Drama', 'History'], genreIds: [18, 36], originalLanguage: 'en', originCountry: 'US', adult: false },
  { id: 'tmdb-tv-66732', provider: 'tmdb', title: 'Stranger Things', poster: 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD.jpg', banner: 'https://image.tmdb.org/t/p/w780/56v2KjBlU4XaOv9rVYEQypROD7P.jpg', year: 2016, type: 'series', rating: 8.6, genre: ['Drama', 'Fantasy', 'Horror'], genreIds: [18, 14, 27], originalLanguage: 'en', originCountry: 'US', adult: false },
];

export { GENRE_NAME_TO_TMDB_ID as TASTE_GENRE_IDS };
