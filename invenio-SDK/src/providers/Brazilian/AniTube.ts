// Port of kotlin-source/Brazilian/Anitube.kt (class AniTube, display "AniTube").
//
// Notes / deliberate deviations:
// - Kotlin mainPageOf returns ~37 sections (latest episodes, popular, recent,
//   plus genre tabs). The TS ProviderScraper.getMainPage(page?) takes no section
//   argument, so the default homepage is fetched and all .aniItem/.epiItem cards
//   are flattened into a single MediaResult[] (deduplicated by URL).
// - Kotlin AniTubeVideoExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: the episode/video page is fetched and any iframe
//   embeds or inline .m3u8/.mp4 URLs are collected, embed URLs are routed through
//   extractStream(), and UnsupportedHostError is caught with console.warn + skip.
// - Score, ShowStatus, tags have no TS equivalents in LoadResult and are dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://www.anitube.news';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'AniTube';
const PROVIDER_ID = 'AniTube';

const SEARCH_PATH = '/?s=';
const ANIME_CARD = '.aniItem';
const EPISODE_CARD = '.epiItem';
const TITLE_SELECTOR = '.aniItemNome, .epiItemNome';
const POSTER_SELECTOR = '.aniItemImg img, .epiItemImg img';
const EPISODE_NUMBER_SELECTOR = '.epiItemInfos .epiItemNome';

function fixUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url || !url.trim()) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function cleanTitle(dirtyTitle: string): string {
  let cleaned = dirtyTitle;
  cleaned = cleaned.replace(/\s*–\s*todos os epis[oó]dios/gi, '');
  cleaned = cleaned.replace(/\s*\(dublado\)/gi, '');
  cleaned = cleaned.replace(/\s*\(legendado\)/gi, '');
  cleaned = cleaned.replace(/\s*dublado\s*$/gi, '');
  cleaned = cleaned.replace(/\s*legendado\s*$/gi, '');
  cleaned = cleaned.replace(/\s*-\s*epis[oó]dio\s*\d+/gi, '');
  cleaned = cleaned.replace(/\s*–\s*Epis[oó]dio\s*\d+/gi, '');
  cleaned = cleaned.replace(/\s*epis[oó]dio\s*\d+/gi, '');
  cleaned = cleaned.replace(/\s*Ep\.\s*\d+/gi, '');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned || dirtyTitle;
}

function extractEpisodeNumber(title: string): number {
  const patterns = [
    /Epis[oó]dio\s*(\d+)/i,
    /Ep\.?\s*(\d+)/i,
    /E(\d+)/i,
    /\b(\d{3,})\b/,
    /\b(\d{1,2})\b/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(title);
    if (match && match[1]) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n)) return n;
    }
  }
  return 1;
}

function extractAnimeTitleFromEpisode(episodeTitle: string): string {
  let clean = episodeTitle;
  clean = clean.replace(/Epis[oó]dio\s*\d+/gi, '');
  clean = clean.replace(/Ep\.?\s*\d+/gi, '');
  clean = clean.replace(/E\d+/gi, '');
  clean = clean.replace(/–/g, '');
  clean = clean.replace(/-/g, '');
  clean = clean.replace(/\s*\(dublado\)/gi, '');
  clean = clean.replace(/\s*\(legendado\)/gi, '');
  clean = clean.replace(/\s+/g, ' ').trim();
  clean = clean.replace(/\s*\d+\s*$/g, '').trim();
  return clean || 'Anime';
}

function substringAfter(str: string, delimiter: string): string {
  const idx = str.indexOf(delimiter);
  return idx >= 0 ? str.substring(idx + delimiter.length) : str;
}

function toEpisodeSearchResponse($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);
  const linkEl = el.find('a').first();
  const href = linkEl.attr('href')?.trim();
  if (!href || !href.includes('/video/')) return null;

  const episodeTitle = el.find(EPISODE_NUMBER_SELECTOR).first().text()?.trim();
  if (!episodeTitle) return null;
  const animeName = extractAnimeTitleFromEpisode(episodeTitle);

  const posterEl = el.find(POSTER_SELECTOR).first();
  const posterSrc = posterEl.attr('src');
  const posterUrl = posterSrc ? fixUrl(posterSrc) : undefined;

  const displayName = cleanTitle(animeName);
  const urlWithPoster = posterUrl ? `${href}|poster=${posterUrl}` : href;

  return {
    name: displayName,
    url: fixUrl(urlWithPoster),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type: 'Anime',
    poster: posterUrl,
  };
}

