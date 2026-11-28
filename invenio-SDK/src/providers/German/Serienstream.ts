// Port of kotlin-source/German/Serienstream.kt
// (class Serienstream, display name "Serienstream").
//
// Faithfully ported: getMainPage (beliebte-serien sections), search
// (suche?term=...), load (show header metadata + per-season episode rows with
// the onclick-parsed episode links), and loadLinks which follows each
// data-play-url redirect and routes the final URL through extractStream() —
// the TS equivalent of Kotlin loadExtractor() — with the
// "<provider> [<language>]" name override.
//
// Port-arounds:
// - Kotlin amap() (concurrent map) is ported as a sequential for-loop; the
//   per-host try/catch with warn + continue matches the required
//   loadExtractor -> extractStream port shape.
// - The redirect target is read from axios' final responseUrl (the Kotlin
//   app.get(...).url); falls back to the original URL when unavailable.
// - trailer/actors/genres from load(): LoadResult has no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Serienstream';
const PROVIDER_NAME = 'Serienstream';

const MAIN_URL = 'https://serienstream.to';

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
// getMainPage / search
// ---------------------------------------------------------------------------

function showCardToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const href = resolveUrlNull($(el).find('a').first().attr('href'), MAIN_URL);
  const title = $(el).find('img').first().attr('alt')?.trim();
  if (!href || !title) return null;
  const result: MediaResult = {
    name: title,
    url: href,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
  };
  const posterEl = $(el).find('img').first();
  const poster = resolveUrlNull(posterEl.attr('data-src') || posterEl.attr('src'), MAIN_URL);
  if (poster) result.poster = poster;
  return result;
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/beliebte-serien`, MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('.popular-page > div').each((_, section) => {
    $(section)
      .find('a.show-card')
      .each((_, card) => {
        const result = showCardToResult($, card);
        if (result) results.push(result);
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/suche?term=${encodeURIComponent(query)}&tab=shows`, MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('.results-group .card').each((_, card) => {
    const result = showCardToResult($, card);
    if (result) results.push(result);
  });
  return results;
}

// ---------------------------------------------------------------------------
// load
// ---------------------------------------------------------------------------

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, MAIN_URL);
  const $ = cheerio.load(html);

  const metaContainer = $('.show-header-wrapper .container-fluid > div').first();
  const title = metaContainer.find('h1').first().text().trim();
  if (!title) throw new Error('Failed to find series title');
  const poster = resolveUrlNull(metaContainer.find('img').first().attr('data-src'), url);
  const description = metaContainer.find('.description-text').text().trim();

  const episodes: Episode[] = [];
  const seasonLinks = $('#season-nav ul > li a').toArray();
  for (const link of seasonLinks) {
    const seasonNumber = parseInt($(link).text().trim(), 10);
    if (Number.isNaN(seasonNumber)) continue;
    const seasonUrl = resolveUrl($(link).attr('href'), url);
    let seasonHtml: string;
    try {
      seasonHtml = await fetchHtml(seasonUrl, url);
    } catch {
      continue;
    }
    const seasonDoc = cheerio.load(seasonHtml);
    let seasonEpisodeFallback = 1;
    seasonDoc('.episode-section .episode-row').each((_, row) => {
      const rowEl = seasonDoc(row);
      // Port of the Kotlin onclick parse: substringAfter("=").trim('\'').
      const onclick = rowEl.attr('onclick') ?? '';
      const episodeLink = onclick.substring(onclick.indexOf('=') + 1).replace(/^'+|'+$/g, '');
      if (!episodeLink) return;
      const episodeNumber = parseInt(rowEl.find('.episode-number-cell').first().text().trim(), 10);
      const name = rowEl
        .find('.episode-title-cell > *')
        .toArray()
        .map((child) => seasonDoc(child).text().trim())
        .join(' - ');
      episodes.push({
        season: seasonNumber,
        episode: Number.isNaN(episodeNumber) ? seasonEpisodeFallback : episodeNumber,
        name: name || undefined,
        url: episodeLink,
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

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await fetchHtml(data, MAIN_URL);
  const $ = cheerio.load(html);
  const streams: StreamResult[] = [];

  const buttons = $('.link-wrapper > button').toArray();
  for (const button of buttons) {
    const el = $(button);
    const streamUrl = resolveUrl(el.attr('data-play-url'), data);
    if (!streamUrl) continue;

    const redirectedStreamUrl = await followRedirect(streamUrl, data);

    // Port of Kotlin loadExtractor(redirectedStreamUrl, data, ...): route
    // through the generic extractor, rename, and skip unsupported hosts.
    try {
      const extracted = await extractStream(redirectedStreamUrl, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Serienstream] unsupported host, skipping: ${redirectedStreamUrl}`);
    }
  }
  return streams;
}

export const serienstreamScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
