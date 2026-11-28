import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const DOMAINS = [
  'dood.watch',
  'doodstream.com',
  'dood.to',
  'doods.pro',
  'dood.li',
  'dood.pm',
  'd000d.com',
  'ds2play.com',
  'playmogo.com',
];

function randomToken(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

export const doodstreamExtractor: HostExtractor = {
  name: 'Doodstream',
  domains: DOMAINS,
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return DOMAINS.some((d) => lower.includes(d));
  },
  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    const host = new URL(url).host;
    const pageRes = await axios.get<string>(url, {
      headers: {
        'User-Agent': UA,
        Referer: referer ?? url,
      },
      timeout: 10000,
      responseType: 'text',
    });
    const html = typeof pageRes.data === 'string' ? pageRes.data : String(pageRes.data);

    let md5Path: string | null = null;
    const primary = /\$\.get\(\s*'(\/pass_md5\/[^']+)'/.exec(html);
    if (primary) {
      md5Path = primary[1];
    } else {
      const fallback = /\/pass_md5\/[^'"\s]+/.exec(html);
      if (fallback) {
        md5Path = fallback[0];
      }
    }

    if (!md5Path) {
      throw new Error('Doodstream: no pass_md5 path found');
    }

    const md5Url = 'https://' + host + md5Path;
    const md5Res = await axios.get<string>(md5Url, {
      headers: {
        'User-Agent': UA,
        Referer: url,
      },
      timeout: 10000,
      responseType: 'text',
    });
    const suffix = String(md5Res.data).trim();

    let base: string;
    if (suffix.startsWith('http')) {
      base = suffix;
    } else {
      base = 'https://' + host + suffix;
    }

    const separator = base.includes('?') ? '&' : '?';
    const finalUrl = `${base}${separator}token=${randomToken(10)}&expiry=${Date.now()}`;

    return [
      {
        url: finalUrl,
        quality: 'default',
        type: 'mp4',
        headers: {
          'User-Agent': UA,
          Referer: url,
        },
        subtitles: [],
        provider: 'Doodstream',
      },
    ];
  },
};
