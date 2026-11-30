import type { Express, Request, Response } from 'express';
import { cachedResponse } from '../lib/cache.js';
import { filterForAudience } from '../lib/maturity.js';
import type { MovieCollection, MediaItem, MaturityAudience } from '../../shared/types.js';
import { TOP_MOVIE_COLLECTIONS } from '../../app/lib/collections.js';

const TOP_COLLECTION_IDS = [
  { id: 1241, title: 'Harry Potter Collection' },
  { id: 86311, title: 'The Avengers Collection' },
  { id: 10, title: 'Star Wars Saga Collection' },
  { id: 119, title: 'The Lord of the Rings Collection' },
  { id: 9485, title: 'Fast & Furious Collection' },
  { id: 404609, title: 'John Wick Collection' },
  { id: 558216, title: 'Spider-Man Collection' },
  { id: 328, title: 'Jurassic Park Collection' },
  { id: 295, title: 'Pirates of the Caribbean Collection' },
  { id: 87359, title: 'Mission: Impossible Collection' },
  { id: 2344, title: 'The Matrix Collection' },
  { id: 10108, title: 'Toy Story Collection' },
  { id: 2150, title: 'Shrek Collection' },
  { id: 114511, title: 'How to Train Your Dragon Collection' }
];

function tmdbImg(path?: string, size = 'w500'): string | undefined {
  if (!path) return undefined;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

async function fetchTMDBCollection(collectionId: number, apiKey?: string): Promise<MovieCollection | null> {
  const key = apiKey || (process.env.TMDB_API_KEY && process.env.TMDB_API_KEY !== 'YOUR_TMDB_API_KEY' ? process.env.TMDB_API_KEY : '');
  
  if (key) {
    try {
      const res = await fetch(`https://api.themoviedb.org/3/collection/${collectionId}?api_key=${key}&append_to_response=images&include_image_language=en,null`);
      if (res.ok) {
        const data = await res.json() as any;
        const rawParts = Array.isArray(data.parts) ? data.parts : [];
        
        // Sort parts chronologically by release_date
        const sortedParts = rawParts.slice().sort((a: any, b: any) => {
          const dateA = a.release_date || '9999';
          const dateB = b.release_date || '9999';
          return dateA.localeCompare(dateB);
        });

        const parts: MediaItem[] = sortedParts.map((item: any) => {
          const yearStr = item.release_date ? item.release_date.split('-')[0] : '';
          const year = yearStr ? parseInt(yearStr, 10) : undefined;
          return {
            id: `tmdb-${item.id}`,
            title: item.title || item.name || 'Untitled',
            poster: tmdbImg(item.poster_path, 'w500'),
            banner: tmdbImg(item.backdrop_path || item.poster_path, 'w1280'),
            year,
            type: 'movie',
            provider: 'tmdb',
            rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : 8.0,
            overview: item.overview,
            genre: ['Collection', 'Movie'],
            countries: Array.isArray(item.origin_country)
              ? item.origin_country
              : Array.isArray(item.production_countries)
                ? item.production_countries.map((c: any) => c.iso_3166_1 || c.name).filter(Boolean)
                : undefined
          } as MediaItem & { countries?: string[] };
        });

        // Collection Posters and Backdrops
        const posters = Array.isArray(data.images?.posters) && data.images.posters.length > 0
          ? data.images.posters.slice(0, 12).map((img: any) => `https://image.tmdb.org/t/p/w500${img.file_path}`).filter(Boolean)
          : parts.map(p => p.poster).filter((p): p is string => !!p);

        const backdrops = Array.isArray(data.images?.backdrops) && data.images.backdrops.length > 0
          ? data.images.backdrops.slice(0, 12).map((img: any) => `https://image.tmdb.org/t/p/w1280${img.file_path}`).filter(Boolean)
          : parts.map(p => p.banner).filter((b): b is string => !!b);

        // Fetch credits for top parts
        const partCredits = await Promise.all(
          sortedParts.slice(0, 5).map(async (part: any) => {
            try {
              const credRes = await fetch(`https://api.themoviedb.org/3/movie/${part.id}/credits?api_key=${key}`);
              if (credRes.ok) return credRes.json() as Promise<any>;
            } catch { /* ignore */ }
            return null;
          })
        );

        const seenCast = new Set<string | number>();
        const castMembers: any[] = [];
        const seenCrew = new Set<string>();
        const crewMembers: any[] = [];

        for (const cred of partCredits) {
          if (!cred) continue;
          if (Array.isArray(cred.cast)) {
            for (const c of cred.cast) {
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
          if (Array.isArray(cred.crew)) {
            for (const c of cred.crew) {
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
        }

        return {
          id: `tmdb-collection-${data.id}`,
          collectionId: data.id,
          title: data.name || 'Movie Collection',
          overview: data.overview || 'Complete movie collection',
          poster: tmdbImg(data.poster_path, 'w500') || parts[0]?.poster,
          banner: tmdbImg(data.backdrop_path, 'w1280') || parts[0]?.banner,
          rating: parts.length > 0 ? Math.round((parts.reduce((acc, p) => acc + (p.rating || 7.5), 0) / parts.length) * 10) / 10 : 8.5,
          partsCount: parts.length,
          parts,
          castMembers,
          crewMembers,
          posters,
          backdrops,
          photos: backdrops
        };
      }
    } catch (e) {
      console.warn(`Failed fetching TMDB collection ${collectionId}:`, e);
    }
  }

  // Fallback to static collection data if API key is missing or endpoint fails
  const localMatch = TOP_MOVIE_COLLECTIONS.find(
    (c) => c.collectionId === collectionId || c.id === `tmdb-collection-${collectionId}`
  );
  if (localMatch) {
    return localMatch;
  }

  return null;
}

export function registerCollectionsRoute(app: Express): void {
  app.get('/api/collections', async (req: Request, res: Response) => {
    try {
      const reqUrl = req.originalUrl || req.url;
      const countryIso = ((req.query.countryIso as string) || '').toUpperCase();
      const audience: MaturityAudience =
        req.query.audience === 'kids' || req.query.kids === '1' ? 'kids' : 'mature';

      const response = await cachedResponse(reqUrl, 600, async () => {
        const collections: MovieCollection[] = [];
        
        // Attempt fetching real TMDB collections in parallel
        const fetched = await Promise.all(
          TOP_COLLECTION_IDS.map((item) => fetchTMDBCollection(item.id))
        );

        for (const col of fetched) {
          if (!col || col.parts.length === 0) continue;
          if (audience === 'kids') {
            const safeParts = filterForAudience(col.parts, 'kids');
            if (safeParts.length === 0) continue;
            collections.push({ ...col, parts: safeParts, partsCount: safeParts.length });
          } else {
            collections.push(col);
          }
        }

        // Prefer collections whose films originate from the user's region.
        if (countryIso) {
          const local = collections.filter((col) =>
            col.parts.some((part) =>
              ((part as MediaItem & { countries?: string[] }).countries || []).some((c: string) => c.toUpperCase() === countryIso)
            )
          );
          if (local.length > 0) {
            collections.splice(0, collections.length, ...local, ...collections.filter((c) => !local.includes(c)));
          }
        }

        return new Response(JSON.stringify({ collections }), {
          headers: { 'Content-Type': 'application/json' }
        });
      });

      const jsonText = await response.text();
      res.setHeader('Content-Type', 'application/json');
      res.send(jsonText);
    } catch (error) {
      res.status(500).json({ collections: [] });
    }
  });

  app.get('/api/collection/:id', async (req: Request, res: Response) => {
    try {
      const rawId = req.params.id.replace('tmdb-collection-', '');
      const collectionId = parseInt(rawId, 10);
      const audience: MaturityAudience =
        req.query.audience === 'kids' || req.query.kids === '1' ? 'kids' : 'mature';
      if (isNaN(collectionId)) {
        return res.status(400).json({ error: 'Invalid collection id' });
      }

      const collection = await fetchTMDBCollection(collectionId);
      if (collection) {
        if (audience === 'kids') {
          const safeParts = filterForAudience(collection.parts, 'kids');
          if (safeParts.length === 0) {
            return res.status(404).json({ error: 'Collection unavailable for kids profile' });
          }
          return res.json({ ...collection, parts: safeParts, partsCount: safeParts.length });
        }
        return res.json(collection);
      }
      res.status(404).json({ error: 'Collection not found' });
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch collection' });
    }
  });
}
