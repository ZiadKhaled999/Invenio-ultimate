// Port of kotlin-source/Multi/Flixlatam.kt
// (class Flixlatam, display name "FlixLatam").
//
// Faithfully ported: getMainPage (article.item cards, /series|/animes →
// TvSeries else Movie, ?page= pagination), search (/search?s=,
// /search/page/N?s=, /serie|/anime → TvSeries), load (protection headers,
// dynamic-cookie capture, .data h1 / og:image / og:description, year,
// Anime/AsianDrama/TvSeries/Movie branch via tags + url + #seasons,
// ul.episodios li episodes with S-E numerando), loadLinks (div.play iframe
// → resolveEmbed69: PoW challenge solve + AES/CBC dataLink decrypt +
// domain rewrites → extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Kotlin solvePow (SHA-256) + decryptAES (AES/CBC/PKCS5Padding, android
//   Base64) => node:crypto createHash/createDecipheriv + Buffer base64.
// - Kotlin dynamicCookies (OkHttp cookie jar) => module-level record built
//   from axios `set-cookie` response headers, sent as Cookie header.
// - DubStatus/Score/tags/trailer/recommendations/duration from load():
//   LoadResult has no such fields, dropped.
// - TS getMainPage(page?) flattens the "Películas" section only
//   (getMainPage takes no section argument).
// - Status note (verified 2026-10-07): homepage + search live (HTTP 200).

import axios from 'axios';
import * as cheerio from 'cheerio';
import { createDecipheriv, createHash } from 'node:crypto';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Flixlatam';
const PROVIDER_NAME = 'FlixLatam';

const MAIN_URL = 'https://flixlatam.com';
const TIMEOUT = 10000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0';

const PROTECTION_HEADERS: Record<string, string> = {
  'User-Agent': UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.8,en-US;q=0.5,en;q=0.3',
  'Sec-GPC': '1',
  'Upgrade-Insecure-Requests': '1',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'same-origin',
  'Sec-Fetch-User': '?1',
};

let dynamicCookies: Record<string, string> = {};

