import type { StreamInfo } from '../../shared/types.js';

interface ArmEntry {
  anilist?: number | null;
  myanimelist?: number | null;
  media?: string | null;
  themoviedb?: number | null;
  'themoviedb-season'?: number | null;
}

interface AniListMeta {
  id: number;
  idMal?: number | null;
  episodes?: number | null;
  format?: string | null;
  status?: string | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  title?: { english?: string | null; romaji?: string | null } | null;
}

export interface ResolvedAnimeIds {
  anilistId?: number;
  malId?: number;
  episode: number;
}

const ANIME_EMBED_ACCENT = 'e50914'; // Invenio red accent (6 hex chars, no #)
const ANIME_EMBED_CAPTION_COLOR = 'ffffff'; // White subtitles (6 hex chars, no #)

/**
 * Sanitize a TMDB (or CDN) logo URL so only valid HTTPS image URLs under
 * AnimeEmbed's 512-char limit without credentials or Invenio branding are passed.
 */
export function sanitizeAnimeLogoUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' || u.username || u.password) return undefined;
    // Never pass Invenio's own logo
    if (trimmed.toLowerCase().includes('invenio-logo')) return undefined;
    return u.href;
  } catch {
    return undefined;
  }
}

export function buildAnimeEmbedUrl(params: {
  idType: 'ani' | 'mal';
  id: number;
  episode: number;
  logoUrl?: string;
  title?: string;
  server?: 1 | 2;
}): string {
  const safeId = Math.max(1, Math.min(2147483647, Math.floor(params.id)));
  const safeEp = Math.max(1, Math.min(100000, Math.floor(params.episode)));
  const u = new URL(`/embed/${params.idType}/${safeId}/${safeEp}`, 'https://animeembed.com');
  const q = new URLSearchParams({
    track: 'sub',
    autoPlay: '1',
    autoSkip: '1',
    accent: ANIME_EMBED_ACCENT,
    captionColor: ANIME_EMBED_CAPTION_COLOR,
  });

  if (params.server && params.server !== 1) {
    q.set('server', String(params.server));
  }

  const safeLogo = sanitizeAnimeLogoUrl(params.logoUrl);
  if (safeLogo) {
    q.set('logo', safeLogo);
    q.set('logoPos', 'bl');
  }

  if (params.title) {
    const cleanTitle = params.title.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 100);
    if (cleanTitle) {
      q.set('title', cleanTitle);
    }
  }

  u.search = q.toString();
  return u.href;
}

export function buildAnimeEmbedStreams(
  resolved: ResolvedAnimeIds,
  options?: { logoUrl?: string; title?: string }
): StreamInfo[] {
  const streams: StreamInfo[] = [];

  if (resolved.anilistId && resolved.anilistId > 0) {
    streams.push({
      title: 'AnimeEmbed · Server 1 (AniList)',
      url: buildAnimeEmbedUrl({
        idType: 'ani',
        id: resolved.anilistId,
        episode: resolved.episode,
        logoUrl: options?.logoUrl,
        title: options?.title,
        server: 1,
      }),
      quality: 'Auto',
      type: 'iframe',
      format: 'iframe',
      provider: 'animeembed',
    });
    streams.push({
      title: 'AnimeEmbed · Server 2',
      url: buildAnimeEmbedUrl({
        idType: 'ani',
        id: resolved.anilistId,
        episode: resolved.episode,
        logoUrl: options?.logoUrl,
        title: options?.title,
        server: 2,
      }),
      quality: 'Auto',
      type: 'iframe',
      format: 'iframe',
      provider: 'animeembed',
    });
  } else if (resolved.malId && resolved.malId > 0) {
    streams.push({
      title: 'AnimeEmbed · Server 1 (MAL)',
      url: buildAnimeEmbedUrl({
        idType: 'mal',
        id: resolved.malId,
        episode: resolved.episode,
        logoUrl: options?.logoUrl,
        title: options?.title,
        server: 1,
      }),
      quality: 'Auto',
      type: 'iframe',
      format: 'iframe',
      provider: 'animeembed',
    });
  }

  return streams;
}

