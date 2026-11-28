// Port of kotlin-source/Multi/WatchWrestling.kt
// (class WatchWrestling, display name "WatchWrestling").
//
// Faithfully ported: getMainPage (div.loop-content div.item cards),
// search (?s= query), load (h1.entry-title + og poster), loadLinks
// (div#displayContent div.episodeRepeater blocks, or hidden <textarea>
// episode HTML inside scripts; per-link 3-hop chain: link page =>
// fastvid iframe => embed iframe => extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin launch{}/joinAll() (concurrent map) => TS sequential for-loop
//   with try/catch.
// - Per-link display names ("$hostTitle - $partLabel"): StreamResult has
//   no label field, dropped.
// - Tags/recommendations from load(): LoadResult has no such fields,
//   dropped.
// - TS getMainPage(page?) flattens the "Wrestling" section only; the other
//   brand sections have no TS equivalent (getMainPage takes no section).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'WatchWrestling';
const PROVIDER_NAME = 'WatchWrestling';

const MAIN_URL = 'https://watchwrestling.ae';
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

function httpsify(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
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

function firstIframeSrc(html: string): string | null {
  const $ = cheerio.load(html);
  const src = $('iframe').first().attr('src');
  if (!src || !src.trim() || src.trim().startsWith('javascript')) return null;
  return httpsify(src);
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/page/${page}/`));
  const results: MediaResult[] = [];
  $('div.loop-content div.item').each((_, el) => {
    const title = $(el).find('h2.entry-title').first().text().trim();
    const href = $(el).find('a').first().attr('href');
    if (!href || !title) return;
    const poster = $(el).find('img').first().attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Live',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.loop-content div.item').each((_, el) => {
    const title = $(el).find('h2.entry-title').first().text().trim();
    const href = $(el).find('a').first().attr('href');
    if (!href || !title) return;
    const poster = $(el).find('img').first().attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Live',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const title = $('h1.entry-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('img.size-full').first().attr('src');
  const description = $('div.entry-content p:nth-child(1)').first().text().trim() || undefined;
  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const pageHtml = await fetchHtml(data, data);
  let $ = cheerio.load(pageHtml);

  if ($('div#displayContent div.episodeRepeater').length === 0) {
    let hiddenHtml = '';
    $('script').each((_, script) => {
      const content = $(script).html() ?? '';
      if (content.includes('episodeRepeater')) {
        const after = content.split('<textarea')[1] ?? '';
        hiddenHtml = (after.split("'>")[1] ?? after.split('">')[1] ?? '').split('</textarea>')[0] ?? '';
      }
    });
    if (!hiddenHtml.trim()) return [];
    $ = cheerio.load(hiddenHtml);
  }

  const videoPages: string[] = [];
  let anchors = $('div#displayContent div.episodeRepeater a');
  if (anchors.length === 0) anchors = $('div.episodeRepeater a');
  anchors.each((_, link) => {
    const href = $(link).attr('href');
    if (href && href.trim()) videoPages.push(httpsify(href));
  });

  const streams: StreamResult[] = [];
  for (const videoPage of videoPages) {
    try {
      const midHtml = await fetchHtml(videoPage, data);
      const fastvidUrl = firstIframeSrc(midHtml);
      if (!fastvidUrl) continue;
      const fastHtml = await fetchHtml(fastvidUrl, videoPage);
      const embedUrl = firstIframeSrc(fastHtml);
      if (!embedUrl) continue;
      try {
        const extracted = await extractStream(embedUrl, fastvidUrl);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] video page failed, skipping: ${videoPage}`);
    }
  }
  return streams;
}

export const watchWrestlingScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
