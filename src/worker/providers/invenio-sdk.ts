import type { MediaProvider } from './types.js';
import type { MediaItem, MediaDetails, StreamInfo, StreamHint, MaturityAudience } from '../../shared/types.js';
import {
  getInvenioSdk,
  resolveProviderItemStreams,
  resolveStreamsByQuery,
  searchSdkCatalog,
  resolveSdkProviderId,
} from '../lib/invenio-aggregator.js';
import { NotFoundError } from '../lib/errors.js';

function toBase64UrlSafe(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64UrlSafe(b64u: string): string {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function encodeSdkId(providerId: string, url: string): string {
  return `sdk~${providerId}~${toBase64UrlSafe(url)}`;
}

function decodeSdkId(id: string): { providerId: string; url: string } | null {
  if (!id.startsWith('sdk~')) return null;
  const firstSep = id.indexOf('~', 4);
  if (firstSep === -1) return null;
  const providerId = id.slice(4, firstSep);
  const encodedUrl = id.slice(firstSep + 1);
  if (!providerId || !encodedUrl) return null;
  try {
    return { providerId, url: fromBase64UrlSafe(encodedUrl) };
  } catch {
    return null;
  }
}

function mapSdkType(rawType?: string): 'movie' | 'series' {
  const t = (rawType || '').toLowerCase();
  if (t === 'tvseries' || t === 'series' || t === 'anime' || t === 'asiandrama') {
    return 'series';
  }
  return 'movie';
}

/**
 * Direct Invenio SDK provider exposing all 131+ CloudStream providers via
 * search, details, and direct stream extraction without third-party iframe aggregators.
 */
export class InvenioSdkProvider implements MediaProvider {
  public readonly name = 'invenio';
  public readonly displayName = 'Invenio SDK (Direct Multi-Source)';
  public readonly enabled = true;

  async search(
    query: string,
    page = 1,
    type = 'all',
    _audience: MaturityAudience = 'mature',
    languages: string[] = []
  ): Promise<MediaItem[]> {
    const q = query.trim();
    if (!q) return [];

    const sdkType = type === 'movie' ? 'Movie' : type === 'series' ? 'TvSeries' : undefined;
    const results = await searchSdkCatalog({
      query: q,
      type: sdkType,
      language: languages.length === 1 && languages[0] ? languages[0] : undefined,
      page,
    });

    return results.slice(0, 40).map((r) => ({
      id: encodeSdkId(resolveSdkProviderId(r.provider), r.url),
      provider: this.name,
      title: r.name,
      poster: r.poster,
      year: r.year,
      type: mapSdkType(r.type),
      genre: r.providerName ? [r.providerName, r.language || 'Multi'] : undefined,
      originalLanguage: r.language,
    }));
  }

  async details(id: string): Promise<MediaDetails> {
    const decoded = decodeSdkId(id);
    if (!decoded) {
      throw new NotFoundError(`Invalid Invenio SDK ID: ${id}`);
    }

    const sdk = getInvenioSdk();
    const resolvedProviderId = resolveSdkProviderId(decoded.providerId);
    const loaded = await sdk.getDetails({
      provider: resolvedProviderId,
      url: decoded.url,
    });

    const mappedType = mapSdkType(loaded.type);
    const episodes = Array.isArray(loaded.episodes)
      ? loaded.episodes.map((ep, idx) => ({
          number: ep.episode || idx + 1,
          episodeNumber: ep.episode || idx + 1,
          seasonNumber: ep.season || 1,
          title: ep.name || `Episode ${ep.episode || idx + 1}`,
          id: `${id}~ep~${ep.season || 1}~${ep.episode || idx + 1}`,
        }))
      : undefined;

    const seasonNumbers = episodes
      ? Array.from(new Set(episodes.map((e) => e.seasonNumber || 1))).sort((a, b) => a - b)
      : [];

    return {
      id,
      provider: this.name,
      title: loaded.title,
      poster: loaded.poster,
      overview: loaded.description,
      description: loaded.description,
      year: loaded.year,
      type: mappedType,
      episodes,
      seasonsCount: seasonNumbers.length > 0 ? Math.max(...seasonNumbers) : undefined,
      episodesCount: episodes?.length,
      seasons:
        seasonNumbers.length > 0 && episodes
          ? seasonNumbers.map((sNum) => ({
              number: sNum,
              seasonNumber: sNum,
              episodes: episodes.filter((e) => (e.seasonNumber || 1) === sNum),
            }))
          : undefined,
    };
  }

  async streams(id: string, season?: number, episode?: number, hint?: StreamHint): Promise<StreamInfo[]> {
    const decoded = decodeSdkId(id);
    if (decoded) {
      try {
        const direct = await resolveProviderItemStreams(resolveSdkProviderId(decoded.providerId), decoded.url, season, episode);
        if (direct.length > 0) return direct;
      } catch (err) {
        console.warn(`Direct SDK stream resolution failed for ${decoded.providerId}:`, err);
      }
    }

    if (hint?.title) {
      return resolveStreamsByQuery({
        ...hint,
        season,
        episode,
      });
    }

    return [];
  }
}
