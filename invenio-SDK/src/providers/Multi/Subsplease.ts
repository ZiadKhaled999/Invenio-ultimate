// Port of kotlin-source/Multi/Subsplease.kt
// (class Subsplease, display name "Subsplease").
//
// Faithfully ported: getMainPage (/api/?f=latest schedule map), search
// (/api/?f=search), load (show page sid => /api/?f=show episode map with
// downloads-JSON data, sorted desc), loadLinks (downloads[] {res,
// magnet} entries).
//
// Port-arounds:
// - Kotlin emits ExtractorLinkType.MAGNET links; TS StreamResult.type is
//   'hls' | 'mp4' only, so magnet URIs CANNOT be represented. They are
//   skipped with console.warn. Consequently loadLinks() returns [] until
//   the SDK gains a magnet/torrent stream type — documented, not hidden.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - otherName/score/year from load(): LoadResult has no such fields,
//   dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Subsplease';
const PROVIDER_NAME = 'Subsplease';

const MAIN_URL = 'https://subsplease.org';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface LatestEntry {
  page?: string;
  episode?: string;
  show?: string;
  image_url?: string;
}

interface ShowEpisode {
  episode?: string;
  downloads?: Array<{ res?: string; magnet?: string }>;
}

function posterOf(imageUrl?: string): string | undefined {
  if (!imageUrl) return undefined;
  return imageUrl.startsWith('http') ? imageUrl : `${MAIN_URL}${imageUrl}`;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await axios.get<string>(url, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const text = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  return JSON.parse(text) as unknown;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const json = (await fetchJson(
    `${MAIN_URL}/api/?f=latest&tz=Europe/Istanbul&p=${page}`,
  )) as Record<string, LatestEntry>;
  return Object.entries(json ?? {}).map(([key, value]) => ({
    name: `${value.show ?? key} - ${value.episode ?? ''}`.trim(),
    url: `${MAIN_URL}/shows/${(value.page ?? '').replace(/^\/+|\/+$/g, '')}/`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster: posterOf(value.image_url),
  }));
}

async function search(query: string): Promise<MediaResult[]> {
  const json = (await fetchJson(
    `${MAIN_URL}/api/?f=search&tz=Europe/Istanbul&s=${encodeURIComponent(query)}`,
  )) as Record<string, LatestEntry>;
  const seen = new Set<string>();
  const results: MediaResult[] = [];
  for (const [key, value] of Object.entries(json ?? {})) {
    const href =
      value.page?.startsWith('http') === true ? value.page : `${MAIN_URL}/shows/${value.page ?? ''}/`;
    if (!href || seen.has(href)) continue;
    seen.add(href);
    results.push({
      name: value.show ?? key,
      url: href,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Anime',
      poster: posterOf(value.image_url),
    });
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const $ = cheerio.load(typeof res.data === 'string' ? res.data : String(res.data ?? ''));

  const title = $('h1.entry-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div#secondary img').first().attr('src');
  const synopsis = $('div.series-syn p').first().text().trim() || undefined;
  const sid = $('table#show-release-table').first().attr('sid');
  if (!sid) throw new Error(`[${PROVIDER_ID}] no show id found at ${url}`);

  const showRes = await axios.get<string>(`${MAIN_URL}/api/?f=show&tz=Europe/Istanbul&sid=${sid}`, {
    headers: { ...HEADERS, 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json', Referer: url },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const showText = typeof showRes.data === 'string' ? showRes.data : String(showRes.data ?? '');
  const episodesObj = (JSON.parse(showText) as { episode?: Record<string, ShowEpisode> }).episode ?? {};

  const episodes: Episode[] = [];
  for (const epData of Object.values(episodesObj)) {
    const epString = epData.episode ?? '';
    const epNum = parseInt(epString.split('v')[0]?.trim() ?? '', 10);
    if (!epNum) continue;
    episodes.push({
      season: 1,
      episode: epNum,
      name: `Episode ${epString}`,
      url,
      data: JSON.stringify(epData.downloads ?? []),
    });
  }
  episodes.sort((a, b) => b.episode - a.episode);

  return {
    url,
    title,
    description: synopsis,
    poster: poster ? new URL(poster.trim(), url).href : undefined,
    data: url,
    type: 'Anime',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let downloads: Array<{ res?: string; magnet?: string }>;
  try {
    downloads = JSON.parse(data) as Array<{ res?: string; magnet?: string }>;
  } catch {
    return [];
  }
  if (!Array.isArray(downloads)) return [];
  // StreamResult supports only hls/mp4 — magnet URIs are unrepresentable.
  for (const item of downloads) {
    if (item?.magnet) {
      console.warn(`[${PROVIDER_ID}] magnet skipped (no magnet stream type): ${item.res ?? ''}`.trim());
    }
  }
  return [];
}

export const subspleaseScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
