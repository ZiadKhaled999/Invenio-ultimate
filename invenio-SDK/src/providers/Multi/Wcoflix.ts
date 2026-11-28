// Port of kotlin-source/Multi/Wcoflix.kt
// (class Wcoflix, display name "WCoflix").
//
// Faithfully ported: getMainPage (recent-release sidebar ul.items li
// cards per #cartoon/#dubbed/#subbed/#movies category, Movie vs TvSeries
// by "Movie" title or /movie/ href), search (POST www.wcoflix.tv/search
// catara=<query> konuara=series, ul.items li cards), load (non-/anime/
// URLs follow div.header-tag h2 a to the series page; h2.film-name/h1
// title, sidebar_cat poster/plot/genres, episode anchors
// div#episodeList a.dark-episode-item + div#sidebar_right3 div.cat-eps a
// with data-season/data-lang + "Season N"/"Episode N" regexes, sub/dub
// split merged and reversed), loadLinks (first iframe src routed through
// extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url,
//   referer); unsupported hosts are caught, warned, and skipped (returns []).
// - Kotlin newAnimeLoadResponse with DubStatus Subbed/Dubbed episode map
//   => TS flat episodes[] (LoadResult has no dub-status split); subbed
//   episodes come first, then dubbed.
// - TvType.Cartoon => 'Others' mapped per-episode card? No — TS types are
//   provider-level: supportedTypes {Anime, Cartoon} => ['Anime', 'Others'].
// - Tags from load(): LoadResult has no such field, dropped.
// - Series load() data is a JSON string { pageUrl, episodes }; loadLinks
//   resolves the episode URL by season/episode, falling back to a bare URL.
// - CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
//   requiresCloudflare: true, all GETs go through cfFetch from
//   src/cloudflare/fetch.js. Search POSTs go through postForm(): plain POST
//   first, then solve via cfFetch + retry once with cached cookies
//   (cfFetch itself is GET-only).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';
import { cfCookies, hostOf } from '../../cloudflare/cookies.js';

const PROVIDER_ID = 'Wcoflix';
const PROVIDER_NAME = 'WCoflix';

const MAIN_URL = 'https://www.wcoforever.net';
const SEARCH_URL = 'https://www.wcoflix.tv/search';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: {
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

const CHALLENGE_STATUSES = new Set([403, 503, 429]);

/**
 * POST with Cloudflare clearance: try plain POST first; on a challenge
 * status, solve via cfFetch (caches cf_clearance for the host) and retry
 * once with the cookies attached.
 */
async function postForm(url: string, body: string, headers: Record<string, string>): Promise<string> {
  try {
    const res = await axios.post<string>(url, body, {
      headers,
      timeout: TIMEOUT,
      responseType: 'text',
    });
    return typeof res.data === 'string' ? res.data : String(res.data ?? '');
  } catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (status === undefined || !CHALLENGE_STATUSES.has(status)) throw err;
    await cfFetch(MAIN_URL);
    const jar = cfCookies.get(hostOf(url));
    const cookie = jar
      ? Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join('; ')
      : undefined;
    const retry = await axios.post<string>(url, body, {
      headers: cookie ? { ...headers, Cookie: cookie } : headers,
      timeout: TIMEOUT,
      responseType: 'text',
    });
    return typeof retry.data === 'string' ? retry.data : String(retry.data ?? '');
  }
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const item = $(el as never);
  const anchor = item.find('div.recent-release-episodes a').first();
  const title = anchor.text().trim();
  const href = anchor.attr('href');
  if (!href || !title) return null;
  const poster = item.find('div.img img').first().attr('src');
  const isMovie = /movie/i.test(title) || /\/movie\//i.test(href);
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isMovie ? 'Movie' : 'TvSeries',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  const seen = new Set<string>();
  $('div.recent-release-main > div#sidebar_right')
    .first()
    .find('ul.items li')
    .each((_, el) => {
      const item = cardToResult($, el);
      if (item && !seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
      }
    });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await postForm(
    SEARCH_URL,
    new URLSearchParams({ catara: query, konuara: 'series' }).toString(),
    {
      ...HEADERS,
      Referer: `${MAIN_URL}/`,
      'Content-Type': 'application/x-www-form-urlencoded',
    }
  );
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('ul.items li').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  let finalUrl = url;
  let $ = cheerio.load(await fetchHtml(url));

  if (!url.includes('/anime/')) {
    const seriesHref = $('div.header-tag h2 a').first().attr('href');
    if (seriesHref) {
      finalUrl = resolveUrl(seriesHref, url);
      $ = cheerio.load(await fetchHtml(finalUrl));
    }
  }

  const title = $('h2 span.film-name').first().text().trim() || $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${finalUrl}`);
  const poster = $('div#sidebar_cat img.img5').first().attr('src') || undefined;
  const description = $('div#sidebar_cat p').first().text().trim() || undefined;

  const subbed: Episode[] = [];
  const dubbed: Episode[] = [];
  $('div#episodeList a.dark-episode-item, div#sidebar_right3 div.cat-eps a').each((_, el) => {
    const anchor = $(el);
    const href = anchor.attr('href');
    if (!href) return;
    const link = resolveUrl(href, finalUrl);
    const name = anchor.find('span').first().text().trim() || anchor.text().trim();

    const seasonRaw = anchor.attr('data-season') ?? '';
    const seasonNo = seasonRaw
      ? parseInt(/s(\d+)/i.exec(seasonRaw)?.[1] ?? '', 10) || 1
      : parseInt(/Season (\d+)/i.exec(name)?.[1] ?? '', 10) || 1;
    const epNo = parseInt(/Episode (\d+)/i.exec(name)?.[1] ?? '', 10);
    const lang = (anchor.attr('data-lang') || name).toLowerCase();

    const ep: Episode = {
      season: seasonNo,
      episode: Number.isFinite(epNo) ? epNo : 0,
      name,
      url: link,
      data: link,
    };
    if (lang.includes('dub')) dubbed.push(ep);
    else subbed.push(ep);
  });
  subbed.reverse();
  dubbed.reverse();
  const episodes = [...subbed, ...dubbed];

  if (episodes.length === 0) {
    return {
      url: finalUrl,
      title,
      description,
      poster: poster ? resolveUrl(poster, finalUrl) : undefined,
      data: finalUrl,
      type: 'Anime',
      episodes,
    };
  }

  return {
    url: finalUrl,
    title,
    description,
    poster: poster ? resolveUrl(poster, finalUrl) : undefined,
    data: JSON.stringify({ pageUrl: finalUrl, episodes }),
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let watchUrl = data;
  try {
    const parsed = JSON.parse(data) as { pageUrl?: string; episodes?: Episode[] };
    if (parsed && Array.isArray(parsed.episodes)) {
      const match =
        parsed.episodes.find((e) => e.season === season && e.episode === episode) ?? parsed.episodes[0];
      if (match?.url) watchUrl = match.url;
      else if (match?.data) watchUrl = match.data;
      else if (parsed.pageUrl) watchUrl = parsed.pageUrl;
    }
  } catch {
    watchUrl = data;
  }

  const $ = cheerio.load(await fetchHtml(watchUrl, watchUrl));
  const embedUrl = $('iframe').first().attr('src') ?? '';
  if (!embedUrl.trim()) return [];

  const targetUrl = resolveUrl(embedUrl, watchUrl);
  try {
    const extracted = await extractStream(targetUrl, `${MAIN_URL}/`);
    return extracted.map((stream) => ({ ...stream, provider: PROVIDER_ID }));
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${targetUrl}`);
    return [];
  }
}

export const wcoflixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Anime', 'Others'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
