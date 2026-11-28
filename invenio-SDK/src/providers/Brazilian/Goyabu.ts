// Port of kotlin-source/Brazilian/Goyabu.kt (class Goyabu, display "Goyabu").
//
// Notes / deliberate deviations:
// - Kotlin mainPageOf returns genre sections; TS getMainPage(page?) fetches the
//   default genre grid and flattens all article/a[href*="/anime/"] cards.
// - Kotlin GoyabuExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: the episode/video page HTML is fetched and iframe
//   embeds or inline .m3u8/.mp4 URLs are collected, embeds routed through
//   extractStream(), UnsupportedHostError caught with console.warn + skip.
// - Kotlin extractEpisodesFromJavaScript parses a JS `allEpisodes = {...}` block;
//   ported with a regex + brace-balanced extraction.
// - Score, ShowStatus, tags have no TS equivalents in LoadResult and are dropped;
//   quality inferred from URL labels.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://goyabu.io';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'Goyabu';
const PROVIDER_ID = 'Goyabu';

const SEARCH_PATH = '/?s=';

const ALL_GENRES = [
  { path: '/generos/aventura', name: 'Aventura' },
  { path: '/generos/acao', name: 'Ação' },
  { path: '/generos/comedia', name: 'Comédia' },
  { path: '/generos/escolar', name: 'Escolar' },
  { path: '/generos/drama', name: 'Drama' },
  { path: '/generos/demonios', name: 'Demônios' },
  { path: '/generos/crime', name: 'Crime' },
  { path: '/generos/ficcao-cientifica', name: 'Ficção Científica' },
  { path: '/generos/fantasia', name: 'Fantasia' },
  { path: '/generos/esporte', name: 'Esporte' },
  { path: '/generos/harem', name: 'Harém' },
];

const TITLE_CLEANUP_PATTERNS = [
  /\s*\(dublado\)/gi,
  /\s*\(legendado\)/gi,
  /\s*\(\d{4}\)/gi,
  /\s*dublado\s*$/gi,
  /\s*legendado\s*$/gi,
  /\s*online\s*$/gi,
  /\s*assistir\s*/gi,
  /\s*anime\s*$/gi,
  /\s*-\s*todos os epis[oó]dios/gi,
  /\s*-\s*completo/gi,
  /\s*\|.*/g,
];

function fixUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url || !url.trim()) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function cleanTitle(dirtyTitle: string): string {
  let clean = dirtyTitle.trim();
  for (const pattern of TITLE_CLEANUP_PATTERNS) {
    clean = clean.replace(pattern, '');
  }
  clean = clean.replace(/\s+/g, ' ').trim();
  return clean || dirtyTitle;
}

function cleanSynopsis(dirtySynopsis: string): string {
  let clean = dirtySynopsis.trim();
  if (!clean || clean.length < 20) return 'Sinopse não disponível.';

  const phrasesToRemove = [
    /Assistir.*?Online/gi,
    /Todos os Episodios.*?Online/gi,
    /Anime.*?Completo/gi,
  ];

  for (const pattern of phrasesToRemove) {
    clean = clean.replace(new RegExp(`[^.!?]*${pattern.source}[^.!?]*([.!?]|\.\\.\\.)?`, 'gi'), '');
  }

  clean = clean.replace(/\.{3}\s*$/, '');

  const sentences = clean.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 0);
  const uniqueSentences: string[] = [];
  for (const sentence of sentences) {
    const normalized = sentence.toLowerCase().replace(/\s+/g, ' ');
    const isDuplicate = uniqueSentences.some((existing) => {
      const norm = existing.toLowerCase().replace(/\s+/g, ' ');
      return norm.includes(normalized) || normalized.includes(norm);
    });
    if (!isDuplicate) uniqueSentences.push(sentence);
  }

  clean = uniqueSentences.join('. ') + '.';
  clean = clean.replace(/,\s*\.\s*$/, '.');
  clean = clean.replace(/\.\s*\.\s*$/, '.');
  clean = clean.replace(/\s+/g, ' ').trim();

  if (clean.length < 20) return 'Sinopse não disponível.';
  if (clean.length > 10 && !clean.endsWith('.') && !clean.endsWith('!') && !clean.endsWith('?')) {
    clean += '.';
  }
  return clean;
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

function extractPosterUrl($: cheerio.CheerioAPI, root: AnyNode | string): string | undefined {
  const rootEl = $(root);
  const style = rootEl.attr('style');
  if (style && style.includes('background-image')) {
    const match = /url\(['"]?([^'"()]+)['"]?\)/.exec(style);
    if (match && match[1]) return fixUrl(match[1]);
  }
  const dataThumb = rootEl.find('[data-thumb]').first().attr('data-thumb');
  if (dataThumb) return fixUrl(dataThumb);
  const src = rootEl.find('img[src]').first().attr('src');
  if (src) return fixUrl(src);
  return undefined;
}

