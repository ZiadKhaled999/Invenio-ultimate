// Port of kotlin-source/Multi/Nekokun.kt
// (class Nekokun, display name "Nekokun").
//
// Faithfully ported: getMainPage (div.listupd article.bs cards, url
// dedup), search (?s= query), load (Tipe: Movie => Movie response with
// first eplister link as data; else Anime with reversed eplister
// episodes), loadLinks (player-embed/first iframe + base64 mirror
// <option> values + div.soraurlx anchors via extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Android Base64 => Buffer.from(..., 'base64').
// - Indonesian-locale air-date parsing: Episode has no date field,
//   dropped (episode order preserved).
// - Actors/trailer/score/duration/recommendations/ShowStatus from load():
//   LoadResult has no such fields, dropped. Movie-branch results map to
//   TS type 'Movie'; OVA-ish types map to 'Anime'.
// - TS getMainPage(page?) flattens the "Terbaru" section only; the other
//   sections have no TS equivalent (getMainPage takes no section).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Nekokun';
const PROVIDER_NAME = 'Nekokun';

const MAIN_URL = 'https://nekokun.my.id';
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
  const href = card.find('div.bsx a').first().attr('href');
  const title = card.find('div.tt h2').first().text().trim();
  if (!href || !title) return null;
  const img = card.find('div.limit img').first();
  const poster = img.attr('src')?.trim() || img.attr('data-src')?.trim();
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
  const section = `${MAIN_URL}/anime/?status=&type=&order=latest`;
  const url = page <= 1 ? section : `${section}&page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const seen = new Set<string>();
  const results: MediaResult[] = [];
  $('div.listupd article.bs').each((_, el) => {
    const item = cardToResult($, el);
    if (item && !seen.has(item.url)) {
      seen.add(item.url);
      results.push(item);
    }
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/?s=${encodeURIComponent(query)}`
      : `${MAIN_URL}/page/${page}/?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const seen = new Set<string>();
  const results: MediaResult[] = [];
  $('div.listupd article.bs').each((_, el) => {
    const item = cardToResult($, el);
    if (item && !seen.has(item.url)) {
      seen.add(item.url);
      results.push(item);
    }
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const title = $('h1.entry-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div.thumb img').first().attr('src');
  const description = $('div.entry-content p').first().text().trim() || undefined;
  const infoSpans = $('div.spe span')
    .toArray()
    .map((el) => $(el).text());
  const after = (label: string): string =>
    infoSpans.find((t) => t.toLowerCase().includes(label.toLowerCase()))?.split(':')[1]?.trim() ?? '';
  const yearMatch = /\d{4}/.exec(infoSpans.find((t) => /dirilis/i.test(t)) ?? '');

  if (/^movie$/i.test(after('Tipe'))) {
    const movieEpisodeUrl =
      $('div.eplister ul li a').first().attr('href')?.trim() || url;
    return {
      url,
      title,
      description,
      poster: poster ? resolveUrl(poster, url) : undefined,
      year: yearMatch ? parseInt(yearMatch[0], 10) : undefined,
      data: resolveUrl(movieEpisodeUrl, url),
      type: 'Movie',
    };
  }

  const episodes: Episode[] = [];
  $('div.eplister ul li').each((_, el) => {
    const href = $(el).find('a').first().attr('href');
    const epNum = parseInt($(el).find('div.epl-num').first().text().trim(), 10);
    if (!href || !epNum) return;
    episodes.push({
      season: 1,
      episode: epNum,
      name: `Episode ${epNum}`,
      url: resolveUrl(href, url),
      data: resolveUrl(href, url),
    });
  });
  episodes.reverse();

  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: yearMatch ? parseInt(yearMatch[0], 10) : undefined,
    data: url,
    type: 'Anime',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const linkList: string[] = [];

  const firstIframe =
    $('div.player-embed iframe').first().attr('src')?.trim() ||
    $('iframe').first().attr('src')?.trim();
  if (firstIframe) linkList.push(firstIframe);

  $('select.mirror option').each((_, option) => {
    const value = $(option).attr('value')?.trim();
    if (!value) return;
    try {
      const decoded = Buffer.from(value, 'base64').toString('utf-8');
      const src = /src=["']([^"']+)["']/i.exec(decoded)?.[1];
      if (src && !linkList.includes(src)) linkList.push(src);
    } catch {
      console.warn(`[${PROVIDER_ID}] bad mirror option, skipping`);
    }
  });

  $('div.soraurlx a').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (href && !href.includes('trakteer.id') && !linkList.includes(href)) linkList.push(href);
  });

  const streams: StreamResult[] = [];
  for (const link of linkList) {
    try {
      const extracted = await extractStream(link, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const nekokunScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'id',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
