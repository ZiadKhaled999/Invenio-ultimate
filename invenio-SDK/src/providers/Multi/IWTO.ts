// Port of kotlin-source/Multi/IWTO.kt
// (class IWTO, display name "IWatchOffice").
//
// Faithfully ported: getMainPage (/episodes section + /page/ pagination,
// ul.post-lst li article cards with Season-based Movie/TvSeries split),
// search (Cs-Karma IWTOSearch static JSON index, case-insensitive filter +
// sort by name), load (h1 title with Season-based split; series episodes
// from ul#episode_by_temp; movie data = page url), loadLinks (aa-options
// iframes via extractStream).
//
// Port-arounds:
// - Kotlin mainPage (19 season sections) => TS getMainPage(page?) flattens
//   the default "/episodes" section only (getMainPage takes no section).
// - Kotlin amap()/loadExtractor(...) => TS sequential for-loop with
//   try/catch + extractStream(url, referer); unsupported hosts warned+skipped.
// - Kotlin newEpisode() sets no season/episode numbers => TS parses them
//   from the episode label via /(\d+)\s*x\s*(\d+)/i, falling back to
//   season 1 / episode index+1.
// - recommendations from load(), and per-episode posterUrl (Episode has no
//   poster field): LoadResult has no such fields, dropped.
//
// Status note (verified 2026-10-07): site answers HTTP 403 to both curl and
// Node/axios (bot-mitigation WAF) — code ported fully and faithfully anyway.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'IWTO';
const PROVIDER_NAME = 'IWatchOffice';

const MAIN_URL = 'https://iwatchtheoffice.cc';
const SEARCH_INDEX_URL = 'https://raw.githubusercontent.com/Kraptor123/Cs-Karma/refs/heads/master/IWTOSearch';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface StaticSearchData {
  name: string;
  url: string;
  poster: string;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function isSeriesTitle(title: string): boolean {
  return title.toLowerCase().includes('season');
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const title = card.find('h2').first().text().trim();
  const href = card.find('a.lnk-blk').first().attr('href');
  if (!title || !href) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isSeriesTitle(title) ? 'TvSeries' : 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const section = `${MAIN_URL}/episodes`;
  const url = page <= 1 ? section : `${section.replace(/\/$/, '')}/page/${page}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('ul.post-lst li article').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<StaticSearchData[]>(SEARCH_INDEX_URL, {
    headers: HEADERS,
    timeout: TIMEOUT,
  });
  const index = Array.isArray(res.data) ? res.data : [];
  const q = query.toLowerCase();
  return index
    .filter((item) => typeof item?.name === 'string' && item.name.toLowerCase().includes(q))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((item): MediaResult => {
      const type = isSeriesTitle(item.name) ? 'TvSeries' : 'Movie';
      return {
        name: item.name,
        url: resolveUrl(item.url, MAIN_URL),
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type,
        poster: item.poster ? resolveUrl(item.poster, MAIN_URL) : undefined,
      };
    });
}

function parseSeasonEpisode(label: string, fallbackEpisode: number): { season: number; episode: number } {
  const m = /(\d+)\s*x\s*(\d+)/i.exec(label);
  if (m) {
    const season = parseInt(m[1] ?? '', 10);
    const episode = parseInt(m[2] ?? '', 10);
    if (season > 0 && episode > 0) return { season, episode };
  }
  return { season: 1, episode: fallbackEpisode };
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').first().attr('content');
  const description = $('article.post-single-video div.description').first().text().trim() || undefined;

  if (isSeriesTitle(title)) {
    const episodes: Episode[] = [];
    $('ul#episode_by_temp li').each((idx, li) => {
      const epHref = $(li).find('a.lnk-blk').first().attr('href');
      if (!epHref) return;
      const epName = $(li).find('h2').first().text().trim() || undefined;
      const { season, episode } = parseSeasonEpisode(epName ?? '', idx + 1);
      episodes.push({
        season,
        episode,
        name: epName,
        url: resolveUrl(epHref, url),
        data: resolveUrl(epHref, url),
      });
    });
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

  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data));
  const streams: StreamResult[] = [];
  const iframes = $('aside#aa-options div.video iframe').toArray();
  for (const el of iframes) {
    const raw = $(el).attr('data-src')?.trim() || $(el).attr('src')?.trim();
    if (!raw) continue;
    const link = resolveUrl(raw, data);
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

export const iwtoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
