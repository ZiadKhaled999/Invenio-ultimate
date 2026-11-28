// Port of kotlin-source/Hindi/MoviesDriveProvider.kt
// (class MoviesDriveProvider, display name "MoviesDrive").
//
// Faithfully ported: getMainPage (plain HTTP + cheerio), search via
// search.php JSON, load() with the series/movie split (h5 > a button pages,
// HubCloud/GDFlix link harvesting, aiometa enrichment), and loadLinks which
// routes every harvested source through extractStream() — the TS equivalent
// of Kotlin loadExtractor(), including the GDFlix/HubCloud branches, since
// no dedicated GDFlix/HubCloud extractor exists in src/extractors.
//
// Port-arounds:
// - Companion basemainUrl (urls.json override): replaced with a lazy,
//   best-effort fetch of the same urls.json cached in-process; falls back to
//   the Kotlin default mainUrl on any failure.
// - aiometadata enrichment (cast/genre/rating/year/background/episode titles):
//   LoadResult has no score/tags/actors/background fields, so only
//   description, poster and episode name/thumbnail hints that fit the TS
//   contract are kept; the metadata fetch is best-effort and skipped when the
//   IMDb id cannot be parsed.
// - Score/actors/tags from load(): LoadResult has no such fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'MoviesDriveProvider';
const PROVIDER_NAME = 'MoviesDrive';

const MAIN_URL = 'https://moviesdrive.forum';
const URLS_JSON = 'https://raw.githubusercontent.com/SaurabhKaperwan/Utils/refs/heads/main/urls.json';
const AIOMETA_URL = 'https://aiometadata.elfhosted.com/stremio/9197a4a9-2f5b-4911-845e-8704c520bdf7/meta';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

let cachedMainUrl: string | null = null;

async function getMainUrl(): Promise<string> {
  if (cachedMainUrl) return cachedMainUrl;
  try {
    const res = await axios.get<Record<string, unknown>>(URLS_JSON, {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    });
    const override = res.data?.['moviesdrive'];
    if (typeof override === 'string' && override.trim()) {
      cachedMainUrl = override.trim();
      return cachedMainUrl;
    }
  } catch {
    // Fall through to the default.
  }
  cachedMainUrl = MAIN_URL;
  return cachedMainUrl;
}

/** Port of CloudStream's fixUrl: resolve a possibly-relative href against a base. */
function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      'User-Agent': UA,
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

// ---------------------------------------------------------------------------
// JSON shapes
// ---------------------------------------------------------------------------

interface EpisodeLink {
  source: string;
}

interface SeriesEpisodeIndexEntry {
  season: number;
  episode: number;
  sources: EpisodeLink[];
}

interface SeriesIndex {
  episodes: SeriesEpisodeIndexEntry[];
}

interface MSearchHit {
  document?: {
    permalink?: string;
    post_thumbnail?: string;
    post_title?: string;
  };
}

interface MSearchResponse {
  hits?: MSearchHit[];
}

interface AioEpisodeDetails {
  name?: string | null;
  title?: string | null;
  season?: number | null;
  episode?: number | null;
  overview?: string | null;
  thumbnail?: string | null;
}

interface AioMeta {
  name?: string | null;
  description?: string | null;
  poster?: string | null;
  background?: string | null;
}

interface AioResponse {
  meta?: (AioMeta & { videos?: AioEpisodeDetails[] | null }) | null;
}

