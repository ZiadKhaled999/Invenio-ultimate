// Port of kotlin-source/Arabic/Egydead/egydeadProvider.kt
// (class EgyDead, display name "Egydead").
//
// CF PILOT provider: requiresCloudflare: true, all GETs go through
// src/cloudflare/cfFetch(). This is the pilot for Batch E — if the live
// challenge does not solve, Batch E stays blocked per plan.
//
// Faithfully ported: getMainPage (div.pin-posts-list + section.main-section,
// li.movieItem cards), search (/?s=query, ul.posts-list li.movieItem),
// load (movie-collection div.salery-list, /film/ movie, season/series/episode
// discovery with per-season episode lists), loadLinks (watch page POST
// View=1 XHR with GET fallback, ul.donwload-servers-list + serversList +
// [data-link] + player/embed anchors, each routed through extractStream()).
//
// Port-arounds:
// - Kotlin CloudflareSolver (Android WebView + CookieManager cookie hunter)
//   is Android-specific and NOT ported; TS uses the shared cfFetch() layer
//   (camoufox-js solve once on 403/503/429, cf_clearance cookie cached +
//   retried). Kotlin httpGet/httpPost CF retry => cfFetch for GET.
// - Kotlin mainUrl domain-update on solver redirect is NOT ported; the
//   solver finalUrl stays internal to cfFetch, so MAIN_URL is a const.
// - Kotlin httpPost CF retry => TS plain axios.post; on failure falls back
//   to a cfFetch GET (mirrors Kotlin's own GET fallback).
// - Kotlin coroutineScope/Semaphore(8) fan-out => TS sequential for-loop.
// - Kotlin select("li, a") double-matches nested li>a items; TS dedupes
//   episode candidates by href.
// - ExternalEarnVidsExtractor (closed, not in snapshot) => dropped; the
//   generic extractStream() path still runs, custom path warns + skips.
// - addScore/tags/posterHeaders/recommendations from load(): LoadResult has
//   no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'EgyDead';
const PROVIDER_NAME = 'Egydead';

const MAIN_URL = 'https://tv10.egydead.live';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36';

