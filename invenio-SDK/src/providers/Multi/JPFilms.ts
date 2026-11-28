// Port of kotlin-source/Multi/JPFilms.kt
// (class JPFilms, display name "JPFilms").
//
// Faithfully ported: getMainPage (movies/tv-series sections with sort
// variants, article.group cards), search (/search?q= with page support),
// load (cls-info-title/poster/prose metadata, year/duration/rating regexes,
// tv-series detection via cls-crumb, watch-url episodes 1..N with ?ep=
// params, movie watchUrl data), loadLinks (ep= param, __next_f push-blob
// sources_url extraction with episode-specific then generic fallback,
// sources API file field => baseFile/index.json direct M3U8 link).
//
// Port-arounds:
// - No loadExtractor usage in Kotlin loadLinks: the stream URL is returned
//   directly as an M3U8 ExtractorLink, so no extractStream routing here.
// - Score/actors/tags/recommendations from load(): LoadResult has no such
//   fields, dropped.
// - Jsoup :matches()/:contains() selectors replaced with plain cheerio
//   selectors + regex filtering.
// - TS getMainPage(page?) flattens the first mainPage section (movies latest)
//   only; section navigation has no TS equivalent.
// - Series episodes default to season 1 (Kotlin newEpisode sets episode only).
// - CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
//   requiresCloudflare: true, all GETs go through cfFetch from
//   src/cloudflare/fetch.js instead of axios.get.

import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'JPFilms';
const PROVIDER_NAME = 'JPFilms';

const MAIN_URL = 'https://kodasusaka.com';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function fixUrlNull(href: string | undefined | null, base: string = MAIN_URL): string | undefined {
  if (!href) return undefined;
  const trimmed = href.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(trimmed, base).href;
  } catch {
    return undefined;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: {
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cardToResult($: cheerio.CheerioAPI, el: unknown, type: string): MediaResult | null {
  const card = $(el as never);
  const title = card.find('h3').first().text().trim();
  if (!title) return null;
  const href = card.find('a').first().attr('href');
  if (!href) return null;
  const poster = fixUrlNull(card.find('img').first().attr('src'));
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type,
    poster,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/movies`));
  const results: MediaResult[] = [];
  $('article.group').each((_, el) => {
    const item = cardToResult($, el, 'Movie');
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/search?q=${encodeURIComponent(query)}`
      : `${MAIN_URL}/search?q=${encodeURIComponent(query)}&page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('article.group').each((_, el) => {
    const item = cardToResult($, el, 'Movie');
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const title = $('h1.cls-info-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = fixUrlNull($('.cls-poster-lg img').first().attr('src'));
  const description = $('.cls-prose').first().text().trim() || undefined;

  const yearText = /(\d+)/.exec($("a.cls-badge[href*='/year/']").text())?.[1];

  const isTvSeries = $("nav.cls-crumb a[href*='/tv-series']").length > 0;
  const watchPath = $('a.cls-btn-watch').first().attr('href')?.trim();
  if (!watchPath) throw new Error(`[${PROVIDER_ID}] no watch url found at ${url}`);
  const watchUrl = resolveUrl(watchPath, MAIN_URL);

  if (isTvSeries) {
    const epBadge = $('.cls-badge.cls-badge-ep').first().text();
    const totalEpisodes = /(\d+)/.exec(epBadge)?.[1] ? parseInt(/(\d+)/.exec(epBadge)?.[1] as string, 10) : 1;
    const episodes: Episode[] = [];
    for (let epNum = 1; epNum <= totalEpisodes; epNum++) {
      const epUrl = epNum === 1 ? watchUrl : `${watchUrl}?ep=${epNum}`;
      episodes.push({
        season: 1,
        episode: epNum,
        name: `Episode ${epNum}`,
        url: epUrl,
        data: epUrl,
      });
    }
    return {
      url,
      title,
      description,
      poster,
      year: yearText ? parseInt(yearText, 10) : undefined,
      data: url,
      type: 'TvSeries',
      episodes,
    };
  }

  return {
    url,
    title,
    description,
    poster,
    year: yearText ? parseInt(yearText, 10) : undefined,
    data: watchUrl,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const epParam = /ep=(\d+)/.exec(data)?.[1] ? parseInt(/ep=(\d+)/.exec(data)?.[1] as string, 10) : 1;
  const html = await fetchHtml(data, data);

  const nextData = [...html.matchAll(/self\.__next_f\.push\(\[1,"(.*)"]\)/g)]
    .map((m) => m[1] ?? '')
    .join('')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');

  const scriptData = nextData.includes('"sources_url":') ? nextData : html;
  const epPattern = new RegExp(
    `\\{"id":\\d+,"name":"[^"]*","slug":"[^"]*","lang":"[^"]*","season":\\d+,"number":${epParam},"sources_url":"([^"]+)`
  );
  const epMatch = epPattern.exec(scriptData);
  const genericMatch = /"sources_url":"([^"]+)"/.exec(scriptData);
  const rawSources = epMatch?.[1] ?? genericMatch?.[1];
  if (!rawSources) return [];

  const sourcesUrl = rawSources.replace(/\\\//g, '/');
  const apiRes = await cfFetch(sourcesUrl, {
    headers: { ...HEADERS, Referer: data, Origin: MAIN_URL },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const apiText = typeof apiRes.data === 'string' ? apiRes.data : String(apiRes.data ?? '');
  const rawFile = /"file"\s*:\s*"([^"]+)"/.exec(apiText)?.[1];
  if (!rawFile) return [];
  const baseFile = rawFile.replace(/\\\//g, '/').replace(/\/$/, '');
  const streamUrl = `${baseFile}/index.json`;

  return [
    {
      url: streamUrl,
      quality: 'Unknown',
      type: 'hls',
      headers: { Referer: `${MAIN_URL}/`, Origin: MAIN_URL },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const jpFilmsScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