function toSearchResponse($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);
  const href = el.attr('href')?.trim();
  if (!href) return null;
  const isEpisodePage = /^\/\d+\/?$/.test(href);
  const isAnimePage = href.includes('/anime/');
  if (!isAnimePage || isEpisodePage) return null;

  const titleEl = el.find('.title, .hidden-text').first();
  const rawTitle = titleEl.text().trim();
  if (!rawTitle) return null;

  const cleanedTitle = cleanTitle(rawTitle);
  if (!cleanedTitle) return null;

  const posterUrl = extractPosterUrl($, node);

  return {
    name: cleanedTitle,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type: 'Anime',
    poster: posterUrl,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  const seen = new Set<string>();

  for (const genre of ALL_GENRES) {
    const url = page > 1 ? `${MAIN_URL}${genre.path}/page/${page}/` : `${MAIN_URL}${genre.path}`;
    try {
      const $ = await fetchDocument(url);
      $('article a, .boxAN a, a[href*="/anime/"]').each((_, node) => {
        const item = toSearchResponse($, node);
        if (item && !seen.has(item.url)) {
          seen.add(item.url);
          results.push(item);
        }
      });
      if (page === 1) return results; // first page of first genre is enough for default main page
    } catch {
      continue;
    }
  }

  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  if (query.length < 2) return [];
  const searchUrl = `${MAIN_URL}${SEARCH_PATH}${query.trim().replace(/ /g, '+')}`;

  try {
    const $ = await fetchDocument(searchUrl);
    const results: MediaResult[] = [];
    const seen = new Set<string>();
    $('article a, .boxAN a, a[href*="/anime/"]').each((_, node) => {
      const item = toSearchResponse($, node);
      if (item && !seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
      }
    });
    return results.slice(0, 25);
  } catch {
    return [];
  }
}

function extractArrayContent(scriptContent: string, arrayName: string): string {
  const startIndex = scriptContent.indexOf(`${arrayName} = [`);
  if (startIndex === -1) return '';
  let braceCount = 0;
  let inString = false;
  let escapeNext = false;
  let i = startIndex + arrayName.length + 3;

  while (i < scriptContent.length) {
    const char = scriptContent[i];
    if (escapeNext) {
      escapeNext = false;
    } else if (char === '\\') {
      escapeNext = true;
    } else if (char === '"') {
      inString = !inString;
    } else if (!inString && char === '[') {
      braceCount++;
    } else if (!inString && char === ']') {
      braceCount--;
      if (braceCount === 0) {
        return scriptContent.substring(startIndex + arrayName.length + 3, i);
      }
    }
    i++;
  }
  return '';
}

function extractJsonObjects(jsonArray: string): string[] {
  const objects: string[] = [];
  let depth = 0;
  let currentObject = '';
  let inString = false;
  let escapeNext = false;

  for (const char of jsonArray) {
    if (escapeNext) {
      if (depth > 0) currentObject += char;
      escapeNext = false;
    } else if (char === '\\') {
      if (depth > 0) currentObject += char;
      escapeNext = true;
    } else if (char === '"') {
      if (depth > 0) currentObject += char;
      inString = !inString;
    } else if (!inString && char === '{') {
      if (depth === 0) {
        currentObject = '{';
      } else {
        currentObject += char;
      }
      depth++;
    } else if (!inString && char === '}') {
      depth--;
      currentObject += char;
      if (depth === 0) {
        objects.push(currentObject);
      }
    } else {
      if (depth > 0) currentObject += char;
    }
  }
  return objects;
}

