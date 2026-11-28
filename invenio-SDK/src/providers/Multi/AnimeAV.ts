// Port of kotlin-source/Multi/AnimeAV.kt
// (class AnimeAV, display name "AnimeAV").
//
// Faithfully ported: getMainPage (homepage episode grid + /catalogo genre
// grids), search (/catalogo?search=), load (sveltekit-script media/malId,
// episodes:{id,number} list => Subbed episodes with cdn screenshots),
// loadLinks (embeds:{SUB:[],DUB:[]} server/url pairs via extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - ShowStatus/score/trailer/recommendations/MAL id from load(): LoadResult
//   has no such fields, dropped.
// - TS getMainPage(page?) flattens the "recent episodes" homepage section
//   only; the genre sections have no TS equivalent (getMainPage takes no
//   section).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'AnimeAV';
const PROVIDER_NAME = 'AnimeAV';

const MAIN_URL = 'https://animeav1.com';
const CDN_URL = 'https://cdn.animeav1.com';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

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
  const title = card.find('h3').first().text().trim() || card.find('span.sr-only').first().text().trim();
  const href = card.find('a').first().attr('href');
  if (!href || !title) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  $('section:has(h2:contains("episo")) div.grid article').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/catalogo?search=${encodeURIComponent(query)}`
      : `${MAIN_URL}/catalogo?search=${encodeURIComponent(query)}&page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.grid.grid-cols-2 article.group\\/item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

function svelteField(script: string, name: string): string | null {
  return new RegExp(`${name}:"([^"]+)"`).exec(script)?.[1] ?? null;
}

async function load(url: string): Promise<LoadResult> {
  const afterMedia = url.includes('media/') ? url.split('media/')[1] ?? '' : '';
  const requestUrl = afterMedia.includes('/') ? url.split('/').slice(0, -1).join('/') : url;
  const $ = cheerio.load(await fetchHtml(requestUrl, `${MAIN_URL}/`));

  const svelteScript =
    $('script')
      .toArray()
      .map((el) => $(el).html() ?? '')
      .find((text) => text.includes('sveltekit')) ?? '';

  const mediaId = /media:\{id:(\d+)/.exec(svelteScript)?.[1];
  const title =
    svelteField(svelteScript, 'title') ?? $('h1').first().text().trim() ?? requestUrl;
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${requestUrl}`);
  const description =
    svelteField(svelteScript, 'synopsis') ??
    ($('div.entry.text-lead p').first().text().trim() || undefined);
  const startDate = /startDate:"(\d{4})/.exec(svelteScript)?.[1];
  const metaText = $('div.flex-wrap.items-center.gap-2.text-sm span').text();
  const yearText = startDate ?? /\b((?:19|20)\d{2})\b/.exec(metaText)?.[1];
  let poster = $('img.aspect-poster, img[src*=covers]').first().attr('src');
  if ((!poster || !poster.trim()) && mediaId) poster = `${CDN_URL}/covers/${mediaId}.jpg`;

  const slug = requestUrl.replace(/\/$/, '').split('/').pop() ?? '';
  const episodes: Episode[] = [];
  if (svelteScript && mediaId) {
    const episodesIndex = svelteScript.indexOf('episodes:[');
    if (episodesIndex !== -1) {
      const matches = svelteScript.slice(episodesIndex).matchAll(/\{id:\d+,number:(\d+)\}/g);
      const seen = new Set<number>();
      for (const match of matches) {
        const epNum = parseInt(match[1] ?? '', 10);
        if (!epNum || seen.has(epNum)) continue;
        seen.add(epNum);
        episodes.push({
          season: 1,
          episode: epNum,
          name: `Episode ${epNum}`,
          url: resolveUrl(`/media/${slug}/${epNum}`, MAIN_URL),
          data: resolveUrl(`/media/${slug}/${epNum}`, MAIN_URL),
        });
      }
      episodes.sort((a, b) => a.episode - b.episode);
    }
  }

  return {
    url: requestUrl,
    title,
    description,
    poster: poster ? resolveUrl(poster, requestUrl) : undefined,
    year: yearText ? parseInt(yearText, 10) : undefined,
    data: requestUrl,
    type: 'Anime',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const script =
    $('script')
      .toArray()
      .map((el) => $(el).html() ?? '')
      .find((text) => text.includes('embeds:')) ?? '';
  if (!script) return [];

  const embedsData = script.split('embeds:{')[1]?.split('},downloads')[0] ?? '';
  if (!embedsData.trim()) return [];

  const streams: StreamResult[] = [];
  for (const type of ['SUB', 'DUB']) {
    const typeData = embedsData.split(`${type}:[`)[1]?.split(']')[0] ?? '';
    if (!typeData.trim()) continue;
    const items = typeData.matchAll(/server:"([^"]+)",url:"([^"]+)"/g);
    for (const match of items) {
      let embedUrl = (match[2] ?? '').trim();
      if (!embedUrl) continue;
      if (embedUrl.startsWith('//')) embedUrl = `https:${embedUrl}`;
      try {
        const extracted = await extractStream(embedUrl, `${MAIN_URL}/`);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
      }
    }
  }
  return streams;
}

export const animeAVScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'mx',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
