import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DOMAINS = ['gdflix', 'gdlink', 'gdriveplayer', 'gdtot'];

export const gdflixExtractor: HostExtractor = {
  name: 'GDFlix',
  domains: DOMAINS,
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return DOMAINS.some((d) => lower.includes(d));
  },
  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    const res = await axios.get<string>(url, {
      headers: { 'User-Agent': UA, Referer: referer ?? url },
      timeout: 15000,
      responseType: 'text',
    });
    const html = typeof res.data === 'string' ? res.data : String(res.data);

    // GDFlix usually redirects to a hub page with a direct link. Look for
    // the redirect target or a direct .mkv/.mp4/.m3u8 href.
    const redirectMatch = html.match(/<meta\s+http-equiv="refresh"\s+content="\d+;\s*url=([^"]+)"/i);
    if (redirectMatch) {
      const target = redirectMatch[1];
      if (target.match(/\.(mkv|mp4|m3u8)/i)) {
        return [
          {
            url: target,
            quality: 'default',
            type: target.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: url },
            subtitles: [],
            provider: 'GDFlix',
          },
        ];
      }
    }

    // Fallback: find any large-file direct link in the HTML
    const direct = html.match(/(https?:\/\/[^"'\s]+\.(?:mkv|mp4|m3u8)[^"'\s]*)/);
    if (direct) {
      return [
        {
          url: direct[1],
          quality: 'default',
          type: direct[1].includes('.m3u8') ? 'hls' : 'mp4',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'GDFlix',
        },
      ];
    }

    throw new Error('GDFlix: no direct link found');
  },
};
