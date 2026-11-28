// Port of kotlin-source/Multi/DocumentaryArea.kt
// (class DocumentaryArea, display name "DocumentaryArea").
//
// Faithfully ported: fetchData two-page fetch (startPage=((page-1)*2)+1,
// home vs search URL scheme, div.col-md-8 article cards, load (h1 title,
// div#imagen poster, div.comments plot, year regex, PHPSESSID cookie),
// loadLinks (srt subtitle regex, videoHD.php regex + SD fallback).
// Status note (verified 2026-10-07): homepage + search live 200.
//
// Port-arounds:
// - Kotlin amap()/concurrency => TS sequential for-loop.
// - Kotlin data "$url|$cookie" => TS JSON.stringify({ pageUrl, cookie });
//   loadLinks parses the JSON form.
// - recommendations from load(): LoadResult has no such field, dropped.
// - Kotlin newMovieSearchResponse TvType.Movie for cards => TS type
//   'Documentary' (matches supportedTypes).
// - Kotlin loadExtractor callbacks => TS direct StreamResult construction
//   (video.php/videoHD.php are site endpoints, not hosted embeds).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult, Subtitle } from '../../types/index.js';

const PROVIDER_ID = 'DocumentaryArea';
const PROVIDER_NAME = 'DocumentaryArea';

const MAIN_URL = 'https://www.documentaryarea.com';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, headers?: Record<string, string>): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, ...headers },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parseCards(html: string): MediaResult[] {
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('div.col-md-8 article').each((_, el) => {
    const a = $(el).find('h2 a').first();
    const title = a.text().trim();
    const href = a.attr('href');
    if (!href || !title) return;
    const img = $(el).find('img').first();
    const poster = img.attr('data-src')?.trim() || img.attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Documentary',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function fetchData(baseUrl: string, page: number): Promise<MediaResult[]> {
  const startPage = (page - 1) * 2 + 1;
  const isHome = baseUrl.replace(/\/$/, '') === MAIN_URL;
  const results: MediaResult[] = [];
  for (const p of [startPage, startPage + 1]) {
    let url: string;
    if (p === 1) url = `${baseUrl}/`;
    else if (isHome) url = `${MAIN_URL}/?pageNum_Recordset1=${p - 1}`;
    else url = `${baseUrl.replace(/\/$/, '')}/page/${p}/`;
    const items = parseCards(await fetchHtml(url));
    if (items.length === 0) break;
    results.push(...items);
  }
  const seen = new Set<string>();
  return results.filter((r) => {
    if (seen.has(r.url)) return false;
    seen.add(r.url);
    return true;
  });
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  return fetchData(MAIN_URL, page);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  return fetchData(`${MAIN_URL}/results/search=${encodeURIComponent(query)}`, page);
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  const $ = cheerio.load(html);

  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster =
    $('div#imagen img').first().attr('data-src')?.trim() ||
    $('meta[property="og:image"]').first().attr('content')?.trim();
  const plot = $('div.comments').first().text().trim() || undefined;
  const authorText = $('div.s-author p').first().text();
  const yearMatch = /\d{4}/.exec(authorText ?? '');

  let cookie = '';
  const setCookie = res.headers['set-cookie'];
  if (Array.isArray(setCookie)) {
    const match = /PHPSESSID=([^;]+)/.exec(setCookie.join('; '));
    if (match?.[1]) cookie = match[1];
  } else if (typeof setCookie === 'string') {
    const match = /PHPSESSID=([^;]+)/.exec(setCookie);
    if (match?.[1]) cookie = match[1];
  }

  return {
    url,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, url) : undefined,
    year: yearMatch?.[0] ? parseInt(yearMatch[0], 10) : undefined,
    data: JSON.stringify({ pageUrl: url, cookie }),
    type: 'Documentary',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  if (!data) return [];
  let pageUrl = '';
  let cookie = '';
  try {
    const parsed = JSON.parse(data) as { pageUrl?: string; cookie?: string };
    pageUrl = parsed.pageUrl ?? '';
    cookie = parsed.cookie ?? '';
  } catch {
    return [];
  }
  if (!pageUrl) return [];

  const headers: Record<string, string> = {
    'User-Agent': UA,
    Cookie: `PHPSESSID=${cookie}`,
    Referer: pageUrl,
  };
  const responseText = await fetchHtml(pageUrl, headers);

  const subtitles: Subtitle[] = [];
  const subRe = /file:\s*"(.*?\.srt)",.*?label:\s*"(.*?)"/g;
  let subMatch: RegExpExecArray | null;
  while ((subMatch = subRe.exec(responseText)) !== null) {
    const subUrl = subMatch[1] ?? '';
    const label = subMatch[2] ?? '';
    if (!subUrl) continue;
    subtitles.push({ url: subUrl, lang: label, label, source: 'DocumentaryArea' });
  }

  const videoMatch = /file:\s*"(https?:\/\/.*?video(?:HD)?\.php.*?)"/.exec(responseText);
  const hdUrl = videoMatch?.[1] ?? 'https://www.documentaryarea.com/videoHD.php';

  const streams: StreamResult[] = [
    {
      url: hdUrl,
      quality: 'HD',
      type: 'mp4',
      headers: { Cookie: `PHPSESSID=${cookie}`, Referer: pageUrl },
      subtitles,
      provider: PROVIDER_ID,
    },
  ];
  if (hdUrl.includes('videoHD.php')) {
    streams.push({
      url: hdUrl.replace('videoHD.php', 'video.php'),
      quality: 'SD',
      type: 'mp4',
      headers: { Cookie: `PHPSESSID=${cookie}`, Referer: pageUrl },
      subtitles,
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const documentaryAreaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Documentary'],
  getMainPage,
  search,
  load,
  loadLinks,
};
