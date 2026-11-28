// Port of kotlin-source/Brazilian/ReiDosEmbeds.kt (class ReiDosEmbedsProvider).
//
// Faithfully ported: JSON API at https://reidosembeds.com/api.
// - getMainPage: fetches categories + channels, returns live search results.
// - search: searches channels + events.
// - load: builds a simple LoadResult from the cached channel data.
// - loadLinks: fetches the channel page HTML, extracts the __play iframe src,
//   fetches the player HTML, then regex-extracts the `var sources = [...]` JSON
//   and resolves each `src` into an HLS StreamResult. No dedicated extractor exists.
//
// Port-arounds:
// - Kotlin M3u8Helper.generateM3u8 generates multiple quality variants of an HLS
//   stream list; TS returns a single HLS link per source URL.
// - Blocked categories (Adulto) are filtered out.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const API_URL = 'https://reidosembeds.com/api';
const MAIN_URL = 'https://reidosembeds.com';
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER_ID = 'ReiDosEmbeds';
const PROVIDER_NAME = 'Rei dos Embeds';

const BLOCKED_CATEGORIES = new Set(['Adulto', 'adulto', 'ADULTO']);

let channelsCache: Map<string, { name: string; poster: string }> = new Map();

interface CategoryJson {
  name?: string;
  id?: string;
}

interface ChannelJson {
  name?: string;
  id?: string;
  embed_url?: string;
  logo_url?: string;
  category?: string;
}

interface EventEmbed {
  embed_url?: string;
}

interface EventJson {
  title?: string;
  poster?: string;
  embeds?: EventEmbed[];
}

interface SourceEntry {
  src: string;
  label: string;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await axios.get(url, {
      headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    return JSON.parse(res.data) as T;
  } catch {
    return null;
  }
}

function titleFromSlug(slug: string): string {
  return slug
    .replace(/-/g, ' ')
    .split(' ')
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const out: MediaResult[] = [];

  const categoriesRes = await fetchJson<{ data?: CategoryJson[] }>(`${API_URL}/channels/categories`);
  const categories = categoriesRes?.data ?? [];

  for (const category of categories) {
    const categoryName = category.name ?? '';
    if (BLOCKED_CATEGORIES.has(categoryName)) continue;

    const categoryId = category.id ?? '';
    const channelsRes = await fetchJson<{ data?: ChannelJson[] }>(
      `${API_URL}/channels?category=${encodeURIComponent(categoryId.replace(/ /g, '%20'))}`,
    );
    const channels = channelsRes?.data ?? [];

    for (const channel of channels) {
      const name = channel.name ?? '';
      const slug = channel.id ?? '';
      const embedUrl = channel.embed_url ?? '';
      if (!name || !embedUrl) continue;

      let posterUrl = channel.logo_url ?? '';
      if (posterUrl.startsWith('//')) posterUrl = 'https:' + posterUrl;

      channelsCache.set(slug, { name, poster: posterUrl });

      out.push({
        name,
        url: embedUrl,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Live',
        poster: posterUrl || undefined,
      });
    }
  }

  const allChannelsRes = await fetchJson<{ data?: ChannelJson[] }>(`${API_URL}/channels`);
  const allChannels = allChannelsRes?.data ?? [];

  for (const channel of allChannels) {
    const category = channel.category ?? '';
    if (BLOCKED_CATEGORIES.has(category)) continue;

    const name = channel.name ?? '';
    const embedUrl = channel.embed_url ?? '';
    const logoUrl = channel.logo_url ?? '';
    if (!name || !embedUrl) continue;

    let posterUrl = logoUrl;
    if (posterUrl.startsWith('//')) posterUrl = 'https:' + posterUrl;

    if (!out.some((r) => r.url === embedUrl)) {
      out.push({
        name,
        url: embedUrl,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Live',
        poster: posterUrl || undefined,
      });
    }
  }

  return out;
}

async function search(query: string, _page = 1): Promise<MediaResult[]> {
  if (!query.trim()) return [];

  const res = await fetchJson<{ data?: { channels?: ChannelJson[]; events?: EventJson[] } }>(
    `${API_URL}/pesquisa?q=${encodeURIComponent(query.replace(/ /g, '%20'))}`,
  );
  const data = res?.data ?? {};

  const out: MediaResult[] = [];

  const channels = data.channels ?? [];
  for (const channel of channels) {
    const category = channel.category ?? '';
    if (BLOCKED_CATEGORIES.has(category)) continue;

    const name = channel.name ?? '';
    const embedUrl = channel.embed_url ?? '';
    const logoUrl = channel.logo_url ?? '';
    if (!name || !embedUrl) continue;

    let posterUrl = logoUrl;
    if (posterUrl.startsWith('//')) posterUrl = 'https:' + posterUrl;

    out.push({
      name,
      url: embedUrl,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Live',
      poster: posterUrl || undefined,
    });
  }

  const events = data.events ?? [];
  for (const event of events) {
    const title = event.title ?? '';
    const poster = event.poster ?? '';
    if (!title) continue;

    let posterUrl = poster;
    if (posterUrl.startsWith('//')) posterUrl = 'https:' + posterUrl;

    const embeds = event.embeds ?? [];
    if (embeds.length > 0 && embeds[0]?.embed_url) {
      out.push({
        name: title,
        url: embeds[0].embed_url,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Live',
        poster: posterUrl || undefined,
      });
    }
  }

  return out;
}

async function load(url: string): Promise<LoadResult> {
  const slug = url.substring(url.lastIndexOf('/') + 1);
  const cached = channelsCache.get(slug);

  const title = cached?.name ?? titleFromSlug(slug);
  const posterUrl = cached?.poster ?? '';
  const plot = `Assista ${title} ao vivo!`;

  return {
    url,
    title,
    description: plot,
    poster: posterUrl || undefined,
    data: url,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const streams: StreamResult[] = [];

  try {
    const res = await axios.get<string>(data, {
      headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const html = res.data;

    const iframeMatch = html.match(/<iframe[^>]*src="([^"]*__play[^"]*)"[^>]*>/);
    if (!iframeMatch) return streams;

    const playerUrl = iframeMatch[1].replace(/&amp;/g, '&');

    const playerRes = await axios.get<string>(playerUrl, {
      headers: { 'User-Agent': UA, Referer: data },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const playerHtml = playerRes.data;

    const sourcesMatch = playerHtml.match(/var\s+sources\s*=\s*(\[.*?\]);/s);
    if (!sourcesMatch) return streams;

    const sourcesArray: SourceEntry[] = JSON.parse(sourcesMatch[1]);
    for (const source of sourcesArray) {
      if (!source?.src) continue;

      const streamUrl = source.src.replace(/\\\//g, '/');
      const label = source.label || 'Source';

      const isHls = /\.m3u8/i.test(streamUrl);
      streams.push({
        url: streamUrl,
        quality: label,
        type: isHls ? 'hls' : 'mp4',
        headers: {
          'User-Agent': UA,
          Referer: playerUrl,
          Origin: 'https://v2.rde.lat',
        },
        subtitles: [],
        provider: PROVIDER_ID,
      });
    }
  } catch {
    // Return any streams found so far.
  }

  return streams;
}

export const reiDosEmbedsScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'pt',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
