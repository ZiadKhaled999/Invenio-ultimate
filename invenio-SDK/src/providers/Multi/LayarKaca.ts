// Port of kotlin-source/Multi/LayarKaca.kt
// (class LayarKaca, display name "LayarKaca").
//
// Faithfully ported: getMainPage (gallery-grid article cards from
// /populer + series/genre/country sections), search (gudangvape.com
// search.php JSON -> SearchApi.data -> slug/title/poster/rating),
// load (movie-info h1 title, og:image poster, meta-info plot, year regex
// from title, #season-data presence => TvSeries, script#season-data
// season JSON => episodes with seriesUrl/slug hrefs, Nontondrama
// redirect via getProperLink), loadLinks (ul#player-list anchors;
// videonode.de iframe3/<host>/<id> => POST videonode.de/api.php =>
// embedUrl, else fetch player page iframe src, follow short.icu
// redirects, then extractStream).
//
// Port-arounds:
// - Kotlin amap() (concurrent map) => TS sequential for-loop with try/catch.
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin app.post(url, data=map) => axios.post with URLSearchParams
//   (application/x-www-form-urlencoded).
// - Score/tags/trailer/recommendations/actors from load(): LoadResult has
//   no such fields, dropped.
// - TS getMainPage(page?) flattens the "Popular" (/populer) section only;
//   the genre/country/series sections have no TS equivalent (getMainPage
//   takes no section).
// - Series load() data is a JSON string { pageUrl, episodes }; loadLinks
//   resolves the episode URL by season/episode, falling back to a bare URL.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'LayarKaca';
const PROVIDER_NAME = 'LayarKaca';

const MAIN_URL = 'https://tv12.lk21official.cc';
const SERIES_URL = 'https://tv6.nontondrama.my';
const SEARCH_URL = 'https://gudangvape.com/search.php';
const FALLBACK_URLS = [MAIN_URL, SERIES_URL];
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface SearchApiItem {
  slug?: string;
  title?: string;
  poster?: string;
  rating?: number;
}

