import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const DOMAINS = [
  'voe.sx',
  'voeunblock.com',
  'voeunblock1.com',
  'voeunblock2.com',
  'voeunbl0ck.com',
  'voeunblck.com',
  'voeunblk.com',
  'maxfinishseveral.com',
];

function tryBase64Decode(s: string): string | null {
  try {
    return Buffer.from(s, 'base64').toString('utf-8');
  } catch {
    return null;
  }
}

function extractMediaUrl(text: string): string | null {
  const m = text.match(/(https?:\/\/[^"'\s\\]+\.(?:m3u8|mp4)[^"'\s\\]*)/);
  return m ? m[1] : null;
}

export const voeExtractor: HostExtractor = {
  name: 'Voe',
  domains: DOMAINS,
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
      maxRedirects: 5,
      validateStatus: (s) => s < 400,
      timeout: 15000,
      responseType: 'text',
    });
    const html = typeof res.data === 'string' ? res.data : String(res.data);

    const secretMatch = html.match(/let\s+[a-f0-9]+\s*=\s*'([^']+)'/);
    if (secretMatch) {
      const encoded = secretMatch[1];
      try {
        const decoded = Buffer.from(encoded, 'base64').toString('utf-8');
        const reversed = decoded.split('').reverse().join('');
        const jsonMatch = reversed.match(/'([^']+)'b/);
        if (jsonMatch) {
          const jsonStr = jsonMatch[1].replace(/\\/g, '');
          const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
          const fileUrl = (parsed.file || parsed.source || parsed.url) as string | undefined;
          if (fileUrl) {
            return [
              {
                url: fileUrl,
                quality: (parsed.label as string) || 'default',
                type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
                headers: { 'User-Agent': UA, Referer: url },
                subtitles: [],
                provider: 'Voe',
              },
            ];
          }
        }
      } catch {
        // fall through to fallback methods
      }
    }

    const sourceMatch = html.match(/"source"\s*:\s*"([^"]+)"/);
    if (sourceMatch) {
      const encoded = sourceMatch[1];

      const plain = tryBase64Decode(encoded);
      if (plain && plain.startsWith('http')) {
        const fileUrl = plain;
        return [
          {
            url: fileUrl,
            quality: 'default',
            type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: url },
            subtitles: [],
            provider: 'Voe',
          },
        ];
      }

      const reversed = encoded.split('').reverse().join('');
      const unreversed = tryBase64Decode(reversed);
      if (unreversed && unreversed.startsWith('http')) {
        const fileUrl = unreversed;
        return [
          {
            url: fileUrl,
            quality: 'default',
            type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: url },
            subtitles: [],
            provider: 'Voe',
          },
        ];
      }

      for (const decoded of [plain, unreversed]) {
        if (decoded && (decoded.includes('.m3u8') || decoded.includes('.mp4'))) {
          const fileUrl = extractMediaUrl(decoded);
          if (fileUrl) {
            return [
              {
                url: fileUrl,
                quality: 'default',
                type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
                headers: { 'User-Agent': UA, Referer: url },
                subtitles: [],
                provider: 'Voe',
              },
            ];
          }
        }
      }
    }

    const direct = extractMediaUrl(html);
    if (direct) {
      return [
        {
          url: direct,
          quality: 'default',
          type: direct.includes('.m3u8') ? 'hls' : 'mp4',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'Voe',
        },
      ];
    }

    throw new Error('Voe: no source found');
  },
};
