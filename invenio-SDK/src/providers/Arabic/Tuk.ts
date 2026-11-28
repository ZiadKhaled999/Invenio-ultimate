// Port of kotlin-source/Arabic/tuk.kt
// (class TukTukHd, display name "TukTukcima").
//
// Faithfully ported: getMainPage (4 recent/category sections), search
// (dual-page ?s= fetch with Arabic title normalization + dedupe), load
// (season pages vs single-season allepcont, score/year/poster), loadLinks
// (main-video-frame data-crypt base64 -> XSRF + Inertia partial reload ->
// per-mirror quality ladder, TukTukVIP hls master regex, else
// extractStream).
//
// Port-arounds:
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - SmartPlayer AES-CBC decrypt (javax.crypto, IV brute-force over
//   api/v1/video) is Android-crypto-specific and NOT ported; rpmshare
//   mirrors fall through to extractStream with warn+skip.
// - Score.from10/imdb headers from load(): LoadResult has no such fields,
//   dropped (year kept).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'TukTukHd';
const PROVIDER_NAME = 'TukTukcima';

const MAIN_URL = 'https://tuktukhd.com';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

function fixUrl(href: string | undefined, referer: string): string {
  if (!href) return referer;
  const s = href.trim();
  if (!s) return referer;
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  try {
    return new URL(s, referer).href;
  } catch {
    return s;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function cleanTitle(raw: string): string {
  return raw
    .replace(/\s*(الحلقة\s*\d+|مترجم|مدبلج).*/g, '')
    .replace(/\s*(episode\s*\d+).*/gi, '')
    .trim();
}

function normalizeForDedupe(title: string): string {
  let t = title;
  if (/فيلم|فلم|movie/i.test(t)) return t.trim();
  return t
    .replace(/الحلقة\s*\d+/g, '')
    .replace(/episode\s*\d+/gi, '')
    .replace(/\d+\s*$/g, '')
    .trim();
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode, referer: string): MediaResult | null {
  const a = $(el).find('a[href]').first();
  const href = a.attr('href');
  const title = $(el).find('.title').first().text().trim() || a.attr('title')?.trim();
  if (!href || !title) return null;
  const img = $(el).find('img').first();
  const poster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
  const movie = !/(مسلسل|حلقة)/.test(title) && !href.includes('series');
  return {
    name: title,
    url: fixUrl(href, referer),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: movie ? 'Movie' : 'TvSeries',
    poster,
  };
}

const SECTIONS: string[] = [
  `${MAIN_URL}/recent/page/`,
  `${MAIN_URL}/category/movies-2/page/`,
  `${MAIN_URL}/category/series-1/page/`,
  `${MAIN_URL}/category/movies-2/افلام-مدبلجة/page/`,
];

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of SECTIONS) {
    try {
      const $ = cheerio.load(await fetchHtml(`${section}${page}`));
      $('li.Small--Box, div.Block--Item').each((_, el) => {
        const r = toSearchResult($, el, MAIN_URL);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const page1 = (page - 1) * 2 + 1;
  const page2 = page1 + 1;
  const collected: MediaResult[] = [];
  for (const p of [page1, page2]) {
    try {
      const $ = cheerio.load(
        await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}&page=${p}`),
      );
      $('div.Block--Item, li.Small--Box').each((_, el) => {
        const r = toSearchResult($, el, MAIN_URL);
        if (r) collected.push(r);
      });
    } catch {
      // Skip failed pages.
    }
  }
  const seen = new Set<string>();
  const out: MediaResult[] = [];
  for (const r of collected) {
    const key = normalizeForDedupe(r.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ ...r, name: cleanTitle(r.name) || r.name });
  }
  return out;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const fullTitle = $('h1.post-title a').first().text().trim() || $('h1').first().text().trim();
  if (!fullTitle) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const title = cleanTitle(fullTitle) || fullTitle;
  const description = $('.story p').first().text().trim() || undefined;
  const poster = $('.MainSingle .left .image img').first().attr('src')?.trim() || undefined;
  const yearText = $(".RightTaxContent a[href*='release-year']").first().text();
  const year = parseInt(yearText?.replace(/\D/g, '') ?? '', 10) || undefined;

  const seasonAnchors = $('.allseasonss .Block--Item a[href]').toArray();
  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  if (seasonAnchors.length > 0) {
    let seasonIndex = 0;
    for (const a of seasonAnchors) {
      seasonIndex += 1;
      const href = $(a).attr('href');
      if (!href) continue;
      const seasonUrl = fixUrl(href, url);
      const seasonNum =
        parseInt($(a).find('h3').first().text().replace(/\D/g, ''), 10) || seasonIndex;
      try {
        const $$ = cheerio.load(await fetchHtml(seasonUrl));
        $$('.allepcont a').each((_, ep) => {
          const epHref = $$(ep).attr('href');
          const epTitle = $$(ep).find('.ep-info h2').first().text().trim() || $$(ep).text().trim();
          if (!epHref) return;
          episodes.push({
            season: seasonNum,
            episode: parseInt($$(ep).find('.epnum').first().text().replace(/\D/g, ''), 10) || 0,
            name: epTitle || undefined,
            url: fixUrl(epHref, seasonUrl),
            data: fixUrl(epHref, seasonUrl),
          });
        });
      } catch {
        // Skip failed season pages.
      }
    }
  } else {
    $('.allepcont a').each((_, ep) => {
      const epHref = $(ep).attr('href');
      const epTitle = $(ep).find('.ep-info h2').first().text().trim() || $(ep).text().trim();
      if (!epHref) return;
      episodes.push({
        season: 1,
        episode: parseInt($(ep).find('.epnum').first().text().replace(/\D/g, ''), 10) || 0,
        name: epTitle || undefined,
        url: fixUrl(epHref, url),
        data: fixUrl(epHref, url),
      });
    });
  }

  if (episodes.length > 0) {
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes };
  }
  return { url, title, description, poster, year, data: url, type: 'Movie' };
}

function extractQuality(resolution: string, label: string): string {
  const src = `${resolution} ${label}`;
  const nxh = /(\d{3,4})\s*[x×]\s*(\d{3,4})/.exec(src);
  if (nxh?.[2]) return `${nxh[2]}p`;
  const digits = /(\d{3,4})/.exec(src)?.[1];
  if (digits) return `${digits}p`;
  const low = src.toLowerCase();
  if (low.includes('2160') || low.includes('4k')) return '2160p';
  if (low.includes('1440') || low.includes('2k')) return '1440p';
  if (low.includes('1080') || low.includes('fhd')) return '1080p';
  if (low.includes('720') || low.includes('hd')) return '720p';
  if (low.includes('480') || low.includes('sd')) return '480p';
  return 'Unknown';
}

interface InertiaMirror {
  link?: string;
  symbol?: string;
  driver?: string;
}

interface InertiaStream {
  resolution?: string;
  label?: string;
  mirrors?: InertiaMirror[];
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const pageHtml = await fetchHtml(data);
  const crypt = cheerio.load(pageHtml)('iframe#main-video-frame').first().attr('data-crypt')?.trim();
  if (!crypt) return [];
  let playerUrl = '';
  try {
    playerUrl = Buffer.from(crypt, 'base64').toString('utf-8').trim();
  } catch {
    return [];
  }
  if (!playerUrl) return [];
  playerUrl = fixUrl(playerUrl, data);

  let xsrf = '';
  let version = '';
  let playerCookies = '';
  try {
    const res = await axios.get<string>(playerUrl, {
      headers: { 'User-Agent': UA, Referer: MAIN_URL },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const setCookies = (res.headers as Record<string, unknown>)['set-cookie'];
    const cookieStr = Array.isArray(setCookies) ? setCookies.join('; ') : String(setCookies ?? '');
    xsrf = /XSRF-TOKEN=([^;]+)/.exec(cookieStr)?.[1] ?? '';
    try {
      xsrf = decodeURIComponent(xsrf);
    } catch {
      // Keep raw.
    }
    const body = typeof res.data === 'string' ? res.data : '';
    version = /"version"\s*:\s*"([^"]+)"/.exec(body)?.[1] ?? '';
    playerCookies = cookieStr
      .split(';')
      .map((c) => c.trim().split(';')[0]?.trim() ?? '')
      .filter((c) => c.includes('='))
      .join('; ');
  } catch {
    return [];
  }
  if (!xsrf || !version) return [];

  let streams: InertiaStream[] = [];
  try {
    const res = await axios.get<{ props?: { streams?: { data?: InertiaStream[] } } }>(playerUrl, {
      headers: {
        'User-Agent': UA,
        Referer: playerUrl,
        'X-XSRF-TOKEN': xsrf,
        'X-Inertia': 'true',
        'X-Inertia-Version': version,
        'X-Inertia-Partial-Component': 'files/mirror/video',
        'X-Inertia-Partial-Data': 'streams',
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/json',
        ...(playerCookies ? { Cookie: playerCookies } : {}),
      },
      timeout: TIMEOUT,
    });
    streams = res.data?.props?.streams?.data ?? [];
  } catch {
    return [];
  }

  const out: StreamResult[] = [];
  for (const stream of streams) {
    for (const mirror of stream.mirrors ?? []) {
      if (!mirror.link) continue;
      let link = mirror.link.trim();
      if (link.startsWith('//')) link = `https:${link}`;
      if (!/^https?:\/\//i.test(link)) continue;
      const quality = extractQuality(stream.resolution ?? '', stream.label ?? '');
      if (mirror.symbol === 'TukTukVIP') {
        try {
          const vipHtml = await fetchHtml(link, playerUrl);
          const master = /https:\/\/[^"' ]+?\/hls\d+\/[^"' ]+?\/master\.(?:txt|m3u8)(\?[^"' ]*)?/.exec(
            vipHtml,
          )?.[0];
          if (master) {
            out.push({
              url: master,
              quality,
              type: 'hls',
              headers: {
                Referer: link,
                'sec-ch-ua-platform': 'Android',
                'sec-ch-ua': 'Chromium',
                'sec-ch-ua-mobile': '?1',
                Accept: '*/*',
              },
              subtitles: [],
              provider: PROVIDER_ID,
            });
            continue;
          }
        } catch {
          // Fall through to extractStream.
        }
      }
      try {
        const extracted = await extractStream(link, playerUrl);
        for (const s of extracted) {
          out.push({
            ...s,
            quality: s.quality === 'Unknown' ? quality : s.quality,
            provider: PROVIDER_ID,
          });
        }
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${link}`);
      }
    }
  }
  return out;
}

export const tukScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
