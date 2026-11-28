// Port of kotlin-source/Brazilian/Doramogo.kt (class Doramogo).
//
// Notes / deliberate deviations:
// - Uses TMDB API for enrichment (searchOnTMDB, dorama scoring, season/episode
//   lookups). Requires API credentials baked into the Android BuildConfig
//   (TMDB_API_KEY / TMDB_ACCESS_TOKEN), unavailable outside the APK. Ported
//   around: title/poster/plot metadata comes straight from the site HTML.
// - Kotlin DoramogoExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: the page HTML is fetched and proxy URLs are
//   extracted from JS scripts, then m3u8 stream URLs are constructed and
//   collected. If the proxy-based approach fails, iframe embeds or inline
//   .m3u8 URLs are collected as fallback, routed through extractStream().
// - Score, ShowStatus, tags, actors, trailers, recommendations have no TS
//   equivalents in LoadResult and are dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://www.doramogo.net';
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Mobile Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'Doramogo';
const PROVIDER_ID = 'Doramogo';

interface DoramogoProxyUrls {
  primaryUrl: string;
  fallbackUrl: string;
}

interface EpisodeUrlData {
  tmdbId: number | null;
  season: number;
  episode: number;
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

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
  cleaned = cleaned.replace(/\s*\(Legendado\)/gi, '');
  cleaned = cleaned.replace(/\s*\(Dublado\)/gi, '');
  cleaned = cleaned.replace(/\s*-\s*(Dublado|Legendado|Online|e| Dublado e Legendado).*/gi, '');
  cleaned = cleaned.replace(/\s*\(.*?\)/g, '');
  cleaned = cleaned.replace(/\(\d{4}\)/g, '');
  cleaned = cleaned.trim();
  return cleaned;
}

function extractEpisodeNumberFromTitle(title: string): number | null {
  const patterns = [
    /EP\s*(\d+)/i,
    /Epis[oó]dio\s*(\d+)/i,
    /Episode\s*(\d+)/i,
    /Ep\.?\s*(\d+)/i,
    /-\s*(\d+)(?:\s*DUB|\s*LEG)?$/i,
    /\((\d+)\)/,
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

function extractYearFromUrlString(url: string): number | null {
  const pattern = /\/(?:series|filmes)\/[^\/]+-(\d{4})\//;
  const match = pattern.exec(url);
  return match && match[1] ? parseInt(match[1], 10) : null;
}

function extractSeasonNumberFromUrlString(url: string): number | null {
  const pattern = /temporada[_-](\d+)/i;
  const match = pattern.exec(url);
  return match && match[1] ? parseInt(match[1], 10) : null;
}

function extractSeasonNum(url: string): number | null {
  const pattern = /\/temporada-(\d+)/;
  const match = pattern.exec(url);
  return match && match[1] ? parseInt(match[1], 10) : null;
}

function extractEpisodeNum(url: string): number | null {
  const pattern = /\/episodio-(\d+)/;
  const match = pattern.exec(url);
  return match && match[1] ? parseInt(match[1], 10) : null;
}

function extractEpisodeNumberFromEpisodeItem(el: cheerio.Cheerio<any>): number {
  const episodeNumberSpan = el.find('.dorama-one-episode-number').first();
  if (episodeNumberSpan.length > 0) {
    const spanText = episodeNumberSpan.text();
    const match = /EP\s*(\d+)/i.exec(spanText);
    if (match && match[1]) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n)) return n;
    }
  }

  const episodeTitle = el.find('.episode-title').first().text() || '';
  const episodePatterns = [
    /Epis[oó]dio\s*(\d+)/i,
    /Episode\s*(\d+)/i,
  ];
  for (const pattern of episodePatterns) {
    const match = pattern.exec(episodeTitle);
    if (match) {
      const n1 = match[1] ? parseInt(match[1], 10) : null;
      const n2 = match[2] ? parseInt(match[2], 10) : null;
      if (n1 && !Number.isNaN(n1)) return n1;
      if (n2 && !Number.isNaN(n2)) return n2;
    }
  }
  return 1;
}