// ---------------------------------------------------------------------------
// getMainPage / search
// ---------------------------------------------------------------------------

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const base = await getMainUrl();
  const html = await fetchHtml(`${base}/page/${page}`, base);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('#moviesGridMain > a').each((_, el) => {
    const anchor = $(el);
    const title = anchor.find('p').text().trim().replace(/^Download\s+/i, '');
    const href = anchor.attr('href');
    if (!title || !href) return;
    const result: MediaResult = {
      name: title,
      url: resolveUrl(href, base),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
    };
    const poster = anchor.find('img').attr('src');
    if (poster) result.poster = resolveUrl(poster, base);
    results.push(result);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const base = await getMainUrl();
  const res = await axios.get<MSearchResponse | string>(`${base}/search.php`, {
    params: { q: query, page },
    headers: { 'User-Agent': UA, Referer: base },
    timeout: TIMEOUT,
  });
  const body: MSearchResponse =
    typeof res.data === 'string' ? (JSON.parse(res.data) as MSearchResponse) : (res.data ?? {});
  const hits = Array.isArray(body.hits) ? body.hits : [];
  return hits
    .filter((hit) => hit?.document?.post_title && hit.document.permalink)
    .map((hit) => {
      const doc = hit.document as { permalink: string; post_thumbnail?: string; post_title: string };
      const result: MediaResult = {
        name: doc.post_title,
        url: base + doc.permalink,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Movie',
      };
      if (doc.post_thumbnail) result.poster = doc.post_thumbnail;
      return result;
    });
}

// ---------------------------------------------------------------------------
// load
// ---------------------------------------------------------------------------

function addToEpisodesMap(
  map: Map<string, EpisodeLink[]>,
  season: number,
  episode: number,
  epUrl: string,
): void {
  if (!epUrl) return;
  const key = `${season}:${episode}`;
  const current = map.get(key);
  if (current) current.push({ source: epUrl });
  else map.set(key, [{ source: epUrl }]);
}

async function load(url: string): Promise<LoadResult> {
  const base = await getMainUrl();
  const html = await fetchHtml(url, base);
  const $ = cheerio.load(html);

  let title = $('title').text().trim().replace(/^Download\s+/i, '') || url;
  let posterUrl = $('main > p > img').attr('src') ?? '';
  const imdbUrl = $('a[href*="imdb"]').attr('href') ?? '';
  const imdbId = imdbUrl.split('title/')[1]?.split('/')[0] ?? '';

  const isSeries =
    /episode/i.test(title) || /season\s*\d+/i.test(title) || /series/i.test(title);
  const tvtype = isSeries ? 'series' : 'movie';

  // Best-effort metadata enrichment (mirrors the Kotlin aiometa call).
  let meta: (AioMeta & { videos?: AioEpisodeDetails[] | null }) | null = null;
  if (imdbId) {
    try {
      const res = await axios.get<AioResponse | string>(`${AIOMETA_URL}/${tvtype}/${imdbId}.json`, {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
      });
      const body: AioResponse =
        typeof res.data === 'string' ? (JSON.parse(res.data) as AioResponse) : (res.data ?? {});
      if (body?.meta) {
        meta = body.meta;
        if (meta.name) title = meta.name;
        if (meta.poster) posterUrl = meta.poster;
      }
    } catch {
      // Enrichment is optional; continue with scraped values.
    }
  }
  const description = meta?.description ?? undefined;
  const poster = posterUrl ? resolveUrl(posterUrl, url) : undefined;

  if (isSeries) {
    const episodesMap = new Map<string, EpisodeLink[]>();
    const buttons = $('h5 > a')
      .toArray()
      .filter((a) => !$(a).text().toLowerCase().includes('zip'));

    for (const button of buttons) {
      const btnEl = $(button);
      const mainTitle = btnEl.parent()?.prev().text() ?? '';
      const realSeason = parseInt(/(?:Season |S)(\d+)/.exec(mainTitle)?.[1] ?? '0', 10) || 0;
      const episodeLink = resolveUrl(btnEl.attr('href'), url);
      let docHtml: string;
      try {
        docHtml = await fetchHtml(episodeLink, url);
      } catch {
        continue;
      }
      const doc = cheerio.load(docHtml);
      let elements = doc('span')
        .toArray()
        .filter((el) => /ep/i.test(doc(el).text()));
      if (elements.length === 0) {
        elements = doc('a')
          .toArray()
          .filter((el) => /hubcloud|gdflix/i.test(doc(el).text() + ' ' + (doc(el).attr('href') ?? '')));
      }
      let e = 1;
      for (const element of elements) {
        const el = doc(element);
        if (element.tagName === 'span') {
          const epMatch = /Ep(\d{2})/.exec(el.toString());
          if (epMatch?.[1]) {
            const parsed = parseInt(epMatch[1], 10);
            if (!Number.isNaN(parsed)) e = parsed;
          }
          let hTag = el.parent()?.next();
          while (
            hTag !== undefined &&
            hTag.length > 0 &&
            /hubcloud|gdflix|gdlink/i.test(hTag.text() ?? '')
          ) {
            const epUrl = hTag.find('a').first().attr('href')?.toString() ?? '';
            addToEpisodesMap(episodesMap, realSeason, e, epUrl);
            hTag = hTag.next();
          }
          e++;
        } else {
          const epUrl = el.attr('href') ?? '';
          addToEpisodesMap(episodesMap, realSeason, e, epUrl);
          e++;
        }
      }
      e = 1;
    }

    const videos = meta?.videos ?? [];
    const episodes: Episode[] = [];
    const index: SeriesIndex = { episodes: [] };
    for (const [key, sources] of episodesMap) {
      const [seasonStr, episodeStr] = key.split(':');
      const season = parseInt(seasonStr ?? '0', 10) || 0;
      const episode = parseInt(episodeStr ?? '0', 10) || 0;
      const episodeInfo = videos.find((v) => v.season === season && v.episode === episode);
      const data = JSON.stringify(sources);
      const ep: Episode = { season, episode, data };
      const epName = episodeInfo?.name ?? episodeInfo?.title ?? undefined;
      if (epName) ep.name = epName;
      episodes.push(ep);
      index.episodes.push({ season, episode, sources });
    }
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    index.episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);

    const result: LoadResult = {
      url,
      title,
      data: JSON.stringify(index),
      type: 'TvSeries',
      episodes,
    };
    if (poster) result.poster = poster;
    if (description) result.description = description;
    return result;
  }

  const buttons = $('h5 > a').toArray();
  const sources: EpisodeLink[] = [];
  for (const button of buttons) {
    const link = resolveUrl($(button).attr('href'), url);
    let docHtml: string;
    try {
      docHtml = await fetchHtml(link, url);
    } catch {
      continue;
    }
    const doc = cheerio.load(docHtml);
    doc('a').each((_, inner) => {
      const href = doc(inner).attr('href') ?? '';
      if (/hubcloud|gdflix|gdlink/i.test(href)) sources.push({ source: href });
    });
  }
  const result: LoadResult = {
    url,
    title,
    data: JSON.stringify(sources),
    type: 'Movie',
  };
  if (poster) result.poster = poster;
  if (description) result.description = description;
  return result;
}

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------