async function fetchArmMappings(rawTmdbId: string): Promise<ArmEntry[]> {
  try {
    const res = await fetch(`https://arm.haglund.dev/api/v2/themoviedb?id=${encodeURIComponent(rawTmdbId)}`, {
      signal: AbortSignal.timeout(5000),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as ArmEntry[]) : [];
  } catch {
    return [];
  }
}

async function fetchAniListBatchByIds(ids: number[]): Promise<AniListMeta[]> {
  if (ids.length === 0) return [];
  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: `query($ids:[Int]){Page(perPage:25){media(id_in:$ids,type:ANIME){id idMal episodes format status startDate{year month day} title{english romaji}}}}`,
        variables: { ids: ids.slice(0, 25) },
      }),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: { Page?: { media?: AniListMeta[] } } };
    return Array.isArray(json?.data?.Page?.media) ? json.data!.Page!.media! : [];
  } catch {
    return [];
  }
}

async function searchAniListByTitle(params: {
  title?: string;
  originalTitle?: string;
  year?: number;
  isTv: boolean;
  season?: number;
}): Promise<AniListMeta | null> {
  const baseTitle = (params.title || params.originalTitle || '').trim();
  if (!baseTitle) return null;

  const season = params.season && params.season > 0 ? params.season : 1;
  const candidates: string[] = [];
  if (params.isTv && season > 1) {
    candidates.push(`${baseTitle} Season ${season}`);
    candidates.push(`${baseTitle} ${season}`);
  }
  candidates.push(baseTitle);
  if (params.originalTitle && params.originalTitle.trim() !== baseTitle) {
    candidates.push(params.originalTitle.trim());
  }

  for (const search of candidates) {
    try {
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          query: `query($search:String){Page(perPage:8){media(search:$search,type:ANIME,isAdult:false){id idMal episodes format status startDate{year month day} title{english romaji}}}}`,
          variables: { search },
        }),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: { Page?: { media?: AniListMeta[] } } };
      const list = Array.isArray(json?.data?.Page?.media) ? json.data!.Page!.media! : [];
      if (list.length === 0) continue;

      const formatMatched = list.filter((m) =>
        params.isTv
          ? ['TV', 'TV_SHORT', 'ONA', 'OVA', 'SPECIAL'].includes(String(m.format || '').toUpperCase())
          : String(m.format || '').toUpperCase() === 'MOVIE'
      );
      const pool = formatMatched.length > 0 ? formatMatched : list;

      if (params.year && season === 1) {
        const yearMatch = pool.find(
          (m) => typeof m.startDate?.year === 'number' && Math.abs(m.startDate.year - params.year!) <= 1
        );
        if (yearMatch) return yearMatch;
      }
      return pool[0] || null;
    } catch {
      /* try next query */
    }
  }
  return null;
}

function scoreMediaKind(media: string | null | undefined, isTv: boolean): number {
  const m = String(media || '').toUpperCase();
  if (!isTv) {
    if (m === 'MOVIE') return 100;
    if (m === 'OVA' || m === 'SPECIAL') return 40;
    return 10;
  }
  if (m === 'TV' || m === 'ONA' || m === 'TV_SHORT') return 100;
  if (m === 'OVA' || m === 'SPECIAL') return 30;
  return 5;
}

function compareAniListChronological(a: AniListMeta, b: AniListMeta): number {
  const ay = a.startDate?.year ?? 9999;
  const by = b.startDate?.year ?? 9999;
  if (ay !== by) return ay - by;
  const am = a.startDate?.month ?? 99;
  const bm = b.startDate?.month ?? 99;
  if (am !== bm) return am - bm;
  const ad = a.startDate?.day ?? 99;
  const bd = b.startDate?.day ?? 99;
  if (ad !== bd) return ad - bd;
  return a.id - b.id;
}

/**
 * Resolves a TMDB anime entry (+ optional TMDB season & episode) into the
 * exact AniList/MAL ID and adjusted episode number needed by AnimeEmbed.
 */
