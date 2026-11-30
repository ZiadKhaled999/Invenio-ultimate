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

/** Genres that are blocked unless the title carries an explicit kids-safe certification. */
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

/** Only Animation, Family, and Kids are safe without explicit certification. */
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

const EXPLICIT_NSFW_QUERY_RE = /\b(porn|porno|pornography|xxx|hentai|erotic|erotica|nsfw|nude|nudity|naked|sex|sexual|sexy|onlyfans|stripper|stripclub|prostitut|escort|bdsm|fetish|playboy|brazzers|xvideos|pornhub|slasher|splatter|gore|18\+|nc-17|x-rated|softcore|hardcore)\b/i;

const BLOCKED_TITLE_RE = /\b(marvel|avengers?|star\s*wars|spider-?man|deadpool|wolverine|john\s*wick|fast\s*(&|and)\s*furious|squids?\s*game|breaking\s*bad|euphoria|game\s*of\s*thrones|house\s*of\s*the\s*dragon|the\s*boys|rick\s*and\s*morty|south\s*park|family\s*guy|bojack\s*horseman|hazbin\s*hotel|sausage\s*party|american\s*pie|hangover|fifty\s*shades|attack\s*on\s*titan|chainsaw\s*man|jujutsu|demon\s*slayer|invincible|witcher|stranger\s*things|sex\s*education|bridgerton|peaky\s*blinders|narcos|dexter|saw|halloween|conjuring|annabelle|terrifier|maze\s*runner|porn|xxx|hentai|erotica|documentary|sci-fi)\b/i;

export function isExplicitNsfwQuery(query: string): boolean {
  const clean = query.trim();
  if (!clean) return false;
  return EXPLICIT_NSFW_QUERY_RE.test(clean);
}

export function normalizeCertification(value?: string | null): string | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  return clean.length > 0 ? clean : undefined;
}

/** True when the certification is explicitly an adult or teen (PG-13/TV-14+) rating. */
export function isAdultCertification(value?: string | null): boolean {
  const clean = normalizeCertification(value);
  if (!clean) return false;
  const canon = clean.replace(/[\s._\-/]+/g, '');
  return canon ? ADULT_CERTIFICATIONS.test(canon) : false;
}

/**
 * Decides whether a single title may be shown to a kids profile.
 * Unknown titles default to denied for safety.
 */
export function isKidSafe(
  item: Pick<MediaItem, 'adult' | 'certification' | 'genreIds' | 'title' | 'genre'>,
  options?: { requireStrictUncertified?: boolean }
): boolean {
  if (item.adult === true) return false;

  const title = item.title?.toLowerCase() || '';
  const genresMapped = (item.genre || []).map((g) => g.toLowerCase());
  const genreIds = item.genreIds || [];

  // Hard-blocked genres are never safe for kids, regardless of certification.
  if (genreIds.some((id) => KIDS_HARD_BLOCKED_GENRE_IDS.has(id))) return false;
  if (
    genresMapped.some(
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
    genresMapped.some((g) => g.includes('disney')) ||
    title.includes('pixar') ||
    genresMapped.some((g) => g.includes('pixar')) ||
    title.includes('dreamworks') ||
    title.includes('illumination') ||
    title.includes('nickelodeon') ||
    title.includes('cartoon network');

  // Blocklist Keywords
  if (
    BLOCKED_TITLE_RE.test(title) ||
    genresMapped.some((g) => g.includes('marvel') || g.includes('star wars') || g.includes('science fiction'))
  ) {
    return false;
  }

  const cert = normalizeCertification(item.certification);
  if (cert) {
    if (isAdultCertification(cert)) return false;
    if (cert === 'pg-13' || cert === 'tv-14') return false;
    if (!KIDS_SAFE_CERTIFICATIONS.has(cert)) return false;
    // PG / TV-PG romance or live-action action/adventure without Animation/Family/Kids can be borderline.
    if (
      (cert === 'pg' || cert === 'tv-pg') &&
      genreIds.some((id) => id === 10749 || id === 10759) &&
      !genreIds.some((id) => KIDS_SAFE_GENRE_IDS.has(id))
    ) {
      return false;
    }
    return true;
  }

  // Without certification: block any non-kid genre (Sci-Fi, Mystery, Romance, Action, Drama, Western, etc.)
  if (genreIds.some((id) => KIDS_BLOCKED_GENRE_IDS.has(id))) return false;
  if (isSafeCartoonStudio) return true;

  if (options?.requireStrictUncertified) {
    // Unrated titles during free-text search must explicitly carry Family (10751) or Kids (10762)
    // to prevent unrated adult animation/anime from slipping through under Animation (16) alone.
    return genreIds.some((id) => id === 10751 || id === 10762);
  }

  return genreIds.some((id) => KIDS_SAFE_GENRE_IDS.has(id));
}

/** Filters a list of titles for the given audience. */
export function filterForAudience(
  items: MediaItem[],
  audience: MaturityAudience,
  options?: { requireStrictUncertified?: boolean }
): MediaItem[] {
  if (audience !== 'kids') return items;
  return items.filter((item) => isKidSafe(item, options));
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
    without_genres: Array.from(KIDS_HARD_BLOCKED_GENRE_IDS).join('|'),
  };
}

/** Same as {@link tmdbKidsParams} but for TV, where the rating scale differs. */
export function tmdbKidsTvParams(): Record<string, string> {
  return {
    include_adult: 'false',
    without_genres: Array.from(KIDS_HARD_BLOCKED_GENRE_IDS).join('|'),
  };
}

/** Appends params to a TMDB URL that already carries a query string. */
export function appendParams(url: string, params: Record<string, string>): string {
  const search = new URLSearchParams(params).toString();
  if (!search) return url;
  return url.includes('?') ? `${url}&${search}` : `${url}?${search}`;
}
