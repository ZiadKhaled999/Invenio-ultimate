import type { MediaProvider } from './types.js';
import type {
  MediaItem,
  MediaDetails,
  StreamInfo,
  StreamHint,
  MaturityAudience,
  PersonDetails,
  PersonCredit,
  Episode,
  CastMember,
  CrewMember,
  VideoItem,
  MediaReview,
} from '../../shared/types.js';
import { buildAnimeEmbedStreams, sanitizeAnimeLogoUrl } from '../lib/anime.js';
import { filterForAudience, isExplicitNsfwQuery } from '../lib/maturity.js';
import { NotFoundError } from '../lib/errors.js';

const ANILIST_ENDPOINT = 'https://graphql.anilist.co';
const KITSU_BASE = 'https://kitsu.app/api/edge';
const ARM_IDS_ENDPOINT = 'https://arm.haglund.dev/api/v2/ids';
const ANIME_USER_AGENT = 'InvenioApp/1.0';

const ANILIST_GENRE_TO_TMDB_ID: Record<string, number> = {
  Action: 28,
  Adventure: 12,
  Comedy: 35,
  Drama: 18,
  Ecchi: 10749,
  Fantasy: 14,
  Horror: 27,
  MahouShoujo: 14,
  'Mahou Shoujo': 14,
  Mecha: 878,
  Music: 10402,
  Mystery: 9648,
  Psychological: 53,
  Romance: 10749,
  'Sci-Fi': 878,
  'Slice of Life': 35,
  Sports: 28,
  Supernatural: 14,
  Thriller: 53,
};

interface AniListDate {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}

interface AniListTitle {
  english?: string | null;
  romaji?: string | null;
  native?: string | null;
}

interface AniListMediaRaw {
  id: number;
  idMal?: number | null;
  title?: AniListTitle | null;
  synonyms?: string[] | null;
  description?: string | null;
  coverImage?: { extraLarge?: string | null; large?: string | null; color?: string | null } | null;
  bannerImage?: string | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  duration?: number | null;
  season?: string | null;
  seasonYear?: number | null;
  startDate?: AniListDate | null;
  endDate?: AniListDate | null;
  averageScore?: number | null;
  popularity?: number | null;
  genres?: string[] | null;
  countryOfOrigin?: string | null;
  isAdult?: boolean | null;
  trailer?: { id?: string | null; site?: string | null; thumbnail?: string | null } | null;
  studios?: {
    edges?: Array<{ isMain?: boolean | null; node?: { id?: number; name?: string | null } | null }> | null;
    nodes?: Array<{ id?: number; name?: string | null } | null> | null;
  } | null;
  characters?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number;
        name?: { full?: string | null; native?: string | null } | null;
        image?: { large?: string | null; medium?: string | null } | null;
      } | null;
      voiceActors?: Array<{
        id?: number;
        name?: { full?: string | null; native?: string | null } | null;
        image?: { large?: string | null; medium?: string | null } | null;
      } | null> | null;
    }> | null;
  } | null;
  staff?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number;
        name?: { full?: string | null; native?: string | null } | null;
        image?: { large?: string | null; medium?: string | null } | null;
      } | null;
    }> | null;
  } | null;
  recommendations?: {
    nodes?: Array<{
      mediaRecommendation?: AniListMediaRaw | null;
    }> | null;
  } | null;
  relations?: {
    edges?: Array<{
      relationType?: string | null;
      node?: (AniListMediaRaw & { type?: string | null }) | null;
    }> | null;
  } | null;
  reviews?: {
    nodes?: Array<{
      id?: number;
      summary?: string | null;
      body?: string | null;
      score?: number | null;
      createdAt?: number | null;
      user?: { name?: string | null; avatar?: { medium?: string | null; large?: string | null } | null } | null;
    }> | null;
  } | null;
  streamingEpisodes?: Array<{
    title?: string | null;
    thumbnail?: string | null;
    url?: string | null;
    site?: string | null;
  }> | null;
}

interface ArmIdLookup {
  anilist?: number | null;
  myanimelist?: number | null;
  kitsu?: number | null;
  themoviedb?: number | null;
  'themoviedb-season'?: number | null;
  imdb?: string | null;
  media?: string | null;
}

interface KitsuAnimeAttr {
  canonicalTitle?: string | null;
  synopsis?: string | null;
  ageRating?: string | null;
  posterImage?: { large?: string | null; original?: string | null; medium?: string | null } | null;
  coverImage?: { large?: string | null; original?: string | null; small?: string | null } | null;
  youtubeVideoId?: string | null;
}

interface KitsuEpisodeRaw {
  id: string;
  attributes?: {
    canonicalTitle?: string | null;
    titles?: { en_us?: string | null; en_jp?: string | null; ja_jp?: string | null } | null;
    synopsis?: string | null;
    description?: string | null;
    number?: number | null;
    relativeNumber?: number | null;
    seasonNumber?: number | null;
    length?: number | null;
    airdate?: string | null;
    thumbnail?: { original?: string | null; large?: string | null; medium?: string | null } | null;
  };
}

export interface AniListSearchMatch extends MediaItem {
  _matchTitles?: string[];
  _popularity?: number;
}

function safeHttpsUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined;
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.href;
  } catch {
    return undefined;
  }
}

export function cleanAnimeText(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/~!([\s\S]*?)!~/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned || undefined;
}

