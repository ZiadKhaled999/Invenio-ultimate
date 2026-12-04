import type { MediaProvider } from './types.js';
import type { MediaItem, MediaDetails, StreamInfo, StreamHint, MaturityAudience, PersonDetails, PersonCredit } from '../../shared/types.js';
import { isAnimeCategory, isAnimeMedia } from '../../shared/anime.js';
import { buildAnimeEmbedStreams, resolveAnimeIds, sanitizeAnimeLogoUrl } from '../lib/anime.js';
import { appendParams, filterForAudience, isExplicitNsfwQuery, KIDS_HARD_BLOCKED_GENRE_IDS, tmdbKidsParams, tmdbKidsTvParams } from '../lib/maturity.js';
import { NotFoundError } from '../lib/errors.js';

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
  10759: 'Action',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality-TV',
  10765: 'Science Fiction'
};

const GENRE_NAME_TO_TMDB_ID: Record<string, { id: number; tvId?: number }> = {
  action: { id: 28, tvId: 10759 },
  adventure: { id: 12, tvId: 10759 },
  animation: { id: 16, tvId: 16 },
  biography: { id: 36, tvId: 99 },
  comedy: { id: 35, tvId: 35 },
  crime: { id: 80, tvId: 80 },
  documentary: { id: 99, tvId: 99 },
  drama: { id: 18, tvId: 18 },
  family: { id: 10751, tvId: 10762 },
  fantasy: { id: 14, tvId: 10765 },
  'film-noir': { id: 80, tvId: 9648 },
  'game-show': { id: 10764, tvId: 10764 },
  history: { id: 36, tvId: 36 },
  horror: { id: 27, tvId: 9648 },
  musical: { id: 10402, tvId: 10402 },
  music: { id: 10402, tvId: 10402 },
  disney: { id: 2, tvId: 2 },
  mystery: { id: 9648, tvId: 9648 },
  news: { id: 10763, tvId: 10763 },
  'reality-tv': { id: 10764, tvId: 10764 },
  romance: { id: 10749, tvId: 10749 },
  'sci-fi': { id: 878, tvId: 10765 },
  short: { id: 10770, tvId: 10770 },
  sport: { id: 28, tvId: 18 },
  thriller: { id: 53, tvId: 9648 },
  war: { id: 10752, tvId: 10768 },
  western: { id: 37, tvId: 37 },
};

/**
 * TMDB Provider implementing worker MediaProvider interface.
 */
export class TMDBProvider implements MediaProvider {
  public readonly name = 'tmdb';
  public readonly displayName = 'TMDB (Real Metadata & Trends)';
  public readonly enabled = true;

  private get apiKey(): string {
    if (process.env.TMDB_API_KEY && process.env.TMDB_API_KEY !== 'YOUR_TMDB_API_KEY') {
      return process.env.TMDB_API_KEY;
    }
    // Fallback demo key so metadata/cast load out of the box.
    return '8265bd1679663a7ea12ac168da84d2e8';
  }

  private imgUrl(path?: string, size = 'w500'): string | undefined {
    if (!path) return undefined;
    return `https://image.tmdb.org/t/p/${size}${path}`;
  }

  async search(query: string, page = 1, type = 'all', audience: MaturityAudience = 'mature', languages: string[] = [], countryIso = ''): Promise<MediaItem[]> {
    const key = this.apiKey;
    const q = query.trim();
    const isKids = audience === 'kids';

    // Build language filter for TMDB - use first language for with_original_language
    const languageFilter = languages.length > 0 ? languages[0] : '';

    // Block explicit adult/NSFW search queries immediately in kids mode.
    if (isKids && q && isExplicitNsfwQuery(q)) {
      return [];
    }

    if (type === 'collections') {
      const topIds = isKids
        ? [10108, 2150, 114511]
        : [1241, 86311, 10, 119, 9485, 404609, 558216, 328, 295, 87359, 2344, 10108, 2150, 114511];
      if (key) {
        try {
          const colResults = await Promise.all(
            topIds.map(async (cId): Promise<MediaItem | null> => {
              const res = await fetch(`https://api.themoviedb.org/3/collection/${cId}?api_key=${key}`);
              if (res.ok) {
                const data = await res.json() as { id?: number; name: string; poster_path?: string; backdrop_path?: string; overview?: string; parts?: any[] };
                if (isKids) {
                  const partsMapped = Array.isArray(data.parts)
                    ? data.parts.map((p: any) => this.mapTMDBToMedia({ ...p, media_type: 'movie' }))
                    : [];
                  if (filterForAudience(partsMapped, 'kids').length === 0) {
                    return null;
                  }
                }
                return {
                  id: `tmdb-collection-${data.id}`,
                  title: data.name,
                  poster: this.imgUrl(data.poster_path, 'w500'),
                  banner: this.imgUrl(data.backdrop_path, 'w1280'),
                  overview: data.overview,
                  rating: 8.5,
                  type: 'movie',
                  provider: 'tmdb',
                  genre: isKids
                    ? ['Animation', 'Family', 'Movies Collection']
                    : ['Movies Collection', 'Franchise', `${data.parts?.length || 0} Films`]
                };
              }
              return null;
            })
          );
          const validCols = colResults.filter((c): c is MediaItem => c !== null);
          if (validCols.length > 0) {
            if (q) return validCols.filter(c => c.title.toLowerCase().includes(q.toLowerCase()));
            return validCols;
          }
        } catch {
          // fallback
        }
      }
      if (isKids) return [];
    }

    // If no query, return trending for the specific type
    if (!q) {
      return this.getTrending(page, type, audience, languages, countryIso);
    }

    if (key) {
      try {
        let endpoint = `https://api.themoviedb.org/3/search/multi?api_key=${key}&query=${encodeURIComponent(q)}&page=${page}`;
        let isTvEndpoint = false;
        if (type === 'movie') {
          endpoint = `https://api.themoviedb.org/3/search/movie?api_key=${key}&query=${encodeURIComponent(q)}&page=${page}`;
        } else if (type === 'series') {
          endpoint = `https://api.themoviedb.org/3/search/tv?api_key=${key}&query=${encodeURIComponent(q)}&page=${page}`;
          isTvEndpoint = true;
        }

        if (languageFilter) {
          endpoint = appendParams(endpoint, { with_original_language: languageFilter });
        }

        if (countryIso) {
          endpoint = appendParams(endpoint, { region: countryIso.toUpperCase() });
        }

        if (isKids) {
          endpoint = appendParams(endpoint, isTvEndpoint ? tmdbKidsTvParams() : tmdbKidsParams());
        }

        const res = await fetch(endpoint);
        if (res.ok) {
          const data = await res.json() as { results?: any[] };
          if (data && Array.isArray(data.results)) {
            const mapped = data.results
              .filter((item: any) => {
                if (type === 'movie') return true;
                if (type === 'series') return true;
                return item.media_type === 'movie' || item.media_type === 'tv';
              })
              .map((item: any) => {
                if (type === 'movie') item.media_type = 'movie';
                if (type === 'series') item.media_type = 'tv';
                return this.mapTMDBToMedia(item);
              });

            let filtered: MediaItem[];
            if (isKids) {
              // TMDB /search/* never returns age certifications. Verify real
              // certifications for non-adult candidates so R / TV-MA / PG-13 / TV-14
              // titles (including adult animation and mature comedies) are blocked.
              const plausible = mapped
                .filter((item) => {
                  if (item.adult === true) return false;
                  const gIds = item.genreIds || [];
                  if (gIds.some((id) => KIDS_HARD_BLOCKED_GENRE_IDS.has(id))) return false;
                  return gIds.some((id) => [16, 10751, 10762, 35, 12, 14, 10402].includes(id));
                })
                .slice(0, 20);

              const withCerts = await Promise.all(
                plausible.map(async (item) => {
                  const rawId = item.id.split('-').pop() || '';
                  const cert = await this.fetchCertificationForItem(rawId, item.type === 'series', key, countryIso);
                  return cert ? { ...item, certification: cert } : item;
                })
              );

              filtered = filterForAudience(withCerts, 'kids', { requireStrictUncertified: true });
            } else {
              filtered = filterForAudience(mapped, audience);
            }

            const enriched = await Promise.all(
              filtered.slice(0, 15).map(async (item: any) => {
                const rawId = item.id.split('-').pop() || '';
                const logo = await this.fetchLogoForItem(rawId, item.type === 'series', key, languageFilter);
                return { ...item, logo };
              })
            );
            return [...enriched, ...filtered.slice(15)];
          }
        }
      } catch (err) {
        console.warn('TMDB search fetch error:', err);
      }
    }

    if (isKids) return [];

    const trending = await this.getTrending(page, type, audience, languages);
    return trending.filter(i => i.title.toLowerCase().includes(q.toLowerCase()));
  }

