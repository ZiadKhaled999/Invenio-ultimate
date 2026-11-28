// Port of kotlin-source/German/Kinoger.kt
// (class Kinoger, display name "Kinoger").
//
// Faithfully ported: getMainPage (genre listing pages), search (DLE search),
// load (news page metadata + the container-video script parsing with the
// double-transpose that turns [script][row][iframe] into
// [season][episode][iframes]), and loadLinks which routes every iframe URL
// through extractStream() — the TS equivalent of Kotlin loadExtractor().
//
// Port-arounds:
// - CloudflareKiller interceptor: no Cloudflare-solving capability exists in
//   this port, so all requests proceed best-effort with browser headers; a
//   challenged site yields empty results instead of throwing.
// - recommendations from load(): LoadResult has no such field, dropped.
// - The Kotlin type probe (script ending in ", 0.2)" => Movie) is mirrored
//   exactly; with no scripts the result is a TvSeries with no episodes.

// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all GETs go through cfFetch from
// src/cloudflare/fetch.js instead of axios.get.
import * as cheerio from 'cheerio';
import { cfFetch } from '../../cloudflare/fetch.js';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Kinoger';
const PROVIDER_NAME = 'Kinoger';

const MAIN_URL = 'https://kinoger.com';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf sections from the Kotlin source.
const MAIN_PAGE_SECTIONS = [
  '',
  'stream/action',
  'stream/fantasy',
  'stream/drama',
  'stream/mystery',
  'stream/romance',
  'stream/animation',
  'stream/horror',
  'stream/familie',
  'stream/komdie',
];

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
  const res = await cfFetch(url, {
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

// ---------------------------------------------------------------------------
// Link helpers
// ---------------------------------------------------------------------------

/** Port of getProperLink: series episode URLs collapse to the series page. */
function getProperLink(uri: string): string {
  if (uri.includes('-episode-')) {
    const match = new RegExp(`${MAIN_URL}/(.+)-ep.+`).exec(uri);
    if (match?.[1]) return `${MAIN_URL}/series/${match[1]}`;
  }
  return uri;
}

/** Port of Element.getImageAttr(): data-src -> data-lazy-src -> srcset -> src. */
function getImageAttr($: cheerio.CheerioAPI, el: AnyNode | null | undefined): string | null {
  if (!el) return null;
  const node = $(el);
  if (node.attr('data-src')) return node.attr('data-src') ?? null;
  if (node.attr('data-lazy-src')) return node.attr('data-lazy-src') ?? null;
  if (node.attr('srcset')) return (node.attr('srcset') ?? '').split(' ')[0] || null;
  return node.attr('src') ?? null;
}

// ---------------------------------------------------------------------------
// getMainPage / search
// ---------------------------------------------------------------------------

function shortItemToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const rawHref = $(el).find('a').first().attr('href');
  if (!rawHref) return null;
  const href = getProperLink(resolveUrl(rawHref, MAIN_URL));
  let title =
    $(el)
      .find('a')
      .first()
      .text()
      .trim()
      .replace(/ Film$/, '') ||
    $(el).find('img').first().attr('alt')?.trim() ||
    $(el).find('a').first().attr('title')?.trim() ||
    '';
  // They mix in titles like "KinoGer.com und kinoGer.to DNS-Sperren umgehen",
  // which we don't want to show in our results.
  if (!title || /kinoger/i.test(title)) return null;

  let posterPath = getImageAttr($, $(el).find('div.content_text img').first().get(0) ?? el) ?? null;

  if (!posterPath) {
    const sibling = (el as unknown as { nextElementSibling?: AnyNode }).nextElementSibling;
    if (sibling) {
      posterPath = getImageAttr($, $(sibling).find('div.content_text img').first().get(0) ?? sibling) ?? null;
    }
  }

  if (!posterPath) {
    posterPath = getImageAttr($, el);
  }

  const result: MediaResult = {
    name: title,
    url: href,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
  };
  const poster = resolveUrlNull(posterPath, MAIN_URL);
  if (poster) result.poster = poster;
  return result;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  await Promise.all(
    MAIN_PAGE_SECTIONS.map(async (section) => {
      const html = await fetchHtml(`${MAIN_URL}/${section}/page/${page}`, MAIN_URL);
      const $ = cheerio.load(html);
      $('div#dle-content div.short').each((_, el) => {
        const result = shortItemToResult($, el);
        if (result) results.push(result);
      });
    })
  );
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await fetchHtml(
    `${MAIN_URL}/?do=search&subaction=search&titleonly=3&story=${encodeURIComponent(query)}&x=0&y=0&submit=submit`,
    MAIN_URL
  );
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('div#dle-content div.titlecontrol').each((_, el) => {
    const result = shortItemToResult($, el);
    if (result) results.push(result);
  });
  return results;
}

// ---------------------------------------------------------------------------
// load
// ---------------------------------------------------------------------------

/** Port of the Kotlin transpose(): columns of the first row's length. */
function transpose<T>(table: T[][]): T[][] {
  if (table.length === 0) return [];
  const n = table[0].length;
  const ret: T[][] = [];
  for (let i = 0; i < n; i++) {
    const col: T[] = [];
    for (const row of table) {
      col.push(row[i]);
    }
    ret.push(col);
  }
  return ret;
}

/** Port of AppUtils.tryParseJson<List<List<String>>>("[$data]").orEmpty(). */
function parseScriptIframes(script: string): string[][] {
  try {
    const data = script.substring(script.indexOf('[') + 1, script.lastIndexOf(']')).replace(/'/g, '"');
    const parsed: unknown = JSON.parse(`[${data}]`);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((row): row is unknown[] => Array.isArray(row))
      .map((row) => row.filter((cell): cell is string => typeof cell === 'string'));
  } catch {
    return [];
  }
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, MAIN_URL);
  const $ = cheerio.load(html);

  const title = $('h1#news-title').first().text().trim();
  const poster = resolveUrlNull(
    getImageAttr(
      $,
      $('div.images-border img').first().get(0) ?? $('div.images-border').get(0) ?? $('body').get(0)
    ),
    url
  );
  const description = $('div.images-border').text().trim();
  const yearMatch = /\((\d{4})\)/.exec(title);
  const year = yearMatch?.[1] ? parseInt(yearMatch[1], 10) : undefined;

  const scripts = $('section[id^=content] div[id^=container-video] script')
    .toArray()
    .map((el) => $(el).text())
    .filter((text) => text.includes('['));

  // [script][row][iframe] -> transpose -> [row][script][iframe] -> transpose
  // -> [season][episode][iframes], mirroring the Kotlin double transpose.
  const perScript = scripts.map(parseScriptIframes);
  const links = transpose(perScript).map(transpose);

  const type =
    scripts.length > 0 &&
    scripts[0]
      .substring(0, scripts[0].lastIndexOf(')'))
      .substring(scripts[0].lastIndexOf(',') + 1)
      .trim() === '0.2'
      ? 'Movie'
      : 'TvSeries';

  const episodes: Episode[] = [];
  links.forEach((episodeList, season) => {
    episodeList.forEach((iframes, episode) => {
      episodes.push({
        season: season + 1,
        episode: episode + 1,
        data: JSON.stringify({ links: iframes }),
      });
    });
  });

  const result: LoadResult = {
    url,
    title,
    data: url,
    type,
    episodes,
  };
  if (poster) result.poster = poster;
  if (description) result.description = description;
  if (year !== undefined) result.year = year;
  return result;
}

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------

interface LinkData {
  links: string[];
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let links: string[] = [];
  try {
    const parsed: unknown = JSON.parse(data);
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as LinkData).links)) {
      links = (parsed as LinkData).links.filter((link): link is string => typeof link === 'string');
    }
  } catch {
    return [];
  }

  const streams: StreamResult[] = [];
  for (const link of links) {
    // Port of Kotlin loadExtractor(link, "$mainUrl/", ...): route through the
    // generic extractor and skip unsupported hosts.
    try {
      const extracted = await extractStream(link, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Kinoger] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const kinogerScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
