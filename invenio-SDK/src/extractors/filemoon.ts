import axios from 'axios';
import * as crypto from 'node:crypto';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const DOMAINS = [
  'filemoon.sx',
  'filemoon.to',
  'filemoon.in',
  'filemoon.nl',
  'moonmov.pro',
  'byse.sx',
  'byse.',
  'bysefrontend',
];

export const filemoonExtractor: HostExtractor = {
  name: 'Filemoon',
  domains: DOMAINS,
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return DOMAINS.some((d) => lower.includes(d));
  },
  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    const host = new URL(url).host;

    const pageRes = await axios.get<string>(url, {
      headers: { 'User-Agent': UA, Referer: referer ?? url },
      timeout: 15000,
      responseType: 'text',
    });
    const html = typeof pageRes.data === 'string' ? pageRes.data : String(pageRes.data);

    const apiMatch = html.match(/fetch\(\s*['"]([^'"]*\/api\/[^'"]+)['"]/);
    const dataMatch = html.match(/window\.__data\s*=\s*({.+?});/s);

    if (apiMatch) {
      const apiPath = apiMatch[1];
      const apiUrl = apiPath.startsWith('http') ? apiPath : `https://${host}${apiPath}`;
      const apiRes = await axios.get<Record<string, unknown>>(apiUrl, {
        headers: {
          'User-Agent': UA,
          Referer: url,
          'X-Requested-With': 'XMLHttpRequest',
        },
        timeout: 15000,
      });

      const payload = apiRes.data as Record<string, unknown>;
      if (payload?.key && payload?.iv && payload?.data) {
        try {
          const key = Buffer.from(payload.key as string, 'base64');
          const iv = Buffer.from(payload.iv as string, 'base64');
          const tag = Buffer.from((payload.tag as string) || '', 'base64');
          const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
          if (tag.length > 0) decipher.setAuthTag(tag);
          let decrypted = decipher.update(Buffer.from(payload.data as string, 'base64'));
          decrypted = Buffer.concat([decrypted, decipher.final()]);
          const decoded = JSON.parse(decrypted.toString('utf-8')) as Record<string, unknown>;
          const fileUrl = (decoded.file || decoded.url || decoded.source) as string | undefined;
          if (fileUrl) {
            return [
              {
                url: fileUrl,
                quality: (decoded.label as string) || 'default',
                type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
                headers: { 'User-Agent': UA, Referer: url },
                subtitles: [],
                provider: 'Filemoon',
              },
            ];
          }
        } catch {
          // fall through
        }
      }
    }

    if (dataMatch) {
      try {
        const parsed = JSON.parse(dataMatch[1]) as Record<string, unknown>;
        const fileUrl = (parsed.file || parsed.source || parsed.url) as string | undefined;
        if (fileUrl) {
          return [
            {
              url: fileUrl,
              quality: 'default',
              type: fileUrl.includes('.m3u8') ? 'hls' : 'mp4',
              headers: { 'User-Agent': UA, Referer: url },
              subtitles: [],
              provider: 'Filemoon',
            },
          ];
        }
      } catch {
        // fall through
      }
    }

    const m3u8Match = html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/);
    if (m3u8Match) {
      return [
        {
          url: m3u8Match[1],
          quality: 'default',
          type: 'hls',
          headers: { 'User-Agent': UA, Referer: url },
          subtitles: [],
          provider: 'Filemoon',
        },
      ];
    }

    throw new Error('Filemoon/Byse: no stream source found');
  },
};