function extractSeasonNumber(seasonTitle: string): number {
  const pattern = /(\d+)°\s*Temporada|Temporada\s*(\d+)/i;
  const match = pattern.exec(seasonTitle);
  if (match) {
    if (match[1]) {
      const n = parseInt(match[1], 10);
      if (!Number.isNaN(n)) return n;
    }
    if (match[2]) {
      const n = parseInt(match[2], 10);
      if (!Number.isNaN(n)) return n;
    }
  }
  return 1;
}

function extractM3u8UrlsFromJS(html: string): string[] {
  const urls: string[] = [];

  const patterns = [
    /(?:['"])(https?:\/\/[^'"\\]+\.m3u8[^'"\\]*)['"]/g,
    /(?:['"])(https?:\/\/proxy-[^'"\\]+\.m3u8[^'"\\]*)['"]/g,
    /PRIMARY_URL\s*=\s*['"]([^'"]+)['"]/g,
    /FALLBACK_URL\s*=\s*['"]([^'"]+)['"]/g,
    /url\s*=\s*['"]([^'"]+)['"]/g,
    /file\s*:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/g,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(html)) !== null) {
      const url = match[1];
      if (url && (url.includes('.m3u8') || url.includes('http') || url.includes('//'))) {
        const fullUrl = url.startsWith('//') ? 'https:' + url : url;
        if (!urls.includes(fullUrl)) {
          urls.push(fullUrl);
        }
      }
    }
  }

  return urls;
}

async function extractProxyUrlsFromPage(html: string): Promise<DoramogoProxyUrls> {
  let primaryUrl = '';
  let fallbackUrl = '';

  const primaryPattern = /const\s+PRIMARY_URL\s*=\s*["']([^"']+)["']/g;
  let match;
  while ((match = primaryPattern.exec(html)) !== null) {
    primaryUrl = match[1];
  }

  const fallbackPattern = /const\s+FALLBACK_URL\s*=\s*["']([^"']+)["']/g;
  while ((match = fallbackPattern.exec(html)) !== null) {
    fallbackUrl = match[1];
  }

  // Also check urlConfig pattern
  const urlConfigPattern = /urlConfig\s*=\s*\{[^}]+\}/g;
  let urlConfigMatch;
  while ((urlConfigMatch = urlConfigPattern.exec(html)) !== null) {
    const configContent = urlConfigMatch[0];
    const basePattern = /"base"\s*:\s*"([^"]+)"/;
    const baseMatch = basePattern.exec(configContent);
    if (baseMatch && baseMatch[1]) {
      if (!primaryUrl) primaryUrl = baseMatch[1];
      fallbackUrl = baseMatch[1];
    }
  }

  if (!primaryUrl) {
    primaryUrl = 'https://proxy-us-east1-outbound-series.doaswin.shop';
  }
  if (!fallbackUrl) {
    fallbackUrl = 'https://proxy-us-east1-forks-doramas.doaswin.shop';
  }

  return {
    primaryUrl: primaryUrl.replace(/\/$/, ''),
    fallbackUrl: fallbackUrl.replace(/\/$/, ''),
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const tabs: { path: string; name: string }[] = [
    { path: '/episodios', name: 'Episódios Recentes' },
    { path: '/dorama?slug=&status=&ano=&classificacao_idade=&idioma=DUB', name: 'Doramas Dublados' },
    { path: '/dorama?slug=&status=&ano=&classificacao_idade=&idioma=LEG', name: 'Doramas Legendados' },
    { path: '/genero/dorama-acao', name: 'Ação' },
    { path: '/genero/dorama-aventura', name: 'Aventura' },
    { path: '/genero/dorama-comedia', name: 'Comédia' },
    { path: '/genero/dorama-crime', name: 'Crime' },
    { path: '/genero/dorama-drama', name: 'Drama' },
    { path: '/genero/dorama-familia', name: 'Família' },
    { path: '/genero/dorama-fantasia', name: 'Fantasia' },
    { path: '/genero/dorama-ficcao-cientifica', name: 'Ficção Científica' },
    { path: '/genero/dorama-misterio', name: 'Mistério' },
    { path: '/genero/dorama-reality', name: 'Reality Shows' },
    { path: '/genero/dorama-sci-fi', name: 'Sci-Fi' },
    { path: '/filmes', name: 'Filmes' },
  ];

  const results: MediaResult[] = [];
  const seen = new Set<string>();

  for (const tab of tabs) {
    const url = `${MAIN_URL}${tab.path}`;
    try {
      const $ = await fetchDocument(url);
      const isEpisodePage = tab.path.includes('/episodios') || tab.name.includes('Episódios');

      if (isEpisodePage) {
        $('.episode-card').each((_, card) => {
          const item = toEpisodeSearchResponse($, card as AnyNode);
          if (item && !seen.has(item.url)) {
            seen.add(item.url);
            results.push(item);
          }
        });
      } else {
        $('.episode-card').each((_, card) => {
          const item = toCardSearchResponse($, card as AnyNode);
          if (item && !seen.has(item.url)) {
            seen.add(item.url);
            results.push(item);
          }
        });
      }
    } catch {
      continue;
    }
  }

  return results;
}

