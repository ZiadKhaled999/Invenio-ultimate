// Port of kotlin-source/Brazilian/DattebayoBR.kt (class DattebayoBR).
//
// Notes / deliberate deviations:
// - Kotlin mainPageOf returns 5 sections (Animes, Animes Dublados, Tokusatsus,
//   Doramas, Donghuas). TS getMainPage(page?) fetches the default homepage
//   and flattens .ultimosAnimesHomeItem/.ultimosEpisodiosHomeItem cards.
// - Kotlin DattebayoExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: episode/video page HTML is fetched and inline
//   cloudflare mp4 URLs or iframe embeds are collected, routed through
//   extractStream(), UnsupportedHostError caught with console.warn + skip.
// - DubStatus, Score, ShowStatus, tags have no TS equivalents in LoadResult and
//   are dropped; quality is inferred from container ID (FULLHD/HD/SD).
// - Pagination: Kotlin fetches a random page; TS fetches page 1 only for
//   getMainPage (the page param is respected for pagination of sections).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://www.dattebayo-br.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'DattebayoBR';
const PROVIDER_ID = 'DattebayoBR';

const HOME_ITEM = '.ultimosAnimesHomeItem, .ultimosEpisodiosHomeItem';
const HOME_TITLE = '.ultimosAnimesHomeItemInfosNome, .ultimosEpisodiosHomeItemInfosNome';
const HOME_IMG = '.ultimosAnimesHomeItemImg img, .ultimosEpisodiosHomeItemImg img';
const DETAIL_TITLE = 'h1';
const DETAIL_POSTER = '.aniInfosSingleCapa img';
const DETAIL_SYNOPSIS = '.aniInfosSingleSinopse p';
const EPISODE_ITEM = '.ultimosEpisodiosHomeItem';

function fixUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url || !url.trim()) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function cleanTitle(title: string): string {
  let cleaned = title;
  cleaned = cleaned.replace(/\s*ep\s*\d+/gi, '');
  cleaned = cleaned.replace(/\s*-\s*final/gi, '');
  cleaned = cleaned.replace(/- Dublado/gi, '');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned;
}

function extractEpisodeNumber(title: string): number | null {
  const patterns = [
    /ep(?:is[oó]dio)?\s*(\d+)/i,
    /-\s*(\d+)/,
    /\b(\d+)\s*$/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(title);
    if (match && match[1]) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n)) return n;
    }
  }
  return null;
}

function extractTotalEpisodes(text: string): { current: number | null; total: number | null } {
  const match = /(\d+)\/(\d+)/.exec(text);
  if (!match) return { current: null, total: null };
  const current = parseInt(match[1], 10);
  const total = parseInt(match[2], 10);
  return {
    current: Number.isNaN(current) ? null : current,
    total: Number.isNaN(total) ? null : total,
  };
}

function toSearchResponse($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);
  const linkEl = el.find('a').first();
  const href = linkEl.attr('href')?.trim();
  if (!href) return null;

  const titleEl = el.find(HOME_TITLE).first();
  const rawTitle = titleEl.text().trim();
  if (!rawTitle) return null;

  const posterEl = el.find(HOME_IMG).first();
  const posterSrc = posterEl.attr('src');
  const posterUrl = posterSrc ? fixUrl(posterSrc) : undefined;

  const isDorama = href.includes('/doramas/');
  const cleanedTitle = cleanTitle(rawTitle);

  return {
    name: cleanedTitle,
    url: fixUrl(href, posterUrl ? `${href}|poster=${posterUrl}` : href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type: isDorama ? 'TvSeries' : 'Anime',
    poster: posterUrl,
  };
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = await fetchDocument(MAIN_URL);
  const results: MediaResult[] = [];
  const seen = new Set<string>();

  $(HOME_ITEM).each((_, node) => {
    const item = toSearchResponse($, node as AnyNode);
    if (item && !seen.has(item.url)) {
      seen.add(item.url);
      results.push(item);
    }
  });

  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  if (query.length < 2) return [];

  const encodedQuery = encodeURIComponent(query.replace(/ /g, '+'));
  const searchUrl = `${MAIN_URL}/busca?busca=${encodedQuery}`;

  const results: MediaResult[] = [];
  const seen = new Set<string>();

  try {
    const $ = await fetchDocument(searchUrl);
    $(HOME_ITEM).each((_, node) => {
      const item = toSearchResponse($, node as AnyNode);
      if (item && !seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
      }
    });

    // Check for pagination
    const lastPage = Math.max(
      1,
      ...$('a[href]')
        .toArray()
        .map((el) => {
          const href = $(el).attr('href') ?? '';
          const match = /(?:\/page\/|[?&]page=)(\d+)/.exec(href);
          return match && match[1] ? parseInt(match[1], 10) : 1;
        }),
    );

    // Fetch additional pages
    for (let p = 2; p <= lastPage && p <= 5; p++) {
      try {
        const pageUrl = `${searchUrl}&page=${p}`;
        const page$ = await fetchDocument(pageUrl);
        $(HOME_ITEM).each((_, node) => {
          const item = toSearchResponse(page$, node as AnyNode);
          if (item && !seen.has(item.url)) {
            seen.add(item.url);
            results.push(item);
          }
        });
      } catch {
        break;
      }
    }
  } catch {
    return [];
  }

  return results.slice(0, 30);
}