function toAnimeSearchResponse($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);
  const href = el.attr('href')?.trim();
  if (!href) return null;

  const rawTitle = el.find(TITLE_SELECTOR).first().text()?.trim();
  if (!rawTitle) return null;

  const cleanedTitle = cleanTitle(rawTitle);
  if (!cleanedTitle) return null;

  const posterEl = el.find(POSTER_SELECTOR).first();
  const posterSrc = posterEl.attr('src');
  const posterUrl = posterSrc ? fixUrl(posterSrc) : undefined;

  const result: MediaResult = {
    name: cleanedTitle,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type: 'Anime',
  };
  if (posterUrl) result.poster = posterUrl;
  return result;
}

function isEpisodeCard($: cheerio.CheerioAPI, node: AnyNode): boolean {
  return $(node).find(EPISODE_NUMBER_SELECTOR).length > 0;
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = await fetchDocument(MAIN_URL);
  const results: MediaResult[] = [];
  const seen = new Set<string>();

  $('.epiContainer .epiItem').each((_, node) => {
    const item = toEpisodeSearchResponse($, node as AnyNode);
    if (item && !seen.has(item.url)) {
      seen.add(item.url);
      results.push(item);
    }
  });

  $('.aniContainer').each((_, container) => {
    const titleEl = $(container).find('.aniContainerTitulo').first();
    const titleText = titleEl.text().trim();
    if (
      titleText.toLowerCase().includes('animes mais vistos') ||
      titleText.toUpperCase().includes('ANIMES RECENTES')
    ) {
      $(container)
        .find('.aniItem')
        .each((_, node) => {
          const item = toAnimeSearchResponse($, node as AnyNode);
          if (item && !seen.has(item.url)) {
            seen.add(item.url);
            results.push(item);
          }
        });
    }
  });

  if (results.length === 0) {
    $('#splide01 .splide__slide, #splide02 .splide__slide').each((_, slide) => {
      const animeEl = $(slide).find('.aniItem').first();
      if (animeEl.length > 0) {
        const item = toAnimeSearchResponse($, animeEl.get(0) as AnyNode);
        if (item && !seen.has(item.url)) {
          seen.add(item.url);
          results.push(item);
        }
      }
    });
  }

  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  if (query.length < 2) return [];
  const searchUrl = `${MAIN_URL}${SEARCH_PATH}${query.replace(/ /g, '+')}`;
  const $ = await fetchDocument(searchUrl);

  const results: MediaResult[] = [];
  const seen = new Set<string>();
  $(`${ANIME_CARD}, ${EPISODE_CARD}`).each((_, node) => {
    const item = isEpisodeCard($, node as AnyNode)
      ? toEpisodeSearchResponse($, node as AnyNode)
      : toAnimeSearchResponse($, node as AnyNode);
    if (item && !seen.has(item.url)) {
      seen.add(item.url);
      results.push(item);
    }
  });

  return results;
}

function parseTitle(title: string): string {
  return title.replace(/\(\d{4}\)/g, '').trim();
}

