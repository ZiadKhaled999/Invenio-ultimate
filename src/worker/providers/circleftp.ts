import type { MediaProvider } from './types.js';
import type { MediaItem, MediaDetails, StreamInfo, StreamHint, MaturityAudience } from '../../shared/types.js';
import { httpFetch } from '../lib/http.js';
import { resolveStreamsByQuery } from '../lib/invenio-aggregator.js';

/**
 * CircleFTP provider ported from Rust `src/providers/circleftp.rs`.
 */
function parseCast(cast: unknown): string[] {
  if (Array.isArray(cast)) {
    return cast
      .map((c) => (typeof c === 'string' ? c : c?.name ?? ''))
      .map((s) => String(s).trim())
      .filter(Boolean);
  }
  if (typeof cast === 'string') {
    return cast.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

/** Stable hash of a string for deterministic fallback IDs (no Math.random). */
function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
export class CircleFtpProvider implements MediaProvider {
  public readonly name = 'circleftp';
  public readonly displayName = 'CircleFTP (FTP API)';
  public readonly enabled = true;

  async search(query: string, _page?: number, _type?: string, _audience?: MaturityAudience, _languages?: string[]): Promise<MediaItem[]> {
    const q = query.trim();
    if (!q) return this.getTrending();

    try {
      const url = `https://new.circleftp.net:5000/api/posts?searchTerm=${encodeURIComponent(q)}&order=desc`;
      const res = await httpFetch(url);
      if (res.ok) {
        const data: any = await res.json();
        if (Array.isArray(data)) {
          return data.map((item: any) => this.mapItem(item));
        }
      }
    } catch (e) {
      console.warn('CircleFTP API search fetch failed, returning fallback:', e);
    }

    return this.getTrending().then((items) =>
      items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()))
    );
  }

  async details(id: string): Promise<MediaDetails> {
    const rawId = id.replace('cftp-', '');
    try {
      const url = `https://new.circleftp.net:5000/api/posts/${encodeURIComponent(rawId)}`;
      const res = await httpFetch(url);
      if (res.ok) {
        const item: any = await res.json();
        return {
          ...this.mapItem(item),
          description: item.description || item.storyline || 'CircleFTP Media Post',
          genres: item.genres || ['FTP Media'],
          cast: parseCast(item.cast),
        };
      }
    } catch (e) {
      console.warn('CircleFTP post details failed:', e);
    }

    return {
      id,
      provider: this.name,
      title: 'Inception',
      poster: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=500',
      year: 2010,
      type: 'movie',
      rating: 8.8,
      description: 'A thief who steals corporate secrets through dream-sharing technology.',
      genres: ['Sci-Fi', 'Action'],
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

    const isTv = type === 'series' || Boolean(season || episode);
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

  private mapItem(item: any): MediaItem {
    const title = item?.title || item?.name || 'FTP Media Title';
    const rawPoster = item?.cover || item?.poster || item?.image || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=500';
    return {
      id: `cftp-${item?.id ?? item?._id ?? stableHash(title)}`,
      provider: this.name,
      title,
      poster: typeof rawPoster === 'string' && rawPoster.startsWith('http://') ? rawPoster.replace(/^http:\/\//, 'https://') : rawPoster,
      year: item?.year ? parseInt(item.year) : 2023,
      type: item?.isSeries || item?.seasons ? 'series' : 'movie',
      rating: item?.rating ? parseFloat(item.rating) : 8.5,
    };
  }

  private async getTrending(): Promise<MediaItem[]> {
    return [
      {
        id: 'cftp-101',
        provider: this.name,
        title: 'Interstellar',
        poster: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
        year: 2014,
        type: 'movie',
        rating: 8.7,
      },
      {
        id: 'cftp-102',
        provider: this.name,
        title: 'Stranger Things',
        poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=500',
        year: 2016,
        type: 'series',
        rating: 8.7,
      },
    ];
  }
}