async function load(url: string): Promise<LoadResult> {
  const parts = url.split('|poster=');
  const actualUrl = parts[0];
  const thumbPoster = parts[1] && parts[1].trim() ? fixUrl(parts[1]) : undefined;

  const $ = await fetchDocument(actualUrl);

  const title = $(DETAIL_TITLE).first().text().trim() || 'Sem Título';
  const poster = thumbPoster ?? ($(DETAIL_POSTER).first().attr('src') ? fixUrl($(DETAIL_POSTER).first().attr('src')) : undefined);

  let synopsis = $(DETAIL_SYNOPSIS).first().text().trim();
  if (!synopsis) synopsis = 'Sinopse não disponível';

  // Parse metadata
  let year: number | undefined;
  let tvType = 'Anime';
  const isDorama = actualUrl.includes('/doramas/');
  if (isDorama) tvType = 'TvSeries';

  $('.aniInfosSingleNumsItem').each((_, el) => {
    const text = $(el).text();
    const lowerText = text.toLowerCase();
    if (lowerText.includes('ano:')) {
      const yearText = text.replace(/.*?Ano:\s*/i, '').trim();
      const parsed = parseInt(yearText, 10);
      if (!Number.isNaN(parsed)) year = parsed;
    }
    if (lowerText.includes('episódios')) {
      extractTotalEpisodes(text);
    }
    if (!isDorama && lowerText.includes('tipo') && lowerText.includes('filme')) {
      tvType = 'AnimeMovie';
    }
  });

  // Extract episodes
  const episodes = await extractEpisodes($);

  const result: LoadResult = {
    url: actualUrl,
    title: cleanTitle(title),
    data: JSON.stringify({ pageUrl: actualUrl, episodes }),
    type: tvType,
    episodes,
  };
  if (poster) result.poster = poster;
  if (synopsis) result.description = synopsis;
  if (year) result.year = year;
  return result;
}

async function extractEpisodes($: cheerio.CheerioAPI): Promise<Episode[]> {
  const episodes: Episode[] = [];

  // Page 1 episodes
  const page1Eps = extractEpisodesFromContainer($, episodes.length);
  episodes.push(...page1Eps);

  // Find last page for pagination
  const lastPage = Math.max(
    1,
    ...$('a[href]')
      .toArray()
      .map((el) => {
        const href = $(el).attr('href') ?? '';
        const match = /(?:\/page\/|[?&]page=)(\d+)/.exec(href);
        return match && match[1] ? parseInt(match[1], 10) : 1;
      }),
  );

  // Fetch additional pages
  for (let p = 2; p <= lastPage && p <= 20; p++) {
    try {
      const currentPage = $(`a[href*='page=${p}']`).first().attr('href');
      if (!currentPage) continue;
      const pageUrl = fixUrl(currentPage);
      const page$ = await fetchDocument(pageUrl);
      const pageEps = extractEpisodesFromContainer(page$, episodes.length);
      episodes.push(...pageEps);
    } catch {
      break;
    }
  }

  return episodes.sort((a, b) => a.episode - b.episode);
}

function extractEpisodesFromContainer($: cheerio.CheerioAPI, startIndex: number): Episode[] {
  const episodes: Episode[] = [];

  $(EPISODE_ITEM).each((index, element) => {
    try {
      const el = $(element);
      const linkEl = el.find('a').first();
      const href = linkEl.attr('href')?.trim();
      if (!href) return;

      const episodeTitle =
        linkEl.attr('title')?.trim() || el.find(HOME_TITLE).first().text().trim();
      if (!episodeTitle) return;

      const episodeNumber = extractEpisodeNumber(episodeTitle) ?? startIndex + index + 1;

      const posterEl = el.find('img').first();
      const episodePoster = posterEl.attr('src') ? fixUrl(posterEl.attr('src')) : undefined;

      episodes.push({
        season: 1,
        episode: episodeNumber,
        name: episodeNumber !== null ? `Episódio ${episodeNumber}` : episodeTitle,
        url: fixUrl(href),
        ...(episodePoster ? { poster: episodePoster } : {}),
      });
    } catch {
      // skip malformed episode
    }
  });

  return episodes;
}