function extractValueFromJson(json: string, ...keys: string[]): string | null {
  for (const key of keys) {
    const pattern1 = new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`);
    const match1 = pattern1.exec(json);
    if (match1 && match1[1]) return match1[1];
    const pattern2 = new RegExp(`"${key}"\\s*:\\s*(\\d+)`);
    const match2 = pattern2.exec(json);
    if (match2 && match2[1]) return match2[1];
  }
  return null;
}

function buildEpisodeUrl(idOrPath: string, episodeNumber: number): string {
  if (/^\d+$/.test(idOrPath)) return `${MAIN_URL}/${idOrPath}`;
  if (idOrPath.startsWith('/')) return `${MAIN_URL}${idOrPath}`;
  if (idOrPath.startsWith('http')) return idOrPath;
  if (idOrPath) return fixUrl(idOrPath);
  return `${MAIN_URL}/${episodeNumber}`;
}

async function extractEpisodesFromJavaScript($: cheerio.CheerioAPI): Promise<Episode[]> {
  const episodes: Episode[] = [];
  $('script').each((_, script) => {
    const scriptContent = $(script).html() ?? '';
    if (!scriptContent.includes('allEpisodes')) return;

    const arrayContent = extractArrayContent(scriptContent, 'allEpisodes');
    if (!arrayContent) return;

    const episodeObjects = extractJsonObjects(arrayContent);
    for (let objIndex = 0; objIndex < episodeObjects.length; objIndex++) {
      const jsonObj = episodeObjects[objIndex];
      try {
        const epNumberStr = extractValueFromJson(jsonObj, 'episodio', 'episode', 'number');
        const epNumber = epNumberStr ? parseInt(epNumberStr, 10) : objIndex + 1;
        const epId = extractValueFromJson(jsonObj, 'id') ?? '';
        const epTitle = extractValueFromJson(jsonObj, 'title', 'name') ?? `Episódio ${epNumber}`;
        const epUrl = buildEpisodeUrl(epId, epNumber);

        episodes.push({
          name: epTitle,
          episode: epNumber,
          season: 1,
          url: epUrl,
        });
      } catch {
        continue;
      }
    }
  });
  return episodes.sort((a, b) => a.episode - b.episode);
}

async function extractEpisodesFallback($: cheerio.CheerioAPI, _baseUrl: string): Promise<Episode[]> {
  const episodes: Episode[] = [];
  const episodeLinks = $('a[href]').toArray().filter((el) => {
    const href = $(el).attr('href');
    return href ? /^\/\d+\/?$/.test(href) || href.includes('/episodio/') : false;
  });

  episodeLinks.forEach((link, index) => {
    try {
      const href = $(link).attr('href')?.trim();
      if (!href) return;

      let episodeNum: number;
      const regex1 = /\/(\d+)\/?$/.exec(href);
      if (regex1 && regex1[1]) {
        const n = parseInt(regex1[1], 10);
        episodeNum = Number.isNaN(n) ? index + 1 : n;
      } else {
        const regex2 = /\/episodio[-_]?(\d+)\/?$/i.exec(href);
        if (regex2 && regex2[1]) {
          const n = parseInt(regex2[1], 10);
          episodeNum = Number.isNaN(n) ? index + 1 : n;
        } else {
          episodeNum = index + 1;
        }
      }

      const fixedHref = href.startsWith('//')
        ? 'https:' + href
        : href.startsWith('/')
          ? MAIN_URL + href
          : href.startsWith('http')
            ? href
            : fixUrl(href);

      episodes.push({
        name: `Episódio ${episodeNum}`,
        season: 1,
        episode: episodeNum,
        url: fixedHref,
      });
    } catch {
      return;
    }
  });

  return episodes;
}

async function load(url: string): Promise<LoadResult> {
  let $: cheerio.CheerioAPI;
  try {
    $ = await fetchDocument(url);
  } catch {
    return {
      url,
      title: 'Erro ao carregar',
      description: 'Não foi possível carregar esta página.',
      data: url,
      type: 'Anime',
    };
  }

  const title = $('h1.text-hidden, h1').first().text().trim() || 'Sem Título';
  const cleanedTitle = cleanTitle(title);
  const poster = extractPosterUrl($, 'body');

  let synopsis = $('div.streamer-sinopse').first().text().replace(/ler mais/gi, '').trim();
  if (!synopsis) {
    synopsis = $('div.divSinopse').first().text().replace(/Sinopse:/gi, '').trim();
  }
  if (!synopsis) {
    synopsis = $('p.sinopse, .description').first().text().trim();
  }
  if (!synopsis) synopsis = 'Sinopse não disponível.';

  const cleanedSynopsis = cleanSynopsis(synopsis);

  // Year
  let year: number | undefined;
  const yearEl = $('li#year').first();
  if (yearEl.length) {
    const y = parseInt(yearEl.text().trim(), 10);
    if (!Number.isNaN(y)) year = y;
  }

  // Genres
  const genres: string[] = [];
  $('a[href*="/generos/"]').each((_, el) => {
    const g = $(el).text().trim();
    if (g.length > 1 && !genres.includes(g)) genres.push(g);
  });

  // Episodes
  let episodes = await extractEpisodesFromJavaScript($);
  if (episodes.length === 0) {
    episodes = await extractEpisodesFallback($, url);
  }
  episodes.sort((a, b) => a.episode - b.episode);

  if (episodes.length === 0) {
    episodes = [{ season: 1, episode: 1, name: 'Episódio 1', url }];
  }

  const result: LoadResult = {
    url,
    title: cleanedTitle,
    data: JSON.stringify({ pageUrl: url, episodes }),
    type: 'Anime',
    episodes,
  };
  if (poster) result.poster = poster;
  if (cleanedSynopsis) result.description = cleanedSynopsis;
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

  watchUrl = watchUrl.split('|poster=')[0];

  if (watchUrl.includes('youtube.com') || watchUrl.includes('youtu.be')) return [];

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

export const goyabuScraper: ProviderScraper = {
  id: 'Goyabu',
  name: 'Goyabu',
  language: 'pt',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