function resolveSources(data: string, season?: number, episode?: number): EpisodeLink[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return [];
  }
  if (Array.isArray(parsed)) {
    return (parsed as Array<Partial<EpisodeLink>>).filter(
      (s): s is EpisodeLink => typeof s?.source === 'string' && s.source.length > 0,
    );
  }
  if (typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as SeriesIndex).episodes)) {
    const entries = (parsed as SeriesIndex).episodes;
    if (season !== undefined || episode !== undefined) {
      const match = entries.find(
        (en) =>
          (season === undefined || en.season === season) &&
          (episode === undefined || en.episode === episode),
      );
      return match?.sources ?? [];
    }
    return entries.flatMap((en) => en.sources ?? []);
  }
  return [];
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  const sources = resolveSources(data, season, episode);
  const streams: StreamResult[] = [];
  for (const { source } of sources) {
    // Port of Kotlin loadExtractor(url): route every host (including the
    // Kotlin GDFlix()/HubCloud() branches, which have no dedicated TS
    // extractor) through the generic extractor and skip unsupported hosts.
    try {
      const base = cachedMainUrl ?? MAIN_URL;
      const extracted = await extractStream(source, base);
      for (const stream of extracted) streams.push({ ...stream, provider: PROVIDER_ID });
    } catch {
      console.warn(`[MoviesDrive] unsupported host, skipping: ${source}`);
    }
  }
  return streams;
}

export const moviesDriveScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'hi',
  types: ['Movie', 'TvSeries', 'AsianDrama', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
