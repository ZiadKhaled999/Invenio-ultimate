// Port of kotlin-source/Arabic/Anime4up/anime4up.kt
// (class Anime4up, display name "Anime4Up").
//
// CF provider: requiresCloudflare: true, ALL GETs go through
// src/cloudflare/cfFetch(). No plain axios GETs anywhere.
//
// Faithfully ported: getMainPage (.main-widget sections, .themexblock /
// .anime-card-container cards incl. getImageUrl fallbacks img data-image /
// data-src / src, .image data-src, style url(...)), search (/?s=query,
// div.anime-grid div.anime-card-themex, Movie-vs-Anime via .anime-card-type),
// load (/episode/ parent resolution via .anime-page-link a, title / poster /
// plot / year selectors, first-ep sidebar ul.all-episodes-list with
// #episodesList fallback, distinctBy data + sortedBy episode), loadLinks
// (ul#episode-servers li[data-watch] incl. share4max/megamax processMegabox
// Inertia flow, div.download-list table.table tbody tr td.td-link a, each
// routed through extractStream()).
//
// Port-arounds:
// - CloudflareSolver.kt (Android WebView + CookieManager cookie hunter) is
//   Android-specific and NOT ported; TS uses the shared cfFetch() layer
//   (camoufox-js solve once on 403/503/429, cf_clearance cookie cached +
//   retried). Kotlin safeGet/savedCookies header jar => cfFetch cookie layer.
// - Kotlin mainUrl domain-update on solver redirect is NOT ported; the
//   solver finalUrl stays internal to cfFetch, so MAIN_URL is a const.
// - Kotlin coroutineScope/Semaphore(6)/supervisorScope fan-out (watch +
//   download tasks) => TS sequential for-loop.
// - Kotlin search interpolates the raw `$query`; TS uses encodeURIComponent.
// - supportedTypes {Anime, AnimeMovie, OVA} => types ['Anime', 'Movie']
//   (AnimeMovie -> 'Movie' per the AnimeWitcher precedent, OVA -> 'Anime';
//   no Torrent in the set, nothing to drop).
// - Kotlin load() always returns a TvSeries response (even for movies, with
//   possibly empty episodes); TS returns type 'Movie' with no episodes[] when
//   .anime-info detects a movie, else 'Anime' with episodes[] (contract
//   requires episodes[] for series). Kotlin episodes carry no season, so
//   season is always 1.
// - Kotlin nullable episode numbers (digits stripped via [^0-9]) => TS 0
//   fallback (mirrors Kotlin's sortedBy { episode ?: 0 }); Episode.episode
//   is non-nullable in TS.
// - Relative hrefs are resolved against the page URL (Kotlin's HTTP client
//   resolves them implicitly).
// - tags/posterHeaders from load() have no LoadResult fields, dropped (year
//   is kept; plot -> description). Kotlin log() debug prints dropped.
// - Unknown extractor hosts: extractStream() throws UnsupportedHostError =>
//   console.warn + skip, never crash.

import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'Anime4up';
const PROVIDER_NAME = 'Anime4Up';

const MAIN_URL = 'https://w1.anime4up.rest';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36';

function baseHeaders(referer?: string, extra?: Record<string, string>): Record<string, string> {
  return {
    'User-Agent': UA,
    'Accept-Language': 'ar,en-US;q=0.9',
    'Upgrade-Insecure-Requests': '1',
    ...(referer ? { Referer: referer } : {}),
    ...(extra ?? {}),
  };
}

