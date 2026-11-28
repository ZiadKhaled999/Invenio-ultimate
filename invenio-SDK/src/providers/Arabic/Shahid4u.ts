// Port of kotlin-source/Arabic/Shahid4u.kt
// (class Shahid4u, display name "Shahid4u").
//
// Faithfully ported: getMainPage (slider + 4 category sections with
// pagination), search (/search?s=), load (season pages with الموسم
// numbers, sorted episodes), loadLinks (watch/download dual fetch,
// JSON.parse server blocks with canary-server filter, recursive
// same-host resolution, direct m3u8/mp4 fast path).
//
// Port-arounds:
// - CloudflareKiller + cfInterceptor => plain axios with browser headers;
//   no cookie-jar or retry-delay logic (Node test env has no CF challenge).
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - encodeUri (non-ASCII percent-encoding) => encodeURI.
// - posterHeaders/canary rank>=900000 filter kept; transparent-pixel
//   fallback poster dropped (poster left undefined when missing).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Shahid4u';
const PROVIDER_NAME = 'Shahid4u';

const MAIN_URL = 'https://shahed4u.im/';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function base(): string {
  return MAIN_URL;
}

function makeAbsolute(href: string | undefined, referer: string): string {
  if (!href) return referer;
  const s = href.trim();
  if (!s) return referer;
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  try {
    return new URL(s, referer).href;
  } catch {
    return s;
  }
}

