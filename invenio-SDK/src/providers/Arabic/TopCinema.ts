// Port of kotlin-source/Arabic/topcinemaProvider.kt
// (class TopCinemaProvider, display name "Top Cinema").
//
// Faithfully ported: redirect-aware dynamic headers, getMainPage
// (slider + Two--Items sections), search (/search/?query=&type=all),
// load (tabs-gated series with per-season pages + reversed episodes,
// movie watch/download pair), loadLinks (watch iframe + Server.php
// AJAX POST, download links, play.php?to= unwrap, vidtube packer and
// generic extractStream routing).
//
// Port-arounds:
// - CloudflareKiller interceptor => plain axios with browser headers.
// - The Dean Edwards packer unpack (unpackJs base<=62 + jsUnescape) =>
//   direct file:/label: regex only; packed vidtube pages without a
//   direct pair fall through to extractStream.
// - Kotlin amap()/ConcurrentHashMap fan-out => TS sequential for-loop.
// - Rating/actors/tags from load(): LoadResult has no such fields,
//   dropped (year kept).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'TopCinema';
const PROVIDER_NAME = 'Top Cinema';

const MAIN_URL = 'https://web8.topcinema.cam';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';

function stdHeaders(referer: string): Record<string, string> {
  return {
    'User-Agent': UA,
    'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
    Referer: referer,
  };
}

function postHeaders(referer: string): Record<string, string> {
  return {
    ...stdHeaders(referer),
    'X-Requested-With': 'XMLHttpRequest',
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    Accept: '*/*',
  };
}

