// Port of kotlin-source/Multi/Latanime.kt
// (class Latanime, display name "Latanime").
//
// Faithfully ported: getMainPage (homepage + /animes + genre sections,
// col/item card grids), search (/buscar?q= with &p= pagination),
// toCommonSearchResult (h2/h3/span.title/div.text-2xs titles, /ver/ and
// /media/ href rewrites to /anime/ slugs, data-src poster fallback),
// load (col-lg-9 h2 title, serieimgficha poster, opacity-75/og:description
// plot, overflow-y episode anchors with Capitulo N parsing), loadLinks
// (ul.cap_repro li a data-player base64 payloads via /reproductor?url=
// iframe/embed resolution with base64 fallback, pixeldrain direct links,
// plus div.descarga2 download anchors).
//
// Port-arounds:
// - Kotlin loadExtractor(url, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin amap() => TS sequential for-loop with try/catch.
// - Pelicula-vs-series response type + DubStatus/ShowStatus/score/tags from
//   load(): TS MediaResult.type is 'Anime' for all cards and LoadResult has
//   no such fields; dropped (supportedTypes is Anime-only in Kotlin).
// - Kotlin base64Decode => TS Buffer.from(s, 'base64') with URL-safe fallback.
// - TS getMainPage(page?) flattens the homepage (recently added) section
//   only; genre sections have no TS equivalent.
// - Series episodes default to season 1 (Kotlin newEpisode sets episode only).

// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all GETs go through cfFetch from
// src/cloudflare/fetch.js instead of axios.get.
import * as cheerio from 'cheerio';
import { cfFetch } from '../../cloudflare/fetch.js';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Latanime';
const PROVIDER_NAME = 'Latanime';

const MAIN_URL = 'https://latanime.org';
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

function base64Decode(input: string): string {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const rawHref = card.find('a').first().attr('href');
  if (!rawHref) return null;
  const title = card.find('h2, h3, span.title, div.text-2xs').first().text().trim();
  if (!title) return null;

  let href = rawHref;
  if (href.includes('/ver/')) {
    href = href.replace('/ver/', '/anime/').split('-episodio')[0] as string;
  } else if (href.includes('/media/')) {
    const slug = href.split('/')[2];
    href = `/anime/${slug ?? ''}`;
  }

  const img = card.find('img').first();
  const poster = fixUrlNull(img.attr('data-src')?.trim() ? img.attr('data-src') : img.attr('src'));

  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  $('div.col-6, div.col-md-6, div.col-md-4, div.item, article.group\\/item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/buscar?q=${encodeURIComponent(query)}`
      : `${MAIN_URL}/buscar?q=${encodeURIComponent(query)}&p=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.col-6, div.col-md-6, div.col-md-4, div.item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const title = $('div.col-lg-9 h2').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = fixUrlNull($('div.serieimgficha img').first().attr('src'));
  const description =
    $('div.col-lg-9 p.opacity-75').first().text().trim() ||
    $('meta[property=og:description]').first().attr('content')?.trim() ||
    undefined;

  const episodes: Episode[] = [];
  $("div[style*='overflow-y: auto'] > a").each((_, el) => {
    const a = $(el);
    const href = a.attr('href')?.trim();
    if (!href) return;
    const name = a.text().trim();
    const episodeNum = /capitulo\s+(\d+)/i.exec(name)?.[1]
      ? parseInt(/capitulo\s+(\d+)/i.exec(name)?.[1] as string, 10)
      : undefined;
    episodes.push({
      season: 1,
      episode: episodeNum ?? 0,
      name: name || undefined,
      url: resolveUrl(href, url),
      data: resolveUrl(href, url),
    });
  });

  return {
    url,
    title,
    description,
    poster,
    data: url,
    type: 'Anime',
    episodes,
  };
}

async function resolvePlayerUrl(encData: string, referer: string): Promise<string | null> {
  const repUrl = `${MAIN_URL}/reproductor?url=${encodeURIComponent(encData)}`;
  try {
    const $ = cheerio.load(await fetchHtml(repUrl, referer));
    const ifrmSrc = $('iframe, embed').first().attr('src')?.trim();
    if (ifrmSrc) return resolveUrl(ifrmSrc, repUrl);
  } catch {
    // fall through to base64 fallback
  }
  try {
    return resolveUrl(base64Decode(encData), referer);
  } catch {
    return null;
  }
}

function pixeldrainStream(fileUrl: string, referer: string): StreamResult {
  const id = fileUrl.trim().split('/').pop()?.trim() ?? '';
  return {
    url: `https://pixeldrain.com/api/file/${id}?download`,
    quality: 'Unknown',
    type: 'mp4',
    headers: { Referer: referer },
    subtitles: [],
    provider: PROVIDER_ID,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const streams: StreamResult[] = [];

  const playerPayloads = $('ul.cap_repro li a')
    .toArray()
    .map((el) => $(el).attr('data-player')?.trim())
    .filter((v): v is string => !!v);
  for (const encData of playerPayloads) {
    const resolvedUrl = await resolvePlayerUrl(encData, data);
    if (!resolvedUrl) continue;
    if (resolvedUrl.includes('pixeldrain.com')) {
      streams.push(pixeldrainStream(resolvedUrl, data));
      continue;
    }
    try {
      const extracted = await extractStream(resolvedUrl, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${resolvedUrl}`);
    }
  }

  const downloadHrefs = $('div.descarga2 div a')
    .toArray()
    .map((el) => $(el).attr('href')?.trim())
    .filter((v): v is string => !!v);
  for (const dlUrl of downloadHrefs) {
    const resolvedUrl = resolveUrl(dlUrl, data);
    if (resolvedUrl.includes('pixeldrain.com')) {
      streams.push(pixeldrainStream(resolvedUrl, data));
      continue;
    }
    try {
      const extracted = await extractStream(resolvedUrl, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${resolvedUrl}`);
    }
  }

  return streams;
}

export const latanimeScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'mx',
  types: ['Anime'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
