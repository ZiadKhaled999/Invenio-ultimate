import type { MediaProvider } from './types.js';
import type { MediaItem, MediaDetails, StreamInfo } from '../../shared/types.js';
import {
  VIDSRC_ALTERNATIVE_HOSTS,
  VIDSRC_EMBED_DOMAINS,
} from '../../shared/embed-hosts.js';
import { TMDBProvider } from './tmdb.js';

// Configurable domains for VidSrc matching user specification.
// The domain lists live in src/shared/embed-hosts.ts and are shared with the
// player iframe allowlist — adding a host here automatically allows it in
// ScopedPlayer; removing one blocks it. Keep them in sync via that module,
// never by editing a second copy.
export const VIDSRC_CONFIG = {
  vidsrc_domains: {
    embed: [...VIDSRC_EMBED_DOMAINS],
    rcp: process.env.VIDSRC_RCP_DOMAIN || "cloudnestra.com",
    m3u8_placeholder_resolution: {
      pattern: "{v1} - {v5}",
      resolves_to: "cloudnestra.com"
    },
    alternative_providers: [...VIDSRC_ALTERNATIVE_HOSTS]
  },
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
};

export interface ScrapeResult {
  hlsUrl: string | null;
  subtitles: { label: string; url: string }[];
  sources: { title: string; url: string; quality?: string; headers?: Record<string, string> }[];
}

/**
 * Builds real streaming options for TMDB ID media (VidSrc + alternative embeds)
 * without hardcoding fake test videos like Big Buck Bunny.
 */
