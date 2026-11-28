// Port of kotlin-source/German/FlixiTV.kt
// (class FlixiTV, display name "FlixiTV").
//
// Faithfully ported: getMainPage (section-based home page), search
// (POST search form), load (movie vs series via URL path), and loadLinks
// which follows the iframe and routes through extractStream().
//
// Port-arounds:
// - Kotlin amapIndexed / concurrent map => TS sequential for-loop.
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin UUID.randomUUID() session cookies => TS in-memory cookie header.
// - tags/actors/score from load(): LoadResult has no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'FlixiTV';
const PROVIDER_NAME = 'FlixiTV';

const MAIN_URL = 'https://flixitv-stream.eu';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, cookie?: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
      ...(referer ? { Referer: referer } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function sessionIdCookie(): string {
  // Kotlin generates UUID.randomUUID() per session to avoid rate-limiting.
  return `PHPSESSID=${Math.random().toString(36).substring(2, 15)}-${Date.now().toString(36)}}`;
}

function cardToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const link = $(el).attr('href');
  if (!link) return null;
  const type = link.startsWith('/watch') ? 'Movie' : 'TvSeries';
  const title = $(el).find('h5').text().trim();
  if (!title) return null;
  return {
    name: title,
    url: resolveUrl(link, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type,
    poster: resolveUrl($(el).find('img').attr('src'), MAIN_URL),
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('section').each((_, section) => {
    $(section)
      .find('a.card-link')
      .each((_, card) => {
        const result = cardToResult($, card);
        if (result) results.push(result);
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const cookie = sessionIdCookie();
  const res = await axios.post<string>(
    `${MAIN_URL}/search/`,
    new URLSearchParams({ srh: query }).toString(),
    {
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: cookie,
        Referer: `${MAIN_URL}/`,
      },
      timeout: TIMEOUT,
      responseType: 'text',
      maxRedirects: 5,
    }
  );
  const $ = cheerio.load(typeof res.data === 'string' ? res.data : '');
  const results: MediaResult[] = [];
  $('a.card-link').each((_, el) => {
    const result = cardToResult($, el);
    if (result) results.push(result);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);

  if (url.includes('/watch')) {
    return {
      url,
      title: $('.title-desc h4').text().trim() || url,
      data: url,
      type: 'Movie',
    };
  }

  // Series: collect season links -> episode rows
  const seasonLinks = $('a.card-link')
    .toArray()
    .map((el) => $(el).attr('href'))
    .filter((href): href is string => !!href);

  const episodes: Episode[] = [];
  for (let seasonIndex = 0; seasonIndex < seasonLinks.length; seasonIndex++) {
    const seasonUrl = resolveUrl(seasonLinks[seasonIndex], `${MAIN_URL}/serie/`);
    let seasonHtml: string;
    try {
      seasonHtml = await fetchHtml(seasonUrl, undefined, url);
    } catch {
      continue;
    }
    const seasonDoc = cheerio.load(seasonHtml);
    let seasonEpisodeFallback = 1;
    seasonDoc('tbody tr').each((_, row) => {
      const rowEl = seasonDoc(row);
      const href = rowEl.find('td:first-child a').attr('href');
      if (!href) return;
      const episodeNumber = parseInt(rowEl.find('td:nth-child(2)').text().trim(), 10);
      const name = rowEl.find('td:last-child').text().trim();
      episodes.push({
        season: seasonIndex + 1,
        episode: Number.isNaN(episodeNumber) ? seasonEpisodeFallback : episodeNumber,
        name: name || undefined,
        url: resolveUrl(href, seasonUrl),
      });
      seasonEpisodeFallback += 1;
    });
  }

  return {
    url,
    title: $('h2').text().trim() || url,
    poster: $('img.img-fluid').attr('src') ? resolveUrl($('img.img-fluid').attr('src'), url) : undefined,
    description: $('h2 + div p').text().trim() || undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await fetchHtml(data);
  const $ = cheerio.load(html);
  const iframeSrc = $('iframe').first().attr('src');
  if (!iframeSrc) return [];

  const resolvedIframe = resolveUrl(iframeSrc, MAIN_URL);
  try {
    const extracted = await extractStream(resolvedIframe, MAIN_URL);
    return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
  } catch {
    console.warn(`[FlixiTV] unsupported host, skipping: ${resolvedIframe}`);
    return [];
  }
}

export const flixiTVScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