function toEpisodeSearchResponse($: cheerio.CheerioAPI, card: AnyNode): MediaResult | null {
  const el = $(card);
  const aTag = el.find('a').first();
  const href = aTag.attr('href')?.trim();
  if (!href) return null;

  const titleElement = el.find('h3 a').first();
  const doramaName = titleElement.text().trim() || aTag.text().trim();
  if (!doramaName) return null;

  const episodeTextElement =
    el.find('p#font-size-episodios-mobile').first();
  const episodeText = episodeTextElement.length > 0
    ? episodeTextElement.text().trim()
    : el.find('p.text-xs.text-gray-600').first().text().trim() ||
      el.find('p:contains("Episódio")').first().text().trim() ||
      'Episódio 01';

  const episodeNumber = extractEpisodeNumberFromTitle(episodeText) ?? 1;

  const imgEl = el.find('img').first();
  let posterUrl: string | undefined;
  if (imgEl.length > 0) {
    const src = imgEl.attr('src') || imgEl.attr('data-src');
    if (src) posterUrl = fixUrl(src);
  }

  const isDub =
    href.includes('/dub/') ||
    href.includes('idioma=DUB') ||
    doramaName.includes('Dublado');
  const isLeg =
    href.includes('/leg/') ||
    href.includes('idioma=LEG') ||
    doramaName.includes('Legendado');
  const audioType = isDub ? 'DUB' : isLeg ? 'LEG' : '';

  const finalTitle = audioType
    ? `${doramaName} - EP ${episodeNumber} ${audioType}`
    : `${doramaName} - EP ${episodeNumber}`;

  return {
    name: finalTitle,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type: 'TvSeries',
    ...(posterUrl ? { poster: posterUrl } : {}),
  };
}

function toCardSearchResponse($: cheerio.CheerioAPI, card: AnyNode): MediaResult | null {
  const el = $(card);
  const aTag = el.find('a').first();
  const href = aTag.attr('href')?.trim();
  if (!href || href === '#') return null;

  let title = el.find('h3').first().text().trim();
  if (!title) title = el.find('.text-white.font-bold').first().text().trim();
  if (!title) title = el.find('img').first().attr('alt')?.trim() ?? '';
  if (!title) return null;

  const imgEl = el.find('img').first();
  let poster: string | undefined;
  if (imgEl.length > 0) {
    const src = imgEl.attr('src') || imgEl.attr('data-src');
    if (src) poster = fixUrl(src);
  }

  const yearMatch = /\((\d{4})\)/.exec(title);
  let year: number | undefined;
  if (yearMatch) {
    year = parseInt(yearMatch[1], 10);
    title = title.replace(/\(\d{4}\)/g, '').trim();
  }

  const isMovie = href.includes('/filmes/') || title.toLowerCase().includes('filme');
  const type = isMovie ? 'Movie' : 'TvSeries';

  return {
    name: title,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type,
    ...(poster ? { poster } : {}),
    ...(year ? { year } : {}),
  };
}

