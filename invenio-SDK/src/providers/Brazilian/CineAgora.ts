// Port of kotlin-source/Brazilian/CineAgora.kt (class CineAgora).
//
// Notes / deliberate deviations:
// - TMDB enrichment (searchOnTMDB, getTMDBAllSeasons, getTMDBDetails, actors,
//   trailers, ratings) is skipped: the Kotlin source reads the key from
//   BuildConfig.TMDB_API_KEY, an Android-only build secret unavailable here.
//   Title/poster/plot/year come from the site HTML instead.
// - CineAgoraExtractor (used by Kotlin loadLinks) has no source in this repo,
//   so loadLinks() ports around it with plain HTTP: it fetches the watch page,
//   collects iframe/data-link embeds plus inline .m3u8/.mp4 URLs, resolves
//   direct URLs inline, and routes other embeds through extractStream().
// - Kotlin getMainPage() supports ~28 sections via MainPageRequest; the TS
//   ProviderScraper.getMainPage(page?) takes no section argument, so only the
//   default "Últimos Filmes" section is ported.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://cineagora.net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

const SECTION_URLS: Record<string, string> = {
  'ultimos-filmes': 'https://cineagora.net/filmes-hd-online/',
  'ultimas-series': 'https://cineagora.net/series-online-hd-gratis/',
  'filmes-populares': 'https://cineagora.net/filmes-hd-online/filmes-populares-hd/',
  'series-populares': 'https://cineagora.net/series-online-hd-gratis/series-populares-hd/',
  netflix: 'https://cineagora.net/netflix/',
  paramount: 'https://cineagora.net/paramount/',
  disney: 'https://cineagora.net/disney/',
  apple: 'https://cineagora.net/apple/',
  hbo: 'https://cineagora.net/hbo/',
  acao: 'https://cineagora.net/filmes-hd-online/filmes-de-acao-hd/',
  aventura: 'https://cineagora.net/filmes-hd-online/filmes-de-aventura-gratis/',
  animacao: 'https://cineagora.net/filmes-hd-online/filmes-de-animacao-online/',
  biograficos: 'https://cineagora.net/filmes-hd-online/assistir-filmes-biograficos/',
  comedia: 'https://cineagora.net/filmes-hd-online/comedia-filmes-online/',
  crime: 'https://cineagora.net/filmes-hd-online/crime-filmes-online/',
  documentarios: 'https://cineagora.net/filmes-hd-online/documentarios-em-portugues/',
  esporte: 'https://cineagora.net/filmes-hd-online/filmes-de-esporte-hd/',
  drama: 'https://cineagora.net/filmes-hd-online/filmes-drama-online-hd/',
  familia: 'https://cineagora.net/filmes-hd-online/filmes-familia-online/',
  fantasia: 'https://cineagora.net/filmes-hd-online/filmes-fantasia-magia/',
  historicos: 'https://cineagora.net/filmes-hd-online/filmes-historicos-hd/',
  terror: 'https://cineagora.net/filmes-hd-online/filmes-terror-horror/',
  musicais: 'https://cineagora.net/filmes-hd-online/filmes-musicais-online/',
  misterio: 'https://cineagora.net/filmes-hd-online/filmes-misterio-suspense/',
  romanticos: 'https://cineagora.net/filmes-hd-online/filmes-romanticos-online/',
  suspense: 'https://cineagora.net/filmes-hd-online/filmes-suspense-hd/',
  'sci-fi': 'https://cineagora.net/filmes-hd-online/ficcao-cientifica-hd/',
  tv: 'https://cineagora.net/filmes-hd-online/filmes-para-tv-hd/',
  thriller: 'https://cineagora.net/filmes-hd-online/thriller-suspense-online/',
  guerra: 'https://cineagora.net/filmes-hd-online/filmes-guerra-epicas/',
  faroeste: 'https://cineagora.net/filmes-hd-online/filmes-faroeste-online/',
};

function fixUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function isSerieHref(href: string): boolean {
  return (
    href.includes('/series-') ||
    href.includes('/serie-') ||
    href.includes('/tv-') ||
    href.includes('/series-online')
  );
}

function toSearchResult(el: cheerio.Cheerio<any>): MediaResult | null {
  const linkEl = el.is('a') ? el : el.find('a').first();
  const rawHref = linkEl.attr('href')?.trim();
  if (!rawHref) return null;

  const titleEl = el.find('.item-footer .title, .title, .poster-title, h3, h4').first();
  const rawTitle = titleEl.text()?.trim() || linkEl.attr('title')?.trim();
  if (!rawTitle) return null;

  const href = fixUrl(rawHref);
  const yearMatch = rawTitle.match(/\((\d{4})\)/);
  const cleanTitle = rawTitle
    .replace(/\(\d{4}\)/, '')
    .replace(/\d{4}$/, '')
    .trim();
  const year = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

  const imgEl = el.find('img.thumbnail, img.poster, img').first();
  const poster = imgEl.attr('src') || imgEl.attr('data-src');
  const episodeInfo = el.find('.item-info, .episode, .data').eq(1).find('small, .last-ep').first().text()?.trim()
    || el.find('.data, .episode-info').first().text()?.trim();

  const isSerie =
    isSerieHref(rawHref) ||
    (episodeInfo ? /S\d+.*E\d+/i.test(episodeInfo) : false) ||
    /temporada|episódio|season|episode/i.test(rawTitle);

  return {
    name: cleanTitle,
    url: href,
    provider: 'CineAgora',
    providerName: 'CineAgora',
    type: isSerie ? 'TvSeries' : 'Movie',
    poster: poster ? fixUrl(poster) : undefined,
    year,
  };
}

