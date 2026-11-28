// Port of kotlin-source/Multi/GnulaHD.kt
// (class GnulaHD, display name "GnulaHD").
//
// Faithfully ported: getMainPage (gnrd-grid/gnrd-card sections), search
// (wp-json/gnrd/v1/search JSON), load (gnrd-fi-* metadata, anime/series
// detection via eyebrow + eplist selectors, episode list with data-id/data-t
// linkData + reversed order, movie data-id fallback), loadLinks
// (id/tok extraction from query, pipe-pair, or episode page fetch;
// wp-json/gnrd/v1/player API; XOR-decrypted player payload; per-language
// server routing through extractStream), decryptPlayerData (base64 + XOR
// with key [103,78,55,100]).
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin amap() => TS sequential for-loop with try/catch.
// - loadCustomExtractor source/name relabel ("source - label") has no TS
//   equivalent; StreamResult.provider is forced to this scraper id.
// - Score/actors/tags/trailer/recommendations/DubStatus from load():
//   LoadResult has no such fields, dropped.
// - Jsoup :matchesOwn() pseudo-selector is unsupported in cheerio; replaced
//   with manual text filtering for the year/duration quick-fact rows.
// - TS getMainPage(page?) flattens the first mainPage section (latest movies)
//   only; section navigation has no TS equivalent.
// - Series loadLinks(data, season?, episode?): when season/episode are given
//   and data is the series page URL, the matching episode anchor is resolved
//   first (Kotlin passes per-episode linkData directly via newEpisode).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'GnulaHD';
const PROVIDER_NAME = 'GnulaHD';

const MAIN_URL = 'https://ww3.gnulahd.nu';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

interface GnulaServer {
  title: string;
  src: string;
}

interface GnulaLang {
  label: string;
  servers: GnulaServer[];
}

interface GnulaSearchItem {
  title?: string;
  url?: string;
  img?: string;
  type?: string;
}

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

function mediaTypeOf(typeRaw: string): string {
  if (/serie/i.test(typeRaw)) return 'TvSeries';
  if (/anime/i.test(typeRaw)) return 'Anime';
  return 'Movie';
}

function searchItemToResult(item: GnulaSearchItem): MediaResult | null {
  const title = (item.title ?? '').trim();
  if (!title) return null;
  const href = (item.url ?? '').trim();
  if (!href) return null;
  const poster = item.img ? fixUrlNull(item.img.split('?')[0]) : undefined;
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: mediaTypeOf(item.type ?? 'Pelicula'),
    poster,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/ver/?type=Pelicula&order=latest`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.gnrd-grid a.gnrd-card').each((_, el) => {
    const title = $(el).attr('title')?.trim();
    const href = $(el).attr('href');
    if (!title || !href) return;
    const poster = fixUrlNull($(el).find('img').first().attr('src')?.split('?')[0]);
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster,
    });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/wp-json/gnrd/v1/search?q=${encodeURIComponent(query)}`;
  const res = await axios.get<{ results?: GnulaSearchItem[] } | string>(url, {
    headers: {
      ...HEADERS,
      Accept: '*/*',
      Referer: `${MAIN_URL}/ver/anime/`,
    },
    timeout: TIMEOUT,
  });
  const body =
    typeof res.data === 'string'
      ? (JSON.parse(res.data as string) as { results?: GnulaSearchItem[] })
      : res.data;
  const items = body.results ?? [];
  const results: MediaResult[] = [];
  for (const item of items) {
    const mapped = searchItemToResult(item);
    if (mapped) results.push(mapped);
  }
  return results;
}

