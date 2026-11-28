// Port of kotlin-source/Arabic/tu.kt
// (class tunProvider, display name "TUNFLIX BLOG").
//
// Faithfully ported: Blogger JSON feeds for getMainPage/search
// (series heuristic: مسلسل/Season/Saison), load (player-page /p/ link,
// flexible episode parsing: baseURL blocks, data-embed-url, wixstatic),
// loadLinks (wixstatic quality ladder, direct fallback with guessed
// quality).
//
// Port-arounds:
// - Kotlin java.net.URLEncoder => encodeURIComponent.
// - Kotlin newEpisode season unset => TS season fixed to 1 (TS Episode
//   requires a season number).
// - Referer "" in Kotlin => empty headers object in TS.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'tunProvider';
const PROVIDER_NAME = 'TUNFLIX BLOG';

const MAIN_URL = 'https://ttunflix.blogspot.com';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

interface BloggerEntry {
  title?: { $t?: string };
  link?: Array<{ rel?: string; href?: string }>;
  'media$thumbnail'?: { url?: string };
  content?: { $t?: string };
}

interface ParsedEpisode {
  id: number;
  title: string;
  baseUrl: string;
}

const WIX_QUALITIES = ['1080p', '720p', '480p', '360p'];

async function fetchJson<T>(url: string): Promise<T> {
  const res = await axios.get<T>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return res.data;
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function posterFromEntry(entry: BloggerEntry): string {
  const thumb = entry['media$thumbnail']?.url;
  if (thumb) return thumb.replace('/s72-c/', '/w400/');
  const html = entry.content?.$t ?? '';
  const m = /<img[^>]+src=["']([^"']+)["']/.exec(html);
  const extracted = m?.[1] ?? '';
  if (extracted && !extracted.includes('ytimg.com') && !extracted.includes('youtube.com')) {
    return extracted;
  }
  return '';
}

function isSeriesTitle(title: string): boolean {
  return (
    title.includes('مسلسل') || title.includes('Season') || title.includes('Saison')
  );
}

function entryToResult(entry: BloggerEntry): MediaResult | null {
  const title = entry.title?.$t;
  const postUrl = entry.link?.find((l) => l.rel === 'alternate')?.href;
  if (!title || !postUrl) return null;
  const series = isSeriesTitle(title);
  return {
    name: title,
    url: postUrl,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: series ? 'TvSeries' : 'Movie',
    poster: posterFromEntry(entry) || undefined,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const feed = await fetchJson<{ feed?: { entry?: BloggerEntry[] } }>(
    `${MAIN_URL}/feeds/posts/default?alt=json&max-results=30`,
  );
  return (feed.feed?.entry ?? []).map(entryToResult).filter((r): r is MediaResult => r !== null);
}

async function search(query: string): Promise<MediaResult[]> {
  const feed = await fetchJson<{ feed?: { entry?: BloggerEntry[] } }>(
    `${MAIN_URL}/feeds/posts/default?alt=json&q=${encodeURIComponent(query)}&max-results=20`,
  );
  return (feed.feed?.entry ?? []).map(entryToResult).filter((r): r is MediaResult => r !== null);
}

function parseEpisodesFlexible(html: string): ParsedEpisode[] {
  const list: ParsedEpisode[] = [];
  const blockRe = /\{[^{}]*?(?:"baseURL"|'baseURL'|baseURL)\s*:[^{}]*?\}/g;
  for (const match of html.matchAll(blockRe)) {
    const block = match[0];
    const id = /(?:\"id\"|'id'|id)\s*:\s*(\d+)/.exec(block)?.[1];
    const title = /(?:\"title\"|'title'|title)\s*:\s*[\"']([^\"']+)[\"']/.exec(block)?.[1];
    const baseUrl = /(?:\"baseURL\"|'baseURL'|baseURL)\s*:\s*[\"']([^\"']+)[\"']/.exec(block)?.[1];
    if (id && title && baseUrl) {
      list.push({ id: parseInt(id, 10), title, baseUrl });
    }
  }
  if (list.length === 0) {
    const $ = cheerio.load(html);
    $('[data-embed-url]').each((_, el) => {
      const embedUrl = $(el).attr('data-embed-url')?.trim();
      if (!embedUrl) return;
      const id = parseInt($(el).attr('data-embed-id') ?? '', 10) || list.length + 1;
      const text = $(el).text().trim() || `الحلقة ${id}`;
      list.push({ id, title: text, baseUrl: embedUrl });
    });
  }
  if (list.length === 0) {
    const wixRe = /https:\/\/video\.wixstatic\.com\/video\/[^\s\"'`>]+/g;
    const seen = new Set<string>();
    let index = 0;
    for (const match of html.matchAll(wixRe)) {
      const key = match[0].split('?')[0] ?? match[0];
      if (seen.has(key)) continue;
      seen.add(key);
      index += 1;
      list.push({ id: index, title: `الحلقة ${index}`, baseUrl: match[0] });
    }
  }
  return list;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1.entry-title').first().text().trim() || $('title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);

  let playerUrl = url.includes('/p/') ? url : $('a[href*="/p/"]').first().attr('href') ?? '';
  if (playerUrl.startsWith('/')) playerUrl = MAIN_URL + playerUrl;
  if (!playerUrl) throw new Error(`[${PROVIDER_ID}] no player page found at ${url}`);

  const playerHtml = await fetchHtml(playerUrl);
  const $$ = cheerio.load(playerHtml);
  const poster = $('meta[property="og:image"]').first().attr('content');
  const episodes = parseEpisodesFlexible(playerHtml);
  const series =
    isSeriesTitle(title) ||
    /(^|\s)s\s/i.test(` ${title} `) ||
    title.includes(' s0') ||
    title.includes(' s1') ||
    title.includes(' s2') ||
    title.includes(' s3') ||
    title.includes(' s4') ||
    title.includes(' s5') ||
    episodes.length > 1;

  if (episodes.length > 0) {
    if (series) {
      return {
        url,
        title,
        poster: poster || undefined,
        data: url,
        type: 'TvSeries',
        episodes: episodes.map((ep) => ({
          season: 1,
          episode: ep.id,
          name: ep.title,
          url: ep.baseUrl,
          data: ep.baseUrl,
        })),
      };
    }
    return {
      url,
      title,
      poster: poster || undefined,
      data: episodes[0]?.baseUrl ?? url,
      type: 'Movie',
    };
  }

  const directVideo = $$('video').first().attr('src')?.trim() ?? '';
  if (directVideo) {
    return {
      url,
      title,
      poster: poster || undefined,
      data: directVideo,
      type: 'Movie',
    };
  }
  throw new Error(`[${PROVIDER_ID}] no playable source found at ${url}`);
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const streams: StreamResult[] = [];
  if (data.includes('wixstatic.com')) {
    let base = data.replace(/\/(1080p|720p|480p|360p)\/mp4\/file\.mp4\??.*/, '/');
    if (!base.endsWith('/')) base += '/';
    for (const q of WIX_QUALITIES) {
      streams.push({
        url: `${base}${q}/mp4/file.mp4?fileUsed=false`,
        quality: q,
        type: 'mp4',
        headers: {},
        subtitles: [],
        provider: PROVIDER_ID,
      });
    }
  } else {
    const guessed = data.includes('1080p')
      ? '1080p'
      : data.includes('720p')
        ? '720p'
        : data.includes('480p')
          ? '480p'
          : data.includes('360p')
            ? '360p'
            : '720p';
    streams.push({
      url: data,
      quality: guessed,
      type: data.includes('.m3u8') ? 'hls' : 'mp4',
      headers: {},
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const tunScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
