import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class CircleFTPProvider {
  public readonly name = 'circleftp';

  private static mockDatabase: MediaItem[] = [
    {
      id: 'cftp-m-101',
      title: 'Inception',
      poster: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2010,
      type: 'movie',
      provider: 'circleftp',
      rating: 8.8,
      genre: ['Sci-Fi', 'Action', 'Thriller'],
      overview: 'A thief who steals corporate secrets through the use of dream-sharing technology is given the inverse task of planting an idea into the mind of a C.E.O.',
      imdbId: 'tt1375666'
    },
    {
      id: 'cftp-m-102',
      title: 'Interstellar',
      poster: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=1200&auto=format&fit=crop&q=80',
      year: 2014,
      type: 'movie',
      provider: 'circleftp',
      rating: 8.7,
      genre: ['Sci-Fi', 'Adventure', 'Drama'],
      overview: 'When Earth becomes uninhabitable in the future, a farmer and ex-NASA pilot, Joseph Cooper, is tasked to pilot a spacecraft, along with a team of researchers, to find a new planet for humans.',
      imdbId: 'tt0816692'
    },
    {
      id: 'cftp-s-201',
      title: 'Stranger Things',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2016,
      type: 'series',
      provider: 'circleftp',
      rating: 8.7,
      genre: ['Sci-Fi', 'Horror', 'Drama'],
      overview: 'When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces and one strange little girl.',
      seasonsCount: 4,
      episodesCount: 34,
      imdbId: 'tt4574334'
    },
    {
      id: 'cftp-m-103',
      title: 'Oppenheimer',
      poster: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=1200&auto=format&fit=crop&q=80',
      year: 2023,
      type: 'movie',
      provider: 'circleftp',
      rating: 8.9,
      genre: ['Biography', 'Drama', 'History'],
      overview: 'The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb.',
      imdbId: 'tt15398776'
    },
    {
      id: 'cftp-m-104',
      title: 'Dune: Part Two',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2024,
      type: 'movie',
      provider: 'circleftp',
      rating: 8.6,
      genre: ['Action', 'Adventure', 'Sci-Fi'],
      overview: 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.',
      imdbId: 'tt15239678'
    }
  ];

  async search(query: string): Promise<MediaItem[]> {
    const q = query.toLowerCase().trim();
    if (!q) return CircleFTPProvider.mockDatabase;

    return CircleFTPProvider.mockDatabase.filter(item => 
      item.title.toLowerCase().includes(q) || 
      item.genre?.some(g => g.toLowerCase().includes(q))
    );
  }

  async getTrending(): Promise<MediaItem[]> {
    return CircleFTPProvider.mockDatabase;
  }

  async getDetails(id: string): Promise<MediaDetails | null> {
    const item = CircleFTPProvider.mockDatabase.find(i => i.id === id);
    if (!item) return null;

    if (item.type === 'series') {
      return {
        ...item,
        cast: ['Millie Bobby Brown', 'Finn Wolfhard', 'Winona Ryder'],
        director: 'The Duffer Brothers',
        episodes: Array.from({ length: 8 }, (_, idx) => ({
          number: idx + 1,
          id: `${id}-s1-e${idx + 1}`,
          seasonNumber: 1,
          episodeNumber: idx + 1,
          title: `Chapter ${idx + 1}: The Discovery`,
          overview: `An unusual event occurs in town leading to strange phenomena.`,
          duration: '50m'
        })),
        seasons: [{ number: 1, seasonNumber: 1, name: 'Season 1', episodeCount: 8, episodes: [] }]
      };
    }

    return {
      ...item,
      cast: ['Leonardo DiCaprio', 'Joseph Gordon-Levitt', 'Elliot Page'],
      director: 'Christopher Nolan',
    };
  }

  async getStream(id: string): Promise<StreamInfo> {
    // Return sample reliable multi-bitrate HLS demo streams (Tears of Steel / Big Buck Bunny / Sintel)
    const isSeries = id.includes('-s');
    const demoHlsUrl = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
    
    return {
      title: isSeries ? 'CircleFTP HD Stream (Multi-Bitrate HLS)' : 'CircleFTP 1080p Ultra Direct',
      url: demoHlsUrl,
      format: 'hls',
      provider: this.name,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CineBoxWorker/1.0',
        'Referer': 'http://circleftp.net/'
      },
      qualities: [
        { label: 'Auto (HLS adaptive)', url: demoHlsUrl, format: 'hls' },
        { label: '1080p High', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4', format: 'mp4' },
        { label: '720p HD', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4', format: 'mp4' }
      ]
    };
  }
}