async function fetchHtml(
  url: string,
  referer?: string,
  extraHeaders?: Record<string, string>
): Promise<string> {
  const res = await cfFetch(url, {
    headers: baseHeaders(referer, extraHeaders),
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function resolveUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null;
  const t = href.trim();
  if (!t || t.startsWith('#') || t.toLowerCase().startsWith('javascript:')) return null;
  try {
    return new URL(t, base).href;
  } catch {
    return null;
  }
}

function getImageUrl($: cheerio.CheerioAPI, el: AnyNode): string | undefined {
  const img = $(el).find('img').first();
  if (img.length) {
    const src = img.attr('data-image')?.trim() || img.attr('data-src')?.trim() || img.attr('src')?.trim();
    if (src) return resolveUrl(src, MAIN_URL) ?? undefined;
  }
  const container = $(el).find('.image').first();
  if (container.length) {
    const dataSrc = container.attr('data-src')?.trim();
    if (dataSrc) return resolveUrl(dataSrc, MAIN_URL) ?? undefined;
    const style = container.attr('style') ?? '';
    if (style.includes('url(')) {
      const cleaned = style
        .slice(style.indexOf('url(') + 4)
        .split(')')[0]
        ?.replace(/['"]/g, '')
        .replace(/&quot;/g, '')
        .trim();
      if (cleaned) return resolveUrl(cleaned, MAIN_URL) ?? undefined;
    }
  }
  return undefined;
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  // Port-around: Kotlin groups cards into HomePageList sections; TS has no
  // section field, so the section name is not read and cards are flattened.
  $('.main-widget').each((_, widget) => {
    $(widget)
      .find('.themexblock, .anime-card-container')
      .each((_, element) => {
        const title = $(element).find('h3').first().text().trim();
        const link = resolveUrl($(element).find('a').first().attr('href'), MAIN_URL);
        if (!title || !link) return;
        const poster = getImageUrl($, element);
        results.push({
          name: title,
          url: link,
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Anime',
          ...(poster ? { poster } : {}),
        });
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.anime-grid div.anime-card-themex').each((_, element) => {
    const titleEl = $(element).find('.anime-card-title h3 a').first();
    if (!titleEl.length) return;
    const title = titleEl.text().trim();
    const link = resolveUrl(titleEl.attr('href'), MAIN_URL);
    if (!title || !link) return;
    const img = $(element).find('img').first();
    const rawPoster = img.length
      ? img.attr('data-image')?.trim() || img.attr('src')?.trim() || undefined
      : undefined;
    const typeText = $(element).find('.anime-card-type').first().text() ?? '';
    results.push({
      name: title,
      url: link,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: /movie/i.test(typeText) ? 'Movie' : 'Anime',
      ...(rawPoster ? { poster: resolveUrl(rawPoster, MAIN_URL) ?? undefined } : {}),
    });
  });
  return results;
}

function parseEpNum(name: string): number {
  const digits = name.replace(/[^0-9]/g, '');
  const n = digits ? parseInt(digits, 10) : NaN;
  return Number.isNaN(n) ? 0 : n;
}

async function load(url: string): Promise<LoadResult> {
  let animeUrl = url;
  let doc = cheerio.load(await fetchHtml(url, url));

  if (url.includes('/episode/')) {
    const parent = resolveUrl(doc('.anime-page-link a').first().attr('href'), url);
    if (parent) {
      animeUrl = parent;
      doc = cheerio.load(await fetchHtml(animeUrl, url));
    }
  }

  const title = doc('h1.anime-details-title').first().text().trim() || 'Unknown';
  const posterImg = doc('.anime-thumbnail img').first();
  const rawPoster = posterImg.length
    ? posterImg.attr('data-image')?.trim() ||
      posterImg.attr('data-src')?.trim() ||
      posterImg.attr('src')?.trim() ||
      undefined
    : undefined;
  const poster = rawPoster ? (resolveUrl(rawPoster, animeUrl) ?? undefined) : undefined;
  const plot = doc('p.anime-story').first().text().trim() || undefined;

  let year: number | undefined;
  doc('.anime-info').each((_, el) => {
    if (doc(el).text().includes('بداية العرض')) {
      const digits = doc(el)
        .text()
        .replace(/[^0-9]/g, '');
      const n = digits ? parseInt(digits, 10) : NaN;
      if (!Number.isNaN(n)) year = n;
    }
  });

  const typeText = doc('.anime-info').text();
  const isMovie = /movie/i.test(typeText) || typeText.includes('فيلم');

  const episodes: Episode[] = [];
  const firstEpLink = resolveUrl(
    doc('.anime-external-links a.anime-first-ep').first().attr('href') ??
      doc('#episodesList .themexblock a').first().attr('href'),
    animeUrl
  );
  if (firstEpLink) {
    try {
      const epDoc = cheerio.load(await fetchHtml(firstEpLink, animeUrl));
      epDoc('ul.all-episodes-list li a').each((_, a) => {
        const epUrl = resolveUrl(epDoc(a).attr('href'), firstEpLink);
        if (!epUrl) return;
        const epName = epDoc(a).text().trim();
        episodes.push({
          season: 1,
          episode: parseEpNum(epName),
          name: epName || undefined,
          url: epUrl,
          data: epUrl,
        });
      });
    } catch {
      console.warn(`[Anime4up] failed to fetch first-episode page, skipping: ${firstEpLink}`);
    }
  }

  if (episodes.length === 0) {
    doc('#episodesList .themexblock').each((_, element) => {
      const epUrl = resolveUrl(doc(element).find('a').first().attr('href'), animeUrl);
      if (!epUrl) return;
      const epName = doc(element).find('.badge.light-soft span').first().text().trim() || 'Episode';
      episodes.push({ season: 1, episode: parseEpNum(epName), name: epName, url: epUrl, data: epUrl });
    });
  }

  const seen = new Set<string>();
  const finalEpisodes = episodes
    .filter((e) => {
      const key = e.data ?? e.url ?? '';
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.episode - b.episode);

  if (isMovie) {
    return {
      url: animeUrl,
      title,
      ...(plot ? { description: plot } : {}),
      ...(poster ? { poster } : {}),
      data: animeUrl,
      type: 'Movie',
      ...(year !== undefined ? { year } : {}),
    };
  }
  return {
    url: animeUrl,
    title,
    ...(plot ? { description: plot } : {}),
    ...(poster ? { poster } : {}),
    data: animeUrl,
    type: 'Anime',
    episodes: finalEpisodes,
    ...(year !== undefined ? { year } : {}),
  };
}

interface Share4maxMirror {
  link?: string | null;
  driver?: string | null;
}

interface Share4maxQuality {
  label?: string | null;
  mirrors?: Share4maxMirror[] | null;
}

interface InertiaStreamsResponse {
  props?: { streams?: { data?: Share4maxQuality[] | null } | null } | null;
}

async function processMegabox(targetUrl: string, referer: string): Promise<string[]> {
  try {
    const soup = cheerio.load(await fetchHtml(targetUrl, referer));
    const raw = soup('script[data-page=app]').first().html();
    let version: string | undefined;
    if (raw) {
      try {
        version = (JSON.parse(raw) as { version?: string }).version;
      } catch {
        version = undefined;
      }
    }
    if (!version) return [];

    const body = await fetchHtml(targetUrl, referer, {
      'X-Inertia': 'true',
      'X-Inertia-Partial-Component': 'files/mirror/video',
      'X-Inertia-Partial-Data': 'streams',
      'X-Inertia-Version': version,
      'X-Requested-With': 'XMLHttpRequest',
    });
    let parsed: InertiaStreamsResponse | null = null;
    try {
      parsed = JSON.parse(body) as InertiaStreamsResponse;
    } catch {
      return [];
    }
    const out: string[] = [];
    for (const quality of parsed?.props?.streams?.data ?? []) {
      for (const mirror of quality.mirrors ?? []) {
        if (mirror.link) {
          out.push(mirror.link.startsWith('//') ? `https:${mirror.link}` : mirror.link);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const candidates: string[] = [];
  $('ul#episode-servers li[data-watch]').each((_, li) => {
    const serverUrl = $(li).attr('data-watch')?.trim();
    if (serverUrl) candidates.push(serverUrl);
  });
  $('div.download-list table.table tbody tr').each((_, tr) => {
    const href = $(tr).find('td.td-link a').first().attr('href')?.trim();
    if (href) candidates.push(href);
  });

  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  for (const raw of candidates) {
    const links =
      raw.includes('share4max') || raw.includes('megamax') ? await processMegabox(raw, data) : [raw];
    for (const link of links) {
      if (!link.trim()) continue;
      const abs = link.startsWith('//') || link.startsWith('http') ? link : (resolveUrl(link, data) ?? link);
      if (seen.has(abs)) continue;
      seen.add(abs);
      try {
        const extracted = await extractStream(abs, data);
        for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
      } catch {
        console.warn(`[Anime4up] unsupported host, skipping: ${abs}`);
      }
    }
  }
  return streams;
}

export const anime4upScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Anime', 'Movie'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
