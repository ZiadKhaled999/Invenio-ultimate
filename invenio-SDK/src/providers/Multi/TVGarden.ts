//
// Faithfully ported: getMainPage (per-country channel sweep => Live
// results), search (name filter over per-country channel lists), load
// (channel lookup by stream url), loadLinks (direct stream inline,
// youtube branch).
//
// API discovery (reverse-engineered 2026-10-07 from the site's JS bundle,
// countries, getFlagUrl, extractYouTubeId — is NOT in the snapshot):
// - API_ROOT = 'https://tvgarden.world/api/tv'
// - metadata `${API_ROOT}/countries_metadata.json` =>
//   {"CC": {"country", "hasChannels", "channelCount", ...}} (246 entries,
//   gzip — axios decompresses automatically)
// - channels `${API_ROOT}/countries/<cc>.json` (lowercase code) =>
//   [{nanoid, name, stream_urls[], youtube_urls[], country, isGeoBlocked}]
// - The API CDN gzips response bodies unconditionally (even without
//   Accept-Encoding) and axios does not decode them here, so all API JSON
//   is fetched as arraybuffer and gunzipped (node:zlib) when gzip magic
//   bytes are present.
//
// Port-arounds:
// - extractYouTubeId reimplemented minimally (v= param, youtu.be path,
//   /embed/ path); only used on the youtube warn path.
//
// Status note (verified 2026-10-07): site live HTTP 200.

import axios from 'axios';
import { gunzipSync } from 'node:zlib';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'TVGarden';
const PROVIDER_NAME = 'TVGarden';

const MAIN_URL = 'https://tvgarden.world';
const API_ROOT = 'https://tvgarden.world/api/tv';
const DEFAULT_POSTER = `${MAIN_URL}/apple-touch-icon.png`;
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

const PAGE_SIZE = 10;
const MAX_SEARCH_COUNTRIES = 25;
const MAX_SEARCH_RESULTS = 50;

interface CountryMeta {
  country?: string;
  hasChannels?: boolean;
  channelCount?: number;
}

interface ChannelEntry {
  nanoid?: string;
  name?: string;
  stream_urls?: unknown;
  youtube_urls?: unknown;
  country?: string;
  isGeoBlocked?: boolean;
  sources?: {
    streams?: unknown;
    youtube?: unknown;
  };
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.length > 0);
}

function channelStreamUrl(channel: ChannelEntry): string | null {
  const streams = asStringArray(channel.stream_urls);
  if (streams.length === 0) {
    streams.push(...asStringArray(channel.sources?.streams));
  }
  if (streams.length > 0) return streams[0] ?? null;
  const youtube = asStringArray(channel.youtube_urls);
  if (youtube.length === 0) {
    youtube.push(...asStringArray(channel.sources?.youtube));
  }
  if (youtube.length > 0) return youtube[0] ?? null;
  return null;
}

function channelStreamUrls(channel: ChannelEntry): string[] {
  return [
    ...asStringArray(channel.stream_urls),
    ...asStringArray(channel.youtube_urls),
    ...asStringArray(channel.sources?.streams),
    ...asStringArray(channel.sources?.youtube),
  ];
}

function extractYouTubeId(url: string): string {
  const v = /[?&]v=([^&#]+)/.exec(url)?.[1];
  if (v) return v;
  const short = /youtu\.be\/([^?&#/]+)/.exec(url)?.[1];
  if (short) return short;
  const embed = /\/embed\/([^?&#/]+)/.exec(url)?.[1];
  return embed ?? url;
}

function isYouTubeUrl(url: string): boolean {
  return /youtube\.com|youtu\.be/i.test(url);
}

async function fetchJson<T = unknown>(url: string): Promise<T> {
  const res = await axios.get<ArrayBuffer>(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'arraybuffer',
  });
  let buf = Buffer.from(res.data);
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    buf = gunzipSync(buf);
  }
  return JSON.parse(buf.toString('utf8')) as T;
}

async function fetchCountryCodes(): Promise<string[]> {
  const meta = (await fetchJson(`${API_ROOT}/countries_metadata.json`)) as Record<string, CountryMeta>;
  return Object.entries(meta)
    .filter(([, v]) => !!v && v.hasChannels === true)
    .map(([code]) => code.toUpperCase());
}

async function fetchChannels(countryCode: string): Promise<ChannelEntry[]> {
  const data: unknown = await fetchJson(`${API_ROOT}/countries/${countryCode.toLowerCase()}.json`);
  if (Array.isArray(data)) return data as ChannelEntry[];
  return [];
}

function channelToResult(channel: ChannelEntry): MediaResult | null {
  const name = (channel.name ?? '').trim();
  const streamUrl = channelStreamUrl(channel);
  if (!name || !streamUrl) return null;
  return {
    name,
    url: streamUrl,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: DEFAULT_POSTER,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const codes = await fetchCountryCodes();
  const slice = codes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const results: MediaResult[] = [];
  for (const code of slice) {
    try {
      const channels = await fetchChannels(code);
      for (const channel of channels) {
        const item = channelToResult(channel);
        if (item) results.push(item);
      }
    } catch {
      continue;
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const q = query.toLowerCase();
  const codes = await fetchCountryCodes();
  const results: MediaResult[] = [];
  let visited = 0;
  for (const code of codes) {
    if (visited >= MAX_SEARCH_COUNTRIES || results.length >= MAX_SEARCH_RESULTS) break;
    visited += 1;
    try {
      const channels = await fetchChannels(code);
      for (const channel of channels) {
        if (results.length >= MAX_SEARCH_RESULTS) break;
        const name = (channel.name ?? '').trim();
        if (!name || !name.toLowerCase().includes(q)) continue;
        const item = channelToResult(channel);
        if (item) results.push(item);
      }
    } catch {
      continue;
    }
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const codes = await fetchCountryCodes();
  let channelName = 'Live TV';
  let visited = 0;
  for (const code of codes) {
    if (visited >= MAX_SEARCH_COUNTRIES) break;
    visited += 1;
    try {
      const channels = await fetchChannels(code);
      let matched = false;
      for (const channel of channels) {
        if (channelStreamUrls(channel).includes(url)) {
          channelName = (channel.name ?? '').trim() || 'Live TV';
          matched = true;
          break;
        }
      }
      if (matched) break;
    } catch {
      continue;
    }
  }
  return {
    url,
    title: channelName,
    description: 'Live Stream',
    poster: DEFAULT_POSTER,
    data: url,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  if (isYouTubeUrl(data)) {
    const youtubeId = extractYouTubeId(data);
    console.warn(`[TVGarden] youtube host, skipping: ${youtubeId}`);
    return [];
  }
  const isHls = /\.m3u8(\?|#|$)/i.test(data);
  return [
    {
      url: data,
      quality: 'Unknown',
      type: isHls ? 'hls' : 'mp4',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Safari/537.36',
        Referer: `${MAIN_URL}/`,
      },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const tvGardenScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
