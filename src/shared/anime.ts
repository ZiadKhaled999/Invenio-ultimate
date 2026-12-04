/**
 * Pure, dependency-free anime detection and category constants shared by
 * both the Worker backend and the React client.
 *
 * IMPORTANT: "TV shows are not anime" and Western animation (Pixar/Disney/
 * DreamWorks/Spider-Verse) must NOT match `isAnimeMedia`. Anime is Japanese
 * animation: TMDB Animation genre (16 / "Animation") paired with Japanese
 * origin (`originalLanguage === 'ja'` or `originCountry === 'JP'` / 'Japan'
 * or known Japanese anime studio).
 */

export const ANIME_HOME_CATEGORIES = [
  'anime-trending',
  'anime-upcoming',
  'anime-series',
  'anime-top10',
  'anime-most-liked',
  'anime-movies',
  'anime-action',
  'anime-fantasy',
  'anime-sci-fi',
  'anime-comedy',
  'anime-drama',
  'anime-romance',
  'anime-mystery',
  'anime-ghibli',
] as const;

export type AnimeCategoryId = (typeof ANIME_HOME_CATEGORIES)[number];

export function isAnimeCategory(category?: string | null): boolean {
  if (!category) return false;
  return category.toLowerCase().startsWith('anime-');
}

const KNOWN_ANIME_STUDIOS = new Set([
  'toei animation',
  'mappa',
  'wit studio',
  'ufotable',
  'madhouse',
  'bones',
  'studio ghibli',
  'kyoto animation',
  'a-1 pictures',
  'studio pierrot',
  'pierrot',
  'cloverworks',
  'sunrise',
  'production i.g',
  'tms entertainment',
  'trigger',
  'shaft',
  'j.c.staff',
  'olM',
  'olm',
  'david production',
  'kinema citrus',
  'science saru',
  'shueisha',
  'aniplex',
  'kodansha',
  'gainax',
  'shin-ei animation',
  'nippon animation',
  'toho animation',
  'kadokawa',
  'bandai namco filmworks',
  'coMix wave films',
  'comix wave films',
  'white fox',
  'studio deen',
  'lerche',
  'doga kobo',
  '8bit',
  'silver link.',
  'bind',
  'studio bind',
]);

export interface AnimeDetectable {
  isAnime?: boolean;
  genreIds?: number[];
  genre?: string[];
  genres?: string[];
  originalLanguage?: string;
  originCountry?: string | string[];
  countries?: string[];
  studios?: string[];
}

export function isAnimeMedia(item: AnimeDetectable | null | undefined): boolean {
  if (!item || typeof item !== 'object') return false;
  if (item.isAnime === true) return true;
  if (item.isAnime === false) return false;

  const hasAnimGenreId = Array.isArray(item.genreIds) && item.genreIds.includes(16);
  const genreNames = [
    ...(Array.isArray(item.genre) ? item.genre : []),
    ...(Array.isArray(item.genres) ? item.genres : []),
  ].map((g) => String(g).toLowerCase());

  if (genreNames.includes('anime')) return true;

  const hasAnimGenreName = genreNames.some((g) => g === 'animation' || g === 'رسوم متحركة');
  const isAnimation = hasAnimGenreId || hasAnimGenreName;
  if (!isAnimation) return false;

  const origLang = typeof item.originalLanguage === 'string' ? item.originalLanguage.trim().toLowerCase() : '';
  if (origLang === 'ja' || origLang === 'jpn' || origLang === 'japanese') {
    return true;
  }

  const originCountries = Array.isArray(item.originCountry)
    ? item.originCountry
    : typeof item.originCountry === 'string' && item.originCountry.trim()
      ? [item.originCountry]
      : [];
  const allCountries = [
    ...originCountries,
    ...(Array.isArray(item.countries) ? item.countries : []),
  ].map((c) => String(c).trim().toLowerCase());

  if (allCountries.some((c) => c === 'jp' || c === 'jpn' || c === 'japan')) {
    return true;
  }

  if (Array.isArray(item.studios)) {
    const hasJapaneseStudio = item.studios.some((s) =>
      KNOWN_ANIME_STUDIOS.has(String(s).trim().toLowerCase())
    );
    if (hasJapaneseStudio) return true;
  }

  return false;
}
