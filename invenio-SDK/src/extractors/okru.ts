import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DOMAINS = ['ok.ru', 'odnoklassniki.ru'];

export const okruExtractor: HostExtractor = {
  name: 'OkRu',
  domains: DOMAINS,
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return DOMAINS.some((d) => lower.includes(d));
  },
  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    // OkRu: fetch embed page, extract metadata JSON, parse the videos array
    const res = await axios.get<string>(url, {
      headers: { 'User-Agent': UA, Referer: referer ?? url },
      timeout: 15000,
      responseType: 'text',
    });
    const html = typeof res.data === 'string' ? res.data : String(res.data);

    // Metadata lives in a JSON blob inside the page
    const metaMatch = html.match(/data-module="OKVideo"\s+data-options="([^"]+)"/);
    if (metaMatch) {
      const decoded = metaMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
      try {
        const meta = JSON.parse(decoded);
        const videos = meta?.flashVars?.metadata ? JSON.parse(meta.flashVars.metadata) : meta?.flashVars;
        const list = videos?.videos || [];
        if (list.length > 0) {
          return list.map((v: any): StreamResult => ({
            url: v.url,
            quality: v.name || 'default',
            type: v.url.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: url },
            subtitles: [],
            provider: 'OkRu',
          }));
        }
      } catch {
        /* fall through */
      }
    }

    // Fallback: regex for m3u8/mp4
    const matches = [...html.matchAll(/(https?:\/\/[^"'\s\\]+\.(?:m3u8|mp4)[^"'\s\\]*)/g)];
    if (matches.length > 0) {
      return matches.map((m): StreamResult => ({
        url: m[1],
        quality: 'default',
        type: m[1].includes('.m3u8') ? 'hls' : 'mp4',
        headers: { 'User-Agent': UA, Referer: url },
        subtitles: [],
        provider: 'OkRu',
      }));
    }

    throw new Error('OkRu: no stream found');
  },
};
