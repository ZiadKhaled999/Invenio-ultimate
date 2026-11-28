// Port of kotlin-source/Arabic/Faselhd/Faselhd.kt
// (class FASELHD, display name "FASELHD").
//
// CF provider: requiresCloudflare: true, all GETs go through
// src/cloudflare/cfFetch(). POSTs (search AJAX fallback) use plain
// axios.post with no GET fallback (the fallback body is a JSON/HTML AJAX
// fragment, not a page).
//
// Faithfully ported: getMainPage (/main: #homeSlide slider, section#blockList
// blocks, most-watched div.slider), search (/?s= + admin-ajax dtc_live
// fallback), load (.singleInfo .title.h1 title, .seasonDiv onclick season
// URLs, div#epAll episode links, movie when no episodes), loadLinks
// (iframe[src] + [onclick] player_iframe URLs + player/embed script URLs +
// shortLink texts, each routed through extractStream()).
//
// Port-arounds:
// - CloudflareSolver.kt (Android WebView + CookieManager clearance hunter)
//   is Android-specific and NOT ported; TS uses the shared cfFetch() layer
//   (camoufox-js solve once on 403/503/429, cf_clearance cookie cached +
//   retried). Kotlin baseUrl() redirect-domain tracking is NOT ported; the
//   solver finalUrl stays internal to cfFetch, so MAIN_URL is a const.
// - Kotlin smartGet 429 retry loop => single cfFetch call (cfFetch retries
//   challenges internally; plain rate-limits surface as errors).
// - Kotlin's trailing-slash normalization is skipped for URLs containing '?'
//   so the ?s= search query is never corrupted by an appended '/'. Search
//   also skips Kotlin's pre-GET redirect-resolution request (cfFetch follows
//   redirects internally) and uses the search URL directly.
// - getMainPage always reads /main (the Kotlin default request); paginated
//   sub-listings (page > 1 on non-/main requests) have no TS equivalent, so
//   the page parameter is omitted and all sections are flattened into one
//   list. Slider cards map to 'Movie', block/most-watched cards to
//   'TvSeries' (Kotlin used newMovieSearchResponse for slides,
//   newTvSeriesSearchResponse for the rest).
// - Kotlin TvType set {Movie, TvSeries, Anime} => types
//   ['Movie', 'TvSeries', 'Anime'] (no Torrent to drop).
// - Fake "other season" placeholder episodes (hrefs ending in #fake pointing
//   back at the same page) are dropped; only real div#epAll episodes of the
//   current season page are returned, numbered with season = current season
//   index + 1 (Kotlin hardcoded season = 1 and relied on fake entries).
// - resolveWithWebView (hidden Android WebView m3u8 sniffer + JWPlayer
//   strategy JS + enc: decryptor) is Android-specific and NOT ported;
//   iframe URLs go through the generic extractStream() path, failures warn +
//   skip. M3u8Helper.generateM3u8 quality splitting is handled by extractors.
// - Score/actor enrichment, posterHeaders/backgroundPoster/recommendations
//   from load(): LoadResult/Episode have no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'FASELHD';
const PROVIDER_NAME = 'FASELHD';

const MAIN_URL = 'https://web31312x.faselhdx.bid';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

function baseHeaders(referer?: string): Record<string, string> {
  return {
    'User-Agent': UA,
    Referer: referer ?? `${MAIN_URL}/`,
    'Accept-Language': 'ar-EG,ar;q=0.9',
    'Upgrade-Insecure-Requests': '1',
  };
}

