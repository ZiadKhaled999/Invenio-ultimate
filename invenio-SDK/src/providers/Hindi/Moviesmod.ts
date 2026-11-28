// Port of kotlin-source/Hindi/MoviesmodProvider.kt (class MoviesmodProvider).
//
// Notes / deliberate deviations:
// - The Kotlin source resolves mainUrl dynamically from a GitHub urls.json at
//   init (runBlocking); here MAIN_URL is the static default from the source.
// - Kotlin getMainPage() supports 4 sections via MainPageRequest; the TS
//   ProviderScraper.getMainPage(page?) takes no section argument, so only the
//   default "Home" section (/page/) is ported.
// - Kotlin language is "en" in the source; kept as-is even though the file
//   lives under kotlin-source/Hindi.
// - Kotlin loadLinks() calls bypass() for "unblocked" links, but no bypass()
//   is defined in the Kotlin file; here it is best-effort implemented as
//   following redirects / first anchor href, falling back to the original URL.
// - Driveleech extractor used by Kotlin loadLinks has no TS equivalent in
//   src/extractors, so every source is routed best-effort through
//   extractStream(); direct .mp4/.m3u8 URLs resolve inline.
// - Cinemeta enrichment is plain HTTPS and is kept, but any failure falls
//   back to site HTML values.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://moviesleech.rest';
const CINEMETA_URL =
  'https://aiometadata.elfhosted.com/stremio/9197a4a9-2f5b-4911-845e-8704c520bdf7/meta';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const ID = 'MoviesmodProvider';

interface EpisodeLink {
  source: string;
}

interface StoredEpisode {
  season: number;
  episode: number;
  links: EpisodeLink[];
}

interface CinemetaVideo {
  season?: number;
  episode?: number;
  name?: string;
  title?: string;
  overview?: string;
  thumbnail?: string;
}

interface CinemetaMeta {
  name?: string;
  description?: string;
  poster?: string;
  background?: string;
  genre?: string[];
  cast?: string[];
  imdbRating?: string;
  year?: string;
  videos?: CinemetaVideo[];
}

interface CinemetaResponse {
  meta?: CinemetaMeta;
}

function resolveUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('//')) return 'https:' + trimmed;
  if (trimmed.startsWith('/')) return base.replace(/\/$/, '') + trimmed;
  return base.replace(/\/$/, '') + '/' + trimmed;
}

function decodeBase64(value: string): string {
  return Buffer.from(value, 'base64').toString('utf-8');
}

function toSearchResult(el: cheerio.Cheerio<any>): MediaResult | null {
  const linkEl = el.find('a').first();
  const href = linkEl.attr('href')?.trim();
  if (!href) return null;
  const rawTitle = (linkEl.attr('title') ?? linkEl.text() ?? '').replace('Download ', '').trim();
  if (!rawTitle) return null;
  const poster = el.find('div > img, img').first().attr('src');
  return {
    name: rawTitle,
    url: resolveUrl(href),
    provider: ID,
    providerName: 'Moviesmod',
    type: 'Movie',
    poster: poster ? resolveUrl(poster) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = MAIN_URL + '/page/' + page;
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);
  const out: MediaResult[] = [];
  $('div.post-cards > article').each((_, node) => {
    const item = toSearchResult($(node));
    if (item) out.push(item);
  });
  return out;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  if (!query.trim()) return [];
  const url = MAIN_URL + '/search/' + encodeURIComponent(query) + '/page/' + page;
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);
  const out: MediaResult[] = [];
  $('div.post-cards > article').each((_, node) => {
    const item = toSearchResult($(node));
    if (item) out.push(item);
  });
  return out;
}

async function fetchCinemeta(tvtype: string, imdbId: string): Promise<CinemetaMeta | null> {
  if (!imdbId) return null;
  try {
    const res = await axios.get<CinemetaResponse>(CINEMETA_URL + '/' + tvtype + '/' + imdbId + '.json', {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    });
    return res.data?.meta ?? null;
  } catch {
    return null;
  }
}

// Best-effort port of the undefined-in-source Kotlin bypass() for "unblocked"
// links: follow the URL and use the final redirect target (or first anchor).
async function bypassUnblocked(source: string, referer: string): Promise<string> {
  try {
    const res = await axios.get<string>(source, {
      headers: { 'User-Agent': UA, Referer: referer },
      timeout: TIMEOUT,
      responseType: 'text',
      maxRedirects: 5,
    });
    const finalUrl = (res.request as { res?: { responseUrl?: string } } | undefined)?.res?.responseUrl;
    if (finalUrl && finalUrl !== source) return finalUrl;
    const $ = cheerio.load(res.data);
    const firstHref = $('a[href]').first().attr('href');
    if (firstHref && firstHref.startsWith('http')) return firstHref;
  } catch {
    // Fall through to the original URL.
  }
  return source;
}

