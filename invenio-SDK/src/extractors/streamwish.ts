import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const DOMAINS = [
  'streamwish.to',
  'streamwish.com',
  'swhoi.com',
  'wishfast.top',
  'animezd.com',
  'khadhnayad.com',
  'hglink.to',
  'embedwish.com',
];

const M3U8_REGEX = /(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/;
const MP4_REGEX = /(https?:\/\/[^"'\s]+\.mp4[^"'\s]*)/;

function unpackPackerscript(script: string): string {
  const packed = script.match(/eval\s*\(\s*function\s+p,a,c,k,,(?:[^,]+)\{[^}]*\}\s*\(([^)]+)\)/);
  if (!packed) return script;

  const args = packed[1].match(/'(.*?)'/g);
  if (!args || args.length < 4) return script;

  const p = args[0].slice(1, -1);
  const a = parseInt(args[1].slice(1, -1), 36);
  const c = parseInt(args[2].slice(1, -1), 36);
  const k = args[3].slice(1, -1).split('|');

  const charSet =
    '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

  const dict: Record<string, string> = {};
  for (let i = 0; i < c; i++) {
    const key = i.toString(36);
    let val = k[i];
    if (!val && i < a) {
      val = charSet[i];
    }
    if (val && val !== key) {
      dict[key] = val;
    }
  }

  return p.replace(/\b(\w+)\b/g, (match) => {
    const decoded = dict[match];
    return decoded || match;
  });
}

export const streamwishExtractor: HostExtractor = {
  name: 'StreamWish',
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

    const scriptMatch = html.match(/<script[^>]*>([^<]*m3u8[^<]*)<\/script>/s);
    let scriptBody = scriptMatch ? scriptMatch[1] : html;

    if (scriptBody.includes('eval(function(p,a,c')) {
      try {
        const unpacked = unpackPackerscript(scriptBody);
        if (unpacked) scriptBody = unpacked;
      } catch {
        // use raw script
      }
    }

    const m3u8Match = scriptBody.match(M3U8_REGEX) || html.match(M3U8_REGEX);
    if (m3u8Match) {
      const fileUrl = m3u8Match[1];
      return [
        {
          url: fileUrl,
          quality: 'default',
          type: 'hls',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'StreamWish',
        },
      ];
    }

    const mp4Match = scriptBody.match(MP4_REGEX) || html.match(MP4_REGEX);
    if (mp4Match) {
      const fileUrl = mp4Match[1];
      return [
        {
          url: fileUrl,
          quality: 'default',
          type: 'mp4',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'StreamWish',
        },
      ];
    }

    throw new Error('StreamWish: no m3u8 found after unpacking');
  },
};
