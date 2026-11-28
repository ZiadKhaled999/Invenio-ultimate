// Port of kotlin-source/Arabic/eishk.kt
// (class eishk, display name "قصة عشق").
//
// Faithfully ported: base64 data-clse link decoding, getMainPage home
// sections, search, load (episode-page -> series redirect, season blocks),
// loadLinks multi-step watch flow (watch form POST -> myUrl/news POST ->
// embed servers 1..5 -> direct media regex + Dean Edwards packer unpack +
// nested iframe).
//
// Port-arounds:
// - android.util.Base64 => Buffer.from (standard + url-safe alphabets).
// - Kotlin Log.d/e/w lines, dropped.
// - ExtractorLinkType.M3U8 for every link => TS type by extension
//   (.m3u8 => hls else mp4).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'eishk';
const PROVIDER_NAME = 'قصة عشق';

const MAIN_URL = 'https://3esk.onl';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const HEADERS = { 'User-Agent': UA };

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function decodeBase64Compat(encoded: string): string | null {
  let s = encoded.trim().replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4 !== 0) s += '=';
  for (const enc of ['base64', 'base64url'] as const) {
    try {
      const out = Buffer.from(s, enc).toString('utf-8').trim();
      if (out) return out;
    } catch {
      // Try the next alphabet.
    }
  }
  return null;
}

