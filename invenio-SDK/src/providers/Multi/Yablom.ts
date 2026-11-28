// Port of kotlin-source/Multi/Yablom.kt
// (class Yablom, display name "Yablom").
//
// Faithfully ported: getMainPage (category sections via api_category.php
// with catid/offset/limit), search (api_search.php with X-Requested-With),
// parseJsonData (films[] => {title, poster, link} + hasMore), load
// (div.film-detail-title year/title split, poster, #film-synopsis-text plot,
// tags), loadLinks (div.film-player iframe routed through extractStream).
//
// Port-arounds:
// - Static `defaultHeaders` (Cookie "g=true" auth token, UA, Accept) are
//   carried over as constants; the `user_hash`-style token is static in
//   Kotlin too, so no secret handling is needed.
// - Kotlin's `load()` preload guard (`requestCounter <= 2 => return null`,
//   an anti-preload trick with an Android Log side effect) has no TS
//   equivalent and would break getDetails; dropped — every load() fetches.
// - Kotlin amap()/loadExtractor(...) => TS sequential for-loop +
//   extractStream(...); unsupported hosts are caught, warned, and skipped.
// - Tags/recommendations/Scores from load(): LoadResult has no such fields,
//   dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Yablom';
const PROVIDER_NAME = 'Yablom';

const MAIN_URL = 'https://yablom.com';
const TIMEOUT = 10000;

const AUTH_COOKIE = 'g=true';
const HEADERS = {
  Cookie: AUTH_COOKIE,
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:151.0) Gecko/20100101 Firefox/151.0',
  Accept: '*/*',
};

// Mirrors Kotlin `mainPageOf(...)`: path suffix => section name.
const SECTIONS: Array<{ path: string; name: string }> = [
  { path: '/euvcw7/c/yablom/29/0', name: "À l'affiche" },
  { path: '/euvcw7/c/yablom/2/0', name: 'Animation' },
  { path: '/euvcw7/c/yablom/26/0', name: 'Documentaire' },
  { path: '/euvcw7/c/yablom/3/0', name: 'Spectacle' },
];

interface FilmItem {
  title?: string | null;
  poster?: string | null;
  link?: string | null;
}

interface FilmResponse {
  films?: FilmItem[] | null;
  hasMore?: boolean | null;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function parseFilmResponse(jsonString: string): { results: MediaResult[]; hasMore: boolean } {
  try {
    const data = JSON.parse(jsonString) as FilmResponse;
    const results = (data.films ?? []).map((film) => ({
      name: film.title ?? 'No Title',
      url: resolveUrl(film.link ?? '', MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: film.poster ? resolveUrl(film.poster, MAIN_URL) : undefined,
    }));
    return { results, hasMore: data.hasMore ?? false };
  } catch {
    return { results: [], hasMore: false };
  }
}

function categoryPathToId(path: string): string {
  return path.split('/').filter((s) => s.length > 0)[3] ?? '';
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const limit = 20;
  const offset = (page - 1) * limit;
  const results: MediaResult[] = [];
  for (const section of SECTIONS) {
    const catId = categoryPathToId(section.path);
    const url =
      `${MAIN_URL}/euvcw7/api_category.php?catid=${encodeURIComponent(catId)}` +
      `&offset=${offset}&limit=${limit}&folder=euvcw7&pr=yablom`;
    const res = await axios.get<string>(url, {
      headers: HEADERS,
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const body = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    const { results: items } = parseFilmResponse(body);
    for (const item of items) results.push(item);
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const limit = 20;
  const offset = (page - 1) * limit;
  const url =
    `${MAIN_URL}/euvcw7/api_search.php?searchword=${encodeURIComponent(query)}` +
    `&offset=${offset}&limit=${limit}&folder=euvcw7&pr=yablom`;
  const res = await axios.get<string>(url, {
    headers: { ...HEADERS, 'X-Requested-With': 'XMLHttpRequest' },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const body = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  return parseFilmResponse(body).results;
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  const $ = cheerio.load(html);

  const yilTitle = $('div.film-detail-title').first().text().trim();
  if (!yilTitle) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const year = /(\d{4})/.exec(yilTitle)?.[1];
  const title = yilTitle.replace(/\(\d{4}\)/, '').trim();

  const poster = $('div.film-detail-header img').first().attr('src');
  const plot = $('#film-synopsis-text').first().text().trim() || undefined;

  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: year ? parseInt(year, 10) : undefined,
    data: url,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const res = await axios.get<string>(data, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  const $ = cheerio.load(html);

  const iframe = $('div.film-player iframe').first().attr('src');
  if (!iframe) return [];

  const streams: StreamResult[] = [];
  const fixedIframe = resolveUrl(iframe, data);
  try {
    const extracted = await extractStream(fixedIframe, `${MAIN_URL}/`);
    for (const stream of extracted) {
      streams.push({ ...stream, provider: PROVIDER_ID });
    }
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${fixedIframe}`);
  }
  return streams;
}

export const yablomScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'fr',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
