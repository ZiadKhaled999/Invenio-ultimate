// Port of kotlin-source/Multi/YoTurkish.kt
// (class YoTurkish, display name "YoTurkish").
//
// Faithfully ported: getMainPage (genre/series sections, paginated,
// div.item.tooltipstered cards), search (/?s= query, paginated),
// load (h1 title, og:image poster, div.desc.shorting plot, year/tags,
// div#episodes a.episod reversed with /Episode\s*(\d+)/ numbering => series
// episodes), loadLinks (episode-page iframe/.m3u8 harvest: direct .m3u8 and
// /sora/ URLs returned inline with Referer/Origin/UA headers, other embeds
// routed through extractStream).
//
// Port-arounds:
// - Kotlin loadLinks() drives an Android WebViewResolver (JS tab-clicking,
//   XHR interception, yoturkish_dl proxy round-trip). WebView has no TS/Node
//   equivalent; ported as a static-HTML harvest of the episode page (iframes
//   + raw .m3u8/sora URLs). The yoturkish_dl proxy round-trip is dropped.
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Score/actors/trailer/duration/recommendations from load(): LoadResult
//   has no such fields, dropped.
// - TS getMainPage(page?) flattens all genre sections sequentially.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'YoTurkish';
const PROVIDER_NAME = 'YoTurkish';

const MAIN_URL = 'https://yoturkish.to';
const TIMEOUT = 10000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const HEADERS = {
  'User-Agent': UA,
};

// Mirrors Kotlin `mainPageOf(...)`.
const SECTIONS: string[] = [
  `${MAIN_URL}/series/`,
  `${MAIN_URL}/genre/adventure/`,
  `${MAIN_URL}/genre/action/`,
  `${MAIN_URL}/genre/romance/`,
  `${MAIN_URL}/genre/drama/`,
  `${MAIN_URL}/genre/comedy/`,
  `${MAIN_URL}/genre/crime/`,
  `${MAIN_URL}/genre/family/`,
  `${MAIN_URL}/genre/history/`,
  `${MAIN_URL}/genre/mystery/`,
  `${MAIN_URL}/genre/thriller/`,
  `${MAIN_URL}/genre/war/`,
  `${MAIN_URL}/genre/horror/`,
];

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
  const anchor = card.find('a').first();
  const title = anchor.attr('title')?.trim();
  const href = anchor.attr('href');
  if (!href || !title) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of SECTIONS) {
    const url = page <= 1 ? section : `${section}page/${page}/`;
    const $ = cheerio.load(await fetchHtml(url));
    $('div.item.tooltipstered').each((_, el) => {
      const item = cardToResult($, el);
      if (item) results.push(item);
    });
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/?s=${encodeURIComponent(query)}`
      : `${MAIN_URL}/page/${page}/?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.item.tooltipstered').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').first().attr('content');
  const description = $('div.desc.shorting p').first().text().trim() || undefined;
  const yearText = $('span a[href*=year/]').first().text().trim();

  const episodes: Episode[] = [];
  const anchors = $('div#episodes a.episod').toArray().reverse();
  anchors.forEach((el, idx) => {
    const fullText = $(el).text();
    const epNum = /Episode\s*(\d+)/.exec(fullText)?.[1];
    const href = $(el).attr('href');
    if (!href) return;
    episodes.push({
      season: 1,
      episode: epNum ? parseInt(epNum, 10) : idx + 1,
      name: title,
      url: resolveUrl(href, url),
      data: resolveUrl(href, url),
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

function isDirectStreamUrl(url: string): boolean {
  return url.includes('.m3u8') || url.includes('/sora/');
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await fetchHtml(data);
  const $ = cheerio.load(html);

  const found = new Set<string>();
  $('iframe').each((_, el) => {
    const src = ($(el).attr('src') ?? '').trim();
    if (src.startsWith('http')) found.add(src);
  });
  for (const match of html.matchAll(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g)) {
    found.add(match[0]);
  }
  for (const match of html.matchAll(/https?:\/\/[^\s"'<>]*\/sora\/[^\s"'<>]*/g)) {
    found.add(match[0]);
  }

  const streams: StreamResult[] = [];
  for (const target of found) {
    const clean = target.split('&')[0]?.split('#')[0] ?? '';
    if (!clean) continue;
    if (isDirectStreamUrl(clean)) {
      const label =
        clean.includes('tokvoy') || clean.includes('sora') ? 'YoTurkish (Direct)' : 'YoTurkish Stream';
      streams.push({
        url: clean,
        quality: label,
        type: 'hls',
        headers: {
          Referer: `${MAIN_URL}/`,
          Origin: MAIN_URL,
          'User-Agent': UA,
        },
        subtitles: [],
        provider: PROVIDER_ID,
      });
      continue;
    }
    try {
      const extracted = await extractStream(clean, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${clean}`);
    }
  }
  return streams;
}

export const yoTurkishScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