function decodeLink(raw: string, fallbackHref: string): string {
  if (!raw) return fallbackHref;
  if (/^https?:\/\//i.test(raw)) return raw;
  return decodeBase64Compat(raw) ?? fallbackHref;
}

function toSearchResult(
  $: cheerio.CheerioAPI,
  el: AnyNode,
): MediaResult | null {
  const a = $(el).is('a') ? $(el) : $(el).find('a').first();
  const raw = a.attr('data-clse')?.trim() ?? '';
  const href = decodeLink(raw, a.attr('href')?.trim() ?? '');
  if (!href) return null;
  const full = resolveUrl(href, MAIN_URL);
  const titleAttr = a.attr('title')?.trim() ?? '';
  const poster = a.find('img').first().attr('data-image')?.trim() ||
    a.find('img').first().attr('src')?.trim() ||
    undefined;
  if (full.includes('/tvshows/')) {
    return { name: titleAttr, url: full, provider: PROVIDER_ID, providerName: PROVIDER_NAME, type: 'TvSeries', poster };
  }
  if (full.includes('/movies/')) {
    return { name: titleAttr, url: full, provider: PROVIDER_ID, providerName: PROVIDER_NAME, type: 'Movie', poster };
  }
  if (full.includes('/episodes/')) {
    const seriesTitle = titleAttr.split('الحلقة')[0]?.trim() || titleAttr;
    return { name: seriesTitle, url: full, provider: PROVIDER_ID, providerName: PROVIDER_NAME, type: 'TvSeries', poster };
  }
  return null;
}

async function fetchHtml(url: string, referer?: string): Promise<{ html: string; url: string }> {
  const res = await axios.get<string>(url, {
    headers: { ...HEADERS, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 5,
  });
  return {
    html: typeof res.data === 'string' ? res.data : String(res.data ?? ''),
    url: (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? url,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const { html } = await fetchHtml(MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('section.home-items-sec').each((_, section) => {
    $(section)
      .find('li.type_item_box a.type_item, li.type_item_wide_box a.type_item_wide')
      .each((_, el) => {
        const r = toSearchResult($, el);
        if (r && r.name) results.push(r);
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const { html } = await fetchHtml(`${MAIN_URL}/search/${encodeURIComponent(query)}/`, MAIN_URL);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('ul.search-page li.type_item_box a.type_item').each((_, el) => {
    const r = toSearchResult($, el);
    if (r && r.name) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  if (url.includes('/episodes/')) {
    const { html } = await fetchHtml(url, MAIN_URL);
    const seriesUrl = cheerio.load(html)('a.single-serie-btn').first().attr('href');
    if (!seriesUrl) throw new Error(`[${PROVIDER_ID}] no series link at episode page ${url}`);
    return load(resolveUrl(seriesUrl, MAIN_URL));
  }
  const { html } = await fetchHtml(url, MAIN_URL);
  const $ = cheerio.load(html);
  const title =
    $('div.single_info h1.title').first().text().replace(/مترجم|مدبلج/g, '').trim() || '';
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('div.poster-wrapper img').first().attr('src')?.trim() || undefined;
  const description = $('div.description span[data-nosnippet]').first().text().trim() || undefined;

  if (!url.includes('/tvshows/')) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }

  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  $('div.season-eps').each((_, seasonDiv) => {
    const seasonNum = parseInt(($(seasonDiv).attr('id') ?? '').replace('season-num-', ''), 10) || 1;
    $(seasonDiv)
      .find('a.ep-num')
      .each((_, epA) => {
        const raw = $(epA).attr('data-clse')?.trim() || $(epA).attr('href')?.trim() || '';
        if (!raw) return;
        const epUrl = decodeLink(raw, $(epA).attr('href')?.trim() ?? '');
        if (!epUrl) return;
        const epNum = parseInt($(epA).attr('data-ep-num') ?? '', 10) || 0;
        episodes.push({
          season: seasonNum,
          episode: epNum,
          name: $(epA).attr('title')?.trim() || `الحلقة ${epNum}`,
          url: resolveUrl(epUrl, MAIN_URL),
          data: resolveUrl(epUrl, MAIN_URL),
        });
      });
  });
  if (episodes.length === 0) throw new Error(`[${PROVIDER_ID}] no episodes found at ${url}`);
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
}

// --- Dean Edwards packer unpack (port of unpackPackerFromEval) ---

function intToBase36(n0: number): string {
  if (n0 === 0) return '0';
  let n = n0;
  const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
  let out = '';
  while (n > 0) {
    out = chars[n % 36] + out;
    n = Math.floor(n / 36);
  }
  return out;
}

function unpackPacker(evalText: string): string | null {
  try {
    const startFn = evalText.indexOf('function(p,a,c,k,e,d)');
    if (startFn === -1) return null;
    const braceOpen = evalText.indexOf('{', startFn);
    if (braceOpen === -1) return null;
    let depth = 0;
    let braceClose = -1;
    for (let i = braceOpen; i < evalText.length; i++) {
      if (evalText[i] === '{') depth++;
      else if (evalText[i] === '}') {
        depth--;
        if (depth === 0) { braceClose = i; break; }
      }
    }
    if (braceClose === -1) return null;
    const args = evalText.slice(braceClose + 1, braceClose + 8000);
    const strRe = /(['"])((?:\\\1|(?!\1).)*?)\1/g;
    const strings: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = strRe.exec(args)) !== null && strings.length < 2) {
      strings.push(m[2] ?? '');
    }
    const pVal = strings[0];
    if (pVal === undefined) return null;
    const nums = [...args.matchAll(/\d+/g)].map((x) => parseInt(x[0], 10));
    const aVal = nums[0] ?? 62;
    const cVal = nums[1] ?? 0;
    const kMatch = /\.split\(\s*['"]\|['"]\s*\)/.exec(args);
    let kList: string[] = [];
    if (kMatch && kMatch.index !== undefined) {
      const before = args.slice(Math.max(0, kMatch.index - 2000), kMatch.index);
      const kStr = strRe.exec(before);
      void kStr;
      const lastStr = [...before.matchAll(/(['"])((?:\\\1|(?!\1).)*?)\1/g)].pop();
      if (lastStr?.[2]) kList = lastStr[2].split('|');
    }
    void aVal;
    let p: string = pVal;
    for (let idx = cVal - 1; idx >= 0; idx--) {
      const key = intToBase36(idx);
      if (idx < kList.length && kList[idx]) {
        p = p.replace(new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), kList[idx] as string);
      }
    }
    return p;
  } catch {
    return null;
  }
}

const MEDIA_RE = /(https?:\/\/[^\s\"']+\.(?:m3u8|mp4|webm|mov)[^\s\"']*)/gi;

function unpackedMediaLinks(html: string): string[] {
  const found: string[] = [];
  const $ = cheerio.load(html);
  $('script').each((_, el) => {
    const content = $(el).html() ?? '';
    if (!content.includes('eval(')) return;
    const start = content.indexOf('eval(');
    const sample = content.slice(start, start + 20000);
    const unpacked = unpackPacker(sample);
    if (unpacked) {
      for (const mm of unpacked.matchAll(MEDIA_RE)) {
        if (mm[1]) found.push(mm[1]);
      }
    }
  });
  return found;
}

async function processEmbed(embedUrl: string, referer: string): Promise<Set<string>> {
  const result = new Set<string>();
  try {
    const { html } = await fetchHtml(embedUrl, referer);
    for (const mm of html.matchAll(MEDIA_RE)) {
      if (mm[1]) result.add(mm[1]);
    }
    for (const u of unpackedMediaLinks(html)) result.add(u);
    const $ = cheerio.load(html);
    const nested = $('iframe').first().attr('src');
    if (nested) {
      try {
        const { html: nestedHtml } = await fetchHtml(resolveUrl(nested, embedUrl), embedUrl);
        for (const mm of nestedHtml.matchAll(MEDIA_RE)) {
          if (mm[1]) result.add(mm[1]);
        }
        for (const u of unpackedMediaLinks(nestedHtml)) result.add(u);
      } catch {
        // Nested iframe is best-effort.
      }
    }
  } catch {
    // Embed fetch is best-effort.
  }
  return result;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const first = await fetchHtml(data, MAIN_URL);
  const $0 = cheerio.load(first.html);
  let form = $0('button.single-watch-btn').first().parent('form');
  if (form.length === 0) {
    $0('form').each((_, f) => {
      const act = $0(f).attr('action') ?? '';
      if (act.includes('3isk') || act.includes('watch')) {
        form = $0(f);
        return false;
      }
      return undefined;
    });
  }
  const firstPostUrl = form.attr('action');
  if (!firstPostUrl) return [];
  const formData: Record<string, string> = {};
  form.find('input[type=hidden]').each((_, input) => {
    const name = $0(input).attr('name');
    if (name) formData[name] = $0(input).attr('value') ?? '';
  });
  const watchBtn = $0('button.single-watch-btn').first();
  const btnName = watchBtn.attr('name');
  if (btnName) formData[btnName] = watchBtn.attr('value') ?? '';

  const post1 = await axios.post<string>(
    resolveUrl(firstPostUrl, data),
    new URLSearchParams(formData).toString(),
    { headers: { ...HEADERS, 'Content-Type': 'application/x-www-form-urlencoded', Referer: data }, timeout: TIMEOUT, responseType: 'text' },
  );
  const post1Text = typeof post1.data === 'string' ? post1.data : '';
  const nextPost = /var\s+myUrl\s*=\s*[\"']([^\"']+)[\"']/.exec(post1Text)?.[1];
  const newsVal = /myInput\.value\s*=\s*[\"']([^\"']+)[\"']/.exec(post1Text)?.[1];
  if (!nextPost || newsVal === undefined) return [];

  const post2 = await axios.post<string>(
    nextPost,
    new URLSearchParams({ news: newsVal, u: '', submit: 'submit' }).toString(),
    { headers: { ...HEADERS, 'Content-Type': 'application/x-www-form-urlencoded', Referer: first.url }, timeout: TIMEOUT, responseType: 'text' },
  );
  const post2Text = typeof post2.data === 'string' ? post2.data : '';
  const $2 = cheerio.load(post2Text);
  const iframes = $2('iframe')
    .toArray()
    .map((el) => $2(el).attr('src'))
    .filter((s): s is string => !!s);
  if (iframes.length === 0) return [];
  const baseIframe = resolveUrl(iframes[0], nextPost);

  const embedUrls: string[] = [];
  const embedMatch = /(https:\/\/3esk\.onl\/embed\/)(\d+)\/(.*)/.exec(baseIframe);
  if (embedMatch?.[1] && embedMatch[3] !== undefined) {
    for (let n = 1; n <= 5; n++) embedUrls.push(`${embedMatch[1]}${n}/${embedMatch[3]}`);
  } else {
    embedUrls.push(baseIframe);
  }

  const found = new Set<string>();
  for (const embedUrl of embedUrls) {
    for (const u of await processEmbed(embedUrl, first.url)) found.add(u);
  }
  return [...found].map((link) => ({
    url: link,
    quality: 'Unknown',
    type: (link.includes('.m3u8') ? 'hls' : 'mp4') as 'hls' | 'mp4',
    headers: { Referer: MAIN_URL },
    subtitles: [],
    provider: PROVIDER_ID,
  }));
}

export const eishkScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