function baseHeaders(referer?: string): Record<string, string> {
  return {
    'User-Agent': UA,
    Referer: referer ?? `${MAIN_URL}/`,
    'Accept-Language': 'ar,en-US;q=0.9',
    'Upgrade-Insecure-Requests': '1',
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

const SEASON_RE = /(?:الموسم[\s:\-_.]*0*(\d+))|(?:S(?:eason)?[\s:\-_.]*0*(\d+))/i;
const EPISODE_RE =
  /(?:حلقة[\s:\-_.]*0*(\d+))|(?:Episode[\s:\-_.]*0*(\d+))|(?:EP[\s:\-_.]*0*(\d+))|(?:\d+[xX]0*(\d+))|(?:S(?:eason)?[\s:\-_.]*\d+[\s\-_.,]*E(?:p(?:isode)?)?[\s:\-_.]*0*(\d+))/i;

function firstGroup(match: RegExpMatchArray | null): number | null {
  if (!match) return null;
  const g = match.slice(1).find((v) => v !== undefined && v !== '');
  const n = g !== undefined ? parseInt(g, 10) : NaN;
  return Number.isNaN(n) ? null : n;
}

function getSeasonNum(title: string | undefined): number | null {
  if (!title) return null;
  return firstGroup(title.match(SEASON_RE));
}

function getEpisodeNum(title: string | undefined): number | null {
  if (!title) return null;
  return firstGroup(title.match(EPISODE_RE));
}

function cardToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const href = $(el).find('a').first().attr('href');
  const fullUrl = normalizeUrl(href, MAIN_URL);
  if (!fullUrl) return null;
  const title = $(el).find('h1.BottomTitle').first().text().trim();
  if (!title) return null;
  const poster = $(el).find('img').first().attr('src');
  return {
    name: title,
    url: fullUrl,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/`));
  const results: MediaResult[] = [];
  $('div.pin-posts-list li.movieItem, section.main-section li.movieItem').each((_, el) => {
    const r = cardToResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('ul.posts-list li.movieItem').each((_, el) => {
    const r = cardToResult($, el);
    if (r) results.push(r);
  });
  return results;
}

function hasDirectEpsContainer($: cheerio.CheerioAPI): boolean {
  return $('div.EpsList, div.episodes-list, ul.episodes').first().length > 0;
}

function extractEpisodes($: cheerio.CheerioAPI, seasonUrl: string): Episode[] {
  const container = $('div.EpsList').first().length
    ? $('div.EpsList').first()
    : $('div.episodes-list').first().length
      ? $('div.episodes-list').first()
      : $('ul').first();
  const episodes: Episode[] = [];
  const seenHrefs = new Set<string>();
  container.find('li, a').each((_, el) => {
    const a = $(el).is('a') ? $(el) : $(el).find('a').first();
    if (!a.length) return;
    const rawTitle = (a.attr('title')?.trim() || a.text().trim()) ?? '';
    const href = normalizeUrl(a.attr('href'), seasonUrl);
    if (!href || seenHrefs.has(href)) return;
    if (href.includes('/season/') || href.includes('/film/')) return;
    seenHrefs.add(href);
    episodes.push({
      season: 1,
      episode: getEpisodeNum(rawTitle) ?? 9999,
      name: rawTitle || undefined,
      url: href,
      data: href,
    });
  });
  episodes.sort((x, y) => x.episode - y.episode);
  return episodes.map((ep, idx) => ({ ...ep, episode: ep.episode === 9999 ? idx + 1 : ep.episode }));
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));
  const ogTitle = $('meta[property=og:title]').attr('content')?.trim();
  const ogImage = $('meta[property=og:image]').attr('content');
  const poster = ogImage ? (normalizeUrl(ogImage, url) ?? undefined) : undefined;
  const plot = $('div.singleStory').first().text().trim() || undefined;

  // Movie collection: div.salery-list ul of movie items => series of movies.
  // Port-around: Kotlin required "/film/" in item hrefs, but the live site
  // dropped the /film/ URL scheme (slugs are now extension-less). Accept
  // same-host hrefs that are not season/episode/list pages instead.
  const NON_MOVIE_HREFS = ['/season/', '/episode/', '/serie/', '/assembly/', '/page/'];
  const collection = $('div.salery-list ul').first();
  if (collection.length) {
    const movies: Episode[] = [];
    collection.find('li.movieItem').each((idx, item) => {
      const href = normalizeUrl($(item).find('a').first().attr('href'), url);
      if (!href) return;
      let sameHost = false;
      try {
        sameHost = new URL(href).host === new URL(url).host;
      } catch {
        return;
      }
      if (!sameHost || NON_MOVIE_HREFS.some((seg) => href.includes(seg))) return;
      const movieTitle = $(item).find('h1.BottomTitle').first().text().trim() || `Movie ${idx + 1}`;
      movies.push({ season: 1, episode: idx + 1, name: movieTitle, url: href, data: href });
    });
    if (movies.length > 0) {
      return {
        url,
        title: ogTitle ?? 'Movie Collection',
        description: plot,
        poster,
        data: url,
        type: 'TvSeries',
        episodes: movies,
      };
    }
  }

  if (url.includes('/film/')) {
    if (!ogTitle) throw new Error(`[EgyDead] no title for movie page: ${url}`);
    const yearText = $('div.LeftBox li:has(span:contains(السنه)) a').first().text().trim();
    const year = yearText ? parseInt(yearText, 10) : NaN;
    return {
      url,
      title: ogTitle,
      description: plot,
      poster,
      data: url,
      type: 'Movie',
      ...(Number.isNaN(year) ? {} : { year }),
    };
  }

  const isEpisode = url.includes('/episode/');
  const isSeason = url.includes('/season/');
  const isSeriesPage = url.includes('/serie/');
  const hasSeasonsList = $('div.seasons-list').first().length > 0;

  let startSeasonUrl: string | null = null;

  if (isEpisode) {
    $('div.breadcrumbs-single a, div.breadcrumbs a').each((_, a) => {
      const href = $(a).attr('href') ?? '';
      if (href.includes('/season/') || href.includes('/serie/')) {
        startSeasonUrl = normalizeUrl(href, url);
      }
    });
    if (!startSeasonUrl) {
      startSeasonUrl = normalizeUrl(
        $('div.seasons-list li.movieItem a, div.seasons-list a').first().attr('href'),
        url
      );
    }
  } else if (isSeason) {
    startSeasonUrl = url;
  } else if (isSeriesPage || hasSeasonsList) {
    startSeasonUrl = url;
  } else {
    // NOTE: the branch gate uses the scoped selector (ul.episodes), NOT a
    // bare ul — otherwise nav menus on movie pages match and return junk
    // "episodes". The bare-ul fallback lives only inside extractEpisodes().
    const direct = hasDirectEpsContainer($) ? extractEpisodes($, url) : [];
    if (direct.length > 0) {
      return {
        url,
        title: ogTitle ?? 'TV Series',
        description: plot,
        poster,
        data: url,
        type: 'TvSeries',
        episodes: direct.map((ep, idx) => ({ ...ep, season: 1, episode: idx + 1 })),
      };
    }
    if (!ogTitle) throw new Error(`[EgyDead] no title for page: ${url}`);
    return { url, title: ogTitle, description: plot, poster, data: url, type: 'Movie' };
  }

  if (!startSeasonUrl) throw new Error(`[EgyDead] no season entry found for: ${url}`);
  const seasonEntry: string = startSeasonUrl;
  const startDoc = cheerio.load(await fetchHtml(seasonEntry, url));

  const candidateSeasonUrls: string[] = [];
  const seen = new Set<string>();
  startDoc('div.seasons-list li.movieItem a, div.seasons-list a, div.seasons-list ul li a').each((_, a) => {
    const href = normalizeUrl(startDoc(a).attr('href'), seasonEntry);
    if (href && !seen.has(href)) {
      seen.add(href);
      candidateSeasonUrls.push(href);
    }
  });

  if (candidateSeasonUrls.length > 0) {
    candidateSeasonUrls.reverse();
    const allEpisodes: Episode[] = [];
    for (let idx = 0; idx < candidateSeasonUrls.length; idx++) {
      const sUrl = candidateSeasonUrls[idx];
      let sDoc: cheerio.CheerioAPI | null = null;
      try {
        sDoc = cheerio.load(await fetchHtml(sUrl, seasonEntry));
      } catch {
        console.warn(`[EgyDead] failed to fetch season page, skipping: ${sUrl}`);
      }
      const seasonTitle = sDoc?.('meta[property=og:title]').attr('content')?.trim() ?? `Season ${idx + 1}`;
      const eps = sDoc ? extractEpisodes(sDoc, sUrl) : [];
      const seasonNumber = getSeasonNum(seasonTitle) ?? idx + 1;
      eps.forEach((ep, epIdx) => {
        allEpisodes.push({
          ...ep,
          season: seasonNumber,
          episode: ep.episode === 9999 ? epIdx + 1 : ep.episode,
        });
      });
    }
    const seriesTitle =
      startDoc('meta[property=og:title]')
        .attr('content')
        ?.trim()
        .replace(/\s*(الموسم|الحلقة)\s+.*/, '')
        .trim() || 'TV Series';
    return {
      url,
      title: seriesTitle,
      description: startDoc('div.singleStory').first().text().trim() || undefined,
      poster: normalizeUrl(startDoc('meta[property=og:image]').attr('content'), seasonEntry) ?? undefined,
      data: seasonEntry,
      type: 'TvSeries',
      episodes: allEpisodes,
    };
  }

  const fallback = extractEpisodes(startDoc, seasonEntry).map((ep, idx) => ({
    ...ep,
    season: 1,
    episode: ep.episode === 9999 ? idx + 1 : ep.episode,
  }));
  return {
    url,
    title: startDoc('meta[property=og:title]').attr('content')?.trim() ?? 'TV Series',
    description: startDoc('div.singleStory').first().text().trim() || undefined,
    poster: normalizeUrl(startDoc('meta[property=og:image]').attr('content'), seasonEntry) ?? undefined,
    data: seasonEntry,
    type: 'TvSeries',
    episodes: fallback,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const originalUrl = data;
  const watchPageUrl = data.includes('?view=watch')
    ? data
    : `${data}${data.includes('?') ? '&' : '?'}view=watch`;

  // Warm-up request (ignored on failure, mirrors Kotlin).
  try {
    await fetchHtml(originalUrl, originalUrl);
  } catch {
    // ignore
  }

  let html: string | null = null;
  try {
    const res = await axios.post<string>(watchPageUrl, new URLSearchParams({ View: '1' }).toString(), {
      headers: {
        ...baseHeaders(originalUrl),
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    html = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  } catch {
    try {
      html = await fetchHtml(watchPageUrl, originalUrl);
    } catch {
      return [];
    }
  }
  if (!html) return [];

  const $ = cheerio.load(html);
  const candidates: Array<{ link: string; server: string | null }> = [];
  const pushCandidate = (raw: string | undefined, server?: string | null): void => {
    const normalized = normalizeUrl(raw, watchPageUrl);
    if (normalized) candidates.push({ link: normalized, server: server ?? null });
  };

  for (const sel of [
    'ul.donwload-servers-list li',
    'ul.download-servers-list li',
    'ul.donwload-servers-list > li',
    'div.donwload-servers-list li',
  ]) {
    $(sel).each((_, li) => {
      const server =
        $(li).find('span.ser-name').first().text().trim() || $(li).find('p').first().text().trim() || null;
      const href =
        $(li).find('a.ser-link').first().attr('href') ??
        $(li).find('a').first().attr('href') ??
        $(li).attr('data-link');
      pushCandidate(href, server);
    });
  }

  for (const sel of [
    'ul.serversList li',
    'ul.servers-list li',
    'div.serversList li',
    'div.servers-list li',
  ]) {
    $(sel).each((_, li) => {
      const server =
        $(li).find('p').first().text().trim() ||
        $(li).find('.ser-name').first().text().trim() ||
        $(li).find('span.ser-name').first().text().trim() ||
        null;
      const candidate =
        ($(li).attr('data-link') || undefined) ??
        $(li).find('[data-link]').first().attr('data-link') ??
        $(li).find('button[data-link]').first().attr('data-link') ??
        $(li).find('a').first().attr('href');
      pushCandidate(candidate, server);
    });
  }

  $('[data-link]').each((_, el) => {
    const server = $(el).attr('data-name')?.trim() || $(el).attr('data-provider')?.trim() || null;
    pushCandidate($(el).attr('data-link'), server);
  });

  $('a').each((_, a) => {
    const href = $(a).attr('href') ?? '';
    if (
      href.includes('player') ||
      href.includes('embed') ||
      href.includes('download') ||
      href.includes('drive') ||
      href.includes('mp4')
    ) {
      const server = $(a).attr('title')?.trim() || $(a).text().trim() || null;
      pushCandidate(href, server);
    }
  });

  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  for (const { link, server } of candidates) {
    if (seen.has(link)) continue;
    seen.add(link);
    try {
      const extracted = await extractStream(link, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[EgyDead] unsupported host, skipping: ${link}`);
    }
    if (server && /^(EarnVids|StreamHG)$/i.test(server)) {
      console.warn(`[EgyDead] custom ${server} extractor not ported, skipping: ${link}`);
    }
  }
  return streams;
}

export const egydeadScraper: ProviderScraper = {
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
