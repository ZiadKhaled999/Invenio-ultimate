import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class DramachiProvider {
  public readonly name = 'dramachi';

  private static database: MediaItem[] = [
    {
      id: 'drama-1',
      title: 'Crash Landing on You',
      poster: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1514565131-fce0801e5785?w=1200&auto=format&fit=crop&q=80',
      year: 2019,
      type: 'series',
      provider: 'dramachi',
      rating: 8.7,
      genre: ['Romance', 'Comedy', 'Drama'],
      overview: 'A paragliding mishap lands a South Korean heiress in North Korea, and into the life of an army officer, who decides he will help her hide.',
      seasonsCount: 1,
      episodesCount: 16
    },
    {
      id: 'drama-2',
      title: 'Squid Game',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2021,
      type: 'series',
      provider: 'dramachi',
      rating: 8.0,
      genre: ['Action', 'Mystery', 'Thriller'],
      overview: 'Hundreds of cash-strapped players accept a strange invitation to compete in children\'s games. Inside, a tempting prize awaits with deadly high stakes.',
      seasonsCount: 2,
      episodesCount: 16
    },
    {
      id: 'drama-3',
      title: 'Spirited Away',
      poster: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=1200&auto=format&fit=crop&q=80',
      year: 2001,
      type: 'movie',
      provider: 'dramachi',
      rating: 8.6,
      genre: ['Animation', 'Adventure', 'Family'],
      overview: 'During her family\'s move to the suburbs, a sullen 10-year-old girl wanders into a world ruled by gods, witches and spirits, a world where humans are changed into beasts.'
    },
    {
      id: 'drama-4',
      title: 'Demon Slayer: Kimetsu no Yaiba',
      poster: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2019,
      type: 'series',
      provider: 'dramachi',
      rating: 8.6,
      genre: ['Animation', 'Action', 'Fantasy'],
      overview: 'A family is attacked by demons and only two members survive - Tanjiro and his sister Nezuko, who is turning into a demon slowly.',
      seasonsCount: 3,
      episodesCount: 55
    }
  ];

  async search(query: string): Promise<MediaItem[]> {
    const q = query.toLowerCase().trim();
    if (!q) return DramachiProvider.database;
    return DramachiProvider.database.filter(item => 
      item.title.toLowerCase().includes(q) ||
      item.genre?.some(g => g.toLowerCase().includes(q))
    );
  }

  async getTrending(): Promise<MediaItem[]> {
    return DramachiProvider.database;
  }

  async getDetails(id: string): Promise<MediaDetails | null> {
    const item = DramachiProvider.database.find(i => i.id === id);
    if (!item) return null;

    if (item.type === 'series') {
      return {
        ...item,
        cast: ['Hyun Bin', 'Son Ye-jin', 'Seo Ji-hye'],
        director: 'Lee Jeong-hyo',
        episodes: Array.from({ length: 16 }, (_, idx) => ({
          number: idx + 1,
          id: `${id}-e${idx + 1}`,
          seasonNumber: 1,
          episodeNumber: idx + 1,
          title: `Episode ${idx + 1}: Crossing Borders`,
          overview: `Tension rises as hidden secrets are uncovered.`,
          duration: '1h 15m'
        })),
        seasons: [{ number: 1, seasonNumber: 1, name: 'Season 1', episodeCount: 16, episodes: [] }]
      };
    }

    return {
      ...item,
      cast: ['Rumi Hiiragi', 'Miyu Irino', 'Mari Natsuki'],
      director: 'Hayao Miyazaki'
    };
  }

  async getStream(id: string): Promise<StreamInfo> {
    const hlsUrl = 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';
    return {
      title: 'Dramachi Ultra HLS Server',
      url: hlsUrl,
      format: 'hls',
      provider: this.name,
      headers: {
        'User-Agent': 'Mozilla/5.0 DramachiPlayer/2.0',
        'Referer': 'https://dramachi.me/'
      },
      qualities: [
        { label: 'Auto (Adaptive HLS)', url: hlsUrl, format: 'hls' },
        { label: '1080p FHD Direct', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4', format: 'mp4' }
      ]
    };
  }
}