function decodeUrlParam(link: string): string {
  if (!link.includes('url=')) return link;
  try {
    return decodeBase64(link.substring(link.lastIndexOf('url=') + 4));
  } catch {
    return link;
  }
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);

  const ogTitle = ($('meta[property=og:title]').attr('content') ?? '').replace('Download ', '').trim();
  let title = ogTitle || url;
  let posterUrl = $('meta[property=og:image]').attr('content') ?? '';
  let description = $('div.imdbwp__teaser').first().text()?.trim() || undefined;
  const contentText = $('div.thecontent').first().text() ?? '';
  const tvtype = /season/i.test(contentText) ? 'series' : 'movie';

  const imdbUrl = $('a[href*="imdb.com"]').first().attr('href') ?? '';
  const imdbId = imdbUrl ? (imdbUrl.split('title/')[1]?.split('/')[0] ?? '') : '';
  const meta = await fetchCinemeta(tvtype, imdbId);
  if (meta) {
    description = meta.description ?? description;
    title = meta.name ?? title;
    posterUrl = meta.poster ?? posterUrl;
  }
  const imdbRating = meta?.imdbRating ?? '';
  const background = meta?.background ?? posterUrl;

  if (tvtype === 'series') {
    if (title !== ogTitle && ogTitle) {
      if (!/Season\s*\d*1|S\s*\d*1/.test(ogTitle)) {
        const seasonText = /Season\s*\d+|S\s*\d+/.exec(ogTitle)?.[0];
        if (seasonText) title = title + ' ' + seasonText;
      }
    }

    const episodesMap = new Map<string, string[]>();
    const buttons = $('a.maxbutton-episode-links, .maxbutton-g-drive, .maxbutton-af-download').toArray();
    await Promise.all(
      buttons.map(async (node) => {
        try {
          const btn = $(node);
          let link = btn.attr('href') ?? '';
          if (!link) return;
          const seasonText = btn.parent().prev().text() ?? '';
          const seasonMatch = /(?:Season |S)(\d+)/.exec(seasonText)?.[1];
          const seasonNum = seasonMatch ? parseInt(seasonMatch, 10) : 0;
          link = decodeUrlParam(link);
          const docRes = await axios.get<string>(link, {
            headers: { 'User-Agent': UA, Referer: url },
            timeout: TIMEOUT,
            responseType: 'text',
          });
          const $doc = cheerio.load(docRes.data);
          let e = 1;
          $doc('h3, h4').each((_, hNode) => {
            const epUrl = $doc(hNode).find('a').first().attr('href');
            if (!epUrl?.trim()) return;
            const key = seasonNum + ':' + e;
            const list = episodesMap.get(key) ?? [];
            list.push(epUrl);
            episodesMap.set(key, list);
            e++;
          });
        } catch {
          // Skip failing episode button, mirrors Kotlin runCatching.
        }
      }),
    );

    const entries: StoredEpisode[] = [...episodesMap.entries()]
      .map(([key, links]) => {
        const [s, e] = key.split(':').map((n) => parseInt(n, 10));
        return { season: s, episode: e, links: links.map((source) => ({ source })) };
      })
      .sort((a, b) => a.season - b.season || a.episode - b.episode);

    const episodes: Episode[] = entries.map((entry) => {
      const info = meta?.videos?.find((v) => v.season === entry.season && v.episode === entry.episode);
      return {
        season: entry.season,
        episode: entry.episode,
        name: info?.name ?? info?.title ?? 'Episode ' + entry.episode,
        url,
        data: JSON.stringify(entry.links),
      };
    });

    return {
      url,
      title,
      description,
      poster: posterUrl ? resolveUrl(posterUrl) : undefined,
      data: JSON.stringify({ pageUrl: url, background, imdbRating, episodes: entries }),
      type: 'TvSeries',
      episodes,
    };
  }

  const dlButtons = $('a.maxbutton-download-links').toArray();
  const resolved = await Promise.all(
    dlButtons.map(async (node): Promise<string | null> => {
      try {
        const link = decodeUrlParam($(node).attr('href') ?? '');
        if (!link) return null;
        const docRes = await axios.get<string>(link, {
          headers: { 'User-Agent': UA, Referer: url },
          timeout: TIMEOUT,
          responseType: 'text',
        });
        const $doc = cheerio.load(docRes.data);
        const source = $doc('a.maxbutton-1, a.maxbutton-5').first().attr('href');
        return source ?? null;
      } catch {
        return null;
      }
    }),
  );
  const sources: EpisodeLink[] = resolved
    .filter((s): s is string => !!s)
    .map((source) => ({ source }));

  return {
    url,
    title,
    description,
    poster: posterUrl ? resolveUrl(posterUrl) : undefined,
    data: JSON.stringify(sources),
    type: 'Movie',
  };
}

function selectSources(data: string, season?: number, episode?: number): EpisodeLink[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data) as unknown;
  } catch {
    return data.startsWith('http') ? [{ source: data }] : [];
  }
  const isLink = (s: unknown): s is EpisodeLink =>
    !!s && typeof (s as EpisodeLink).source === 'string' && (s as EpisodeLink).source.length > 0;
  if (Array.isArray(parsed)) return (parsed as unknown[]).filter(isLink);
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { episodes?: StoredEpisode[] }).episodes)) {
    const eps = (parsed as { episodes: StoredEpisode[] }).episodes;
    const match = eps.find((e) => e.season === season && e.episode === episode) ?? eps[0];
    if (!match || !Array.isArray(match.links)) return [];
    return (match.links as unknown[]).filter(isLink);
  }
  return [];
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
    provider: ID,
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  const sources = selectSources(data, season, episode);
  const streams: StreamResult[] = [];
  for (let { source } of sources) {
    if (source.includes('unblocked')) source = await bypassUnblocked(source, MAIN_URL + '/');
    if (isDirectStreamUrl(source)) {
      streams.push(directToStream(source, MAIN_URL + '/'));
      continue;
    }
    try {
      const extracted = await extractStream(source, MAIN_URL + '/');
      streams.push(...extracted);
    } catch {
      console.warn('[Moviesmod] unsupported host, skipping: ' + source);
    }
  }
  return streams;
}

export const moviesmodScraper: ProviderScraper = {
  id: ID,
  name: 'Moviesmod',
  language: 'hi',
  types: ['Movie', 'TvSeries', 'AsianDrama', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