function toSearchResult($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);

  const linkElement =
    el.find("a[href^='/series/'], a[href^='/filmes/']").first();
  const aTag = linkElement.length > 0 ? linkElement : (el.find('a').first().length > 0 ? el.find('a').first() : el);
  const href = aTag.attr('href')?.trim();
  if (!href || href === '#') return null;

  const imgElement = el.find('img').first();

  let poster: string | undefined;
  if (imgElement.length > 0) {
    const src = imgElement.attr('src') || imgElement.attr('data-src');
    if (src) poster = fixUrl(src);
  }

  let title =
    imgElement.attr('alt')?.trim() ||
    el.find('.rec-title').first().text().trim() ||
    aTag.attr('title')?.trim();
  if (!title) return null;

  const yearMatch = /\((\d{4})\)/.exec(title);
  let year: number | undefined;
  if (yearMatch) {
    year = parseInt(yearMatch[1], 10);
    title = title.replace(/\(\d{4}\)/g, '').trim();
  }

  const isAnime = href.includes('/anime/') || title.includes('(Anime)');
  const isSerie =
    href.includes('/series/') ||
    href.includes('/filmes/') === false;
  const isMovie = href.includes('/filmes/') || (!isSerie && !isAnime);

  let type: string;
  if (isMovie) type = 'Movie';
  else type = 'TvSeries';

  return {
    name: title,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type,
    ...(poster ? { poster } : {}),
    ...(year ? { year } : {}),
  };
}

async function search(query: string): Promise<MediaResult[]> {
  if (query.length < 2) return [];

  const encodedQuery = encodeURIComponent(query);
  const searchUrl = `${MAIN_URL}/search/?q=${encodedQuery}`;

  const allResults: MediaResult[] = [];
  const seen = new Set<string>();
  let currentPage = 1;
  const maxPages = 3;
  let hasMorePages = true;

  try {
    while (hasMorePages && currentPage <= maxPages) {
      const pageUrl = currentPage === 1 ? searchUrl : `${searchUrl}/pagina/${currentPage}`;

      try {
        const $ = await fetchDocument(pageUrl);
        $('.doramogo-search-result-card').each((_, card) => {
          try {
            const item = toSearchResult($, card as AnyNode);
            if (item && !seen.has(item.url)) {
              seen.add(item.url);
              allResults.push(item);
            }
          } catch {
            // ignore individual card errors
          }
        });

        // Check if there's a next page
        try {
          const nextPageUrl = `${searchUrl}/pagina/${currentPage + 1}`;
          const nextRes = await axios.get(nextPageUrl, {
            headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
            timeout: TIMEOUT,
            responseType: 'text',
            maxRedirects: 0,
            validateStatus: (status) => status >= 200 && status < 400,
          });
          const nextDoc = cheerio.load(nextRes.data);
          const nextResults = nextDoc('.doramogo-search-result-card');
          hasMorePages = nextResults.length > 0;
        } catch {
          hasMorePages = false;
        }

        currentPage++;
      } catch {
        hasMorePages = false;
      }
    }
  } catch {
    // return whatever we have
  }

  return allResults;
}