function formatAniListDateIso(d?: AniListDate | null): string | undefined {
  if (!d?.year) return undefined;
  const y = String(d.year).padStart(4, '0');
  const m = String(d.month || 1).padStart(2, '0');
  const day = String(d.day || 1).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatAniListDateDisplay(d?: AniListDate | null): string | undefined {
  if (!d?.year) return undefined;
  try {
    const dt = new Date(Date.UTC(d.year, Math.max(0, (d.month || 1) - 1), d.day || 1));
    return dt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return String(d.year);
  }
}

function formatAniListStatus(status?: string | null): string | undefined {
  switch (String(status || '').toUpperCase()) {
    case 'FINISHED':
      return 'Ended';
    case 'RELEASING':
      return 'Returning Series';
    case 'NOT_YET_RELEASED':
      return 'In Production';
    case 'CANCELLED':
      return 'Canceled';
    case 'HIATUS':
      return 'On Hiatus';
    default:
      return undefined;
  }
}

function pickTitle(t?: AniListTitle | null): string {
  return (t?.english || t?.romaji || t?.native || 'Untitled Anime').trim();
}

function mapGenresToIds(genres: string[]): number[] {
  const ids = new Set<number>([16]); // Always include Animation (16)
  for (const g of genres) {
    const mapped = ANILIST_GENRE_TO_TMDB_ID[g];
    if (mapped) ids.add(mapped);
  }
  return Array.from(ids);
}

function mapAniListFormatToType(format?: string | null): 'movie' | 'series' {
  return String(format || '').toUpperCase() === 'MOVIE' ? 'movie' : 'series';
}

export function normalizeMatchTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[:\-–—.,!?'"`~()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Lightweight in-memory micro-cache to stay well within AniList (~90/min) & Kitsu limits.
const upCache = new Map<string, { value: unknown; expiresAt: number }>();

function getUpCache<T>(key: string): T | null {
  const hit = upCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    upCache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setUpCache(key: string, value: unknown, ttlMs: number): void {
  if (upCache.size > 400) {
    const firstKey = upCache.keys().next().value;
    if (firstKey) upCache.delete(firstKey);
  }
  upCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export class AniListProvider implements MediaProvider {
  public readonly name = 'anilist';
  public readonly displayName = 'AniList + Kitsu (Anime Database)';
  public readonly enabled = true;

  private get tmdbApiKey(): string {
    if (process.env.TMDB_API_KEY && process.env.TMDB_API_KEY !== 'YOUR_TMDB_API_KEY') {
      return process.env.TMDB_API_KEY;
    }
    return '8265bd1679663a7ea12ac168da84d2e8';
  }

  private async queryAniList<T>(query: string, variables: Record<string, unknown>, timeoutMs = 6000): Promise<T | null> {
    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': ANIME_USER_AGENT,
        },
        body: JSON.stringify({ query, variables }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: T };
      return json?.data ?? null;
    } catch {
      return null;
    }
  }

  private async fetchArmByAniListId(anilistId: number): Promise<ArmIdLookup | null> {
    const cacheKey = `arm:ani:${anilistId}`;
    const cached = getUpCache<ArmIdLookup>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetch(`${ARM_IDS_ENDPOINT}?source=anilist&id=${anilistId}`, {
        signal: AbortSignal.timeout(3500),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as ArmIdLookup;
      if (data && typeof data === 'object') {
        setUpCache(cacheKey, data, 6 * 60 * 60 * 1000);
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchKitsuAnime(kitsuId?: number | null, fallbackTitle?: string): Promise<{
    id: string;
    attrs: KitsuAnimeAttr;
  } | null> {
    try {
      if (kitsuId && kitsuId > 0) {
        const cacheKey = `kitsu:anime:${kitsuId}`;
        const cached = getUpCache<{ id: string; attrs: KitsuAnimeAttr }>(cacheKey);
        if (cached) return cached;

        const res = await fetch(`${KITSU_BASE}/anime/${kitsuId}`, {
          signal: AbortSignal.timeout(4000),
          headers: { Accept: 'application/vnd.api+json' },
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { data?: { id: string; attributes: KitsuAnimeAttr } };
        if (json?.data) {
          const out = { id: json.data.id, attrs: json.data.attributes || {} };
          setUpCache(cacheKey, out, 6 * 60 * 60 * 1000);
          return out;
        }
      }

      if (fallbackTitle) {
        const res = await fetch(
          `${KITSU_BASE}/anime?filter[text]=${encodeURIComponent(fallbackTitle)}&page[limit]=3`,
          {
            signal: AbortSignal.timeout(4000),
            headers: { Accept: 'application/vnd.api+json' },
          }
        );
        if (!res.ok) return null;
        const json = (await res.json()) as {
          data?: Array<{ id: string; attributes: KitsuAnimeAttr }>;
        };
        const targetNorm = normalizeMatchTitle(fallbackTitle);
        const match =
          json?.data?.find((d) => normalizeMatchTitle(d.attributes?.canonicalTitle || '') === targetNorm) ||
          json?.data?.[0];
        if (match) {
          return { id: match.id, attrs: match.attributes || {} };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  private async fetchKitsuEpisodes(kitsuId: string, fallbackDuration?: number | null, fallbackBanner?: string): Promise<Episode[]> {
    const cacheKey = `kitsu:eps:${kitsuId}`;
    const cached = getUpCache<Episode[]>(cacheKey);
    if (cached) return cached;

    try {
      const firstRes = await fetch(`${KITSU_BASE}/anime/${kitsuId}/episodes?page[limit]=20&page[offset]=0`, {
        signal: AbortSignal.timeout(4500),
        headers: { Accept: 'application/vnd.api+json' },
      });
      if (!firstRes.ok) return [];
      const firstJson = (await firstRes.json()) as {
        data?: KitsuEpisodeRaw[];
        meta?: { count?: number };
      };

      const allRaw: KitsuEpisodeRaw[] = Array.isArray(firstJson?.data) ? [...firstJson.data] : [];
      const totalCount = typeof firstJson?.meta?.count === 'number' ? firstJson.meta.count : allRaw.length;

      // Kitsu caps page[limit] at 20. Fetch up to 4 more pages in parallel (100 episodes total).
      if (totalCount > 20 && allRaw.length === 20) {
        const maxOffset = Math.min(totalCount - 1, 80);
        const offsets: number[] = [];
        for (let off = 20; off <= maxOffset; off += 20) offsets.push(off);

        const pages = await Promise.all(
          offsets.map(async (off) => {
            try {
              const r = await fetch(`${KITSU_BASE}/anime/${kitsuId}/episodes?page[limit]=20&page[offset]=${off}`, {
                signal: AbortSignal.timeout(4500),
                headers: { Accept: 'application/vnd.api+json' },
              });
              if (!r.ok) return [];
              const j = (await r.json()) as { data?: KitsuEpisodeRaw[] };
              return Array.isArray(j?.data) ? j.data : [];
            } catch {
              return [];
            }
          })
        );
        for (const p of pages) allRaw.push(...p);
      }

      const seenNums = new Set<number>();
      const episodes: Episode[] = [];
      for (let i = 0; i < allRaw.length; i++) {
        const attr = allRaw[i].attributes || {};
        const num = attr.number || attr.relativeNumber || i + 1;
        if (seenNums.has(num)) continue;
        seenNums.add(num);

        const rawTitle =
          attr.canonicalTitle ||
          attr.titles?.en_us ||
          attr.titles?.en_jp ||
          attr.titles?.ja_jp ||
          `Episode ${num}`;
        const thumb =
          safeHttpsUrl(attr.thumbnail?.original) ||
          safeHttpsUrl(attr.thumbnail?.large) ||
          safeHttpsUrl(attr.thumbnail?.medium) ||
          fallbackBanner;
        const mins = attr.length || fallbackDuration || 24;

        episodes.push({
          number: num,
          episodeNumber: num,
          seasonNumber: 1,
          id: `ep-kitsu-${kitsuId}-${num}`,
          title: rawTitle.trim(),
          overview: cleanAnimeText(attr.synopsis || attr.description),
          duration: `${mins}m`,
          still: thumb,
          thumbnail: thumb,
        });
      }

      episodes.sort((a, b) => a.number - b.number);
      if (episodes.length > 0) {
        setUpCache(cacheKey, episodes, 6 * 60 * 60 * 1000);
      }
      return episodes;
    } catch {
      return [];
    }
  }

  private async fetchTmdbExtras(tmdbId: number, isTv: boolean): Promise<{
    logo?: string;
    logos: string[];
    posters: string[];
    backdrops: string[];
    videos: VideoItem[];
    certification?: string;
  } | null> {
    const key = this.tmdbApiKey;
    if (!key || !tmdbId) return null;
    const cacheKey = `tmdb:extras:${isTv ? 'tv' : 'movie'}:${tmdbId}`;
    const cached = getUpCache<{
      logo?: string;
      logos: string[];
      posters: string[];
      backdrops: string[];
      videos: VideoItem[];
      certification?: string;
    }>(cacheKey);
    if (cached) return cached;

    try {
      const kind = isTv ? 'tv' : 'movie';
      const res = await fetch(
        `https://api.themoviedb.org/3/${kind}/${tmdbId}?api_key=${key}&append_to_response=images,videos,content_ratings`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as Record<string, any>;

      const rawLogos = Array.isArray(data.images?.logos) ? data.images.logos : [];
      const engLogo = rawLogos.find((l: any) => l.iso_639_1 === 'en');
      const chosenLogo = engLogo || rawLogos[0];
      const logo = chosenLogo?.file_path
        ? `https://image.tmdb.org/t/p/w500${chosenLogo.file_path}`
        : undefined;
      const logos = rawLogos
        .slice(0, 6)
        .map((l: any) => (l?.file_path ? `https://image.tmdb.org/t/p/w500${l.file_path}` : ''))
        .filter(Boolean);
      const posters = Array.isArray(data.images?.posters)
        ? data.images.posters.slice(0, 10).map((p: any) => `https://image.tmdb.org/t/p/w500${p.file_path}`).filter(Boolean)
        : [];
      const backdrops = Array.isArray(data.images?.backdrops)
        ? data.images.backdrops.slice(0, 10).map((b: any) => `https://image.tmdb.org/t/p/w1280${b.file_path}`).filter(Boolean)
        : [];

      const videos: VideoItem[] = [];
      if (Array.isArray(data.videos?.results)) {
        for (const v of data.videos.results) {
          if (v?.key && v?.site === 'YouTube') {
            videos.push({
              id: String(v.id || v.key),
              key: String(v.key),
              name: v.name || v.type || 'Trailer',
              type: v.type || 'Trailer',
              site: 'YouTube',
              url: `https://www.youtube.com/watch?v=${v.key}`,
              thumbnail: `https://i.ytimg.com/vi/${v.key}/hqdefault.jpg`,
              official: v.official === true,
            });
          }
        }
      }

      const certRows = Array.isArray(data.content_ratings?.results) ? data.content_ratings.results : [];
      const certification =
        certRows.find((r: any) => r.iso_3166_1 === 'US')?.rating ||
        certRows[0]?.rating ||
        undefined;

      const out = { logo, logos, posters, backdrops, videos, certification };
      setUpCache(cacheKey, out, 6 * 60 * 60 * 1000);
      return out;
    } catch {
      return null;
    }
  }

  public mapAniListToMedia(m: AniListMediaRaw): AniListSearchMatch {
    const title = pickTitle(m.title);
    const genres = Array.isArray(m.genres) ? m.genres.filter(Boolean) : [];
    const genreWithAnime = genres.includes('Animation') ? genres : ['Animation', ...genres];
    const type = mapAniListFormatToType(m.format);
    const poster = safeHttpsUrl(m.coverImage?.extraLarge) || safeHttpsUrl(m.coverImage?.large);
    const banner = safeHttpsUrl(m.bannerImage) || poster;
    const year = m.startDate?.year || m.seasonYear || undefined;
    const trailerKey =
      m.trailer?.site?.toLowerCase() === 'youtube' && m.trailer?.id ? m.trailer.id : undefined;

    const matchTitles = [
      m.title?.english,
      m.title?.romaji,
      m.title?.native,
      ...(Array.isArray(m.synonyms) ? m.synonyms : []),
    ]
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim());

    return {
      id: `anilist-${m.id}`,
      provider: 'anilist',
      title,
      poster,
      banner,
      backdrop: safeHttpsUrl(m.bannerImage),
      overview: cleanAnimeText(m.description),
      year,
      releaseDate: formatAniListDateIso(m.startDate),
      type,
      rating:
        typeof m.averageScore === 'number' && m.averageScore > 0
          ? Math.round((m.averageScore / 10) * 10) / 10
          : undefined,
      genre: genreWithAnime,
      genreIds: mapGenresToIds(genres),
      adult: Boolean(m.isAdult),
      originalLanguage: 'ja',
      originCountry: m.countryOfOrigin || 'JP',
      isAnime: true,
      episodesCount: typeof m.episodes === 'number' && m.episodes > 0 ? m.episodes : undefined,
      seasonsCount: type === 'series' ? 1 : undefined,
      trailerKey,
      trailerUrl: trailerKey ? `https://www.youtube.com/watch?v=${trailerKey}` : undefined,
      _matchTitles: matchTitles,
      _popularity: m.popularity ?? 0,
    };
  }

  private static readonly ANIME_GENRE_MAP: Record<string, string> = {
    'anime-action': 'Action',
    'anime-fantasy': 'Fantasy',
    'anime-sci-fi': 'Sci-Fi',
    'anime-comedy': 'Comedy',
    'anime-drama': 'Drama',
    'anime-romance': 'Romance',
    'anime-mystery': 'Mystery',
  };

  private static readonly DEFAULT_SEARCH_FORMATS = ['TV', 'TV_SHORT', 'MOVIE', 'OVA', 'ONA', 'SPECIAL'];

  private async searchKitsuSupplement(
    query: string,
    page: number,
    formatFilter?: string[]
  ): Promise<{ aniIds: number[]; malIds: number[]; fallbackItems: AniListSearchMatch[] }> {
    const offset = Math.max(0, (page - 1) * 20);
    const cacheKey = `kitsu:search:${query.toLowerCase()}:${page}:${(formatFilter || []).join(',')}`;
    const cached = getUpCache<{ aniIds: number[]; malIds: number[]; fallbackItems: AniListSearchMatch[] }>(cacheKey);
    if (cached) return cached;

    try {
      const url = `${KITSU_BASE}/anime?filter[text]=${encodeURIComponent(query)}&include=mappings&page[limit]=20&page[offset]=${offset}`;
      const res = await fetch(url, {
        signal: AbortSignal.timeout(4000),
        headers: { Accept: 'application/vnd.api+json' },
      });
      if (!res.ok) return { aniIds: [], malIds: [], fallbackItems: [] };

      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          attributes?: {
            canonicalTitle?: string | null;
            titles?: Record<string, string | null> | null;
            abbreviatedTitles?: string[] | null;
            synopsis?: string | null;
            startDate?: string | null;
            averageRating?: string | null;
            subtype?: string | null;
            nsfw?: boolean | null;
            posterImage?: { large?: string | null; original?: string | null; medium?: string | null } | null;
            coverImage?: { large?: string | null; original?: string | null } | null;
            episodeCount?: number | null;
            youtubeVideoId?: string | null;
          };
          relationships?: {
            mappings?: { data?: Array<{ id: string; type: string }> };
          };
        }>;
        included?: Array<{
          id: string;
          type: string;
          attributes?: { externalSite?: string | null; externalId?: string | null };
        }>;
      };

      const mappingsById = new Map<string, { site: string; extId: string }>();
      for (const inc of json.included || []) {
        if (inc.type === 'mappings' && inc.attributes?.externalSite && inc.attributes?.externalId) {
          mappingsById.set(inc.id, {
            site: inc.attributes.externalSite.toLowerCase(),
            extId: String(inc.attributes.externalId).trim(),
          });
        }
      }

      const aniIds: number[] = [];
      const malIds: number[] = [];
      const fallbackItems: AniListSearchMatch[] = [];
      const wantMoviesOnly = Boolean(formatFilter && formatFilter.length === 1 && formatFilter[0] === 'MOVIE');
      const wantSeriesOnly = Boolean(formatFilter && !formatFilter.includes('MOVIE'));

      for (const entry of json.data || []) {
        const attr = entry.attributes;
        if (!attr || attr.nsfw) continue;
        const subtype = String(attr.subtype || '').toUpperCase();
        if (subtype === 'MUSIC') continue;
        const isMovie = subtype === 'MOVIE';
        if (wantMoviesOnly && !isMovie) continue;
        if (wantSeriesOnly && isMovie) continue;

        let aniId: number | undefined;
        let malId: number | undefined;
        for (const ref of entry.relationships?.mappings?.data || []) {
          const mapped = mappingsById.get(ref.id);
          if (!mapped || !/^\d+$/.test(mapped.extId)) continue;
          const num = parseInt(mapped.extId, 10);
          if (num <= 0) continue;
          if (mapped.site.startsWith('anilist')) aniId = num;
          else if (mapped.site.startsWith('myanimelist')) malId = num;
        }

        if (aniId) aniIds.push(aniId);
        if (malId) malIds.push(malId);

        // Prepare a MAL-backed fallback item in case AniList batch doesn't return it
        if (!aniId && malId) {
          const title = (attr.titles?.en || attr.canonicalTitle || attr.titles?.en_jp || 'Untitled Anime').trim();
          const poster =
            safeHttpsUrl(attr.posterImage?.large) ||
            safeHttpsUrl(attr.posterImage?.original) ||
            safeHttpsUrl(attr.posterImage?.medium);
          const banner =
            safeHttpsUrl(attr.coverImage?.original) ||
            safeHttpsUrl(attr.coverImage?.large) ||
            poster;
          const yearMatch = typeof attr.startDate === 'string' ? attr.startDate.match(/^(\d{4})/) : null;
          const ratingNum = attr.averageRating ? parseFloat(attr.averageRating) : NaN;
          const matchTitles = [
            attr.canonicalTitle,
            attr.titles?.en,
            attr.titles?.en_jp,
            attr.titles?.ja_jp,
            ...(Array.isArray(attr.abbreviatedTitles) ? attr.abbreviatedTitles : []),
          ].filter((s): s is string => typeof s === 'string' && s.trim().length > 0);

          fallbackItems.push({
            id: `mal-${malId}`,
            provider: 'anilist',
            title,
            poster,
            banner,
            backdrop: safeHttpsUrl(attr.coverImage?.original) || safeHttpsUrl(attr.coverImage?.large),
            overview: cleanAnimeText(attr.synopsis),
            year: yearMatch ? parseInt(yearMatch[1], 10) : undefined,
            releaseDate: typeof attr.startDate === 'string' ? attr.startDate : undefined,
            type: isMovie ? 'movie' : 'series',
            rating: !isNaN(ratingNum) && ratingNum > 0 ? Math.round((ratingNum / 10) * 10) / 10 : undefined,
            genre: ['Animation'],
            genreIds: [16],
            adult: false,
            originalLanguage: 'ja',
            originCountry: 'JP',
            isAnime: true,
            episodesCount: typeof attr.episodeCount === 'number' && attr.episodeCount > 0 ? attr.episodeCount : undefined,
            trailerKey: attr.youtubeVideoId || undefined,
            trailerUrl: attr.youtubeVideoId ? `https://www.youtube.com/watch?v=${attr.youtubeVideoId}` : undefined,
            _matchTitles: matchTitles,
            _popularity: 0,
          });
        }
      }

      const out = { aniIds, malIds, fallbackItems };
      setUpCache(cacheKey, out, 5 * 60 * 1000);
      return out;
    } catch {
      return { aniIds: [], malIds: [], fallbackItems: [] };
    }
  }

  async search(
    query: string,
    page = 1,
    type = 'all',
    audience: MaturityAudience = 'mature'
  ): Promise<AniListSearchMatch[]> {
    const q = query.trim();
    const isKids = audience === 'kids';
    if (isKids && q && isExplicitNsfwQuery(q)) {
      return [];
    }

    const cleanType = type.replace(/^genre-/, '').toLowerCase();
    const formatFilter =
      cleanType === 'movie' || cleanType === 'anime-movies'
        ? ['MOVIE']
        : cleanType === 'series' || cleanType === 'anime-series'
          ? ['TV', 'TV_SHORT', 'ONA', 'OVA', 'SPECIAL']
          : undefined;

    const genreName = AniListProvider.ANIME_GENRE_MAP[cleanType];
    const cacheKey = `ani:search:${q.toLowerCase()}:${page}:${cleanType}:${audience}`;
    const cached = getUpCache<AniListSearchMatch[]>(cacheKey);
    if (cached) return cached;

    const searchQuery = `
      query ($search: String, $page: Int, $perPage: Int, $formats: [MediaFormat], $sort: [MediaSort], $statusIn: [MediaStatus], $genres: [String]) {
        Page(page: $page, perPage: $perPage) {
          media(search: $search, type: ANIME, isAdult: false, format_in: $formats, sort: $sort, status_in: $statusIn, genre_in: $genres) {
            id
            idMal
            title { english romaji native }
            synonyms
            description(asHtml: false)
            coverImage { extraLarge large color }
            bannerImage
            format
            episodes
            duration
            seasonYear
            startDate { year month day }
            averageScore
            popularity
            genres
            countryOfOrigin
            isAdult
            trailer { id site thumbnail }
          }
        }
      }
    `;

    let sort: string[] = q ? ['SEARCH_MATCH', 'POPULARITY_DESC'] : ['TRENDING_DESC', 'POPULARITY_DESC'];
    let statusIn: string[] | undefined;
    if (!q) {
      if (cleanType === 'anime-upcoming') {
        statusIn = ['NOT_YET_RELEASED'];
        sort = ['POPULARITY_DESC', 'TRENDING_DESC'];
      } else if (cleanType === 'anime-most-liked') {
        sort = ['SCORE_DESC', 'POPULARITY_DESC'];
      } else if (cleanType === 'anime-top10') {
        sort = ['POPULARITY_DESC'];
      }
    }

    const variables: Record<string, unknown> = {
      page: Math.max(1, page),
      perPage: q ? 40 : 25,
      formats: formatFilter || AniListProvider.DEFAULT_SEARCH_FORMATS,
      sort,
    };
    if (q) variables.search = q;
    if (statusIn) variables.statusIn = statusIn;
    if (genreName) variables.genres = [genreName];

    // Run AniList GraphQL and Kitsu full-text + mappings in parallel for text searches
    const [aniData, kitsuSup] = await Promise.all([
      this.queryAniList<{ Page?: { media?: AniListMediaRaw[] } }>(searchQuery, variables, 5500),
      q.length >= 2
        ? this.searchKitsuSupplement(q, page, formatFilter)
        : Promise.resolve({ aniIds: [] as number[], malIds: [] as number[], fallbackItems: [] as AniListSearchMatch[] }),
    ]);

    const primaryList = Array.isArray(aniData?.Page?.media) ? aniData!.Page!.media! : [];
    const seenAniIds = new Set<number>();
    const seenMalIds = new Set<number>();
    const combinedRaw: AniListMediaRaw[] = [];

    for (const m of primaryList) {
      if (!m?.id || m.isAdult) continue;
      seenAniIds.add(m.id);
      if (m.idMal) seenMalIds.add(m.idMal);
      combinedRaw.push(m);
    }

    // Batch-resolve any Kitsu-discovered AniList/MAL IDs missing from AniList's top page
    const missingAniIds = kitsuSup.aniIds.filter((id) => !seenAniIds.has(id)).slice(0, 20);
    const missingMalIds = kitsuSup.malIds.filter((id) => !seenMalIds.has(id)).slice(0, 20);

    if (missingAniIds.length > 0 || missingMalIds.length > 0) {
      const resolveQuery = `
        query ($ids: [Int], $malIds: [Int], $formats: [MediaFormat]) {
          byId: Page(page: 1, perPage: 20) {
            media(id_in: $ids, type: ANIME, isAdult: false, format_in: $formats) {
              id idMal title { english romaji native } synonyms description(asHtml: false)
              coverImage { extraLarge large color } bannerImage format episodes duration
              seasonYear startDate { year month day } averageScore popularity genres countryOfOrigin isAdult
              trailer { id site thumbnail }
            }
          }
          byMal: Page(page: 1, perPage: 20) {
            media(idMal_in: $malIds, type: ANIME, isAdult: false, format_in: $formats) {
              id idMal title { english romaji native } synonyms description(asHtml: false)
              coverImage { extraLarge large color } bannerImage format episodes duration
              seasonYear startDate { year month day } averageScore popularity genres countryOfOrigin isAdult
              trailer { id site thumbnail }
            }
          }
        }
      `;
      const extraData = await this.queryAniList<{
        byId?: { media?: AniListMediaRaw[] };
        byMal?: { media?: AniListMediaRaw[] };
      }>(
        resolveQuery,
        {
          ids: missingAniIds.length > 0 ? missingAniIds : [-1],
          malIds: missingMalIds.length > 0 ? missingMalIds : [-1],
          formats: formatFilter || AniListProvider.DEFAULT_SEARCH_FORMATS,
        },
        4000
      );

      for (const m of [...(extraData?.byId?.media || []), ...(extraData?.byMal?.media || [])]) {
        if (!m?.id || m.isAdult || seenAniIds.has(m.id)) continue;
        seenAniIds.add(m.id);
        if (m.idMal) seenMalIds.add(m.idMal);
        combinedRaw.push(m);
      }
    }

    const mapped: AniListSearchMatch[] = combinedRaw.map((m) => this.mapAniListToMedia(m));

    // Append any remaining MAL-mapped Kitsu items that still weren't resolved via AniList batch
    const seenTitleYear = new Set<string>(
      mapped.map((item) => `${item.type}:${normalizeMatchTitle(item.title)}:${item.year || ''}`)
    );
    for (const fb of kitsuSup.fallbackItems) {
      const rawMal = parseInt(fb.id.replace('mal-', ''), 10);
      if (!isNaN(rawMal) && seenMalIds.has(rawMal)) continue;
      const key = `${fb.type}:${normalizeMatchTitle(fb.title)}:${fb.year || ''}`;
      if (seenTitleYear.has(key)) continue;
      seenTitleYear.add(key);
      mapped.push(fb);
    }

    const finalList = isKids
      ? (filterForAudience(mapped, 'kids', { requireStrictUncertified: true }) as AniListSearchMatch[])
      : mapped;

    setUpCache(cacheKey, finalList, 5 * 60 * 1000);
    return finalList;
  }

  private parseNumericId(rawId: string): number | null {
    const clean = String(rawId || '')
      .replace(/^anilist-/i, '')
      .replace(/^mal-/i, '')
      .trim();
    if (!/^\d+$/.test(clean)) return null;
    const n = parseInt(clean, 10);
    if (!Number.isSafeInteger(n) || n <= 0 || n > 2147483647) return null;
    return n;
  }

  async details(id: string, _season?: number): Promise<MediaDetails> {
    const isMalPrefix = String(id).toLowerCase().startsWith('mal-');
    const numericId = this.parseNumericId(id);
    if (!numericId) {
      throw new NotFoundError(`Invalid AniList ID: ${id}`);
    }

    const detailQuery = `
      query ($id: Int, $idMal: Int) {
        Media(id: $id, idMal: $idMal, type: ANIME) {
          id
          idMal
          title { english romaji native }
          synonyms
          description(asHtml: false)
          coverImage { extraLarge large color }
          bannerImage
          format
          status
          episodes
          duration
          season
          seasonYear
          startDate { year month day }
          endDate { year month day }
          averageScore
          popularity
          genres
          countryOfOrigin
          isAdult
          trailer { id site thumbnail }
          studios {
            edges {
              isMain
              node { id name }
            }
          }
          characters(sort: [ROLE, RELEVANCE, ID], perPage: 25) {
            edges {
              role
              node {
                id
                name { full native }
                image { large medium }
              }
              voiceActors(language: JAPANESE, sort: [RELEVANCE, ID]) {
                id
                name { full native }
                image { large medium }
              }
            }
          }
          staff(sort: [RELEVANCE, ID], perPage: 20) {
            edges {
              role
              node {
                id
                name { full native }
                image { large medium }
              }
            }
          }
          recommendations(sort: [RATING_DESC, ID], perPage: 12) {
            nodes {
              mediaRecommendation {
                id
                idMal
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
                format
                episodes
                seasonYear
                startDate { year month day }
                averageScore
                genres
                countryOfOrigin
                isAdult
              }
            }
          }
          relations {
            edges {
              relationType
              node {
                id
                idMal
                type
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
                format
                episodes
                seasonYear
                startDate { year month day }
                averageScore
                genres
                countryOfOrigin
                isAdult
              }
            }
          }
          reviews(sort: [RATING_DESC, ID], perPage: 9) {
            nodes {
              id
              summary
              body
              score
              createdAt
              user {
                name
                avatar { medium large }
              }
            }
          }
          streamingEpisodes {
            title
            thumbnail
            url
            site
          }
        }
      }
    `;

    const variables = isMalPrefix ? { idMal: numericId } : { id: numericId };

    const [aniData, initialArm] = await Promise.all([
      this.queryAniList<{ Media?: AniListMediaRaw | null }>(detailQuery, variables, 7000),
      !isMalPrefix ? this.fetchArmByAniListId(numericId) : Promise.resolve(null),
    ]);

    const media = aniData?.Media;
    if (!media) {
      throw new NotFoundError(`AniList title not found: ${id}`);
    }

    const arm = initialArm || (await this.fetchArmByAniListId(media.id));
    const baseItem = this.mapAniListToMedia(media);
    const isTv = baseItem.type === 'series';

    const tmdbTypeIsTv =
      arm?.media ? !['MOVIE'].includes(String(arm.media).toUpperCase()) : isTv;

    // Fetch Kitsu metadata/episodes and optional TMDB logos/backdrops in parallel.
    const [kitsuAnime, tmdbExtras] = await Promise.all([
      this.fetchKitsuAnime(arm?.kitsu, baseItem.title),
      arm?.themoviedb ? this.fetchTmdbExtras(arm.themoviedb, tmdbTypeIsTv) : Promise.resolve(null),
    ]);

    const kitsuBanner =
      safeHttpsUrl(kitsuAnime?.attrs?.coverImage?.original) ||
      safeHttpsUrl(kitsuAnime?.attrs?.coverImage?.large);
    const kitsuPoster =
      safeHttpsUrl(kitsuAnime?.attrs?.posterImage?.original) ||
      safeHttpsUrl(kitsuAnime?.attrs?.posterImage?.large);

    const effectiveBanner = baseItem.backdrop || kitsuBanner || tmdbExtras?.backdrops?.[0] || baseItem.poster;
    const effectivePoster = baseItem.poster || kitsuPoster || tmdbExtras?.posters?.[0];

    let episodes: Episode[] | undefined;
    if (isTv) {
      let kitsuEpisodes: Episode[] = [];
      if (kitsuAnime?.id) {
        kitsuEpisodes = await this.fetchKitsuEpisodes(kitsuAnime.id, media.duration, effectiveBanner);
      }

      if (kitsuEpisodes.length > 0) {
        // Fill any remaining episodes beyond Kitsu's 100-episode cap if total exceeds 100
        const total = Math.max(kitsuEpisodes.length, media.episodes || 0);
        if (total > kitsuEpisodes.length && kitsuEpisodes.length >= 100) {
          const maxNum = kitsuEpisodes[kitsuEpisodes.length - 1]?.number || kitsuEpisodes.length;
          for (let n = maxNum + 1; n <= total; n++) {
            kitsuEpisodes.push({
              number: n,
              episodeNumber: n,
              seasonNumber: 1,
              id: `ep-anilist-${media.id}-${n}`,
              title: `Episode ${n}`,
              duration: media.duration ? `${media.duration}m` : '24m',
              still: effectiveBanner,
              thumbnail: effectiveBanner,
            });
          }
        }
        episodes = kitsuEpisodes;
      } else if (Array.isArray(media.streamingEpisodes) && media.streamingEpisodes.length > 0) {
        episodes = media.streamingEpisodes.map((se, idx) => {
          const raw = (se.title || '').trim();
          const epMatch = raw.match(/episode\s+(\d+)\s*[-:]?\s*(.*)/i);
          const epNum = epMatch ? parseInt(epMatch[1], 10) : idx + 1;
          const cleanEpTitle = epMatch && epMatch[2] ? epMatch[2].trim() : raw || `Episode ${epNum}`;
          const thumb = safeHttpsUrl(se.thumbnail) || effectiveBanner;
          return {
            number: epNum,
            episodeNumber: epNum,
            seasonNumber: 1,
            id: `ep-anilist-${media.id}-${epNum}`,
            title: cleanEpTitle,
            duration: media.duration ? `${media.duration}m` : '24m',
            still: thumb,
            thumbnail: thumb,
          };
        });
      } else if (media.episodes && media.episodes > 0) {
        const count = Math.min(500, media.episodes);
        episodes = Array.from({ length: count }, (_, i) => ({
          number: i + 1,
          episodeNumber: i + 1,
          seasonNumber: 1,
          id: `ep-anilist-${media.id}-${i + 1}`,
          title: `Episode ${i + 1}`,
          duration: media.duration ? `${media.duration}m` : '24m',
          still: effectiveBanner,
          thumbnail: effectiveBanner,
        }));
      } else {
        // Airing anime with unknown total episode count — provide Episode 1 at minimum
        episodes = [
          {
            number: 1,
            episodeNumber: 1,
            seasonNumber: 1,
            id: `ep-anilist-${media.id}-1`,
            title: 'Episode 1',
            duration: media.duration ? `${media.duration}m` : '24m',
            still: effectiveBanner,
            thumbnail: effectiveBanner,
          },
        ];
      }
    }

    // Cast & Voice Actors
    const castMembers: CastMember[] = [];
    const seenCast = new Set<string>();
    for (const edge of media.characters?.edges || []) {
      const charNode = edge?.node;
      if (!charNode?.name?.full) continue;
      const va = Array.isArray(edge.voiceActors) ? edge.voiceActors[0] : undefined;
      if (va?.id && va.name?.full) {
        const key = `va-${va.id}-${charNode.id || charNode.name.full}`;
        if (seenCast.has(key)) continue;
        seenCast.add(key);
        castMembers.push({
          id: `anilist-staff-${va.id}`,
          name: va.name.full,
          character: `${charNode.name.full}${edge.role === 'MAIN' ? ' (Main)' : ''}`,
          profileUrl:
            safeHttpsUrl(va.image?.large) ||
            safeHttpsUrl(va.image?.medium) ||
            safeHttpsUrl(charNode.image?.large),
        });
      } else {
        const key = `char-${charNode.id || charNode.name.full}`;
        if (seenCast.has(key)) continue;
        seenCast.add(key);
        castMembers.push({
          id: charNode.id ? `anilist-char-${charNode.id}` : charNode.name.full,
          name: charNode.name.full,
          character: edge.role === 'MAIN' ? 'Main Character' : 'Supporting',
          profileUrl: safeHttpsUrl(charNode.image?.large) || safeHttpsUrl(charNode.image?.medium),
        });
      }
      if (castMembers.length >= 30) break;
    }

    // Staff / Crew
    const crewMembers: CrewMember[] = [];
    const seenCrew = new Set<string>();
    for (const edge of media.staff?.edges || []) {
      const sNode = edge?.node;
      if (!sNode?.name?.full) continue;
      const role = edge.role || 'Staff';
      const key = `${sNode.id || sNode.name.full}-${role}`;
      if (seenCrew.has(key)) continue;
      seenCrew.add(key);
      crewMembers.push({
        id: sNode.id ? `anilist-staff-${sNode.id}` : sNode.name.full,
        name: sNode.name.full,
        job: role,
        department: role,
        profileUrl: safeHttpsUrl(sNode.image?.large) || safeHttpsUrl(sNode.image?.medium),
      });
      if (crewMembers.length >= 25) break;
    }

    const director =
      crewMembers.find((c) => c.job?.toLowerCase() === 'director')?.name ||
      crewMembers.find((c) => c.job?.toLowerCase().includes('director'))?.name ||
      crewMembers[0]?.name;

    // Studios
    const studios = Array.isArray(media.studios?.edges)
      ? media.studios!.edges!
          .slice()
          .sort((a, b) => (b.isMain ? 1 : 0) - (a.isMain ? 1 : 0))
          .map((e) => e.node?.name)
          .filter((n): n is string => Boolean(n))
      : [];

    // Trailers & Videos
    const videos: VideoItem[] = [];
    const seenVideoKeys = new Set<string>();
    const addYoutube = (key: string | null | undefined, name: string, official = true) => {
      if (!key || seenVideoKeys.has(key)) return;
      seenVideoKeys.add(key);
      videos.push({
        id: `yt-${key}`,
        key,
        name,
        type: 'Trailer',
        site: 'YouTube',
        url: `https://www.youtube.com/watch?v=${key}`,
        thumbnail: `https://i.ytimg.com/vi/${key}/hqdefault.jpg`,
        official,
      });
    };

    if (media.trailer?.site?.toLowerCase() === 'youtube' && media.trailer.id) {
      addYoutube(media.trailer.id, `${baseItem.title} — Trailer`, true);
    }
    if (kitsuAnime?.attrs?.youtubeVideoId) {
      addYoutube(kitsuAnime.attrs.youtubeVideoId, `${baseItem.title} — PV`, true);
    }
    for (const v of tmdbExtras?.videos || []) {
      addYoutube(v.key, v.name, Boolean(v.official));
    }

    // Recommendations (from AniList recommendations + related anime sequels/prequels)
    const recItems: MediaItem[] = [];
    const seenRecIds = new Set<string>([baseItem.id]);
    for (const node of media.recommendations?.nodes || []) {
      const rec = node?.mediaRecommendation;
      if (!rec?.id || rec.isAdult) continue;
      const mappedRec = this.mapAniListToMedia(rec);
      if (seenRecIds.has(mappedRec.id)) continue;
      seenRecIds.add(mappedRec.id);
      recItems.push(mappedRec);
      if (recItems.length >= 12) break;
    }
    if (recItems.length < 12) {
      for (const edge of media.relations?.edges || []) {
        const rel = edge?.node;
        if (!rel?.id || rel.isAdult || (rel.type && rel.type !== 'ANIME')) continue;
        const mappedRel = this.mapAniListToMedia(rel);
        if (seenRecIds.has(mappedRel.id)) continue;
        seenRecIds.add(mappedRel.id);
        recItems.push(mappedRel);
        if (recItems.length >= 12) break;
      }
    }

    // Reviews
    const reviews: MediaReview[] = (media.reviews?.nodes || [])
      .map((r, idx): MediaReview | null => {
        const contentParts = [cleanAnimeText(r.summary), cleanAnimeText(r.body)].filter(Boolean);
        const content = contentParts.join('\n\n');
        if (!content) return null;
        return {
          id: String(r.id || `review-${idx}`),
          author: r.user?.name || 'AniList Member',
          avatarUrl: safeHttpsUrl(r.user?.avatar?.large) || safeHttpsUrl(r.user?.avatar?.medium),
          date: r.createdAt
            ? new Date(r.createdAt * 1000).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })
            : undefined,
          rating: typeof r.score === 'number' && r.score > 0 ? Math.round((r.score / 10) * 10) / 10 : undefined,
          content,
        };
      })
      .filter((r): r is MediaReview => r !== null);

    // Art galleries (Posters + Backdrops)
    const posters = Array.from(
      new Set([effectivePoster, kitsuPoster, ...(tmdbExtras?.posters || [])].filter((u): u is string => Boolean(u)))
    ).slice(0, 12);
    const backdrops = Array.from(
      new Set(
        [
          safeHttpsUrl(media.bannerImage),
          kitsuBanner,
          ...(tmdbExtras?.backdrops || []),
        ].filter((u): u is string => Boolean(u))
      )
    ).slice(0, 12);

    const durationMin = media.duration || undefined;
    const romajiSubtitle =
      media.title?.romaji && media.title.romaji !== baseItem.title
        ? media.title.romaji
        : media.title?.native && media.title.native !== baseItem.title
          ? media.title.native
          : undefined;

    const overviewText =
      cleanAnimeText(media.description) || cleanAnimeText(kitsuAnime?.attrs?.synopsis);

    const certification =
      tmdbExtras?.certification || kitsuAnime?.attrs?.ageRating || undefined;

    return {
      ...baseItem,
      poster: effectivePoster,
      banner: effectiveBanner,
      backdrop: safeHttpsUrl(media.bannerImage) || kitsuBanner || tmdbExtras?.backdrops?.[0],
      logo: tmdbExtras?.logo,
      logos: tmdbExtras?.logos,
      overview: overviewText,
      description: overviewText,
      certification,
      tagline: romajiSubtitle,
      status: formatAniListStatus(media.status),
      firstAired: formatAniListDateDisplay(media.startDate),
      lastAired: formatAniListDateDisplay(media.endDate),
      studios: studios.length > 0 ? studios : undefined,
      countries: [media.countryOfOrigin === 'JP' || !media.countryOfOrigin ? 'Japan' : media.countryOfOrigin],
      originalLanguage: 'JA',
      episodeLength: durationMin
        ? `${Math.floor(durationMin / 60) > 0 ? `${Math.floor(durationMin / 60)}h ` : ''}${durationMin % 60}m`
        : undefined,
      runtime: durationMin,
      cast: castMembers.slice(0, 6).map((c) => c.name),
      castMembers,
      crewMembers,
      director,
      genres: baseItem.genre,
      seasonsCount: isTv ? 1 : undefined,
      episodesCount: isTv ? (episodes?.length || media.episodes || undefined) : undefined,
      episodes,
      recommendations: recItems,
      reviews,
      videos,
      trailerKey: videos[0]?.key || baseItem.trailerKey,
      trailerUrl: videos[0]?.url || baseItem.trailerUrl,
      posters,
      backdrops,
      photos: backdrops,
    };
  }

  async streams(id: string, _season?: number, episode?: number, hint?: StreamHint): Promise<StreamInfo[]> {
    const isMalPrefix = String(id).toLowerCase().startsWith('mal-');
    const numericId = this.parseNumericId(id);
    if (!numericId) return [];

    const epNum = episode && episode > 0 ? Math.floor(episode) : 1;
    let logoUrl = sanitizeAnimeLogoUrl(hint?.logo);
    let resolvedTitle = hint?.title;
    let anilistId: number | undefined = isMalPrefix ? undefined : numericId;
    let malId: number | undefined = isMalPrefix ? numericId : undefined;

    // Fetch ARM mapping (gives TMDB logo bridge + MAL ID) if logo isn't already known
    if (!logoUrl || !anilistId) {
      const arm = anilistId ? await this.fetchArmByAniListId(anilistId) : null;
      if (arm) {
        if (!malId && arm.myanimelist) malId = arm.myanimelist;
        if (!logoUrl && arm.themoviedb) {
          const isTv = arm.media ? !['MOVIE'].includes(String(arm.media).toUpperCase()) : hint?.type !== 'movie';
          const extras = await this.fetchTmdbExtras(arm.themoviedb, isTv);
          logoUrl = sanitizeAnimeLogoUrl(extras?.logo);
        }
      }
    }

    if (!anilistId && malId) {
      const malLookup = await this.queryAniList<{ Media?: { id: number; title?: AniListTitle | null } | null }>(
        `query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { id title { english romaji } } }`,
        { idMal: malId },
        3500
      );
      if (malLookup?.Media?.id) {
        anilistId = malLookup.Media.id;
        resolvedTitle = resolvedTitle || pickTitle(malLookup.Media.title);
      }
    }

    return buildAnimeEmbedStreams(
      { anilistId, malId, episode: epNum },
      { logoUrl, title: resolvedTitle }
    );
  }

  async person(personId: string | number): Promise<PersonDetails | null> {
    const raw = String(personId || '').trim();
    const isChar = raw.toLowerCase().startsWith('anilist-char-');
    const cleanNum = raw.replace(/^anilist-(staff|char)-/i, '').trim();
    if (!/^\d+$/.test(cleanNum)) return null;
    const numId = parseInt(cleanNum, 10);
    if (!Number.isSafeInteger(numId) || numId <= 0) return null;

    if (isChar) {
      const charQuery = `
        query ($id: Int) {
          Character(id: $id) {
            id
            name { full native }
            description(asHtml: false)
            image { large medium }
            media(sort: POPULARITY_DESC, perPage: 25) {
              edges {
                characterRole
                node {
                  id
                  type
                  title { english romaji native }
                  coverImage { extraLarge large }
                  bannerImage
                  format
                  startDate { year }
                  averageScore
                  isAdult
                }
              }
            }
          }
        }
      `;
      const data = await this.queryAniList<{
        Character?: {
          id: number;
          name?: { full?: string | null; native?: string | null } | null;
          description?: string | null;
          image?: { large?: string | null; medium?: string | null } | null;
          media?: { edges?: Array<{ characterRole?: string | null; node?: (AniListMediaRaw & { type?: string }) | null }> };
        } | null;
      }>(charQuery, { id: numId }, 6000);

      const ch = data?.Character;
      if (!ch) return null;

      const credits: PersonCredit[] = [];
      const knownFor: MediaItem[] = [];
      const seen = new Set<string>();

      for (const edge of ch.media?.edges || []) {
        const m = edge?.node;
        if (!m?.id || m.isAdult || (m.type && m.type !== 'ANIME')) continue;
        const item = this.mapAniListToMedia(m);
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        knownFor.push(item);
        credits.push({
          id: item.id,
          provider: 'anilist',
          title: item.title,
          poster: item.poster,
          banner: item.banner,
          year: item.year,
          type: item.type,
          rating: item.rating,
          character: edge.characterRole === 'MAIN' ? 'Main Role' : 'Appears In',
          popularity: m.popularity ?? 0,
        });
      }

      return {
        id: `anilist-char-${ch.id}`,
        name: ch.name?.full || ch.name?.native || 'Character',
        biography: cleanAnimeText(ch.description),
        profileUrl: safeHttpsUrl(ch.image?.large) || safeHttpsUrl(ch.image?.medium),
        knownFor: knownFor.slice(0, 12),
        castCredits: credits,
        crewCredits: [],
        allCredits: credits,
      };
    }

    const staffQuery = `
      query ($id: Int) {
        Staff(id: $id) {
          id
          name { full native }
          description(asHtml: false)
          homeTown
          dateOfBirth { year month day }
          dateOfDeath { year month day }
          image { large medium }
          primaryOccupations
          characters(sort: FAVOURITES_DESC, perPage: 25) {
            edges {
              node { name { full } }
              media {
                id
                type
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
                format
                startDate { year }
                averageScore
                popularity
                isAdult
              }
            }
          }
          staffMedia(sort: POPULARITY_DESC, perPage: 25) {
            edges {
              staffRole
              node {
                id
                type
                title { english romaji native }
                coverImage { extraLarge large }
                bannerImage
                format
                startDate { year }
                averageScore
                popularity
                isAdult
              }
            }
          }
        }
      }
    `;

    const data = await this.queryAniList<{
      Staff?: {
        id: number;
        name?: { full?: string | null; native?: string | null } | null;
        description?: string | null;
        homeTown?: string | null;
        dateOfBirth?: AniListDate | null;
        dateOfDeath?: AniListDate | null;
        image?: { large?: string | null; medium?: string | null } | null;
        primaryOccupations?: string[] | null;
        characters?: {
          edges?: Array<{
            node?: { name?: { full?: string | null } | null } | null;
            media?: Array<(AniListMediaRaw & { type?: string }) | null> | null;
          }> | null;
        } | null;
        staffMedia?: {
          edges?: Array<{
            staffRole?: string | null;
            node?: (AniListMediaRaw & { type?: string }) | null;
          }> | null;
        } | null;
      } | null;
    }>(staffQuery, { id: numId }, 6000);

    const st = data?.Staff;
    if (!st) return null;

    const castCredits: PersonCredit[] = [];
    const seenCast = new Set<string>();
    for (const edge of st.characters?.edges || []) {
      const charName = edge?.node?.name?.full || 'Voice Role';
      for (const m of edge?.media || []) {
        if (!m?.id || m.isAdult || (m.type && m.type !== 'ANIME')) continue;
        const item = this.mapAniListToMedia(m);
        const key = `${item.id}-${charName}`;
        if (seenCast.has(key)) continue;
        seenCast.add(key);
        castCredits.push({
          id: item.id,
          provider: 'anilist',
          title: item.title,
          poster: item.poster,
          banner: item.banner,
          year: item.year,
          type: item.type,
          rating: item.rating,
          character: charName,
          popularity: m.popularity ?? 0,
        });
      }
    }

    const crewCredits: PersonCredit[] = [];
    const seenCrew = new Set<string>();
    for (const edge of st.staffMedia?.edges || []) {
      const m = edge?.node;
      if (!m?.id || m.isAdult || (m.type && m.type !== 'ANIME')) continue;
      const item = this.mapAniListToMedia(m);
      const role = edge.staffRole || 'Staff';
      const key = `${item.id}-${role}`;
      if (seenCrew.has(key)) continue;
      seenCrew.add(key);
      crewCredits.push({
        id: item.id,
        provider: 'anilist',
        title: item.title,
        poster: item.poster,
        banner: item.banner,
        year: item.year,
        type: item.type,
        rating: item.rating,
        job: role,
        department: role,
        popularity: m.popularity ?? 0,
      });
    }

    const allMap = new Map<string, PersonCredit>();
    for (const c of [...castCredits, ...crewCredits]) {
      if (!allMap.has(c.id)) allMap.set(c.id, c);
    }
    const allCredits = Array.from(allMap.values()).sort(
      (a, b) => (b.popularity ?? 0) - (a.popularity ?? 0)
    );

    const knownFor: MediaItem[] = allCredits.slice(0, 12).map((c) => ({
      id: c.id,
      provider: 'anilist',
      title: c.title,
      poster: c.poster,
      banner: c.banner,
      year: c.year,
      type: c.type,
      rating: c.rating,
      isAnime: true,
    }));

    return {
      id: `anilist-staff-${st.id}`,
      name: st.name?.full || st.name?.native || 'Anime Staff',
      biography: cleanAnimeText(st.description),
      birthday: formatAniListDateDisplay(st.dateOfBirth),
      deathday: formatAniListDateDisplay(st.dateOfDeath),
      placeOfBirth: st.homeTown || undefined,
      knownForDepartment: st.primaryOccupations?.[0] || 'Anime',
      profileUrl: safeHttpsUrl(st.image?.large) || safeHttpsUrl(st.image?.medium),
      knownFor,
      castCredits,
      crewCredits,
      allCredits,
    };
  }
}
