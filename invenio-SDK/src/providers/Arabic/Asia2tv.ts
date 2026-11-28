// Port of kotlin-source/Arabic/Asia2tv.kt
// (class Asia2tvProvider, display name "Asia2TV 2").
//
// Faithfully ported: getMainPage (5 category sections), search (/?s=),
// load (h1 title + loop-episode reversed grid), loadLinks (watching/
// current/watch_player -> ul.server-list-menu data-server via
// extractStream).
//
// Port-arounds:
// - Kotlin amap() (concurrent map) => TS sequential for-loop with try/catch.
// - Kotlin newMovieSearchResponse type heuristic kept (/asian-movies/ =>
//   Movie else TvSeries).
// - tags/year/recommendations from load(): LoadResult has no such fields,
//   dropped (poster/plot kept).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Asia2tvProvider';
const PROVIDER_NAME = 'Asia2TV 2';

const MAIN_URL = 'https://ww1.asia2tv.pw';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: Array<[string, string]> = [
  [`${MAIN_URL}/category/asian-drama/`, 'الدراما الآسيوية'],
  [`${MAIN_URL}/category/asian-drama/korean/`, 'دراما كورية'],
  [`${MAIN_URL}/category/asian-drama/japanese/`, 'دراما يابانية'],
  [`${MAIN_URL}/category/asian-movies/`, 'أفلام آسيوية'],
  [`${MAIN_URL}/completed-dramas/`, 'دراما مكتملة'],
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

function posterOf($: cheerio.CheerioAPI, el: AnyNode): string | undefined {
  const img = $(el).find('div.image img').first();
  return (
    img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined
  );
}

function cardToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const a = $(el).find('div.postmovie-photo a').first();
  const href = a.attr('href');
  const title = a.attr('title')?.trim() || a.text().trim();
  if (!href || !title) return null;
  const url = resolveUrl(href, MAIN_URL);
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: href.includes('/asian-movies/') ? 'Movie' : 'TvSeries',
    poster: posterOf($, el),
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const [sectionUrl] of SECTIONS) {
    const url = page > 1 ? `${sectionUrl.replace(/\/$/, '')}/page/${page}/` : sectionUrl;
    try {
      const $ = cheerio.load(await fetchHtml(url));
      $('div.box-item').each((_, el) => {
        const r = cardToResult($, el);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.box-item').each((_, el) => {
    const r = cardToResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1 span.title').first().text().trim() || $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster =
    $('div.single-thumb-bg > img').first().attr('src')?.trim() ||
    $("meta[property='og:image']").first().attr('content')?.trim() ||
    undefined;
  const description = $('div.getcontent p').first().text().trim() || undefined;

  const episodes = $('div.loop-episode a')
    .toArray()
    .map((el) => {
      const href = $(el).attr('href');
      const name = $(el).find('div.titlepisode').first().text().trim() || $(el).text().trim();
      if (!href || !name) return null;
      const abs = resolveUrl(href, url);
      return {
        season: 1,
        episode: parseInt(name.replace(/\D/g, ''), 10) || 0,
        name,
        url: abs,
        data: abs,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .reverse();

  if (episodes.length === 0) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }
  return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const pageUrl = data.includes('/watching/')
    ? data
    : await (async () => {
        const $ = cheerio.load(await fetchHtml(data));
        const current = $('div.loop-episode a.current').first().attr('href');
        if (current) return resolveUrl(current, data);
        const watch = $('a.watch_player').first().attr('href');
        if (watch) return resolveUrl(watch, data);
        return data;
      })();
  const $ = cheerio.load(await fetchHtml(pageUrl));
  const servers = $('ul.server-list-menu li[data-server]')
    .toArray()
    .map((el) => $(el).attr('data-server')?.trim())
    .filter((u): u is string => !!u);
  const streams: StreamResult[] = [];
  for (const serverUrl of servers) {
    try {
      const extracted = await extractStream(resolveUrl(serverUrl, pageUrl), pageUrl);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${serverUrl}`);
    }
  }
  return streams;
}

export const asia2tvScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['AsianDrama', 'TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
