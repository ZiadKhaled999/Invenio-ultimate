// Port of kotlin-source/German/KellerKino.kt
// (class KellerKino, display name "Kellerkino").
//
// Faithfully ported: getMainPage (top-strip + movie-list-section), search
// (paginated search), load (movie detail + iframe link array as JSON data),
// and loadLinks which routes each iframe URL through extractStream().
//
// Port-arounds:
// - Kotlin loadExtractor(url, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin parseJson<Links>(data) => TS JSON.parse; data is stored as a JSON
//   array of iframe URLs.
// - addScore/addActors/addImdbId from load(): LoadResult has no such fields,
//   dropped.

// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all GETs go through cfFetch from
// src/cloudflare/fetch.js instead of axios.get.
import * as cheerio from 'cheerio';
import { cfFetch } from '../../cloudflare/fetch.js';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'KellerKino';
const PROVIDER_NAME = 'Kellerkino';

const MAIN_URL = 'https://www.kellerkino.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf sections from the Kotlin source

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function resolveUrlNull(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  return resolveUrl(href, base);
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: {
      'User-Agent': UA,
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(MAIN_URL, MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];

  $('section.top-strip, section.movie-list-section').each((_, section) => {
    $(section)
      .find('a.top-cover, a.movie-thumb')
      .each((_, movie) => {
        const title = $(movie).find('img').attr('alt')?.trim() || '';
        const href = $(movie).attr('href');
        const posterSrc = $(movie).find('img').attr('src');
        const posterDataSrc = $(movie).find('img').attr('data-dmt-theme-src');
        if (!href || !title) return;
        results.push({
          name: title,
          url: resolveUrl(href, MAIN_URL),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Movie',
          poster: resolveUrlNull(posterSrc || posterDataSrc, MAIN_URL) ?? undefined,
        });
      });
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/seite/${page}/?s=${encodeURIComponent(query)}`, MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('article.movie-card').each((_, card) => {
    const title = $(card).find('h2').text().trim();
    const href = $(card).find('h2 a').attr('href');
    const poster = $(card).find('.movie-thumb img').attr('src');
    if (!href || !title) return;
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: resolveUrlNull(poster, MAIN_URL) ?? undefined,
    });
  });
  return results;
}

interface LinkData {
  links: string[];
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, MAIN_URL);
  const $ = cheerio.load(html);

  const detailsContainer = $('article.movie-detail');
  const details = $('.info-list > div')
    .toArray()
    .reduce<Record<string, string>>((acc, el) => {
      const key = $(el).find('dt').text().trim().replace(/:$/, '');
      const val = $(el).find('dd').text();
      acc[key] = val;
      return acc;
    }, {});

  const title = detailsContainer.find('h1').text().trim();
  const poster = resolveUrlNull($('div.poster-box img').first().attr('src'), url);
  const description = $('section.movie-description').text().trim() || undefined;
  const year = details['Jahr'] ? parseInt(details['Jahr'], 10) : undefined;

  const links: string[] = [];
  $('iframe').each((_, el) => {
    const src = $(el).attr('src');
    if (src) links.push(src);
  });

  return {
    url,
    title,
    description: description || undefined,
    poster: poster ?? undefined,
    year: Number.isNaN(year ?? 0) ? undefined : year,
    data: JSON.stringify(links),
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let links: string[];
  try {
    const parsed = JSON.parse(data);
    links = Array.isArray(parsed) ? parsed : ((parsed as LinkData).links ?? []);
  } catch {
    return [];
  }

  const streams: StreamResult[] = [];
  for (const link of links) {
    try {
      const extracted = await extractStream(link, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[KellerKino] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const kellerKinoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
