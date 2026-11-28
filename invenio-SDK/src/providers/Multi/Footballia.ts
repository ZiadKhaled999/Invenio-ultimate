// Port of kotlin-source/Multi/Footballia.kt
// (class Footballia, display name "Footballia").
//
// Faithfully ported: getMainPage (category tables w/ reverse-pagination),
// search (search_by_team JSON -> top-3 team match lists), load (Video("...")
// base64 script + "file"/"video" fallbacks; 2-video => TvSeries halves),
// loadLinks (data is already a direct video URL => single direct stream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) not used by loadLinks (direct newExtractorLink);
//   TS returns the direct URL inline (.m3u8 => hls, else mp4).
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Actors/trailer/score/duration/recommendations from load(): LoadResult
//   has no such fields, dropped.
// - The hardcoded `_footballia_session` Cookie from Kotlin load() is kept
//   verbatim; it is an expiring session credential and may stop working.
// - TS getMainPage(page?) flattens the first enabled category only; the
//   Kotlin plugin-gated category list (FootballiaPlugin, not in snapshot)
//   is replaced with the static default category set.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Footballia';
const PROVIDER_NAME = 'Footballia';

const MAIN_URL = 'https://footballia.net';
const TIMEOUT = 10000;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0';

// Hardcoded session cookie carried over from the Kotlin source. Expiring
// credential — the site may reject it at any time (then load() fails).
const SESSION_COOKIE =
  'request_method=POST; _footballia_session=SWdnUGxYRlFvNVRWb2VFS0pac2gyRVY4VDBEZ1VzbExOZ1hYbXdYeUdYQ1lBUmFmSzNEZG1rSFhQM3NyVFFyYVNsRDY5VEROSTdNLzVaN3dyekMxQkZJWUZhaFErNXJTWE1CcEpLaERrMUgxcThvdmkwREIzRGZXNE5RVGZkeHNMdE9vSERBUHRpWDluOW9IT29jaXFIbmMxZ2VGSER6NFFVMWxWNmNKeW5mVDlDeitCaS92NDA3UmI0OVpSR1dtUlBWNVJnNUQzMm9Bc0wyeGZCcnlKeG9FekxqZ1ppbmVRMFpnTTVSdVNEOGxPc2xpWE5wMVYyR1E3TlZReEZ4VEZhZDhheVB0WWk3cTh4MHFxdHJLQUNoTFZrQnQ5T3NIK2FBdzUrMjk5ejZoVzE2cWpOejFwWS9vcUtWcXAxeGNZVG9GVWgvaHFaL3puM2VQVGc5L0dJOVhFM3kzTUNNaUxVOTk0TUVUQy9oRW1GTG1BUUNPT1BveE1HNWlsczFjQkthL0FjUEE2L243QkNFVXl3TGdOdz09LS04Ui9hVThzeVZKVUY0VDF1Uk5CU1FnPT0%3D--c8c42649118bbd95d55667e5f813d54d7815a680';

const DEFAULT_CATEGORIES: Array<{ path: string; name: string }> = [
  { path: 'matches', name: 'Matches' },
  { path: 'teams', name: 'Teams' },
  { path: 'competitions', name: 'Competitions' },
];