async function load(url: string): Promise<LoadResult> {
  try {
    const $ = await fetchDocument(url);

    const fullTitle =
      $('h1').first().text().trim() ||
      $('meta[property="og:title"]').first().attr('content')?.trim() ||
      '';
    if (!fullTitle) {
      return {
        url,
        title: 'Sem Título',
        data: url,
        type: 'Movie',
        description: 'Não foi possível carregar esta página.',
      };
    }

    let title = cleanTitle(fullTitle);

    const episodeNumberFromTitle = extractEpisodeNumberFromTitle(fullTitle);
    const isEpisodePage =
      episodeNumberFromTitle !== null &&
      (url.includes('/episodio-') || url.includes('/ep-') || url.includes('/temporada-'));

    if (isEpisodePage) {
      title = title.replace(/\s*-\s*Epis[oó]dio\s*\d+.*$/gi, '').trim();
    }

    const description =
      $('#sinopse-text').first().text().trim() ||
      $('#synopsis p').first().text().trim() ||
      $('.synopsis-text').first().text().trim() ||
      $('meta[property="og:description"]').first().attr('content')?.trim() ||
      '';

    const isMovie = url.includes('/filmes/');

    const poster = extractPoster($);

    const infoMap = extractInfoMap($);
    const year =
      (infoMap.get('ano') ? parseInt(infoMap.get('ano') ?? '', 10) : undefined) ||
      extractYearFromUrlString(url) ||
      (fullTitle.match(/\b(19\d{2}|20\d{2})\b/)?.[0]
        ? parseInt(fullTitle.match(/\b(19\d{2}|20\d{2})\b/)?.[0] ?? '0', 10)
        : undefined) ||
      undefined;

    const duration = infoMap.get('duração')
      ? parseDuration(infoMap.get('duração') ?? '') ?? undefined
      : undefined;

    const genres = extractGenres($);

    const type = isMovie ? 'Movie' : 'TvSeries';

    // Extract episodes
    const episodes = await extractEpisodes($, url);

    const result: LoadResult = {
      url,
      title,
      data: isMovie ? url : JSON.stringify({ pageUrl: url, episodes }),
      type,
      ...(description ? { description } : {}),
      ...(poster ? { poster } : {}),
      ...(year ? { year } : {}),
      ...(duration ? { year } : {}),
    };

    if (type !== 'Movie' && episodes.length > 0) {
      result.episodes = episodes;
    }

    if (genres.length > 0) {
      // Genres not in TS contract, carry in data
    }

    return result;
  } catch {
    return {
      url,
      title: 'Sem Título',
      data: url,
      type: 'Movie',
      description: 'Não foi possível carregar esta página.',
    };
  }
}

function extractPoster($: cheerio.CheerioAPI): string | undefined {
  const ogImage = $('meta[property="og:image"]').first().attr('content');
  if (ogImage?.trim()) return fixUrl(ogImage);

  const imgSrc = $('#w-55').first().attr('src');
  if (imgSrc?.trim()) return fixUrl(imgSrc);

  return undefined;
}

function extractInfoMap($: cheerio.CheerioAPI): Map<string, string> {
  const infoMap = new Map<string, string>();

  const detailText = $('.detail p.text-white').first().text().trim();
  if (detailText) {
    const yearMatch = /\s*\/\s*(\d{4})\s*\//.exec(detailText);
    if (yearMatch && yearMatch[1]) {
      infoMap.set('ano', yearMatch[1]);
    }

    const epMatch = /(\d+)\s*Episódios?/i.exec(detailText);
    if (epMatch && epMatch[1]) {
      infoMap.set('episódios', epMatch[1]);
    }
  }

  $('.casts div').each((_, div) => {
    const text = $(div).text();
    if (text.includes(':')) {
      const parts = text.split(':', 2);
      if (parts.length === 2) {
        const key = parts[0].trim().toLowerCase().replace(/^b/, '').replace(/:$/, '');
        const value = parts[1].trim();

        let normalizedKey = key;
        if (key === 'estúdio' || key === 'estudio') normalizedKey = 'estúdio';
        else if (key === 'áudio' || key === 'audio') normalizedKey = 'áudio';
        else if (key === 'duração' || key === 'duracao' || key === 'duration') normalizedKey = 'duração';

        infoMap.set(normalizedKey, value);
      }
    }
  });

  return infoMap;
}

function extractGenres($: cheerio.CheerioAPI): string[] {
  return $('.gens a, .chip, .genre, .tags')
    .toArray()
    .map((el) => $(el).text().trim())
    .filter((g) => g.length > 0);
}

