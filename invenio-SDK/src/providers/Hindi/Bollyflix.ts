// Port of kotlin-source/Hindi/BollyflixProvider.kt (class BollyflixProvider).
//
// Notes / deliberate deviations:
// - The Kotlin source resolves mainUrl dynamically from a GitHub urls.json at
//   init (runBlocking); here MAIN_URL is the static default from the source.
// - Kotlin getMainPage() supports 4 sections via MainPageRequest; the TS
//   ProviderScraper.getMainPage(page?) takes no section argument, so only the
//   default "Home" section is ported.
// - Cinemeta enrichment is plain HTTPS (no Android APIs) and is kept, but any
//   failure falls back to site HTML values.
// - GDFlix / fastdlserver extractors used by Kotlin loadLinks have no TS
//   equivalent in src/extractors, so every source is routed best-effort
//   through extractStream(); direct .mp4/.m3u8 URLs resolve inline.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const MAIN_URL = 'https://bollyflix.frl';
const BYPASS_URL = 'https://web.sidexfee.com/';
const CINEMETA_URL =
  'https://aiometadata.elfhosted.com/stremio/9197a4a9-2f5b-4911-845e-8704c520bdf7/meta';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const ID = 'BollyflixProvider';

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
  const poster = el.find('img').first().attr('src');
  return {
    name: rawTitle,
    url: resolveUrl(href),
    provider: ID,
    providerName: 'BollyFlix',
    type: 'Movie',
    poster: poster ? resolveUrl(poster) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page > 1 ? MAIN_URL + '/page/' + page + '/' : MAIN_URL + '/';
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
  const url = MAIN_URL + '/search/' + encodeURIComponent(query) + '/page/' + page + '/';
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

async function bypass(id: string): Promise<string> {
  const res = await axios.get<string>(BYPASS_URL + '?id=' + encodeURIComponent(id), {
    headers: { 'User-Agent': UA, Referer: MAIN_URL + '/' },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const encoded = (/"link":"([^"]+)"/.exec(res.data)?.[1] ?? '').replace(/\\\//g, '/');
  if (!encoded) throw new Error('BollyFlix bypass found no link for id ' + id);
  return decodeBase64(encoded);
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

function extractId(link: string): string | null {
  if (!link.includes('id=')) return null;
  return link.substring(link.lastIndexOf('id=') + 3);
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);

  let title = ($('title').first().text() ?? '').replace('Download ', '').trim() || url;
  let posterUrl = $('meta[property=og:image]').attr('content') ?? '';
  let description = $('span#summary').first().text()?.trim() || undefined;
  const tvtype = title.includes('Series') || url.includes('web-series') ? 'series' : 'movie';

  const imdbUrl = $('div.imdb_left > a').attr('href') ?? '';
  const imdbId = imdbUrl ? imdbUrl.split('title/')[1]?.split('/')[0] ?? '' : '';
  const meta = await fetchCinemeta(tvtype, imdbId);
  if (meta) {
    description = meta.description ?? description;
    title = meta.name ?? title;
    posterUrl = meta.poster ?? posterUrl;
  }
  const imdbRating = meta?.imdbRating ?? '';
  const background = meta?.background ?? posterUrl;

  if (tvtype === 'series') {
    const episodesMap = new Map<string, string[]>();
    const buttons = $('a.maxbutton-download-links, a.dl, a.btnn').toArray();
    await Promise.all(
      buttons.map(async (node) => {
        try {
          const btn = $(node);
          let link = btn.attr('href') ?? '';
          if (!link) return;
          if (!link.includes('fastdlserver')) {
            const id = extractId(link);
            if (id) link = await bypass(id);
          }
          const seasonText = btn.parent().prev().text() ?? '';
          const seasonMatch = /(?:Season |S)(\d+)/.exec(seasonText)?.[1];
          const seasonNum = seasonMatch ? parseInt(seasonMatch, 10) : 0;
          const seasonRes = await axios.get<string>(link, {
            headers: { 'User-Agent': UA, Referer: url },
            timeout: TIMEOUT,
            responseType: 'text',
          });
          const $season = cheerio.load(seasonRes.data);
          let e = 1;
          $season('h3 > a').each((_, epNode) => {
            const epLink = $season(epNode);
            if (/zip/i.test(epLink.text())) return;
            const epUrl = epLink.attr('href');
            if (!epUrl) return;
            const key = seasonNum + ':' + e;
            const list = episodesMap.get(key) ?? [];
            list.push(epUrl);
            episodesMap.set(key, list);
            e++;
          });
        } catch {
          // Skip failing season button, mirrors Kotlin's per-button try/catch.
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

  const dlLinks = $('a.dl').toArray();
  const resolved = await Promise.all(
    dlLinks.map(async (node): Promise<string | null> => {
      try {
        let href = $(node).attr('href') ?? '';
        if (!href) return null;
        if (!href.includes('fastdlserver')) {
          const id = extractId(href);
          if (id) href = await bypass(id);
        }
        return href;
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
  for (const { source } of sources) {
    if (isDirectStreamUrl(source)) {
      streams.push(directToStream(source, MAIN_URL + '/'));
      continue;
    }
    try {
      const extracted = await extractStream(source, MAIN_URL + '/');
      streams.push(...extracted);
    } catch {
      console.warn('[BollyFlix] unsupported host, skipping: ' + source);
    }
  }
  return streams;
}

export const bollyflixScraper: ProviderScraper = {
  id: ID,
  name: 'BollyFlix',
  language: 'hi',
  types: ['Movie', 'TvSeries', 'AsianDrama', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
