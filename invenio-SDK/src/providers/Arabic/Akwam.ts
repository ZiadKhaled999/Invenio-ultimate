// Port of kotlin-source/Arabic/Akwam.kt
// (class Akwam, display name "Akwam").
//
// Faithfully ported: poster-in-URL (#fragment) trick, getMainPage category
// sections, search (/search?q=), load (season buttons + per-season episode
// grids with Arabic ordinal season numbers), loadLinks (episode ->
// watch link -> source[src] direct URLs).
//
// Port-arounds:
// - Kotlin newAnimeSearchResponse for main cards => TS type inferred from
//   URL (/series/ => TvSeries, /anime/ => Anime, else Movie).
// - Kotlin mutates mainUrl on redirect; TS keeps the MAIN_URL constant.
// - Kotlin amap() fan-out => Promise.allSettled for sections, sequential
//   for seasons/episodes.
// - Score/recommendations/backgroundPoster from load(): LoadResult has no
//   such fields, dropped.

// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all GETs go through cfFetch from
// src/cloudflare/fetch.js instead of axios.get.
import * as cheerio from 'cheerio';
import { cfFetch } from '../../cloudflare/fetch.js';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Akwam';
const PROVIDER_NAME = 'Akwam';

const MAIN_URL = 'https://ak.sv';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTION_PATHS: string[] = [
  '/movies',
  '/series',
  '/shows',
  '/series?section=29&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/series?section=32&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/series?section=33&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/series?section=30&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/series?section=31&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/movies?section=29&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/movies?section=32&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/movies?section=33&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/movies?section=30&category=0&rating=0&year=0&language=0&formats=0&quality=0',
  '/movies?section=31&category=0&rating=0&year=0&language=0&formats=0&quality=0',
];

const SEASON_ORDINALS: Array<[string, number]> = [
  ['الاول', 1],
  ['الأول', 1],
  ['الثاني', 2],
  ['الثالث', 3],
  ['الرابع', 4],
  ['الخامس', 5],
  ['السادس', 6],
  ['السابع', 7],
  ['الثامن', 8],
  ['التاسع', 9],
  ['العاشر', 10],
  ['الحادي عشر', 11],
  ['الثاني عشر', 12],
  ['الثالث عشر', 13],
  ['الرابع عشر', 14],
  ['الخامس عشر', 15],
  ['السادس عشر', 16],
  ['السابع عشر', 17],
  ['الثامن عشر', 18],
  ['التاسع عشر', 19],
  ['العشرون', 20],
];

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: { 'User-Agent': UA, Referer: referer ?? MAIN_URL },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cardPoster($: cheerio.CheerioAPI, el: AnyNode): string | undefined {
  const img = $(el).find('img').first();
  return img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
}

function inferType(href: string): string {
  if (href.includes('/series/')) return 'TvSeries';
  if (href.includes('/anime/')) return 'Anime';
  return 'Movie';
}

