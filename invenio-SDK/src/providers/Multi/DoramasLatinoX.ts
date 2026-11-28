// Port of kotlin-source/Multi/DoramasLatinoX.kt
// (class DoramasLatinoX, display name "DoramasLatinoX").
//
// Faithfully ported: getMainPage (/page/N/ pagination, article.item
// cards), search (/?s= vs /page/N/?s=, div.result-item article cards),
// load (h1/og:image/og:description/year, ul.episodios S-E episodes),
// loadLinks (dooplay_player_option => dooplayer v2 JSON embed_url
// (\/ unescape) => embed page iframe => extractStream).
// Status note (verified 2026-10-07): site live 200, search returns
// result-item cards.
//
// Port-arounds:
// - TS getMainPage(page?) flattens the FIRST mainPage section
//   (/movies/) only; the 15-section list has no TS equivalent.
// - Kotlin supportedTypes is {AsianDrama} but per-item card responses
//   use TvType.Movie/TvSeries by CSS class; TS MediaResult.type is
//   'AsianDrama' for all cards, while LoadResult.type is honest
//   ('TvSeries' with episodes[] or 'Movie').
// - Kotlin newEpisode season/episode default to 0-ish parsing => TS
//   defaults S-E to 1-1 on parse failure.
// - Kotlin loadExtractor(...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped (sequential
//   for-loop instead of forEach).
// - actors/trailer/ratings/duration/recommendations/tags from load(),
//   and per-episode thumbnails (Episode has no poster field): dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'DoramasLatinoX';
const PROVIDER_NAME = 'DoramasLatinoX';

const MAIN_URL = 'https://doramafox.es';
const FIRST_SECTION = `${MAIN_URL}/movies/`;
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

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? FIRST_SECTION : `${FIRST_SECTION.replace(/\/$/, '')}/page/${page}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('article.item').each((_, el) => {
    const title = $(el).find('div.data h3 a').first().text().trim();
    const href = $(el).find('div.poster a').first().attr('href');
    if (!href || !title) return;
    const poster =
      $(el).find('div.poster img').first().attr('src')?.trim() ||
      $(el).find('div.poster img').first().attr('data-src')?.trim();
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
  const url = page === 1 ? `${MAIN_URL}/?s=${q}` : `${MAIN_URL}/page/${page}/?s=${q}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.result-item article').each((_, el) => {
    const titleEl = $(el).find('div.details div.title a').first();
    const title = titleEl.text().trim();
    const href = titleEl.attr('href');
    if (!href || !title) return;
    const poster = $(el).find('div.image div.thumbnail img').first().attr('src')?.trim();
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
  const plot = $('meta[property="og:description"]').first().attr('content')?.trim() || undefined;
  const yearText = $('div.extra span').first().text().trim();
  const year = yearText ? parseInt(yearText, 10) : undefined;

  if ($('ul.episodios').length > 0) {
    const episodes: Episode[] = [];
    $('ul.episodios a').each((_, el) => {
      const href = $(el).attr('href');
      if (!href) return;
      const numText = $(el).find('div.numerando').first().text().trim();
      const parts = numText.split('-');
      const season = parts[0]?.trim() ? parseInt(parts[0].trim(), 10) : 1;
      const episode = parts[1]?.trim() ? parseInt(parts[1].trim(), 10) : 1;
      const epTitle =
        $(el)
          .find('div.episodiotitle')
          .first()
          .contents()
          .toArray()
          .map((n) => (n.type === 'text' ? $(n).text() : ''))
          .join('')
          .trim() || undefined;
      episodes.push({
        season: Number.isNaN(season) ? 1 : season,
        episode: Number.isNaN(episode) ? 1 : episode,
        name: epTitle,
        url: resolveUrl(href, url),
        data: resolveUrl(href, url),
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
    data: url,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  if (!data) return [];
  const $ = cheerio.load(await fetchHtml(data, data));
  const streams: StreamResult[] = [];
  const options = $('li.dooplay_player_option[data-post]').toArray();
  for (const option of options) {
    const post = $(option).attr('data-post')?.trim() ?? '';
    const type = $(option).attr('data-type')?.trim() ?? '';
    const nume = $(option).attr('data-nume')?.trim() ?? '';
    if (!post) continue;
    const apiUrl = `${MAIN_URL}/wp-json/dooplayer/v2/${post}/${type}/${nume}`;
    let embedUrl = '';
    try {
      const apiRes = await axios.get<string>(apiUrl, {
        headers: { 'User-Agent': UA, Referer: data },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const apiText = typeof apiRes.data === 'string' ? apiRes.data : String(apiRes.data ?? '');
      try {
        const parsed = JSON.parse(apiText) as { embed_url?: string };
        embedUrl = (parsed.embed_url ?? '').replace(/\\\//g, '/').trim();
      } catch {
        continue;
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] failed to load player api: ${apiUrl}`);
      continue;
    }
    if (!embedUrl) continue;
    let target = embedUrl;
    try {
      const embedHtml = await fetchHtml(embedUrl, data);
      const $$ = cheerio.load(embedHtml);
      const iframe = $$('iframe').first().attr('src')?.trim();
      if (iframe) target = resolveUrl(iframe, embedUrl);
    } catch {
      console.warn(`[${PROVIDER_ID}] failed to load embed: ${embedUrl}`);
    }
    try {
      const extracted = await extractStream(target, embedUrl);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
    }
  }
  return streams;
}

export const doramasLatinoXScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'mx',
  types: ['AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
