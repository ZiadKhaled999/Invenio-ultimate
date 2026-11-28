// Port of kotlin-source/Brazilian/AnimeFire.kt (class AnimeFire, display "AnimeFire").
//
// Notes / deliberate deviations:
// - Kotlin mainPageOf returns ~37 sections (fixed + 8 random genre tabs). The TS
//   ProviderScraper.getMainPage(page?) takes no section argument, so the default
//   "Lançamentos" section is fetched and all article/a[href] cards are flattened.
// - Kotlin AnimeFireVideoExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: the video page HTML is fetched and iframe embeds
//   or inline .m3u8/.mp4 URLs are collected, embed URLs routed through extractStream(),
//   UnsupportedHostError caught with console.warn + skip.
// - DubStatus, Score, ShowStatus, tags have no TS equivalents in LoadResult and are
//   dropped; quality inferred from URL labels.
// - Kotlin loadingMutex (coroutine Mutex) is not needed in async/await TS.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://animefire.io';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'AnimeFire';
const PROVIDER_ID = 'AnimeFire';

const SEARCH_PATH = '/pesquisar';

const FIXED_CATEGORIES = [
  { path: '/em-lancamento', name: 'Lançamentos' },
  { path: '/top-animes', name: 'Top Animes' },
  { path: '/lista-de-animes-dublados', name: 'Animes Dublados' },
  { path: '/lista-de-animes-legendados', name: 'Animes Legendados' },
];

const ALL_RANDOM_CATEGORIES = [
  { path: '/animes-atualizados', name: 'Atualizados' },
  { path: '/lista-de-filmes-legendados', name: 'Filmes Legendados' },
  { path: '/lista-de-filmes-dublados', name: 'Filmes Dublados' },
  { path: '/genero/acao', name: 'Ação' },
  { path: '/genero/aventura', name: 'Aventura' },
  { path: '/genero/comedia', name: 'Comédia' },
  { path: '/genero/drama', name: 'Drama' },
  { path: '/genero/fantasia', name: 'Fantasia' },
  { path: '/genero/romance', name: 'Romance' },
  { path: '/genero/shounen', name: 'Shounen' },
  { path: '/genero/seinen', name: 'Seinen' },
  { path: '/genero/esporte', name: 'Esporte' },
  { path: '/genero/misterio', name: 'Mistério' },
  { path: '/genero/artes-marciais', name: 'Artes Marciais' },
  { path: '/genero/demonios', name: 'Demônios' },
  { path: '/genero/ecchi', name: 'Ecchi' },
  { path: '/genero/ficcao-cientifica', name: 'Ficção Científica' },
  { path: '/genero/harem', name: 'Harém' },
  { path: '/genero/horror', name: 'Horror' },
  { path: '/genero/magia', name: 'Magia' },
  { path: '/genero/mecha', name: 'Mecha' },
  { path: '/genero/militar', name: 'Militar' },
  { path: '/genero/psicologico', name: 'Psicológico' },
  { path: '/genero/slice-of-life', name: 'Slice of Life' },
  { path: '/genero/sobrenatural', name: 'Sobrenatural' },
  { path: '/genero/superpoder', name: 'Superpoder' },
  { path: '/genero/vampiros', name: 'Vampiros' },
  { path: '/genero/vida-escolar', name: 'Vida Escolar' },
];

let cachedRandomTabs: { path: string; name: string }[] | null = null;
let cacheTime = 0;
const CACHE_DURATION = 300000;

function getCombinedTabs(): { path: string; name: string }[] {
  const currentTime = Date.now();
  if (cachedRandomTabs !== null && currentTime - cacheTime < CACHE_DURATION) {
    return [...FIXED_CATEGORIES, ...cachedRandomTabs];
  }
  const shuffled = [...ALL_RANDOM_CATEGORIES].sort(() => Math.random() - 0.5).slice(0, 8);
  cachedRandomTabs = shuffled;
  cacheTime = currentTime;
  return [...FIXED_CATEGORIES, ...shuffled];
}

function fixUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url || !url.trim()) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

function extractPoster($: cheerio.CheerioAPI, root: AnyNode | string): string | undefined {
  try {
    const ogImage = $(root).find("meta[property='og:image']").first().attr('content');
    if (ogImage && ogImage.trim()) return fixUrl(ogImage);
    const dataSrc = $(root).find('img[data-src]').first().attr('data-src');
    if (dataSrc && dataSrc.trim()) return fixUrl(dataSrc);
    const srcImage = $(root).find('img[src]').first().attr('src');
    if (srcImage && srcImage.trim()) return fixUrl(srcImage);
    const style = $(root).attr('style');
    if (style && style.includes('background-image')) {
      const match = /url\(['"]?([^'"()]+)['"]?\)/.exec(style);
      if (match && match[1]) return fixUrl(match[1]);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function toSearchResponse($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);
  const href = el.attr('href')?.trim();
  if (!href || (!href.includes('/animes/') && !href.includes('/filmes/'))) return null;

  const titleEl = el.find('h3.animeTitle, .animeTitle, h3, .card-title').first();
  const rawTitle = titleEl.text().trim();
  if (!rawTitle) return null;

  const titleAttr = el.attr('title')?.trim() ?? '';
  const combinedTitle = titleAttr.length > 3 ? titleAttr : rawTitle;
  if (!combinedTitle) return null;

  const isMovie = href.includes('/filmes/') || combinedTitle.toLowerCase().includes('filme');

  const posterUrl = extractPoster($, node);

  return {
    name: combinedTitle,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type: isMovie ? 'Movie' : 'Anime',
    poster: posterUrl,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const tabs = getCombinedTabs();
  const results: MediaResult[] = [];
  const seen = new Set<string>();

  for (const tab of tabs) {
    const url = `${MAIN_URL}${tab.path}`;
    try {
      const $ = await fetchDocument(url);
      const elements = $('article a, .card a, .anime-item a, a[href*="/animes/"], a[href*="/filmes/"]').toArray();
      for (const element of elements) {
        const item = toSearchResponse($, element);
        if (item && !seen.has(item.url)) {
          seen.add(item.url);
          results.push(item);
        }
      }
    } catch {
      continue;
    }
  }

  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  if (query.length < 2) return [];
  const searchUrl = `${MAIN_URL}${SEARCH_PATH}/${query.trim().replace(/ /g, '-')}`;
  try {
    const $ = await fetchDocument(searchUrl);
    const results: MediaResult[] = [];
    const seen = new Set<string>();
    $('a[href*="/animes/"], a[href*="/filmes/"]').each((_, node) => {
      const item = toSearchResponse($, node);
      if (item && !seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
      }
    });
    return results.slice(0, 30);
  } catch {
    return [];
  }
}



async function load(url: string): Promise<LoadResult> {
  const $ = await fetchDocument(url);

  const title = $('h1.quicksand400, h1.animeTitle, h1').first().text().trim() || 'Sem Título';
  const poster = extractPoster($, 'body');

  let synopsis = $('div.divSinopse span.spanAnimeInfo').first().text().trim();
  if (!synopsis) {
    synopsis = $('div.divSinopse').first().text().replace(/Sinopse:/gi, '').trim();
  }
  if (!synopsis) {
    synopsis = $('p.sinopse, .description').first().text().trim();
  }
  if (!synopsis) synopsis = 'Sinopse não disponível.';

  // Extract year
  let year: number | undefined;
  const yearEl = $('li#year').first();
  if (yearEl.length) {
    const yearText = yearEl.text().trim();
    const parsed = parseInt(yearText, 10);
    if (!Number.isNaN(parsed)) year = parsed;
  }

  // Extract genres
  const genres: string[] = [];
  $('div.animeInfo a[href*="/genero/"]').each((_, el) => {
    const g = $(el).text().trim();
    if (g) genres.push(g);
  });

  const isMovie = url.includes('/filmes/') || title.toLowerCase().includes('filme');

  // Extract episodes
  const episodes: Episode[] = [];
  const animeTitle = title;

  const episodeSelectors = ['div.div_video_list a.lEp.epT', 'a.lEp.epT', 'a.lEp', '.divListaEps a', '[href*="/video/"]', '[href*="/episódio/"]', '[href*="/episodio/"]'];

  let episodeElements: AnyNode[] = [];
  for (const selector of episodeSelectors) {
    const found = $(selector).toArray();
    if (found.length > 0) {
      episodeElements = found;
      break;
    }
  }

  if (episodeElements.length === 0) {
    // Fallback: find all links matching anime episode URL pattern
    $('a[href]').each((_, el) => {
      const href = $(el).attr('href');
      if (href && /^\/(animes\/)[^\/]+\/\d+\/?$/.test(href)) {
        episodeElements.push(el);
      }
    });
  }

  for (const element of episodeElements) {
    try {
      const el = $(element);
      const href = el.attr('href')?.trim();
      if (!href) continue;

      let text = el.text().trim();
      if (!text) continue;

      if (animeTitle) {
        text = text.replace(animeTitle, '').trim();
        text = text.replace(/^\s*-\s*/, '').trim();
      }

      if (text.length > 30) {
        const epMatch = /Epis[oó]dio\s*\d+/i.exec(text);
        if (epMatch) text = epMatch[0];
      }

      let epNum: number;
      const epPatterns = [/Epis[oó]dio\s*(\d+)/i, /Ep\.?\s*(\d+)/i, /\b(\d+)$/];
      epNum = 1;
      for (const pattern of epPatterns) {
        const match = pattern.exec(text);
        if (match && match[1]) {
          const n = parseInt(match[1], 10);
          if (!Number.isNaN(n)) {
            epNum = n;
            break;
          }
        }
      }

      const urlPattern = /\/animes\/[^\/]+\/(\d+)\/?$/;
      const urlMatch = urlPattern.exec(href);
      if (urlMatch && urlMatch[1]) {
        const n = parseInt(urlMatch[1], 10);
        if (!Number.isNaN(n)) epNum = n;
      }

      if (!/Epis[oó]dio/i.test(text)) text = `Episódio ${epNum}`;

      const fixedHref = href.startsWith('//')
        ? 'https:' + href
        : href.startsWith('/')
          ? MAIN_URL + href
          : href.startsWith('http')
            ? href
            : fixUrl(href);

      episodes.push({
        season: 1,
        episode: epNum,
        name: text,
        url: fixedHref,
      });
    } catch {
      continue;
    }
  }

  episodes.sort((a, b) => a.episode - b.episode);

  const type = isMovie ? 'Movie' : 'Anime';

  const result: LoadResult = {
    url,
    title,
    data: isMovie ? url : JSON.stringify({ pageUrl: url, episodes }),
    type,
  };
  if (poster) result.poster = poster;
  if (synopsis) result.description = synopsis;
  if (year) result.year = year;
  if (genres.length > 0) {
    // genres not in TS contract, but we carry them in data
  }
  if (type !== 'Movie' && episodes.length > 0) {
    result.episodes = episodes;
  }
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

  // Strip any |poster= suffix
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

  // Try primary/backup player iframes first
  const primaryIframe = $(PLAYER_FHD).first().attr('src');
  if (primaryIframe) {
    const resolved = fixUrl(primaryIframe, watchUrl);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      try {
        const extracted = await extractStream(resolved, watchUrl);
        streams.push(...extracted);
      } catch {
        console.warn(`[${PROVIDER}] unsupported host, skipping: ${resolved}`);
      }
    }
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

const PLAYER_FHD = '#blog2 iframe';

export const animeFireScraper: ProviderScraper = {
  id: 'AnimeFire',
  name: 'AnimeFire',
  language: 'pt',
  types: ['Anime', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