interface SearchApi {
  data?: SearchApiItem[];
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

export function getFallbackUrls(): string[] {
  return [...FALLBACK_URLS];
}

async function getProperLink(url: string): Promise<string> {
  if (url.startsWith(SERIES_URL)) return url;
  try {
    const html = await fetchHtml(url);
    const $ = cheerio.load(html);
    if ($('title').text().toLowerCase().includes('nontondrama')) {
      return (
        resolveUrl($('a#openNow').first().attr('href'), url) ||
        resolveUrl($('div.links a').first().attr('href'), url) ||
        url
      );
    }
  } catch {
    // fall through to the original url
  }
  return url;
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const title = card.find('h3').first().text().trim();
  const href = card.attr('href') ?? card.find('a').first().attr('href');
  if (!href || !title) return null;
  const img = card.find('img').first();
  const poster = img.attr('data-src')?.trim() || img.attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/populer` : `${MAIN_URL}/populer/page/${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.gallery-grid article a').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url = `${SEARCH_URL}?s=${encodeURIComponent(query)}&page=${page}`;
  const res = await axios.get<SearchApi | string>(url, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
    timeout: TIMEOUT,
  });
  const body: SearchApi =
    typeof res.data === 'string'
      ? (() => {
          try {
            return JSON.parse(res.data) as SearchApi;
          } catch {
            return {};
          }
        })()
      : (res.data ?? {});
  const results: MediaResult[] = [];
  for (const item of body.data ?? []) {
    if (!item.title || !item.slug) continue;
    results.push({
      name: item.title,
      url: resolveUrl(item.slug, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: item.poster ? `https://static-jpg.lk21.party/wp-content/uploads/${item.poster}` : undefined,
    });
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const fixedUrl = await getProperLink(url);
  const $ = cheerio.load(await fetchHtml(fixedUrl));

  const title = ($('div.movie-info h1').first().text().trim() || $('h1').first().text().trim()).toString();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${fixedUrl}`);
  const poster = $('meta[property="og:image"]').attr('content') || undefined;
  const description = $('div.meta-info').first().text().trim() || undefined;
  const yearMatch = /\d{4}/.exec(title);
  const year = yearMatch?.[0] ? parseInt(yearMatch[0], 10) : undefined;

  const isSeries = $('#season-data').length > 0;
  if (isSeries) {
    const episodes: Episode[] = [];
    const seasonJson = $('script#season-data').html() ?? '';
    if (seasonJson.trim()) {
      try {
        const root = JSON.parse(seasonJson) as Record<
          string,
          Array<{ slug?: string; episode_no?: number; s?: number }>
        >;
        for (const seasonKey of Object.keys(root)) {
          const arr = root[seasonKey] ?? [];
          for (const ep of arr) {
            if (!ep.slug) continue;
            const episodeNo = typeof ep.episode_no === 'number' ? ep.episode_no : 0;
            const seasonNo = typeof ep.s === 'number' ? ep.s : 1;
            const href = resolveUrl(`${SERIES_URL}/${ep.slug}`, SERIES_URL);
            episodes.push({
              season: seasonNo,
              episode: episodeNo,
              name: `Episode ${episodeNo}`,
              url: href,
              data: href,
            });
          }
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] failed to parse season-data JSON`);
      }
    }
    return {
      url: fixedUrl,
      title,
      description,
      poster: poster ? resolveUrl(poster, fixedUrl) : undefined,
      year,
      data: JSON.stringify({ pageUrl: fixedUrl, episodes }),
      type: 'TvSeries',
      episodes,
    };
  }

  return {
    url: fixedUrl,
    title,
    description,
    poster: poster ? resolveUrl(poster, fixedUrl) : undefined,
    year,
    data: fixedUrl,
    type: 'Movie',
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

  const currentBaseUrl = watchUrl.startsWith(SERIES_URL) ? SERIES_URL : MAIN_URL;
  const $ = cheerio.load(await fetchHtml(watchUrl));
  const playerHrefs = $('ul#player-list a')
    .toArray()
    .map((el) => $(el).attr('href'))
    .filter((href): href is string => !!href);

  const streams: StreamResult[] = [];
  for (const rawPlayerUrl of playerHrefs) {
    const playerUrl = resolveUrl(rawPlayerUrl, watchUrl);
    if (playerUrl.includes('videonode.de')) {
      const match = /iframe3\/([^/]+)\/([^/?&#]+)/.exec(playerUrl);
      const host = match?.[1];
      const vidId = match?.[2];
      if (!host || !vidId) continue;
      try {
        const apiRes = await axios.post<{ embedUrl?: string }>(
          'https://videonode.de/api.php',
          new URLSearchParams({ host, id: vidId }).toString(),
          {
            headers: {
              Referer: playerUrl,
              Origin: 'https://videonode.de',
              'Content-Type': 'application/x-www-form-urlencoded',
              'X-Requested-With': 'XMLHttpRequest',
              'User-Agent': HEADERS['User-Agent'],
            },
            timeout: TIMEOUT,
          }
        );
        const embedUrl = apiRes.data?.embedUrl;
        if (!embedUrl) continue;
        try {
          const extracted = await extractStream(embedUrl, `${currentBaseUrl}/`);
          for (const stream of extracted) {
            streams.push({ ...stream, provider: PROVIDER_ID });
          }
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] videonode api failed for: ${playerUrl}`);
      }
    } else {
      try {
        const playerHtml = await fetchHtml(playerUrl, `${MAIN_URL}/`);
        const $player = cheerio.load(playerHtml);
        const iframeSrc = $player('iframe').first().attr('src') ?? '';
        if (!iframeSrc) continue;
        let targetUrl = resolveUrl(iframeSrc, playerUrl);
        if (targetUrl.includes('short.icu')) {
          try {
            const redir = await axios.get<string>(targetUrl, {
              headers: { ...HEADERS, Referer: `${currentBaseUrl}/` },
              timeout: TIMEOUT,
              maxRedirects: 5,
            });
            const finalUrl = (redir.request as { res?: { responseUrl?: string } })?.res?.responseUrl;
            if (finalUrl) targetUrl = finalUrl;
          } catch {
            console.warn(`[${PROVIDER_ID}] failed to follow short.icu redirect: ${targetUrl}`);
          }
        }
        try {
          const extracted = await extractStream(targetUrl, `${currentBaseUrl}/`);
          for (const stream of extracted) {
            streams.push({ ...stream, provider: PROVIDER_ID });
          }
        } catch {
          console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${targetUrl}`);
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] failed to load player page: ${playerUrl}`);
      }
    }
  }
  return streams;
}

export const layarKacaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'id',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
