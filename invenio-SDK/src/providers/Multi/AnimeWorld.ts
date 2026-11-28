// Port of kotlin-source/Multi/AnimeWorld.kt
// (class AnimeWorld, display name "AnimeWorld").
//
// Faithfully ported: getMainPage (div.film-list div.item cards), search
// (/filter?sort=0&keyword=), load (redirect Location => details page;
// ul.episodes li.episode a[data-id][data-episode-num] => episodes),
// loadLinks (Location id => /api/episode/info?id=&alt=0 grabber => single
// direct stream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) is not used (direct grabber URL); TS returns
//   it inline (.m3u8 => hls, else mp4).
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Kotlin `app.get(url, allowRedirects=false).headers["Location"]`: axios
//   with maxRedirects:0 + validateStatus; when the site answers 200
//   directly (no redirect), the request URL itself is used instead of
//   failing — LoadResult has no null path worth keeping here.
// - addDubStatus/score/duration/recommendations/actors from load():
//   LoadResult has no such fields, dropped.
// - AnimeMovie card results map to TS type 'Anime' (no AnimeMovie in the
//   TS MediaType union).
// - TS getMainPage(page?) flattens the "Nuovi Episodi" (/updated) section
//   only; the other sections have no TS equivalent (getMainPage takes no
//   section).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'AnimeWorld';
const PROVIDER_NAME = 'AnimeWorld';

const MAIN_URL = 'https://animeworld.ac';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface EpisodeInfo {
  grabber?: string;
}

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

/** Follows at most one redirect manually and returns the final URL + body. */
async function fetchWithLocation(url: string): Promise<{ finalUrl: string; html: string }> {
  try {
    const res = await axios.get<string>(url, {
      headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
      timeout: TIMEOUT,
      responseType: 'text',
      maxRedirects: 0,
      validateStatus: (s) => s >= 200 && s < 400,
    });
    const location = res.headers?.['location'];
    if (typeof location === 'string' && location) {
      const finalUrl = resolveUrl(location, url);
      return { finalUrl, html: await fetchHtml(finalUrl, url) };
    }
    const body = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    return { finalUrl: url, html: body };
  } catch (err) {
    // axios throws on 3xx when maxRedirects: 0 + default validateStatus;
    // recover the Location from the error response.
    const location = (err as { response?: { headers?: Record<string, string> } })?.response?.headers?.['location'];
    if (typeof location === 'string' && location) {
      const finalUrl = resolveUrl(location, url);
      return { finalUrl, html: await fetchHtml(finalUrl, url) };
    }
    throw err;
  }
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const anchor = card.find('a.name').first();
  const title = anchor.text().trim();
  const href = anchor.attr('href');
  if (!href || !title) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/updated` : `${MAIN_URL}/updated?page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.film-list div.item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/filter?sort=0&keyword=${encodeURIComponent(query)}`
      : `${MAIN_URL}/filter?sort=0&keyword=${encodeURIComponent(query)}&page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.film-list div.item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const { finalUrl, html } = await fetchWithLocation(url);
  const $ = cheerio.load(html);

  const title = $('h2.title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${finalUrl}`);
  const poster = $('div.thumb img').first().attr('src');
  const yearText = $('dl.meta dd')
    .toArray()
    .map((el) => $(el).text())
    .find((text) => /19|20/.test(text));
  const description = $('div.desc').first().text().trim() || undefined;

  const episodes: Episode[] = [];
  $('ul.episodes li.episode a').each((_, el) => {
    const epId = $(el).attr('data-id');
    const epNum = parseInt($(el).attr('data-episode-num') ?? '', 10);
    if (!epId || !epNum) return;
    episodes.push({
      season: 1,
      episode: epNum,
      name: `Episode ${epNum}`,
      url: finalUrl,
      data: epId,
    });
  });
  if (episodes.length === 0) throw new Error(`[${PROVIDER_ID}] no episodes found at ${finalUrl}`);

  return {
    url: finalUrl,
    title,
    description,
    poster: poster ? resolveUrl(poster, finalUrl) : undefined,
    year: yearText ? parseInt(yearText.slice(-4), 10) : undefined,
    data: finalUrl,
    type: 'Anime',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const { finalUrl } = await fetchWithLocation(data);
  const epId = finalUrl.split('/').filter((part) => part).pop() ?? '';
  if (!epId) return [];
  const res = await axios.get<EpisodeInfo>(`${MAIN_URL}/api/episode/info?id=${encodeURIComponent(epId)}&alt=0`, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
    timeout: TIMEOUT,
  });
  const grabber = res.data?.grabber;
  if (!grabber) return [];
  const isHls = /\.m3u8(\?|#|$)/i.test(grabber);
  return [
    {
      url: grabber,
      quality: 'Unknown',
      type: isHls ? 'hls' : 'mp4',
      headers: { 'User-Agent': HEADERS['User-Agent'], Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const animeWorldScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'it',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