  async details(id: string, season?: number): Promise<MediaDetails> {
    if (id.includes('collection')) {
      const rawColId = parseInt(id.replace('tmdb-collection-', '').replace('collection-', ''), 10);
      const key = this.apiKey;
      if (!isNaN(rawColId) && key) {
        try {
          const colRes = await fetch(`https://api.themoviedb.org/3/collection/${rawColId}?api_key=${key}&append_to_response=images`);
          if (colRes.ok) {
            const colData = await colRes.json() as any;
            const rawParts = Array.isArray(colData.parts) ? colData.parts : [];
            const sortedParts = rawParts.slice().sort((a: any, b: any) => {
              const dA = a.release_date || '9999';
              const dB = b.release_date || '9999';
              return dA.localeCompare(dB);
            });
            const parts: MediaItem[] = sortedParts.map((item: any) => this.mapTMDBToMedia(item));
            
            let colLogo = undefined;
            if (parts.length > 0) {
              try {
                const firstPartRawId = parts[0].id.split('-').pop() || '';
                colLogo = await this.fetchLogoForItem(firstPartRawId, false, key);
              } catch (err) {
                console.warn('Failed to fetch collection first part logo:', err);
              }
            }

            // Collection Posters and Backdrops
            const posters = Array.isArray(colData.images?.posters) && colData.images.posters.length > 0
              ? colData.images.posters.slice(0, 12).map((img: any) => `https://image.tmdb.org/t/p/w500${img.file_path}`).filter(Boolean)
              : parts.map(p => p.poster).filter((p): p is string => !!p);

            const backdrops = Array.isArray(colData.images?.backdrops) && colData.images.backdrops.length > 0
              ? colData.images.backdrops.slice(0, 12).map((img: any) => `https://image.tmdb.org/t/p/w1280${img.file_path}`).filter(Boolean)
              : parts.map(p => p.banner).filter((b): b is string => !!b);

            // Fetch real cast, crew, and videos across top parts of the collection
            const partCredits = await Promise.all(
              sortedParts.slice(0, 5).map(async (part: any) => {
                try {
                  const credRes = await fetch(`https://api.themoviedb.org/3/movie/${part.id}?api_key=${key}&append_to_response=credits,videos`);
                  if (credRes.ok) return credRes.json() as Promise<any>;
                } catch { /* ignore */ }
                return null;
              })
            );

            const seenCast = new Set<string | number>();
            const castMembers: any[] = [];
            const seenCrew = new Set<string>();
            const crewMembers: any[] = [];
            const videos: any[] = [];

            for (const cred of partCredits) {
              if (!cred) continue;
              if (cred.credits && Array.isArray(cred.credits.cast)) {
                for (const c of cred.credits.cast) {
                  const cKey = c.id || c.name;
                  if (!cKey || seenCast.has(cKey)) continue;
                  seenCast.add(cKey);
                  castMembers.push({
                    id: c.id,
                    name: c.name,
                    character: c.character || 'Cast',
                    profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
                  });
                  if (castMembers.length >= 35) break;
                }
              }
              if (cred.credits && Array.isArray(cred.credits.crew)) {
                for (const c of cred.credits.crew) {
                  const job = c.job || c.department || 'Crew';
                  const crKey = `${c.id || c.name}-${job}`;
                  if (!c.name || seenCrew.has(crKey)) continue;
                  seenCrew.add(crKey);
                  crewMembers.push({
                    id: c.id,
                    name: c.name,
                    job,
                    department: c.department,
                    profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
                  });
                  if (crewMembers.length >= 35) break;
                }
              }
              if (cred.videos && Array.isArray(cred.videos.results)) {
                for (const v of cred.videos.results) {
                  if (v && v.key && v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')) {
                    if (!videos.some(item => item.key === v.key)) {
                      videos.push({
                        id: String(v.id || v.key),
                        key: v.key,
                        name: `${cred.title || cred.name || 'Film'}: ${v.name || v.type}`,
                        type: v.type,
                        site: 'YouTube',
                        url: `https://www.youtube.com/watch?v=${v.key}`,
                        thumbnail: `https://i.ytimg.com/vi/${v.key}/hqdefault.jpg`,
                        official: v.official === true,
                      });
                    }
                  }
                }
              }
            }

            return {
              id: `tmdb-collection-${colData.id}`,
              title: colData.name || 'Movie Collection',
              logo: colLogo,
              overview: colData.overview || 'Complete movie collection',
              poster: this.imgUrl(colData.poster_path, 'w500') || parts[0]?.poster,
              banner: this.imgUrl(colData.backdrop_path, 'w1280') || parts[0]?.banner,
              rating: parts.length > 0 ? Math.round((parts.reduce((a, p) => a + (p.rating || 7.5), 0) / parts.length) * 10) / 10 : 8.5,
              type: 'movie',
              provider: 'tmdb',
              genre: ['Movies Collection', 'Franchise', `${parts.length} Films`],
              recommendations: parts,
              runtime: parts.reduce((acc, p) => acc + 120, 0),
              castMembers,
              crewMembers,
              posters,
              backdrops,
              photos: backdrops,
              videos,
            } as MediaDetails;
          }
        } catch (e) {
          console.warn('Failed to fetch TMDB collection details:', e);
        }
      }
      // Static fallback so collections never 500 when the API key is missing
      // (e.g. Cloudflare secret not set) or the live request fails.
      try {
        const { TOP_MOVIE_COLLECTIONS, collectionToDetails } = await import('../../app/lib/collections.js');
        const local = TOP_MOVIE_COLLECTIONS.find(
          (c) => c.id === id || String(c.collectionId) === String(rawColId)
        );
        if (local) return collectionToDetails(local);
      } catch {
        // ignore — falls through to NotFoundError below
      }
    }

    const isTv = id.includes('-tv-');
    const rawId = id.replace('tmdb-movie-', '').replace('tmdb-tv-', '').replace('tmdb-', '');
    const key = this.apiKey;
    const activeSeason = season && season > 0 ? season : 1;

    if (key) {
      try {
        let res;
        let type: 'movie' | 'series' = 'movie';

        if (isTv) {
          res = await fetch(`https://api.themoviedb.org/3/tv/${rawId}?api_key=${key}&append_to_response=videos,credits,aggregate_credits,similar,recommendations,reviews,images,content_ratings`);
          type = 'series';
        } else {
          res = await fetch(`https://api.themoviedb.org/3/movie/${rawId}?api_key=${key}&append_to_response=videos,credits,similar,recommendations,reviews,images,content_ratings`);
          type = 'movie';
        }

        // Fallback split if first type request failed
        if (!res.ok) {
          if (isTv) {
            res = await fetch(`https://api.themoviedb.org/3/movie/${rawId}?api_key=${key}&append_to_response=videos,credits,similar,recommendations,reviews,images,content_ratings`);
            type = 'movie';
          } else {
            res = await fetch(`https://api.themoviedb.org/3/tv/${rawId}?api_key=${key}&append_to_response=videos,credits,aggregate_credits,similar,recommendations,reviews,images,content_ratings`);
            type = 'series';
          }
        }

        if (res.ok) {
          const data = await res.json() as Record<string, any>;
          const mapped = this.mapTMDBToMedia({ ...data, media_type: type === 'series' ? 'tv' : 'movie' });

          let logo = undefined;
          if (data.images && Array.isArray(data.images.logos) && data.images.logos.length > 0) {
            const engLogo = data.images.logos.find((l: any) => l.iso_639_1 === 'en');
            const chosenLogo = engLogo || data.images.logos[0];
            logo = `https://image.tmdb.org/t/p/w500${chosenLogo.file_path}`;
          }

          // Extract official YouTube Trailer Key + full extras list.
          // Same for movies AND series — only seasons/episodes differ.
          let trailerKey: string | undefined;
          let trailerUrl: string | undefined;
          const videos: { id: string; key: string; name: string; type: string; site: string; url: string; thumbnail?: string; official?: boolean }[] = [];
          if (data.videos && Array.isArray(data.videos.results)) {
            for (const v of data.videos.results as any[]) {
              if (!v || !v.key) continue;
              const site = v.site || 'YouTube';
              const vType = v.type || 'Video';
              const key = String(v.key);
              const vidId = String(v.id || `${vType}-${key}`);
              const url = site === 'YouTube' ? `https://www.youtube.com/watch?v=${key}` : key;
              videos.push({
                id: vidId,
                key,
                name: v.name || vType,
                type: vType,
                site,
                url,
                thumbnail: site === 'YouTube' ? `https://i.ytimg.com/vi/${key}/hqdefault.jpg` : undefined,
                official: v.official === true,
              });
            }
            // Prefer official YouTube Trailer, then any Trailer/Teaser, then any YouTube video.
            const trailer = data.videos.results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer' && v.official === true)
              || data.videos.results.find((v: any) => v.site === 'YouTube' && v.type === 'Trailer')
              || data.videos.results.find((v: any) => v.site === 'YouTube' && v.type === 'Teaser')
              || data.videos.results.find((v: any) => v.site === 'YouTube');
            if (trailer && trailer.key) {
              trailerKey = trailer.key;
              trailerUrl = `https://www.youtube.com/watch?v=${trailer.key}`;
            }
          }

          // Fetch real TMDB season episodes for TV series to maximize API usage
          let episodes = undefined;
          if (type === 'series') {
            try {
              const seasonRes = await fetch(`https://api.themoviedb.org/3/tv/${rawId}/season/${activeSeason}?api_key=${key}`);
              if (seasonRes.ok) {
                const seasonData = await seasonRes.json() as { episodes?: any[] };
                if (seasonData && Array.isArray(seasonData.episodes)) {
                  episodes = seasonData.episodes.map((ep: any) => ({
                    number: ep.episode_number || 1,
                    id: `ep-${id}-${ep.id}`,
                    seasonNumber: activeSeason,
                    episodeNumber: ep.episode_number,
                    title: ep.name || `Episode ${ep.episode_number}`,
                    overview: ep.overview || '',
                    duration: ep.runtime ? `${ep.runtime}m` : '45m',
                    still: ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : undefined,
                    thumbnail: ep.still_path ? `https://image.tmdb.org/t/p/w500${ep.still_path}` : undefined,
                    rating: typeof ep.vote_average === 'number' && ep.vote_average > 0 ? Math.round(ep.vote_average * 10) / 10 : undefined,
                    voteAverage: typeof ep.vote_average === 'number' ? ep.vote_average : undefined
                  }));
                }
              }
            } catch (e) {
              console.warn('Failed to fetch TMDB season episodes:', e);
            }

            if (!episodes && data.number_of_episodes) {
              episodes = Array.from({ length: Math.min(12, data.number_of_episodes) }, (_, i) => ({
                number: i + 1,
                id: `ep-${id}-${i + 1}`,
                seasonNumber: activeSeason,
                episodeNumber: i + 1,
                title: `Episode ${i + 1}`,
                duration: '45m'
              }));
            }
          }
          
          // Combine cast from both credits and aggregate_credits
          const combinedCast = [
            ...(Array.isArray(data.credits?.cast) ? data.credits.cast : []),
            ...(Array.isArray(data.aggregate_credits?.cast) ? data.aggregate_credits.cast : []),
          ];
          const seenCastIds = new Set<string | number>();
          const castMembers: any[] = [];
          for (const c of combinedCast) {
            const castKey = c.id || c.name;
            if (!castKey || seenCastIds.has(castKey)) continue;
            seenCastIds.add(castKey);
            const role = c.character || (Array.isArray(c.roles) ? c.roles[0]?.character : undefined) || 'Cast';
            castMembers.push({
              id: c.id,
              name: c.name,
              character: role,
              profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
            });
            if (castMembers.length >= 35) break;
          }

          // Combine crew from credits, aggregate_credits, and created_by
          const combinedCrew = [
            ...(Array.isArray(data.created_by) ? data.created_by.map((c: any) => ({ ...c, job: 'Creator', department: 'Writing' })) : []),
            ...(Array.isArray(data.credits?.crew) ? data.credits.crew : []),
            ...(Array.isArray(data.aggregate_credits?.crew) ? data.aggregate_credits.crew : []),
          ];
          const seenCrewIds = new Set<string>();
          const crewMembers: any[] = [];
          for (const c of combinedCrew) {
            const job = c.job || (Array.isArray(c.jobs) ? c.jobs[0]?.job : undefined) || c.department || 'Crew';
            const crewKey = `${c.id || c.name}-${job}`;
            if (!c.name || seenCrewIds.has(crewKey)) continue;
            seenCrewIds.add(crewKey);
            crewMembers.push({
              id: c.id,
              name: c.name,
              job,
              department: c.department,
              profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : undefined,
            });
            if (crewMembers.length >= 35) break;
          }

          // Posters / photos (backdrops) / logos — same for movies AND series.
          const posters = Array.isArray(data.images?.posters)
            ? data.images.posters.slice(0, 12).map((img: any) => `https://image.tmdb.org/t/p/w500${img.file_path}`).filter(Boolean)
            : [];
          const backdrops = Array.isArray(data.images?.backdrops)
            ? data.images.backdrops.slice(0, 12).map((img: any) => `https://image.tmdb.org/t/p/w1280${img.file_path}`).filter(Boolean)
            : [];
          const allLogos = Array.isArray(data.images?.logos)
            ? data.images.logos.slice(0, 6).map((l: any) => `https://image.tmdb.org/t/p/w500${l.file_path}`).filter(Boolean)
            : [];
          const photos = [...backdrops];

          const creatorName =
            data.created_by?.[0]?.name ||
            data.credits?.crew?.find((c: any) => c.job === 'Director')?.name ||
            data.credits?.crew?.find((c: any) => c.job === 'Creator')?.name ||
            data.credits?.crew?.find((c: any) => c.job === 'Executive Producer')?.name;

          // Real recommendations: prefer `recommendations`, fall back to `similar`
          const recSource =
            (data.recommendations?.results?.length ? data.recommendations.results : data.similar?.results) || [];
          const recommendations = recSource.slice(0, 12).map((item: any) =>
            this.mapTMDBToMedia({ ...item, media_type: item.media_type || (type === 'series' ? 'tv' : 'movie') })
          );

          // Real reviews from TMDB
          const reviews = Array.isArray(data.reviews?.results)
            ? data.reviews.results.slice(0, 9).map((r: any) => ({
                id: r.id,
                author: r.author || r.author_details?.name || 'Anonymous',
                avatarUrl: r.author_details?.avatar_path
                  ? r.author_details.avatar_path.startsWith('/http')
                    ? r.author_details.avatar_path.slice(1)
                    : `https://image.tmdb.org/t/p/w185${r.author_details.avatar_path}`
                  : undefined,
                date: r.created_at ? new Date(r.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : undefined,
                rating: typeof r.author_details?.rating === 'number' ? Math.round(r.author_details.rating * 10) / 10 : undefined,
                content: r.content || '',
              }))
            : [];

          const formatDate = (d?: string) => {
            if (!d) return undefined;
            try {
              return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
            } catch {
              return d;
            }
          };

          const runtimeMin =
            data.runtime ||
            (Array.isArray(data.episode_run_time) && data.episode_run_time[0]) ||
            undefined;

          // US certification drives the kids-profile gate. Prefer US, fall back
          // to the first rating TMDB knows about.
          const certificationResults: any[] = Array.isArray(data.content_ratings?.results)
            ? data.content_ratings.results
            : [];
          const certification =
            certificationResults.find((r: any) => r.iso_3166_1 === 'US')?.rating ||
            certificationResults[0]?.rating ||
            undefined;

          const studios = Array.isArray(data.production_companies)
            ? data.production_companies.map((c: any) => c.name).filter(Boolean)
            : undefined;
          const countries = Array.isArray(data.production_countries)
            ? data.production_countries.map((c: any) => c.name || c.iso_3166_1).filter(Boolean)
            : (Array.isArray(data.origin_country) ? data.origin_country : undefined);
          const originalLanguage = data.original_language ? data.original_language.toUpperCase() : undefined;
          const isAnime = isAnimeMedia({
            genreIds: mapped.genreIds,
            genre: mapped.genre,
            originalLanguage: data.original_language || mapped.originalLanguage,
            originCountry: mapped.originCountry,
            countries,
            studios,
          });

          return {
            ...mapped,
            isAnime,
            logo,
            trailerKey: trailerKey || mapped.trailerKey,
            trailerUrl: trailerUrl || mapped.trailerUrl,
            overview: data.overview || mapped.overview,
            certification: certification || mapped.certification,
            tagline: data.tagline || undefined,
            status: data.status || undefined,
            firstAired: formatDate(data.first_air_date || data.release_date),
            lastAired: formatDate(data.last_air_date),
            networks: Array.isArray(data.networks) ? data.networks.map((n: any) => n.name).filter(Boolean) : undefined,
            studios,
            countries,
            originalLanguage,
            episodeLength: runtimeMin ? `${Math.floor(runtimeMin / 60) > 0 ? `${Math.floor(runtimeMin / 60)}h ` : ''}${runtimeMin % 60}m` : undefined,
            runtime: runtimeMin,
            cast: data.credits?.cast?.slice(0, 6).map((c: any) => c.name) || [],
            castMembers,
            crewMembers,
            director: creatorName,
            // The ONLY thing that varies by type: movies have no seasons/episodes.
            seasonsCount: type === 'series' ? (data.number_of_seasons || 1) : undefined,
            episodesCount: type === 'series' ? data.number_of_episodes : undefined,
            episodes,
            recommendations,
            reviews,
            videos,
            posters,
            backdrops,
            photos,
            logos: allLogos,
          };
        }
      } catch (err) {
        console.warn('TMDB details fetch error:', err);
      }
    }

    const trending = await this.getTrending(1);
    const match = trending.find(i => i.id === id || i.id === `tmdb-${isTv ? 'tv' : 'movie'}-${rawId}`);
    if (match) return match as MediaDetails;

    throw new NotFoundError(`TMDB title not found: ${id}`);
  }

  async streams(id: string, season?: number, episode?: number, hint?: StreamHint): Promise<StreamInfo[]> {
    const isTv = id.includes('-tv-') || hint?.type === 'series' || Boolean(season || episode);

    // Extract the raw TMDB id from our "tmdb-movie-27205" / "tmdb-tv-1396" ids.
    const rawId = id.replace('tmdb-movie-', '').replace('tmdb-tv-', '').replace('tmdb-', '').trim();
    if (!rawId || !/^\d+$/.test(rawId)) {
      return [];
    }

    const key = this.apiKey;
    let confirmedAnime = hint?.isAnime === true || isAnimeMedia(hint);
    let resolvedLogo = sanitizeAnimeLogoUrl(hint?.logo);
    let resolvedTitle = hint?.title;
    let resolvedOrigTitle = hint?.originalTitle;
    let resolvedYear = hint?.year;

    const explicitlyNonAnime = hint?.animeChecked === true && hint?.isAnime === false;

    // Verify anime origin & TMDB logo when not explicitly ruled out (e.g. search, watchlist, deep links)
    if (!explicitlyNonAnime && (!confirmedAnime || !resolvedLogo || !resolvedTitle)) {
      if (key) {
        try {
          const mediaEndpoint = isTv ? 'tv' : 'movie';
          const res = await fetch(
            `https://api.themoviedb.org/3/${mediaEndpoint}/${rawId}?api_key=${key}&append_to_response=images`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (res.ok) {
            const data = (await res.json()) as Record<string, any>;
            const genreIds = Array.isArray(data.genres)
              ? data.genres.map((g: any) => g.id).filter((n: any) => typeof n === 'number')
              : undefined;
            const genreNames = Array.isArray(data.genres)
              ? data.genres.map((g: any) => g.name).filter(Boolean)
              : undefined;
            const studios = Array.isArray(data.production_companies)
              ? data.production_companies.map((c: any) => c.name).filter(Boolean)
              : undefined;
            const countries = Array.isArray(data.production_countries)
              ? data.production_countries.map((c: any) => c.iso_3166_1 || c.name).filter(Boolean)
              : Array.isArray(data.origin_country)
                ? data.origin_country
                : undefined;

            if (!confirmedAnime) {
              confirmedAnime = isAnimeMedia({
                genreIds,
                genre: genreNames,
                originalLanguage: data.original_language,
                originCountry: data.origin_country,
                countries,
                studios,
              });
            }

            resolvedTitle = resolvedTitle || data.title || data.name || undefined;
            resolvedOrigTitle = resolvedOrigTitle || data.original_title || data.original_name || undefined;
            const rel = data.release_date || data.first_air_date;
            if (!resolvedYear && typeof rel === 'string' && /^\d{4}/.test(rel)) {
              resolvedYear = parseInt(rel.slice(0, 4), 10);
            }

            if (!resolvedLogo && data.images && Array.isArray(data.images.logos) && data.images.logos.length > 0) {
              const engLogo = data.images.logos.find((l: any) => l.iso_639_1 === 'en');
              const chosenLogo = engLogo || data.images.logos[0];
              if (chosenLogo?.file_path) {
                resolvedLogo = sanitizeAnimeLogoUrl(`https://image.tmdb.org/t/p/w500${chosenLogo.file_path}`);
              }
            }
          }
        } catch {
          // Non-fatal metadata check fallback
        }
      }
    }

    if (confirmedAnime) {
      if (!resolvedLogo && key) {
        resolvedLogo = sanitizeAnimeLogoUrl(await this.fetchLogoForItem(rawId, isTv, key));
      }

      const animeIds = await resolveAnimeIds({
        rawTmdbId: rawId,
        isTv,
        season,
        episode,
        title: resolvedTitle,
        originalTitle: resolvedOrigTitle,
        year: resolvedYear,
      });

      if (animeIds) {
        const animeStreams = buildAnimeEmbedStreams(animeIds, {
          logoUrl: resolvedLogo,
          title: resolvedTitle,
        });
        if (animeStreams.length > 0) {
          return animeStreams;
        }
      }
    }

    const color = 'ff0006';
    const bg = 'd02f2f';
    const servers = '91,92,82,88,84,93,87,86,85,94,80,81';

    let url: string;
    if (isTv) {
      const s = season && season > 0 ? season : 1;
      const e = episode && episode > 0 ? episode : 1;
      url = `https://bingeapi.st/embed/tv/${rawId}/${s}/${e}?color=${color}&bg=${bg}&servers=${servers}`;
    } else {
      url = `https://bingeapi.st/embed/movie/${rawId}?color=${color}&bg=${bg}&servers=${servers}`;
    }

    return [
      {
        title: 'BingeAPI Stream',
        url,
        quality: 'Auto',
        type: 'iframe',
        format: 'iframe',
        provider: 'bingeapi',
      },
    ];
  }

  async getTrending(page = 1, type = 'all', audience: MaturityAudience = 'mature', languages: string[] = [], countryIso = ''): Promise<MediaItem[]> {
    const key = this.apiKey;
    const cleanType = type.replace(/^genre-/, '').toLowerCase();
    const isKids = audience === 'kids';
    const languageFilter = languages.length > 0 ? languages[0] : '';

    if (key) {
      try {
        let endpoint = `https://api.themoviedb.org/3/trending/all/day?api_key=${key}&page=${page}`;
        let isTvSource = false;

        if (cleanType === 'trending') {
          const region = countryIso ? countryIso.toUpperCase() : '';
          const today = new Date().toISOString().slice(0, 10);
          const since90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const since180 = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

          const fetchResults = async (url: string): Promise<any[]> => {
            try {
              const r = await fetch(url);
              if (!r.ok) return [];
              const d = (await r.json()) as { results?: any[] };
              return Array.isArray(d.results) ? d.results : [];
            } catch {
              return [];
            }
          };

          const withKids = (url: string, isTv: boolean) =>
            isKids ? appendParams(url, isTv ? tmdbKidsTvParams() : tmdbKidsParams()) : url;

          const movieDayUrl = withKids(`https://api.themoviedb.org/3/trending/movie/day?api_key=${key}&page=1`, false);
          const movieWeekUrl = withKids(`https://api.themoviedb.org/3/trending/movie/week?api_key=${key}&page=1`, false);
          const tvDayUrl = withKids(`https://api.themoviedb.org/3/trending/tv/day?api_key=${key}&page=1`, true);
          const tvWeekUrl = withKids(`https://api.themoviedb.org/3/trending/tv/week?api_key=${key}&page=1`, true);

          const regNowPlayingUrl = region
            ? withKids(`https://api.themoviedb.org/3/movie/now_playing?api_key=${key}&region=${encodeURIComponent(region)}&page=1`, false)
            : '';
          const regMovieDiscoverUrl = region
            ? withKids(
                `https://api.themoviedb.org/3/discover/movie?api_key=${key}&region=${encodeURIComponent(region)}&sort_by=popularity.desc&release_date.gte=${since90}&release_date.lte=${today}&page=1`,
                false
              )
            : '';
          const regTvOriginUrl = region
            ? withKids(
                `https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_origin_country=${encodeURIComponent(region)}&air_date.gte=${since90}&air_date.lte=${today}&sort_by=popularity.desc&page=1`,
                true
              )
            : '';
          const regTvWatchUrl = region
            ? withKids(
                `https://api.themoviedb.org/3/discover/tv?api_key=${key}&watch_region=${encodeURIComponent(region)}&with_watch_monetization_types=flatrate|free|ads|rent|buy&air_date.gte=${since180}&air_date.lte=${today}&sort_by=popularity.desc&page=1`,
                true
              )
            : '';

          const kidsMovieUrl = isKids
            ? appendParams(
                `https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16|10751&sort_by=popularity.desc&page=1${region ? `&region=${encodeURIComponent(region)}` : ''}`,
                tmdbKidsParams()
              )
            : '';
          const kidsTvUrl = isKids
            ? appendParams(
                `https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16|10762&sort_by=popularity.desc&page=1`,
                tmdbKidsTvParams()
              )
            : '';

          const [
            movieDay,
            movieWeek,
            tvDay,
            tvWeek,
            regNowPlaying,
            regMovieDiscover,
            regTvOrigin,
            regTvWatch,
            kidsMovies,
            kidsTv,
          ] = await Promise.all([
            fetchResults(movieDayUrl),
            fetchResults(movieWeekUrl),
            fetchResults(tvDayUrl),
            fetchResults(tvWeekUrl),
            regNowPlayingUrl ? fetchResults(regNowPlayingUrl) : Promise.resolve([]),
            regMovieDiscoverUrl ? fetchResults(regMovieDiscoverUrl) : Promise.resolve([]),
            regTvOriginUrl ? fetchResults(regTvOriginUrl) : Promise.resolve([]),
            regTvWatchUrl ? fetchResults(regTvWatchUrl) : Promise.resolve([]),
            kidsMovieUrl ? fetchResults(kidsMovieUrl) : Promise.resolve([]),
            kidsTvUrl ? fetchResults(kidsTvUrl) : Promise.resolve([]),
          ]);

          const since365 = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

          const scorePool = (
            sources: { list: any[]; baseWeight: number; requireBackdrop?: boolean; requireRecent?: boolean }[],
            mediaType: 'movie' | 'tv'
          ): MediaItem[] => {
            const entries = new Map<number, { raw: any; score: number }>();

            for (const src of sources) {
              src.list.forEach((raw, idx) => {
                if (!raw?.id) return;
                if (src.requireBackdrop && !raw.backdrop_path) return;
                if (!raw.backdrop_path && !raw.poster_path) return;
                if (src.requireRecent && !entries.has(raw.id)) {
                  const dateStr = mediaType === 'movie' ? (raw.release_date || '') : (raw.first_air_date || '');
                  if (!dateStr || dateStr < since365) return;
                }
                const rankScore = Math.max(1, src.baseWeight - idx * 1.5);
                const langBonus =
                  languageFilter && raw.original_language === languageFilter ? 14 : 0;
                const countryBonus =
                  region &&
                  Array.isArray(raw.origin_country) &&
                  raw.origin_country.some((c: string) => c.toUpperCase() === region)
                    ? 12
                    : 0;
                const backdropBonus = raw.backdrop_path ? 8 : 0;

                const existing = entries.get(raw.id);
                if (existing) {
                  existing.score += rankScore;
                } else {
                  entries.set(raw.id, {
                    raw: { ...raw, media_type: mediaType },
                    score: rankScore + langBonus + countryBonus + backdropBonus,
                  });
                }
              });
            }

            const sorted = Array.from(entries.values())
              .sort((a, b) => b.score - a.score)
              .map((entry) => this.mapTMDBToMedia(entry.raw));

            return filterForAudience(sorted, audience);
          };

          let rankedMovies = scorePool(
            [
              { list: movieDay, baseWeight: 45 },
              { list: movieWeek, baseWeight: 35 },
              { list: regNowPlaying, baseWeight: 26, requireBackdrop: true, requireRecent: true },
              { list: regMovieDiscover, baseWeight: 24, requireBackdrop: true, requireRecent: true },
              ...(isKids ? [{ list: kidsMovies, baseWeight: 28 }] : []),
            ],
            'movie'
          );

          let rankedTv = scorePool(
            [
              { list: tvDay, baseWeight: 45 },
              { list: tvWeek, baseWeight: 35 },
              { list: regTvOrigin, baseWeight: 26, requireBackdrop: true, requireRecent: true },
              { list: regTvWatch, baseWeight: 22, requireBackdrop: true, requireRecent: true },
              ...(isKids ? [{ list: kidsTv, baseWeight: 28 }] : []),
            ],
            'tv'
          );

          if (isKids) {
            const [certMovies, certTv] = await Promise.all([
              Promise.all(
                rankedMovies.slice(0, 10).map(async (item) => {
                  const rawId = item.id.split('-').pop() || '';
                  const cert = await this.fetchCertificationForItem(rawId, false, key, region);
                  return cert ? { ...item, certification: cert } : item;
                })
              ),
              Promise.all(
                rankedTv.slice(0, 10).map(async (item) => {
                  const rawId = item.id.split('-').pop() || '';
                  const cert = await this.fetchCertificationForItem(rawId, true, key, region);
                  return cert ? { ...item, certification: cert } : item;
                })
              ),
            ]);
            rankedMovies = filterForAudience(certMovies, 'kids', { requireStrictUncertified: true });
            rankedTv = filterForAudience(certTv, 'kids', { requireStrictUncertified: true });
          }

          const topMovies = rankedMovies.slice(0, 4);
          const topTv = rankedTv.slice(0, 4);

          const balanced: MediaItem[] = [];
          const maxLen = Math.max(topMovies.length, topTv.length);
          for (let i = 0; i < maxLen; i++) {
            if (topMovies[i]) balanced.push(topMovies[i]);
            if (topTv[i]) balanced.push(topTv[i]);
          }

          if (balanced.length < 8) {
            const usedIds = new Set(balanced.map((item) => item.id));
            for (const extra of [...rankedMovies.slice(4), ...rankedTv.slice(4)]) {
              if (balanced.length >= 8) break;
              if (!usedIds.has(extra.id)) {
                usedIds.add(extra.id);
                balanced.push(extra);
              }
            }
          }

          if (balanced.length > 0) {
            const enriched = await Promise.all(
              balanced.slice(0, 8).map(async (item) => {
                const rawId = item.id.split('-').pop() || '';
                const logo = await this.fetchLogoForItem(rawId, item.type === 'series', key, languageFilter);
                return { ...item, logo };
              })
            );
            return enriched;
          }
        }

        if (isAnimeCategory(cleanType)) {
          const today = new Date().toISOString().slice(0, 10);
          const since90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const since180 = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const since365 = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

          const fetchResults = async (url: string): Promise<any[]> => {
            try {
              const r = await fetch(url);
              if (!r.ok) return [];
              const d = (await r.json()) as { results?: any[] };
              return Array.isArray(d.results) ? d.results : [];
            } catch {
              return [];
            }
          };

          const withKids = (url: string, isTv: boolean) =>
            isKids ? appendParams(url, isTv ? tmdbKidsTvParams() : tmdbKidsParams()) : url;

          const interleaveAnime = (tvList: any[], movieList: any[], forceAnime = true): MediaItem[] => {
            const seen = new Set<string>();
            const out: MediaItem[] = [];
            const mappedTv = tvList.map((raw) => {
              const m = this.mapTMDBToMedia({ ...raw, media_type: 'tv' });
              return forceAnime ? { ...m, isAnime: true } : m;
            });
            const mappedMov = movieList.map((raw) => {
              const m = this.mapTMDBToMedia({ ...raw, media_type: 'movie' });
              return forceAnime ? { ...m, isAnime: true } : m;
            });
            const max = Math.max(mappedTv.length, mappedMov.length);
            for (let i = 0; i < max; i++) {
              if (mappedTv[i] && !seen.has(mappedTv[i].id)) {
                seen.add(mappedTv[i].id);
                out.push(mappedTv[i]);
              }
              if (mappedMov[i] && !seen.has(mappedMov[i].id)) {
                seen.add(mappedMov[i].id);
                out.push(mappedMov[i]);
              }
            }
            return filterForAudience(out, audience);
          };

          const enrichLogos = async (items: MediaItem[], limit = 15): Promise<MediaItem[]> => {
            const enriched = await Promise.all(
              items.slice(0, limit).map(async (item) => {
                const rawId = item.id.split('-').pop() || '';
                const logo = await this.fetchLogoForItem(rawId, item.type === 'series', key);
                return { ...item, isAnime: true, logo };
              })
            );
            return [...enriched, ...items.slice(limit)];
          };

          if (cleanType === 'anime-trending') {
            const [tvPop, tvRecent, moviePop, movieRecent] = await Promise.all([
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=1`, true)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&air_date.gte=${since180}&air_date.lte=${today}&sort_by=popularity.desc&page=1`, true)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=1`, false)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16&with_original_language=ja&primary_release_date.gte=${since365}&primary_release_date.lte=${today}&sort_by=popularity.desc&page=1`, false)),
            ]);

            const scoreAnimePool = (sources: { list: any[]; weight: number }[], mediaType: 'movie' | 'tv') => {
              const map = new Map<number, { raw: any; score: number }>();
              for (const src of sources) {
                src.list.forEach((raw, idx) => {
                  if (!raw?.id || (!raw.backdrop_path && !raw.poster_path)) return;
                  const s = Math.max(1, src.weight - idx * 1.5) + (raw.backdrop_path ? 10 : 0);
                  const existing = map.get(raw.id);
                  if (existing) {
                    existing.score += s;
                  } else {
                    map.set(raw.id, { raw: { ...raw, media_type: mediaType }, score: s });
                  }
                });
              }
              return filterForAudience(
                Array.from(map.values())
                  .sort((a, b) => b.score - a.score)
                  .map((e) => ({ ...this.mapTMDBToMedia(e.raw), isAnime: true })),
                audience
              );
            };

            const rankedTv = scoreAnimePool(
              [{ list: tvRecent, weight: 46 }, { list: tvPop, weight: 38 }],
              'tv'
            );
            const rankedMovies = scoreAnimePool(
              [{ list: movieRecent, weight: 40 }, { list: moviePop, weight: 32 }],
              'movie'
            );

            // Hero slider of 8 most trending anime (series-forward + standout films)
            const balanced: MediaItem[] = [];
            const used = new Set<string>();
            const topTv = rankedTv.slice(0, 6);
            const topMov = rankedMovies.slice(0, 2);
            for (let i = 0; i < Math.max(topTv.length, topMov.length); i++) {
              if (topTv[i] && !used.has(topTv[i].id)) {
                used.add(topTv[i].id);
                balanced.push(topTv[i]);
              }
              if (topMov[i] && !used.has(topMov[i].id)) {
                used.add(topMov[i].id);
                balanced.push(topMov[i]);
              }
            }
            for (const extra of [...rankedTv.slice(6), ...rankedMovies.slice(2)]) {
              if (balanced.length >= 8) break;
              if (!used.has(extra.id)) {
                used.add(extra.id);
                balanced.push(extra);
              }
            }
            if (balanced.length > 0) {
              return enrichLogos(balanced.slice(0, 8), 8);
            }
          } else if (cleanType === 'anime-upcoming') {
            const [tvNext, tvRecent, movieFuture] = await Promise.all([
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&first_air_date.gte=${today}&sort_by=popularity.desc&page=${page}`, true)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&air_date.gte=${since90}&sort_by=popularity.desc&page=${page}`, true)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16&with_original_language=ja&primary_release_date.gte=${today}&sort_by=popularity.desc&page=${page}`, false)),
            ]);
            const tvPool = tvNext.length >= 4 ? tvNext : [...tvNext, ...tvRecent];
            const combined = interleaveAnime(tvPool, movieFuture);
            if (combined.length > 0) return enrichLogos(combined);
          } else if (cleanType === 'anime-series') {
            const tvList = await fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${page}`, true));
            const items = filterForAudience(
              tvList.map((raw) => ({ ...this.mapTMDBToMedia({ ...raw, media_type: 'tv' }), isAnime: true })),
              audience
            );
            if (items.length > 0) return enrichLogos(items);
          } else if (cleanType === 'anime-movies') {
            const movieList = await fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=${page}`, false));
            const items = filterForAudience(
              movieList.map((raw) => ({ ...this.mapTMDBToMedia({ ...raw, media_type: 'movie' }), isAnime: true })),
              audience
            );
            if (items.length > 0) return enrichLogos(items);
          } else if (cleanType === 'anime-top10') {
            const [tvList, movieList] = await Promise.all([
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&vote_count.gte=100&page=${page}`, true)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&vote_count.gte=100&page=${page}`, false)),
            ]);
            const items = interleaveAnime(tvList, movieList);
            if (items.length > 0) return enrichLogos(items);
          } else if (cleanType === 'anime-most-liked') {
            const [tvList, movieList] = await Promise.all([
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=250&page=${page}`, true)),
              fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=250&page=${page}`, false)),
            ]);
            const items = interleaveAnime(tvList, movieList);
            if (items.length > 0) return enrichLogos(items);
          } else if (cleanType === 'anime-ghibli') {
            const ghibliList = await fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_companies=10342&sort_by=popularity.desc&page=${page}`, false));
            const items = filterForAudience(
              ghibliList.map((raw) => ({ ...this.mapTMDBToMedia({ ...raw, media_type: 'movie' }), isAnime: true })),
              audience
            );
            if (items.length > 0) return enrichLogos(items);
          } else {
            const animeSubGenre = cleanType.replace(/^anime-/, '');
            const gConf = GENRE_NAME_TO_TMDB_ID[animeSubGenre];
            if (gConf) {
              const tvGenre = gConf.tvId ?? gConf.id;
              const movGenre = gConf.id;
              const [tvList, movieList] = await Promise.all([
                fetchResults(withKids(`https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_genres=16,${tvGenre}&with_original_language=ja&sort_by=popularity.desc&page=${page}`, true)),
                fetchResults(withKids(`https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=16,${movGenre}&with_original_language=ja&sort_by=popularity.desc&page=${page}`, false)),
              ]);
              const items = interleaveAnime(tvList, movieList);
              if (items.length > 0) return enrichLogos(items);
            }
          }
        }

        if (cleanType === 'all' && countryIso) {
          endpoint = `https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_origin_country=${encodeURIComponent(countryIso.toUpperCase())}&sort_by=popularity.desc&page=${page}`;
        } else if (cleanType === 'movie') {
          endpoint = countryIso
            ? `https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_origin_country=${encodeURIComponent(countryIso.toUpperCase())}&sort_by=popularity.desc&page=${page}`
            : `https://api.themoviedb.org/3/trending/movie/day?api_key=${key}&page=${page}`;
        } else if (cleanType === 'series') {
          endpoint = countryIso
            ? `https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_origin_country=${encodeURIComponent(countryIso.toUpperCase())}&sort_by=popularity.desc&page=${page}`
            : `https://api.themoviedb.org/3/trending/tv/day?api_key=${key}&page=${page}`;
          isTvSource = true;
        } else if (cleanType === 'upcoming') {
          // Real TMDB endpoints: upcoming movies for the viewer's region and
          // series that are actually on the air right now (never old/cancelled).
          const region = (countryIso || 'US').toUpperCase();
          const today = new Date().toISOString().slice(0, 10);
          const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
          const movieUpcoming = `https://api.themoviedb.org/3/movie/upcoming?api_key=${key}&page=${page}&region=${encodeURIComponent(region)}`;
          const tvOnTheAir = `https://api.themoviedb.org/3/tv/on_the_air?api_key=${key}&page=${page}`;
          
          try {
            const [mRes, tRes] = await Promise.all([fetch(movieUpcoming), fetch(tvOnTheAir)]);
            if (mRes.ok && tRes.ok) {
              const mData = await mRes.json() as { results?: any[] };
              const tData = await tRes.json() as { results?: any[] };
              const movies = (mData.results || [])
                .filter((i: any) => i.release_date && i.release_date >= today)
                .map((i: any) => ({ ...i, media_type: 'movie' }));
              let tvShows = (tData.results || [])
                .filter((i: any) => (i.first_air_date || '') >= oneYearAgo)
                .map((i: any) => ({ ...i, media_type: 'tv' }));
              // Prefer shows originating from the selected country when possible.
              const localTv = tvShows.filter((i: any) =>
                Array.isArray(i.origin_country) && i.origin_country.some((c: string) => c.toUpperCase() === region)
              );
              if (localTv.length > 0) tvShows = localTv;

              const combined = [...movies, ...tvShows].sort((a, b) => {
                const dateA = a.release_date || a.first_air_date || '9999';
                const dateB = b.release_date || b.first_air_date || '9999';
                return dateA.localeCompare(dateB);
              });
              
              const mapped = combined.map(i => this.mapTMDBToMedia(i));
              return filterForAudience(mapped, audience);
            }
          } catch (e) {
            console.warn('Failed to fetch upcoming combined data:', e);
          }
          endpoint = movieUpcoming;
        } else if (cleanType === 'top10') {
          endpoint = countryIso
            ? `https://api.themoviedb.org/3/discover/movie?api_key=${key}&region=${encodeURIComponent(countryIso.toUpperCase())}&sort_by=popularity.desc&page=${page}`
            : `https://api.themoviedb.org/3/trending/movie/week?api_key=${key}&page=${page}`;
        } else if (cleanType === 'most-liked') {
          endpoint = countryIso
            ? `https://api.themoviedb.org/3/discover/movie?api_key=${key}&region=${encodeURIComponent(countryIso.toUpperCase())}&sort_by=vote_average.desc&vote_count.gte=100&page=${page}`
            : `https://api.themoviedb.org/3/movie/top_rated?api_key=${key}&page=${page}`;
        } else if (cleanType === 'kdrama' || cleanType === 'k-drama') {
          endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_original_language=ko&sort_by=popularity.desc&page=${page}`;
          isTvSource = true;
        } else if (cleanType === 'disney') {
          endpoint = `https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_companies=2&sort_by=popularity.desc&page=${page}`;
        } else if (cleanType.startsWith('studio-')) {
          const sId = cleanType.replace('studio-', '');
          endpoint = `https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_companies=${encodeURIComponent(sId)}&sort_by=popularity.desc&page=${page}`;
          // For studios like Nickelodeon/Cartoon Network, we might want to check both TV and Movie
          if (['4338', '5013'].includes(sId)) {
             endpoint = `https://api.themoviedb.org/3/discover/tv?api_key=${key}&with_companies=${encodeURIComponent(sId)}&sort_by=popularity.desc&page=${page}`;
             isTvSource = true;
           }
        } else if (GENRE_NAME_TO_TMDB_ID[cleanType]) {
          const genreConfig = GENRE_NAME_TO_TMDB_ID[cleanType];
          endpoint = `https://api.themoviedb.org/3/discover/movie?api_key=${key}&with_genres=${genreConfig.id}&sort_by=popularity.desc&page=${page}`;
          if (countryIso) {
            endpoint = appendParams(endpoint, { with_origin_country: countryIso.toUpperCase() });
          }
        }

        // Apply language filter to discover endpoints (not kdrama / anime feeds)
        if (languageFilter && cleanType !== 'kdrama' && cleanType !== 'k-drama' && !isAnimeCategory(cleanType)) {
          endpoint = appendParams(endpoint, { with_original_language: languageFilter });
        }

        if (isKids) {
          // Trending has no certification filters upstream, so we lean on
          // include_adult + genre exclusion here and re-check every item below.
          endpoint = appendParams(endpoint, isTvSource ? tmdbKidsTvParams() : tmdbKidsParams());
        }

        const res = await fetch(endpoint);
        const data: { results?: any[] } | null = res.ok ? (await res.json() as { results?: any[] }) : null;
        if (data && Array.isArray(data.results)) {
            const mapped = data.results.map((item: any) => {
              if (cleanType === 'movie') item.media_type = 'movie';
              if (cleanType === 'series' || cleanType === 'kdrama' || cleanType === 'k-drama') item.media_type = 'tv';
              return this.mapTMDBToMedia(item);
            });
            const filtered = filterForAudience(mapped, audience);

            const enriched = await Promise.all(
              filtered.slice(0, 15).map(async (item: any) => {
                const rawId = item.id.split('-').pop() || '';
                const logo = await this.fetchLogoForItem(rawId, item.type === 'series', key, languageFilter);
                return { ...item, logo };
              })
            );
            return [...enriched, ...filtered.slice(15)];
        }
      } catch (err) {
        console.warn('TMDB Trending fetch failed, falling back:', err);
      }
    }

    // Curated Fallbacks based on category/genre
    const allFallbacks: MediaItem[] = [
      {
        id: 'tmdb-movie-550',
        title: 'Fight Club',
        poster: 'https://image.tmdb.org/t/p/w500/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/c6OLXfKAk5BKeR6broC8pYiCquX.jpg',
        year: 1999,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.4,
        genre: ['Drama', 'Thriller'],
        overview: 'A ticking-time-bomb insomniac and a slippery soap salesman channel primal male aggression into a shocking new form of therapy.',
        imdbId: 'tt0137523',
        trailerKey: 'qtRKdV9eiZs',
        trailerUrl: 'https://www.youtube.com/watch?v=qtRKdV9eiZs'
      },
      {
        id: 'tmdb-movie-157336',
        title: 'Interstellar',
        poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/8sNiAPPYU14PUepFNeSNGUTiHW.jpg',
        year: 2014,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.4,
        genre: ['Adventure', 'Drama', 'Science Fiction', 'Sci-Fi'],
        overview: 'The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel.',
        imdbId: 'tt0816692',
        trailerKey: 'zSWdZVtXT7E',
        trailerUrl: 'https://www.youtube.com/watch?v=zSWdZVtXT7E'
      },
      {
        id: 'tmdb-tv-1396',
        title: 'Breaking Bad',
        poster: 'https://image.tmdb.org/t/p/w500/anFx9aTOOYqgS3v7x3R84Kz67ly.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
        year: 2008,
        type: 'series',
        provider: 'tmdb',
        rating: 8.9,
        genre: ['Drama', 'Crime', 'Thriller'],
        overview: 'Walter White, a New Mexico chemistry teacher, is diagnosed with Stage III cancer and given a prognosis of two years left to live.',
        seasonsCount: 5,
        episodesCount: 62,
        imdbId: 'tt0903747',
        trailerKey: 'HhesaQXLuRY',
        trailerUrl: 'https://www.youtube.com/watch?v=HhesaQXLuRY'
      },
      {
        id: 'tmdb-movie-27205',
        title: 'Inception',
        poster: 'https://image.tmdb.org/t/p/w500/xlaY2zyzMfkhk0HSC5VUwzoZPU1.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
        year: 2010,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.3,
        genre: ['Action', 'Science Fiction', 'Adventure', 'Sci-Fi', 'Mystery'],
        overview: 'Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets is offered a chance to regain his old life.',
        imdbId: 'tt1375666',
        trailerKey: 'YoHD9XEInc0',
        trailerUrl: 'https://www.youtube.com/watch?v=YoHD9XEInc0'
      },
      {
        id: 'tmdb-movie-872585',
        title: 'Oppenheimer',
        poster: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg',
        year: 2023,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.1,
        genre: ['Drama', 'History', 'Biography'],
        overview: 'The story of J. Robert Oppenheimer\'s role in the development of the atomic bomb during World War II.',
        imdbId: 'tt15398776',
        trailerKey: 'uYPbbksJxIg',
        trailerUrl: 'https://www.youtube.com/watch?v=uYPbbksJxIg'
      },
      // K-Dramas
      {
        id: 'tmdb-tv-93405',
        title: 'Squid Game',
        poster: 'https://image.tmdb.org/t/p/w500/dDlEmu3EZ0Pgg93K2SVNLCjCSvE.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/oaGvjB0DvdhXhOAuADfHb261ZHa.jpg',
        year: 2021,
        type: 'series',
        provider: 'tmdb',
        rating: 8.4,
        genre: ['Action', 'Drama', 'Mystery', 'Thriller', 'K-Drama'],
        overview: 'Hundreds of cash-strapped players accept a strange invitation to compete in children\'s games for a tempting prize with deadly stakes.',
        seasonsCount: 2,
        imdbId: 'tt10919420',
        trailerKey: 'oqxAJKy0ii4',
        trailerUrl: 'https://www.youtube.com/watch?v=oqxAJKy0ii4'
      },
      {
        id: 'tmdb-tv-94796',
        title: 'Crash Landing on You',
        poster: 'https://image.tmdb.org/t/p/w500/fgBNLPr6mC8pxuR79ENAJY4nBmj.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/3yEHM2HT2vrUtO93YzTJNgEfiZG.jpg',
        year: 2019,
        type: 'series',
        provider: 'tmdb',
        rating: 8.5,
        genre: ['Drama', 'Romance', 'Comedy', 'K-Drama'],
        overview: 'A South Korean heiress paraglides into North Korea and falls for an army officer who resolves to help her hide.',
        seasonsCount: 1,
        imdbId: 'tt10850932',
        trailerKey: 'GVQGWgeVc4k',
        trailerUrl: 'https://www.youtube.com/watch?v=GVQGWgeVc4k'
      },
      {
        id: 'tmdb-tv-215720',
        title: 'Queen of Tears',
        poster: 'https://image.tmdb.org/t/p/w500/7ZXLZ3KYL3IVvsSHBZaHjcNQzNU.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/wcP3FsRLog4GNEs9PFrDKKQdcof.jpg',
        year: 2024,
        type: 'series',
        provider: 'tmdb',
        rating: 8.4,
        genre: ['Drama', 'Romance', 'Comedy', 'K-Drama'],
        overview: 'The queen of department stores and the prince of supermarkets weather a marital crisis until love miraculously begins to bloom again.',
        seasonsCount: 1,
        trailerKey: 'z_E0wN51L3A',
        trailerUrl: 'https://www.youtube.com/watch?v=z_E0wN51L3A'
      },
      {
        id: 'tmdb-tv-99966',
        title: 'All of Us Are Dead',
        poster: 'https://image.tmdb.org/t/p/w500/pTEFqAjLd5YTsMD6NSUxV6Dq7A6.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/8hp2CuGnw1iP5dLBVMAPUv23swx.jpg',
        year: 2022,
        type: 'series',
        provider: 'tmdb',
        rating: 8.3,
        genre: ['Action', 'Horror', 'Sci-Fi', 'K-Drama'],
        overview: 'A high school becomes ground zero for a zombie virus outbreak. Trapped students must fight their way out or turn into the infected.',
        seasonsCount: 1,
        trailerKey: 'IN5TD4VRcSM',
        trailerUrl: 'https://www.youtube.com/watch?v=IN5TD4VRcSM'
      },
      // Animation & Family
      {
        id: 'tmdb-movie-569094',
        title: 'Spider-Man: Across the Spider-Verse',
        poster: 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
        year: 2023,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.4,
        genre: ['Animation', 'Action', 'Adventure', 'Sci-Fi', 'Family', 'Fantasy'],
        overview: 'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its existence.',
        trailerKey: 'cqGjhVJWtEg',
        trailerUrl: 'https://www.youtube.com/watch?v=cqGjhVJWtEg'
      },
      // Horror
      {
        id: 'tmdb-movie-507089',
        title: 'Five Nights at Freddy\'s',
        poster: 'https://image.tmdb.org/t/p/w500/7BpNtNfxuocYEVREzVMO75hso1l.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/7NRGAtu8E4343NSKwhkgmVRDINw.jpg',
        year: 2023,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.6,
        genre: ['Horror', 'Mystery', 'Thriller'],
        overview: 'Recently fired and desperate for work, a troubled young man takes a job as a night security guard at an abandoned theme restaurant.',
        trailerKey: '0VH9WCFV6XQ',
        trailerUrl: 'https://www.youtube.com/watch?v=0VH9WCFV6XQ'
      },
      // Comedy & Romance
      {
        id: 'tmdb-movie-346698',
        title: 'Barbie',
        poster: 'https://image.tmdb.org/t/p/w500/iuFNMS8U5cb6xfzi51Dbkovj7vM.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/ctMserH8g2SeOAnCw5gFjdQF8mo.jpg',
        year: 2023,
        type: 'movie',
        provider: 'tmdb',
        rating: 7.1,
        genre: ['Comedy', 'Adventure', 'Fantasy', 'Romance'],
        overview: 'Barbie and Ken are having the time of their lives in the colorful and seemingly perfect world of Barbie Land.',
        trailerKey: 'pBk4NYhWNMM',
        trailerUrl: 'https://www.youtube.com/watch?v=pBk4NYhWNMM'
      },
      // Anime fallbacks
      {
        id: 'tmdb-tv-37854',
        title: 'One Piece',
        poster: 'https://image.tmdb.org/t/p/w500/cMD9Ygz11zjJzAovURpO75Qg7rT.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/2rmK7mnchw9Xr3XdiTFSxTTLXqv.jpg',
        year: 1999,
        type: 'series',
        provider: 'tmdb',
        rating: 8.7,
        genre: ['Animation', 'Action', 'Adventure', 'Comedy'],
        genreIds: [16, 10759, 35],
        originalLanguage: 'ja',
        originCountry: 'JP',
        isAnime: true,
        overview: 'Monkey D. Luffy sets sail with his Straw Hat Pirates in search of the legendary treasure One Piece.',
      },
      {
        id: 'tmdb-tv-1429',
        title: 'Attack on Titan',
        poster: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg',
        year: 2013,
        type: 'series',
        provider: 'tmdb',
        rating: 8.7,
        genre: ['Animation', 'Sci-Fi', 'Action', 'Drama'],
        genreIds: [16, 10765, 10759, 18],
        originalLanguage: 'ja',
        originCountry: 'JP',
        isAnime: true,
        overview: 'Humanity fights for survival behind giant walls against colossal man-eating Titans.',
      },
      {
        id: 'tmdb-movie-372058',
        title: 'Your Name.',
        poster: 'https://image.tmdb.org/t/p/w500/q719jXXEzOoYaps6babgKnONONX.jpg',
        banner: 'https://image.tmdb.org/t/p/w1280/dIWwZW7dJJtqC6CgWzYkNVKIUm8.jpg',
        year: 2016,
        type: 'movie',
        provider: 'tmdb',
        rating: 8.5,
        genre: ['Animation', 'Romance', 'Drama'],
        genreIds: [16, 10749, 18],
        originalLanguage: 'ja',
        originCountry: 'JP',
        isAnime: true,
        overview: 'Two teenagers mysteriously swap bodies across distance and time.',
      },
    ];

    if (isAnimeCategory(cleanType)) {
      const animeFb = allFallbacks.filter((item) => item.isAnime);
      if (cleanType === 'anime-movies') {
        return animeFb.filter((item) => item.type === 'movie');
      }
      if (cleanType === 'anime-series') {
        return animeFb.filter((item) => item.type === 'series');
      }
      return animeFb;
    }

    if (cleanType === 'trending') {
      const fbMovies = allFallbacks
        .filter(item => item.type === 'movie' && !item.isAnime)
        .sort((a, b) => (b.year || 0) - (a.year || 0))
        .slice(0, 4);
      const fbSeries = allFallbacks
        .filter(item => item.type === 'series' && !item.isAnime)
        .sort((a, b) => (b.year || 0) - (a.year || 0))
        .slice(0, 4);
      const combined: MediaItem[] = [];
      for (let i = 0; i < 4; i++) {
        if (fbMovies[i]) combined.push(fbMovies[i]);
        if (fbSeries[i]) combined.push(fbSeries[i]);
      }
      if (combined.length > 0) return combined;
    }

    if (cleanType === 'kdrama' || cleanType === 'k-drama') {
      return allFallbacks.filter(item => item.genre?.includes('K-Drama') || item.title.includes('Squid') || item.title.includes('Crash') || item.title.includes('Queen'));
    }

    if (cleanType === 'movie') {
      return allFallbacks.filter(item => item.type === 'movie');
    }

    if (cleanType === 'series') {
      return allFallbacks.filter(item => item.type === 'series');
    }

    if (cleanType !== 'all') {
      const match = allFallbacks.filter(item => {
        const genres = (item.genre || []).map(g => g.toLowerCase());
        return genres.includes(cleanType) || genres.some(g => g.includes(cleanType));
      });
      if (match.length > 0) return match;
    }

    return allFallbacks;
  }

  private async fetchCertificationForItem(
    id: string,
    isTv: boolean,
    key: string,
    preferredCountry = ''
  ): Promise<string | undefined> {
    if (!id || !key) return undefined;
    try {
      const priority = [preferredCountry.toUpperCase(), 'US', 'GB', 'CA', 'AU', 'DE', 'FR'].filter(Boolean);
      if (isTv) {
        const res = await fetch(`https://api.themoviedb.org/3/tv/${id}/content_ratings?api_key=${key}`);
        if (!res.ok) return undefined;
        const data = (await res.json()) as { results?: Array<{ iso_3166_1?: string; rating?: string }> };
        const list = Array.isArray(data.results) ? data.results.filter((r) => r.rating?.trim()) : [];
        for (const cc of priority) {
          const match = list.find((r) => r.iso_3166_1?.toUpperCase() === cc && r.rating?.trim());
          if (match?.rating) return match.rating.trim();
        }
        return list[0]?.rating?.trim();
      } else {
        const res = await fetch(`https://api.themoviedb.org/3/movie/${id}/release_dates?api_key=${key}`);
        if (!res.ok) return undefined;
        const data = (await res.json()) as {
          results?: Array<{ iso_3166_1?: string; release_dates?: Array<{ certification?: string }> }>;
        };
        const list = Array.isArray(data.results) ? data.results : [];
        for (const cc of priority) {
          const countryEntry = list.find((r) => r.iso_3166_1?.toUpperCase() === cc);
          const cert = countryEntry?.release_dates?.find((rd) => rd.certification?.trim())?.certification?.trim();
          if (cert) return cert;
        }
        for (const entry of list) {
          const cert = entry.release_dates?.find((rd) => rd.certification?.trim())?.certification?.trim();
          if (cert) return cert;
        }
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  private async fetchLogoForItem(id: string, isTv: boolean, key: string, language = ''): Promise<string | undefined> {
    try {
      const type = isTv ? 'tv' : 'movie';
      // Don't restrict to English-only — localized feeds (e.g. Arabic) often
      // have their own title logos that should be shown on cards.
      const url = `https://api.themoviedb.org/3/${type}/${id}/images?api_key=${key}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json() as { logos?: any[] };
        if (data.logos && Array.isArray(data.logos) && data.logos.length > 0) {
          const preferred = language
            ? data.logos.find((l: any) => l.iso_639_1 === language)
            : undefined;
          const engLogo = data.logos.find((l: any) => l.iso_639_1 === 'en');
          const chosenLogo = preferred || engLogo || data.logos[0];
          return `https://image.tmdb.org/t/p/w500${chosenLogo.file_path}`;
        }
      }
    } catch (e) {
      console.warn(`Failed to fetch logo for ${id}:`, e);
    }
    return undefined;
  }

  private mapTMDBToMedia(item: any): MediaItem {
    const isTv = item.media_type === 'tv' || !!item.first_air_date || !!item.name;
    const title = item.title || item.name || 'Untitled';
    const releaseDate = item.release_date || item.first_air_date;
    const year = releaseDate ? parseInt(releaseDate.split('-')[0]) : undefined;

    // Fully mapping TMDB Genres using TMDB_GENRES table for perfect client filters
    let genresMapped: string[] = ['Featured'];
    const genreIds: number[] | undefined = Array.isArray(item.genre_ids)
      ? item.genre_ids.filter((id: number) => typeof id === 'number')
      : Array.isArray(item.genres)
        ? item.genres.map((g: any) => g.id).filter((id: any) => typeof id === 'number')
        : undefined;
    if (item.genres && Array.isArray(item.genres)) {
      genresMapped = item.genres.map((g: any) => g.name || g);
    } else if (item.genre_ids && Array.isArray(item.genre_ids)) {
      const ids: string[] = item.genre_ids.map((id: number) => TMDB_GENRES[id]).filter(Boolean);
      if (ids.length > 0) {
        genresMapped = ids;
      }
    }

    const originalLanguage =
      typeof item.original_language === 'string' && item.original_language.trim()
        ? item.original_language.trim()
        : undefined;
    const originCountry =
      Array.isArray(item.origin_country) && item.origin_country[0]
        ? String(item.origin_country[0]).trim()
        : Array.isArray(item.production_countries) && item.production_countries[0]?.iso_3166_1
          ? String(item.production_countries[0].iso_3166_1).trim()
          : undefined;
    const studios = Array.isArray(item.production_companies)
      ? item.production_companies.map((c: any) => c.name).filter(Boolean)
      : undefined;
    const isAnime = isAnimeMedia({
      genreIds,
      genre: genresMapped,
      originalLanguage,
      originCountry,
      studios,
    });

    return {
      id: `tmdb-${isTv ? 'tv' : 'movie'}-${item.id}`,
      title,
      poster: this.imgUrl(item.poster_path, 'w500'),
      banner: this.imgUrl(item.backdrop_path, 'w1280'),
      year,
      releaseDate,
      type: isTv ? 'series' : 'movie',
      provider: 'tmdb',
      rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : undefined,
      overview: item.overview,
      genre: genresMapped,
      genreIds: genreIds && genreIds.length > 0 ? genreIds : undefined,
      originalLanguage,
      originCountry,
      ...(isAnime ? { isAnime: true } : {}),
      adult: item.adult === true,
      certification: typeof item.certification === 'string' ? item.certification : undefined,
    };
  }

  async person(personIdOrName: string | number): Promise<PersonDetails | null> {
    try {
      const key = this.apiKey;
      if (!key) return null;

      let targetId: number | null = null;
      const strId = String(personIdOrName).trim();

      // Check if it's already a numeric id or tmdb-person-1234
      const numericMatch = strId.replace(/^tmdb-person-|^person-/, '');
      if (/^\d+$/.test(numericMatch)) {
        targetId = parseInt(numericMatch, 10);
      } else {
        // Search by name
        const searchUrl = `https://api.themoviedb.org/3/search/person?api_key=${key}&query=${encodeURIComponent(strId)}`;
        const searchRes = await fetch(searchUrl);
        if (searchRes.ok) {
          const searchData = await searchRes.json() as { results?: any[] };
          if (searchData.results && searchData.results.length > 0) {
            targetId = searchData.results[0].id;
          }
        }
      }

      if (!targetId) return null;

      const url = `https://api.themoviedb.org/3/person/${targetId}?api_key=${key}&append_to_response=combined_credits,external_ids,images`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.json() as any;

      const mapCredit = (c: any): PersonCredit => {
        const isTv = c.media_type === 'tv' || !!c.first_air_date;
        const relDate = c.release_date || c.first_air_date;
        const year = relDate ? parseInt(relDate.split('-')[0], 10) : undefined;
        return {
          id: `tmdb-${isTv ? 'tv' : 'movie'}-${c.id}`,
          title: c.title || c.name || 'Untitled',
          poster: this.imgUrl(c.poster_path, 'w500'),
          banner: this.imgUrl(c.backdrop_path, 'w1280'),
          year: isNaN(year!) ? undefined : year,
          type: isTv ? 'series' : 'movie',
          rating: c.vote_average ? Math.round(c.vote_average * 10) / 10 : undefined,
          character: c.character || undefined,
          job: c.job || undefined,
          department: c.department || undefined,
          popularity: c.popularity || 0,
        };
      };

      const rawCast: any[] = Array.isArray(data.combined_credits?.cast) ? data.combined_credits.cast : [];
      const rawCrew: any[] = Array.isArray(data.combined_credits?.crew) ? data.combined_credits.crew : [];

      const castCredits = rawCast
        .filter((c: any) => c && c.id && (c.title || c.name))
        .map(mapCredit)
        .sort((a, b) => (b.year || 0) - (a.year || 0));

      const crewCredits = rawCrew
        .filter((c: any) => c && c.id && (c.title || c.name))
        .map(mapCredit)
        .sort((a, b) => (b.year || 0) - (a.year || 0));

      // Known For: top 12 items sorted by popularity/vote_count
      const allRaw = [...rawCast, ...rawCrew];
      const seenIds = new Set<string>();
      const topItems: MediaItem[] = [];

      allRaw
        .sort((a, b) => ((b.vote_count || 0) * (b.vote_average || 0)) - ((a.vote_count || 0) * (a.vote_average || 0)))
        .forEach((c) => {
          const mId = `tmdb-${c.media_type === 'tv' ? 'tv' : 'movie'}-${c.id}`;
          if (!seenIds.has(mId) && topItems.length < 12 && (c.poster_path || c.backdrop_path)) {
            seenIds.add(mId);
            topItems.push(this.mapTMDBToMedia(c));
          }
        });

      return {
        id: data.id,
        name: data.name || 'Unknown Person',
        biography: data.biography || undefined,
        birthday: data.birthday || undefined,
        deathday: data.deathday || undefined,
        placeOfBirth: data.place_of_birth || undefined,
        knownForDepartment: data.known_for_department || undefined,
        profileUrl: this.imgUrl(data.profile_path, 'h632') || this.imgUrl(data.profile_path, 'w500'),
        imdbId: data.external_ids?.imdb_id || data.imdb_id || undefined,
        popularity: data.popularity || 0,
        knownFor: topItems,
        castCredits,
        crewCredits,
        allCredits: [...castCredits, ...crewCredits],
      };
    } catch (err) {
      console.warn('Failed to fetch person details:', err);
      return null;
    }
  }
}
