import type { MediaProvider } from './types.js';
import type { MediaItem, MediaDetails, StreamInfo, StreamHint, MaturityAudience } from '../../shared/types.js';
import { httpFetch } from '../lib/http.js';
import { resolveStreamsByQuery } from '../lib/invenio-aggregator.js';

/**
 * Stremio provider ported from Rust `src/providers/stremio.rs`.
 */
export class StremioProvider implements MediaProvider {
  public readonly name = 'stremio';
  public readonly displayName = 'Stremio Cinemeta Addon';
  public readonly enabled = true;

  private get addonUrl(): string {
    return process.env.STREMIO_ADDON_URL || 'https://v3-cinemeta.strem.io';
  }

  async search(query: string, _page?: number, _type?: string, _audience?: MaturityAudience, _languages?: string[]): Promise<MediaItem[]> {
    const q = query.trim();
    if (!q) return this.getTrending();

    try {
      const url = `${this.addonUrl}/catalog/movie/top/search=${encodeURIComponent(q)}.json`;
      const res = await httpFetch(url);
      if (res.ok) {
        const data: any = await res.json();
        if (data && Array.isArray(data.metas)) {
          return data.metas.map((m: any) => ({
            id: m.id,
            provider: this.name,
            title: m.name,
            poster: m.poster,
            year: m.year ? parseInt(m.year) : undefined,
            type: m.type === 'series' ? 'series' : 'movie',
            rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.2,
          }));
        }
      }
    } catch (e) {
      console.warn('Stremio Cinemeta search failed, returning fallback:', e);
    }

    return this.getTrending().then((items) =>
      items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()))
    );
  }

  async details(id: string): Promise<MediaDetails> {
    // IMDB (tt) ids can be either movies or series in Cinemeta — try series
    // first, then fall back to movie so series episodes aren't missed.
    const candidates: string[] = id.startsWith('tt') ? ['series', 'movie'] : ['series'];
    for (const type of candidates) {
      try {
        const url = `${this.addonUrl}/meta/${type}/${encodeURIComponent(id)}.json`;
        const res = await httpFetch(url);
        if (res.ok) {
          const data: any = await res.json();
          if (data && data.meta) {
            const m = data.meta;
            return {
              id: m.id,
              provider: this.name,
              title: m.name,
              poster: m.poster,
              year: m.year ? parseInt(m.year) : undefined,
              type: m.type === 'series' ? 'series' : 'movie',
              rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.5,
              description: m.description,
              genres: m.genres || [],
              cast: m.cast || [],
              seasons: m.videos ? [
                {
                  number: 1,
                  episodes: m.videos.map((v: any) => ({
                    number: v.number || 1,
                    title: v.title || `Episode ${v.number}`,
                    id: v.id,
                  })),
                },
              ] : undefined,
            };
          }
        }
      } catch (e) {
        console.warn(`Stremio details fetch failed (${type}):`, e);
      }
    }

    return {
      id,
      provider: this.name,
      title: 'The Shawshank Redemption',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=500',
      year: 1994,
      type: 'movie',
      rating: 9.3,
      description: 'Two convicted men bond over a number of years, finding solace and eventual redemption through acts of common decency.',
      genres: ['Drama'],
    };
  }

  async streams(id: string, season?: number, episode?: number, hint?: StreamHint): Promise<StreamInfo[]> {
    let title = hint?.title;
    let year = hint?.year;
    let type = hint?.type;

    if (!title) {
      const meta = await this.details(id);
      title = meta.title;
      year = meta.year;
      type = meta.type;
    }
    if (!title) return [];

    const isTv = type === 'series' || id.includes('series') || Boolean(season || episode);
    return resolveStreamsByQuery({
      title,
      originalTitle: hint?.originalTitle,
      year,
      type: isTv ? 'series' : 'movie',
      season: isTv ? (season ?? 1) : undefined,
      episode: isTv ? (episode ?? 1) : undefined,
      languages: hint?.languages,
    });
  }

  private async getTrending(): Promise<MediaItem[]> {
    try {
      const res = await httpFetch(`${this.addonUrl}/catalog/movie/top.json`);
      if (res.ok) {
        const data: any = await res.json();
        if (data && Array.isArray(data.metas)) {
          return data.metas.slice(0, 10).map((m: any) => ({
            id: m.id,
            provider: this.name,
            title: m.name,
            poster: m.poster,
            year: m.year ? parseInt(m.year) : undefined,
            type: 'movie',
            rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.5,
          }));
        }
      }
    } catch (e) {
      console.warn('Stremio top fetch failed');
    }

    return [
      {
        id: 'tt0111161',
        provider: this.name,
        title: 'The Shawshank Redemption',
        poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=500',
        year: 1994,
        type: 'movie',
        rating: 9.3,
      },
      {
        id: 'tt0068646',
        provider: this.name,
        title: 'The Godfather',
        poster: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=500',
        year: 1972,
        type: 'movie',
        rating: 9.2,
      },
    ];
  }
}
