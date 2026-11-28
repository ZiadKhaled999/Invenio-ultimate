// Port of kotlin-source/Multi/BasketballReplays.kt
// (class BasketballReplays, display name "BasketballReplays").
//
// Faithfully ported: getMainPage (div[id^="entryID"] cards), search
// (/search/?q= table.eBlock rows), load (h1.h_title + meta description +
// year-from-title), loadLinks (div.h_post_desc iframes via extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Score/recommendations/tags from load(): LoadResult has no such fields,
//   dropped.
// - TS getMainPage(page?) flattens the single "All Matches" section.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'BasketballReplays';
const PROVIDER_NAME = 'BasketballReplays';

const MAIN_URL = 'https://basketballreplays.net';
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

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? MAIN_URL : `${MAIN_URL}/?page${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div[id^="entryID"]').each((_, el) => {
    const anchor = $(el).find('div.h_post_title a').first();
    const title = anchor.text().trim();
    const href = anchor.attr('href');
    if (!href || !title) return;
    const poster = $(el).find('div.h_post_img img').first().attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Others',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/search/?q=${encodeURIComponent(query)}&m=site&m=publ&t=0`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('table.eBlock').each((_, el) => {
    const anchor = $(el).find('div.eTitle a').first();
    const title = anchor.text().trim();
    const href = anchor.attr('href');
    if (!href || !title) return;
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Others',
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const title = $('h1.h_title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div.full_img img').first().attr('src');
  const description = $('meta[name=description]').first().attr('content')?.trim() || undefined;
  const yearMatch = /(\d{4})/.exec(title);
  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: yearMatch?.[1] ? parseInt(yearMatch[1], 10) : undefined,
    data: url,
    type: 'Others',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const sources = $('div.h_post_desc iframe')
    .toArray()
    .map((el) => $(el).attr('src'))
    .filter((src): src is string => !!src && src.trim().length > 0)
    .map((src) => (src.startsWith('//') ? `https:${src}` : src));

  const streams: StreamResult[] = [];
  for (const src of sources) {
    try {
      const extracted = await extractStream(src, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${src}`);
    }
  }
  return streams;
}

export const basketballReplaysScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live', 'Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