export async function resolveAnimeIds(params: {
  rawTmdbId: string;
  isTv: boolean;
  season?: number;
  episode?: number;
  title?: string;
  originalTitle?: string;
  year?: number;
}): Promise<ResolvedAnimeIds | null> {
  const requestedSeason = params.season && params.season > 0 ? params.season : 1;
  const requestedEpisode = params.isTv
    ? (params.episode && params.episode > 0 ? params.episode : 1)
    : 1;

  const entries = (await fetchArmMappings(params.rawTmdbId)).filter(
    (e) => (typeof e.anilist === 'number' && e.anilist > 0) || (typeof e.myanimelist === 'number' && e.myanimelist > 0)
  );

  if (entries.length > 0) {
    if (!params.isTv) {
      const sorted = entries.slice().sort((a, b) => scoreMediaKind(b.media, false) - scoreMediaKind(a.media, false));
      const best = sorted[0];
      if (best) {
        return {
          anilistId: best.anilist ?? undefined,
          malId: best.myanimelist ?? undefined,
          episode: 1,
        };
      }
    } else {
      // Prefer TV/ONA entries; avoid season 0 OVAs/Recaps unless season explicitly requested or nothing else exists
      const tvOnly = entries.filter((e) => scoreMediaKind(e.media, true) >= 50 && e['themoviedb-season'] !== 0);
      const nonZeroPool = tvOnly.length > 0 ? tvOnly : entries.filter((e) => e['themoviedb-season'] !== 0);
      const pool = nonZeroPool.length > 0 ? nonZeroPool : entries;

      // Exact season match first (including null when season === 1, e.g. One Piece)
      let seasonMatches = pool.filter((e) => e['themoviedb-season'] === requestedSeason);
      if (seasonMatches.length === 0 && requestedSeason === 1) {
        seasonMatches = pool.filter((e) => e['themoviedb-season'] == null);
      }

      if (seasonMatches.length === 1) {
        const match = seasonMatches[0];
        return {
          anilistId: match.anilist ?? undefined,
          malId: match.myanimelist ?? undefined,
          episode: requestedEpisode,
        };
      }

      if (seasonMatches.length > 1) {
        // Multi-cour TMDB season (e.g. Attack on Titan S3 Part 1 + Part 2).
        // Sort chronologically via AniList metadata and subtract completed part episode counts.
        const aniIds = seasonMatches
          .map((e) => e.anilist)
          .filter((id): id is number => typeof id === 'number' && id > 0);
        const metas = await fetchAniListBatchByIds(aniIds);
        if (metas.length > 0) {
          metas.sort(compareAniListChronological);
          let remainingEp = requestedEpisode;
          for (let i = 0; i < metas.length; i++) {
            const m = metas[i];
            const epCount = typeof m.episodes === 'number' && m.episodes > 0 ? m.episodes : 0;
            // If this is the last part, or epCount is unknown (airing), or remainingEp fits within this part:
            if (i === metas.length - 1 || epCount === 0 || remainingEp <= epCount) {
              return {
                anilistId: m.id,
                malId: m.idMal ?? undefined,
                episode: Math.max(1, remainingEp),
              };
            }
            remainingEp -= epCount;
          }
        }
        // Fallback if AniList batch failed: use the lowest AniList ID (first cour)
        const sortedById = seasonMatches
          .slice()
          .sort((a, b) => (a.anilist ?? a.myanimelist ?? 0) - (b.anilist ?? b.myanimelist ?? 0));
        return {
          anilistId: sortedById[0]?.anilist ?? undefined,
          malId: sortedById[0]?.myanimelist ?? undefined,
          episode: requestedEpisode,
        };
      }

      // Single root entry mapped with `themoviedb-season: null` even for seasons > 1
      const singleNull = pool.find((e) => e['themoviedb-season'] == null);
      if (singleNull && requestedSeason === 1) {
        return {
          anilistId: singleNull.anilist ?? undefined,
          malId: singleNull.myanimelist ?? undefined,
          episode: requestedEpisode,
        };
      }
    }
  }

  // Fallback to AniList GraphQL search by title (+ season)
  const searched = await searchAniListByTitle({
    title: params.title,
    originalTitle: params.originalTitle,
    year: params.year,
    isTv: params.isTv,
    season: requestedSeason,
  });

  if (searched) {
    return {
      anilistId: searched.id,
      malId: searched.idMal ?? undefined,
      episode: requestedEpisode,
    };
  }

  // Last-resort ARM entry if title search also failed
  if (entries.length > 0) {
    const first = entries[0];
    return {
      anilistId: first.anilist ?? undefined,
      malId: first.myanimelist ?? undefined,
      episode: requestedEpisode,
    };
  }

  return null;
}
