// Port of kotlin-source/Arabic/tvgarden.kt
// (class FamelackProvider, display name "TVgarden (Famelack)").
//
// Faithfully ported: GitHub-raw JSON channel/country feeds with
// in-memory caching, getMainPage (10-countries-per-page grouping by
// country, streams-first URL pick), search (in-memory name filter),
// load (trivial Live carrier), loadLinks (YouTube via extractStream,
// else direct stream passthrough).
//
// Port-arounds:
// - Registry-id deviation: Multi already registers 'TVGarden'
//   (tvgarden.world); this distinct provider (famelack.com) registers
//   as 'Famelack'.
// - Kotlin lang is "en" despite the Arabic/ folder; kept as 'en'.
// - Kotlin amap() fan-out => TS sequential for-loop (only filtering here).
// - load() keeps the channel name when the URL was produced by
//   search/getMainPage (Kotlin drops it to "Live Stream").

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Famelack';
const PROVIDER_NAME = 'TVgarden (Famelack)';

const ALL_CHANNELS_URL =
  'https://raw.githubusercontent.com/famelack/famelack-data/refs/heads/main/tv/raw/categories/all.json';
const COUNTRIES_URL =
  'https://raw.githubusercontent.com/famelack/famelack-data/refs/heads/main/tv/raw/countries_metadata.json';
const DEFAULT_POSTER = 'https://famelack.com/assets/favicons/favicon-512.png';
const TIMEOUT = 15000;

interface RawChannel {
  nanoid?: string;
  name?: string;
  country?: string;
  sources?: { streams?: string[]; youtube?: string[] };
}

interface CountryMeta {
  country?: string;
  hasChannels?: boolean;
}

let cachedChannels: RawChannel[] | null = null;
let cachedCountries: Record<string, CountryMeta> | null = null;

/** Test hook: reset module-level caches between unit tests. */
export function __resetFamelackForTests(): void {
  cachedChannels = null;
  cachedCountries = null;
}

async function getChannels(): Promise<RawChannel[]> {
  if (!cachedChannels) {
    const res = await axios.get<RawChannel[]>(ALL_CHANNELS_URL, { timeout: TIMEOUT });
    cachedChannels = Array.isArray(res.data) ? res.data : [];
  }
  return cachedChannels;
}

async function getCountries(): Promise<Record<string, CountryMeta>> {
  if (!cachedCountries) {
    const res = await axios.get<Record<string, CountryMeta>>(COUNTRIES_URL, { timeout: TIMEOUT });
    cachedCountries = res.data ?? {};
  }
  return cachedCountries;
}

function targetOf(chan: RawChannel): string | null {
  return chan.sources?.streams?.[0] ?? chan.sources?.youtube?.[0] ?? null;
}

function chanToResult(chan: RawChannel): MediaResult | null {
  const target = targetOf(chan);
  if (!target) return null;
  return {
    name: chan.name ?? 'Unknown Channel',
    url: `${target}#${encodeURIComponent(chan.name ?? 'Live Stream')}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: DEFAULT_POSTER,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const [channels, countries] = await Promise.all([getChannels(), getCountries()]);
  const valid = Object.entries(countries).filter(([, meta]) => meta.hasChannels);
  const paged = valid.slice((page - 1) * 10, page * 10);
  const byCountry = new Map<string, RawChannel[]>();
  for (const chan of channels) {
    const key = (chan.country ?? '').toLowerCase();
    if (!key) continue;
    const list = byCountry.get(key) ?? [];
    list.push(chan);
    byCountry.set(key, list);
  }
  const results: MediaResult[] = [];
  for (const [key] of paged) {
    const list = (byCountry.get(key.toLowerCase()) ?? [])
      .map((chan) => ({ chan, target: targetOf(chan) }))
      .filter((e): e is { chan: RawChannel; target: string } => !!e.target);
    for (const { chan, target } of list) {
      results.push({
        name: chan.name ?? 'Unknown Channel',
        url: `${target}#${encodeURIComponent(chan.name ?? 'Live Stream')}`,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Live',
        poster: DEFAULT_POSTER,
      });
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const q = query.toLowerCase();
  const channels = await getChannels();
  const results: MediaResult[] = [];
  for (const chan of channels) {
    const streams = chan.sources?.streams ?? [];
    const youtube = chan.sources?.youtube ?? [];
    if (streams.length === 0 && youtube.length === 0) continue;
    if (!chan.name?.toLowerCase().includes(q)) continue;
    const r = chanToResult(chan);
    if (r) results.push(r);
  }
  return results;
}

function splitTarget(url: string): { target: string; name: string } {
  const hash = url.lastIndexOf('#');
  if (hash === -1) return { target: url, name: 'Live Stream' };
  try {
    return { target: url.slice(0, hash), name: decodeURIComponent(url.slice(hash + 1)) || 'Live Stream' };
  } catch {
    return { target: url.slice(0, hash), name: 'Live Stream' };
  }
}

async function load(url: string): Promise<LoadResult> {
  const { target, name } = splitTarget(url);
  return {
    url,
    title: name,
    description: undefined,
    poster: DEFAULT_POSTER,
    data: target,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const target = splitTarget(data).target;
  if (target.includes('youtube.com') || target.includes('youtu.be')) {
    try {
      const extracted = await extractStream(target, data);
      return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
      return [];
    }
  }
  return [
    {
      url: target,
      quality: 'Unknown',
      type: target.includes('.m3u8') ? 'hls' : 'mp4',
      headers: {},
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const famelackScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
