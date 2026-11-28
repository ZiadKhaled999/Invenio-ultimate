// Port of kotlin-source/Multi/Footreplays.kt
// (class Footreplays, display name "FootReplays").
//
// Faithfully ported: getMainPage (league sections, div.p-wrap cards;
// /news/ + category-id-283 filtered), search (?s= query), load
// (table.video-table loadVideo('url') rows => episodes with "url|label"
// data), loadLinks (extractStream over the episode iframe URL).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Tags/recommendations from load(): LoadResult has no such fields,
//   dropped.
// - TS getMainPage(page?) flattens the "England" section only; the other
//   league sections have no TS equivalent (getMainPage takes no section).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Footreplays';
const PROVIDER_NAME = 'FootReplays';

const MAIN_URL = 'https://www.footreplays.com';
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

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const categoryHref = card.find('a.p-category').first().attr('href') ?? '';
  const categoryClass = card.find('a.p-category').first().attr('class') ?? '';
  if (categoryHref.includes('/news/') || categoryClass.includes('category-id-283')) return null;
  const titled = card.find('h4.entry-title a, a.p-flink').first();
  const title = (titled.attr('title') ?? '').trim() || titled.text().trim();
  const href = card.find('a.p-flink, h4.entry-title a').first().attr('href');
  if (!href || !title) return null;
  const poster = card.find('div.p-featured img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Others',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const section = `${MAIN_URL}/england/`;
  const url = page > 1 ? `${section.replace(/\/$/, '')}/page/${page}/` : section;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.p-wrap').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/?s=${encodeURIComponent(query)}`
      : `${MAIN_URL}/page/${page}/?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.p-wrap').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const title = $('h1.s-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div.s-feat img').first().attr('src');
  const description = $('meta[property="og:description"]').first().attr('content')?.trim() || undefined;
  const yearText = $('time.updated-date').first().attr('datetime')?.split('-')[0];

  const episodes: Episode[] = [];
  $('table.video-table').each((_, table) => {
    const sourceName = $(table).find('thead tr th[colspan]').first().text().trim() || 'Source';
    $(table)
      .find('tbody tr')
      .each((_, tr) => {
        const part = $(tr).find('td').first().text().trim() || 'Video';
        const onclick = $(tr).find('a.play-button').first().attr('onclick') ?? '';
        const videoUrl = /loadVideo\('([^']+)'\)/.exec(onclick)?.[1];
        if (!videoUrl) return;
        episodes.push({
          season: 1,
          episode: episodes.length + 1,
          name: `${sourceName} - ${part}`,
          url,
          data: `${videoUrl}|${sourceName} - ${part}`,
        });
      });
  });

  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: yearText ? parseInt(yearText, 10) : undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const [rawUrl] = data.split('|');
  const videoUrl = (rawUrl ?? '').trim();
  if (!videoUrl) return [];
  const iframeUrl = videoUrl.startsWith('//') ? `https:${videoUrl}` : videoUrl;
  try {
    const extracted = await extractStream(iframeUrl, `${MAIN_URL}/`);
    return extracted.map((stream) => ({ ...stream, provider: PROVIDER_ID }));
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${iframeUrl}`);
    return [];
  }
}

export const footreplaysScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
