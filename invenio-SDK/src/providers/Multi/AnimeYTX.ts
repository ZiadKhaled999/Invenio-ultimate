// Port of kotlin-source/Multi/AnimeYTX.kt
// (class AnimeYTX, display name "AnimeYTX").
//
// Faithfully ported: getMainPage (episode cards on / + anime cards on
// /tv/ sections), load (series-link redirect, title/poster/plot/year
// fallbacks, /tv/ => Anime else AnimeMovie, .aniyt-episode-card/.eplister
// episodes, movie branch), loadLinks (iframe + template/noscript + raw
// mytsumi URL harvest; non-mytsumi via extractStream; mytsumi ?open=1
// data-player-url buttons + download anchors, direct files inline).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Kotlin search() is commented out (base-class no-op): TS search
//   returns [] and documents why; quickSearch-style lookup is unavailable.
// - The hardcoded `cf_clearance` Cookie from Kotlin load() is NOT carried
//   over (expiring credential; Cloudflare solving is out of scope —
//   CODE_OF_CONTRACT.md). Plain requests currently answer HTTP 403, so this
//   provider is registered but BLOCKED ("needs CF solver").
// - Actors/dates/recommendations/ShowStatus from load(): LoadResult has no
//   such fields, dropped. AnimeMovie maps to TS type 'Anime' (no AnimeMovie
//   in the TS MediaType union).
// - TS getMainPage(page?) flattens the homepage episode feed only.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'AnimeYTX';
const PROVIDER_NAME = 'AnimeYTX';

