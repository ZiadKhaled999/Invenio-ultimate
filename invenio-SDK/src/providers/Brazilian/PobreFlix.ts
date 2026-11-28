// Port of kotlin-source/Brazilian/PobreFlix.kt (class PobreFlix).
//
// Notes / deliberate deviations:
// - Uses TMDB API for enrichment (searchOnTMDB). Requires API credentials baked
//   into the Android BuildConfig (TMDB_API_KEY / TMDB_ACCESS_TOKEN), unavailable
//   outside the APK. Ported around: title/poster/plot metadata comes straight
//   from the site HTML.
// - Kotlin PobreFlixExtractor (used by loadLinks) is a closed-source extractor;
//   loadLinks() ports around it: the video page HTML is fetched and iframe embeds
//   or inline .m3u8/.mp4 URLs are collected, embeds routed through extractStream(),
//   UnsupportedHostError caught with console.warn + skip.
// - Score, ShowStatus, tags, actors, trailers, recommendations have no TS
//   equivalents in LoadResult and are dropped; only cleaned title and metadata
//   carried.
// - Kotlin loadingMutex not needed in async/await TS.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://lospobreflix.site';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const PROVIDER = 'PobreFlix';
const PROVIDER_ID = 'PobreFlix';

const SEARCH_PATH = '/pesquisar';

const MAIN_SECTIONS = [
  { path: '', name: 'Em Alta' },
  { path: '/filmes', name: 'Filmes' },
  { path: '/series', name: 'Séries' },
  { path: '/animes', name: 'Animes' },
  { path: '/doramas', name: 'Doramas' },
] as const;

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

  return fixedUrl;
}

function parseDuration(durationStr: string): number | null {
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

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
    responseType: 'text',
    timeout: TIMEOUT,
  });
  return cheerio.load(res.data);
}

