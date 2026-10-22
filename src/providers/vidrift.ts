import { TMDBProvider } from './tmdb.js';
import { MediaItem, MediaDetails, StreamInfo } from '../shared/types.js';

export class VidriftProvider {
  private tmdb = new TMDBProvider();

  async search(query: string): Promise<MediaItem[]> {
    const results = await this.tmdb.search(query);
    return results.map(item => ({
      ...item,
      provider: 'vidrift',
      id: item.id.startsWith('vidrift-') ? item.id : `vidrift-${item.id}`
    }));
  }

  async getTrending(): Promise<MediaItem[]> {
    const items = await this.tmdb.getTrending();
    return items.map(item => ({
      ...item,
      provider: 'vidrift',
      id: item.id.startsWith('vidrift-') ? item.id : `vidrift-${item.id}`
    }));
  }

  async getDetails(id: string): Promise<MediaDetails | null> {
    const rawId = id.replace(/^vidrift-/, '');
    const details = await this.tmdb.getDetails(rawId);
    if (!details) return null;
    return {
      ...details,
      provider: 'vidrift',
      id
    };
  }

  async getStream(id: string): Promise<StreamInfo> {
    const rawId = id.replace(/^vidrift-/, '').replace(/^tmdb-(movie|tv)-/, '').replace(/^tmdb-/, '');
    const isTv = id.includes('-tv-');
    
    let embedUrl = '';
    if (isTv) {
      embedUrl = `https://embed.vidrift.net/embed/tv/${rawId}/1/1`;
    } else {
      embedUrl = `https://embed.vidrift.net/embed/movie/${rawId}`;
    }

    return {
      title: 'Vidrift Official Embed',
      url: embedUrl,
      type: 'iframe',
      format: 'iframe',
      provider: 'vidrift'
    };
  }
}