async function load(url: string): Promise<LoadResult> {
  const parts = url.split('|poster=');
  const actualUrl = parts[0];
  const thumbPoster = parts[1] && parts[1].trim() ? fixUrl(parts[1]) : undefined;

  const $ = await fetchDocument(actualUrl);

  const rawTitle = $('h1').first().text().trim() || 'Sem Título';
  const episodeNumber = extractEpisodeNumber(rawTitle);
  const title = parseTitle(rawTitle);

  const poster = thumbPoster ?? fixUrl($('img').first().attr('src') ?? '');

  let synopsis = '';
  const sinopseEl = $('#sinopse2').first();
  if (sinopseEl.length > 0) {
    synopsis = sinopseEl.text().trim();
  }
  if (!synopsis) {
    synopsis = actualUrl.includes('/video/')
      ? `Episódio ${episodeNumber} de ${title}`
      : 'Sinopse não disponível.';
  }

  let year: number | undefined;
  $(`.boxAnimeSobre .boxAnimeSobreLinha`).each((_, el) => {
    const text = $(el).text();
    const lowerText = text.toLowerCase();
    if (lowerText.includes('gênero:')) {
      /* genres not in TS contract, skip */
    }
    if (lowerText.includes('ano:')) {
      const val = substringAfter(text, 'Ano:').trim();
      const parsed = parseInt(val, 10);
      if (!Number.isNaN(parsed)) year = parsed;
    }
    if (lowerText.includes('episódios:')) {
      substringAfter(text, 'Episódios:').trim();
    }
    if (lowerText.includes('tipo de episódio:')) {
      /* audioType not in TS contract, skip */
    }
  });

  const episodes: Episode[] = [];
  $('.pagAniListaContainer > a').each((_, el) => {
    const episodeEl = $(el);
    const episodeUrl = episodeEl.attr('href')?.trim();
    if (!episodeUrl) return;
    const episodeTitle = episodeEl.text().trim();
    if (!episodeTitle) return;
    const epNumber = extractEpisodeNumber(episodeTitle);
    const cleanEpTitle = cleanTitle(episodeTitle) || `Episódio ${epNumber}`;
    episodes.push({
      season: 1,
      episode: epNumber,
      name: cleanEpTitle,
      url: fixUrl(episodeUrl),
    });
  });

  let allEpisodes = episodes;
  if (allEpisodes.length === 0 && actualUrl.includes('/video/')) {
    allEpisodes = [
      {
        season: 1,
        episode: episodeNumber,
        name: `Episódio ${episodeNumber}`,
        url: actualUrl,
      },
    ];
  }

  allEpisodes.sort((a, b) => a.episode - b.episode);

  const result: LoadResult = {
    url: actualUrl,
    title,
    data: JSON.stringify({ pageUrl: actualUrl, episodes: allEpisodes }),
    type: 'Anime',
    episodes: allEpisodes,
  };
  if (poster) result.poster = poster;
  if (synopsis) result.description = synopsis;
  if (year) result.year = year;
  return result;
}

function isDirectStreamUrl(url: string): boolean {
  return /\.(m3u8|mp4)(\?|#|$)/i.test(url);
}

function directToStream(url: string, referer: string): StreamResult {
  const isHls = /\.m3u8(\?|#|$)/i.test(url);
  return {
    url,
    quality: isHls ? 'Auto' : 'HD',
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

  try {
    const parsed = JSON.parse(data) as { pageUrl?: string; episodes?: Episode[] };
    if (parsed && Array.isArray(parsed.episodes)) {
      const match = parsed.episodes[0];
      if (match?.url) watchUrl = match.url;
      else if (parsed.pageUrl) watchUrl = parsed.pageUrl;
    }
  } catch {
    watchUrl = data;
  }

  watchUrl = watchUrl.split('|poster=')[0];

  const streams: StreamResult[] = [];
  const seen = new Set<string>();

  if (isDirectStreamUrl(watchUrl)) {
    return [directToStream(watchUrl, MAIN_URL + '/')];
  }

  let html: string;
  try {
    const res = await axios.get<string>(watchUrl, {
      headers: { 'User-Agent': UA, Referer: MAIN_URL },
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

  const $ = cheerio.load(html);

  const embedUrls: string[] = [];
  $('iframe[src]').each((_, node) => {
    const src = $(node).attr('src')?.trim() ?? '';
    if (src && !src.startsWith('about:') && !src.startsWith('javascript:')) {
      embedUrls.push(fixUrl(src, watchUrl));
    }
  });
  const inlineMatches = html.matchAll(/https?:\/\/[^"'\s\\]+\.(?:m3u8|mp4)[^"'\s\\]*/gi);
  for (const m of inlineMatches) {
    embedUrls.push(m[0].replace(/\\u0026/g, '&').replace(/\\/g, ''));
  }

  for (const embedUrl of embedUrls) {
    if (seen.has(embedUrl)) continue;
    seen.add(embedUrl);

    if (embedUrl.includes('youtube.com') || embedUrl.includes('youtu.be')) continue;

    if (isDirectStreamUrl(embedUrl)) {
      streams.push(directToStream(embedUrl, watchUrl));
      continue;
    }

    try {
      const extracted = await extractStream(embedUrl, watchUrl);
      streams.push(...extracted);
    } catch {
      console.warn(`[${PROVIDER}] unsupported host, skipping: ${embedUrl}`);
    }
  }

  return streams;
}

export const aniTubeScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: 'AniTube',
  language: 'pt',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
