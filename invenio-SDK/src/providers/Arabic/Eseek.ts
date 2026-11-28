// Port of kotlin-source/Arabic/eseek.kt
// (class GessehProvider, display name "عشق 2").
//
// Faithfully ported: getMainPage (3 paged sections), search (?s=),
// load (?url=/?post= redirect resolution, movie vs episode-grid series),
// loadLinks (fullscreen-clickable target, JSON server list + HTML server
// list, per-server embed URL builder).
//
// Port-arounds:
// - android.util.Base64 => Buffer.from(..., 'base64').
// - loadExtractor => extractStream with warn+skip; failures fall back to
//   a direct entry so no server is lost silently.
// - The custom Dailymotion metadata extractor (player/metadata API) and
//   the eval-packer deobfuscator => routed through extractStream/direct
//   fallback (no dedicated Dailymotion extractor exists in TS).
// - Kotlin coroutineScope/async server fan-out => sequential for-loop.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'GessehProvider';
const PROVIDER_NAME = 'عشق 2';

const MAIN_URL = 'https://qeseh.net';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const HEADERS = { 'User-Agent': UA };

interface GessehServer {
  name?: string | null;
  id?: string | null;
}

interface GessehPayload {
  servers?: GessehServer[] | null;
  backUrl?: string | null;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function fixUrlNull(url: string | undefined | null): string | undefined {
  if (!url || !url.trim()) return undefined;
  const s = url.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  return resolveUrl(s, MAIN_URL);
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { ...HEADERS, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function posterFromStyle(style: string | undefined): string | undefined {
  if (!style) return undefined;
  const m = /url\(([^)]+)\)/.exec(style);
  return m?.[1]?.replace(/["']/g, '').trim() || undefined;
}

function articleToResult(
  $: cheerio.CheerioAPI,
  el: AnyNode,
): MediaResult | null {
  const linkTag = $(el).find('a').first();
  const href = linkTag.attr('href')?.trim();
  const title = linkTag.find('div.title').first().text().trim();
  if (!href || !title) return null;
  let poster = posterFromStyle(
    linkTag.find('div.imgBg, div.imgSer').first().attr('style'),
  );
  if (!poster) {
    const img = linkTag.find('img').first();
    poster =
      img.attr('data-src')?.trim() ||
      img.attr('data-lazy-src')?.trim() ||
      img.attr('src')?.trim() ||
      undefined;
  }
  const url = resolveUrl(href, MAIN_URL);
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: href.includes('/movies/') ? 'Movie' : 'TvSeries',
    poster: fixUrlNull(poster),
  };
}

const MAIN_SECTIONS = [
  `${MAIN_URL}/all-series/page/`,
  `${MAIN_URL}/category/الأفلام-التركية/page/`,
  `${MAIN_URL}/page/`,
];

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of MAIN_SECTIONS) {
    try {
      const $ = cheerio.load(await fetchHtml(`${section}${page}`, MAIN_URL));
      $('article.post, article.postEp').each((_, el) => {
        const r = articleToResult($, el);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}`, MAIN_URL));
  const results: MediaResult[] = [];
  $('article.post').each((_, el) => {
    const r = articleToResult($, el);
    if (r) results.push(r);
  });
  return results;
}

function decodeB64(s: string): string | null {
  try {
    return Buffer.from(s.trim(), 'base64').toString('utf-8').trim() || null;
  } catch {
    return null;
  }
}

function resolveRealUrl(url: string): string {
  let current = url;
  const urlMatch = /[?&]url=([^&]+)/.exec(current);
  if (urlMatch?.[1]) {
    try {
      let extracted = decodeURIComponent(urlMatch[1]);
      if (!/^https?:\/\//i.test(extracted)) {
        extracted = decodeB64(extracted) ?? extracted;
      }
      if (/^https?:\/\//i.test(extracted)) current = extracted;
    } catch {
      // Keep the original URL.
    }
  }
  const postMatch = /[?&]post=([^&]+)/.exec(current);
  if (postMatch?.[1]) {
    try {
      const jsonStr = decodeB64(decodeURIComponent(postMatch[1])) ?? '';
      const backUrl = /"backUrl"\s*:\s*"([^"]+)"/.exec(jsonStr)?.[1]?.replace(/\\\//g, '/');
      if (backUrl && /^https?:\/\//i.test(backUrl)) current = backUrl;
    } catch {
      // Keep the original URL.
    }
  }
  return current;
}

async function load(url: string): Promise<LoadResult> {
  const realUrl = resolveRealUrl(url);
  const $ = cheerio.load(await fetchHtml(realUrl, MAIN_URL));

  const seriesUrl = $('div.singleSeries div.info h1 a').first().attr('href');
  if (seriesUrl) return load(resolveUrl(seriesUrl, realUrl));

  const title = $('div.info h1').first().text().trim() || '';
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${realUrl}`);
  let poster = posterFromStyle($('div.cover div.img').first().attr('style'));
  if (!poster) {
    const img = $('div.cover img').first();
    poster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
  }
  const description = $('div.story').first().text().trim() || undefined;

  if (realUrl.includes('/movies/')) {
    return {
      url: realUrl, title, description,
      poster: fixUrlNull(poster), data: realUrl, type: 'Movie',
    };
  }

  const episodes = $('article.postEp')
    .toArray()
    .map((el) => {
      const epUrl = $(el).find('a').first().attr('href');
      if (!epUrl) return null;
      const epTitle = $(el).find('div.title').first().text().trim() || undefined;
      const epNum = parseInt($(el).find('div.episodeNum span:last-child').first().text().trim(), 10) || 0;
      let epPoster = posterFromStyle($(el).find('div.imgSer').first().attr('style'));
      if (!epPoster) {
        const img = $(el).find('img').first();
        epPoster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
      }
      const abs = resolveUrl(epUrl, realUrl);
      return { season: 1, episode: epNum, name: epTitle, url: abs, data: abs, poster: epPoster };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .reverse();
  return {
    url: realUrl,
    title,
    description,
    poster: fixUrlNull(poster),
    data: realUrl,
    type: 'TvSeries',
    episodes: episodes.map(({ poster: _p, ...rest }) => rest),
  };
}

function buildEmbedUrl(serverName: string, serverId: string): string | null {
  const lower = serverName.toLowerCase();
  if (lower.includes('youtube')) return `https://www.youtube.com/embed/${serverId}`;
  if (lower === 'express') return serverId;
  if (lower.includes('daily') || lower.includes('dailymotion')) {
    return `https://www.dailymotion.com/embed/video/${serverId}`;
  }
  if (lower.includes('facebook')) return `https://app.videas.fr/embed/media/${serverId}`;
  if (lower.includes('estream')) return `https://arabveturk.com/embed-${serverId}.html`;
  if (lower.includes('arab hd') || lower.includes('arabhd')) {
    return `https://v.turkvearab.com/embed-${serverId}.html`;
  }
  if (lower.includes('red hd') || lower.includes('redhd')) return `https://iplayerhls.com/e/${serverId}`;
  if (lower.includes('pro hd') || lower.includes('prohd')) {
    return `https://w.larhu.com/play.php?id=${serverId}`;
  }
  if (lower === 'pro') return `https://mdna.upns.online/#${serverId}`;
  if (lower.includes('ok')) return `https://ok.ru/videoembed/${serverId}`;
  if (lower.includes('box')) return `https://youdboox.com/embed-${serverId}.html`;
  if (lower.includes('now')) return `https://extreamnow.org/embed-${serverId}.html`;
  return null;
}

function normalizeUrl(u: string | undefined, base?: string): string | null {
  const s = u?.trim();
  if (!s) return null;
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  if (base) {
    try {
      return new URL(s, base).href;
    } catch {
      return s;
    }
  }
  return s;
}

function urlFromCodeHtml(codeHtml: string | null, base: string): string | null {
  if (!codeHtml) return null;
  const $ = cheerio.load(codeHtml);
  const iframe = $('iframe[src]').first().attr('src');
  if (iframe) return normalizeUrl(resolveUrl(iframe, base), base);
  const source = $('source[src]').first().attr('src');
  if (source) return normalizeUrl(resolveUrl(source, base), base);
  const anchor = $('a[href]').first().attr('href');
  if (anchor) return normalizeUrl(resolveUrl(anchor, base), base);
  const direct = /https?:\/\/[^\s\"']+/.exec(codeHtml)?.[0];
  return direct ? normalizeUrl(direct, base) : null;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const pageUrl = resolveRealUrl(data);
  const $ = cheerio.load(await fetchHtml(pageUrl, MAIN_URL));
  const rawHref = $('a.fullscreen-clickable').first().attr('href')?.trim() ?? '';
  if (!rawHref) return [];

  let targetUrl = rawHref;
  let playerReferer = 'https://fashny.net/';
  const urlMatch = /[?&]url=([^&]+)/.exec(rawHref);
  if (urlMatch?.[1]) {
    try {
      let extracted = decodeURIComponent(urlMatch[1]);
      if (!/^https?:\/\//i.test(extracted)) extracted = decodeB64(extracted) ?? extracted;
      if (/^https?:\/\//i.test(extracted)) {
        targetUrl = extracted;
        const u = new URL(rawHref.startsWith('http') ? rawHref : `${MAIN_URL}/`);
        playerReferer = `${u.protocol}//${u.host}/`;
      }
    } catch {
      // Keep rawHref.
    }
  }

  const servers = new Map<string, string>();
  const postMatch = /[?&]post=([^&]+)/.exec(targetUrl);
  if (postMatch?.[1]) {
    try {
      const jsonStr = decodeB64(decodeURIComponent(postMatch[1])) ?? '';
      const payload = JSON.parse(jsonStr) as GessehPayload;
      for (const server of payload.servers ?? []) {
        if (!server.name || !server.id) continue;
        const embed = buildEmbedUrl(server.name, server.id);
        if (embed && !servers.has(embed)) servers.set(embed, server.name);
      }
    } catch {
      // JSON payload is best-effort.
    }
  }
  try {
    const $$ = cheerio.load(await fetchHtml(targetUrl, playerReferer));
    $$('ul.serversList li').each((_, li) => {
      const name = $$(li).attr('data-name')?.trim() || $$(li).text().trim() || 'server';
      const serverId = $$(li).attr('data-server')?.trim() ?? '';
      let embed: string | null = null;
      if (!serverId) {
        embed = urlFromCodeHtml($$(li).find('code').first().html(), targetUrl);
        if (!embed) {
          const a = $$(li).find('a').first();
          embed = normalizeUrl(a.attr('href'), targetUrl);
        }
      } else {
        embed = buildEmbedUrl(name, serverId);
      }
      if (embed && !servers.has(embed)) servers.set(embed, name);
    });
  } catch {
    // HTML server list is best-effort.
  }

  const streams: StreamResult[] = [];
  for (const [embedUrl] of servers) {
    const low = embedUrl.toLowerCase();
    if (low.includes('.m3u8') || low.includes('.mp4')) {
      streams.push({
        url: embedUrl,
        quality: 'Unknown',
        type: low.includes('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: targetUrl },
        subtitles: [],
        provider: PROVIDER_ID,
      });
      continue;
    }
    try {
      const extracted = await extractStream(embedUrl, targetUrl);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      streams.push({
        url: embedUrl,
        quality: 'Unknown',
        type: 'mp4',
        headers: { Referer: targetUrl },
        subtitles: [],
        provider: PROVIDER_ID,
      });
    }
  }
  return streams;
}

export const gessehScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
