// Port of kotlin-source/German/FilmpalastProvider.kt
// (class FilmpalastProvider, display name "Filmpalast").
//
// Faithfully ported: getMainPage (news-list articles), search (title search),
// load (detail page with iframe stream links serialized as JSON data), and
// loadLinks which routes each iframe URL through extractStream().
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin fixUrlNull => TS resolveUrlNull.
// - tags/actors/score from load(): LoadResult has no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Filmpalast';
const PROVIDER_NAME = 'Filmpalast';

const MAIN_URL = 'https://filmpalast.to';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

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
      'User-Agent': UA,
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function articleToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const title = $(el).find('a').first().attr('title')?.trim();
  const href = $(el).find('a').first().attr('href');
  const posterPath = $(el).find('img[src^="/files"]').first().attr('src');
  if (!href || !title) return null;
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: posterPath ? `${MAIN_URL}${posterPath}` : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('#content article.liste').each((_, el) => {
    const result = articleToResult($, el);
    if (result) results.push(result);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/search/title/${encodeURIComponent(query)}`);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('#content .glowliste').each((_, el) => {
    const result = articleToResult($, el);
    if (result) results.push(result);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const document = $('#content');

  const title = document.find('h2.rb.bgDark').text().trim();
  const imagePath = document.find('.detail.rb img.cover2').attr('src');
  const description = document.find('span[itemprop=description]').text().trim();
  const details = document.find('#detail-content-list li').text();

  const yearStr = details.split('Veröffentlicht:')[1]?.trim();
  const year = yearStr ? parseInt(yearStr.match(/\d/)?.[0] ?? '0', 10) : undefined;

  // Kotlin load() serializes iframe links as JSON; we store the URL itself
  // and fetch links in loadLinks.
  const loadLinksData: LoadData = { links: [] };

  // For movies, the data contains the iframe src URLs directly.
  document.find('.currentStreamLinks a.iconPlay').each((_, el) => {
    const href = $(el).attr('href') || $(el).attr('data-player-url') || '';
    if (href) {
      loadLinksData.links.push(resolveUrl(href, MAIN_URL));
    }
  });

  return {
    url,
    title: title || 'Unknown',
    description: description || undefined,
    poster: imagePath ? resolveUrl(imagePath, url) : undefined,
    year,
    data: JSON.stringify(loadLinksData),
    type: 'Movie',
  };
}

interface LoadData {
  links: string[];
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let parsed: LoadData;
  try {
    parsed = JSON.parse(data) as LoadData;
  } catch {
    return [];
  }

  const links = parsed.links;
  const streams: StreamResult[] = [];
  for (const link of links) {
    const resolvedLink = resolveUrl(link, MAIN_URL);
    try {
      const extracted = await extractStream(resolvedLink, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Filmpalast] unsupported host, skipping: ${resolvedLink}`);
    }
  }
  return streams;
}

export const filmpalastScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
