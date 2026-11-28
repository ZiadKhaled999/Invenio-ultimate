// Port of kotlin-source/Multi/F1Fullraces.kt
// (class F1Fullraces, display name "F1Fullraces").
//
// Faithfully ported: getMainPage (div#masonry article cards; "<<href@@@poster"
// data-passing preserved), search (?s= query), load (splits "@@@" payload),
// loadLinks (obfuscated mixdrop div-ids + #netu/#mixdrop iframes +
// #drive/#mega anchors via extractStream) and the mixdropIdCoz decoder.
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin launch{}/joinAll() (concurrent map) => TS sequential for-loop
//   with try/catch.
// - Per-link display labels (getLabelForElement): StreamResult has no label
//   field, dropped.
// - TS getMainPage(page?) flattens the "Latest" section only; the year
//   category sections have no TS equivalent (getMainPage takes no section).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'F1Fullraces';
const PROVIDER_NAME = 'F1Fullraces';

const MAIN_URL = 'https://f1fullraces.com';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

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
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

/** Port of Kotlin mixdropIdCoz(): strips the 07b022/07d wrapper and hex-triplet decodes. */
export function mixdropIdDecode(encodedId: string): string {
  try {
    const cleaned = encodedId.replace(/^07b022/, '').replace(/07d$/, '').replace(/02203a022/g, '');
    const chars: string[] = [];
    for (let i = 0; i + 3 <= cleaned.length; i += 3) {
      const code = parseInt(cleaned.slice(i, i + 3), 16);
      if (Number.isNaN(code)) throw new Error('bad hex triplet');
      chars.push(String.fromCharCode(code));
    }
    return chars.join('');
  } catch {
    return '';
  }
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page <= 1 ? `${MAIN_URL}/` : `${MAIN_URL}/page/${page}/`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div#masonry article').each((_, el) => {
    const anchor = $(el).find('h2.entry-title a').first();
    const title = anchor.text().trim();
    const href = anchor.attr('href');
    if (!href || !title) return;
    const resolvedHref = resolveUrl(href, MAIN_URL);
    const poster = $(el).find('img').first().attr('src');
    const data = poster ? `${resolvedHref}@@@${resolveUrl(poster, MAIN_URL)}` : resolvedHref;
    results.push({
      name: title,
      url: data,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Others',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/?s=${encodeURIComponent(query)}`
      : `${MAIN_URL}/page/${page}/?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div#masonry article').each((_, el) => {
    const anchor = $(el).find('h2.entry-title a').first();
    const title = anchor.text().trim();
    const href = anchor.attr('href');
    if (!href || !title) return;
    const resolvedHref = resolveUrl(href, MAIN_URL);
    const poster = $(el).find('img').first().attr('src');
    const data = poster ? `${resolvedHref}@@@${resolveUrl(poster, MAIN_URL)}` : resolvedHref;
    results.push({
      name: title,
      url: data,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Others',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const parts = url.split('@@@');
  const realUrl = parts[0] || url;
  const passedPoster = parts[1];
  const $ = cheerio.load(await fetchHtml(realUrl, realUrl));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${realUrl}`);
  const ogImage = $('meta[property="og:image"]').first().attr('content');
  const poster =
    passedPoster && passedPoster !== 'null' ? passedPoster : ogImage ? resolveUrl(ogImage, realUrl) : undefined;
  return {
    url: realUrl,
    title,
    poster,
    data: realUrl,
    type: 'Others',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const targets: string[] = [];

  $('div[id^="07b022"]').each((_, div) => {
    const decoded = mixdropIdDecode($(div).attr('id') ?? '').replace(/"/g, '').trim();
    if (decoded) targets.push(`https://mixdrop.co/f/${decoded}`);
  });

  $('div#netu iframe, div#mixdrop iframe').each((_, iframe) => {
    const src = $(iframe).attr('src');
    if (src && src.trim()) targets.push(src.trim());
  });

  $('div#drive a[href], div#mega a[href]').each((_, link) => {
    const href = $(link).attr('href');
    if (href && href.trim()) targets.push(resolveUrl(href, data));
  });

  const streams: StreamResult[] = [];
  for (const target of targets) {
    try {
      const extracted = await extractStream(target, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${target}`);
    }
  }
  return streams;
}

export const f1FullracesScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live', 'Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
