// Port of kotlin-source/German/Megakino.kt
// (class Megakino, display name "Megakino").
//
// Faithfully ported: getMainPage (follows redirect to actual TLD, fetches
// with session cookies, parses anchor listings), search (DLE search with
// cookies), load (movie vs series detection, iframe stream links), and
// loadLinks which routes each link through extractStream().
//
// Port-arounds:
// - Kotlin app.get(mainUrl).url (final URL after redirects) => TS axios
//   response.request.res.responseUrl or config.url fallback.
// - Kotlin getActualMainUrlAndCookies (cached) => TS lazy in-memory cache.
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin SearchQuality / Score: dropped (LoadResult has no such fields).
// - Kotlin addTrailer / recommendations: LoadResult has no such fields,
//   dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Megakino';
const PROVIDER_NAME = 'Megakino';

const DEFAULT_MAIN_URL = 'https://megakino4.to';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf sections: { id: name }
const MAIN_PAGE_SECTIONS: { id: string; name: string }[] = [
  { id: '', name: 'Trends' },
  { id: 'kinofilme', name: 'Kinofilme' },
  { id: 'serials', name: 'Serien' },
  { id: 'documentary', name: 'Dokumentationen' },
];

// In-memory caches for the actual main URL + session cookies.
let urlCookieCache: { cookies: Record<string, string>; actualMainUrl: string } | null = null;

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function resolveUrlNull(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  return resolveUrl(href, base);
}