function withTrailingSlash(url: string): string {
  if (url.includes('?')) return url;
  if (url.endsWith('/')) return url;
  const last = url.substring(url.lastIndexOf('/') + 1);
  if (last.includes('.')) return url;
  return `${url}/`;
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(withTrailingSlash(url), {
    headers: baseHeaders(referer),
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function normalizeUrl(link: string | undefined | null, base: string): string | null {
  if (!link) return null;
  const t = link.trim();
  if (!t || t.startsWith('#') || t.toLowerCase().startsWith('javascript:')) return null;
  try {
    return new URL(t.startsWith('http') ? t : new URL(t, base).href).href;
  } catch {
    return null;
  }
}

function ownText($: cheerio.CheerioAPI, el: AnyNode): string {
  return $(el).clone().children().remove().end().text().trim();
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode, type: 'Movie' | 'TvSeries'): MediaResult | null {
  const url = normalizeUrl($(el).find('a').first().attr('href')?.trim(), MAIN_URL);
  if (!url) return null;
  const title = $(el).find('.h1, .h4, .h5').first().text().trim();
  if (!title) return null;
  const img = $(el).find('img').first();
  const posterRaw = img.attr('data-src')?.trim() || img.attr('src')?.trim();
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type,
    poster: posterRaw ? resolveUrl(posterRaw, MAIN_URL) : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/main`));
  const results: MediaResult[] = [];
  $('#homeSlide .swiper-slide').each((_, el) => {
    const url = normalizeUrl($(el).find('a').first().attr('href')?.trim(), MAIN_URL);
    if (!url) return;
    const title = $(el).find('.h1 a').first().text().trim() || $(el).find('.h1').first().text().trim();
    if (!title) return;
    const posterRaw = $(el).find('.poster img').first().attr('src')?.trim();
    results.push({
      name: title,
      url,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: posterRaw ? resolveUrl(posterRaw, MAIN_URL) : undefined,
    });
  });
  $('section#blockList').each((_, block) => {
    $(block)
      .find('.blockMovie, .postDiv, .epDivHome')
      .each((_, item) => {
        const r = toSearchResult($, item, 'TvSeries');
        if (r) results.push(r);
      });
  });
  $('div.slider').each((_, slider) => {
    if (!$(slider).find('.h4').first().text().includes('مشاهدة')) return;
    $(slider)
      .find('.itemviews .postDiv')
      .each((_, item) => {
        const r = toSearchResult($, item, 'TvSeries');
        if (r) results.push(r);
      });
  });
  return results;
}

async function search(query: string, page?: number): Promise<MediaResult[]> {
  const p = page ?? 1;
  const encoded = encodeURIComponent(query);
  const searchUrl = p <= 1 ? `${MAIN_URL}/?s=${encoded}` : `${MAIN_URL}/page/${p}/?s=${encoded}`;
  const $ = cheerio.load(await fetchHtml(searchUrl, MAIN_URL));
  const results: MediaResult[] = [];
  $('div#postList div.postDiv, div.postDiv, article').each((_, el) => {
    const r = toSearchResult($, el, 'TvSeries');
    if (r) results.push(r);
  });
  if (results.length > 0 || p !== 1) return results;

  // AJAX fallback: admin-ajax dtc_live (Kotlin makeAjaxRequest + CF retry).
  try {
    const res = await axios.post<string>(
      `${MAIN_URL}/wp-admin/admin-ajax.php`,
      new URLSearchParams({ action: 'dtc_live', trsearch: query }).toString(),
      {
        headers: {
          ...baseHeaders(searchUrl),
          'X-Requested-With': 'XMLHttpRequest',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        timeout: TIMEOUT,
        responseType: 'text',
      }
    );
    const body = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    if (!body.trim()) return results;
    const $$ = cheerio.load(body);
    $$('div.postDiv, article, .result, .search-item').each((_, el) => {
      const r = toSearchResult($$, el, 'TvSeries');
      if (r) results.push(r);
    });
  } catch {
    console.warn('[FASELHD] ajax search fallback failed, returning direct results');
  }
  return results;
}

const SEASON_HREF_RE = /window\.location\.href\s*=\s*['"]([^'"]+)['"]/;

async function load(url: string): Promise<LoadResult> {
  const absoluteUrl = url.startsWith('/') ? `${MAIN_URL}${url}` : url;
  const $ = cheerio.load(await fetchHtml(absoluteUrl, absoluteUrl));
  const titleNode = $('.singleInfo .title.h1').first().get(0);
  const title = (titleNode ? ownText($, titleNode) : '').replace(/\\n/g, ' ').trim();
  if (!title) throw new Error(`[FASELHD] no title for page: ${absoluteUrl}`);
  const plotRaw = $('.singleDesc p, .story p').first().text().replace(/\\n/g, ' ').trim();
  const posterRaw =
    $('meta[itemprop=image]').first().attr('content')?.trim() ||
    $('.posterImg img.poster').first().attr('src')?.trim();
  const poster = posterRaw ? resolveUrl(posterRaw, absoluteUrl) : undefined;

  const seasonLinks: Array<{ name: string; url: string }> = [];
  $('.seasonDiv').each((idx, el) => {
    const m = SEASON_HREF_RE.exec($(el).attr('onclick') ?? '');
    if (!m?.[1]) return;
    const raw = m[1].trim();
    const full = raw.startsWith('http') ? raw : `${MAIN_URL}${raw.startsWith('/') ? '' : '/'}${raw}`;
    const name = $(el).find('.title').first().text().replace(/\\n/g, '').trim() || `الموسم ${idx + 1}`;
    seasonLinks.push({ name, url: full });
  });

  const parseEps = (doc: cheerio.CheerioAPI, base: string, prefix?: string): Episode[] => {
    const eps: Episode[] = [];
    doc('div#epAll a').each((_, a) => {
      const href = normalizeUrl(doc(a).attr('href')?.trim(), base);
      if (!href) return;
      const rawTitle = ownText(doc, a) || doc(a).text().trim();
      const clean = rawTitle.replace(/\\n/g, '').trim();
      if (!clean || clean.includes('باقي الحلقات') || clean.includes('المزيد')) return;
      const numMatch = /\d+/.exec(clean);
      eps.push({
        season: 1,
        episode: numMatch ? parseInt(numMatch[0], 10) : eps.length + 1,
        name: prefix ? `${prefix} - ${clean}` : clean || undefined,
        url: href,
        data: href,
      });
    });
    return eps;
  };

  if (seasonLinks.length > 0) {
    const strip = (u: string): string => u.replace(/\/+$/, '');
    let currentIdx = seasonLinks.findIndex((s) => strip(s.url) === strip(absoluteUrl));
    if (currentIdx === -1) {
      const h1 = $('.singleInfo .title.h1').first().text();
      currentIdx = seasonLinks.findIndex((s) => h1.includes(s.name));
    }
    if (currentIdx === -1) currentIdx = 0;
    const current = seasonLinks[currentIdx];
    const eps = parseEps($, current.url, current.name).map((ep) => ({
      ...ep,
      season: currentIdx + 1,
    }));
    if (eps.length > 0) {
      return {
        url: absoluteUrl,
        title,
        description: plotRaw || undefined,
        poster,
        data: current.url,
        type: 'TvSeries',
        episodes: eps,
      };
    }
    return {
      url: absoluteUrl,
      title,
      description: plotRaw || undefined,
      poster,
      data: absoluteUrl,
      type: 'Movie',
    };
  }

  const direct = parseEps($, absoluteUrl);
  if (direct.length > 0) {
    return {
      url: absoluteUrl,
      title,
      description: plotRaw || undefined,
      poster,
      data: absoluteUrl,
      type: 'TvSeries',
      episodes: direct,
    };
  }
  return {
    url: absoluteUrl,
    title,
    description: plotRaw || undefined,
    poster,
    data: absoluteUrl,
    type: 'Movie',
  };
}

const BLOCKED_IFRAME_HOSTS = [
  'google.com/recaptcha',
  'google.com/ads',
  'googlesyndication.com',
  'googletagmanager.com',
];
const ONCLICK_IFRAME_RE = /player_iframe\.location\.href\s*=\s*['"]([^'"]+)['"]/;
const SCRIPT_URL_RE = /https?:\/\/[^\s"'<>]+/g;

function extractIframeSources($: cheerio.CheerioAPI, base: string): string[] {
  const found = new Set<string>();
  const add = (raw: string | undefined): void => {
    if (!raw) return;
    const normalized = normalizeUrl(raw.replace(/&amp;/g, '&'), base);
    if (!normalized) return;
    if (BLOCKED_IFRAME_HOSTS.some((h) => normalized.includes(h))) return;
    found.add(normalized);
  };
  $('iframe[src]').each((_, el) => {
    add($(el).attr('src'));
  });
  $('[onclick]').each((_, el) => {
    const m = ONCLICK_IFRAME_RE.exec($(el).attr('onclick') ?? '');
    if (m?.[1]) add(m[1]);
  });
  $('script').each((_, el) => {
    const data = $(el).html() ?? '';
    if (!data.trim()) return;
    SCRIPT_URL_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = SCRIPT_URL_RE.exec(data)) !== null) {
      if (m[0].includes('player') || m[0].includes('embed')) add(m[0]);
    }
  });
  $('div.shortLink, span#liskSh, a[data-src]').each((_, el) => {
    const text = $(el).text().trim();
    if (text.startsWith('http')) add(text);
    const ds = $(el).attr('data-src')?.trim();
    if (ds?.startsWith('http')) add(ds);
  });
  return [...found];
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const iframeUrls = extractIframeSources($, data);
  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  for (const link of iframeUrls) {
    if (seen.has(link)) continue;
    seen.add(link);
    try {
      const extracted = await extractStream(link, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[FASELHD] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const faselhdScraper: ProviderScraper = {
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
