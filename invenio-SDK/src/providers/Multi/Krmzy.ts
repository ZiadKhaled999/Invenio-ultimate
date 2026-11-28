// Port of kotlin-source/Multi/Krmzy.kt
// (class Krmzy, display name "Krmzy").
//
// Faithfully ported: getMainPage (article.postEp/article.post block-post
// cards, /page/N pagination), search (/search/<query>/), load (h1 title,
// og:image poster, div.story plot, year/tags/score/duration selectors,
// series detection via article.postEp block-post, per-episode anchors with
// data from div.episodeNum, movie fallback data "<url>see/"), loadLinks
// (fullscreen-clickable intermediate page, ul.serversList li routing:
// direct http, ok.ru embed, turkvearab, iplayerhls Red, direct Pro m3u8
// with qesen.net referer, arabveturk fallback, plus iframe fallback).
//
// Port-arounds:
// - Kotlin loadExtractor(url, ...) => TS extractStream(url, referer);
//   unsupported hosts (e.g. ok.ru) are caught, warned, and skipped.
// - Kotlin forEach => TS sequential for-loop with try/catch.
// - Score/actors/tags from load(): LoadResult has no such fields, dropped.
// - Series episodes set season 1 by default (Kotlin newEpisode sets episode
//   only); episode data mirrors the episode href.
// - loadLinks(data, season?, episode?): when season/episode are given and
//   data is the series page URL, the matching episode page is resolved first
//   (Kotlin passes per-episode hrefs directly via newEpisode).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Krmzy';
const PROVIDER_NAME = 'Krmzy';

const MAIN_URL = 'https://krmzy.org';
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

function posterFromStyle(style: string | undefined): string | undefined {
  if (!style) return undefined;
  const after = style.split('url(')[1];
  if (!after) return undefined;
  const raw = after.split(');')[0]?.replace(/['"]/g, '').trim();
  return fixUrlNull(raw);
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const title = card.find('div.title').first().text().trim();
  if (!title) return null;
  const href = card.find('a').first().attr('href');
  if (!href) return null;
  const poster = posterFromStyle(card.find('div.imgSer, div.imgBg').first().attr('style'));
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/` : `${MAIN_URL}//page/${page}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('article.postEp div.block-post, article.post div.block-post').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search/${encodeURIComponent(query)}/`));
  const results: MediaResult[] = [];
  $('div.block-post').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = fixUrlNull($('meta[property=og:image]').first().attr('content'));
  const description = $('div.story').first().text().trim() || undefined;
  const yearText = $('div.extra span.C a').first().text().trim();
  const year = /^\d{4}$/.test(yearText) ? parseInt(yearText, 10) : undefined;

  const hasSeries = $('article.postEp div.block-post').length > 0;

  if (hasSeries) {
    const episodes: Episode[] = [];
    $('article.postEp div.block-post').each((_, el) => {
      const block = $(el);
      const epTitle = block.find('a').first().attr('title')?.trim();
      const href = block.find('a').first().attr('href');
      if (!epTitle || !href) return;
      const epNum = block.find('div.episodeNum span + span').first().text().trim()
        ? parseInt(block.find('div.episodeNum span + span').first().text().trim(), 10)
        : undefined;
      episodes.push({
        season: 1,
        episode: epNum ?? 0,
        name: epTitle,
        url: resolveUrl(href, url),
        data: resolveUrl(href, url),
      });
    });
    return {
      url,
      title,
      description,
      poster,
      year,
      data: url,
      type: 'TvSeries',
      episodes,
    };
  }

  const base = url.endsWith('/') ? url : `${url}/`;
  return {
    url,
    title,
    description,
    poster,
    year,
    data: `${base}see/`,
    type: 'Movie',
  };
}

async function resolveEpisodePage(data: string, episode?: number): Promise<string> {
  if (episode === undefined) return data;
  if (/\/see\/?$/.test(data)) return data;
  try {
    const $ = cheerio.load(await fetchHtml(data));
    const blocks = $('article.postEp div.block-post').toArray();
    if (blocks.length === 0) return data;
    for (const el of blocks) {
      const block = $(el);
      const epNum = block.find('div.episodeNum span + span').first().text().trim()
        ? parseInt(block.find('div.episodeNum span + span').first().text().trim(), 10)
        : undefined;
      if (epNum === episode) {
        const href = block.find('a').first().attr('href');
        if (href) return resolveUrl(href, data);
      }
    }
  } catch {
    // fall through to raw data
  }
  return data;
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  void season;
  const target = await resolveEpisodePage(data, episode);
  const doc = cheerio.load(await fetchHtml(target));

  const videoServer = doc('a.fullscreen-clickable').first().attr('href')?.trim() ?? '';
  if (!videoServer) return [];
  const player = cheerio.load(await fetchHtml(resolveUrl(videoServer, target), `${MAIN_URL}/`));

  const streams: StreamResult[] = [];

  const items = player('ul.serversList li').toArray();
  for (const el of items) {
    const li = player(el);
    const vServer = (li.attr('data-server') ?? '').trim();
    const vName = (li.attr('data-name') ?? '').trim();
    if (!vServer) continue;
    try {
      if (vServer.includes('http')) {
        const extracted = await extractStream(vServer, `${MAIN_URL}/`);
        for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
      } else if (/ok/i.test(vName)) {
        const okUrl = `https://ok.ru/videoembed/${vServer}`;
        try {
          const extracted = await extractStream(okUrl, `${MAIN_URL}/`);
          for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${okUrl}`);
        }
      } else if (/arab/i.test(vName)) {
        const embedUrl = `https://v.turkvearab.com/embed-${vServer}.html`;
        try {
          const extracted = await extractStream(embedUrl, `${MAIN_URL}/`);
          for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
        }
      } else if (/red/i.test(vName)) {
        const embedUrl = `https://iplayerhls.com/e/${vServer}`;
        try {
          const extracted = await extractStream(embedUrl, `${MAIN_URL}/`);
          for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
        }
      } else if (/pro/i.test(vName)) {
        streams.push({
          url: `https://w.larhu.website/hls/${vServer}.m3u8`,
          quality: 'Unknown',
          type: 'hls',
          headers: { Referer: 'https://qesen.net/' },
          subtitles: [],
          provider: PROVIDER_ID,
        });
      } else {
        const embedUrl = `https://arabveturk.com/embed-${vServer}.html`;
        try {
          const extracted = await extractStream(embedUrl, `${MAIN_URL}/`);
          for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
        }
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${vServer}`);
    }
  }

  const iframeSrc = player('iframe').first().attr('src')?.trim();
  if (iframeSrc) {
    const iframeUrl = resolveUrl(iframeSrc, target);
    try {
      const extracted = await extractStream(iframeUrl, `${MAIN_URL}/`);
      for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${iframeUrl}`);
    }
  }

  return streams;
}

export const krmzyScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