export function buildVidSrcStreamList(
  tmdbId: string,
  type: 'movie' | 'tv' | 'series',
  season?: string | number,
  episode?: string | number,
  extractedHlsUrl?: string | null,
  providerName = 'vidsrc'
): StreamInfo[] {
  const cleanId = tmdbId.replace(/^tmdb-(movie|tv)-/, '').replace(/^tmdb-/, '').replace(/^vidsrc-/, '');
  const isTv = type === 'tv' || type === 'series';
  const s = season || 1;
  const ep = episode || 1;

  const streams: StreamInfo[] = [];

  // 1. Direct HLS Stream extracted via 5-step Cloudnestra extraction chain
  if (extractedHlsUrl) {
    streams.push({
      title: 'VidSrc Fast Direct Stream (HLS)',
      url: extractedHlsUrl,
      quality: '1080p Full HD',
      type: 'hls',
      format: 'hls',
      provider: providerName,
      headers: {
        Referer: 'https://cloudnestra.com/',
        'User-Agent': VIDSRC_CONFIG.userAgent
      }
    });
  }

  const path = !isTv ? `movie/${cleanId}` : `tv/${cleanId}/${s}/${ep}`;

  // 2. Real VidSrc Official Embed Players from Configuration
  streams.push({
    title: 'VidSrc Official Embed Player',
    url: `https://vidsrc-embed.ru/embed/${path}`,
    quality: '1080p Full HD (Official Embed)',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  streams.push({
    title: 'VidSrc ME Player',
    url: `https://vidsrcme.ru/embed/${path}`,
    quality: '1080p HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // 3. User Specified Fallback Providers
  // A. VidFast
  streams.push({
    title: 'VidFast Mirror',
    url: !isTv ? `https://vidfast.pro/movie/${cleanId}` : `https://vidfast.pro/tv/${cleanId}/${s}/${ep}`,
    quality: '1080p Full HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // B. VidLink
  streams.push({
    title: 'VidLink Pro Mirror',
    url: !isTv ? `https://vidlink.pro/movie/${cleanId}` : `https://vidlink.pro/tv/${cleanId}/${s}/${ep}`,
    quality: '1080p Auto HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // C. 2Embed (2embed-skin / 2embed.skin)
  streams.push({
    title: '2Embed Mirror',
    url: !isTv ? `https://2embed.skin/embed/movie?tmdb=${cleanId}` : `https://2embed.skin/embed/tv?tmdb=${cleanId}&s=${s}&e=${ep}`,
    quality: '720p HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // D. AutoEmbed
  streams.push({
    title: 'AutoEmbed Mirror',
    url: !isTv ? `https://autoembed.co/movie/tmdb/${cleanId}` : `https://autoembed.co/tv/tmdb/${cleanId}-${s}-${ep}`,
    quality: '1080p Auto HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // E. MoviesAPI
  streams.push({
    title: 'MoviesAPI Mirror',
    url: !isTv ? `https://moviesapi.to/movie/${cleanId}` : `https://moviesapi.to/tv/${cleanId}/${s}/${ep}`,
    quality: '1080p HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // F. MultiEmbed
  streams.push({
    title: 'MultiEmbed Mirror',
    url: !isTv 
      ? `https://multiembed.mov/directstream.php?video_id=${cleanId}&tmdb=1` 
      : `https://multiembed.mov/directstream.php?video_id=${cleanId}&tmdb=1&s=${s}&e=${ep}`,
    quality: '1080p HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  // G. 111Movies
  streams.push({
    title: '111Movies Mirror',
    url: !isTv ? `https://111movies.com/movie/${cleanId}` : `https://111movies.com/tv/${cleanId}/${s}/${ep}`,
    quality: '1080p HD',
    type: 'iframe',
    format: 'iframe',
    provider: providerName
  });

  return streams;
}

/**
 * Extraction chain for VidSrc TMDB-based streaming:
 * 1. Fetch embed page from embed domain list
 * 2. Extract RCP iframe URL from cloudnestra.com (or relative /rcp/ path)
 * 3. Fetch RCP page & extract prorcp hash
 * 4. Fetch M3U8 URL from prorcp endpoint
 * 5. Resolve {v1}-{v5} placeholders to resolves_to domain (cloudnestra.com)
 */
export async function scrapeVidsrc(
  tmdbId: string,
  type: 'movie' | 'tv' | 'series' = 'movie',
  season?: string | number,
  episode?: string | number
): Promise<ScrapeResult> {
  const cleanId = tmdbId.replace(/^tmdb-(movie|tv)-/, '').replace(/^tmdb-/, '').replace(/^vidsrc-/, '');
  const isTv = type === 'tv' || type === 'series';
  const activeSeason = season ? String(season) : '1';
  const activeEpisode = episode ? String(episode) : '1';

  const embedHosts = VIDSRC_CONFIG.vidsrc_domains.embed.map(d =>
    d.startsWith('http://') || d.startsWith('https://') ? d : `https://${d}`
  );
  const rcpHostDefault = VIDSRC_CONFIG.vidsrc_domains.rcp.startsWith('http')
    ? VIDSRC_CONFIG.vidsrc_domains.rcp
    : `https://${VIDSRC_CONFIG.vidsrc_domains.rcp}`;
  const resolveTarget = VIDSRC_CONFIG.vidsrc_domains.m3u8_placeholder_resolution.resolves_to;

  for (const embedBase of embedHosts) {
    try {
      // Step 1: embed page
      const embedUrl = !isTv
        ? `${embedBase}/embed/movie/${cleanId}`
        : `${embedBase}/embed/tv/${cleanId}/${activeSeason}/${activeEpisode}`;

      const embedRes = await fetch(embedUrl, {
        headers: {
          'User-Agent': VIDSRC_CONFIG.userAgent,
          'Referer': embedBase
        }
      });

      if (!embedRes.ok) continue;
      const embedHtml = await embedRes.text();

      // Step 2: extract RCP iframe URL
      let rcpUrl: string | null = null;
      const rcpMatch = embedHtml.match(/src="((?:https?:)?\/\/[^"]*?\/(?:rcp|embed)\/[^"]+)"/i)
        || embedHtml.match(/src="(\/rcp\/[^"]+)"/i)
        || embedHtml.match(/id="player_iframe"\s+src="([^"]+)"/i)
        || embedHtml.match(/iframe\s+src="([^"]+)"/i);

      if (rcpMatch && rcpMatch[1]) {
        rcpUrl = rcpMatch[1];
        if (rcpUrl.startsWith('//')) {
          rcpUrl = `https:${rcpUrl}`;
        } else if (rcpUrl.startsWith('/')) {
          rcpUrl = `${embedBase}${rcpUrl}`;
        }
      }

      if (!rcpUrl) {
        const cloudnestraMatch = embedHtml.match(new RegExp(`(https?:\\/\\/[^"'\\s]*${resolveTarget.replace('.', '\\.')}\\/[^"'\\s]+)`, 'i'));
        if (cloudnestraMatch) {
          rcpUrl = cloudnestraMatch[1];
        }
      }

      if (!rcpUrl) continue;

      // Step 3: fetch RCP page, extract prorcp hash
      const rcpRes = await fetch(rcpUrl, {
        headers: {
          'User-Agent': VIDSRC_CONFIG.userAgent,
          'Referer': embedUrl
        }
      });

      if (!rcpRes.ok) continue;
      const rcpHtml = await rcpRes.text();

      const prorcpMatch = rcpHtml.match(/\/prorcp\/([a-zA-Z0-9_\-]+)/i)
        || rcpHtml.match(/prorcp\/([a-zA-Z0-9_\-]+)/i)
        || rcpHtml.match(/src:\s*['"]\/prorcp\/([^'"]+)['"]/i);

      if (!prorcpMatch || !prorcpMatch[1]) {
        const directM3u8Match = rcpHtml.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
        if (directM3u8Match) {
          const m3u8Url = directM3u8Match[1].replace(/\{v[1-5]\}/g, resolveTarget);
          const rcpHost = new URL(rcpUrl).origin;
          return {
            hlsUrl: m3u8Url,
            subtitles: [],
            sources: [
              {
                title: 'VidSrc Direct HD Stream',
                url: m3u8Url,
                quality: '1080p Auto HD',
                headers: {
                  Referer: rcpHost,
                  'User-Agent': VIDSRC_CONFIG.userAgent
                }
              }
            ]
          };
        }
        continue;
      }

      const hash = prorcpMatch[1];
      const rcpHost = new URL(rcpUrl).origin || rcpHostDefault;

      // Step 4: fetch m3u8 from prorcp endpoint
      const prorcpUrl = `${rcpHost}/prorcp/${hash}`;
      const m3u8Res = await fetch(prorcpUrl, {
        headers: {
          'User-Agent': VIDSRC_CONFIG.userAgent,
          'Referer': rcpUrl
        }
      });

      if (!m3u8Res.ok) continue;
      const m3u8Text = await m3u8Res.text();

      // Step 5: resolve {v1}-{v5} placeholders
      const resolved = m3u8Text.replace(/\{v[1-5]\}/g, resolveTarget);

      let finalHlsUrl: string | null = null;
      if (resolved.includes('#EXTM3U') || resolved.includes('#EXT-X-STREAM-INF') || resolved.includes('#EXTINF')) {
        finalHlsUrl = prorcpUrl;
      } else {
        try {
          const json = JSON.parse(resolved);
          if (json.file) finalHlsUrl = json.file.replace(/\{v[1-5]\}/g, resolveTarget);
          else if (json.url) finalHlsUrl = json.url.replace(/\{v[1-5]\}/g, resolveTarget);
        } catch (e) {
          const m3u8InText = resolved.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i);
          if (m3u8InText) {
            finalHlsUrl = m3u8InText[1];
          } else {
            finalHlsUrl = prorcpUrl;
          }
        }
      }

      if (finalHlsUrl) {
        return {
          hlsUrl: finalHlsUrl,
          subtitles: [],
          sources: [
            {
              title: `VidSrc Fast HD (${resolveTarget})`,
              url: finalHlsUrl,
              quality: '1080p Full HD',
              headers: {
                Referer: rcpHost,
                'User-Agent': VIDSRC_CONFIG.userAgent
              }
            }
          ]
        };
      }
    } catch (err: any) {
      console.warn(`VidSrc scrape failed on ${embedBase}:`, err?.message || err);
    }
  }

  return {
    hlsUrl: null,
    subtitles: [],
    sources: []
  };
}

/**
 * VidSrc Provider implementing MediaProvider interface.
 */
export class VidSrcProvider implements MediaProvider {
  public readonly name = 'vidsrc';
  public readonly displayName = 'VidSrc (TMDB Scraper)';
  public readonly enabled = true;

  private tmdb = new TMDBProvider();

  async search(query: string, page = 1, type = 'all'): Promise<MediaItem[]> {
    const items = await this.tmdb.search(query, page, type);
    return items.map((item) => ({
      ...item,
      provider: this.name,
      id: item.id.startsWith('vidsrc-') ? item.id : `vidsrc-${item.id}`
    }));
  }

  async details(id: string, season?: number): Promise<MediaDetails> {
    const rawId = id.replace(/^vidsrc-/, '');
    const details = await this.tmdb.details(rawId, season);
    return {
      ...details,
      provider: this.name,
      id
    };
  }

  async streams(id: string, season?: number, episode?: number): Promise<StreamInfo[]> {
    const cleanId = id.replace(/^vidsrc-/, '').replace(/^tmdb-(movie|tv)-/, '').replace(/^tmdb-/, '');
    const isTv = id.includes('-tv-') || Boolean(season || episode);

    let extractedHlsUrl: string | null = null;
    try {
      const scraped = await scrapeVidsrc(cleanId, isTv ? 'tv' : 'movie', season, episode);
      if (scraped.hlsUrl) {
        extractedHlsUrl = scraped.hlsUrl;
      }
    } catch (err) {
      console.warn('VidSrc extraction error:', err);
    }

    return buildVidSrcStreamList(cleanId, isTv ? 'tv' : 'movie', season, episode, extractedHlsUrl, this.name);
  }
}
