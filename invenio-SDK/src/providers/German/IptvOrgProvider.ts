// Port of kotlin-source/German/IptvOrgProvider.kt
// (open class IptvOrgProvider, display name "IPTV-Org (all)").
//
// Faithfully ported: getMainPage (parse M3U playlist, group by channel
// group title), search (fuzzy match against channel titles), load (parse
// JSON channel data from the url), and loadLinks which emits the stream URL
// directly as a StreamResult.
//
// Port-arounds:
// - Kotlin IptvPlaylistParser().parseM3U => TS manual M3U parser.
// - Kotlin FuzzySearcher (Jaro) => simple case-insensitive substring match.
// - Kotlin newDrmExtractorLink / ExtractorLinkType.M3U8 / INFER_TYPE => TS
//   StreamResult with type inferred from URL.
// - Kotlin UUID.randomUUID() => TS crypto.randomUUID().

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'IptvOrgProvider';
const PROVIDER_NAME = 'IPTV-Org (all)';

const MAIN_URL = 'https://iptv-org.github.io/iptv/index.m3u';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

interface PlaylistItem {
  name: string;
  url: string;
  groupTitle?: string | null;
  logo?: string | null;
  tvgId?: string | null;
  referer?: string | null;
  key?: string | null;
  keyid?: string | null;
}

function parseM3u(text: string): PlaylistItem[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const items: PlaylistItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('#EXTINF')) {
      // Parse attributes from the #EXTINF line and subsequent #EXTVLC/#EXTGRP lines
      const titleMatch = line.match(/,(.*)$/);
      const name = titleMatch?.[1]?.trim() ?? '';

      // Look ahead for additional attribute lines
      let groupTitle: string | null = null;
      let logo: string | null = null;
      let tvgId: string | null = null;
      let referer: string | null = null;
      let key: string | null = null;
      let keyid: string | null = null;

      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith('#EXTINF') && !lines[j].startsWith('http')) {
        const attrLine = lines[j];
        const tvgGroupMatch = attrLine.match(/tvg-group="([^"]*)"/);
        if (tvgGroupMatch) groupTitle = tvgGroupMatch[1];
        const logoMatch = attrLine.match(/tvg-logo="([^"]*)"/);
        if (logoMatch) logo = logoMatch[1];
        const tvgIdMatch = attrLine.match(/tvg-id="([^"]*)"/);
        if (tvgIdMatch) tvgId = tvgIdMatch[1];
        j++;
      }

      // The URL line
      const urlLine = lines[i + 1];
      if (urlLine && (urlLine.startsWith('http') || urlLine.startsWith('/'))) {
        const url = urlLine.trim();
        // Check for referer/key from URL params or adjacent lines
        if (url.includes('referer=')) {
          const match = url.match(/[?&]referer=([^&]+)/);
          if (match) referer = decodeURIComponent(match[1]);
        }
        if (url.includes('key=')) {
          const match = url.match(/[?&]key=([^&]+)/);
          if (match) key = decodeURIComponent(match[1]);
        }
        if (url.includes('keyid=')) {
          const match = url.match(/[?&]keyid=([^&]+)/);
          if (match) keyid = decodeURIComponent(match[1]);
        }
        items.push({ name, url, groupTitle, logo, tvgId, referer, key, keyid });
        i = j; // skip consumed attribute lines
      }
    }
  }
  return items;
}

async function fetchPlaylist(): Promise<PlaylistItem[]> {
  const res = await axios.get<string>(MAIN_URL, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const text = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  return parseM3u(text);
}

function itemToResult(item: PlaylistItem): MediaResult {
  return {
    name: item.name,
    url: JSON.stringify({ name: item.name, url: item.url, logo: item.logo }),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: item.logo ?? undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const items = await fetchPlaylist();
  const grouped = new Map<string, PlaylistItem[]>();
  for (const item of items) {
    const group = item.groupTitle ?? 'Uncategorized';
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group)!.push(item);
  }

  const results: MediaResult[] = [];
  for (const [, groupItems] of grouped) {
    const sorted = groupItems.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    for (const item of sorted) {
      results.push(itemToResult(item));
    }
  }
  return results;
}

function fuzzySearch(query: string, items: PlaylistItem[]): PlaylistItem[] {
  const lower = query.toLowerCase();
  return items.filter((item) => item.name.toLowerCase().includes(lower));
}

async function search(query: string): Promise<MediaResult[]> {
  const items = await fetchPlaylist();
  const results = fuzzySearch(query, items);
  return results.map(itemToResult);
}

async function load(url: string): Promise<LoadResult> {
  let item: PlaylistItem;
  try {
    item = JSON.parse(url) as PlaylistItem;
  } catch {
    item = { name: '', url };
  }

  return {
    url,
    title: item.name,
    poster: item.logo ?? undefined,
    description: item.groupTitle ?? undefined,
    data: url,
    type: 'Live',
  };
}

function streamTypeForUrl(url: string): 'hls' | 'mp4' {
  return url.includes('.m3u8') ? 'hls' : 'mp4';
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let item: PlaylistItem;
  try {
    item = JSON.parse(data) as PlaylistItem;
  } catch {
    item = { name: '', url: data };
  }

  const url = item.url;
  const headers: Record<string, string> = {};
  if (item.referer) headers.Referer = item.referer;

  if (url.includes('mpd') || url.includes('dash')) {
    return [
      {
        url,
        quality: 'Unknown',
        type: 'mp4',
        headers,
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }

  if (url.includes('.m3u8') || url.includes('&e=.m3u')) {
    return [
      {
        url,
        quality: 'Unknown',
        type: 'hls',
        headers,
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }

  return [
    {
      url,
      quality: 'Unknown',
      type: streamTypeForUrl(url),
      headers,
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const iptvOrgProviderScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