function cookieHeader(): string {
  return Object.entries(dynamicCookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function harvestCookies(setCookie: string[] | string | undefined): void {
  if (!setCookie) return;
  const jars = Array.isArray(setCookie) ? setCookie : [setCookie];
  for (const jar of jars) {
    const pair = jar.split(';')[0]?.trim();
    if (!pair || !pair.includes('=')) continue;
    const idx = pair.indexOf('=');
    const name = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (name) dynamicCookies[name] = value;
  }
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const headers: Record<string, string> = { ...PROTECTION_HEADERS, Referer: referer ?? `${MAIN_URL}/` };
  const cookie = cookieHeader();
  if (cookie) headers['Cookie'] = cookie;
  const res = await axios.get<string>(url, { headers, timeout: TIMEOUT, responseType: 'text' });
  harvestCookies(res.headers['set-cookie'] as string[] | string | undefined);
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const link = card.find('div.data h3 a').first().length
    ? card.find('div.data h3 a').first()
    : card.find('div.poster a').first();
  const rawTitle = link.text().trim() || card.find('div.poster img').first().attr('alt')?.trim();
  const title = (rawTitle ?? '')
    .replace(/^Ver\s+/, '')
    .replace(/\s+online$/, '')
    .trim();
  const href = link.attr('href');
  if (!href || !title) return null;
  const poster = card.find('div.poster img').first().attr('src');
  const resolved = resolveUrl(href, MAIN_URL);
  const isTv = resolved.includes('/series/') || resolved.includes('/animes/') || card.hasClass('tvshows');
  return {
    name: title,
    url: resolved,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isTv ? 'TvSeries' : 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/peliculas` : `${MAIN_URL}/peliculas?page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  const seen = new Set<string>();
  $('article.item').each((_, el) => {
    const item = cardToResult($, el);
    if (item && !seen.has(item.url)) {
      seen.add(item.url);
      results.push(item);
    }
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/search?s=${encodeURIComponent(query)}`
      : `${MAIN_URL}/search/page/${page}?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('article.item').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, `${MAIN_URL}/`);
  const $ = cheerio.load(html);

  const title = $('.data h1').first().text().trim();
  if (!title) throw new Error(`[Flixlatam] no title found at ${url}`);
  const poster = $('meta[property=og:image]').first().attr('content');
  const description =
    $('meta[property=og:description]').first().attr('content')?.trim() ||
    $('div.wp-content p').first().text().trim() ||
    undefined;
  const yearText = $('.extra .date a').first().text().trim();
  const year = yearText ? parseInt(yearText, 10) : undefined;

  const tags = $('.sgeneros a')
    .toArray()
    .map((a) => $(a).text().trim())
    .filter((t) => t.length > 0);
  const isAnime = tags.some((t) => /anime/i.test(t));
  const isAsian = tags.some((t) => /doramas|asiatica/i.test(t));
  const isTvSeries = url.includes('/series/') || $('#seasons').length > 0;

  const episodes: Episode[] = [];
  if (isTvSeries || isAnime || isAsian) {
    $('ul.episodios li').each((_, li) => {
      const epLink = $(li).find('.episodiotitle a').first();
      const epHref = epLink.attr('href');
      if (!epHref) return;
      const numerando = $(li).find('.numerando').first().text().trim() || '1-1';
      const seasonNum = parseInt(numerando.split('-')[0]?.trim() ?? '', 10) || 1;
      const episodeNum = parseInt(numerando.split('-')[1]?.trim() ?? '', 10) || 1;
      episodes.push({
        season: seasonNum,
        episode: episodeNum,
        name: epLink.text().trim() || `Episode ${episodeNum}`,
        url: resolveUrl(epHref, url),
        data: resolveUrl(epHref, url),
      });
    });
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  }

  const type = isAnime ? 'Anime' : isAsian ? 'AsianDrama' : isTvSeries ? 'TvSeries' : 'Movie';
  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: year !== undefined && !Number.isNaN(year) ? year : undefined,
    data: url,
    type,
    ...(episodes.length > 0 ? { episodes } : {}),
  };
}

function solvePow(challenge: string, difficulty: number, salt: string): Buffer {
  const prefix = '0'.repeat(difficulty);
  let nonce = 0;
  for (;;) {
    const hex = createHash('sha256').update(`${challenge}${nonce}`, 'utf8').digest('hex');
    if (hex.startsWith(prefix)) {
      return createHash('sha256').update(`${challenge}${nonce}${salt}`, 'utf8').digest();
    }
    nonce++;
  }
}

function decryptAES(encryptedBase64: string, aesKey: Buffer): string | null {
  try {
    const decoded = Buffer.from(encryptedBase64.trim(), 'base64');
    if (decoded.length <= 16) return null;
    const iv = decoded.subarray(0, 16);
    const ciphertext = decoded.subarray(16);
    const key = aesKey.subarray(0, 32);
    const decipher = createDecipheriv('aes-256-cbc', key, iv);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

interface EmbedEntry {
  sortedEmbeds?: Array<{ link?: string }>;
  downloadEmbeds?: Array<{ link?: string }>;
}

async function resolveEmbed69(url: string, referer: string): Promise<StreamResult[]> {
  const headers: Record<string, string> = { 'User-Agent': UA, Referer: referer };
  const cookie = cookieHeader();
  if (cookie) headers['Cookie'] = cookie;
  const res = await axios.get<string>(url, { headers, timeout: TIMEOUT, responseType: 'text' });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');

  const challenge = /const POW_CHALLENGE\s*=\s*'([^']+)';/.exec(html)?.[1];
  const difficulty = parseInt(/const POW_DIFFICULTY\s*=\s*(\d+);/.exec(html)?.[1] ?? '3', 10);
  const salt = /const POW_SALT\s*=\s*'([^']+)';/.exec(html)?.[1];
  if (!challenge || !salt) {
    console.warn(`[Flixlatam] no PoW challenge at ${url}`);
    return [];
  }
  const aesKey = solvePow(challenge, Number.isNaN(difficulty) ? 3 : difficulty, salt);

  const dataLinkJson = /let\s+dataLink\s*=\s*(\[[\s\S]*?\]);/.exec(html)?.[1];
  if (!dataLinkJson) return [];
  let dataList: EmbedEntry[];
  try {
    dataList = JSON.parse(dataLinkJson) as EmbedEntry[];
  } catch {
    return [];
  }

  const streams: StreamResult[] = [];
  for (const entry of dataList) {
    const embeds = [...(entry.sortedEmbeds ?? []), ...(entry.downloadEmbeds ?? [])];
    for (const embed of embeds) {
      const encrypted = embed?.link;
      if (!encrypted) continue;
      const decrypted = decryptAES(encrypted, aesKey);
      if (!decrypted || !decrypted.startsWith('http')) continue;
      const fixedUrl = decrypted
        .replace('dintezuvio.com', 'vidhide.com')
        .replace('hglink.to', 'streamwish.to')
        .replace('minochinos.com', 'vidhide.com')
        .replace('ghbrisk.com', 'streamwish.to');
      try {
        const extracted = await extractStream(fixedUrl, url);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[Flixlatam] unsupported host, skipping: ${fixedUrl}`);
      }
    }
  }
  return streams;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const headers: Record<string, string> = { 'User-Agent': UA, Referer: MAIN_URL };
  const cookie = cookieHeader();
  if (cookie) headers['Cookie'] = cookie;
  const res = await axios.get<string>(data, { headers, timeout: TIMEOUT, responseType: 'text' });
  const $ = cheerio.load(typeof res.data === 'string' ? res.data : String(res.data ?? ''));
  const iframeUrl =
    $('div.play iframe').first().attr('src') ||
    $("iframe[src*='embed69']").first().attr('src') ||
    $("iframe[src*='/vidurl/']").first().attr('src');
  if (!iframeUrl) return [];
  return resolveEmbed69(resolveUrl(iframeUrl, data), data);
}

export const flixlatamScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'mx',
  types: ['Movie', 'TvSeries', 'AsianDrama', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
