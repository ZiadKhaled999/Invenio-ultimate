import type { StreamInfo, MediaItem, MediaDetails } from '../../shared/types.js';
import type { MediaProvider } from './types.js';
import type { MaturityAudience } from '../../shared/types.js';

export const VIDRIFT_CONFIG = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
};

export function buildVidriftStreamList(
  tmdbId: string,
  type: 'movie' | 'tv' | 'series',
  season?: string | number,
  episode?: string | number,
  anilistId?: string | number
): StreamInfo[] {
  const cleanId = tmdbId.replace(/^tmdb-(movie|tv)-/, '').replace(/^tmdb-/, '').replace(/^vidsrc-/, '');
  const isTv = type === 'tv' || type === 'series';
  const s = season || 1;
  const ep = episode || 1;

  const streams: StreamInfo[] = [];

  let embedUrl = '';
  if (anilistId) {
    embedUrl = `https://embed.vidrift.net/embed/anilist/${anilistId}/${ep}`;
  } else if (isTv) {
    embedUrl = `https://embed.vidrift.net/embed/tv/${cleanId}/${s}/${ep}`;
  } else {
    embedUrl = `https://embed.vidrift.net/embed/movie/${cleanId}`;
  }
  
  const brandLogo = encodeURIComponent('https://i.postimg.cc/vH9wxzw8/invenio-logo-CV1SI3oe.png');
  const finalUrl = `${embedUrl}?title=Invenio&brand=Invenio&brandLogo=${brandLogo}&showTitle=1&exit=1`;

  streams.push({
    title: 'Vidrift Official Embed Player',
    url: finalUrl,
    quality: '1080p Full HD',
    type: 'iframe',
    format: 'iframe',
    provider: 'vidrift'
  });

  return streams;
}

export class VidriftProvider implements MediaProvider {
  public readonly name = 'vidrift';
  public readonly displayName = 'Vidrift';
  public readonly enabled = true;

  async search(query: string, page?: number, type?: string, audience?: MaturityAudience, languages?: string[], countryIso?: string): Promise<MediaItem[]> {
    return [];
  }

  async details(id: string, season?: number): Promise<MediaDetails> {
    throw new Error('Not implemented');
  }

  async streams(id: string, season?: number, episode?: number): Promise<StreamInfo[]> {
    return buildVidriftStreamList(id, 'tv', season, episode);
  }

  async getStream(id: string): Promise<StreamInfo> {
    const streams = await this.streams(id);
    return streams[0];
  }
}