async function extractEpisodes($: cheerio.CheerioAPI, url: string): Promise<Episode[]> {
  const episodes: Episode[] = [];

  $('.dorama-one-season-block').each((_, seasonBlock) => {
    const seasonTitleEl = $(seasonBlock).find('.dorama-one-season-title').first();
    const seasonTitle = seasonTitleEl.text().trim() || '1° Temporada';
    const seasonNumber = extractSeasonNumber(seasonTitle);

    $(seasonBlock).find('.dorama-one-episode-item').each((_, episodeItem) => {
      const href = $(episodeItem).attr('href');
      if (!href) return;

      const episodeUrl = href.startsWith('http') ? href : fixUrl(href);
      const episodeTitle =
        $(episodeItem).find('.episode-title').first().text().trim() || 'Episódio';

      const episodeNumber = extractEpisodeNumberFromEpisodeItem($(episodeItem));

      episodes.push({
        season: seasonNumber,
        episode: episodeNumber,
        name: episodeTitle,
        url: episodeUrl,
      });
    });
  });

  if (episodes.length === 0) {
    $('.dorama-one-episode-item').each((_, episodeItem) => {
      const href = $(episodeItem).attr('href');
      if (!href) return;

      const episodeUrl = href.startsWith('http') ? href : fixUrl(href);
      const episodeTitle =
        $(episodeItem).find('.episode-title').first().text().trim() || 'Episódio';

      const episodeNumber = extractEpisodeNumberFromEpisodeItem($(episodeItem));
      const seasonNumber = extractSeasonNumberFromUrlString(episodeUrl) ?? 1;

      episodes.push({
        season: seasonNumber,
        episode: episodeNumber,
        name: episodeTitle,
        url: episodeUrl,
      });
    });
  }

  if (episodes.length === 0) {
    const episodeNum = extractEpisodeNumberFromTitle(url) ?? extractEpisodeNum(url) ?? 1;
    const seasonNum = extractSeasonNum(url) ?? 1;

    let description = '';
    const descEl = $('#sinopse-text').first();
    if (descEl.length > 0) description = descEl.text().trim();

    episodes.push({
      season: seasonNum,
      episode: episodeNum,
      name: `Episódio ${episodeNum}`,
      url,
      ...(description ? { description } : {}),
    });
  }

  return episodes.sort((a, b) => (a.season - b.season) * 1000 + (a.episode - b.episode));
}

function parseDuration(durationStr: string | undefined): number | null {
  if (!durationStr || !durationStr.trim()) return null;
  const str = durationStr.toLowerCase().trim();
  const hoursMatch = /(\d+)\s*h/.exec(str);
  const minutesMatch = /(\d+)\s*m(?:in)?/.exec(str);

  const hours = hoursMatch && hoursMatch[1] ? parseInt(hoursMatch[1], 10) : 0;
  const minutes = minutesMatch && minutesMatch[1] ? parseInt(minutesMatch[1], 10) : 0;

  if (hours > 0 || minutes > 0) {
    return hours * 60 + minutes;
  }

  const justMinutes = /(\d+)\s*m(?:in)?/.exec(str);
  return justMinutes && justMinutes[1] ? parseInt(justMinutes[1], 10) : null;
}

