// Port of kotlin-source/Arabic/wecimaProvider.kt
// (class WecimaProvider, display name "We Cima").
//
// Faithfully ported: redirect-adopting domain, getMainPage (6 static
// sections), search (POST /search JSON with istv routing + game-of
// fallback), load (watch->series escape, List--Seasons--Episodes +
// /ajax/Episode POST expansion, movie fallback), loadLinks
// (WatchServersList base64 URLs + openLinkDown, else extractStream).
//
// Port-arounds:
// - CloudflareKiller + hardcoded cf_clearance cookie => plain axios
//   with browser headers (no cookie session in Node test env).
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - android.util.Base64 => Buffer.from(..., 'base64').
// - Resolution/quality labels on download buttons are read but unused
//   in Kotlin too (no quality set); kept.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'WecimaProvider';
const PROVIDER_NAME = 'We Cima';

const MAIN_URL = 'https://wecima.ac';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';

let activeUrl: string | null = null;

async function getActiveUrl(): Promise<string> {
  if (activeUrl) return activeUrl;
  try {
    const res = await axios.get(MAIN_URL, {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
      maxRedirects: 5,
    });
    const finalUrl =
      (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? MAIN_URL;
    const u = new URL(finalUrl);
    activeUrl = `${u.protocol}//${u.host}`;
  } catch {
    activeUrl = MAIN_URL;
  }
  return activeUrl;
}

/** Test hook: reset the cached active domain between unit tests. */
export function __resetWecimaForTests(): void {
  activeUrl = null;
}

function stdHeaders(referer: string): Record<string, string> {
  return {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: referer.endsWith('/') ? referer : `${referer}/`,
  };
}

function fixUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  const s = href.trim();
  if (s.startsWith('//')) return `https:${s}`;
  try {
    return new URL(s, base).href;
  } catch {
    return s;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const base = referer ?? (await getActiveUrl());
  const res = await axios.get<string>(url, {
    headers: stdHeaders(base),
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 5,
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function posterOf($: cheerio.CheerioAPI, el: AnyNode, base: string): string | undefined {
  const span = $(el).find('span.BG--GridItem').first();
  const direct = span.attr('data-src')?.trim();
  if (direct) return fixUrl(direct, base);
  const style = span.attr('style') ?? '';
  const m = /url\((.*?)\)/.exec(style);
  return m?.[1] ? fixUrl(m[1].replace(/['"]/g, '').trim(), base) : undefined;
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const base = await getActiveUrl();
  const sections = [
    `${base}/seriestv`,
    `${base}/movies`,
    `${base}/category/arabic-movies`,
    `${base}/category/foreign-movies`,
    `${base}/category/arabic-series`,
    `${base}/category/foreign-series`,
  ];
  const results: MediaResult[] = [];
  for (const sectionUrl of sections) {
    try {
      const $ = cheerio.load(await fetchHtml(sectionUrl, base));
      $('div.Grid--WecimaPosts div.GridItem').each((_, el) => {
        const a = $(el).find('a[href]').first();
        const href = a.attr('href');
        const title = $(el).find('h2, strong').first().text().trim();
        if (!href || !title) return;
        results.push({
          name: title,
          url: fixUrl(href, base),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Movie',
          poster: posterOf($, el, base),
        });
      });
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

interface WecimaSearchItem {
  title?: string;
  slug?: string;
  image?: string;
  year?: number;
  istv?: number;
}

async function searchOnce(base: string, query: string): Promise<MediaResult[]> {
  const res = await axios.post<{ status?: string; results?: WecimaSearchItem[] }>(
    `${base}/search`,
    new URLSearchParams({ q: query }).toString(),
    {
      headers: {
        ...stdHeaders(base),
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      timeout: TIMEOUT,
    },
  );
  const items = res.data?.results ?? [];
  const out: MediaResult[] = [];
  for (const item of items) {
    if (!item.title || !item.slug || item.istv === 2) continue;
    const slug = encodeURIComponent(item.slug);
    const movie = item.istv === 0;
    out.push({
      name: item.title,
      url: movie ? `${base}/watch/${slug}` : `${base}/series/${slug}`,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: movie ? 'Movie' : 'TvSeries',
      poster: item.image ? fixUrl(item.image, base) : undefined,
    });
  }
  return out;
}

async function search(query: string): Promise<MediaResult[]> {
  const base = await getActiveUrl();
  const first = await searchOnce(base, query).catch((): MediaResult[] => []);
  if (first.length > 0 || query.trim() === 'مسلسل') return first;
  return searchOnce(base, 'game of').catch((): MediaResult[] => []);
}

async function load(url: string): Promise<LoadResult> {
  const base = await getActiveUrl();
  let $ = cheerio.load(await fetchHtml(url, base));
  if (url.includes('/watch/')) {
    const seriesHref = $('.Breadcrumb--UX a[href*="/series/"]').first().attr('href');
    if (seriesHref) {
      const seriesUrl = fixUrl(seriesHref, url);
      $ = cheerio.load(await fetchHtml(seriesUrl, url));
      url = seriesUrl;
    }
  }

  const title = $('div.Title--Content--Single-begin h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const description = $('div.StoryMovieContent').first().text().trim() || undefined;
  let year: number | undefined;
  $('ul.Terms--Content--Single-begin li').each((_, li) => {
    if ($(li).find('span').first().text().includes('السنة')) {
      year = parseInt($(li).find('p').first().text().trim(), 10) || undefined;
    }
  });

  const series = url.includes('/series/') || $('.List--Seasons--Episodes').length > 0;
  if (!series) {
    const poster =
      fixUrl($("meta[property='og:image']").first().attr('content')?.trim(), url) || undefined;
    return { url, title, description, poster, year, data: url, type: 'Movie' };
  }

  const styleTop =
    $('wecima.separated--top').first().attr('style') ?? $('.separated--top').first().attr('style') ?? '';
  const poster = /--img:url\((.*?)\)/.exec(styleTop)?.[1]?.trim() || undefined;

  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  const seasonAnchors = $('div.List--Seasons--Episodes a.SeasonsEpisodes').toArray();
  if (seasonAnchors.length > 0) {
    for (const a of seasonAnchors) {
      const label = $(a).text();
      const seasonNum = parseInt(/الموسم\s*(\d+)/.exec(label)?.[1] ?? '', 10) || 1;
      const postId = $(a).attr('data-id') ?? '';
      const seasonId = $(a).attr('data-season') ?? '';
      let epHtml = '';
      if (postId && seasonId) {
        try {
          const res = await axios.post<string>(
            `${base}/ajax/Episode`,
            new URLSearchParams({ post_id: postId, season: seasonId }).toString(),
            {
              headers: {
                ...stdHeaders(url),
                Accept: 'application/json, text/javascript, */*; q=0.01',
                'X-Requested-With': 'XMLHttpRequest',
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              },
              timeout: TIMEOUT,
              responseType: 'text',
            },
          );
          epHtml = typeof res.data === 'string' ? res.data : '';
        } catch {
          // Fall through to same-doc fallback.
        }
      }
      if (epHtml) {
        const $$ = cheerio.load(epHtml);
        $$('a.hoverable.activable').each((_, ep) => {
          const href = $$(ep).attr('href');
          const name = $$(ep).find('.episodetitle').first().text().trim() || $$(ep).text().trim();
          if (!href) return;
          const abs = fixUrl(href, url);
          episodes.push({
            season: seasonNum,
            episode: parseInt(/الحلقة\s*(\d+)/.exec(name)?.[1] ?? '', 10) || 0,
            name: name || undefined,
            url: abs,
            data: abs,
          });
        });
      } else {
        $('.EpisodesList.Full--Width a').each((_, ep) => {
          const href = $(ep).attr('href');
          if (!href) return;
          const abs = fixUrl(href, url);
          episodes.push({
            season: 1,
            episode: episodes.length + 1,
            name: $(ep).text().trim() || undefined,
            url: abs,
            data: abs,
          });
        });
      }
    }
  } else {
    $('.EpisodesList.Full--Width a').each((_, ep) => {
      const href = $(ep).attr('href');
      if (!href) return;
      const abs = fixUrl(href, url);
      episodes.push({
        season: 1,
        episode: episodes.length + 1,
        name: $(ep).text().trim() || undefined,
        url: abs,
        data: abs,
      });
    });
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes };
}

function decodeWecimaUrl(raw: string): string | null {
  let s = raw.trim().replace(/\+/g, '');
  if (!s) return null;
  if (!s.startsWith('aHR0c')) s = `aHR0c${s}`;
  try {
    const decoded = Buffer.from(s, 'base64').toString('utf-8').trim();
    return decoded.startsWith('http') ? decoded : null;
  } catch {
    return null;
  }
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const base = await getActiveUrl();
  const $ = cheerio.load(await fetchHtml(data, base));
  const targets = new Set<string>();
  $('ul.WatchServersList li btn[data-url], ul.WatchServersList li button[data-url]').each((_, el) => {
    const decoded = decodeWecimaUrl($(el).attr('data-url') ?? '');
    if (decoded) targets.add(decoded);
  });
  $('.openLinkDown[data-href]').each((_, el) => {
    const decoded = decodeWecimaUrl($(el).attr('data-href') ?? '');
    if (decoded) targets.add(decoded);
  });
  const streams: StreamResult[] = [];
  for (const target of targets) {
    try {
      const extracted = await extractStream(target, base);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
    }
  }
  return streams;
}

export const wecimaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
