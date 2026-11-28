// Port of kotlin-source/German/HDFilme.kt
// (open class HDFilme, display name "HDFilme").
//
// Faithfully ported: getMainPage (DLE content listing + recent sections),
// search (DLE search), load (detail page with season blocks via su-spoiler
// or direct stream link extraction), and loadLinks which routes each
// extracted URL through extractStream().
//
// Port-arounds:
// - Kotlin debugWarning => TS console.warn.
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin fixUrlNull => TS resolveUrlNull.
// - tags/actors/score/recommendations from load(): LoadResult has no such
//   fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'HDFilme';
const PROVIDER_NAME = 'HDFilme';

const MAIN_URL = 'https://hdfilme.my';
const STREAMS_SOURCE_HOST = 'meinecloud.click';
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

function resolveUrlNull(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  return resolveUrl(href, base);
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

function getImageAttr($: cheerio.CheerioAPI, el: AnyNode | null | undefined): string | null {
  if (!el) return null;
  const node = $(el);
  if (node.attr('data-src')) return node.attr('data-src') ?? null;
  if (node.attr('data-lazy-src')) return node.attr('data-lazy-src') ?? null;
  if (node.attr('srcset')) return (node.attr('srcset') ?? '').split(' ')[0] || null;
  return node.attr('src') ?? null;
}

function shortItemToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const anchor = $(el).find('a.movie-title').first();
  const href = anchor.attr('href');
  const title = anchor.text().trim();
  const posterUrl = resolveUrlNull(getImageAttr($, $(el).find('figure img').first().get(0)), MAIN_URL);
  if (!href || !title) return null;
  const metaList = $(el).find('div.meta > span').toArray();
  const year = metaList.length > 0 ? parseInt($(metaList[0]).text().trim(), 10) : undefined;
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: posterUrl ?? undefined,
    year: Number.isNaN(year ?? 0) ? undefined : year,
  };
}

function relatedToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const anchor = $(el).first();
  const href = anchor.attr('href');
  const title = anchor.attr('title');
  if (!href || !title) return null;
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: resolveUrlNull(getImageAttr($, anchor.find('figure img').first().get(0)), MAIN_URL) ?? undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/page/1/`, MAIN_URL);
  const $ = cheerio.load(html);
  const recommendations = $('#dle-content div.item')
    .toArray()
    .map((el) => shortItemToResult($, el))
    .filter((item): item is MediaResult => item !== null);

  const results: MediaResult[] = [...recommendations];
  $('section.top-filme').each((_, section) => {
    const items = $(section)
      .find('.listing a')
      .toArray()
      .map((el) => relatedToResult($, el))
      .filter((item): item is MediaResult => item !== null);
    results.push(...items);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await fetchHtml(
    `${MAIN_URL}/?story=${encodeURIComponent(query)}&do=search&subaction=search`,
    MAIN_URL
  );
  const $ = cheerio.load(html);
  return $('#dle-content div.item')
    .toArray()
    .map((el) => shortItemToResult($, el))
    .filter((item): item is MediaResult => item !== null);
}

async function extractStreamLinks(doc: cheerio.CheerioAPI): Promise<string[]> {
  const streams: string[] = [];

  // Try JS payload approach
  try {
    const streamsJsUrl = doc(`script[src*='${STREAMS_SOURCE_HOST}/ddl']`).first().attr('src');
    if (streamsJsUrl) {
      const resolvedJsUrl = resolveUrl(streamsJsUrl, MAIN_URL);
      const jsRes = await axios.get<string>(resolvedJsUrl, {
        headers: { 'User-Agent': UA, Referer: MAIN_URL },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const jsText = typeof jsRes.data === 'string' ? jsRes.data : String(jsRes.data ?? '');
      const linkRegex = /'(http[^']+)'/g;
      let match: RegExpExecArray | null;
      while ((match = linkRegex.exec(jsText)) !== null) {
        streams.push(resolveUrl(match[1], MAIN_URL));
      }
    }
  } catch (e) {
    console.warn('[HDFilme] Could not load streams JS!');
  }

  // Try iframe approach
  try {
    const iframeSrc = doc(`iframe[src*='${STREAMS_SOURCE_HOST}/movie']`).first().attr('src');
    if (iframeSrc) {
      const htmlLinksUrl = resolveUrl(iframeSrc, MAIN_URL);
      const iframeHtml = await fetchHtml(htmlLinksUrl);
      const $iframe = cheerio.load(iframeHtml);
      $iframe('._player-mirrors li').each((_, li) => {
        const link = $iframe(li).attr('data-link');
        if (link) streams.push(resolveUrl(link, MAIN_URL));
      });
    }
  } catch (e) {
    console.warn('[HDFilme] Could not load streams IFrame!');
  }

  return streams;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, MAIN_URL);
  const $ = cheerio.load(html);

  const details = $('section.detail');
  const title = details.find('.info h1').text().replace('hdfilme', '').trim();
  if (!title) {
    throw new Error(`Failed to load title from ${url}`);
  }
  const posterUrl = resolveUrlNull(getImageAttr($, details.find('figure img').first().get(0)), url);
  const meta = details.find('h1 + div span:not(.divider)').toArray();
  const year = meta.length > 3 ? parseInt($(meta[3]).text().trim(), 10) : undefined;
  const description = $('section:has(> h2) > div > p').first().text().trim() || undefined;

  // Check for series (su-spoiler blocks)
  const seasons = $('.su-spoiler').toArray();
  if (seasons.length > 0) {
    const episodes: Episode[] = [];
    for (let seasonIndex = 0; seasonIndex < seasons.length; seasonIndex++) {
      const season = $(seasons[seasonIndex]);
      const seasonEpisodes: string[][] = [];
      let currentEpisodeLinks: string[] = [];

      season.find('.su-spoiler-content > *').each((_, item) => {
        const $item = $(item);
        if ($item.is('br')) {
          seasonEpisodes.push(currentEpisodeLinks);
          currentEpisodeLinks = [];
        } else if ($item.is('a')) {
          const streamLink = resolveUrl($item.attr('href'), url);
          currentEpisodeLinks.push(streamLink);
        }
      });
      if (currentEpisodeLinks.length > 0) seasonEpisodes.push(currentEpisodeLinks);

      seasonEpisodes.forEach((links, index) => {
        episodes.push({
          season: seasonIndex + 1,
          episode: index + 1,
          name: title,
          data: JSON.stringify({ links: links }),
        });
      });
    }

    return {
      url,
      title,
      data: JSON.stringify({ episodesData: url }),
      type: 'TvSeries',
      episodes,
      poster: posterUrl ?? undefined,
      description,
      year: Number.isNaN(year ?? 0) ? undefined : year,
    };
  }

  // Movie
  const streams = await extractStreamLinks($);
  return {
    url,
    title,
    poster: posterUrl ?? undefined,
    year: Number.isNaN(year ?? 0) ? undefined : year,
    description,
    data: JSON.stringify({ links: streams }),
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let parsed: { links?: string[] };
  try {
    parsed = JSON.parse(data);
  } catch {
    return [];
  }
  const links: string[] = parsed.links ?? [];

  const streams: StreamResult[] = [];
  for (const link of links) {
    const resolvedLink = resolveUrl(link, MAIN_URL);
    try {
      const extracted = await extractStream(resolvedLink, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[HDFilme] unsupported host, skipping: ${resolvedLink}`);
    }
  }
  return streams;
}

export const hdfilmeScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