const MAIN_URL = 'https://animeyt.cc';
const TIMEOUT = 10000;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:135.0) Gecko/20100101 Firefox/135.0';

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
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function firstImgSrc(scope: cheerio.Cheerio<AnyNode>): string | undefined {
  const img = scope.find('img').first();
  return img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/` : `${MAIN_URL}/page/${page}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('article.aniyt-episode-card').each((_, el) => {
    const title = $(el).find('.aniyt-episode-body h3 a').first().text().trim();
    const href = $(el).find('a.aniyt-episode-media').first().attr('href');
    if (!href || !title) return;
    const poster = firstImgSrc($(el).find('a.aniyt-episode-media').first());
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Anime',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

// NOTE: the Kotlin source has its search() override commented out, so the
// base-class no-op applies. Mirrored here: search returns [].
async function search(_query: string): Promise<MediaResult[]> {
  return [];
}

async function load(url: string): Promise<LoadResult> {
  let pageUrl = url;
  let $ = cheerio.load(await fetchHtml(pageUrl, pageUrl));

  const seriesHref = $('.aniyt-watch-series-poster').first().attr('href');
  if (seriesHref && seriesHref.trim()) {
    pageUrl = resolveUrl(seriesHref.split('#')[0], pageUrl);
    $ = cheerio.load(await fetchHtml(pageUrl, url));
  }

  const title =
    $('.aniyt-detail-copy h1, h1.entry-title').first().text().trim() ||
    $('meta[property="og:title"]').first().attr('content')?.replace('Sub Español - AnimeYT', '').trim() ||
    $('title').first().text().split('(20')[0]?.replace('Sub Español - AnimeYT', '').trim();
  if (!title || /database error/i.test(title)) throw new Error(`[${PROVIDER_ID}] no title at ${pageUrl}`);

  const posterEl = $('.aniyt-detail-poster img, .thumb img').first();
  const poster =
    posterEl.attr('data-src')?.trim() ||
    posterEl.attr('src')?.trim() ||
    $('meta[property="og:image"]').first().attr('content') ||
    undefined;
  const plot =
    $('.aniyt-detail-synopsis p, .entry-content[itemprop=description] p')
      .toArray()
      .map((el) => $(el).text().trim())
      .filter((t) => t)
      .join('\n\n') ||
    $('.aniyt-detail-summary').first().text().trim() ||
    $('meta[property="og:description"]').first().attr('content')?.trim() ||
    undefined;
  const releaseText = $('dt:contains("Estreno") + dd').first().text() || '';
  const yearMatch =
    /(\d{4})/.exec(releaseText)?.[1] ?? /\((\d{4})\)/.exec($('title').first().text())?.[1];
  const isSeries = pageUrl.includes('/tv/');

  const episodes: Episode[] = [];
  $('.aniyt-episode-card, .eplister ul li').each((_, el) => {
    const href = $(el).find('a').first().attr('href');
    if (!href) return;
    const numText = $(el).find('.aniyt-card-code, .epl-num').first().text() || '';
    const num = parseInt(/(\d+)/.exec(numText)?.[1] ?? '', 10);
    const epName = $(el).find('.epl-title, .aniyt-episode-body h3').first().text().trim() || undefined;
    episodes.push({
      season: 1,
      episode: Number.isNaN(num) ? episodes.length + 1 : num,
      name: epName,
      url: resolveUrl(href, pageUrl),
      data: resolveUrl(href, pageUrl),
    });
  });
  episodes.reverse();

  if (!isSeries) {
    const movieEpisodeUrl =
      $('.aniyt-episode-card a, .eplister ul li a').first().attr('href')?.trim() || pageUrl;
    return {
      url: pageUrl,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, pageUrl) : undefined,
      year: yearMatch ? parseInt(yearMatch, 10) : undefined,
      data: resolveUrl(movieEpisodeUrl, pageUrl),
      type: 'Anime',
    };
  }

  return {
    url: pageUrl,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, pageUrl) : undefined,
    year: yearMatch ? parseInt(yearMatch, 10) : undefined,
    data: pageUrl,
    type: 'Anime',
    episodes,
  };
}

function isDirectFile(url: string): boolean {
  return /\.mp4(\?|#|$)/i.test(url) || /\.m3u8(\?|#|$)/i.test(url);
}

function isValidFrame(src: string): boolean {
  if (!src.trim() || src === 'about:blank') return false;
  return !/\.(jpg|png|webp|gif|jpeg)(\?|$)/i.test(src);
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const res = await axios.get<string>(data, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const rawHtml = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  const $ = cheerio.load(rawHtml);

  const iframeUrls = new Set<string>();
  $('iframe').each((_, el) => {
    const src = ($(el).attr('data-src') || $(el).attr('src') || '').replace(/&amp;/g, '&');
    if (isValidFrame(src)) iframeUrls.add(src);
  });
  $('template, noscript').each((_, el) => {
    const inner = $(el).html() ?? '';
    for (const match of inner.matchAll(/(?:data-src|src)=["']([^"']+)["']/g)) {
      const src = (match[1] ?? '').replace(/&amp;/g, '&');
      if (isValidFrame(src)) iframeUrls.add(src);
    }
  });
  for (const match of rawHtml.matchAll(/https?:\/\/mytsumi\.com\/[^"'\s<>]+/g)) {
    iframeUrls.add(match[0].replace(/&amp;/g, '&'));
  }

  const streams: StreamResult[] = [];
  const pushDirect = (label: string, target: string) => {
    const isHls = /\.m3u8(\?|#|$)/i.test(target);
    streams.push({
      url: target,
      quality: label || 'Unknown',
      type: isHls ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA, Referer: data },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  };

  for (const iframeUrl of iframeUrls) {
    if (!iframeUrl.includes('mytsumi.com')) {
      try {
        const extracted = await extractStream(iframeUrl, data);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${iframeUrl}`);
      }
      continue;
    }

    const openUrl = iframeUrl.includes('open=1')
      ? iframeUrl
      : iframeUrl.includes('?')
        ? `${iframeUrl}&open=1`
        : `${iframeUrl}?open=1`;
    let openDoc: cheerio.CheerioAPI;
    try {
      openDoc = cheerio.load(await fetchHtml(openUrl, iframeUrl));
    } catch {
      console.warn(`[${PROVIDER_ID}] mytsumi page failed, skipping: ${openUrl}`);
      continue;
    }

    const targets: Array<{ target: string; label: string; direct: boolean }> = [];
    openDoc('button[data-player-url]').each((_, btn) => {
      const playerUrl = (openDoc(btn).attr('data-player-url') ?? '').trim().replace(/\\\//g, '/');
      if (!playerUrl || playerUrl === 'about:blank') return;
      const label = openDoc(btn).attr('data-player-label') || 'Mytsumi';
      targets.push({
        target: playerUrl,
        label,
        direct: openDoc(btn).attr('data-player-kind') === 'video' || isDirectFile(playerUrl),
      });
    });
    openDoc('a.mytsumi-download-button[href]').each((_, anchor) => {
      const dlUrl = (openDoc(anchor).attr('href') ?? '').trim().replace(/\\\//g, '/');
      if (!dlUrl || dlUrl === 'about:blank') return;
      const label = openDoc(anchor).attr('title') || 'Mytsumi Download';
      targets.push({ target: dlUrl, label, direct: isDirectFile(dlUrl) });
    });

    const seen = new Set<string>();
    for (const { target, label, direct } of targets) {
      if (seen.has(target)) continue;
      seen.add(target);
      if (direct) {
        pushDirect(label, target);
      } else {
        try {
          const extracted = await extractStream(target, openUrl);
          for (const stream of extracted) {
            streams.push({ ...stream, provider: PROVIDER_ID });
          }
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
        }
      }
    }
  }
  return streams;
}

export const animeYTXScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'es',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
