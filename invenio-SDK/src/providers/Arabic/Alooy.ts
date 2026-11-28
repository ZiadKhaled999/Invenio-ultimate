// Port of kotlin-source/Arabic/alooy.kt
// (class AlooyTvProvider, display name "AlooyTv").
//
// Faithfully ported: dynamic domain discovery (fitnur.com/alooytv landing
// page -> alooytv*.xyz link, hardcoded fallback), getMainPage (5 genre
// sections), search (/search?q=), load (episode buttons, movie fallback),
// loadLinks (video source direct URLs).
//
// Port-arounds:
// - Kotlin coroutineScope/async section fan-out => TS sequential for-loop.
// - Kotlin always returns TvSeries search responses (even for movies); kept.
// - Episodes carry only a display number; season is fixed to 1 (TS Episode
//   requires a season number).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'AlooyTvProvider';
const PROVIDER_NAME = 'AlooyTv';

const MAIN_URL = 'https://fitnur.com/alooytv';
const FALLBACK_DOMAIN = 'https://n.alooytv14.xyz';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: Array<[string, string]> = [
  ['/tv-series.html', 'أحدث الحلقات'],
  ['/genre/ramadan-kleeji-2026.html', 'رمضان خليجي'],
  ['/genre/ramadan-arabi-2026.html', 'رمضان عربي'],
  ['/genre/turki.html', 'مسلسلات تركية'],
  ['/genre/farisi.html', 'مسلسلات فارسية'],
];

let cachedDomain: string | null = null;

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getActualDomain(): Promise<string> {
  if (cachedDomain) return cachedDomain;
  try {
    const $ = cheerio.load(await fetchHtml(MAIN_URL));
    const link = $("a[href*='alooytv'][href*='.xyz']").first().attr('href');
    if (link) {
      const u = new URL(link.trim());
      cachedDomain = `${u.protocol}//${u.host}`;
      return cachedDomain;
    }
  } catch {
    // Fall through to the hardcoded fallback.
  }
  cachedDomain = FALLBACK_DOMAIN;
  return cachedDomain;
}

/** Test hook: reset the cached discovery domain between unit tests. */
export function __resetAlooyDomainForTests(): void {
  cachedDomain = null;
}

function toSearchResult(
  $: cheerio.CheerioAPI,
  el: AnyNode,
  domain: string,
): MediaResult | null {
  const a = $(el).find('.movie-title h3 a').first();
  const title = a.text().trim();
  const href = a.attr('href');
  if (!title || !href) return null;
  const img = $(el).find('img.lazy').first();
  const poster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
  return {
    name: title,
    url: href.startsWith('http') ? href : `${domain}/${href.replace(/^\//, '')}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  if (page > 1) throw new Error('no further pages');
  const domain = await getActualDomain();
  const results: MediaResult[] = [];
  for (const [path] of SECTIONS) {
    try {
      const $ = cheerio.load(await fetchHtml(`${domain}/${path.replace(/^\//, '')}`));
      $('.movie-container > div').each((_, el) => {
        const r = toSearchResult($, el, domain);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const domain = await getActualDomain();
  const $ = cheerio.load(await fetchHtml(`${domain}/search?q=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('.movie-container > div').each((_, el) => {
    const r = toSearchResult($, el, domain);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  await getActualDomain();
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('.tab-content .col-md-3 img').first().attr('src');
  const description = $('.tab-content .col-md-9 p').first().text().trim() || undefined;

  const episodes = $('.season a.btn-ep')
    .toArray()
    .map((el) => {
      const epName = $(el).text().trim();
      const epUrl = $(el).attr('href');
      if (!epUrl) return null;
      return {
        season: 1,
        episode: parseInt(epName.replace(/[^0-9]/g, ''), 10) || 0,
        name: epName || undefined,
        url: resolveUrl(epUrl, url),
        data: resolveUrl(epUrl, url),
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  const finalEpisodes =
    episodes.length > 0
      ? episodes
      : [{ season: 1, episode: 1, name: 'مشاهدة الفيلم', url, data: url }];

  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: url,
    type: 'TvSeries',
    episodes: finalEpisodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const domain = await getActualDomain();
  const $ = cheerio.load(await fetchHtml(data));
  const streams: StreamResult[] = [];
  $('video source').each((_, el) => {
    const src = $(el).attr('src')?.trim() || '';
    if (!src) return;
    streams.push({
      url: resolveUrl(src, data),
      quality: 'Unknown',
      type: src.includes('.m3u8') ? 'hls' : 'mp4',
      headers: { Referer: `${domain}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  });
  return streams;
}

export const alooyScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