interface FootballiaTeam {
  name: string;
  slug: string;
  logo_medium?: string;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string, withSession = false): Promise<string> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    Referer: referer ?? `${MAIN_URL}/`,
  };
  if (withSession) headers['Cookie'] = SESSION_COOKIE;
  const res = await axios.get<string>(url, { headers, timeout: TIMEOUT, responseType: 'text' });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function rowToResult($: cheerio.CheerioAPI, el: unknown): MediaResult | null {
  const row = $(el as never);
  const date = row.find('td.playing_date.hidden-xs').first().text().trim();
  const anchor = row.find('div.hidden-md.hidden-lg a').first();
  const title = anchor.text().trim();
  const href = anchor.attr('href');
  if (!href || !title) return null;
  const poster = row.find('span.logo img').first().attr('src');
  return {
    name: date ? `${title} - ${date}` : title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const section = DEFAULT_CATEGORIES[0];
  const probe = cheerio.load(await fetchHtml(`${MAIN_URL}/tr/${section.path}`, `${MAIN_URL}/tr/${section.path}`));
  const lastPageText = probe('ul.pagination li:not(.next)').last().find('a').first().text().trim();
  const lastPage = parseInt(lastPageText, 10) || 1;
  const actualPage = Math.max(1, lastPage - page + 1);
  const $ = cheerio.load(
    await fetchHtml(`${MAIN_URL}/tr/${section.path}?page=${actualPage}`, `${MAIN_URL}/tr/${section.path}`),
  );
  const results: MediaResult[] = [];
  $('div.search-results div.tab-content tbody tr').each((_, el) => {
    const item = rowToResult($, el);
    if (item) results.push(item);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const res = await axios.get<string>(`${MAIN_URL}/search_by_team?name=${encodeURIComponent(query)}`, {
    headers: {
      'User-Agent': UA,
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      Referer: `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const text = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  let teams: FootballiaTeam[];
  try {
    teams = JSON.parse(text) as FootballiaTeam[];
  } catch {
    return [];
  }
  if (!Array.isArray(teams) || teams.length === 0) return [];

  const results: MediaResult[] = [];
  for (const team of teams.slice(0, 3)) {
    if (!team?.slug) continue;
    const teamUrl = resolveUrl(`/tr/teams/${team.slug}`, MAIN_URL);
    try {
      const $ = cheerio.load(await fetchHtml(`${teamUrl}?page=${page}`, teamUrl));
      $('div.search-results div.tab-content tbody tr').each((_, el) => {
        const item = rowToResult($, el);
        if (item) results.push(item);
      });
    } catch {
      console.warn(`[${PROVIDER_ID}] team page failed, skipping: ${teamUrl}`);
    }
  }
  return results;
}

function base64Decode(s: string): string {
  try {
    return Buffer.from(s, 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url, true));
  const scriptText = $('script:contains("new Video")').first().html() ?? '';

  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('meta[property="og:image"]').first().attr('content');
  const description = $('meta[property="og:description"]').first().attr('content') || undefined;
  const yearText = $('div.extra span.C a').first().text().trim();

  let video = /Video\("([^"]*)"\)/i.exec(scriptText)?.[1]?.replace(/\\n/g, '') ?? '';
  if (video) video = base64Decode(video);

  if (!video) {
    const files = [...scriptText.matchAll(/"file":"([^"]*)"/gi)]
      .map((m) => base64Decode((m[1] ?? '').replace(/\\n/g, '')))
      .filter((v) => v);
    if (files.length === 2) {
      const episodes: Episode[] = (files as string[]).map((videoUrl, index) => ({
        season: 1,
        episode: index + 1,
        name: index === 0 ? 'First Half' : 'Second Half',
        url,
        data: videoUrl,
      }));
      return {
        url,
        title,
        description,
        poster: poster ? resolveUrl(poster, url) : undefined,
        year: parseInt(yearText, 10) || undefined,
        data: JSON.stringify(files),
        type: 'TvSeries',
        episodes,
      };
    } else if (files.length === 1) {
      video = (files as string[])[0] ?? '';
    } else {
      const encoded = /"video":"([^"]*)"/i.exec(scriptText)?.[1]?.replace(/\\n/g, '') ?? '';
      if (encoded) video = base64Decode(encoded);
    }
  }

  if (!video) throw new Error(`[${PROVIDER_ID}] no video found at ${url}`);
  return {
    url,
    title,
    description,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: parseInt(yearText, 10) || undefined,
    data: video,
    type: 'Live',
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let videoUrl = data;
  try {
    const parsed: unknown = JSON.parse(data);
    if (Array.isArray(parsed)) {
      const files = parsed as string[];
      const idx = season !== undefined && episode !== undefined ? episode - 1 : 0;
      videoUrl = files[idx] ?? files[0] ?? data;
    }
  } catch {
    videoUrl = data;
  }
  if (!/^https?:\/\//i.test(videoUrl)) throw new Error(`[${PROVIDER_ID}] no video URL in load data`);
  const isHls = /\.m3u8(\?|#|$)/i.test(videoUrl);
  return [
    {
      url: videoUrl,
      quality: 'Unknown',
      type: isHls ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const footballiaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