function siteBase(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return MAIN_URL;
  }
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  const s = href.trim();
  if (s.startsWith('//')) return `https:${s}`;
  try {
    return new URL(s, base).href;
  } catch {
    return s;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: stdHeaders(referer ?? MAIN_URL),
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 5,
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode, base: string): MediaResult | null {
  const a = $(el).find('a[href]').first();
  const href = a.attr('href');
  const title = a.attr('title')?.trim() || $(el).find('h2, h3').first().text().trim();
  if (!href || !title) return null;
  const img = $(el).find('img').first();
  const poster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
  const series =
    title.includes('مسلسل') ||
    $(el).find('.number, .epnum').length > 0 ||
    href.includes('/series/');
  const movie = title.includes('فيلم');
  return {
    name: title,
    url: resolveUrl(href, base),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: movie ? 'Movie' : series ? 'TvSeries' : 'Movie',
    poster,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  $('.Slides--Main .Slides--Item').each((_, el) => {
    const r = toSearchResult($, el, MAIN_URL);
    if (r) results.push(r);
  });
  $('section.Two--Items').each((_, section) => {
    $(section)
      .find('.Posts--List .Small--Box')
      .each((_, el) => {
        const r = toSearchResult($, el, MAIN_URL);
        if (r) results.push(r);
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(
    await fetchHtml(`${MAIN_URL}/search/?query=${encodeURIComponent(query)}&type=all`),
  );
  const results: MediaResult[] = [];
  $('.Posts--List .Small--Box').each((_, el) => {
    const r = toSearchResult($, el, MAIN_URL);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1.post-title a').first().text().trim() || $('h1.post-title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('.MainSingle .left .image img').first().attr('src')?.trim() || undefined;
  const description = $('.story p').first().text().trim() || undefined;
  let year: number | undefined;
  $('.RightTaxContent li').each((_, li) => {
    if ($(li).text().includes('الصدور')) {
      year = parseInt($(li).find('a').first().text().trim(), 10) || undefined;
    }
  });

  if ($('section.tabs').length > 0) {
    const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
    const seasonAnchors = $('section.allseasonss .Small--Box.Season a').toArray();
    if (seasonAnchors.length > 0) {
      for (const a of seasonAnchors) {
        const href = $(a).attr('href');
        if (!href) continue;
        const seasonUrl = resolveUrl(href, url);
        try {
          const $$ = cheerio.load(await fetchHtml(seasonUrl, url));
          const seasonNum =
            parseInt($$(a).find('.epnum').first().text().replace(/\D/g, ''), 10) ||
            parseInt($(a).text().replace(/\D/g, ''), 10) ||
            1;
          const eps: typeof episodes = [];
          $$('.allepcont .row > a').each((_, ep) => {
            const epHref = $$(ep).attr('href');
            const epTitle = $$(ep).find('h2').first().text().trim();
            if (!epHref) return;
            const abs = resolveUrl(epHref, seasonUrl);
            eps.push({
              season: seasonNum,
              episode: parseInt($$(ep).find('.epnum').first().text().replace(/\D/g, ''), 10) || 0,
              name: epTitle || undefined,
              url: abs,
              data: `${abs.replace(/\/$/, '')}/watch/||${abs.replace(/\/$/, '')}/download/`,
            });
          });
          episodes.push(...eps.reverse());
        } catch {
          // Skip failed season pages.
        }
      }
    } else {
      const seasonMatch = /الموسم\s*(\d+)/.exec(title)?.[1];
      const seasonNum = seasonMatch ? parseInt(seasonMatch, 10) : 1;
      $('.allepcont .row > a').each((_, ep) => {
        const epHref = $(ep).attr('href');
        const epTitle = $(ep).find('h2').first().text().trim();
        if (!epHref) return;
        const abs = resolveUrl(epHref, url);
        episodes.push({
          season: seasonNum,
          episode: parseInt($(ep).find('.epnum').first().text().replace(/\D/g, ''), 10) || 0,
          name: epTitle || undefined,
          url: abs,
          data: `${abs.replace(/\/$/, '')}/watch/||${abs.replace(/\/$/, '')}/download/`,
        });
      });
    }
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes };
  }

  const clean = url.replace(/\/$/, '');
  return { url, title, description, poster, year, data: `${clean}/watch/||${clean}/download/`, type: 'Movie' };
}

function unwrapPlayUrl(raw: string): string {
  const m = /play\.php\?to=(.*)/.exec(raw);
  if (!m?.[1]) return raw;
  try {
    const decoded = decodeURIComponent(m[1]);
    if (decoded.startsWith('//')) return `https:${decoded}`;
    return decoded;
  } catch {
    return raw;
  }
}

const FILE_LABEL_RE = /file\s*:\s*"([^"]+)"[^}]*?label\s*:\s*"([^"]+)"/g;

async function loadLinks(data: string): Promise<StreamResult[]> {
  const parts = data.includes('||') ? data.split('||') : [data];
  const jobs: Array<{ link: string; referer: string }> = [];

  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    if (part.includes('/watch/')) {
      try {
        const html = await fetchHtml(part, MAIN_URL);
        const $ = cheerio.load(html);
        const finalBase = siteBase(part);
        const iframe = $('.player--iframe iframe').first().attr('src')?.trim();
        if (iframe) jobs.push({ link: resolveUrl(iframe, part), referer: part });
        const serverButtons = $('.watch--servers--list li.server--item').toArray();
        for (const btn of serverButtons) {
          const id = $(btn).attr('data-id') ?? '';
          const server = $(btn).attr('data-server') ?? '';
          if (!id) continue;
          try {
            const res = await axios.post<string>(
              `${finalBase}/wp-content/themes/movies2023/Ajaxat/Single/Server.php`,
              new URLSearchParams({ id, i: server }).toString(),
              { headers: postHeaders(part), timeout: TIMEOUT, responseType: 'text' },
            );
            const body = typeof res.data === 'string' ? res.data : '';
            const src = cheerio.load(body)('iframe').first().attr('src')?.trim();
            if (src) jobs.push({ link: resolveUrl(src, part), referer: part });
          } catch {
            // Skip failed server lookups.
          }
        }
      } catch {
        // Skip failed watch pages.
      }
    } else if (part.includes('/download/')) {
      try {
        const $$ = cheerio.load(await fetchHtml(part, MAIN_URL));
        $$('a.downloadsLink[href]').each((_, el) => {
          const href = $$(el).attr('href')?.trim();
          if (href) jobs.push({ link: resolveUrl(href, part), referer: part });
        });
      } catch {
        // Skip failed download pages.
      }
    } else {
      jobs.push({ link: part, referer: MAIN_URL });
    }
  }

  const streams: StreamResult[] = [];
  for (const { link: rawLink, referer } of jobs) {
    const link = unwrapPlayUrl(rawLink);
    if (link.toLowerCase().includes('vidtube')) {
      try {
        const html = await fetchHtml(link, referer);
        let emitted = false;
        for (const m of html.matchAll(FILE_LABEL_RE)) {
          const file = m[1];
          const label = m[2] ?? 'Unknown';
          if (!file) continue;
          const q = /(\d{3,4})/.exec(label)?.[1];
          streams.push({
            url: file,
            quality: q ? `${q}p` : label,
            type: file.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { Referer: link },
            subtitles: [],
            provider: PROVIDER_ID,
          });
          emitted = true;
        }
        if (emitted) continue;
      } catch {
        // Fall through to extractStream.
      }
    }
    try {
      const extracted = await extractStream(link, referer);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${link}`);
    }
  }
  return streams;
}

export const topCinemaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