async function fetchHtml(
  url: string,
  cookies?: Record<string, string>,
  referer?: string
): Promise<{ html: string; finalUrl: string; respCookies: Record<string, string> }> {
  const headers: Record<string, string> = { 'User-Agent': UA };
  if (referer) headers.Referer = referer;
  if (cookies) {
    const cookieStr = Object.entries(cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    if (cookieStr) headers.Cookie = cookieStr;
  }
  const res = await axios.get<string>(url, {
    headers,
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 10,
    withCredentials: true,
  });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  const finalUrl = (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl || url;
  // Parse cookies from Set-Cookie headers
  const respCookies: Record<string, string> = {};
  const setCookie = res.headers['set-cookie'];
  if (Array.isArray(setCookie)) {
    for (const cookie of setCookie) {
      const match = cookie.match(/^([^=]+)=([^;]+)/);
      if (match) {
        respCookies[match[1]] = match[2];
      }
    }
  }
  return { html, finalUrl, respCookies };
}

async function getActualMainUrlAndCookies(): Promise<{
  cookies: Record<string, string>;
  actualMainUrl: string;
}> {
  if (urlCookieCache) return urlCookieCache;

  // Follow redirect to get the actual base URL
  const res = await axios.get(DEFAULT_MAIN_URL, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    maxRedirects: 10,
    responseType: 'text',
  });
  const actualMainUrl = (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl || DEFAULT_MAIN_URL;

  // Get cookies from the token endpoint
  const tokenRes = await axios.get(`${actualMainUrl}/index.php?yg=token`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    maxRedirects: 10,
    responseType: 'text',
  });
  const cookies: Record<string, string> = {};
  const setCookie = tokenRes.headers['set-cookie'];
  if (Array.isArray(setCookie)) {
    for (const cookie of setCookie) {
      const match = cookie.match(/^([^=]+)=([^;]+)/);
      if (match) cookies[match[1]] = match[2];
    }
  }

  urlCookieCache = { cookies, actualMainUrl: actualMainUrl.replace(/\/$/, '') };
  return urlCookieCache;
}

function shortItemToResult($: cheerio.CheerioAPI, el: AnyNode, base: string): MediaResult | null {
  const title = $(el).find('h3').text().trim();
  const href = resolveUrl($(el).attr('href'), base);
  const posterUrl = resolveUrlNull($(el).find('img').attr('data-src'), base);
  if (!title || !href) return null;
  return {
    name: title,
    url: href,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: posterUrl ?? undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const { cookies, actualMainUrl } = await getActualMainUrlAndCookies();
  const results: MediaResult[] = [];

  for (const { id: sectionId, name: _sectionName } of MAIN_PAGE_SECTIONS) {
    try {
      const { html } = await fetchHtml(`${actualMainUrl}/${sectionId}/page/1`, cookies, actualMainUrl);
      const $ = cheerio.load(html);
      $('#dle-content > a').each((_, el) => {
        const result = shortItemToResult($, el, actualMainUrl);
        if (result) results.push(result);
      });
    } catch {
      // Skip sections that fail.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const { cookies, actualMainUrl } = await getActualMainUrlAndCookies();
  const data = new URLSearchParams();
  data.set('do', 'search');
  data.set('subaction', 'search');
  data.set('story', query.replace(/\s/g, '+'));

  const res = await axios.post<string>(actualMainUrl, data.toString(), {
    headers: {
      'User-Agent': UA,
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(typeof res.data === 'string' ? res.data : '');
  const results: MediaResult[] = [];
  $('a.poster.grid-item').each((_, el) => {
    const result = shortItemToResult($, el, actualMainUrl);
    if (result) results.push(result);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const { cookies, actualMainUrl } = await getActualMainUrlAndCookies();
  // Replace base URL with the redirected main URL
  let fixedUrl = url;
  if (url.includes(actualMainUrl)) {
    fixedUrl = url;
  } else {
    try {
      const parsed = new URL(url);
      fixedUrl = actualMainUrl + parsed.pathname + parsed.search;
    } catch {
      fixedUrl = url;
    }
  }

  const { html } = await fetchHtml(fixedUrl, cookies, actualMainUrl);
  const $ = cheerio.load(html);

  const title = $('div.page__subcols.d-flex h1').first().text().trim() || 'Unknown';
  const description = $('div.page__text').first().text().trim() || undefined;
  const poster = resolveUrlNull(
    $('div.pmovie__poster.img-fit-cover img').first().attr('data-src'),
    actualMainUrl
  );
  const year = parseInt(
    $('div.pmovie__year > span:nth-child(2)').first().text().trim(),
    10
  );

  const typeText = $('div.pmovie__genres').first().text();
  const type = typeText.includes('Filme') ? 'Movie' : 'TvSeries';

  const related: MediaResult[] = [];
  $('section.pmovie__related a.poster').each((_, el) => {
    const href = $(el).attr('href');
    const name = $(el).find('img').attr('alt') ?? $(el).attr('title') ?? '';
    if (!href || !name) return;
    related.push({
      name,
      url: resolveUrl(href, actualMainUrl),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
    });
  });

  if (type === 'TvSeries') {
    const episodes: Episode[] = [];
    $('select[name=pmovie__select-items]')
      .filter((_, el) => Boolean($(el).attr('id')?.startsWith('ep')))
      .each((_, el) => {
        const episodeNumber = $(el)
          .attr('id')
          ?.split('').filter((c) => c >= '0' && c <= '9').join('') ?? '';
        const episodeStreamLinks = $(el)
          .find('option')
          .toArray()
          .map((opt) => $(opt).attr('value'))
          .filter((v): v is string => !!v);

        episodes.push({
          season: 1,
          episode: parseInt(episodeNumber, 10) || 1,
          data: JSON.stringify(episodeStreamLinks),
        });
      });

    return {
      url,
      title,
      description,
      poster: poster ?? undefined,
      year: Number.isNaN(year) ? undefined : year,
      data: JSON.stringify({ type: 'TvSeries' }),
      type: 'TvSeries',
      episodes,
    };
  }

  // Movie
  const iframeLinks: string[] = [];
  $('div.pmovie__player iframe')
    .each((_, el) => {
      const href = $(el).attr('src') || $(el).attr('data-src') || '';
      if (href) iframeLinks.push(href);
    });

  return {
    url,
    title,
    description,
    poster: poster ?? undefined,
    year: Number.isNaN(year) ? undefined : year,
    data: JSON.stringify(iframeLinks),
    type: 'Movie',
  };
}

async function loadLinks(data: string, _season?: number, _episode?: number): Promise<StreamResult[]> {
  let links: string[];
  try {
    const parsed = JSON.parse(data);
    links = Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }

  const { actualMainUrl } = await getActualMainUrlAndCookies();
  const referer = `${actualMainUrl}/`;
  const streams: StreamResult[] = [];
  for (const link of links) {
    try {
      const extracted = await extractStream(link, referer);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Megakino] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const megakinoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries', 'Documentary'],
  getMainPage,
  search,
  load,
  loadLinks,
};
