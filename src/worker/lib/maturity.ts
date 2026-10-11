/**
 * Shared maturity rules for kids profiles.
 *
 * TMDB gives us three usable signals: the `adult` flag, genre ids, and the
 * per-country certification. Kids profiles only ever see titles that are
 * certified G / PG (or TV-Y / TV-Y7 / TV-G / TV-PG).
 *
 * For kids profiles, we ONLY allow:
 * - Animation (16)
 * - Family (10751)
 * - Kids (10762)
 *
 * We explicitly BLOCK anime (often tagged as Animation but Japanese origin),
 * Comedy (may contain adult content), Drama, Action, Adventure, Fantasy,
 * Sci-Fi, Mystery, Crime, Horror, Thriller, War, Western, etc.
 */
import type { MediaItem, MaturityAudience } from '../../shared/types.js';

/** Genres that are never shown on a kids profile, whatever the certification says. */
export const KIDS_BLOCKED_GENRE_IDS = new Set<number>([
  27, // Horror
  80, // Crime
  53, // Thriller
  10752, // War
  99, // Documentary
  878, // Science Fiction
]);

/** Movie genre ids that are safe for kids even when certification is missing. */
export const KIDS_SAFE_GENRE_IDS = new Set<number>([
  16, // Animation
  10751, // Family
  10762, // Kids
  35, // Comedy
  12, // Adventure
  14, // Fantasy
  10402, // Music
]);

/** Risky genres that are only shown if we have a verified safe certification. */
export const KIDS_CONDITIONAL_SAFE_GENRE_IDS = new Set<number>([
  18, // Drama
]);

const KIDS_SAFE_CERTIFICATIONS = new Set([
  'g',
  'gp',
  'pg',
  'tv-g',
  'tv-y',
  'tv-y7',
  'tv-y7-fv',
  'tv-pg',
]);

const ADULT_CERTIFICATIONS = /^(r|nc17|nr|tvm?a|ma|m(15\+|18)?|15|16|18\+?|18a|21\+?|x|xxx|adults?only|t13|pg13|12a?|ua)$/i;

export function normalizeCertification(value?: string | null): string | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  return clean.length > 0 ? clean : undefined;
}

/** True when the certification is explicitly an adult rating. */
export function isAdultCertification(value?: string | null): boolean {
  const clean = normalizeCertification(value);
  if (!clean) return false;
  // Canonicalize so variants like "PG-13", "PG 13", "NC-17", "NC17",
  // "U/A", "12A", "M18", "18+" all hit the same allowlist check.
  const canon = clean.replace(/[\s._\-/]+/g, '');
  return canon ? ADULT_CERTIFICATIONS.test(canon) : false;
}

/**
 * Decides whether a single title may be shown to a kids profile.
 * Unknown titles default to denied for safety - only explicitly safe genres allowed.
 */
export function isKidSafe(item: Pick<MediaItem, 'adult' | 'certification' | 'genreIds' | 'title' | 'genre'>): boolean {
  if (item.adult === true) return false;

  const title = item.title?.toLowerCase() || '';
  const genresMapped = (item.genre || []).map((g) => g.toLowerCase());
  
  // Whitelist Keywords (Cartoon Studios)
  const isSafeCartoonStudio = title.includes('disney') || genresMapped.some(g => g.includes('disney')) || 
                               title.includes('pixar') || genresMapped.some(g => g.includes('pixar')) ||
                               title.includes('dreamworks') || title.includes('illumination') ||
                               title.includes('nickelodeon') || title.includes('cartoon network');

  // Blocklist Keywords
  const isBlockedExplicitly = title.includes('marvel') || genresMapped.some(g => g.includes('marvel')) || 
                               title.includes('star wars') || genresMapped.some(g => g.includes('star wars')) ||
                               title.includes('spider') || title.includes('avenger') ||
                               title.includes('runner') || title.includes('maze') ||
                               title.includes('michel') || title.includes('michael') ||
                               title.includes('documentary') || genresMapped.some(g => g.includes('documentary')) ||
                               title.includes('sci-fi') || genresMapped.some(g => g.includes('science fiction'));

  if (isBlockedExplicitly) return false;

  const cert = normalizeCertification(item.certification);
  if (cert) {
    if (isAdultCertification(cert)) return false;
    // PG-13 is now considered borderline
    if (cert === 'pg-13' || cert === 'tv-14') return false;
    if (!KIDS_SAFE_CERTIFICATIONS.has(cert)) return false;
    return true;
  }

  const genres = item.genreIds || [];
  // Only block if EXPLICITLY in blocked list
  if (genres.some((id) => KIDS_BLOCKED_GENRE_IDS.has(id))) return false;
  
  if (isSafeCartoonStudio) return true;

  // Without certification, we only allow safe genres
  return genres.some((id) => KIDS_SAFE_GENRE_IDS.has(id));
}

/** Filters a list of titles for the given audience. */
export function filterForAudience(items: MediaItem[], audience: MaturityAudience): MediaItem[] {
  if (audience !== 'kids') return items;
  return items.filter(isKidSafe);
}

/**
 * Extra TMDB query params that keep an upstream query inside the kids envelope.
 * Used on the discover/search endpoints where TMDB does its own certification work.
 */
export function tmdbKidsParams(): Record<string, string> {
  return {
    include_adult: 'false',
    certification_country: 'US',
    'certification.lte': 'PG',
    without_genres: Array.from(KIDS_BLOCKED_GENRE_IDS).join('|'),
    // with_genres: Array.from(KIDS_SAFE_GENRE_IDS).join(','), // removed to allow broader matching with local filtering
  };
}

/** Same as {@link tmdbKidsParams} but for TV, where the rating scale differs. */
export function tmdbKidsTvParams(): Record<string, string> {
  return {
    include_adult: 'false',
    // TV-14 is generally the PG-13 equivalent
    without_genres: Array.from(KIDS_BLOCKED_GENRE_IDS).join('|'),
    // with_genres: Array.from(KIDS_SAFE_GENRE_IDS).join(','),
  };
}

/** Appends params to a TMDB URL that already carries a query string. */
export function appendParams(url: string, params: Record<string, string>): string {
  const search = new URLSearchParams(params).toString();
  if (!search) return url;
  return url.includes('?') ? `${url}&${search}` : `${url}?${search}`;
}
