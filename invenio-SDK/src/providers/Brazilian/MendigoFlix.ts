// Port of kotlin-source/Brazilian/MendigoFlix.kt (class MendigoFlix).
//
// Notes / deliberate deviations:
// - Uses TMDB API for enrichment (searchMovieOnTMDB / searchSeriesOnTMDB / per-
//   episode lookups). Requires API credentials baked into the Android BuildConfig
//   (TMDB_API_KEY / TMDB_ACCESS_TOKEN), unavailable outside the APK. Ported around:
//   title/poster/plot metadata comes straight from the site HTML.
// - Kotlin MendigoFlixExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: the video page HTML is fetched and iframe embeds
//   or inline .m3u8/.mp4 URLs are collected, embeds routed through extractStream(),
//   UnsupportedHostError caught with console.warn + skip.
// - DubStatus, Score, ShowStatus, tags, actors, trailers, recommendations have no
//   TS equivalents in LoadResult and are dropped; only cleaned title and metadata
//   carried.
// - Kotlin loadingMutex (coroutine Mutex) not needed in async/await TS.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://mendigoflix.lol';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'MendigoFlix';
const PROVIDER_ID = 'MendigoFlix';

const SEARCH_PATH = '/buscar';

const FIXED_CATEGORIES = [
  { path: '/lancamentos', name: 'Lançamentos' },
  { path: '/filmes', name: 'Últimos Filmes' },
  { path: '/series', name: 'Últimas Séries' },
  { path: '/animes', name: 'Últimos Animes' },
] as const;

const ALL_RANDOM_CATEGORIES = [
  { path: '/categoria/acao?ft=all', name: 'Ação' },
  { path: '/categoria/animacao?ft=all', name: 'Animação' },
  { path: '/categoria/aventura?ft=all', name: 'Aventura' },
  { path: '/categoria/comedia?ft=all', name: 'Comédia' },
  { path: '/categoria/drama?ft=all', name: 'Drama' },
  { path: '/categoria/fantasia?ft=all', name: 'Fantasia' },
  { path: '/categoria/ficcao-cientifica?ft=all', name: 'Ficção Científica' },
  { path: '/categoria/romance?ft=all', name: 'Romance' },
  { path: '/categoria/suspense?ft=all', name: 'Suspense' },
  { path: '/categoria/terror?ft=all', name: 'Terror' },
  { path: '/categoria/crime?ft=all', name: 'Crime' },
  { path: '/categoria/misterio?ft=all', name: 'Mistério' },
  { path: '/categoria/documentario?ft=all', name: 'Documentário' },
  { path: '/categoria/familia?ft=all', name: 'Família' },
  { path: '/categoria/faroeste?ft=all', name: 'Faroeste' },
  { path: '/categoria/guerra?ft=all', name: 'Guerra' },
  { path: '/categoria/historia?ft=all', name: 'História' },
  { path: '/categoria/musica?ft=all', name: 'Musicais' },
  { path: '/categoria/politica?ft=all', name: 'Política' },
  { path: '/categoria/reality?ft=all', name: 'Reality' },
  { path: '/categoria/cinema-tv?ft=all', name: 'Filmes para TV' },
  { path: '/categoria/kids?ft=all', name: 'Infantil' },
  { path: '/categoria/soap?ft=all', name: 'Novelas' },
] as const;

let cachedRandomTabs: { path: string; name: string }[] | null = null;
let cacheTime = 0;
const CACHE_DURATION = 300000;