function parseCards($: cheerio.CheerioAPI): MediaResult[] {
  const results: MediaResult[] = [];
  $('div.col-lg-auto.col-md-4.col-6').each((_, el) => {
    const a = $(el).find('h3.entry-title a').first();
    const title = a.text().trim();
    const href = $(el).find('a').first().attr('href');
    if (!title || !href) return;
    const url = resolveUrl(href, MAIN_URL);
    const poster = cardPoster($, el);
    results.push({
      name: title,
      url: poster ? `${url}#${poster}` : url,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: inferType(url),
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const settled = await Promise.allSettled(
    SECTION_PATHS.map(async (path) => {
      const base = `${MAIN_URL}${path}`;
      const url = page > 1 ? (base.includes('?') ? `${base}&page=${page}` : `${base}?page=${page}`) : base;
      return parseCards(cheerio.load(await fetchHtml(url)));
    })
  );
  const results: MediaResult[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') results.push(...s.value);
  }
  if (results.length === 0) throw new Error(`[${PROVIDER_ID}] all main page sections failed`);
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search?q=${encodeURIComponent(query)}`));
  return parseCards($).map((r) => ({ ...r, type: 'Movie' }));
}

function episodeNumber(name: string): number {
  const matches = name.match(/\d+/g);
  return matches?.length ? parseInt(matches[matches.length - 1] ?? '0', 10) || 0 : 0;
}

function seasonNumber(name: string): number {
  const lower = name.toLowerCase();
  for (const [word, num] of SEASON_ORDINALS) {
    if (lower.includes(word)) return num;
  }
  const matches = name.match(/\d+/g);
  if (matches?.length) return parseInt(matches[matches.length - 1] ?? '999', 10) || 999;
  return 999;
}

async function load(url: string): Promise<LoadResult> {
  const [pageUrl, posterFragment] = url.split('#');
  const target = pageUrl || url;
  const poster = posterFragment?.trim() || undefined;
  const $ = cheerio.load(await fetchHtml(target));

  const title = $('h1.entry-title').first().text().trim() || 'Unknown';
  const plot =
    $('h2:contains(قصة المسلسل) + div > p').first().text().trim() ||
    $('meta[name=description]').first().attr('content')?.trim() ||
    undefined;
  const year =
    parseInt($("div.font-size-16.text-white a[href*='/year/']").first().text().trim(), 10) || undefined;

  const seasons = new Map<string, string>();
  seasons.set(target, title);
  $("div.widget-body > a.btn[href*='/series/']").each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href) return;
    const seasonUrl = href.startsWith('http') ? href : `${MAIN_URL}${href}`;
    if (!seasons.has(seasonUrl)) seasons.set(seasonUrl, $(el).text().trim());
  });

  const directEpisodes = $('div#series-episodes div[class*="col-"]').length;
  if (seasons.size <= 1 && directEpisodes === 0) {
    return {
      url: target,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, target) : undefined,
      year,
      data: target,
      type: 'Movie',
    };
  }

  const sorted = [...seasons.entries()].sort((a, b) => seasonNumber(a[1]) - seasonNumber(b[1]));
  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  for (const [seasonUrl, seasonName] of sorted) {
    const seasonNum = seasonNumber(seasonName);
    const $$ = seasonUrl === target ? $ : cheerio.load(await fetchHtml(seasonUrl));
    $$('div#series-episodes div.col-lg-4, div#series-episodes div.col-md-6').each((_, box) => {
      const link = $$(box).find("a[href*='/episode/']").first();
      const epUrl = link.attr('href');
      const epName = link.find('h2').first().text().trim() || link.text().trim();
      if (!epUrl || !epName) return;
      const abs = resolveUrl(epUrl, MAIN_URL);
      episodes.push({
        season: seasonNum,
        episode: episodeNumber(epName),
        name: epName,
        url: abs,
        data: abs,
      });
    });
  }

  if (episodes.length === 0) {
    return {
      url: target,
      title,
      description: plot,
      poster: poster ? resolveUrl(poster, target) : undefined,
      year,
      data: target,
      type: 'Movie',
    };
  }
  const seen = new Set<string>();
  const distinct = episodes.filter((e) => (seen.has(e.data) ? false : (seen.add(e.data), true)));
  return {
    url: target,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, target) : undefined,
    year,
    data: target,
    type: 'TvSeries',
    episodes: distinct,
  };
}

function qualityFromLabel(label: string): string {
  const m = /(\d{3,4})\s*p?/i.exec(label);
  return m?.[1] ? `${m[1]}p` : 'Unknown';
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const step1 = cheerio.load(await fetchHtml(data));
  const rawWatch =
    step1('a.link-show').first().attr('href') || step1('a.link-show').first().attr('abs:href') || '';
  if (!rawWatch.trim()) return [];
  const watchUrl = rawWatch.startsWith('http')
    ? rawWatch.trim()
    : `${MAIN_URL}/${rawWatch.trim().replace(/^\//, '')}`;
  const step2 = cheerio.load(await fetchHtml(watchUrl, data));
  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  step2('source[src]').each((_, el) => {
    const raw = step2(el).attr('src')?.trim().replace(/ /g, '%20') ?? '';
    if (!raw || seen.has(raw)) return;
    seen.add(raw);
    const label = step2(el).attr('size')?.trim() || step2(el).attr('label')?.trim() || 'direct';
    streams.push({
      url: raw,
      quality: qualityFromLabel(label),
      type: raw.includes('.m3u8') ? 'hls' : 'mp4',
      headers: { Referer: data },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  });
  return streams;
}

export const akwamScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'Anime', 'AsianDrama'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
