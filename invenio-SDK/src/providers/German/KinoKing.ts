// Port of kotlin-source/German/KinoKing.kt
// (open class KinoKing, display name "KinoKing").
//
// Faithfully ported: getMainPage (series + movies ref sections), search,
// load (movie.php vs series.php path, with JSON-LD episode data embedded in
// the last <script>), and loadLinks which extracts iframe srcs from either
// the inline HTML or follows the link directly.
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin Score.from => dropped (LoadResult has no score field).
// - Kotlin addTMDbId => dropped (LoadResult has no such field).
// - Kotlin addDate => dropped (LoadResult has no date field).
// - Kotlin Jsoup.parse(iframeCode) => TS cheerio.load(iframeCode).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'KinoKing';
const PROVIDER_NAME = 'KinoKing';

const MAIN_URL = 'https://kinoking.cc';
const TMDB_IMAGE_URL = 'https://image.tmdb.org/t/p/w500';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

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
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function fixJsonUrl(url: string): string {
  return url.replace(/\\\//g, '/');
}

interface KinoEpisode {
  id: unknown;
  series_id: number;
  tmdb_series_id?: number | null;
  season_number: number;
  episode_number: number;
  name: string;
  overview?: string | null;
  air_date?: string | null;
  still_path?: string | null;
  vote_average?: string | null;
  runtime: number;
  video_links?: string | null;
  link_count: number;
}

function parseYear(spans: string[]): number | undefined {
  const nums = spans.map((s) => parseInt(s.trim(), 10)).filter((n) => !Number.isNaN(n) && n > 1900);
  return nums[0];
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/index.php`);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];

  $('#seriesRef > div, #moviesRef > div').each((_, el) => {
    const node = $(el);
    const title = node.attr('data-title')?.trim() ?? '';
    const type = node.attr('data-type') ?? '';
    const id = node.attr('data-id') ?? '';
    const poster = node.attr('data-img') ?? '';
    if (!title || !id) return;
    results.push({
      name: title,
      url: `${MAIN_URL}/${type === 'series' ? 'series' : 'movie'}.php?id=${id}`,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: type === 'series' ? 'TvSeries' : 'Movie',
      poster: resolveUrl(poster, MAIN_URL),
    });
  });

  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/index.php?search=${encodeURIComponent(query)}`);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];

  $('main div#ajax-grid-container > div').each((_, el) => {
    const node = $(el);
    const title = node.attr('data-title')?.trim() ?? '';
    const type = node.attr('data-type') ?? '';
    const id = node.attr('data-id') ?? '';
    const poster = node.attr('data-img') ?? '';
    if (!title || !id) return;
    results.push({
      name: title,
      url: `${MAIN_URL}/${type === 'series' ? 'series' : 'movie'}.php?id=${id}`,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: type === 'series' ? 'TvSeries' : 'Movie',
      poster: resolveUrl(poster, MAIN_URL),
    });
  });

  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const urlObj = new URL(url);
  const tmdbId = urlObj.searchParams.get('id') ?? '';

  if (url.includes('movie.php')) {
    const doc = $('main');
    const title = doc.find('h1').first().text().trim();
    if (!title) throw new Error(`Failed to find movie title for ${url}`);

    const plot = doc.find('> div:last-child > p').text().trim() || undefined;
    const poster = doc.find('> div:nth-child(2) img').first().attr('src');
    const spans = doc.find('div > p').toArray().map((p) => $(p).text().trim());
     const year = parseYear(spans);

     const links = doc
      .find('a')
      .toArray()
      .map((a) => $(a).attr('href'))
      .filter((href): href is string => !!href && href.startsWith('?id='))
      .map((queryArgs) => `${url.split('?')[0]}${queryArgs}`);

    return {
      url,
      title,
      description: plot,
      poster,
      year,
      data: JSON.stringify(links),
      type: 'Movie',
    };
  }

  // Series
  const metaInfo = $('section.bento-card');
  const title = metaInfo.find('h2').text().trim() || url;
  const plot = metaInfo.find('p').text().trim() || undefined;
  const poster = metaInfo.find('img').first().attr('src');
  const spans = metaInfo.find('span').toArray().map((s) => $(s).text().trim());
  const year = parseYear(spans);

  const scriptText = $('script').last()?.text() ?? '';
  const allEpisodeDataStr = scriptText
    .replace(/.*?const allEpisodesData = /, '')
    .replace(/\n$/, '')
    .replace(/;$/, '');

  let episodes: KinoEpisode[] = [];
  try {
    episodes = JSON.parse(allEpisodeDataStr) as KinoEpisode[];
  } catch {
    // Could not parse episode data
  }

  const seriesEpisodes: Episode[] = episodes.map((ep) => ({
    data: JSON.stringify((ep.video_links?.split(',') ?? []).map(fixJsonUrl)),
    name: ep.name,
    season: ep.season_number,
    episode: ep.episode_number,
    posterUrl: ep.still_path ? `${TMDB_IMAGE_URL}${fixJsonUrl(ep.still_path)}` : undefined,
  }));

  return {
    url,
    title,
    description: plot,
    poster,
    year,
    data: JSON.stringify({ id: tmdbId, type: 'TvSeries' }),
    type: 'TvSeries',
    episodes: seriesEpisodes,
  };
}

async function loadLinks(data: string, _season?: number, _episode?: number): Promise<StreamResult[]> {
  let links: string[];
  try {
    const parsed = JSON.parse(data);
    links = Array.isArray(parsed) ? parsed : [];
  } catch {
    // Bare URL
    links = [data];
  }

  const streams: StreamResult[] = [];
  for (const link of links) {
    if (link.startsWith(MAIN_URL)) {
      // Movies: fetch the link and extract iframe code from the last script
      try {
        const linkHtml = await fetchHtml(link, MAIN_URL);
        const $link = cheerio.load(linkHtml);
        const scriptText = $link('script').last()?.text() ?? '';
        const iframeCode = scriptText
          .replace(/.*?target\.innerHTML = `/, '')
          .replace(/`$/, '');

        if (iframeCode) {
          const $iframe = cheerio.load(iframeCode);
          const streamLink = $iframe('iframe').first().attr('src');
          if (streamLink) {
            try {
              const extracted = await extractStream(streamLink, `${MAIN_URL}/`);
              for (const stream of extracted) {
                streams.push({ ...stream, provider: PROVIDER_ID });
              }
            } catch {
              console.warn(`[KinoKing] unsupported host, skipping: ${streamLink}`);
            }
          }
        }
      } catch {
        console.warn(`[KinoKing] failed to load movie page: ${link}`);
      }
    } else {
      // Series: direct loadExtractor
      try {
        const extracted = await extractStream(link, `${MAIN_URL}/`);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      } catch {
        console.warn(`[KinoKing] unsupported host, skipping: ${link}`);
      }
    }
  }
  return streams;
}

export const kinoKingScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
