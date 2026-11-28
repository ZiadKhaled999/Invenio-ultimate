// Port of kotlin-source/Multi/Dubbindo.kt
// (class Dubbindo, display name "Dubbindo").
//
// Faithfully ported: getMainPage (?page_id= pagination cards
// div.container div.col-md-3), search (/search vs /page/N/search,
// div.col-md-12 cards), load (h1/og:image/watch-video-description),
// loadLinks (distinct .mp4 URLs from script contents, (\d{3,4})p
// quality parse, Referer header, [] when none found).
// Status note (verified 2026-10-07): site live 200.
//
// Port-arounds:
// - TS getMainPage(page?) flattens the FIRST mainPage section
//   (/videos/latest) only; the three-section model and horizontal-image
//   flag have no TS equivalent (getMainPage takes no section).
// - Kotlin Log.d debug lines have no TS equivalent, dropped.
// - tags/duration/recommendations from load(): LoadResult has no such
//   fields, dropped.
// - No extractStream: Kotlin returns direct .mp4 extractor links, so TS
//   returns direct StreamResults without host routing.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Dubbindo';
const PROVIDER_NAME = 'Dubbindo';

const MAIN_URL = 'https://www.dubbindo.site';
const LATEST_SECTION = `${MAIN_URL}/videos/latest`;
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

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${LATEST_SECTION}?page_id=${page}`));
  const results: MediaResult[] = [];
  $('div.container div.col-md-3').each((_, el) => {
    const title = $(el).find('a h4').first().text().trim();
    const href = $(el).find('a').first().attr('href');
    if (!href || !title) return;
    const poster = $(el).find('img').first().attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'AsianDrama',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const q = encodeURIComponent(query);
  const url = page === 1 ? `${MAIN_URL}/search?keyword=${q}` : `${MAIN_URL}/page/${page}/search?keyword=${q}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.col-md-12').each((_, el) => {
    const title = $(el).find('h4').first().text().trim();
    const href = $(el).find('a').first().attr('href');
    if (!href || !title) return;
    const poster = $(el).find('img').first().attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'AsianDrama',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').first().attr('content')?.trim();
  const plot = $('div.watch-video-description p').first().text().trim() || undefined;
  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'AsianDrama',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  if (!data) return [];
  const $ = cheerio.load(await fetchHtml(data));
  const scripts = $('script')
    .toArray()
    .map((el) => $(el).html() ?? '');
  const found = new Set<string>();
  for (const script of scripts) {
    const matches = script.matchAll(/https?:\/\/[^\s'"]+\.mp4/g);
    for (const m of matches) {
      if (m[0]) found.add(m[0]);
    }
  }
  if (found.size === 0) return [];

  const streams: StreamResult[] = [];
  for (const mp4Url of found) {
    const qMatch = /(\d{3,4})p/i.exec(mp4Url);
    streams.push({
      url: mp4Url,
      quality: qMatch?.[1] ? `${qMatch[1]}p` : 'Unknown',
      type: 'mp4',
      headers: { Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const dubbindoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'id',
  types: ['AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
