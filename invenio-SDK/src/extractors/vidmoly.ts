import axios from 'axios';
import type { HostExtractor } from './types.js';
import type { StreamResult } from '../types/index.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const DOMAINS = ['vidmoly.to', 'vidmoly.me', 'vidmoly.net', 'vidmoly.biz'];

export const vidmolyExtractor: HostExtractor = {
  name: 'Vidmoly',
  domains: DOMAINS,
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return DOMAINS.some((d) => lower.includes(d));
  },
  async extract(url: string, referer?: string): Promise<StreamResult[]> {
    const res = await axios.get<string>(url, {
      headers: { 'User-Agent': UA, Referer: referer ?? 'https://vidmoly.to/' },
      timeout: 15000,
      responseType: 'text',
    });
    const html = typeof res.data === 'string' ? res.data : String(res.data);

    const m3u8Match = html.match(/(https?:\/\/\w+-[^"'\s]+master\.m3u8[^"'\s]*)/);
    if (m3u8Match) {
      return [
        {
          url: m3u8Match[1],
          quality: 'default',
          type: 'hls',
          headers: { 'User-Agent': UA, Referer: 'https://vidmoly.to/' },
          subtitles: [],
          provider: 'Vidmoly',
        },
      ];
    }

    const fallback = html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/);
    if (fallback) {
      return [
        {
          url: fallback[1],
          quality: 'default',
          type: 'hls',
          headers: { 'User-Agent': UA, Referer: 'https://vidmoly.to/' },
          subtitles: [],
          provider: 'Vidmoly',
        },
      ];
    }

    const mp4Match = html.match(/(https?:\/\/[^"'\s]+\.mp4[^"'\s]*)/);
    if (mp4Match) {
      return [
        {
          url: mp4Match[1],
          quality: 'default',
          type: 'mp4',
          headers: { 'User-Agent': UA, Referer: 'https://vidmoly.to/' },
          subtitles: [],
          provider: 'Vidmoly',
        },
      ];
    }

    throw new Error('Vidmoly: no m3u8 found');
  },
};
