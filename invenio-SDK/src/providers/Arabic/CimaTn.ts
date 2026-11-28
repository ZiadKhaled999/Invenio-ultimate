// Port of kotlin-source/Arabic/cimatn.kt
// (class CimaTn, display name "CimaTn").
//
// Faithfully ported: Blogger label sections, search (/search?q=),
// load (film- movie via feeds JSON keyword match, series via feedURL
// JSON entries / watchPageSlug+totalEpisodes page probe / baseLink /
// allepcont / slug-fuzzy fallback chain), loadLinks (YouTube via
// extractStream, deepSearchLinks depth-3 iframe recursion with
// internal-embed routing, SmartPlayer AES path).
//
// Port-arounds:
// - The custom SmartPlayer AES-CBC extractor (javax.crypto, IV
//   brute-force over api/v1/video) is Android-crypto-specific and NOT
//   ported; those embeds fall through to extractStream with warn+skip.
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - Tags/year kept where found; recommendations dropped (no field).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'CimaTn';
const PROVIDER_NAME = 'CimaTn';

const MAIN_URL = 'https://www.cimatn.com';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: string[] = [
  'أحدث الإضافات',
  'أفلام تونسية',
  'مسلسلات تونسية',
  'رمضان2025',
  'دراما',
  'كوميديا',
  'أكشن',
];

function fixPoster(raw: string | undefined): string {
  let s = (raw ?? '').trim();
  s = s.replace(/\/s\d+-c\//, '/w600/').replace(/\/w\d+\//, '/w600/').replace(/\/s\d+\//, '/s1600/');
  return s;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  const t = href.trim();
  if (t.startsWith('//')) return `https:${t}`;
  try {
    return new URL(t, base).href;
  } catch {
    return t;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const a = $(el).is('a') ? $(el) : $(el).find('a.itempost, a').first();
  const href = a.attr('href');
  const title = $(el).find('#item-name').first().text().trim() || a.text().trim();
  if (!href || !title) return null;
  const img = $(el).find('img').first();
  const poster = fixPoster(img.attr('src')?.trim()) || undefined;
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const label of SECTIONS) {
    const url =
      page > 1
        ? `${MAIN_URL}/search/label/${label}?max-results=20`
        : `${MAIN_URL}/search/label/${label}`;
    try {
      const $ = cheerio.load(await fetchHtml(encodeURI(url)));
      $('#holder a.itempost').each((_, el) => {
        const r = toSearchResult($, el);
        if (r) results.push(r);
      });
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search?q=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('#holder a.itempost').each((_, el) => {
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  return results;
}

interface FeedEntry {
  title: string;
  href: string;
}

function parseBloggerEntries(jsonText: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  const chunks = jsonText.split('"entry":[')[1]?.split('}],')[0] ?? jsonText;
  for (const part of chunks.split('},{')) {
    const t1 = /"title":\{"\$t":"(.*?)"\}/.exec(part)?.[1];
    const h1 = /"rel":"alternate".*?"href":"(https:[^"]+)"/.exec(part)?.[1];
    const h2 = /"href":"(https:[^"]+)".*?"rel":"alternate"/.exec(part)?.[1];
    const href = (h1 ?? h2)?.replace(/\\\//g, '/');
    if (t1 && href) out.push({ title: t1, href });
  }
  return out;
}

function episodeNum(name: string, fallback: number): number {
  return parseInt(/(\d+)/.exec(name)?.[1] ?? '', 10) || fallback;
}

function getSeriesEpisodesFromHtml(
  $: cheerio.CheerioAPI,
  pageUrl: string,
): Array<{ name: string; url: string }> {
  const out: Array<{ name: string; url: string }> = [];
  $('.allepcont .row a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href || href === '#') return;
    const title = $(el).find('h2').first().text().trim() || $(el).text().trim();
    out.push({ name: title || href, url: resolveUrl(href, pageUrl) });
  });
  return out;
}

async function load(url: string): Promise<LoadResult> {
  const cleanUrl = url.split('?')[0] ?? url;
  const domain = (() => {
    try {
      const u = new URL(cleanUrl);
      return `${u.protocol}//${u.host}`;
    } catch {
      return MAIN_URL;
    }
  })();
  const html = await fetchHtml(cleanUrl);
  const $ = cheerio.load(html);
  const title = $('h1.PostTitle').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${cleanUrl}`);
  const poster = fixPoster($('#poster img').first().attr('src')?.trim()) || undefined;
  const description = $('.StoryArea, .SingleContent').first().text().trim() || undefined;

  const hasSecure = html.includes('data-secure-url');
  const hasWatchSlug = html.includes('const watchPageSlug');
  if (cleanUrl.includes('film-') || (hasSecure && !hasWatchSlug)) {
    const keyword = cleanUrl.split('/').filter(Boolean).pop()?.split('-').pop() ?? '';
    let resolvedLink = cleanUrl;
    try {
      const feed = await fetchHtml(`${domain}/feeds/posts/default?alt=json&max-results=100`);
      const match = parseBloggerEntries(feed).find((e) => e.href.includes(keyword));
      if (match) {
        resolvedLink = match.href.replace('www.cimatn.com', 'cimatunisa.blogspot.com');
      }
    } catch {
      // Keep cleanUrl.
    }
    return { url: cleanUrl, title, description, poster, data: resolvedLink, type: 'Movie' };
  }

  const slug = cleanUrl.split('/').filter(Boolean).pop() ?? '';
  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  const pushEp = (name: string, link: string, season: number, ep: number): void => {
    const abs = resolveUrl(link, cleanUrl);
    episodes.push({ season, episode: ep, name: name || undefined, url: abs, data: abs });
  };

  const feedUrl = /const feedURL="([^"]+)";/.exec(html)?.[1];
  if (feedUrl) {
    try {
      const feed = await fetchHtml(`${domain}/${feedUrl.replace(/^\//, '')}`);
      const entries = parseBloggerEntries(feed);
      entries.forEach((e, i) => pushEp(e.title, e.href, 1, i + 1));
    } catch {
      // Fall through to other strategies.
    }
  }

  if (episodes.length === 0) {
    const watchSlug = /const watchPageSlug="([^"]+)";/.exec(html)?.[1];
    const total = parseInt(/const totalEpisodes=(\d+);/.exec(html)?.[1] ?? '', 10) || 0;
    if (watchSlug && total > 0) {
      try {
        const pages = await fetchHtml(
          `${domain}/feeds/pages/default?alt=json&max-results=150&q=${encodeURIComponent(watchSlug)}`,
        );
        const href = /"rel":"alternate".*?"href":"(https:[^"]+)"/.exec(pages)?.[1]?.replace(/\\\//g, '/');
        if (href) {
          for (let i = 1; i <= total; i++) pushEp(`الحلقة ${i}`, `${href}?episode=${i}`, 1, i);
        }
      } catch {
        // Fall through.
      }
    }
  }

  if (episodes.length === 0) {
    const total = parseInt(/const totalEpisodes=(\d+);/.exec(html)?.[1] ?? '', 10) || 0;
    const baseLink = /const baseLink="([^"]+)";/.exec(html)?.[1];
    if (baseLink && total > 0) {
      for (let i = 1; i <= total; i++) {
        pushEp(`الحلقة ${i}`, `${domain}/p/${baseLink}${i}.html`, 1, i);
      }
    }
  }

  if (episodes.length === 0) {
    getSeriesEpisodesFromHtml($, cleanUrl).forEach((e, i) =>
      pushEp(e.name, e.url, 1, episodeNum(e.name, i + 1)),
    );
  }

  if (episodes.length === 0 && slug) {
    try {
      const pages = await fetchHtml(`${domain}/feeds/pages/default?alt=json&max-results=500`);
      const norm = (s: string): string => s.toLowerCase().replace(/y/g, 'i').replace(/[-_]/g, '');
      const target = norm(slug);
      const cands = parseBloggerEntries(pages)
        .filter((e) => {
          const linkSlug = norm(e.href.split('/').filter(Boolean).pop() ?? '');
          return (
            linkSlug.includes(target) &&
            /(ep-|-ep|hal9a|episode)/.test(linkSlug)
          );
        })
        .sort((a, b) => episodeNum(a.href, 0) - episodeNum(b.href, 0));
      cands.forEach((e, i) => pushEp(e.title, e.href, 1, episodeNum(e.href, i + 1)));
    } catch {
      // Best-effort.
    }
  }

  const seen = new Set<string>();
  const distinct = episodes.filter((e) => (seen.has(e.data) ? false : (seen.add(e.data), true)));
  distinct.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { url: cleanUrl, title, description, poster, data: cleanUrl, type: 'TvSeries', episodes: distinct };
}

