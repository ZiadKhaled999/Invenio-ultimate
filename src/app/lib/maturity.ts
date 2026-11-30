/**
 * Client-side maturity gate.
 *
 * Mirrors src/worker/lib/maturity.ts so any catalogue path that bypasses the
 * server (watchlists, cached items, recommendations) is still filtered before
 * it reaches a kids profile.
 */
import type { MediaItem, MaturityAudience } from '../types.js';

export const KIDS_HARD_BLOCKED_GENRE_IDS = new Set<number>([
  27, // Horror
  80, // Crime
  53, // Thriller
  10752, // War
  99, // Documentary
  10763, // News
  10764, // Reality
  10766, // Soap
  10767, // Talk
  10768, // War & Politics
]);

export const KIDS_BLOCKED_GENRE_IDS = new Set<number>([
  ...KIDS_HARD_BLOCKED_GENRE_IDS,
  878, // Science Fiction
  9648, // Mystery
  10749, // Romance
  37, // Western
  10765, // TV Sci-Fi & Fantasy
  10759, // TV Action & Adventure
  18, // Drama
  28, // Action
]);

export const KIDS_SAFE_GENRE_IDS = new Set<number>([
  16, // Animation
  10751, // Family
  10762, // Kids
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
  'u',
  'al',
  'tp',
  'l',
  '0',
  '6',
]);
const ADULT_CERTIFICATIONS = /^(r|nc17|nr|notrated|unrated|tvm?a|tv14|ma|m(15\+|18)?|12|12a?|13\+?|14\+?|15|16|18\+?|18a|21\+?|x|xxx|adults?only|t13|pg13|ua|r18|r15)$/i;
const BLOCKED_TITLE_RE = /\b(marvel|avengers?|star\s*wars|spider-?man|deadpool|wolverine|john\s*wick|fast\s*(&|and)\s*furious|squids?\s*game|breaking\s*bad|euphoria|game\s*of\s*thrones|house\s*of\s*the\s*dragon|the\s*boys|rick\s*and\s*morty|south\s*park|family\s*guy|bojack\s*horseman|hazbin\s*hotel|sausage\s*party|american\s*pie|hangover|fifty\s*shades|attack\s*on\s*titan|chainsaw\s*man|jujutsu|demon\s*slayer|invincible|witcher|stranger\s*things|sex\s*education|bridgerton|peaky\s*blinders|narcos|dexter|saw|halloween|conjuring|annabelle|terrifier|maze\s*runner|porn|xxx|hentai|erotica|documentary|sci-fi)\b/i;

export function isKidSafe(item: Pick<MediaItem, 'adult' | 'certification' | 'genreIds' | 'genre' | 'title'>): boolean {
  if (item.adult === true) return false;

  const title = item.title?.toLowerCase() || '';
  const genres = (item.genre || []).map((g) => g.toLowerCase());
  const genreIds = item.genreIds || [];

  if (genreIds.some((id) => KIDS_HARD_BLOCKED_GENRE_IDS.has(id))) return false;
  if (
    genres.some(
      (g) =>
        g.includes('horror') ||
        g.includes('crime') ||
        g.includes('thriller') ||
        g.includes('war') ||
        g.includes('documentary') ||
        g.includes('erotica') ||
        g.includes('adult') ||
        g.includes('reality') ||
        g.includes('soap')
    )
  ) {
    return false;
  }

  // Whitelist Keywords (Cartoon Studios)
  const isSafeCartoonStudio =
    title.includes('disney') ||
    genres.some((g) => g.includes('disney')) ||
    title.includes('pixar') ||
    genres.some((g) => g.includes('pixar')) ||
    title.includes('dreamworks') ||
    title.includes('illumination') ||
    title.includes('nickelodeon') ||
    title.includes('cartoon network');

  if (
    BLOCKED_TITLE_RE.test(title) ||
    genres.some((g) => g.includes('marvel') || g.includes('star wars') || g.includes('science fiction'))
  ) {
    return false;
  }

  const cert = item.certification?.trim().toLowerCase();
  if (cert) {
    const canon = cert.replace(/[\s._\-/]+/g, '');
    if (ADULT_CERTIFICATIONS.test(canon)) return false;
    if (cert === 'pg-13' || cert === 'tv-14') return false;
    if (!KIDS_SAFE_CERTIFICATIONS.has(cert)) return false;
    if (
      (cert === 'pg' || cert === 'tv-pg') &&
      genreIds.some((id) => id === 10749 || id === 10759) &&
      !genreIds.some((id) => KIDS_SAFE_GENRE_IDS.has(id))
    ) {
      return false;
    }
    return true;
  }

  if (genreIds.length > 0) {
    if (genreIds.some((id) => KIDS_BLOCKED_GENRE_IDS.has(id))) return false;
    if (isSafeCartoonStudio) return true;
    return genreIds.some((id) => KIDS_SAFE_GENRE_IDS.has(id));
  }

  if (isSafeCartoonStudio) return true;

  const SAFE_WORDS = ['animation', 'family', 'kids'];
  return genres.some((g) => SAFE_WORDS.some((word) => g.includes(word)));
}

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
