// Port of kotlin-source/Arabic/aflaam.kt
// (class Aflaam, display name "Aflaam").
//
// Faithfully ported: getMainPage (4 search/series sections), search
// (/search?q=), load (movie vs /series/ episode grid), loadLinks
// (div.qualities watch links -> video#player source direct URLs).
//
// Port-arounds:
// - Kotlin amap() (concurrent map) => TS sequential for-loop with try/catch.
// - addActors/addTrailer/score/tags from load(): LoadResult has no such
//   fields, dropped (year/plot/poster kept).
// - getMainPage(request) section model has no TS equivalent; all 4 sections
//   are fetched and concatenated into one flat list.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Aflaam';
const PROVIDER_NAME = 'Aflaam';

const MAIN_URL = 'https://aflaam.com';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: Array<[string, string]> = [
  [`${MAIN_URL}/search?section=2`, 'أفلام أجنبية'],
  [`${MAIN_URL}/search?section=1`, 'أفلام عربية'],
  [`${MAIN_URL}/search?section=3`, 'أفلام هندية'],
  [`${MAIN_URL}/series`, 'مسلسلات'],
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
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parseSearchResult(
  $: cheerio.CheerioAPI,
  el: AnyNode,
): MediaResult | null {
  const linkTag = $(el).find('a.box').first();
  const href = linkTag.attr('href');
  const title = $(el).find('h3.entry-title').first().text().trim();
  if (!href || !title) return null;
  const poster = $(el).find('picture > img').first().attr('src');
  const url = resolveUrl(href, MAIN_URL);
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: url.includes('/series/') ? 'TvSeries' : 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const [sectionUrl] of SECTIONS) {
    const url = page > 1 ? `${sectionUrl}&page=${page}` : sectionUrl;
    try {
      const $ = cheerio.load(await fetchHtml(url));
      $('div.item').each((_, el) => {
        const r = parseSearchResult($, el);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed sections, keep the rest.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search?q=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.item').each((_, el) => {
    const r = parseSearchResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1.font-size-44').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('a.movie-poster > img').first().attr('src');
  const plot = $('div#movie-tab-2 div.widget-body > p').first().text().trim() || undefined;
  let year: number | undefined;
  $('div.movie-container > div.d-flex').each((_, el) => {
    const text = $(el).text();
    if (text.includes('سنة الإنتاج')) {
      year = parseInt(text.split(':')[1]?.trim() ?? '', 10) || undefined;
    }
  });

  if (url.includes('/series/')) {
    const episodes = $('div#movie-tab-1 div.entry-box-3')
      .toArray()
      .map((el) => {
        const epLink = $(el).find('a').first().attr('href');
        if (!epLink) return null;
        const fullTitle = $(el).find('h3.entry-title').first().text().trim();
        const epNum = parseInt($(el).find('span.font-size-50').first().text().trim(), 10);
        return {
          season: 1,
          episode: Number.isNaN(epNum) ? 0 : epNum,
          name: fullTitle.replace(/^\d+/, '').trim() || undefined,
          url: resolveUrl(epLink, MAIN_URL),
          data: resolveUrl(epLink, MAIN_URL),
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null)
      .reverse();
    return {
      url,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
      year,
      data: url,
      type: 'TvSeries',
      episodes,
    };
  }

  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    year,
    data: url,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data));
  const watchLinks = $('div.qualities a.link-show')
    .toArray()
    .map((el) => $(el).attr('href'))
    .filter((h): h is string => !!h)
    .map((h) => resolveUrl(h, MAIN_URL));

  const streams: StreamResult[] = [];
  for (const watchUrl of watchLinks) {
    try {
      const $$ = cheerio.load(await fetchHtml(watchUrl));
      $$('video#player source').each((_, src) => {
        const srcUrl = $$(src).attr('src')?.trim();
        if (!srcUrl) return;
        const size = $$(src).attr('size')?.trim() || '720';
        streams.push({
          url: srcUrl,
          quality: /^\d+$/.test(size) ? `${size}p` : size,
          type: srcUrl.includes('.m3u8') ? 'hls' : 'mp4',
          headers: { Referer: `${MAIN_URL}/` },
          subtitles: [],
          provider: PROVIDER_ID,
        });
      });
    } catch {
      // Skip failed watch pages.
    }
  }
  return streams;
}

export const aflaamScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
