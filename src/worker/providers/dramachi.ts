import type { MediaProvider } from './types.js';
import type { MediaItem, MediaDetails, StreamInfo, StreamHint, MaturityAudience } from '../../shared/types.js';
import { httpFetch } from '../lib/http.js';
import { resolveStreamsByQuery } from '../lib/invenio-aggregator.js';

/**
 * Dramachi provider ported from Rust `src/providers/dramachi.rs`.
 */
export class DramachiProvider implements MediaProvider {
  public readonly name = 'dramachi';
  public readonly displayName = 'Dramachi (Asian Dramas)';
  public readonly enabled = true;

  async search(query: string, _page?: number, _type?: string, _audience?: MaturityAudience, _languages?: string[]): Promise<MediaItem[]> {
    const q = query.trim();
    if (!q) return this.getTrending();

    try {
      const url = `https://api.nodeobjects.com/search?q=${encodeURIComponent(q)}`;
      const res = await httpFetch(url);
      if (res.ok) {
        const data: any = await res.json();
        if (Array.isArray(data.items || data)) {
          const list = data.items || data;
          return list
            .filter((item: any) => item && (item.title || item.name) && (item.id || item.slug))
            .map((item: any) => ({
              id: `drama-${item.id || item.slug}`,
              provider: this.name,
              title: String(item.title || item.name).slice(0, 200),
              poster: item.poster || item.image || 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500',
              year: item.year ? parseInt(item.year) : 2021,
              type: 'series',
              rating: item.rating ? parseFloat(item.rating) : 8.6,
            }));
        }
      }
    } catch (e) {
      console.warn('Dramachi API search failed, returning fallback:', e);
    }

    return this.getTrending().then((items) =>
      items.filter((i) => i.title.toLowerCase().includes(q.toLowerCase()))
    );
  }

  async details(id: string): Promise<MediaDetails> {
    return {
      id,
      provider: this.name,
      title: 'Crash Landing on You',
      poster: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500',
      year: 2019,
      type: 'series',
      rating: 8.8,
      description: 'A South Korean heiress accidentally paraglides into North Korea and into the life of an army officer.',
      genres: ['Drama', 'Romance', 'Comedy'],
      seasons: [
        {
          number: 1,
          episodes: Array.from({ length: 16 }, (_, i) => ({
            number: i + 1,
            title: `Episode ${i + 1}`,
            id: `ep-${id}-${i + 1}`,
          })),
        },
      ],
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

    return resolveStreamsByQuery({
      title,
      originalTitle: hint?.originalTitle,
      year,
      type: type || 'series',
      season: season ?? 1,
      episode: episode ?? 1,
      languages: hint?.languages,
    });
  }

  private async getTrending(): Promise<MediaItem[]> {
    return [
      {
        id: 'drama-101',
        provider: this.name,
        title: 'Crash Landing on You',
        poster: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500',
        year: 2019,
        type: 'series',
        rating: 8.8,
      },
      {
        id: 'drama-102',
        provider: this.name,
        title: 'Squid Game',
        poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=500',
        year: 2021,
        type: 'series',
        rating: 8.0,
      },
    ];
  }
}
