// Port of kotlin-source/Multi/Sokuja.kt
// (class Sokuja, display name "Sokuja").
//
// Faithfully ported: getMainPage (div.grid a.group cards from /anime/
// sections), search (/?s=&page= with same card selector), load (h1
// title with "Subtitle Indonesia" suffix stripped, ld+json image +
// flex-shrink-0 img poster, prose plot, Tahun year, Tipe Movie =>
// movie with div.space-y-1 first link as data else anime series with
// episodes parsed from the "episodes":[...] script JSON via regex,
// reversed), loadLinks (episodeId regex from page, GET
// /api/video-mirrors/?e=<id> => mirrors[].embedUrl as direct streams
// with quality from mirror.quality).
//
// Port-arounds:
// - Kotlin newExtractorLink(..., INFER_TYPE) with direct embed URLs =>
//   TS StreamResult built inline (.m3u8 => 'hls', else 'mp4'); no
//   extractor hosts are involved so extractStream is not used.
// - Kotlin JSONArray("[$rawEpisodesStr]") => TS JSON.parse of the same
//   wrapped array string.
// - Kotlin episode has no season => TS Episode.season defaults to 1.
// - TvType.AnimeMovie => 'Anime' (no TS equivalent).
// - Actors/score/duration/tags/episode dates/recommendations from load():
//   LoadResult/Episode have no such fields, dropped.
// - Series load() data is a JSON string { pageUrl, episodes }; loadLinks
//   resolves the episode URL by season/episode, falling back to a bare URL.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Sokuja';
const PROVIDER_NAME = 'Sokuja';

const MAIN_URL = 'https://x6.sokuja.uk';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface Mirror {
  serverName?: string;
  embedUrl?: string;
  quality?: string;
}

interface MirrorResponse {
  mirrors?: Mirror[];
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

function cleanTitle(raw: string): string {
  return raw.replace(/\s*Subtitle\s+Indonesia\s*$/i, '').trim();
}

function cardToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const card = $(el as never);
  const title = card.find('h3').first().text().trim();
  const href = card.attr('href') ?? card.find('a').first().attr('href');
  if (!href || !title) return null;
  const poster = card.find('img').first().attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/anime/?order=update&page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.grid a.group').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url = `${MAIN_URL}/?s=${encodeURIComponent(query)}&page=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.grid a.group').each((_, el) => {
    const item = cardToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));

  const rawTitle = $('h1').first().text().trim();
  if (!rawTitle) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const title = cleanTitle(rawTitle);

  const ldJson =
    $('script[type="application/ld+json"]')
      .toArray()
      .map((el) => $(el).html() ?? '')
      .find((text) => text.includes('"image"')) ?? '';
  const posterLd = /"image"\s*:\s*"([^"]+)"/.exec(ldJson)?.[1];
  const posterImg = $('div.flex-shrink-0 img').first().attr('src') || undefined;
  const poster = posterLd ?? posterImg;

  const plot =
    $('div.prose p')
      .toArray()
      .map((el) => $(el).text().trim())
      .filter(Boolean)
      .join('\n\n') ||
    /"description"\s*:\s*"([^"]+)"/.exec(ldJson)?.[1] ||
    undefined;

  let year: number | undefined;
  $('dt').each((_, el) => {
    if ($(el).text().trim() === 'Tahun') {
      const yearText = $(el).next().text().trim();
      const num = /-?\d+(\.\d+)?/.exec(yearText)?.[0];
      if (num) year = parseInt(num, 10);
    }
  });

  let typeText = '';
  $('dt').each((_, el) => {
    if ($(el).text().trim() === 'Tipe') {
      typeText = $(el).next().text().trim();
    }
  });

  if (/^movie$/i.test(typeText)) {
    const episodeHref = $('div.space-y-1 a').first().attr('href');
    const episodeUrl = episodeHref ? resolveUrl(episodeHref, url) : url;
    return {
      url,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, url) : undefined,
      year,
      data: episodeUrl,
      type: 'Anime',
    };
  }

  const scriptsContent = $('script')
    .toArray()
    .map((el) => $(el).html() ?? '')
    .join('\n')
    .replace(/\\"/g, '"');
  const rawEpisodesStr = /"episodes":\[(.*?)\],"episodesTotal"/.exec(scriptsContent)?.[1] ?? '';

  const episodes: Episode[] = [];
  if (rawEpisodesStr.trim()) {
    try {
      const arr = JSON.parse(`[${rawEpisodesStr}]`) as Array<{
        slug?: string;
        episodeNumber?: number;
      }>;
      for (const obj of arr) {
        if (!obj.slug) continue;
        const epNum = typeof obj.episodeNumber === 'number' ? Math.trunc(obj.episodeNumber) : 0;
        if (epNum <= 0) continue;
        const epUrl = resolveUrl(`/${obj.slug}/`, MAIN_URL);
        episodes.push({
          season: 1,
          episode: epNum,
          name: `Episode ${epNum}`,
          url: epUrl,
          data: epUrl,
        });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] failed to parse episodes JSON`);
    }
  }
  episodes.reverse();

  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year,
    data: JSON.stringify({ pageUrl: url, episodes }),
    type: 'Anime',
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

  const pageText = await fetchHtml(watchUrl, watchUrl);
  const episodeId = /episodeId[^0-9]*(\d{3,})/.exec(pageText)?.[1];
  if (!episodeId) return [];

  const res = await axios.get<MirrorResponse>(`${MAIN_URL}/api/video-mirrors/?e=${episodeId}`, {
    headers: { ...HEADERS, Referer: watchUrl },
    timeout: TIMEOUT,
  });
  const mirrors = res.data?.mirrors ?? [];

  const streams: StreamResult[] = [];
  for (const mirror of mirrors) {
    const embedUrl = mirror.embedUrl;
    if (!embedUrl) continue;
    const isHls = /\.m3u8(\?|#|$)/i.test(embedUrl);
    streams.push({
      url: embedUrl,
      quality: (mirror.quality ?? '').trim() || 'Auto',
      type: isHls ? 'hls' : 'mp4',
      headers: { 'User-Agent': HEADERS['User-Agent'], Referer: watchUrl },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const sokujaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'id',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