function extractItems($: cheerio.CheerioAPI, rootSelector: string): MediaResult[] {
  const seen = new Set<string>();
  const out: MediaResult[] = [];
  $(rootSelector).each((_, node) => {
    const item = toSearchResult($(node));
    if (item && item.url && !seen.has(item.url)) {
      seen.add(item.url);
      out.push(item);
    }
  });
  return out;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const baseUrl = SECTION_URLS['ultimos-filmes'];
  const clean = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const url = page > 1 ? clean + 'page/' + page + '/' : baseUrl;
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);
  return extractItems($, '.item, .item-relative .item, .poster, .movie-item, .serie-item');
}

async function search(query: string, _page?: number): Promise<MediaResult[]> {
  if (!query.trim()) return [];
  const params = new URLSearchParams({ do: 'search', subaction: 'search', story: query });
  try {
    const res = await axios.post<string>(MAIN_URL, params.toString(), {
      headers: {
        'User-Agent': UA,
        Referer: MAIN_URL,
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: MAIN_URL,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const $ = cheerio.load(res.data);
    let items = extractItems($, '.film-list .content .col-6.col-sm-4.col-md-3.col-lg-2 .item-relative > a.item');
    if (items.length === 0) {
      items = extractItems($, '.item, .item-relative .item, .poster, .movie-item, .serie-item');
    }
    return items;
  } catch {
    try {
      const fallbackUrl = MAIN_URL + '/?do=search&subaction=search&story=' + encodeURIComponent(query);
      const res = await axios.get<string>(fallbackUrl, {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const $ = cheerio.load(res.data);
      let items = extractItems($, '.film-list .content .col-6.col-sm-4.col-md-3.col-lg-2 .item-relative > a.item');
      if (items.length === 0) {
        items = extractItems($, '.item, .item-relative .item, .poster, .movie-item, .serie-item');
      }
      return items;
    } catch {
      return [];
    }
  }
}

function cleanEpisodeTitle(rawTitle: string | undefined, seasonNum: number, episodeNum: number): string {
  if (!rawTitle || !rawTitle.trim()) return 'Episódio ' + episodeNum;
  let decoded = rawTitle.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    /* keep raw */
  }
  const patterns = [
    /S\d+E\d+\s*(.+?)(?:\.mkv|\.mp4|\.avi)?$/i,
    /\.\s*(.+?)\s*(?:720p|1080p|HD|German|EAC3|NF|WEB|H264|MEGA)/i,
    /[^.]+\.[^.]+\.[^.]+\.[^.]+\.[^.]+\s*(.+)$/,
    /(.+?)(?:\s*%20\s*|\.mp4|\.mkv|\.avi)/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(decoded);
    if (match && match[1]) {
      const extracted = match[1].trim();
      if (extracted.length > 2) return extracted;
    }
  }
  if (decoded !== rawTitle.trim() && decoded) return decoded;
  return 'Temporada ' + seasonNum + ' Episódio ' + episodeNum;
}

interface BrstreamEpisodeRow {
  video_slug?: string;
  episode_number?: string;
  episode_title?: string;
}

interface BrstreamSeasonsResponse {
  seasons?: Record<string, BrstreamEpisodeRow[]>;
}

async function fetchEpisodesFromApi(seriesSlug: string): Promise<Episode[]> {
  const res = await axios.get<BrstreamSeasonsResponse>(
    'https://watch.brstream.cc/fetch_series_data.php?seriesSlug=' + encodeURIComponent(seriesSlug),
    {
      headers: {
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'Accept-Language': 'pt-BR',
        Referer: 'https://watch.brstream.cc/tv/' + seriesSlug,
        'User-Agent': UA,
        'X-Requested-With': 'XMLHttpRequest',
      },
      timeout: TIMEOUT,
    },
  );
  const seasons = res.data?.seasons;
  if (!seasons) return [];
  const episodes: Episode[] = [];
  for (const [seasonStr, rows] of Object.entries(seasons)) {
    const seasonNum = parseInt(seasonStr, 10) || 1;
    for (const row of rows ?? []) {
      if (!row.video_slug) continue;
      const epNumber = row.episode_number ? parseInt(row.episode_number, 10) || 1 : 1;
      episodes.push({
        season: seasonNum,
        episode: epNumber,
        name: cleanEpisodeTitle(row.episode_title, seasonNum, epNumber),
        url: 'https://watch.brstream.cc/watch/' + row.video_slug + '?ref=&d=null',
      });
    }
  }
  return episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
}

function extractSeriesSlugFromPage($: cheerio.CheerioAPI, html: string): string | null {
  let slug: string | null = null;
  $("[data-link*='/tv/']").each((_, node) => {
    if (slug) return;
    const dataLink = $(node).attr('data-link') ?? '';
    const match = /\/tv\/([^/?]+)/.exec(dataLink);
    if (match) slug = match[1];
  });
  if (slug) return slug;
  const match = /watch\.brplayer\.cc\/tv\/([^"'\s?&]+)/.exec(html);
  if (match) return match[1];
  const match2 = /watch\.brstream\.cc\/tv\/([^"'\s?&]+)/.exec(html);
  if (match2) return match2[1];
  return null;
}

function findPlayerUrl($: cheerio.CheerioAPI): string | null {
  const iframe = $("iframe[src*='watch.brplayer.cc'], iframe[src*='watch.brstream.cc']").first();
  const src = iframe.attr('src');
  if (!src) return null;
  const match = /\/watch\/([^/?]+)/.exec(src);
  if (!match) return fixUrl(src);
  if (src.includes('watch.brstream.cc')) return 'https://watch.brstream.cc/watch/' + match[1];
  return 'https://watch.brplayer.cc/watch/' + match[1];
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const html = res.data;
  const $ = cheerio.load(html);

  const poster =
    $('meta[property="og:image"]').attr('content') ||
    $('#info--box .cover-img').attr('src') ||
    $('picture img').first().attr('src');
  const rawTitle = $('h1.title, h1, .title, h2').first().text()?.trim() || 'Título não encontrado';
  const title = rawTitle.replace(/\(\d{4}\)/, '').trim();

  const description =
    $('.info-description, .description, .sinopse, .plot').first().text()?.trim() || undefined;

  const seriesSlug = extractSeriesSlugFromPage($, html);
  let episodes: Episode[] = [];
  if (seriesSlug) {
    try {
      episodes = await fetchEpisodesFromApi(seriesSlug);
    } catch {
      episodes = [];
    }
  }

  const isSerie =
    url.includes('/series-') ||
    url.includes('/serie-') ||
    url.includes('/tv-') ||
    url.includes('/series-online') ||
    $('.player-controls, #episodeDropdown, .seasons').length > 0 ||
    episodes.length > 1;

  if (isSerie) {
    if (episodes.length === 0) {
      episodes = [{ season: 1, episode: 1, name: 'Episódio 1', url }];
    }
    return {
      url,
      title,
      description,
      poster: poster ? fixUrl(poster) : undefined,
      data: JSON.stringify({ pageUrl: url, episodes }),
      type: 'TvSeries',
      episodes,
    };
  }

  const playerUrl = findPlayerUrl($) ?? url;
  return {
    url,
    title,
    description,
    poster: poster ? fixUrl(poster) : undefined,
    data: playerUrl,
    type: 'Movie',
  };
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
    provider: 'CineAgora',
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let watchUrl = data;
  try {
    const parsed = JSON.parse(data) as { pageUrl?: string; episodes?: Episode[] };
    if (parsed && Array.isArray(parsed.episodes)) {
      const match =
        parsed.episodes.find((e) => e.season === season && e.episode === episode) ??
        parsed.episodes[0];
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
      timeout: TIMEOUT,
      responseType: 'text',
    });
    html = res.data;
  } catch {
    // Watch host unreachable: try the URL itself through a generic extractor.
    try {
      return await extractStream(watchUrl, MAIN_URL + '/');
    } catch {
      console.warn('[CineAgora] unsupported/ unreachable host, skipping: ' + watchUrl);
      return [];
    }
  }

  const $ = cheerio.load(html);
  const embedUrls: string[] = [];
  $('iframe[src], [data-link]').each((_, node) => {
    const src = $(node).attr('src') ?? $(node).attr('data-link') ?? '';
    if (src.trim() && !src.startsWith('about:') && !src.startsWith('javascript:')) {
      embedUrls.push(fixUrl(src.trim(), watchUrl));
    }
  });
  const inlineMatches = html.matchAll(/https?:\/\/[^"'\s\\]+\.(?:m3u8|mp4)[^"'\s\\]*/gi);
  for (const m of inlineMatches) embedUrls.push(m[0].replace(/\\u0026/g, '&').replace(/\\/g, ''));

  for (const embedUrl of embedUrls) {
    if (seen.has(embedUrl)) continue;
    seen.add(embedUrl);
    if (isDirectStreamUrl(embedUrl)) {
      streams.push(directToStream(embedUrl, watchUrl));
      continue;
    }
    if (embedUrl.includes('youtube.com') || embedUrl.includes('youtu.be')) continue;
    try {
      const extracted = await extractStream(embedUrl, watchUrl);
      streams.push(...extracted);
    } catch {
      console.warn('[CineAgora] unsupported host, skipping: ' + embedUrl);
    }
  }
  return streams;
}

export const cineAgoraScraper: ProviderScraper = {
  id: 'CineAgora',
  name: 'CineAgora',
  language: 'pt',
  types: ['Movie', 'TvSeries'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
