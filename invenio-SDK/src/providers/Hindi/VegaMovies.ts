// Port of kotlin-source/Hindi/VegaMoviesProvider.kt (class VegaMoviesProvider).
//
// Notes / deliberate deviations:
// - The Kotlin source resolves mainUrl dynamically from a GitHub urls.json at
//   init (runBlocking); here MAIN_URL is the static default from the source.
// - Kotlin getMainPage() supports 7 sections via MainPageRequest; the TS
//   ProviderScraper.getMainPage(page?) takes no section argument, so only the
//   default "Home" section is ported.
// - Kotlin toSearchResult() stores URI(href).path (relative); here the full
//   resolved URL is stored since load() accepts full URLs via resolveUrl.
// - jsoup :matches() selectors have no cheerio equivalent; they are ported
//   as plain tag selections filtered by regex on element text.
// - VCloud extractor used by Kotlin loadLinks has no TS equivalent in
//   src/extractors, so every source is routed best-effort through
//   extractStream(); direct .mp4/.m3u8 URLs resolve inline.
// - Cinemeta enrichment is plain HTTPS and is kept, but any failure falls
//   back to site HTML values.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://vegamovies.mq';
const CINEMETA_URL = 'https://v3-cinemeta.strem.io/meta';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const ID = 'VegaMoviesProvider';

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
  genres?: string[];
  cast?: string[];
  imdbRating?: string;
  year?: string;
  videos?: CinemetaVideo[];
}

interface CinemetaResponse {
  meta?: CinemetaMeta;
}

interface VegaDocument {
  id: string;
  imdb_id?: string;
  post_title: string;
  permalink: string;
  post_thumbnail: string;
}

interface VegaSearchResponse {
  hits: Array<{ document: VegaDocument }>;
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

function toSearchResult(el: cheerio.Cheerio<any>): MediaResult | null {
  const img = el.find('img').first();
  const rawTitle = (img.attr('alt') ?? el.text() ?? '').replace('Download ', '').trim();
  const href = el.attr('href')?.trim();
  if (!rawTitle || !href) return null;
  let posterUrl = img.attr('src') ?? '';
  if (!posterUrl.includes('https:')) posterUrl = img.attr('data-src') ?? '';
  return {
    name: rawTitle,
    url: resolveUrl(href),
    provider: ID,
    providerName: 'VegaMovies',
    type: 'Movie',
    poster: posterUrl ? resolveUrl(posterUrl) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = MAIN_URL + '/page/' + page + '/';
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);
  const out: MediaResult[] = [];
  $('div.movies-grid > a').each((_, node) => {
    const item = toSearchResult($(node));
    if (item) out.push(item);
  });
  return out;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  if (!query.trim()) return [];
  const url = MAIN_URL + '/search.php?q=' + encodeURIComponent(query) + '&page=' + page;
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  let parsed: VegaSearchResponse;
  try {
    parsed = JSON.parse(res.data) as VegaSearchResponse;
  } catch {
    return [];
  }
  if (!parsed || !Array.isArray(parsed.hits)) return [];
  return parsed.hits
    .filter((hit) => hit?.document)
    .map((hit): MediaResult => {
      const doc = hit.document;
      return {
        name: (doc.post_title ?? '').replace('Download ', '').trim(),
        url: resolveUrl(doc.permalink),
        provider: ID,
        providerName: 'VegaMovies',
        type: 'Movie',
        poster: doc.post_thumbnail ? resolveUrl(doc.post_thumbnail) : undefined,
      };
    })
    .filter((item) => !!item.name && !!item.url);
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

async function load(url: string): Promise<LoadResult> {
  const pageUrl = resolveUrl(url);
  const res = await axios.get<string>(pageUrl, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);

  let title = ($('title').first().text() ?? '').replace('Download ', '').trim() || pageUrl;
  let posterUrl = $('p > img').first().attr('src') ?? '';
  const imdbUrl = $('a[href*="imdb"]').first().attr('href') ?? '';
  const imdbId = imdbUrl ? (imdbUrl.split('title/')[1]?.split('/')[0] ?? '') : '';

  let seriesDetected = false;
  $('h3').each((_, el) => {
    const text = $(el).text() ?? '';
    if (/series-synopsis\/plot/i.test(text) || /series info/i.test(text) || /series synopsis\/plot/i.test(text)) {
      seriesDetected = true;
    }
  });
  const tvtype = seriesDetected ? 'series' : 'movie';

  let description: string | undefined;
  $('h3').each((_, el) => {
    if (description) return;
    const hasPlotSpan = $(el)
      .find('span')
      .toArray()
      .some((span) => /synopsis\/plot/i.test($(span).text() ?? ''));
    if (hasPlotSpan) {
      const next = $(el).next();
      const text = next.text()?.trim();
      if (text) description = text;
    }
  });

  const meta = await fetchCinemeta(tvtype, imdbId);
  if (meta) {
    description = meta.description ?? description;
    title = meta.name ?? title;
    posterUrl = meta.poster ?? posterUrl;
  }
  const imdbRating = meta?.imdbRating ?? '';
  const background = meta?.background ?? posterUrl;

  if (tvtype === 'series') {
    const hTags = $('main > h3, main > h5')
      .toArray()
      .filter((el) => /(4K|[0-9]{3,4}p)/i.test($(el).text() ?? '') && !/zip/i.test($(el).text() ?? ''));

    const episodesMap = new Map<string, string[]>();
    for (const tag of hTags) {
      const $tag = $(tag);
      const tagHtml = $.html(tag) ?? '';
      const seasonNum = parseInt(/(?:Season |S)(\d+)/.exec(tagHtml)?.[1] ?? '', 10) || 0;

      const next = $tag.next();
      const aTags =
        next.length > 0 && next.get(0)?.tagName === 'p' ? next.find('a').toArray() : $tag.find('a').toArray();
      const findLink = (pred: (text: string) => boolean): string | undefined => {
        for (const a of aTags) {
          const text = $(a).text() ?? '';
          if (pred(text)) return $(a).attr('href') ?? undefined;
        }
        return undefined;
      };
      const eurl =
        findLink((t) => /v-cloud/i.test(t) || /episode/i.test(t) || /download/i.test(t)) ??
        findLink((t) => /g-direct/i.test(t));
      if (!eurl) continue;

      let episodeDoc: cheerio.CheerioAPI;
      try {
        const docRes = await axios.get<string>(eurl, {
          headers: { 'User-Agent': UA, Referer: pageUrl },
          timeout: TIMEOUT,
          responseType: 'text',
        });
        episodeDoc = cheerio.load(docRes.data);
      } catch {
        continue;
      }
      const vcloudLinks = episodeDoc('p > a')
        .toArray()
        .map((a) => episodeDoc(a).attr('href') ?? '')
        .filter((href) => /vcloud/i.test(href));
      vcloudLinks.forEach((vcloudLink, index) => {
        const key = seasonNum + ':' + (index + 1);
        const list = episodesMap.get(key) ?? [];
        list.push(vcloudLink);
        episodesMap.set(key, list);
      });
    }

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
        url: pageUrl,
        data: JSON.stringify(entry.links),
      };
    });

