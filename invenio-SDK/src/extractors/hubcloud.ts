import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DOMAINS = ['hubcloud', 'hubdrive', 'hubcdn'];

export const hubcloudExtractor: HostExtractor = {
  name: 'HubCloud',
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

    // HubCloud serves a redirect page with a "Download" button that
    // points at the final file. Find the download href.
    const dlMatch = html.match(/href="([^"]+)"[^>]*>(?:\s*<[^>]*>)*\s*(?:Download|Get Link)/i);
    if (dlMatch) {
      const target = dlMatch[1];
      const follow = await axios.get<string>(target, {
        headers: { 'User-Agent': UA, Referer: url },
        timeout: 15000,
        maxRedirects: 0,
        validateStatus: () => true,
        responseType: 'text',
      });
      const finalUrl = (follow.headers?.['location'] as string | undefined) ?? target;
      return [
        {
          url: finalUrl,
          quality: 'default',
          type: finalUrl.includes('.m3u8') ? 'hls' : 'mp4',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'HubCloud',
        },
      ];
    }

    // Fallback: direct link
    const direct = html.match(/(https?:\/\/[^"'\s]+\.(?:mkv|mp4|m3u8)[^"'\s]*)/);
    if (direct) {
      return [
        {
          url: direct[1],
          quality: 'default',
          type: direct[1].includes('.m3u8') ? 'hls' : 'mp4',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'HubCloud',
        },
      ];
    }

    throw new Error('HubCloud: no download link found');
  },
};
