// Port of kotlin-source/Arabic/Replaymatch.kt
// (class FullMatchShowsProvider, display name "FullMatchShows").
//
// Faithfully ported: getMainPage (Latest Matches + all 22 league
// sections), search (dual ?s=/search/ patterns, first-non-empty wins),
// load (Movie-only with related recommendations), loadLinks (iframe +
// a.myButton via pl.init("...") m3u8 regex else extractStream).
//
// Port-arounds:
// - Kotlin lang is "en" despite the Arabic/ folder; kept as 'en'.
// - Android Context/SharedPreferences category toggles have no TS
//   equivalent; all 22 league sections are always enabled.
// - Kotlin async/awaitAll fan-out => TS sequential for-loop with
//   try/catch (search tries both URL patterns in order).
// - Score/tags/actors from load(): LoadResult has no such fields,
//   dropped (recommendations also dropped — LoadResult has no field).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'FullMatchShows';
const PROVIDER_NAME = 'FullMatchShows';

const MAIN_URL = 'https://fullmatchshows.com';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const LEAGUE_PATHS: string[] = [
  'premier-league/show_eng_premier',
  'championship/show_eng_championship',
  'fa-cup/show_eng_fa_cup',
  'carabao-cup/show_eng_carabao',
  'la-liga/show_spa_liga',
  'copa-del-rey/show_spa_copa',
  'serie-a/show_ita_serie_a',
  'coppa-italia/show_ita_coppa',
  'dfb-pokal/show_ger_pokal',
  'bundesliga/show_ger_bundesliga',
  'eredivisie/show_ned_eredivisie',
  'champions-league/show_eur_champions',
  'europa-league/show_eur_europa',
  'nations-league/show_eur_nations',
  'super-cup/show_eur_super_cup',
  'friendly-match/show_int_friendly',
  'club-friendlies/show_int_club_friendly',
  'world-cup-qualifiers/show_int_wc_qualifiers',
  'africa-cup/show_ext_africa',
  'liga-portugal/show_ext_portugal',
  'saudi-pro-league/show_ext_saudi',
  'turkish-super-lig/show_ext_turkish',
];

function fixUrl(href: string | undefined, base: string = MAIN_URL): string {
  if (!href) return base;
  const s = href.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/')) return `${base}${s}`;
  return `${base}/${s}`;
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parsePostItems($: cheerio.CheerioAPI, root: AnyNode | undefined): MediaResult[] {
  const out: MediaResult[] = [];
  const scope = root ? $(root) : $.root();
  scope.find('ul#posts-container li.post-item').each((_, el) => {
    const a = $(el).find('h2.post-title a').first();
    const href = a.attr('href');
    const title = a.text().trim();
    if (!href || !title) return;
    const img = $(el).find('a.post-thumb img').first();
    const poster = img.attr('src')?.trim() || undefined;
    out.push({
      name: title,
      url: fixUrl(href),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? fixUrl(poster) : undefined,
    });
  });
  return out;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  try {
    const url = page > 1 ? `${MAIN_URL}/page/${page}/` : MAIN_URL;
    const $ = cheerio.load(await fetchHtml(url));
    results.push(...parsePostItems($, undefined));
  } catch {
    // Latest section is best-effort.
  }
  for (const league of LEAGUE_PATHS) {
    try {
      const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/leagues/${league}/`));
      results.push(...parsePostItems($, undefined).slice(0, 10));
    } catch {
      // Skip failed league sections.
    }
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const encoded = encodeURIComponent(query);
  const candidates =
    page > 1
      ? [`${MAIN_URL}/page/${page}/?s=${encoded}`, `${MAIN_URL}/search/${encoded}/page/${page}/`]
      : [`${MAIN_URL}/?s=${encoded}`, `${MAIN_URL}/search/${encoded}/`];
  for (const url of candidates) {
    try {
      const $ = cheerio.load(await fetchHtml(url));
      const items = parsePostItems($, undefined);
      if (items.length > 0) return items;
    } catch {
      // Try the next pattern.
    }
  }
  return [];
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1.post-title.entry-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('figure.single-featured-image img').first().attr('src')?.trim() || undefined;
  const description =
    $('div.entry-content.entry.clearfix p')
      .toArray()
      .map((el) => $(el).text().trim())
      .filter(Boolean)
      .join('\n') || undefined;
  return {
    url,
    title,
    description,
    poster: poster ? fixUrl(poster) : undefined,
    data: url,
    type: 'Movie',
  };
}

async function processUrlForM3u8(
  target: string,
  referer: string,
  streams: StreamResult[],
): Promise<boolean> {
  let html = '';
  try {
    html = await fetchHtml(target, referer);
  } catch {
    return false;
  }
  const m3u8 = /pl\.init\(['"](.*?)['"]\)/.exec(html)?.[1];
  if (m3u8) {
    const streamUrl = m3u8.startsWith('//') ? `https:${m3u8}` : m3u8;
    streams.push({
      url: streamUrl,
      quality: '720p',
      type: 'hls',
      headers: { Referer: target },
      subtitles: [],
      provider: PROVIDER_ID,
    });
    return true;
  }
  try {
    const extracted = await extractStream(target, referer);
    for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    return extracted.length > 0;
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
    return false;
  }
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data));
  const targets: Array<{ url: string; name: string }> = [];
  $('iframe[src]').each((_, el) => {
    const src = $(el).attr('src')?.trim() ?? '';
    if (!src || src.includes('facebook.com') || src.includes('google')) return;
    targets.push({ url: fixUrl(src), name: 'Direct Stream' });
  });
  $('a.myButton[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim() ?? '';
    if (!href || href === data) return;
    targets.push({ url: fixUrl(href), name: $(el).text().trim() || 'Direct Stream' });
  });
  const streams: StreamResult[] = [];
  for (const t of targets) {
    await processUrlForM3u8(t.url, data, streams);
  }
  return streams;
}

export const replaymatchScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