    return {
      url: pageUrl,
      title,
      description,
      poster: posterUrl ? resolveUrl(posterUrl) : undefined,
      data: JSON.stringify({ pageUrl, background, imdbRating, episodes: entries }),
      type: 'TvSeries',
      episodes,
    };
  }

  const buttons = $('a:has(button.dwd-button)').toArray();
  const resolved = await Promise.all(
    buttons.map(async (node): Promise<string | null> => {
      try {
        const link = resolveUrl($(node).attr('href'), pageUrl);
        if (!link) return null;
        const docRes = await axios.get<string>(link, {
          headers: { 'User-Agent': UA, Referer: pageUrl },
          timeout: TIMEOUT,
          responseType: 'text',
        });
        const $doc = cheerio.load(docRes.data);
        let source = '';
        $doc('a').each((_, a) => {
          if (source) return;
          if (/v-cloud/i.test($doc(a).text() ?? '')) source = $doc(a).attr('href') ?? '';
        });
        return source || null;
      } catch {
        return null;
      }
    }),
  );
  const sources: EpisodeLink[] = resolved
    .filter((s): s is string => !!s)
    .map((source) => ({ source }));

  return {
    url: pageUrl,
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
  for (const { source } of sources) {
    if (isDirectStreamUrl(source)) {
      streams.push(directToStream(source, MAIN_URL + '/'));
      continue;
    }
    try {
      const extracted = await extractStream(source, MAIN_URL + '/');
      streams.push(...extracted);
    } catch {
      console.warn('[VegaMovies] unsupported host, skipping: ' + source);
    }
  }
  return streams;
}

export const vegaMoviesScraper: ProviderScraper = {
  id: ID,
  name: 'VegaMovies',
  language: 'hi',
  types: ['Movie', 'TvSeries', 'AsianDrama', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
