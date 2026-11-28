// Port of kotlin-source/Arabic/Cimalight/cimalight.kt
// (class CimaLightProvider, display name "CimaLight").
//
// CF provider: requiresCloudflare: true, all GETs go through
// src/cloudflare/cfFetch().
//
// Faithfully ported: getMainPage (main16 featured carousel + section-head
// walk + sidebar block-series fallback), search (search.php?keywords=,
// ul#pm-grid li), load (h1[itemprop=name], video-bibplayer-poster style,
// div[itemprop=description] p, SeasonsBox/مسلسل series gate,
// SeasonsEpisodesMain tabcontent + button[onclick*=id] season names,
// episodes.reversed()), loadLinks (a.xtgo intermediate page,
// div.embeding ul li[data-embed] http links, each routed through
// extractStream()).
//
// Port-arounds:
// - Kotlin CloudflareSolver (Android WebView + CookieManager cookie hunter,
//   CloudflareSolver.kt in the same dir) is Android-specific and NOT ported;
//   TS uses the shared cfFetch() layer (camoufox-js solve once on
//   403/503/429, cf_clearance cookie cached + retried). Kotlin
//   getDocOrSolve savedCookies map => cfFetch cookie jar. Never catch
//   CloudflareUnsupportedError in the scraper.
// - Kotlin mainUrl domain-update on solver redirect is NOT ported; the
//   solver finalUrl stays internal to cfFetch, so MAIN_URL is a const.
// - Kotlin getMainPage(page, MainPageRequest) serves 4 sections
//   (main16/movies/episodes/all-series) as HomePageResponse lists; the TS
//   ProviderScraper.getMainPage(page?) takes no section argument, so only
//   the default main16 page is fetched and its sections are flattened into
//   a single MediaResult[] (deduped by URL).
// - Kotlin search interpolates the raw query string; TS uses
//   encodeURIComponent (same result for plain queries, safe for spaces).
// - Kotlin newEpisode allows a null episode number; TS Episode requires a
//   number, so unparseable episode numbers fall back to list position.
// - Kotlin intermediate loadLinks fetch is a plain app.get; TS routes it
//   through cfFetch like every other GET.
// - Kotlin div.embeding amap fan-out => TS sequential for-loop.
// - Kotlin loadExtractor => TS extractStream(); unsupported hosts warn +
//   skip, never crash.

import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'CimaLightProvider';
const PROVIDER_NAME = 'CimaLight';

const MAIN_URL = 'https://r.cimalight.co';
const MAIN_PAGE_URL = `${MAIN_URL}/main16`;
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36';

