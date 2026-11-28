// Port of kotlin-source/Multi/FullRaces.kt
// (class FullRaces, display name "FullRaces").
//
// Faithfully ported: getMainPage (div.short_item cards), search
// (/search/?q= div.statvidp rows, content-policy-dcma excluded), load
// (gp-bar nav + video-responsive iframes + su-buttons => TvSeries
// episodes, deduped), loadLinks (page re-scrape when data is a
// fullraces.com URL; direct extractStream otherwise), Titlecek label
// builder, and the ok.ru branch.
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Dedicated OkRuExtractor has no TS equivalent: ok.ru URLs are routed
//   through extractStream() like any other host (warn + skip when
//   unsupported).
// - Titlecek display labels: StreamResult has no label field, dropped.
// - TS getMainPage(page?) flattens the "All F1 Races" section only; the
//   season/category sections have no TS equivalent (getMainPage takes no
//   section).
// - CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
//   requiresCloudflare: true, all GETs go through cfFetch from
//   src/cloudflare/fetch.js instead of axios.get.

import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'FullRaces';
const PROVIDER_NAME = 'FullRaces';

const MAIN_URL = 'https://fullraces.com';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
};

function httpsify(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  return trimmed;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(httpsify(href), base).href;
  } catch {
    return httpsify(href);
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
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
  const url = `${MAIN_URL}/f1-race-replays/?page${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.short_item').each((_, el) => {
    const anchor = $(el).find('div.short_content h3 a').first();
    const title = anchor.text().trim();
    const href = anchor.attr('href');
    if (!href || !title) return;
    const posterSrc = $(el).find('div.poster img').first().attr('src');
    const poster = posterSrc?.trim() ? posterSrc : undefined;
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'TvSeries',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search/?q=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.statvidp').each((_, el) => {
    const anchor = $(el).find('div.tit33fdsq a').first();
    const title = anchor.text().trim();
    const href = anchor.attr('href');
    if (!href || !title) return;
    const resolved = resolveUrl(href, MAIN_URL);
    if (resolved.includes('content-policy-dcma')) return;
    const posterSrc = $(el).find('div.fhkds54sa img').first().attr('src');
    const poster = posterSrc?.trim() ? posterSrc : undefined;
    results.push({
      name: title,
      url: resolved,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'TvSeries',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

function collectSessionUrls($: cheerio.CheerioAPI, pageUrl: string): string[] {
  const urls: string[] = [];
  $('nav.gp-bar a.gp-src').each((_, nav) => {
    const href = $(nav).attr('href');
    if (href) urls.push(resolveUrl(href, pageUrl));
  });
  $('div.video-responsive iframe').each((_, iframe) => {
    const src = $(iframe).attr('src');
    if (src) urls.push(resolveUrl(src, pageUrl));
  });
  $('a.su-button').each((_, button) => {
    const href = $(button).attr('href');
    if (href) urls.push(resolveUrl(href, pageUrl));
  });
  return [...new Set(urls)];
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div.full_img img').first().attr('src');
  const description =
    $('div.gp-top p, div.gp-top h2, div[align=center]')
      .toArray()
      .map((el) => $(el).text().trim())
      .filter((t) => t)
      .join('\n') || undefined;

  const sessions = collectSessionUrls($, url);
  const sessionUrls = sessions.length > 0 ? sessions : [url];
  const episodes: Episode[] = sessionUrls.map((sessionUrl, index) => ({
    season: 1,
    episode: index + 1,
    name: `Part ${index + 1}`,
    url: sessionUrl,
    data: sessionUrl,
  }));

  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let targets: string[];
  if (data.includes('fullraces.com')) {
    const $ = cheerio.load(await fetchHtml(data, data));
    targets = collectSessionUrls($, data);
    if (targets.length === 0) targets = [data];
  } else {
    targets = [data];
  }

  const streams: StreamResult[] = [];
  for (const target of targets) {
    try {
      const extracted = await extractStream(target, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
    }
  }
  return streams;
}

export const fullRacesScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['TvSeries', 'Live', 'Others'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