function isInternalEmbed(src: string): boolean {
  const low = src.toLowerCase();
  return (
    low.includes('cimatn') || low.includes('cimatunisa') || low.includes('trembed') || low.includes('trid') || src.startsWith('/')
  );
}

async function deepSearchLinks(data: string): Promise<string[]> {
  const visited = new Set<string>();
  const collected: string[] = [];
  const queue: Array<{ url: string; depth: number }> = [{ url: data, depth: 0 }];
  while (queue.length > 0) {
    const { url, depth } = queue.shift() as { url: string; depth: number };
    if (depth > 3 || visited.has(url)) continue;
    visited.add(url);
    let html = '';
    try {
      html = await fetchHtml(url);
    } catch {
      continue;
    }
    const urlMatches = [...html.matchAll(/url:\s*['"](https?:\/\/[^'"]+)['"]/g)].map((m) =>
      (m[1] ?? '').replace(/\\\//g, '/'),
    );
    for (const m of urlMatches) {
      if (!collected.includes(m)) collected.push(m);
    }
    const $ = cheerio.load(html);
    $('iframe[src], iframe[data-src]').each((_, el) => {
      const raw = $(el).attr('src')?.trim() || $(el).attr('data-src')?.trim() || '';
      if (!raw || raw.includes('facebook.com') || raw.includes('googlesyndication')) return;
      const abs = raw.startsWith('//') ? `https:${raw}` : resolveUrl(raw, url);
      if (visited.has(abs)) return;
      if (isInternalEmbed(abs)) queue.push({ url: abs, depth: depth + 1 });
      else if (!collected.includes(abs)) collected.push(abs);
    });
  }
  return collected;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  if (data.includes('youtube.com') || data.includes('youtu.be')) {
    try {
      const extracted = await extractStream(data, MAIN_URL);
      return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${data}`);
      return [];
    }
  }
  const players = await deepSearchLinks(data);
  const streams: StreamResult[] = [];
  for (const playerUrl of players) {
    if (playerUrl.includes('#') || playerUrl.includes('id=')) {
      console.warn(`[${PROVIDER_ID}] SmartPlayer AES embed not portable, trying extractStream: ${playerUrl}`);
    }
    try {
      const extracted = await extractStream(playerUrl, `${MAIN_URL}/`);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${playerUrl}`);
    }
  }
  return streams;
}

export const cimaTnScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
