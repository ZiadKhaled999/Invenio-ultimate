import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export const streamtapeExtractor: HostExtractor = {
  name: 'Streamtape',
  domains: ['streamtape.com', 'streamtape.to', 'strtape.cloud', 'streamta.pe'],

  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return this.domains.some((d) => lower.includes(d));
  },

  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    const pageRes = await axios.get<string>(url, {
      headers: {
        'User-Agent': UA,
        Referer: referer ?? url,
      },
      timeout: 10000,
      responseType: 'text',
    });
    const pageText = pageRes.data ?? '';

    // Resolve simple JS string concatenation: "..." + "..." -> single string
    const resolved = pageText.replace(/"\s*\+\s*"/g, '');

    let videoUrl: string | null = null;

    // 1) Look inside innerHTML assignments (robotlink pattern)
    const innerHtmlMatches = resolved.matchAll(/innerHTML\s*=\s*"([^"]+)"[^>]*>\s*(?:<\/div>)?/g);
    for (const m of innerHtmlMatches) {
      const candidate = m[1].match(/(?:https?:)?\/\/[^"']*get_video[^"']*/);
      if (candidate) {
        videoUrl = candidate[0];
        break;
      }
    }

    // 2) Fallback: any get_video URL on the page
    if (!videoUrl) {
      const fallback = resolved.match(/(?:https?:)?\/\/[^"']*get_video[^"']*/);
      if (fallback) {
        videoUrl = fallback[0];
      }
    }

    if (!videoUrl) {
      throw new Error('Streamtape: no video link found');
    }

    if (videoUrl.startsWith('//')) {
      videoUrl = `https:${videoUrl}`;
    }

    // Request the get_video URL without following redirects to capture location
    const videoRes = await axios.get(videoUrl, {
      headers: {
        'User-Agent': UA,
        Referer: url,
      },
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: () => true,
    });

    const location = (videoRes.headers?.['location'] as string | undefined) ?? null;
    const finalUrl = location ?? videoUrl;

    return [
      {
        url: finalUrl,
        quality: 'default',
        type: finalUrl.includes('.m3u8') ? 'hls' : 'mp4',
        headers: {
          'User-Agent': UA,
          Referer: url,
        },
        subtitles: [],
        provider: 'Streamtape',
      },
    ];
  },
};
