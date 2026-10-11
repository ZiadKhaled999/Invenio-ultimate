import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class StremioProvider {
  public readonly name = 'stremio';

  private static fallbackDatabase: MediaItem[] = [
    {
      id: 'tt0111161',
      title: 'The Shawshank Redemption',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 1994,
      type: 'movie',
      provider: 'stremio',
      rating: 9.3,
      genre: ['Drama'],
      overview: 'Over the course of several years, two convicts form a friendship, seeking solace and eventual redemption through basic compassion.',
      imdbId: 'tt0111161'
    },
    {
      id: 'tt0068646',
      title: 'The Godfather',
      poster: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=1200&auto=format&fit=crop&q=80',
      year: 1972,
      type: 'movie',
      provider: 'stremio',
      rating: 9.2,
      genre: ['Crime', 'Drama'],
      overview: 'The aging patriarch of an organized crime dynasty transfers control of his clandestine empire to his reluctant son.',
      imdbId: 'tt0068646'
    },
    {
      id: 'tt0468569',
      title: 'The Dark Knight',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2008,
      type: 'movie',
      provider: 'stremio',
      rating: 9.0,
      genre: ['Action', 'Crime', 'Drama'],
      overview: 'When the menace known as the Joker wreaks havoc and chaos on the people of Gotham, Batman must accept one of the greatest psychological and physical tests of his ability to fight injustice.',
      imdbId: 'tt0468569'
    },
    {
      id: 'tt0903747',
      title: 'Breaking Bad',
      poster: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=1200&auto=format&fit=crop&q=80',
      year: 2008,
      type: 'series',
      provider: 'stremio',
      rating: 9.5,
      genre: ['Crime', 'Drama', 'Thriller'],
      overview: 'A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing and selling methamphetamine with a former student in order to secure his family\'s financial future.',
      seasonsCount: 5,
      episodesCount: 62,
      imdbId: 'tt0903747'
    }
  ];

  async search(query: string): Promise<MediaItem[]> {
    const q = query.toLowerCase().trim();
    if (!q) return this.getTrending();

    try {
      // Try querying Stremio Cinemeta public API
      const res = await fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`);
      if (res.ok) {
        const data: any = await res.json();
        if (data && Array.isArray(data.metas) && data.metas.length > 0) {
          return data.metas.slice(0, 10).map((m: any) => ({
            id: m.id,
            title: m.name,
            poster: m.poster,
            banner: m.background,
            year: m.year ? parseInt(m.year) : undefined,
            type: m.type === 'series' ? 'series' : 'movie',
            provider: 'stremio',
            rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.0,
            genre: m.genres || ['General'],
            overview: m.description,
            imdbId: m.imdb_id || m.id
          }));
        }
      }
    } catch (e) {
      console.warn('Stremio Cinemeta search fetch failed, using fallback:', e);
    }

    return StremioProvider.fallbackDatabase.filter(i => i.title.toLowerCase().includes(q));
  }

  async getTrending(): Promise<MediaItem[]> {
    try {
      const res = await fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json');
      if (res.ok) {
        const data: any = await res.json();
        if (data && Array.isArray(data.metas) && data.metas.length > 0) {
          return data.metas.slice(0, 12).map((m: any) => ({
            id: m.id,
            title: m.name,
            poster: m.poster,
            banner: m.background,
            year: m.year ? parseInt(m.year) : undefined,
            type: m.type === 'series' ? 'series' : 'movie',
            provider: 'stremio',
            rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.0,
            genre: m.genres || ['Top'],
            overview: m.description,
            imdbId: m.imdb_id || m.id
          }));
        }
      }
    } catch (e) {
      console.warn('Stremio top fetch failed, returning static fallback');
    }

    return StremioProvider.fallbackDatabase;
  }

  async getDetails(id: string): Promise<MediaDetails | null> {
    try {
      const type = id.startsWith('tt') ? 'movie' : 'series';
      const res = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${id}.json`);
      if (res.ok) {
        const data: any = await res.json();
        if (data && data.meta) {
          const m = data.meta;
          return {
            id: m.id,
            title: m.name,
            poster: m.poster,
            banner: m.background,
            year: m.year ? parseInt(m.year) : undefined,
            type: m.type === 'series' ? 'series' : 'movie',
            provider: 'stremio',
            rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.5,
            genre: m.genres || [],
            overview: m.description,
            cast: m.cast || [],
            director: m.director ? m.director.join(', ') : undefined,
            episodes: m.videos?.map((v: any, idx: number) => ({
              id: v.id,
              seasonNumber: v.season,
              episodeNumber: v.number,
              title: v.title || `Episode ${v.number}`,
              overview: v.overview,
              airDate: v.released
            }))
          };
        }
      }
    } catch (e) {
      console.warn('Stremio details fetch failed:', e);
    }

    const item = StremioProvider.fallbackDatabase.find(i => i.id === id);
    if (item) return item;
    return null;
  }

  async getStream(id: string): Promise<StreamInfo> {
    // Return sample reliable streaming stream
    const demoHlsUrl = 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8';
    return {
      title: 'Stremio Cinemeta Stream (1080p HLS)',
      url: demoHlsUrl,
      format: 'hls',
      provider: this.name,
      headers: {
        'User-Agent': 'Stremio/4.4.155'
      },
      qualities: [
        { label: '1080p HLS Master', url: demoHlsUrl, format: 'hls' },
        { label: '720p Backup', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4', format: 'mp4' }
      ]
    };
  }
}