async function httpGet(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(encodeURI(url), {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ar,en;q=0.9',
      Referer: referer ?? base(),
      Connection: 'keep-alive',
      'Upgrade-Insecure-Requests': '1',
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parseCard($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const link = $(el).find('a.show.card, a.glide_post, a[href]').first();
  const href = link.attr('href')?.trim();
  if (!href) return null;
  let title = $(el).find('p.title').first().text().trim();
  const desc = $(el).find('p.description').first().text().trim();
  if (title && desc) title = `${title} - ${desc}`;
  if (!title) title = $(el).find('div.card-content, h3').first().text().trim();
  if (!title) return null;
  let poster: string | undefined;
  const styleHolder = $(el).find('a[style]').first();
  if (styleHolder.length > 0) {
    const m = /url\(['"]?(.*?)['"]?\)/.exec(styleHolder.attr('style') ?? '');
    if (m?.[1]) poster = m[1];
  }
  if (!poster) {
    const img = $(el).find('img').first();
    poster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
  }
  const url = makeAbsolute(href, base());
  const epMarker = $(el).find('.ep_num').length > 0 || $(el).text().includes('الحلقة');
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: epMarker || href.includes('/episode/') ? 'TvSeries' : 'Movie',
    poster: poster ? makeAbsolute(poster, base()) : undefined,
  };
}

const CATEGORY_URLS: string[] = [
  `${MAIN_URL}category/مسلسلات-اجنبي`,
  `${MAIN_URL}category/مسلسلات-عربي`,
  `${MAIN_URL}category/مسلسلات-تركية`,
  `${MAIN_URL}category/مسلسلات-انمي`,
];

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  if (page === 1) {
    try {
      const $ = cheerio.load(await httpGet(base()));
      $('div.glide li.glide__slide:not(.glide__slide--clone)').each((_, el) => {
        const r = parseCard($, el);
        if (r) results.push(r);
      });
    } catch {
      // Slider is best-effort.
    }
  }
  for (const catUrl of CATEGORY_URLS) {
    try {
      const $ = cheerio.load(await httpGet(`${catUrl}?page=${page}`));
      $('div.shows-container.row div[class*=col-]').each((_, el) => {
        const r = parseCard($, el);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed categories.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await httpGet(`${MAIN_URL}search?s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.shows-container.row div[class*=col-]').each((_, el) => {
    const r = parseCard($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await httpGet(url));
  const title = $('span.title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster =
    $('div.poster-side img').first().attr('src')?.trim() ||
    /--background-image-url:\s*url\(['"]?(.*?)['"]?\)/.exec(
      $('div.poster-side div.poster').first().attr('style') ?? '',
    )?.[1] ||
    $("meta[property='og:image']").first().attr('content')?.trim() ||
    undefined;
  const description = $('span.description').first().text().trim() || undefined;

  const seasonAnchors = $('div.w-100.bg-main.rounded.my-4 a.epss[href*="/season/"]').toArray();
  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  if (seasonAnchors.length > 0) {
    for (const a of seasonAnchors) {
      const seasonHref = $(a).attr('href');
      if (!seasonHref) continue;
      const seasonText = $(a).text();
      const seasonNum = parseInt(/الموسم\s*(\d+)/.exec(seasonText)?.[1] ?? '', 10) || 1;
      try {
        const $$ = cheerio.load(await httpGet(makeAbsolute(seasonHref, url), url));
        $$('div.w-100.bg-main.rounded.my-4 a.epss:not([href*="/season/"])').each((_, ep) => {
          const href = $$(ep).attr('href');
          const name = $$(ep).text().trim();
          if (!href || !name) return;
          const abs = makeAbsolute(href, url);
          episodes.push({
            season: seasonNum,
            episode: parseInt(/(\d+)/.exec(name)?.[1] ?? '', 10) || 0,
            name,
            url: abs,
            data: abs,
          });
        });
      } catch {
        // Skip failed season pages.
      }
    }
  } else {
    $('div.w-100.bg-main.rounded.my-4 a.epss:not([href*="/season/"])').each((_, ep) => {
      const href = $(ep).attr('href');
      const name = $(ep).text().trim();
      if (!href || !name) return;
      const abs = makeAbsolute(href, url);
      episodes.push({
        season: 1,
        episode: parseInt(/(\d+)/.exec(name)?.[1] ?? '', 10) || 0,
        name,
        url: abs,
        data: abs,
      });
    });
  }

  if (episodes.length > 0) {
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    const anime = /انمي|anime/i.test(`${url} ${title}`);
    return {
      url, title, description,
      poster: poster ? makeAbsolute(poster, url) : undefined,
      data: url, type: anime ? 'Anime' : 'TvSeries', episodes,
    };
  }
  const anime = /انمي|anime/i.test(`${url} ${title}`);
  return {
    url, title, description,
    poster: poster ? makeAbsolute(poster, url) : undefined,
    data: url, type: anime ? 'Anime' : 'Movie',
  };
}

function isCanary(name: string, rank: number, url: string): boolean {
  if (rank >= 900000) return true;
  if (/backup|mirror|cdn player/i.test(name)) return true;
  if (/\/media\/(watch|api|page)\//.test(url)) return true;
  return false;
}

function parseEmbedUrls(html: string): Array<{ url: string; name: string }> {
  const out: Array<{ url: string; name: string }> = [];
  const unescaped = html.replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&');
  const jsonParseRe = /JSON\.parse\(\s*['"]([\s\S]*?)['"]\s*\)/g;
  let m: RegExpExecArray | null;
  const blocks: string[] = [];
  while ((m = jsonParseRe.exec(unescaped)) !== null) {
    if (m[1]) blocks.push(m[1].replace(/\\\//g, '/'));
  }
  blocks.push(unescaped);
  for (const block of blocks) {
    try {
      const arrMatch = /\[[\s\S]*?"url"[\s\S]*?\]/.exec(block);
      if (arrMatch) {
        const arr = JSON.parse(arrMatch[0]) as Array<{ url?: string; src?: string; name?: string; rank?: number }>;
        if (Array.isArray(arr)) {
          for (const item of arr) {
            const u = item.url || item.src;
            if (!u || !u.startsWith('http')) continue;
            if (isCanary(item.name ?? '', item.rank ?? 0, u)) continue;
            out.push({ url: u, name: item.name ?? 'server' });
          }
          if (out.length > 0) return out;
        }
      }
    } catch {
      // Try regex fallback below.
    }
    const urlRe = /["']url["']\s*:\s*["']((?:\\.|[^"'])+)["']/g;
    let um: RegExpExecArray | null;
    while ((um = urlRe.exec(block)) !== null) {
      const u = (um[1] ?? '').replace(/\\\//g, '/');
      if (u.startsWith('http') && !out.some((e) => e.url === u)) {
        out.push({ url: u, name: 'server' });
      }
    }
    if (out.length > 0) return out;
  }
  return out;
}

async function resolveEmbed(
  target: string,
  watchUrl: string,
  depth: number,
  streams: StreamResult[],
  seen: Set<string>,
): Promise<boolean> {
  if (depth > 3 || seen.has(target)) return false;
  seen.add(target);
  let host = '';
  let mainHost = '';
  try {
    host = new URL(target).host;
    mainHost = new URL(base()).host;
  } catch {
    return false;
  }
  if (host === mainHost) {
    try {
      const outer = await httpGet(target, watchUrl);
      const iframe = cheerio.load(outer)('iframe').first().attr('src');
      if (iframe) {
        return resolveEmbed(makeAbsolute(iframe, target), watchUrl, depth + 1, streams, seen);
      }
      const inner = parseEmbedUrls(outer);
      let ok = false;
      for (const e of inner) {
        if (await resolveEmbed(e.url, watchUrl, depth + 1, streams, seen)) ok = true;
      }
      return ok;
    } catch {
      return false;
    }
  }
  if (/\.m3u8(\?|$)/i.test(target) || /\/hls\//i.test(target)) {
    streams.push({
      url: target, quality: 'Unknown', type: 'hls',
      headers: { Referer: watchUrl }, subtitles: [], provider: PROVIDER_ID,
    });
    return true;
  }
  if (/\.(mp4|mkv|webm)(\?|$)/i.test(target)) {
    streams.push({
      url: target, quality: 'Unknown', type: 'mp4',
      headers: { Referer: watchUrl }, subtitles: [], provider: PROVIDER_ID,
    });
    return true;
  }
  try {
    const extracted = await extractStream(target, watchUrl);
    for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    return extracted.length > 0;
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
    return false;
  }
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const watchUrl = data
    .replace('/film/', '/watch/')
    .replace('/episode/', '/watch/')
    .replace('/download/', '/watch/')
    .replace('/season/', '/watch/');
  const streams: StreamResult[] = [];
  const seen = new Set<string>();
  try {
    const html = await httpGet(watchUrl, data);
    const $ = cheerio.load(html);
    const direct = new Set<string>();
    for (const e of parseEmbedUrls(html)) direct.add(e.url);
    $('iframe[src]').each((_, el) => {
      const src = $(el).attr('src')?.trim();
      if (src) direct.add(makeAbsolute(src, watchUrl));
    });
    try {
      const dlHtml = await httpGet(watchUrl.replace('/watch/', '/download/'), watchUrl);
      const $$ = cheerio.load(dlHtml);
      $$('a.btn-down[href], a[href*="/d/"]').each((_, el) => {
        const href = $$(el).attr('href')?.trim();
        if (href) direct.add(makeAbsolute(href, watchUrl));
      });
    } catch {
      // Download page is best-effort.
    }
    for (const target of direct) {
      await resolveEmbed(target, watchUrl, 0, streams, seen);
    }
  } catch {
    // Return whatever was collected.
  }
  return streams;
}

export const shahid4uScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
