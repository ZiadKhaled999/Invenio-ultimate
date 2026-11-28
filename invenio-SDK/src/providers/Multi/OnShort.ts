// Port of kotlin-source/Multi/OnShort.kt
// (class OnShort, display name "OnShort").
//
// Faithfully ported: getMainPage (article.series-card cards from
// /platform/<slug>/ sections, page>1 appends page/<n>/), search
// (/wp-json/onshort-theme/v1/search?q=&limit=48&lang=en JSON results),
// load (h1 title, og:image/og:description meta, tag-cloud tags,
// button.episode-button data-episode max => 1..N episodes with
// "$url||$epNum" data), loadLinks (split data on "||", read
// #onshort-player data-post/data-series + data-platform/data-provider
// with shortmax fallback, GET /wp-json/onshort-<platform>/v1/series/
// <postId>/episode/<n>?_t=<now> => sources map + url fallback as M3U8
// with akamai-static.shorttv.live referer/headers, subtitles collected).
//
// Port-arounds:
// - Kotlin newExtractorLink(name, name, streamUrl, M3U8) with headers =>
//   TS StreamResult { url, quality, type: 'hls', headers, subtitles: [],
//   provider } built inline (direct URLs, no extractor hosts involved).
// - Kotlin subtitleCallback(newSubtitleFile(...)) => TS subtitles are
//   attached per-stream (LoadResult/StreamResult shape); subtitle lang
//   falls back to label then "und".
// - Kotlin getQualityFromName(qual)/quality.toIntOrNull() => TS parses
//   a leading integer (e.g. "720p" -> 720) else keeps the raw label.
// - Tags/recommendations from load(): LoadResult has no such fields,
//   dropped.
// - Series load() data is a JSON string { pageUrl, episodes }; loadLinks
//   resolves the episode number by season/episode when data is the JSON
//   wrapper, or splits the legacy "$url||$epNum" form.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'OnShort';
const PROVIDER_NAME = 'OnShort';

const MAIN_URL = 'https://onshort.net';
const PLAY_REFERER = 'https://akamai-static.shorttv.live/';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:157.0) Gecko/20100101 Firefox/157.0',
};

interface OnShortSearchItem {
  id?: number;
  title?: string;
  base_title?: string;
  url?: string;
  cover?: string;
  total?: number;
  lang?: string;
}

interface OnShortSearchResponse {
  results?: OnShortSearchItem[];
  count?: number;
}

interface OnShortSubtitle {
  url?: string;
  lang?: string;
  label?: string;
}

interface OnShortEpisodeResponse {
  url?: string;
  quality?: string;
  sources?: Record<string, string>;
  subtitles?: OnShortSubtitle[];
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

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const title = card.find('h3').first().text().trim();
  const href = card.find('a').first().attr('href');
  if (!href || !title) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'AsianDrama',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const section = `${MAIN_URL}/platform/shortmax/`;
  const url = page <= 1 ? section : `${section}page/${page}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('article.series-card').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/wp-json/onshort-theme/v1/search?q=${encodeURIComponent(query)}&limit=48&lang=en`;
  const res = await axios.get<OnShortSearchResponse>(url, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
    timeout: TIMEOUT,
  });
  const results: MediaResult[] = [];
  for (const item of res.data?.results ?? []) {
    if (!item.title || !item.url) continue;
    results.push({
      name: item.title,
      url: resolveUrl(item.url, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'AsianDrama',
      poster: item.cover ? resolveUrl(item.cover, MAIN_URL) : undefined,
    });
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').attr('content') || undefined;
  const description = $('meta[property="og:description"]').attr('content')?.trim() || undefined;

  const episodeNums = $('button.episode-button')
    .toArray()
    .map((el) => parseInt($(el).attr('data-episode') ?? '', 10))
    .filter((n) => Number.isFinite(n));
  const totalEpisodes = episodeNums.length > 0 ? Math.max(...episodeNums) : 0;

  const episodes: Episode[] = [];
  for (let epNum = 1; epNum <= totalEpisodes; epNum++) {
    const epData = `${url}||${epNum}`;
    episodes.push({
      season: 1,
      episode: epNum,
      name: `Episode ${epNum}`,
      url: epData,
      data: epData,
    });
  }

  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    data: JSON.stringify({ pageUrl: url, episodes }),
    type: 'TvSeries',
    episodes,
  };
}

function qualityLabel(qual: string): string {
  const num = parseInt(qual, 10);
  if (Number.isFinite(num)) return `${num}p`;
  return qual.trim() || 'Auto';
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let pageUrl: string | null = null;
  let episodeNo: number | null = null;

  try {
    const parsed = JSON.parse(data) as { pageUrl?: string; episodes?: Episode[] };
    if (parsed && Array.isArray(parsed.episodes)) {
      const match =
        parsed.episodes.find((e) => e.season === season && e.episode === episode) ?? parsed.episodes[0];
      const epData = match?.data ?? match?.url ?? '';
      if (epData.includes('||')) {
        pageUrl = epData.split('||')[0] ?? null;
        episodeNo = parseInt(epData.split('||')[1] ?? '', 10);
      } else if (parsed.pageUrl) {
        pageUrl = parsed.pageUrl;
        episodeNo = match?.episode ?? null;
      }
    }
  } catch {
    // not JSON — fall through to legacy "url||ep" split
  }

  if (pageUrl == null) {
    pageUrl = data.includes('||') ? (data.split('||')[0] ?? data) : data;
  }
  if (episodeNo == null || !Number.isFinite(episodeNo)) {
    const tail = data.includes('||') ? data.split('||')[1] : undefined;
    episodeNo = tail ? parseInt(tail, 10) : (episode ?? 1);
  }
  if (!Number.isFinite(episodeNo)) return [];

  const $ = cheerio.load(await fetchHtml(pageUrl, pageUrl));
  const shell = $('#onshort-player').first();
  const postId =
    shell.attr('data-post')?.trim() ||
    shell.attr('data-series')?.trim() ||
    $('input[name="post_id"]').attr('value') ||
    '';
  if (!postId) return [];
  const platform = shell.attr('data-platform')?.trim() || shell.attr('data-provider')?.trim() || 'shortmax';

  const requestUrl = `${MAIN_URL}/wp-json/onshort-${platform}/v1/series/${postId}/episode/${episodeNo}?_t=${Date.now()}`;
  const res = await axios.get<OnShortEpisodeResponse>(requestUrl, {
    headers: {
      ...HEADERS,
      Referer: pageUrl,
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
    timeout: TIMEOUT,
  });
  const body = res.data;
  if (!body) return [];

  const subtitles = (body.subtitles ?? [])
    .filter((s) => !!s.url)
    .map((s) => ({
      url: s.url as string,
      lang: s.lang ?? s.label ?? 'und',
      label: s.label ?? s.lang ?? 'und',
      source: PROVIDER_NAME,
    }));
  const playHeaders = { 'User-Agent': HEADERS['User-Agent'], Referer: PLAY_REFERER };

  const streams: StreamResult[] = [];
  for (const [qual, streamUrl] of Object.entries(body.sources ?? {})) {
    if (!streamUrl || !streamUrl.trim()) continue;
    streams.push({
      url: streamUrl,
      quality: qualityLabel(qual),
      type: 'hls',
      headers: playHeaders,
      subtitles,
      provider: PROVIDER_ID,
    });
  }

  if (streams.length === 0 && body.url && body.url.trim()) {
    streams.push({
      url: body.url,
      quality: qualityLabel(body.quality ?? ''),
      type: 'hls',
      headers: playHeaders,
      subtitles,
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const onShortScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
