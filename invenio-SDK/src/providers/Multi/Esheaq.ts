// Port of kotlin-source/Multi/Esheaq.kt
// (class Esheaq, display name "Esheaq").
//
// Faithfully ported: getMainPage (?page= vs /page/N/ pagination,
// div.load-post article cards with data-image/imgBg-style posters),
// search (/?s= vs /page/N/?s=), load (h1/og:image/div.story/year,
// div#epiList episodes with ${href}see/ data), loadLinks
// (serversList li[data-src] => vServer page => iframe => extractStream).
// Status note (verified 2026-10-07): DNS resolves (104.21.51.34),
// homepage live 200.
//
// Port-arounds:
// - TS getMainPage(page?) flattens the FIRST mainPage section
//   (/e3blk2h43q) only; the section list has no TS equivalent.
// - Kotlin supportedTypes is {Movie} but per-item responses are Movie or
//   TvSeries; TS keeps types ['Movie'] and returns honest per-item
//   LoadResult types ('Movie' or 'TvSeries' when episodes exist).
// - Kotlin newEpisode sets no season => TS uses season 1 (Episode.season
//   is required).
// - Kotlin loadExtractor(...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped (sequential
//   for-loop instead of forEach).
// - actors/score/tags/duration/trailer from load(), and per-episode
//   posterUrl (Episode has no poster field): dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Esheaq';
const PROVIDER_NAME = 'Esheaq';

const MAIN_URL = 'https://3sk.quest';
const FIRST_SECTION = `${MAIN_URL}/e3blk2h43q`;
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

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
    headers: { 'User-Agent': UA, Referer: referer ?? `${MAIN_URL}/` },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parseCards(html: string): MediaResult[] {
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('div.load-post article').each((_, el) => {
    const a = $(el).find('a').first();
    const title = a.attr('title')?.trim();
    const href = a.attr('href');
    if (!href || !title) return;
    const imgPoster = $(el).find('img').first().attr('data-image')?.trim();
    let poster = imgPoster;
    if (!poster) {
      const style = $(el).find('div.imgBg').first().attr('style') ?? '';
      const styleMatch = /url\(([^)]+)\)/.exec(style);
      poster = styleMatch?.[1]?.replace(/["';]/g, '').trim();
    }
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  let url: string;
  if (page === 1) url = FIRST_SECTION;
  else if (FIRST_SECTION.includes('1-movi-tr')) url = `${FIRST_SECTION}?page=${page}`;
  else url = `${FIRST_SECTION}/page/${page}/`;
  return parseCards(await fetchHtml(url));
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const q = encodeURIComponent(query);
  const url = page === 1 ? `${MAIN_URL}/?s=${q}` : `${MAIN_URL}/page/${page}/?s=${q}`;
  return parseCards(await fetchHtml(url));
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').first().attr('content')?.trim();
  const plot = $('div.story').first().text().trim() || undefined;
  const yearText = $('div.extra span.C a').first().text().trim();
  const year = yearText ? parseInt(yearText, 10) : undefined;

  const articles = $('div#epiList article').toArray();
  if (articles.length > 0) {
    const episodes: Episode[] = [];
    articles.forEach((bolum, index) => {
      const epTitle = $(bolum).find('a').first().attr('title')?.trim();
      const href = $(bolum).find('a').first().attr('href');
      if (!epTitle || !href) return;
      const epNumText = $(bolum).find('div.episodeNum span + span').first().text().trim();
      const epNum = epNumText ? parseInt(epNumText, 10) : index + 1;
      const epHref = resolveUrl(href, url);
      episodes.push({
        season: 1,
        episode: Number.isNaN(epNum) ? index + 1 : epNum,
        name: epTitle,
        url: epHref,
        data: `${epHref}see/`,
      });
    });
    return {
      url,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, url) : undefined,
      year: year !== undefined && !Number.isNaN(year) ? year : undefined,
      data: url,
      type: 'TvSeries',
      episodes,
    };
  }

  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: year !== undefined && !Number.isNaN(year) ? year : undefined,
    data: `${url.replace(/\/$/, '')}/see/`,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  if (!data) return [];
  const $ = cheerio.load(await fetchHtml(data, `${MAIN_URL}/`));
  const streams: StreamResult[] = [];
  const servers = $('div.secContainer ul.serversList li[data-src]').toArray();
  for (const li of servers) {
    const vServer = $(li).attr('data-src')?.trim();
    if (!vServer) continue;
    try {
      const serverHtml = await fetchHtml(vServer, `${MAIN_URL}/`);
      const $$ = cheerio.load(serverHtml);
      const iframe = $$('iframe').first().attr('src')?.trim() ?? '';
      if (!iframe) continue;
      try {
        const extracted = await extractStream(resolveUrl(iframe, vServer), `${MAIN_URL}/`);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${iframe}`);
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] failed to load server: ${vServer}`);
    }
  }
  return streams;
}

export const esheaqScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