function extractEpisodeUrlData(data: string): EpisodeUrlData {
  const parts = data.split('|');
  if (parts.length === 3) {
    const tmdbId = parseInt(parts[0], 10);
    const season = parseInt(parts[1], 10);
    const episode = parseInt(parts[2], 10);
    if (!Number.isNaN(tmdbId) && !Number.isNaN(season) && !Number.isNaN(episode)) {
      return { tmdbId, season, episode };
    }
  }
  return { tmdbId: null, season: 1, episode: 1 };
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
  try {
    const epData = extractEpisodeUrlData(data);
    const isFilme = data.includes('/filmes/');

    let html: string;
    try {
      const res = await axios.get<string>(data, {
        headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
        responseType: 'text',
        timeout: TIMEOUT,
      });
      html = res.data;
    } catch {
      console.warn(`[${PROVIDER}] failed to fetch: ${data}`);
      return [];
    }

    const streams: StreamResult[] = [];
    const seen = new Set<string>();

    const proxyUrls = await extractProxyUrlsFromPage(html);
    const primaryProxy = proxyUrls.primaryUrl;
    const fallbackProxy = proxyUrls.fallbackUrl;

    let streamUrl: string;
    if (isFilme) {
      const slug = extractSlugFromUrl(data);
      const pt = slug.charAt(0).toUpperCase();
      streamUrl = `${primaryProxy}/${pt}/${slug}/stream/stream.m3u8?nocache=${Date.now()}`;
    } else {
      const slug = extractSlugFromUrl(data);
      const pt = slug.charAt(0).toUpperCase();
      const tempNum = (epData.season ?? 1).toString().padStart(2, '0');
      const epNum = (epData.episode ?? 1).toString().padStart(2, '0');
      streamUrl = `${primaryProxy}/${pt}/${slug}/${tempNum}-temporada/${epNum}/stream.m3u8?nocache=${Date.now()}`;
    }

    // Try to fetch the stream URL to verify it works
    try {
      const streamRes = await axios.get(streamUrl, {
        headers: {
          'User-Agent': UA,
          Referer: MAIN_URL + '/',
          Origin: MAIN_URL,
        },
        responseType: 'text',
        timeout: TIMEOUT,
        maxRedirects: 5,
      });

      if (streamRes.status >= 200 && streamRes.status < 300) {
        streams.push({
          url: streamUrl,
          quality: 'HD',
          type: 'hls',
          headers: {
            'User-Agent': UA,
            Referer: MAIN_URL + '/',
            Origin: MAIN_URL,
          },
          subtitles: [],
          provider: PROVIDER_ID,
        });
      }

      // Also check for m3u8 URLs in the response content
      const m3u8Urls = extractM3u8UrlsFromJS(streamRes.data);
      for (const m3u8Url of m3u8Urls) {
        if (!seen.has(m3u8Url)) {
          seen.add(m3u8Url);
          streams.push(directToStream(m3u8Url, watchUrlFromData(data)));
        }
      }
    } catch {
      // Try fallback proxy
      const fallbackStreamUrl = streamUrl.replace(primaryProxy, fallbackProxy);
      try {
        const fallbackRes = await axios.get(fallbackStreamUrl, {
          headers: {
            'User-Agent': UA,
            Referer: MAIN_URL + '/',
            Origin: MAIN_URL,
          },
          responseType: 'text',
          timeout: TIMEOUT,
        });

        if (fallbackRes.status >= 200 && fallbackRes.status < 300) {
          streams.push({
            url: fallbackStreamUrl,
            quality: 'HD',
            type: 'hls',
            headers: {
              'User-Agent': UA,
              Referer: MAIN_URL + '/',
              Origin: MAIN_URL,
            },
            subtitles: [],
            provider: PROVIDER_ID,
          });
        }
      } catch {
        // fallback also failed
      }
    }

    // If no proxy streams found, try extracting m3u8 from the page JS
    if (streams.length === 0) {
      const m3u8Urls = extractM3u8UrlsFromJS(html);
      for (const m3u8Url of m3u8Urls) {
        if (!seen.has(m3u8Url)) {
          seen.add(m3u8Url);
          streams.push(directToStream(m3u8Url, data));
        }
      }
    }

    // Also collect iframe embeds as fallback
    const $ = cheerio.load(html);
    $('iframe[src]').each((_, node) => {
      const src = $(node).attr('src')?.trim() ?? '';
      if (src && !src.startsWith('about:') && !src.startsWith('javascript:')) {
        const embedUrl = src.startsWith('http') ? src : fixUrl(src);
        if (!seen.has(embedUrl)) {
          seen.add(embedUrl);
          if (embedUrl.includes('youtube.com') || embedUrl.includes('youtu.be')) return;

          if (isDirectStreamUrl(embedUrl)) {
            streams.push(directToStream(embedUrl, data));
            return;
          }

          try {
            extractStream(embedUrl, data).then((extracted) => {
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
  } catch {
    console.warn(`[${PROVIDER}] error in loadLinks: ${data}`);
    return [];
  }
}

function extractSlugFromUrl(url: string): string {
  const parts = url.split('/');
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === 'series' || parts[i] === 'filmes') {
      return parts[i + 1] || 'unknown';
    }
  }
  return 'unknown';
}

function watchUrlFromData(data: string): string {
  try {
    const parsed = JSON.parse(data) as { pageUrl?: string };
    return parsed.pageUrl || data;
  } catch {
    return data;
  }
}

export const doramogoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: 'Doramogo',
  language: 'pt',
  types: ['TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
