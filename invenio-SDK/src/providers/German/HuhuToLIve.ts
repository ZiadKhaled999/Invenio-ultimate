// Port of kotlin-source/German/HuhuToLIve.kt
// (class HuhuToLive, display name "Huhu Live").
//
// Faithfully ported: getMainPage (cached channel list from /channels,
// grouped by country), load (construct live HLS URL from channel JSON), and
// loadLinks which emits the m3u8 stream directly as a StreamResult with
// the bot-bypass User-Agent header.
//
// Port-arounds:
// - Kotlin M3u8Helper.generateM3u8 => TS returns the raw .m3u8 stream as an
//   HLS StreamResult (no segment parsing in this port).
// - Kotlin newExtractorLink with ExtractorLinkType.M3U8 => TS StreamResult
//   with type 'hls'.
// - Channel caching: in-memory in the Kotlin; TS module-level cache.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'HuhuToLive';
const PROVIDER_NAME = 'Huhu Live';

const MAIN_URL = 'https://huhu.to';
const UA =
  'Mozilla/5.0 (X11; Linux x86_64; rv:151.0) Gecko/20100101 Firefox/151.0';
const TIMEOUT = 10000;

interface Channel {
  country: string;
  id: number;
  name: string;
  p: number;
}

let cachedChannels: Channel[] | null = null;

async function getChannels(): Promise<Channel[]> {
  if (cachedChannels) return cachedChannels;
  const res = await axios.get<Channel[] | string>(`${MAIN_URL}/channels`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  cachedChannels = data ?? [];
  return cachedChannels ?? [];
}

function channelToResult(channel: Channel): MediaResult {
  return {
    name: channel.name,
    url: JSON.stringify(channel),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const channels = await getChannels();
  const grouped = new Map<string, Channel[]>();
  for (const channel of channels) {
    const country = channel.country;
    if (!grouped.has(country)) grouped.set(country, []);
    grouped.get(country)!.push(channel);
  }

  const results: MediaResult[] = [];
  for (const [, groupChannels] of grouped) {
    const sorted = groupChannels.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    for (const channel of sorted) {
      results.push(channelToResult(channel));
    }
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  let channel: Channel;
  try {
    channel = JSON.parse(url) as Channel;
  } catch {
    throw new Error(`Invalid channel URL: ${url}`);
  }

  const streamUrl = `${MAIN_URL}/play/${channel.id}/index.m3u8`;
  return {
    url: streamUrl,
    title: channel.name,
    data: streamUrl,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  // "gets bot-blocked otherwise" — use the Firefox User-Agent
  return [
    {
      url: data,
      quality: 'Auto',
      type: 'hls',
      headers: {
        'User-Agent': UA,
        Referer: `${MAIN_URL}/`,
      },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const huhuToLiveScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Live'],
  getMainPage,
  search: async () => [],
  load,
  loadLinks,
};
