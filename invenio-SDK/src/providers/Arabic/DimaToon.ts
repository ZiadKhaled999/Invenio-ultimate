// Port of kotlin-source/Arabic/dt.kt
// (class DimaToonProvider, display name "Dima Toon").
//
// Faithfully ported: getMainPage (recent series + recent episodes),
// search (WordPress ?s= grid), load (cartoon-episode movie vs series
// with reversed episode grid), loadLinks (easy-video-player source,
// direct mp4/m3u8 else extractStream).
//
// Port-arounds:
// - TvType.Cartoon has no TS equivalent => 'Others' for type fallbacks;
//   concrete results use Movie/TvSeries by URL (/cartoon-episode/).
// - The Elementor load-more AJAX pagination (nonce + admin-ajax.php) is
//   session-stateful and not portable; search(page > 1) returns [].
// - TemplateInfo/LoadMoreData JSON state, dropped with the pagination.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'DimaToonProvider';
const PROVIDER_NAME = 'Dima Toon';

const MAIN_URL = 'https://www.dima-toon.com';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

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
    headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function posterOf($: cheerio.CheerioAPI, el: AnyNode): string | undefined {
  const img = $(el).find('img').first();
  return (
    img.attr('data-lazy-src')?.trim() ||
    img.attr('data-src')?.trim() ||
    img.attr('src')?.trim() ||
    undefined
  );
}

function buildResult(title: string, href: string, poster?: string): MediaResult {
  const url = resolveUrl(href, MAIN_URL);
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: url.includes('/cartoon-episode/') ? 'Movie' : 'TvSeries',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  $('div#cartoon-list div.cartoon-item a').each((_, el) => {
    const title = $(el).find('p, .episode-title').first().text().trim();
    const href = $(el).attr('href');
    if (!href || !title) return;
    results.push(buildResult(title, href, posterOf($, el)));
  });
  $('div#cartoon-episodes-container div.episode-card a').each((_, el) => {
    const title = $(el).find('p, .episode-title').first().text().trim();
    const href = $(el).attr('href');
    if (!href || !title) return;
    results.push(buildResult(title, href, posterOf($, el)));
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  if (page > 1) return [];
  const url = `${MAIN_URL}/?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url, MAIN_URL));
  const results: MediaResult[] = [];
  $('article.eael-grid-post').each((_, el) => {
    const link = $(el).find('a.eael-grid-post-link').first();
    const href = link.attr('href');
    const title = link.text().trim();
    if (!href || !title) return;
    results.push(buildResult(title, href, posterOf($, el)));
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  if (url.includes('/cartoon-episode/')) {
    const title =
      $('h1.xpro-post-title').first().text().trim() ||
      $('title').first().text().split('|')[0]?.trim() ||
      '';
    if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
    const poster = $('div.elementor-element-e7ee95b img').first().attr('src');
    const plot = $('div.elementor-element-024e1d8').first().text().trim() || undefined;
    return {
      url,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, url) : undefined,
      data: url,
      type: 'Movie',
    };
  }

  const title = $('h1.anime-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div.cartoon-image img').first().attr('src');
  const plot = $('div.brief-story p').first().text().trim() || undefined;
  const episodes = $('div.episodes-grid div.episode-box a')
    .toArray()
    .map((el) => {
      const href = $(el).attr('href');
      const name = $(el).text().trim();
      if (!href || !name) return null;
      return {
        season: 1,
        episode: parseInt(/\s(\d+)$/.exec(name)?.[1] ?? '', 10) || 0,
        name,
        url: resolveUrl(href, url),
        data: resolveUrl(href, url),
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .reverse();
  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data));
  const src = $('video.easy-video-player > source').first().attr('src')?.trim();
  if (!src) return [];
  if (src.endsWith('.mp4') || src.endsWith('.m3u8')) {
    return [
      {
        url: resolveUrl(src, data),
        quality: 'Unknown',
        type: src.endsWith('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: MAIN_URL },
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }
  try {
    const extracted = await extractStream(resolveUrl(src, data), data);
    return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${src}`);
    return [];
  }
}

export const dimaToonScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
