import { TMDBProvider } from './tmdb.js';
import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class VidSrcProvider {
  private tmdb = new TMDBProvider();

  async search(query: string): Promise<MediaItem[]> {
    const results = await this.tmdb.search(query);
    return results.map(item => ({
      ...item,
      provider: 'vidsrc',
      id: item.id.startsWith('vidsrc-') ? item.id : `vidsrc-${item.id}`
    }));
  }

  async getTrending(): Promise<MediaItem[]> {
    const items = await this.tmdb.getTrending();
    return items.map(item => ({
      ...item,
      provider: 'vidsrc',
      id: item.id.startsWith('vidsrc-') ? item.id : `vidsrc-${item.id}`
    }));
  }

  async getDetails(id: string): Promise<MediaDetails | null> {
    const rawId = id.replace(/^vidsrc-/, '');
    const details = await this.tmdb.getDetails(rawId);
    if (!details) return null;
    return {
      ...details,
      provider: 'vidsrc',
      id
    };
  }

  async getStream(id: string): Promise<StreamInfo> {
    const rawId = id.replace(/^vidsrc-/, '').replace(/^tmdb-(movie|tv)-/, '').replace(/^tmdb-/, '');
    const isTv = id.includes('-tv-');
    const res = await fetch(`/api/streams/vidsrc/${rawId}`);
    if (res.ok) {
      const data = await res.json() as { streams?: any[] };
      if (data.streams && data.streams.length > 0) {
        return data.streams[0];
      }
    }
    return {
      title: 'VidSrc Official Embed',
      url: !isTv ? `https://vidsrc-embed.ru/embed/movie/${rawId}` : `https://vidsrc-embed.ru/embed/tv/${rawId}/1/1`,
      type: 'iframe',
      format: 'iframe',
      provider: 'vidsrc'
    };
  }
}
