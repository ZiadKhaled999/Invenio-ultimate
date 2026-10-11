/**
 * Client-side maturity gate.
 *
 * Mirrors src/worker/lib/maturity.ts so any catalogue path that bypasses the
 * server (watchlists, cached items, recommendations) is still filtered before
 * it reaches a kids profile.
 */
import type { MediaItem, MaturityAudience } from '../types.js';

export const KIDS_BLOCKED_GENRE_IDS = new Set<number>([
  27, // Horror
  80, // Crime
  53, // Thriller
  10752, // War
  9648, // Mystery
  99, // Documentary
  878, // Science Fiction
]);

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

const KIDS_SAFE_CERTIFICATIONS = new Set(['g', 'gp', 'pg', 'tv-g', 'tv-y', 'tv-y7', 'tv-y7-fv', 'tv-pg']);
const ADULT_CERTIFICATIONS = /^(r|nc-17|nr|ma|m18|18\+|18|21\+?|x|xxx|adults? only)$/i;

export function isKidSafe(item: Pick<MediaItem, 'adult' | 'certification' | 'genreIds' | 'genre' | 'title'>): boolean {
  if (item.adult === true) return false;

  const title = item.title?.toLowerCase() || '';
  const genres = (item.genre || []).map((g) => g.toLowerCase());
  
  // Whitelist Keywords (Cartoon Studios)
  const isSafeCartoonStudio = title.includes('disney') || genres.some(g => g.includes('disney')) || 
                               title.includes('pixar') || genres.some(g => g.includes('pixar')) ||
                               title.includes('dreamworks') || title.includes('illumination') ||
                               title.includes('nickelodeon') || title.includes('cartoon network');

  // Blocklist Keywords
  const isBlockedExplicitly = title.includes('marvel') || genres.some(g => g.includes('marvel')) || 
                               title.includes('star wars') || genres.some(g => g.includes('star wars')) ||
                               title.includes('spider') || title.includes('avenger') ||
                               title.includes('runner') || title.includes('maze') ||
                               title.includes('michel') || title.includes('michael') ||
                               title.includes('documentary') || genres.some(g => g.includes('documentary')) ||
                               title.includes('sci-fi') || genres.some(g => g.includes('science fiction'));

  if (isBlockedExplicitly) return false;

  const cert = item.certification?.trim().toLowerCase();
  if (cert) {
    if (ADULT_CERTIFICATIONS.test(cert)) return false;
    // PG-13 is now considered borderline, user wants things like brother bear/tangled (G/PG)
    if (cert === 'pg-13' || cert === 'tv-14') return false; 
    
    if (isSafeCartoonStudio) return true;
    if (!KIDS_SAFE_CERTIFICATIONS.has(cert)) return false;
  }

  const genreIds = item.genreIds || [];
  if (genreIds.length > 0) {
    if (genreIds.some((id) => KIDS_BLOCKED_GENRE_IDS.has(id))) return false;
    if (isSafeCartoonStudio) return true;
    return genreIds.some((id) => KIDS_SAFE_GENRE_IDS.has(id));
  }

  if (isSafeCartoonStudio) return true;

  const SAFE_WORDS = ['animation', 'family', 'kids', 'comedy', 'adventure', 'fantasy', 'music'];
  return genres.some((g) => SAFE_WORDS.some((word) => g.includes(word)));
}

const BLOCKED_GENRE_WORDS = [
  'horror',
  'crime',
  'thriller',
  'war',
  'erotica',
  'adult',
  'anime',
  'japan',
  'manga',
  'drama',
  'mystery',
  'western',
];

const SAFE_GENRE_WORDS = ['animation', 'family', 'kids', 'comedy', 'adventure', 'fantasy', 'action', 'sci-fi', 'science fiction', 'disney', 'marvel', 'star wars', 'pixar'];

export function filterForAudience(items: MediaItem[], audience: MaturityAudience): MediaItem[] {
  if (audience !== 'kids') return items;
  return items.filter(isKidSafe);
}

/** Keeps only the titles a kids profile is allowed to see. */
export function visibleToProfile<T extends Pick<MediaItem, 'adult' | 'certification' | 'genreIds' | 'genre' | 'title'>>(
  items: T[],
  audience: MaturityAudience
): T[] {
  return audience === 'kids' ? items.filter(isKidSafe) : items;
}
