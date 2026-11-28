// Port of kotlin-source/Arabic/MyCimaProvider.kt
// (class MyCimaProvider, display name "MyCima").
//
// Faithfully ported: redirect-resolving baseUrl, getMainPage (7 static
// sections), search (/filtering/?keywords=), load (episode->series
// escape, SeasonsList/Seasons--Episodes + Episodes.php AJAX POST with
// post_id, distinct sorted episodes), loadLinks (watch + download lists,
// govid//go/ base64 + deep-extract atob/iframe/media-regex, else
// extractStream).
//
// Port-arounds:
// - Cloudflare WebView bypass (hidden 1x1 WebView + cf_clearance poll)
//   is Android-specific and NOT ported; plain axios with browser headers.
// - Kotlin amap()/coroutineScope fan-out => TS sequential for-loop.
// - CookieManager jar => no cookie persistence (stateless requests).
// - Score/tags/recommendations from load(): LoadResult has no such
//   fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'MyCimaProvider';
const PROVIDER_NAME = 'MyCima';

const MAIN_URL = 'https://mycima.living';
const TIMEOUT = 15000;
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

let cachedBase: string | null = null;

async function baseUrl(): Promise<string> {
  if (cachedBase) return cachedBase;
  try {
    const res = await axios.get(MAIN_URL, {
      headers: { 'User-Agent': ANDROID_UA },
      timeout: TIMEOUT,
      maxRedirects: 5,
    });
    const finalUrl =
      (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? MAIN_URL;
    const u = new URL(finalUrl);
    cachedBase = `${u.protocol}//${u.host}`;
  } catch {
    cachedBase = MAIN_URL;
  }
  return cachedBase;
}

/** Test hook: reset the cached redirect base between unit tests. */
export function __resetMyCimaForTests(): void {
  cachedBase = null;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function smartGet(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': ANDROID_UA, Referer: MAIN_URL },
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 5,
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function posterFromSpan($: cheerio.CheerioAPI, el: AnyNode): string | undefined {
  const span = $(el).find('span.BG--GridItem').first();
  const style = span.attr('style') ?? span.attr('data-lazy-style') ?? '';
  const m = /url\((.*?)\)/.exec(style);
  return m?.[1]?.replace(/['"]/g, '').trim() || undefined;
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode, base: string): MediaResult | null {
  const a = $(el).find('div.Thumb--GridItem a').first();
  const href = a.attr('href');
  const title = $(el).find('strong').first().text().trim().split('\n')[0]?.trim();
  if (!href || !title) return null;
  const url = resolveUrl(href, base);
  const noEpisode = $(el).find('div.Episode--number').length === 0;
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: noEpisode && !url.includes('/series/') ? 'Movie' : 'TvSeries',
    poster: posterFromSpan($, el),
  };
}

const MAIN_SECTIONS: Array<[string, string]> = [
  ['/', 'احدث الاضافات'],
  ['/movies/', 'movies'],
  ['/series/', 'series'],
  ['/category/افلام-اجنبي/', 'افلام اجنبي'],
  ['/category/مسلسلات-عربي/', 'مسلسلات عربي'],
  ['/category/افلام-انمي/', 'افلام انمي'],
  ['/category/مسلسلات-انمي/', 'مسلسلات انمي'],
];

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const base = await baseUrl();
  const results: MediaResult[] = [];
  for (const [path] of MAIN_SECTIONS) {
    const clean = path === '/' ? '/' : `${path.replace(/\/$/, '')}/`;
    const url = page > 1 && path !== '/' ? `${base}${clean.replace(/\/$/, '')}/page/${page}/` : `${base}${clean}`;
    try {
      const $ = cheerio.load(await smartGet(url));
      $('div.Grid--WecimaPosts div.GridItem, div#MainFiltar div.GridItem, div.Slider--Grid div.GridItem').each(
        (_, el) => {
          const r = toSearchResult($, el, base);
          if (r) results.push(r);
        },
      );
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const base = await baseUrl();
  const $ = cheerio.load(
    await smartGet(`${base}/filtering/?keywords=${encodeURIComponent(query)}`),
  );
  const results: MediaResult[] = [];
  $('div#MainFiltar div.GridItem').each((_, el) => {
    const r = toSearchResult($, el, base);
    if (r) results.push(r);
  });
  return results;
}

function extractNumbers(text: string): number | null {
  const m = /(\d+)/.exec(text);
  return m?.[1] ? parseInt(m[1], 10) : null;
}

function fixBase64Padding(s: string): string {
  let t = s.trim();
  while (t.length % 4 !== 0) t += '=';
  return t;
}

function smartDecode(raw: string): string | null {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) return s;
  try {
    const decoded = Buffer.from(fixBase64Padding(s), 'base64').toString('utf-8').trim();
    if (decoded.includes('http')) return decoded;
  } catch {
    // Try reversed.
  }
  try {
    const reversed = s.split('').reverse().join('');
    const decoded = Buffer.from(fixBase64Padding(reversed), 'base64').toString('utf-8').trim();
    if (decoded.includes('http')) return decoded;
  } catch {
    // No luck.
  }
  return null;
}

async function load(url: string): Promise<LoadResult> {
  const base = await baseUrl();
  let $ = cheerio.load(await smartGet(url));

  const seriesEscape = $('ul.Terms--Content--Single-begin li:contains(المسلسل) a').first().attr('href');
  if (seriesEscape) {
    return load(resolveUrl(seriesEscape, url));
  }

  let title = $('div.Title--Content--Single-begin > h1').first().text().trim().split('\n')[0]?.trim() ?? '';
  if (!title) {
    title =
      $('meta[property="og:title"]').first().attr('content')?.replace(/ - وي سيما.*| - ماي سيما.*/g, '').trim() ?? '';
  }
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const styleTop = $('wecima.separated--top, .separated--top').first().attr('style') ?? '';
  const poster = /url\((.*?)\)/.exec(styleTop)?.[1]?.replace(/['"]/g, '').trim() || undefined;
  const yearText = $('div.Title--Content--Single-begin h1 a').first().text().trim();
  const year = parseInt(yearText, 10) || undefined;
  const description = $('div.StoryMovieContent').first().text().trim() || undefined;

  const hasSeasons = $('div.SeasonsList, .Seasons--Episodes').length > 0;
  if (!hasSeasons) {
    return { url, title, description, poster, year, data: url, type: 'Movie' };
  }

  let postId: string | null = null;
  const postIdEl =
    $('input[name="post_id"]').first().attr('value') ??
    $('[data-post_id]').first().attr('data-post_id') ??
    $('[data-postid]').first().attr('data-postid') ??
    $('meta[name="post_id"]').first().attr('content');
  if (postIdEl && /\d{3,}/.test(postIdEl)) {
    postId = postIdEl;
  } else {
    const scripts = $('script').toArray().map((el) => $(el).html() ?? '').join('\n');
    postId = /(?:post_id|postid)['"]?\s*[:=]\s*['"]?(\d{3,})/.exec(scripts)?.[1] ?? null;
  }

  const seasonAnchors = $('div.SeasonsList ul li a, .Seasons--Episodes ul li a').toArray();
  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  let seasonIndex = 0;
  for (const a of seasonAnchors) {
    seasonIndex += 1;
    const seasonIdRaw = $(a).attr('data-season') ?? $(a).attr('data-season-id') ?? '';
    const hrefRaw = $(a).attr('href') ?? $(a).attr('data-href') ?? '';
    const labelText = $(a).text().trim();
    const seasonNum =
      extractNumbers(labelText) ??
      (seasonIdRaw.length <= 3 ? extractNumbers(seasonIdRaw) : null) ??
      seasonIndex;
    const seasonLabel = labelText || `الموسم ${seasonNum}`;

    let epLinks: Array<{ href: string; title: string }> = [];
    if (seasonIdRaw && postId) {
      try {
        const ajaxHtml = (
          await axios.post<string>(
            `${base}/wp-content/themes/mycima/Ajaxt/Single/Episodes.php`,
            new URLSearchParams({ season: seasonIdRaw, post_id: postId }).toString(),
            {
              headers: {
                'User-Agent': ANDROID_UA,
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest',
                Referer: url,
              },
              timeout: TIMEOUT,
              responseType: 'text',
            },
          )
        ).data;
        const text = typeof ajaxHtml === 'string' ? ajaxHtml : '';
        const $$ = cheerio.load(text);
        $$('a[href], div.EpisodesList a[href]').each((_, ep) => {
          const href = $$(ep).attr('href');
          if (href) epLinks.push({ href, title: $$(ep).text().trim() });
        });
      } catch {
        // Fall through to page fetch.
      }
    }
    if (epLinks.length === 0 && hrefRaw) {
      try {
        const $$ = cheerio.load(await smartGet(resolveUrl(hrefRaw, url)));
        $$('div.EpisodesList a[href]').each((_, ep) => {
          const href = $$(ep).attr('href');
          if (!href || $$(ep).closest('.SeasonsList').length > 0) return;
          epLinks.push({ href, title: $$(ep).text().trim() });
        });
      } catch {
        // Best-effort.
      }
    }
    if (epLinks.length === 0) {
      const block = $(a).closest('div.SeasonsList, div.Seasons--Episodes');
      block.find('a[href]').each((_, ep) => {
        const href = $(ep).attr('href');
        if (!href || $(ep).closest('ul').length > 0) return;
        epLinks.push({ href, title: $(ep).text().trim() });
      });
    }

    let epCounter = 0;
    for (const { href, title: epTitle } of epLinks) {
      epCounter += 1;
      const epNum =
        /الحلقة\s*(\d+)/.exec(epTitle)?.[1] ??
        /\b(\d{1,3})\b/.exec(epTitle)?.[1] ??
        String(epCounter);
      const abs = resolveUrl(href, url);
      episodes.push({
        season: seasonNum,
        episode: parseInt(epNum, 10) || epCounter,
        name: `${seasonLabel} الحلقة ${parseInt(epNum, 10) || epCounter}`,
        url: abs,
        data: abs,
      });
    }
  }

  if (episodes.length === 0) {
    $('div.EpisodesList a[href], a.episode[href]').each((_, ep) => {
      const href = $(ep).attr('href');
      if (!href) return;
      const abs = resolveUrl(href, url);
      episodes.push({
        season: 1,
        episode: episodes.length + 1,
        name: $(ep).text().trim() || undefined,
        url: abs,
        data: abs,
      });
    });
  }

  const seen = new Set<string>();
  const distinct = episodes.filter((e) => (seen.has(e.data) ? false : (seen.add(e.data), true)));
  distinct.sort((a, b) => a.season - b.season || a.episode - b.episode);
  if (distinct.length === 0) {
    return { url, title, description, poster, year, data: url, type: 'Movie' };
  }
  return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes: distinct };
}

async function deepExtractGovid(pageUrl: string, referer: string): Promise<string | null> {
  try {
    const html = await smartGet(pageUrl);
    const atobMatch = /atob\s*\(\s*["']([^"']+)["']\s*\)/.exec(html)?.[1];
    if (atobMatch) {
      const decoded = smartDecode(atobMatch);
      if (decoded) return decoded;
    }
    const iframe = cheerio.load(html)('iframe[src]').first().attr('src')?.trim();
    if (iframe) {
      const abs = iframe.startsWith('//') ? `https:${iframe}` : iframe;
      if (/^https?:\/\//i.test(abs)) return abs;
    }
    const media = /["'](https?:\/\/[^"']+\.(?:m3u8|mp4|php)[^"']*)["']/.exec(html)?.[1];
    if (media) return media.replace(/\\\//g, '/');
  } catch {
    // Best-effort.
  }
  void referer;
  return null;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await smartGet(data);
  const $ = cheerio.load(html);
  const watchItems = $('ul#watch li[data-watch]')
    .toArray()
    .map((el) => ({
      raw: $(el).attr('data-watch')?.trim() ?? '',
      name: $(el).text().trim().replace(/\s+/g, ' ') || 'watch',
    }))
    .filter((w) => w.raw.length > 0);
  $('ul.List--Download--Wecima--Single li a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (href) watchItems.push({ raw: href, name: $(el).text().trim() || 'تحميل' });
  });

  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  for (const { raw } of watchItems) {
    let finalUrl: string | null = null;
    if (raw.includes('govid')) {
      if (raw.includes('=') && !raw.includes('pic=')) {
        finalUrl = smartDecode(raw.substring(raw.lastIndexOf('=') + 1));
      } else {
        finalUrl = await deepExtractGovid(raw, data);
      }
    } else if (raw.includes('/go/')) {
      const token = raw.substring(raw.lastIndexOf('/go/') + 4).replace(/\/$/, '');
      finalUrl = smartDecode(token);
    } else if (/^https?:\/\//i.test(raw)) {
      finalUrl = raw;
    }
    if (!finalUrl || seen.has(finalUrl)) continue;
    seen.add(finalUrl);
    try {
      const extracted = await extractStream(finalUrl, data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${finalUrl}`);
    }
  }
  return streams;
}

export const myCimaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie', 'Anime', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
