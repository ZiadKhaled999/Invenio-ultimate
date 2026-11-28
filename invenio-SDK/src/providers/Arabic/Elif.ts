// Port of kotlin-source/Arabic/Elif/elif.kt
// (class ElifNewsProvider, display name "Elif").
//
// CF provider: requiresCloudflare: true, all GETs go through
// src/cloudflare/cfFetch(). This provider has no POSTs (Kotlin uses
// app.get only), so there is no axios.post path.
//
// Faithfully ported: getMainPage (ul.pm-ul-browse-videos li /
// ul#pm-grid li cards), search (/search.php?keywords=, ul#pm-grid li),
// load (h1[itemprop=name], og:image/og:description, series iff
// .serie_eps or #Season0, episodes from "#Season0 a, .tabcontent a"
// reversed with index+1 numbering), loadLinks (link[itemprop=embedUrl]
// + #BiBplayer a.xtgo -> .embeding ul li [data-embed] servers, each via
// extractStream() plus manual packer-unpack/file: m3u8 fallback with a
// verify GET, vidspeed gets the extra UA/Origin header bundle).
//
// Port-arounds:
// - CloudflareSolver.kt (Android WebView + CookieManager cookie hunter)
//   is Android-specific and NOT ported; TS uses the shared cfFetch() layer
//   (camoufox-js solve once on 403/503/429, cf_clearance cookie cached +
//   retried). safeGet/solverMutex/applyCookiesAndAgent/isCloudflareBlock
//   all collapse into cfFetch. CloudflareSolver.EXACT_USER_AGENT is not in
//   the snapshot, so an equivalent Android Chrome UA const is used.
// - Kotlin mainUrl domain-update on solver redirect is NOT ported; the
//   solver finalUrl stays internal to cfFetch, so MAIN_URL is a const.
// - Kotlin mainPageOf() has 7 section URLs, but TS getMainPage(page?) takes
//   no request; it fetches the "$mainUrl/home12" homepage entry with the
//   same card selector.
// - Kotlin search() interpolates the raw query; TS uses encodeURIComponent.
// - Kotlin toSearchResult() calls fixUrl("") on a missing thumb; TS drops
//   the poster (undefined) instead of resolving the empty string.
// - TvType.Movie/TvSeries -> MediaResult type 'Movie'/'TvSeries'. 'Anime'
//   is kept in types (Kotlin supportedTypes lists it) although
//   toSearchResult() only ever emits Movie/TvSeries (preserved as-is).
// - Kotlin newEpisode() defaults season; TS Episode requires it, so
//   season: 1 is set explicitly.
// - Kotlin coroutineScope/async per-server fan-out => TS sequential
//   for-loop; per-server exceptions (swallowed silently in Kotlin) use
//   try/catch + continue.
// - Kotlin loadExtractor(url, referer) => extractStream(url, referer);
//   UnsupportedHostError warns + skips, never crashes.
// - Kotlin newExtractorLink(source=name, name=serverName, referer=domain,
//   quality Unknown) => StreamResult { url, quality 'Unknown',
//   type 'hls', headers {Referer: domain} (+ full UA bundle for vidspeed),
//   subtitles: [], provider }.
// - Kotlin Int division in getBaseNString => Math.floor.
// - Kotlin app.get verify (timeout 10s) returning non-200 => skip; axios
//   throws on non-2xx, which is caught and skipped (same outcome).

import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'ElifNewsProvider';
const PROVIDER_NAME = 'Elif';

const MAIN_URL = 'https://n.elif.news';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';
const VIDSPEED_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Mobile Safari/537.36';

function baseHeaders(referer?: string): Record<string, string> {
  return {
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'ar-EG,ar;q=0.9',
    'Sec-Ch-Ua': '"Chromium";v="137", "Not/A)Brand";v="24"',
    'Sec-Ch-Ua-Platform': '"Android"',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Upgrade-Insecure-Requests': '1',
    'User-Agent': UA,
    Referer: referer ?? `${MAIN_URL}/`,
  };
}