function baseHeaders(referer?: string): Record<string, string> {
  return {
    'User-Agent': UA,
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
    'Accept-Language': 'ar-EG,ar;q=0.9',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    Pragma: 'no-cache',
    'Sec-Ch-Ua': '"Chromium";v="146", "Not-A.Brand";v="24", "Google Chrome";v="146"',
    'Sec-Ch-Ua-Mobile': '?1',
    'Sec-Ch-Ua-Platform': '"Android"',
    'Sec-Fetch-Site': 'none',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-User': '?1',
    'Sec-Fetch-Dest': 'document',
    'Upgrade-Insecure-Requests': '1',
    Referer: referer ?? `${MAIN_URL}/`,
  };
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: baseHeaders(referer),
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function fixUrl(href: string | undefined, base: string): string {
  const t = (href ?? '').trim();
  if (!t) return base;
  try {
    return new URL(t, base).href;
  } catch {
    return t;
  }
}

function fixUrlNull(href: string | undefined, base: string): string | undefined {
  const t = (href ?? '').trim();
  if (!t) return undefined;
  try {
    return new URL(t, base).href;
  } catch {
    return undefined;
  }
}

/** Mirrors Kotlin substringAfter("url(").substringBefore(")") / url('...') parsing. */
function styleUrl(style: string | undefined): string | undefined {
  if (!style) return undefined;
  const after = style.split('url(')[1];
  if (after === undefined) return undefined;
  const raw = after.split(')')[0]?.replace(/['"]/g, '').trim();
  return raw ? raw : undefined;
}

function digitsOf(value: string | undefined): string {
  return (value ?? '').replace(/[^0-9]/g, '');
}

function toSearchResult(el: cheerio.Cheerio<AnyNode>, base: string): MediaResult | null {
  const linkElement = el.find('a:not(.pm-watch-later-add)').first();
  if (!linkElement.length) return null;
  const href = fixUrl(linkElement.attr('href'), base);

  const title =
    el.find('h3 a').first().text().trim() ||
    el.find('div.title').first().text().trim() ||
    (linkElement.attr('title') ?? '').trim();
  if (!title || href.includes('#')) return null;

  const style = el.find('div[style*=background-image]').first().attr('style');
  const posterRaw = el.find('img').first().attr('src') ?? (style ? styleUrl(style) : undefined);
  const poster = fixUrlNull(posterRaw, base);

  const isTvSeries =
    href.includes('/episode/') ||
    href.includes('/series/') ||
    title.includes('مسلسل') ||
    el.find('span.ep, div.ribbon').first().length > 0;

  return {
    name: title,
    url: href,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isTvSeries ? 'TvSeries' : 'Movie',
    poster,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_PAGE_URL));
  const results: MediaResult[] = [];
  const seen = new Set<string>();
  const addedSections = new Set<string>();
  const push = (r: MediaResult | null): void => {
    if (r && !seen.has(r.url)) {
      seen.add(r.url);
      results.push(r);
    }
  };

  $('ul[id*=pm-carousel_featured] > li, div.sSlide.feat li.block-post').each((_, el) => {
    push(toSearchResult($(el), MAIN_PAGE_URL));
  });
  if (seen.size > 0) addedSections.add('أعمال مميزة');

  $('div.pm-section-head, h2.pm-section-title').each((_, head) => {
    const h = $(head);
    const title =
      h.find('h2 a').first().text().trim() || h.find('h2').first().text().trim() || h.text().trim();
    if (!title || title.includes('جديد الموقع') || title.includes('أحدث الأفلام')) return;
    if (addedSections.has(title)) return;

    let parent = h.parent();
    let items = parent.find("ul[class*='pm-ul-'] > li, div.block-series");
    if (items.length === 0 && parent.length) {
      parent = parent.parent();
      items = parent.find("ul[class*='pm-ul-'] > li, div.block-series");
    }
    if (items.length === 0) return;
    let added = 0;
    items.each((_, item) => {
      const before = results.length;
      push(toSearchResult($(item), MAIN_PAGE_URL));
      if (results.length > before) added++;
    });
    if (added > 0) addedSections.add(title);
  });

  if (!addedSections.has('مسلسلات مميزة')) {
    $('div.block-series').each((_, el) => {
      push(toSearchResult($(el), MAIN_PAGE_URL));
    });
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/search.php?keywords=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('ul#pm-grid li').each((_, el) => {
    const r = toSearchResult($(el), url);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));

  const title = $('h1[itemprop=name]').first().text().trim();
  if (!title) throw new Error(`[CimaLight] no title for page: ${url}`);
  const poster = fixUrlNull(styleUrl($('div.video-bibplayer-poster').first().attr('style')), url);
  const description = $('div[itemprop=description] p').first().text().trim() || undefined;
  const isTvSeries = $('div.SeasonsBox').length > 0 || title.includes('مسلسل');

  if (!isTvSeries) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }

  const seasonElements = $('div.SeasonsEpisodesMain div.tabcontent');
  const episodes: Episode[] = [];
  if (seasonElements.length > 0) {
    seasonElements.each((_, seasonEl) => {
      const sEl = $(seasonEl);
      const seasonId = sEl.attr('id') ?? '';
      const seasonName = seasonId ? $(`button[onclick*='${seasonId}']`).first().text().trim() : '';
      const seasonNum = parseInt(digitsOf(seasonName), 10);
      const season = Number.isNaN(seasonNum) ? 1 : seasonNum;
      sEl.find('ul a').each((idx, epNode) => {
        const a = $(epNode);
        const epHref = fixUrl(a.attr('href'), url);
        const epName = a.text().trim();
        const parsed = parseInt(digitsOf(epName), 10);
        episodes.push({
          season,
          episode: Number.isNaN(parsed) ? idx + 1 : parsed,
          name: epName || undefined,
          url: epHref,
          data: epHref,
        });
      });
    });
    episodes.reverse();
  } else {
    episodes.push({
      season: 1,
      episode: 1,
      name: 'الحلقة المحددة',
      url,
      data: url,
    });
  }

  return {
    url,
    title,
    description,
    poster,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let mainHtml: string;
  try {
    mainHtml = await fetchHtml(data, data);
  } catch {
    return [];
  }
  const intermediateUrl = fixUrl(cheerio.load(mainHtml)('a.xtgo').first().attr('href'), data);
  if (!intermediateUrl || intermediateUrl === data) return [];

  let interHtml: string;
  try {
    interHtml = await fetchHtml(intermediateUrl, MAIN_URL);
  } catch {
    return [];
  }

  const $$ = cheerio.load(interHtml);
  const candidates: string[] = [];
  const seen = new Set<string>();
  $$('div.embeding ul li').each((_, el) => {
    const serverUrl = ($$(el).attr('data-embed') ?? '').trim();
    if (serverUrl.startsWith('http') && !seen.has(serverUrl)) {
      seen.add(serverUrl);
      candidates.push(serverUrl);
    }
  });

  const streams: StreamResult[] = [];
  for (const link of candidates) {
    try {
      const extracted = await extractStream(link, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[CimaLight] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const cimaLightScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
