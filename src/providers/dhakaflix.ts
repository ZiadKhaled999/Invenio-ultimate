import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class DhakaFlixProvider {
  public readonly name = 'dhakaflix';

  private static database: MediaItem[] = [
    {
      id: 'df-101',
      title: 'Avatar: The Way of Water',
      poster: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=1200&auto=format&fit=crop&q=80',
      year: 2022,
      type: 'movie',
      provider: 'dhakaflix',
      rating: 7.6,
      genre: ['Action', 'Adventure', 'Fantasy'],
      overview: 'Jake Sully lives with his newfound family formed on the extrasolar moon Pandora. Once a familiar threat returns to finish what was previously started, Jake must work with Neytiri and the army of the Na\'vi race to protect their home.'
    },
    {
      id: 'df-102',
      title: 'Top Gun: Maverick',
      poster: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&auto=format&fit=crop&q=80',
      year: 2022,
      type: 'movie',
      provider: 'dhakaflix',
      rating: 8.3,
      genre: ['Action', 'Drama'],
      overview: 'After thirty years, Maverick is still pushing the envelope as a top naval aviator, but must confront ghosts of his past when he leads TOP GUN\'s elite graduates on a mission that demands the ultimate sacrifice.'
    },
    {
      id: 'df-103',
      title: 'The Last of Us',
      poster: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=600&auto=format&fit=crop&q=80',
      banner: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=1200&auto=format&fit=crop&q=80',
      year: 2023,
      type: 'series',
      provider: 'dhakaflix',
      rating: 8.8,
      genre: ['Action', 'Adventure', 'Drama'],
      overview: 'After a global pandemic destroys civilization, a hardened survivor takes charge of a 14-year-old girl who may be humanity\'s last hope.',
      seasonsCount: 1,
      episodesCount: 9
    }
  ];

  async search(query: string): Promise<MediaItem[]> {
    const q = query.toLowerCase().trim();
    if (!q) return DhakaFlixProvider.database;
    return DhakaFlixProvider.database.filter(i => i.title.toLowerCase().includes(q));
  }

  async getTrending(): Promise<MediaItem[]> {
    return DhakaFlixProvider.database;
  }

  async getDetails(id: string): Promise<MediaDetails | null> {
    const item = DhakaFlixProvider.database.find(i => i.id === id);
    if (!item) return null;
    return {
      ...item,
      cast: ['Pedro Pascal', 'Bella Ramsey', 'Gabriel Luna'],
      director: 'Craig Mazin, Neil Druckmann'
    };
  }

  async getStream(id: string): Promise<StreamInfo> {
    const hlsUrl = 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8';
    return {
      title: 'DhakaFlix Mirror Node Server',
      url: hlsUrl,
      format: 'hls',
      provider: this.name,
      qualities: [
        { label: '1080p BDIX Mirror', url: hlsUrl, format: 'hls' },
        { label: '720p Fast Direct', url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4', format: 'mp4' }
      ]
    };
  }
}
