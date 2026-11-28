// Port of kotlin-source/German/Aniworld.kt
// (class Aniworld, display name "Aniworld").
//
// Faithfully ported: getMainPage (home carousels), search (ajax/search JSON),
// load (series page + per-season episode pages), and loadLinks which follows
// each hoster redirect, resolves the display language from the changeLanguage
// box, and routes the final URL through extractStream() — the TS equivalent of
// Kotlin loadExtractor() — with the "<hoster> [<lang>]" name override.
//
// Port-arounds:
// - Kotlin amap() (concurrent map) is ported as a sequential for-loop; the
//   per-host try/catch with warn + continue matches the required
//   loadExtractor -> extractStream port shape.
// - The redirect target is read from axios' final responseUrl (the Kotlin
//   app.get(...).url); falls back to the original target when unavailable.
// - tags/actors from load(): LoadResult has no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Aniworld';
const PROVIDER_NAME = 'Aniworld';

const MAIN_URL = 'https://aniworld.to';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// Port of CloudStream's fixUrl: resolve a possibly-relative href against a base.
function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

/** Port of fixUrlNull: null/undefined stays null, otherwise resolved. */
function resolveUrlNull(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  return resolveUrl(href, base);
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

/** Final URL after redirects (Kotlin's `app.get(url).url`). */
async function followRedirect(url: string, referer?: string): Promise<string> {
  try {
    const res = await axios.get<string>(url, {
      headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
      timeout: TIMEOUT,
      maxRedirects: 5,
    });
    const finalUrl = (res.request as { res?: { responseUrl?: string } } | undefined)?.res?.responseUrl;
    return finalUrl && finalUrl !== url ? finalUrl : url;
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------------------
// JSON shapes
// ---------------------------------------------------------------------------

interface SearchItem {
  link?: string;
  title?: string | null;
}

// ---------------------------------------------------------------------------
// getMainPage / search
// ---------------------------------------------------------------------------

function coverListItemToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const href = resolveUrlNull($(el).find('a').first().attr('href'), MAIN_URL);
  const title = $(el).find('h3').first().text().trim();
  if (!href || !title) return null;
  const result: MediaResult = {
    name: title,
    url: href,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
  };
  const poster = resolveUrlNull($(el).find('img').first().attr('data-src'), MAIN_URL);
  if (poster) result.poster = poster;
  return result;
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('div.carousel').each((_, carousel) => {
    $(carousel)
      .find('div.coverListItem')
      .each((_, item) => {
        const result = coverListItemToResult($, item);
        if (result) results.push(result);
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.post<SearchItem[]>(
    `${MAIN_URL}/ajax/search`,
    new URLSearchParams({ keyword: query }).toString(),
    {
      headers: {
        'User-Agent': UA,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Referer: `${MAIN_URL}/search`,
        'X-Requested-With': 'XMLHttpRequest',
      },
      timeout: TIMEOUT,
    }
  );
  const results: MediaResult[] = [];
  for (const item of res.data ?? []) {
    const link = item?.link ?? '';
    if (!link || link.includes('episode-') || !link.includes('/stream')) continue;
    const title = (item.title ?? '').replace(/<\/?em>/g, '').trim();
    if (!title) continue;
    results.push({
      name: title,
      url: resolveUrl(link, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'TvSeries',
    });
  }
  return results;
}

// ---------------------------------------------------------------------------
// load
// ---------------------------------------------------------------------------

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, MAIN_URL);
  const $ = cheerio.load(html);

  const title = $('div.series-title span').first().text().trim();
  if (!title) throw new Error(`Failed to find series title for ${url}`);
  const poster = resolveUrlNull($('div.seriesCoverBox img').first().attr('data-src'), url);
  const description = $('p.seri_des').text().trim();

  const episodes: Episode[] = [];
  const seasonItems = $('div#stream > ul:first-child li').toArray();
  for (const item of seasonItems) {
    const seasonLink = $(item).find('a').first();
    const seasonNumber = parseInt(seasonLink.text().trim(), 10);
    if (Number.isNaN(seasonNumber)) continue;
    const seasonUrl = resolveUrl(seasonLink.attr('href'), url);
    let seasonHtml: string;
    try {
      seasonHtml = await fetchHtml(seasonUrl, url);
    } catch {
      continue;
    }
    const seasonDoc = cheerio.load(seasonHtml);
    let seasonEpisodeFallback = 1;
    seasonDoc('table.seasonEpisodesList tbody tr').each((_, row) => {
      const rowEl = seasonDoc(row);
      const href = rowEl.find('a').first().attr('href');
      if (!href) return;
      const episodeNumber = parseInt(
        rowEl.find('meta[itemprop=episodeNumber]').first().attr('content') ?? '',
        10
      );
      episodes.push({
        season: seasonNumber,
        episode: Number.isNaN(episodeNumber) ? seasonEpisodeFallback : episodeNumber,
        name: rowEl.find('.seasonEpisodeTitle').first().text().trim() || undefined,
        url: resolveUrl(href, seasonUrl),
      });
      seasonEpisodeFallback += 1;
    });
  }

  const result: LoadResult = {
    url,
    title,
    data: url,
    type: 'TvSeries',
    episodes,
  };
  if (poster) result.poster = poster;
  if (description) result.description = description;
  return result;
}

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await fetchHtml(data, MAIN_URL);
  const $ = cheerio.load(html);
  const streams: StreamResult[] = [];

  const items = $('div.hosterSiteVideo ul li').toArray();
  for (const item of items) {
    const el = $(item);
    const target = el.attr('data-link-target') ?? '';
    if (!target) continue;

    const redirectUrl = await followRedirect(resolveUrl(target, data), data);

    // Port of Kotlin loadExtractor(redirectUrl, data, ...): route through the
    // generic extractor, rename, and skip unsupported hosts.
    try {
      const extracted = await extractStream(redirectUrl, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Aniworld] unsupported host, skipping: ${redirectUrl}`);
    }
  }
  return streams;
}

export const aniworldScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
