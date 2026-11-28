// Port of kotlin-source/Arabic/tuniflix.kt
// (class Tuniflix, display name "Tuni flix").
//
// Faithfully ported: getMainPage (5 paged sections), search (/?s=),
// load (SeasonBx seasons + TPTblCn rows, movie fallback), loadLinks
// (depth-3 recursive iframe collection with trembed/trid internal
// routing, SmartPlayer AES path, else extractStream).
//
// Port-arounds:
// - The custom SmartPlayer AES-CBC extractor (javax.crypto, IV
//   brute-force over api/v1/video) is Android-crypto-specific and NOT
//   ported; #/id= embeds fall through to extractStream with warn+skip.
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - Tags/year from load(): year kept, tags dropped (no LoadResult field).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Tuniflix';
const PROVIDER_NAME = 'Tuni flix';

const MAIN_URL = 'https://tuniflix.site';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: string[] = [
  `${MAIN_URL}/movies/page/`,
  `${MAIN_URL}/series/page/`,
  `${MAIN_URL}/tg/tunisian-movies/page/`,
  `${MAIN_URL}/tg/arabic-movies/page/`,
  `${MAIN_URL}/tg/turkish-series/page/`,
];

function fixPoster(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim();
  if (s.startsWith('//')) return `https:${s}`;
  return s;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  const s = href.trim();
  if (s.startsWith('//')) return `https:${s}`;
  try {
    return new URL(s, base).href;
  } catch {
    return s;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: referer ?? MAIN_URL },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cardToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const a = $(el).find('a[href]').first();
  const href = a.attr('href');
  const title = $(el).find('.Title').first().text().trim();
  if (!href || !title) return null;
  const img = $(el).find('.Image img').first();
  const poster = fixPoster(img.attr('data-src')?.trim() || img.attr('src')?.trim());
  const tpTv = $(el).find('.TpTv').first().text();
  const series = href.includes('/serie/') || /serie/i.test(tpTv);
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: series ? 'TvSeries' : 'Movie',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of SECTIONS) {
    try {
      const $ = cheerio.load(await fetchHtml(`${section}${page}`));
      $('article.TPost.B').each((_, el) => {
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
  $('article.TPost.B').each((_, el) => {
    const r = cardToResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1.Title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const description = $('.Description p').first().text().trim() || undefined;
  const poster =
    fixPoster($('.Image img.TPostBg').first().attr('src')?.trim()) ||
    fixPoster($('.Image img').first().attr('src')?.trim()) ||
    undefined;
  const yearText = $('.Date').first().text();
  const year = parseInt(yearText?.replace(/\D/g, '') ?? '', 10) || undefined;

  const series = url.includes('/serie/') || $('.SeasonBx').length > 0;
  if (!series) {
    return { url, title, description, poster, year, data: url, type: 'Movie' };
  }

  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  const seasonAnchors = $('.SeasonBx .Title a[href]').toArray();
  if (seasonAnchors.length > 0) {
    for (const a of seasonAnchors) {
      const href = $(a).attr('href');
      if (!href) continue;
      const seasonUrl = resolveUrl(href, url);
      try {
        const $$ = cheerio.load(await fetchHtml(seasonUrl));
        const seasonTitle = $$('h1.Title').first().text();
        const seasonNum = parseInt(/Season\s*(\d+)/i.exec(seasonTitle)?.[1] ?? '', 10) || 1;
        $$('.TPTblCn table tr').each((_, tr) => {
          const link = $$(tr).find('a[href]').first();
          const epHref = link.attr('href');
          const epName = $$(tr).find('.MvTbTtl a').first().text().trim() || link.text().trim();
          if (!epHref) return;
          const abs = resolveUrl(epHref, seasonUrl);
          episodes.push({
            season: seasonNum,
            episode: parseInt($$(tr).find('.Num').first().text().replace(/\D/g, ''), 10) || 0,
            name: epName || undefined,
            url: abs,
            data: abs,
          });
        });
      } catch {
        // Skip failed season pages.
      }
    }
  } else {
    $('.TPTblCn table tr').each((_, tr) => {
      const link = $(tr).find('a[href]').first();
      const epHref = link.attr('href');
      const epName = $(tr).find('.MvTbTtl a').first().text().trim() || link.text().trim();
      if (!epHref) return;
      const abs = resolveUrl(epHref, url);
      episodes.push({
        season: 1,
        episode: parseInt($(tr).find('.Num').first().text().replace(/\D/g, ''), 10) || 0,
        name: epName || undefined,
        url: abs,
        data: abs,
      });
    });
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes };
}

function isInternalEmbed(src: string): boolean {
  const low = src.toLowerCase();
  return (
    low.includes('tuniflix.site') || low.includes('trembed') || low.includes('trid') || src.startsWith('/')
  );
}

async function deepSearchIframes(data: string): Promise<string[]> {
  const visited = new Set<string>();
  const collected: string[] = [];
  const queue: Array<{ url: string; depth: number }> = [{ url: data, depth: 0 }];
  while (queue.length > 0) {
    const { url, depth } = queue.shift() as { url: string; depth: number };
    if (depth > 3 || visited.has(url)) continue;
    visited.add(url);
    let html = '';
    try {
      html = await fetchHtml(url);
    } catch {
      continue;
    }
    const $ = cheerio.load(html);
    $('iframe[src], iframe[data-src]').each((_, el) => {
      const raw = $(el).attr('src')?.trim() || $(el).attr('data-src')?.trim();
      if (!raw) return;
      const abs = resolveUrl(raw, url);
      if (visited.has(abs)) return;
      if (isInternalEmbed(abs)) queue.push({ url: abs, depth: depth + 1 });
      else if (!collected.includes(abs)) collected.push(abs);
    });
  }
  return collected;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const iframes = await deepSearchIframes(data);
  const streams: StreamResult[] = [];
  for (const playerUrl of iframes) {
    if (playerUrl.includes('#') || playerUrl.includes('id=')) {
      console.warn(`[${PROVIDER_ID}] SmartPlayer AES embed not portable, trying extractStream: ${playerUrl}`);
    }
    try {
      const extracted = await extractStream(playerUrl, MAIN_URL);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${playerUrl}`);
    }
  }
  return streams;
}

export const tuniflixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