function parseEpisodeAnchor(anchor: cheerio.Cheerio<AnyNode>): Episode | null {
  const epHref = anchor.attr('href')?.trim();
  if (!epHref) return null;
  const epId = anchor.attr('data-id') ?? '';
  const epTok = anchor.attr('data-t') ?? '';
  const linkData =
    epId && epTok ? `${resolveUrl(epHref, MAIN_URL)}?id=${epId}&t=${epTok}` : resolveUrl(epHref, MAIN_URL);

  const epNum = anchor.find('span.gnrd-epc-n, div.epl-num').first().text().trim();
  const epName = anchor.find('span.gnrd-epc-title, div.epl-title').first().text().trim() || undefined;
  const match = /(\d+)x(\d+)/.exec(epNum);
  const season = anchor.attr('data-s')
    ? parseInt(anchor.attr('data-s') as string, 10)
    : match?.[1]
      ? parseInt(match[1], 10)
      : 1;
  const episodeNum = anchor.attr('data-e')
    ? parseInt(anchor.attr('data-e') as string, 10)
    : match?.[2]
      ? parseInt(match[2], 10)
      : undefined;
  const finalName = match ? epName : (epName ?? (epNum || undefined));
  return {
    season: Number.isNaN(season) ? 1 : season,
    episode: episodeNum ?? 0,
    name: finalName,
    url: linkData,
    data: linkData,
  };
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const title = $('h1.gnrd-fi-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = fixUrlNull($('meta[property=og:image]').first().attr('content'));
  const description = $('p.gnrd-fi-syn').first().text().trim() || undefined;
  const eyebrow = $('span.gnrd-eyebrow').first().text().trim();

  const quickFacts = $('div.gnrd-qf').toArray();
  const factByLabel = (re: RegExp): string | undefined => {
    for (const fact of quickFacts) {
      const label = $(fact).find('span.gnrd-qf-l').first().text().trim();
      if (re.test(label)) return $(fact).find('span.gnrd-qf-v').first().text().trim();
    }
    return undefined;
  };
  const yearText =
    /\d{4}/.exec(eyebrow)?.[0] ??
    (factByLabel(/a[ñn]o/i) ? /\d{4}/.exec(factByLabel(/a[ñn]o/i) as string)?.[0] : undefined);

  const isAnime = /anime/i.test(eyebrow);
  const isSeries = isAnime || $('div.gnrd-eplist, a.gnrd-epc, div.eplister').first().length > 0;
  const tvType = isAnime ? 'Anime' : isSeries ? 'TvSeries' : 'Movie';

  if (isSeries) {
    const anchors: cheerio.Cheerio<AnyNode>[] = [];
    $('a.gnrd-epc').each((_, el) => {
      anchors.push($(el));
    });
    $('div.eplister ul li').each((_, el) => {
      const a = $(el).find('a').first();
      if (a.length > 0) anchors.push(a);
    });
    const episodes: Episode[] = [];
    for (const anchor of anchors) {
      const ep = parseEpisodeAnchor(anchor);
      if (ep) episodes.push(ep);
    }
    episodes.reverse();
    return {
      url,
      title,
      description,
      poster,
      year: yearText ? parseInt(yearText, 10) : undefined,
      data: url,
      type: tvType,
      episodes,
    };
  }

  const movieId = $('div.gnrd-player, #player').first().attr('data-id')?.trim() || undefined;
  return {
    url,
    title,
    description,
    poster,
    year: yearText ? parseInt(yearText, 10) : undefined,
    data: movieId ?? url,
    type: tvType,
  };
}

function decryptPlayerData(encoded: string): GnulaLang[] | null {
  try {
    const raw = Buffer.from(encoded, 'base64');
    const key = Buffer.from([103, 78, 55, 100]);
    const dec = Buffer.alloc(raw.length);
    for (let i = 0; i < raw.length; i++) {
      dec[i] = (raw[i] as number) ^ (key[i % 4] as number);
    }
    const obj = JSON.parse(dec.toString('utf-8')) as { langs?: GnulaLang[] };
    return obj.langs ?? null;
  } catch {
    return null;
  }
}

async function resolveEpisodeData(data: string, season?: number, episode?: number): Promise<string> {
  if (season === undefined && episode === undefined) return data;
  if (/[?&](id|t)=/.test(data)) return data;
  try {
    const $ = cheerio.load(await fetchHtml(data));
    const anchors = $('a.gnrd-epc, div.eplister ul li a').toArray();
    if (anchors.length === 0) return data;
    const wantedSeason = season ?? 1;
    for (const el of anchors) {
      const a = $(el);
      const s = a.attr('data-s') ? parseInt(a.attr('data-s') as string, 10) : 1;
      const e = a.attr('data-e') ? parseInt(a.attr('data-e') as string, 10) : undefined;
      if (e !== undefined && e === episode && s === wantedSeason) {
        const href = a.attr('href') ?? '';
        const id = a.attr('data-id') ?? '';
        const tok = a.attr('data-t') ?? '';
        if (!href) continue;
        return id && tok ? `${resolveUrl(href, data)}?id=${id}&t=${tok}` : resolveUrl(href, data);
      }
    }
    if (episode !== undefined && anchors.length >= episode) {
      const fallback = $(anchors[anchors.length - episode] as unknown as never);
      const href = fallback.attr('href');
      if (href) return resolveUrl(href, data);
    }
  } catch {
    // fall through to raw data
  }
  return data;
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  const target = await resolveEpisodeData(data, season, episode);

  const queryId = /[?&]id=(\d+)/.exec(target)?.[1];
  const queryTok = /[?&]t=([a-f0-9]+)/.exec(target)?.[1];

  let id: string | undefined;
  let tok: string | undefined;
  if (queryId && queryTok) {
    id = queryId;
    tok = queryTok;
  } else if (target.includes('|')) {
    const parts = target.split('|');
    id = parts[0];
    tok = parts[1];
  } else if (/^https?:\/\//.test(target)) {
    const $ = cheerio.load(await fetchHtml(target));
    const epElement = $('a.gnrd-epc, div.gnrd-player, #player, button[data-id]').first();
    id = epElement.attr('data-id')?.trim() || undefined;
    tok = epElement.attr('data-t')?.trim() || undefined;
  }

  if (!id || !tok) return [];

  const apiUrl = `${MAIN_URL}/wp-json/gnrd/v1/player?id=${encodeURIComponent(id)}&t=${encodeURIComponent(tok)}`;
  const res = await axios.get<{ p?: string } | string>(apiUrl, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/`, 'X-Requested-With': 'XMLHttpRequest' },
    timeout: TIMEOUT,
  });
  const body = typeof res.data === 'string' ? (JSON.parse(res.data as string) as { p?: string }) : res.data;
  const pField = body.p;
  if (!pField) return [];
  const langs = decryptPlayerData(pField);
  if (!langs) return [];

  const streams: StreamResult[] = [];
  for (const lang of langs) {
    for (const srv of lang.servers ?? []) {
      let videoUrl = (srv.src ?? '').replace(/\\\//g, '/');
      if (videoUrl.startsWith('//')) videoUrl = `https:${videoUrl}`;
      if (!videoUrl.trim() || videoUrl.includes('aviso.mp4')) continue;
      try {
        const extracted = await extractStream(videoUrl, `${MAIN_URL}/`);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${videoUrl}`);
      }
    }
  }
  return streams;
}

export const gnulaHDScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'mx',
  types: ['Movie', 'TvSeries', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