function getCombinedTabs(): { path: string; name: string }[] {
  const currentTime = Date.now();
  if (cachedRandomTabs !== null && currentTime - cacheTime < CACHE_DURATION) {
    return [...FIXED_CATEGORIES, ...cachedRandomTabs];
  }
  const shuffled = [...ALL_RANDOM_CATEGORIES].sort(() => Math.random() - 0.5).slice(0, 9);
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

function fixImageUrl(url: string | undefined): string | undefined {
  if (!url || !url.trim()) return undefined;
  if (url.startsWith('data:image')) return undefined;

  let fixedUrl = url.trim();

  if (fixedUrl.startsWith('//')) {
    fixedUrl = 'https:' + fixedUrl;
  } else if (fixedUrl.startsWith('/') && !fixedUrl.startsWith('//')) {
    fixedUrl = MAIN_URL + fixedUrl;
  }

  if (fixedUrl.includes('d1muf25xaso8hp.cloudfront.net/')) {
    const afterCdn = fixedUrl.substring(fixedUrl.indexOf('d1muf25xaso8hp.cloudfront.net/') + 'd1muf25xaso8hp.cloudfront.net/'.length);
    if (afterCdn.startsWith('https://')) {
      fixedUrl = afterCdn;
    } else {
      fixedUrl = 'https://image.tmdb.org/t/p/w500' + afterCdn;
    }
  }

  return fixedUrl;
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

function toSearchResponse($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);
  const linkElement =
    el.find("a[href*='/filme/'], a[href*='/serie/'], a[href*='/anime/'], a[href*='/dorama/']").first();
  const aTag = linkElement.length > 0 ? linkElement : el.find('a').first();
  const href = aTag.attr('href')?.trim();
  if (!href) return null;

  let fixedHref: string;
  if (href.startsWith('http')) {
    fixedHref = href;
  } else if (href.startsWith('//')) {
    fixedHref = 'https:' + href;
  } else if (href.startsWith('/')) {
    fixedHref = MAIN_URL + href;
  } else {
    fixedHref = MAIN_URL + '/' + href;
  }

  const imgEl = el.find('img').first();
  let poster: string | undefined;
  if (imgEl.length > 0) {
    poster = imgEl.attr('src') || imgEl.attr('data-src');
    poster = fixImageUrl(poster);
  }

  let title = el.find('h3').first().text().trim();
  if (!title) title = el.find('.line-clamp-1').first().text().trim();
  if (!title) title = imgEl.attr('alt')?.trim() ?? '';
  if (!title) return null;

  const yearMatch = /\((\d{4})\)/.exec(title);
  let year: number | undefined;
  if (yearMatch) {
    year = parseInt(yearMatch[1], 10);
    title = title.replace(/\(\d{4}\)/g, '').trim();
  }

  const isAnime = href.includes('/anime/');
  const isSerie =
    href.includes('/serie/') ||
    href.includes('/dorama/') ||
    (!isAnime && (href.includes('/tv/') || title.toLowerCase().includes('série')));

  let type: string;
  if (isAnime) type = 'Anime';
  else if (isSerie) type = 'TvSeries';
  else type = 'Movie';

  const result: MediaResult = {
    name: title,
    url: fixedHref,
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type,
    ...(poster ? { poster } : {}),
    ...(year ? { year } : {}),
  };

  return result;
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const tabs = getCombinedTabs();
  const results: MediaResult[] = [];
  const seen = new Set<string>();

  for (const tab of tabs) {
    const url = `${MAIN_URL}${tab.path}`;
    try {
      const $ = await fetchDocument(url);
      const elements = $('article.group, .group\\/card, .grid article').toArray();
      for (const element of elements) {
        const item = toSearchResponse($, element as AnyNode);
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
  const encodedQuery = encodeURIComponent(query);
  const searchUrl = `${MAIN_URL}${SEARCH_PATH}?s=${encodedQuery}`;

  try {
    const $ = await fetchDocument(searchUrl);
    const results: MediaResult[] = [];
    const seen = new Set<string>();
    $('article.group, .grid article, .group\\/card').each((_, node) => {
      const item = toSearchResult($, node as AnyNode);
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
  try {
    const $ = await fetchDocument(url);

    const titleElement = $('h1, .title').first();
    const fullTitle = titleElement.text().trim() || '';
    if (!fullTitle) {
      return {
        url,
        title: 'Sem Título',
        data: url,
        type: 'Movie',
        description: 'Não foi possível carregar esta página.',
      };
    }

    let title = fullTitle.replace(/\(\d{4}\)/g, '').trim();

    const isAnime = url.includes('/anime/') || title.includes('(Anime)');
    const isSerie =
      url.includes('/serie/') ||
      url.includes('/dorama/') ||
      (!isAnime && ($('.episode-list, .season-list, .seasons').length > 0));

    const poster = fixImageUrl($('meta[property="og:image"]').first().attr('content'));

    const synopsis =
      $('.sin, .description, .sinopse, .plot').first().text().trim() || 'Sinopse não disponível';

    const yearMatch = /\((\d{4})\)/.exec(fullTitle);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

    const type = isAnime ? 'Anime' : (isSerie ? 'TvSeries' : 'Movie');

    // Try to extract episodes from JS
    const episodes = await extractEpisodesFromSite($, url);

    const result: LoadResult = {
      url,
      title,
      data: JSON.stringify({ pageUrl: url, episodes }),
      type,
      ...(synopsis ? { description: synopsis } : {}),
      ...(poster ? { poster } : {}),
      ...(year ? { year } : {}),
    };

    if (type !== 'Movie' && episodes.length > 0) {
      result.episodes = episodes;
    } else if (type === 'Movie') {
      result.data = url;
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

async function extractEpisodesFromSite(
  $: cheerio.CheerioAPI,
  _pageUrl: string,
): Promise<Episode[]> {
  const episodes: Episode[] = [];

  // Try to parse from JavaScript window.allEpisodes
  $('script').each((_, script) => {
    const scriptContent = $(script).html() ?? '';
    if (!scriptContent.includes('allEpisodes')) return;

    try {
      const jsonMatch = /window\.allEpisodes\s*=\s*(\{[\s\S]+?\});/.exec(scriptContent);
      if (!jsonMatch) return;

      const jsonString = jsonMatch[1];
      const seasonPattern = /"(\d+)"\s*:\s*\[/g;
      let seasonMatch;
      while ((seasonMatch = seasonPattern.exec(jsonString)) !== null) {
        const seasonNum = parseInt(seasonMatch[1], 10);
        if (Number.isNaN(seasonNum)) continue;

        const startIndex = seasonMatch.index + seasonMatch[0].length;
        let bracketCount = 1;
        let endIndex = startIndex;
        while (endIndex < jsonString.length && bracketCount > 0) {
          const char = jsonString[endIndex];
          if (char === '[') bracketCount++;
          else if (char === ']') bracketCount--;
          endIndex++;
        }

        const seasonJson = jsonString.substring(startIndex, endIndex - 1);

        const episodePattern = /\{([^{}]*?)\}/g;
        let epMatch;
        while ((epMatch = episodePattern.exec(seasonJson)) !== null) {
          const episodeData = epMatch[1];

          const epNumMatch = /"epi_num"\s*:\s*(\d+)/.exec(episodeData);
          const epNum = epNumMatch ? parseInt(epNumMatch[1], 10) : episodes.length + 1;

          const epTitleMatch = /"title"\s*:\s*"([^"]*)"/.exec(episodeData);
          const epTitle = epTitleMatch && epTitleMatch[1] && epTitleMatch[1] !== 'null'
            ? epTitleMatch[1]
            : `Episódio ${epNum}`;

          const sinopseMatch = /"sinopse"\s*:\s*"([^"]*)"/.exec(episodeData);
          const sinopse =
            sinopseMatch && sinopseMatch[1] && sinopseMatch[1] !== 'null' ? sinopseMatch[1] : undefined;

          const thumbMatch = /"thumb_url"\s*:\s*"([^"]*)"/.exec(episodeData);
          let thumbUrl =
            thumbMatch && thumbMatch[1] && thumbMatch[1] !== 'null' ? thumbMatch[1] : undefined;
          if (thumbUrl) {
            thumbUrl = thumbUrl.startsWith('//')
              ? 'https:' + thumbUrl
              : thumbUrl.startsWith('/')
                ? MAIN_URL + thumbUrl
                : !thumbUrl.startsWith('http')
                  ? 'https://image.tmdb.org/t/p/w500' + thumbUrl
                  : thumbUrl;
          }

          const durationMatch = /"duration"\s*:\s*(\d+)/.exec(episodeData);
          const durationMin = durationMatch ? parseInt(durationMatch[1], 10) : undefined;

          episodes.push({
            season: seasonNum,
            episode: epNum,
            name: epTitle,
            ...(sinopse ? { description: sinopse } : {}),
            ...(thumbUrl ? { poster: thumbUrl } : {}),
            ...(durationMin ? { data: durationMin.toString() } : {}),
          });
        }
      }
    } catch {
      // ignore parse errors
    }
  });

  // Fallback: HTML-based episode extraction
  if (episodes.length === 0) {
    $('#episodes-list article').each((_, el) => {
      try {
        const element = $(el);
        const link = element.find('a[href]').first();
        const episodeUrl = link.attr('href')?.trim();
        if (!episodeUrl) return;

        const epNumberText = element.find('.text-lead.shrink-0').first().text().trim() || '';
        const epMatch = /E(\d+)/i.exec(epNumberText);
        const epNum = epMatch && epMatch[1] ? parseInt(epMatch[1], 10) : episodes.length + 1;

        const epTitle = element.find('h2, .truncate').first().text().trim() || `Episódio ${epNum}`;

        const fixedHref = episodeUrl.startsWith('http')
          ? episodeUrl
          : episodeUrl.startsWith('//')
            ? 'https:' + episodeUrl
            : episodeUrl.startsWith('/')
              ? MAIN_URL + episodeUrl
              : MAIN_URL + '/' + episodeUrl;

        episodes.push({
          season: 1,
          episode: epNum,
          name: epTitle,
          url: fixedHref,
        });
      } catch {
        // skip malformed episode
      }
    });
  }

  return episodes.sort((a, b) => a.episode - b.episode);
}

function findPlayerUrl($: cheerio.CheerioAPI): string | undefined {
  const iframe = $('iframe[src*="player"], iframe[src*="embed"], iframe[src*="fembed"], iframe[src*="filemoon"]').first();
  return iframe.attr('src');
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

  const $ = cheerio.load(html);
  const streams: StreamResult[] = [];
  const seen = new Set<string>();

  // Try to find player URL
  const playerUrl = findPlayerUrl($);
  if (playerUrl) {
    const resolvedUrl = fixUrl(playerUrl, watchUrl);
    if (!seen.has(resolvedUrl)) {
      seen.add(resolvedUrl);
      try {
        const extracted = await extractStream(resolvedUrl, watchUrl);
        streams.push(...extracted);
      } catch {
        console.warn(`[${PROVIDER}] unsupported host, skipping: ${resolvedUrl}`);
      }
    }
  }

  // Collect iframe embeds
  $('iframe[src]').each((_, node) => {
    const src = $(node).attr('src')?.trim() ?? '';
    if (src && !src.startsWith('about:') && !src.startsWith('javascript:')) {
      const embedUrl = fixUrl(src, watchUrl);
      if (!seen.has(embedUrl)) {
        seen.add(embedUrl);
        if (embedUrl.includes('youtube.com') || embedUrl.includes('youtu.be')) return;

        if (isDirectStreamUrl(embedUrl)) {
          streams.push(directToStream(embedUrl, watchUrl));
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

  // Also look for inline .m3u8/.mp4 URLs
  const inlineMatches = html.matchAll(/https?:\/\/[^"'\s\\]+\.(?:m3u8|mp4)[^"'\s\\]*/gi);
  for (const m of inlineMatches) {
    const embedUrl = m[0].replace(/\\u0026/g, '&').replace(/\\/g, '');
    if (!seen.has(embedUrl)) {
      seen.add(embedUrl);
      streams.push(directToStream(embedUrl, watchUrl));
    }
  }

  return streams;
}

function toSearchResult($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  return toSearchResponse($, node);
}

export const mendigoFlixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: 'MendigoFlix',
  language: 'pt',
  types: ['Movie', 'TvSeries', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