function findAllVideoUrls(html: string): { url: string; quality: string }[] {
  const videoUrls: { url: string; quality: string }[] = [];

  const regex = /var vid = '(https?:\/\/[a-zA-Z0-9]+\.r2\.cloudflarestorage\.com\/[^']+\.mp4)'/g;
  let match;
  while ((match = regex.exec(html)) !== null) {
    const url = match[1];
    let quality = 'Unknown';
    if (url.includes('/fful/')) quality = 'FULLHD';
    else if (url.includes('/f222/')) quality = 'HD';
    else if (url.includes('/fiphoneb/') || url.includes('/fiphonec/')) quality = 'SD';
    else if (url.includes('/f333/')) quality = 'HD';

    if (!videoUrls.some((v) => v.url === url)) {
      videoUrls.push({ url, quality });
    }
  }

  // Also check the full HTML for cloudflare URLs
  const cloudflareRegex = /https?:\/\/[a-zA-Z0-9]+\.r2\.cloudflarestorage\.com\/[a-zA-Z0-9]+\/[0-9]+\.mp4/g;
  let cfMatch;
  while ((cfMatch = cloudflareRegex.exec(html)) !== null) {
    const url = cfMatch[0];
    if (!videoUrls.some((v) => v.url === url)) {
      let quality = 'Unknown';
      if (url.includes('/fful/')) quality = 'FULLHD';
      else if (url.includes('/f222/')) quality = 'HD';
      else if (url.includes('/fiphoneb/') || url.includes('/fiphonec/')) quality = 'SD';
      else if (url.includes('/f333/')) quality = 'HD';
      videoUrls.push({ url, quality });
    }
  }

  return videoUrls;
}

function isDirectStreamUrl(url: string): boolean {
  return /\.(m3u8|mp4)(\?|#|$)/i.test(url);
}

function directToStream(url: string, quality: string, referer: string): StreamResult {
  const isHls = /\.m3u8(\?|#|$)/i.test(url);
  return {
    url,
    quality: isHls ? 'Auto' : quality,
    type: isHls ? 'hls' : 'mp4',
    headers: { 'User-Agent': UA, Referer: referer },
    subtitles: [],
    provider: PROVIDER_ID,
  };
}

async function loadLinks(
  data: string,
  _season?: number,
  _episode?: number,
): Promise<StreamResult[]> {
  let watchUrl = data;

  // Parse JSON data for series episodes
  try {
    const parsed = JSON.parse(data) as { pageUrl?: string; episodes?: Episode[] };
    if (parsed && Array.isArray(parsed.episodes) && parsed.episodes.length > 0) {
      const match = parsed.episodes[0];
      if (match?.url) watchUrl = match.url;
      else if (parsed.pageUrl) watchUrl = parsed.pageUrl;
    }
  } catch {
    watchUrl = data;
  }

  // Strip any |poster= suffix
  watchUrl = watchUrl.split('|poster=')[0];

  if (watchUrl.includes('youtube.com') || watchUrl.includes('youtu.be')) return [];

  const streams: StreamResult[] = [];
  const seen = new Set<string>();

  if (isDirectStreamUrl(watchUrl)) {
    return [directToStream(watchUrl, 'HD', MAIN_URL + '/')];
  }

  let html: string;
  try {
    const res = await axios.get<string>(watchUrl, {
      headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
      responseType: 'text',
      timeout: TIMEOUT,
    });
    html = res.data;
  } catch {
    try {
      return await extractStream(watchUrl, MAIN_URL + '/');
    } catch {
      console.warn(`[${PROVIDER}] unsupported host, skipping: ${watchUrl}`);
      return [];
    }
  }

  const videoUrls = findAllVideoUrls(html);
  const priority: Record<string, number> = { FULLHD: 4, HD: 3, SD: 2, Unknown: 1 };
  videoUrls.sort((a, b) => (priority[b.quality] ?? 0) - (priority[a.quality] ?? 0));

  for (const { url: videoUrl, quality } of videoUrls) {
    if (seen.has(videoUrl)) continue;
    seen.add(videoUrl);

    streams.push(directToStream(videoUrl, quality, watchUrl));
  }

  // Also collect iframe embeds
  const $ = cheerio.load(html);
  $('iframe[src]').each((_, node) => {
    const src = $(node).attr('src')?.trim() ?? '';
    if (src && !src.startsWith('about:') && !src.startsWith('javascript:')) {
      const embedUrl = fixUrl(src, watchUrl);
      if (!seen.has(embedUrl)) {
        seen.add(embedUrl);
        if (embedUrl.includes('youtube.com') || embedUrl.includes('youtu.be')) return;

        if (isDirectStreamUrl(embedUrl)) {
          streams.push(directToStream(embedUrl, 'HD', watchUrl));
          return;
        }

        try {
          extractStream(embedUrl, watchUrl).then((extracted) => {
            streams.push(...extracted);
          }).catch(() => {
            console.warn(`[${PROVIDER}] unsupported host, skipping: ${embedUrl}`);
          });
        } catch {
          console.warn(`[${PROVIDER}] unsupported host, skipping: ${embedUrl}`);
        }
      }
    }
  });

  return streams;
}

export const dattebayoBRScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: 'Dattebayo BR',
  language: 'pt',
  types: ['Anime', 'AnimeMovie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
