// Port of kotlin-source/Multi/SuperCartoons.kt
// (class SuperCartoons, display name "SuperCartoons").
//
// Faithfully ported: getMainPage (homepage grid + ?paged= pagination,
// ts-thumbnail-view article cards, /serie/ hrefs skipped, deduped),
// search (?s= query + paged variant), load (og:title||h1, og:image,
// post-content plot), loadLinks (file:"..." regex => direct stream).
//
// Port-arounds:
// - Kotlin TvType.Cartoon has no TS MediaType equivalent => 'Others'.
// - Kotlin mainPage (11 named sections incl. /serie/ genre pages) => TS
//   getMainPage(page?) flattens the default homepage section only
//   (getMainPage takes no section).
// - No extractStream in loadLinks: the Kotlin resolves a direct file URL
//   only, so TS returns it inline without host extraction.
// - tags/actors/trailer/recommendations from load(): LoadResult has no such
//   fields, dropped.
//
// Status note (verified 2026-10-07): site live HTTP 200.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'SuperCartoons';
const PROVIDER_NAME = 'SuperCartoons';

const MAIN_URL = 'https://www.supercartoons.net';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const title = card.find('h3.title').first().text().trim();
  const href = card.find('a').first().attr('href');
  if (!title || !href) return null;
  if (href.includes('/serie/')) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Others',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

function dedupe(results: MediaResult[]): MediaResult[] {
  const seen = new Set<string>();
  return results.filter((r) => {
    if (seen.has(r.url)) return false;
    seen.add(r.url);
    return true;
  });
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/` : `${MAIN_URL}/?paged=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('section.ts-thumbnail-view article').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return dedupe(results);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const q = encodeURIComponent(query);
  const url = page <= 1 ? `${MAIN_URL}/?s=${q}` : `${MAIN_URL}/?paged=${page}&s=${q}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('section.ts-thumbnail-view article').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return dedupe(results);
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title =
    $('meta[property="og:title"]').first().attr('content')?.trim() || $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').first().attr('content');
  const description = $('div.post-content p').first().text().trim() || undefined;
  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'Others',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await fetchHtml(data);
  const fileUrl = /file:\s*["']([^"']+)["']/.exec(html)?.[1];
  if (!fileUrl) return [];
  const isHls = /\.m3u8(\?|#|$)/i.test(fileUrl);
  return [
    {
      url: fileUrl,
      quality: 'Unknown',
      type: isHls ? 'hls' : 'mp4',
      headers: { Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const superCartoonsScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