async function cfGet(url: string, referer?: string, extraHeaders: Record<string, string> = {}) {
  return cfFetch(url, {
    headers: { ...baseHeaders(referer), ...extraHeaders },
    timeout: TIMEOUT,
    responseType: 'text',
  });
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfGet(url, referer);
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function safeFixUrl(href: string | undefined, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return null;
  }
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const titleEl = $(el).find('.caption h3 a').first();
  if (!titleEl.length) return null;
  const title = titleEl.text().trim();
  if (!title) return null;
  const url = safeFixUrl(titleEl.attr('href'), MAIN_URL);
  if (!url) return null;
  const thumb = $(el).find('.pm-video-thumb img').first().attr('src');
  const poster = thumb ? (safeFixUrl(thumb, MAIN_URL) ?? undefined) : undefined;
  const isTv = url.includes('series') || title.includes('الحلقة') || title.includes('الموسم');
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isTv ? 'TvSeries' : 'Movie',
    ...(poster ? { poster } : {}),
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/home12`));
  const results: MediaResult[] = [];
  $('ul.pm-ul-browse-videos li, ul#pm-grid li').each((_, el) => {
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search.php?keywords=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('ul#pm-grid li').each((_, el) => {
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const title = $('h1[itemprop=name]').first().text().trim();
  if (!title) throw new Error(`[Elif] no title for page: ${url}`);
  const rawPoster = $('meta[property="og:image"]').first().attr('content');
  const poster = rawPoster ? (safeFixUrl(rawPoster, url) ?? undefined) : undefined;
  const description = $('meta[property="og:description"]').first().attr('content');

  const isSeries = $('.serie_eps').first().length > 0 || $('#Season0').first().length > 0;
  if (isSeries) {
    const episodes: Episode[] = [];
    $('#Season0 a, .tabcontent a')
      .toArray()
      .reverse()
      .forEach((element, index) => {
        const epHref = $(element).attr('href');
        if (!epHref) return;
        const epTitle = $(element).attr('title')?.trim() || `الحلقة ${index + 1}`;
        const epUrl = safeFixUrl(epHref, url);
        if (!epUrl) return;
        episodes.push({ season: 1, episode: index + 1, name: epTitle, url: epUrl, data: epUrl });
      });
    return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
  }
  return { url, title, description, poster, data: url, type: 'Movie' };
}

const PACKER_RE =
  /eval\(function\(p,a,c,k,e,[rd]\)\{.*?\}\((['"])(.*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*(['"])(.*?)\5\.split\(['"]\|['"]\)/;

function baseNString(num: number, base: number): string {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (base <= 36) return num.toString(base);
  let n = num;
  let res = '';
  while (n > 0) {
    res = chars[n % base] + res;
    n = Math.floor(n / base);
  }
  return res === '' ? '0' : res;
}

function deobfuscatePacker(packed: string): string {
  try {
    const match = PACKER_RE.exec(packed);
    if (!match) return '';
    const p = match[2] ?? '';
    const a = parseInt(match[3] ?? '', 10);
    const c = parseInt(match[4] ?? '', 10);
    const k = (match[6] ?? '').split('|');
    if (Number.isNaN(a) || Number.isNaN(c)) return '';
    const dict = new Map<string, string>();
    for (let i = 0; i < c; i++) {
      const key = baseNString(i, a);
      dict.set(key, k[i] ? k[i] : key);
    }
    return p.replace(/\b\w+\b/g, (word) => dict.get(word) ?? word);
  } catch {
    return '';
  }
}

function extractLogic(htmlText: string): string {
  try {
    const startMarker = 'eval(function(p,a,c,k,e,d)';
    const startIdx = htmlText.indexOf(startMarker);
    if (startIdx !== -1) {
      const endMarker = ".split('|')))";
      const endIdx = htmlText.indexOf(endMarker, startIdx);
      if (endIdx !== -1) {
        const packedJs = htmlText.substring(startIdx, endIdx + endMarker.length);
        const unpacked = deobfuscatePacker(packedJs);
        if (unpacked !== '') return unpacked;
      }
    }
  } catch {
    // ignore
  }
  return htmlText;
}

function findM3u8(text: string): string | null {
  const fileMatch = /file\s*:\s*["']([^"']+)["']/.exec(text);
  if (fileMatch?.[1]) return fileMatch[1];
  const m3u8Match = /(https?:\/\/[^\s"'<>]+?\.m3u8[^\s"'<>?]*(?:\?[^\s"'<>]*)?)/.exec(text);
  return m3u8Match?.[1] ?? null;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const streams: StreamResult[] = [];
  const $ = cheerio.load(await fetchHtml(data, data));

  const embedUrl = $('link[itemprop=embedUrl]').first().attr('href')?.trim();
  if (embedUrl) {
    try {
      const extracted = await extractStream(embedUrl, data);
      for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
    } catch {
      console.warn(`[Elif] unsupported host, skipping: ${embedUrl}`);
    }
  }

  const xtgoLink = $('#BiBplayer a.xtgo').first().attr('href')?.trim();
  if (!xtgoLink) return streams;
  const resolvedXtgoUrl = safeFixUrl(xtgoLink, data);
  if (!resolvedXtgoUrl) return streams;

  let playerHtml: string;
  try {
    playerHtml = await fetchHtml(resolvedXtgoUrl, data);
  } catch {
    return streams;
  }
  const playerDoc = cheerio.load(playerHtml);

  const servers = playerDoc('.embeding ul li').toArray();
  for (const server of servers) {
    const embedSource = playerDoc(server).attr('data-embed')?.trim();
    if (!embedSource) continue;
    const serverUrl = safeFixUrl(embedSource, resolvedXtgoUrl);
    if (!serverUrl) continue;

    try {
      const extracted = await extractStream(serverUrl, resolvedXtgoUrl);
      for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
    } catch {
      console.warn(`[Elif] unsupported host, skipping: ${serverUrl}`);
    }

    try {
      const uri = new URL(serverUrl);
      const domain = `${uri.protocol}//${uri.host}/`;
      const serverName = uri.host.replace('www.', '').toLowerCase();
      const serverRes = await cfGet(serverUrl, resolvedXtgoUrl);
      if (serverRes.status !== 200) continue;
      const content = extractLogic(
        typeof serverRes.data === 'string' ? serverRes.data : String(serverRes.data ?? '')
      );
      const videoLink = findM3u8(content);
      if (!videoLink) continue;
      const finalVideoUrl = safeFixUrl(videoLink, serverUrl);
      if (!finalVideoUrl) continue;
      const isVidspeed = serverName.includes('vidspeed');
      const verifyHeaders: Record<string, string> = isVidspeed
        ? {
            Accept: '*/*',
            Origin: domain.replace(/\/$/, ''),
            Referer: domain,
            'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
          }
        : { Referer: domain, Origin: domain.replace(/\/$/, '') };
      try {
        const check = await cfGet(finalVideoUrl, undefined, verifyHeaders);
        if (check.status !== 200) continue;
      } catch {
        continue;
      }
      streams.push({
        url: finalVideoUrl,
        quality: 'Unknown',
        type: 'hls',
        headers: isVidspeed
          ? {
              'User-Agent': VIDSPEED_UA,
              Accept: '*/*',
              Origin: domain.replace(/\/$/, ''),
              Referer: domain,
              'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
            }
          : { Referer: domain },
        subtitles: [],
        provider: PROVIDER_ID,
      });
    } catch {
      continue;
    }
  }
  return streams;
}

export const elifScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'Anime'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