function toSearchResult($: cheerio.CheerioAPI, node: AnyNode): MediaResult | null {
  const el = $(node);

  const linkElement =
    el.find("a[href*='/filme/'], a[href*='/serie/'], a[href*='/anime/'], a[href*='/dorama/']").first();
  const aTag = linkElement.length > 0 ? linkElement : el.find('a').first();
  const href = aTag.attr('href')?.trim();
  if (!href || href === '#') return null;

  const imgElement = el.find('img').first();

  let poster: string | undefined;
  if (imgElement.length > 0) {
    poster = imgElement.attr('src') || imgElement.attr('data-src');
    poster = fixImageUrl(poster);
  }

  let title = el.find('h3').first().text().trim();
  if (!title) title = el.find('.text-white.font-bold').first().text().trim();
  if (!title) title = imgElement.attr('alt')?.trim() ?? '';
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
    (!isAnime && href.includes('/tv/'));

  let type: string;
  if (isAnime) type = 'Anime';
  else if (isSerie) type = 'TvSeries';
  else type = 'Movie';

  const result: MediaResult = {
    name: title,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER,
    type,
    ...(poster ? { poster } : {}),
    ...(year ? { year } : {}),
  };

  return result;
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  const seen = new Set<string>();

  for (const section of MAIN_SECTIONS) {
    const url = section.path === '' ? MAIN_URL : `${MAIN_URL}${section.path}`;
    try {
      const $ = await fetchDocument(url);
      const items = $('article.group, .group\\/card, .grid article').toArray();
      for (const item of items) {
        const response = toSearchResult($, item as AnyNode);
        if (response && !seen.has(response.url)) {
          seen.add(response.url);
          results.push(response);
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

function cleanTitle(title: string): string {
  return title;
}

async function load(url: string): Promise<LoadResult> {
  try {
    const $ = await fetchDocument(url);

    const titleElement = $('h1.text-3xl.text-lead.font-bold, h1').first();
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
    title = cleanTitle(title);

    const isAnime = url.includes('/anime/');
    const isSerie = url.includes('/serie/') || url.includes('/dorama/');

    let poster: string | undefined;
    const ogImage = $('meta[property="og:image"]').first().attr('content');
    if (ogImage) {
      poster = fixImageUrl(ogImage);
    }
    if (!poster) {
      const img = $('img.w-full.aspect-\\[2\\/3\\]').first().attr('src');
      if (img) poster = fixImageUrl(img);
    }

    let backdrop: string | undefined;
    const backdropEl = $('#movie-player-container').first().attr('data-backdrop');
    if (backdropEl) backdrop = fixImageUrl(backdropEl);
    if (!backdrop) {
      const backdropImg = $('#movie-player-container img').first().attr('src');
      if (backdropImg) backdrop = fixImageUrl(backdropImg);
    }
    if (!backdrop) {
      const altBackdrop = $('img[alt*="backdrop"]').first().attr('src');
      if (altBackdrop) backdrop = fixImageUrl(altBackdrop);
    }

    let rating: number | undefined;
    const ratingEl = $('.inline-flex.items-center.gap-3.rounded-2xl .text-\\[12px\\].font-extrabold').first();
    if (ratingEl.length > 0) {
      const ratingText = ratingEl.text().trim();
      if (ratingText.includes('%')) {
        const percent = parseFloat(ratingText.replace('%', '').trim());
        if (!Number.isNaN(percent)) rating = percent / 10;
      } else {
        const parsed = parseFloat(ratingText);
        if (!Number.isNaN(parsed)) rating = parsed;
      }
    }
    if (rating === undefined) {
      const infoBar = $('.flex.gap-2.text-sm.flex-wrap.items-center').first();
      if (infoBar.length > 0) {
        const ratingSpan = infoBar.find('.text-lead').first();
        if (ratingSpan.length > 0) {
          const parsed = parseFloat(ratingSpan.text().trim());
          if (!Number.isNaN(parsed)) rating = parsed;
        }
      }
    }

    let year: number | undefined;
    const yearMatch = /\((\d{4})\)/.exec(fullTitle);
    if (yearMatch) year = parseInt(yearMatch[1], 10);
    if (!year) {
      const infoBar = $('.flex.gap-2.text-sm.flex-wrap.items-center').first();
      if (infoBar.length > 0) {
        const yearSpan = infoBar.find('span').toArray().find((el) => {
          const text = $(el).text().trim();
          return /^\d{4}$/.test(text);
        });
        if (yearSpan) {
          const parsed = parseInt($(yearSpan).text().trim(), 10);
          if (!Number.isNaN(parsed)) year = parsed;
        }
      }
    }

    const type = isAnime ? 'Anime' : (isSerie ? 'TvSeries' : 'Movie');

    let duration: number | undefined;
    if (!isAnime && !isSerie) {
      const infoBar = $('.flex.gap-2.text-sm.flex-wrap.items-center').first();
      if (infoBar.length > 0) {
        const durationSpan = infoBar.find('span').last();
        const durationText = durationSpan.text();
        const parsed = parseDuration(durationText);
        if (parsed !== null) duration = parsed;
      }
    }

    let synopsis: string | undefined;
    synopsis = $('.text-slate-700').first().text().trim();
    if (!synopsis) synopsis = $('meta[name="description"]').first().attr('content')?.trim();

    // Extract episodes
    const episodes = await extractEpisodesFromSite($, url);

    const result: LoadResult = {
      url,
      title,
      data: type === 'Movie' ? url : JSON.stringify({ pageUrl: url, episodes }),
      type,
      ...(synopsis ? { description: synopsis } : {}),
      ...(poster ? { poster } : {}),
      ...(year ? { year } : {}),
      ...(duration ? { year: year } : {}),
    };

    if (type !== 'Movie' && episodes.length > 0) {
      result.episodes = episodes;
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
  _url: string,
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

          episodes.push({
            season: seasonNum,
            episode: epNum,
            name: epTitle,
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
    const parsed = JSON.parse(data) as { tmdbId?: number; season?: number; episode?: number; pageUrl?: string; episodes?: Episode[] };
    if (parsed.tmdbId && parsed.season !== undefined && parsed.episode !== undefined) {
      // TMDB-based data: just use the URL directly
      watchUrl = data;
    } else if (parsed && Array.isArray(parsed.episodes) && parsed.episodes.length > 0) {
      const match = parsed.episodes[0];
      if (match?.url) watchUrl = match.url;
      else if (parsed.pageUrl) watchUrl = parsed.pageUrl;
    }
  } catch {
    watchUrl = data;
  }

  if (watchUrl.includes('youtube.com') || watchUrl.includes('youtu.be')) return [];

  const streams: StreamResult[] = [];
  const seen = new Set<string>();

  if (isDirectStreamUrl(watchUrl)) {
    return [directToStream(watchUrl, MAIN_URL + '/')];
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

  // Try to find player URL via iframe
  const iframe = $('iframe[src*="player"], iframe[src*="embed"], iframe[src*="fembed"], iframe[src*="filemoon"]').first();
  const playerUrl = iframe.attr('src');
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

export const pobreFlixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: 'PobreFlix',
  language: 'pt',
  types: ['Movie', 'TvSeries', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
