import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const DOMAINS = [
  'vidhidepro.com',
  'vidhide.com',
  'vidhidevip.com',
  'hidevids.net',
  'vidhidefull.com',
];

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export const vidhideExtractor: HostExtractor = {
  name: 'Vidhide',
  domains: [...DOMAINS],
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return DOMAINS.some((d) => lower.includes(d));
  },
  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    const res = await axios.get<string>(url, {
      headers: {
        'User-Agent': UA,
        Referer: referer ?? url,
      },
      timeout: 10000,
      responseType: 'text',
    });
    const html = typeof res.data === 'string' ? res.data : String(res.data);

    const found: Array<{ fileUrl: string; quality: string }> = [];
    const seen = new Set<string>();

    const fileRe = /file\s*:\s*"([^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = fileRe.exec(html)) !== null) {
      const fileUrl = m[1];
      if (!fileUrl.startsWith('http://') && !fileUrl.startsWith('https://')) {
        continue;
      }
      if (seen.has(fileUrl)) {
        continue;
      }
      seen.add(fileUrl);
      const window = html.slice(m.index, m.index + 400);
      const labelMatch = /label\s*:\s*"(\d{3,4}p)"/.exec(window);
      found.push({ fileUrl, quality: labelMatch ? labelMatch[1] : 'default' });
    }

    const candidates = found;

    if (candidates.length === 0) {
      const fallbackRe = /(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/g;
      let f: RegExpExecArray | null;
      while ((f = fallbackRe.exec(html)) !== null) {
        const fileUrl = f[1];
        if (seen.has(fileUrl)) {
          continue;
        }
        seen.add(fileUrl);
        candidates.push({ fileUrl, quality: 'default' });
      }
    }

    if (candidates.length === 0) {
      throw new Error('Vidhide: no file source found');
    }

    return candidates.map(({ fileUrl, quality }): StreamResult => ({
      url: fileUrl,
      quality,
      type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
      headers: {
        'User-Agent': UA,
        Referer: url,
      },
      subtitles: [],
      provider: 'Vidhide',
    }));
  },
};
