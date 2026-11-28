// Port of kotlin-source/Arabic/Witanime/WitanimeProvider.kt
// (class WitAnime, display name "WitAnime").
//
// CF-protected provider: requiresCloudflare: true, all GETs go through
// src/cloudflare/cfFetch().
//
// Faithfully ported: getMainPage (div.main-widget sections, anime-card vs
// episodes-card containers), search (/?search_param=animes&s=query,
// div.anime-list-content cards), load (h1.anime-details-title,
// processedEpisodeData XOR-obfuscated episode JSON), loadLinks (server-link
// registry decode via _zT/_zV + yonaplay go_to_player decode + px9 download
// links, each routed through extractStream()).
//
// Port-arounds:
// - CloudflareSolver.kt in the same dir is Android WebView + CookieManager
//   code and is NOT ported; TS uses the shared cfFetch() layer
//   (camoufox-js solve once on 403/503/429, cf_clearance cookie cached +
//   retried). Kotlin load()'s WebViewResolver interceptor is dropped too.
// - Kotlin mainUrl domain-update on solver redirect is NOT ported; the
//   solver finalUrl stays internal to cfFetch, so MAIN_URL is a const.
// - Kotlin TvType {Anime, AnimeMovie} => types: ['Anime'] (MediaType has no
//   AnimeMovie); movie pages still return type 'Movie' from load().
// - Kotlin PlayerAccess ExoPlayer hook + mega-webview dialog (Android UI)
//   is NOT ported; mega.nz links warn + skip.
// - VideaExtractor / MailruExtractor (closed, not in snapshot) => dropped;
//   the generic extractStream() path still runs, failures warn + skip.
// - The yonaplay dotplay-api branch is dropped (custom JSON API decode);
//   the decoded URL still goes through extractStream(), failures warn + skip.
// - Google Drive direct-download rewrite is dropped; the drive URL goes
//   through extractStream() as-is, failures warn + skip.
// - Kotlin coroutineScope/Semaphore(6) fan-out => TS sequential for-loop.
// - addScore/tags/showStatus from load(): LoadResult has no such fields,
//   dropped (status text only feeds the Anime vs Movie inference).
// - External <script src> chase for _zT/_zV/px9 blobs is dropped; the
//   whole-page regex (which covers inline scripts) is scanned instead.

import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'WitAnime';
const PROVIDER_NAME = 'WitAnime';

const MAIN_URL = 'https://witanime.you';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; SM-G975F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/83.0.4103.106 Mobile Safari/537.36';
const FRAMEWORK_HASH_FALLBACK = '9933bd27-92ea-4ee9-807d-e612029d6318';

function baseHeaders(referer?: string): Record<string, string> {
  return {
    'User-Agent': UA,
    Referer: referer ?? `${MAIN_URL}/`,
    'Accept-Language': 'ar,en-US;q=0.9',
    'Upgrade-Insecure-Requests': '1',
  };
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: baseHeaders(referer),
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function normalizeUrl(link: string | undefined | null, base: string): string | null {
  if (!link) return null;
  const t = link.trim();
  if (!t || t.startsWith('#') || t.toLowerCase().startsWith('javascript:')) return null;
  try {
    return new URL(t.startsWith('http') ? t : new URL(t, base).href).href;
  } catch {
    return null;
  }
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/`));
  const results: MediaResult[] = [];
  $('div.main-widget').each((_, widget) => {
    const sectionTitle = $(widget).find('div.main-didget-head h3').first().text().trim();
    if (!sectionTitle) return;
    const isEpisodeList = sectionTitle.includes('حلقات');
    const selector = isEpisodeList ? 'div.episodes-card-container' : 'div.anime-card-container';
    $(widget)
      .find(selector)
      .each((_, el) => {
        const a = isEpisodeList
          ? $(el).find('.ep-card-anime-title a').first()
          : $(el).find('a.overlay').first();
        const href = normalizeUrl(a.attr('href'), MAIN_URL);
        if (!href) return;
        const itemName = isEpisodeList
          ? a.text().trim()
          : $(el).find('.anime-card-title a').first().text().trim();
        if (!itemName) return;
        const epTitle = isEpisodeList ? $(el).find('.episodes-card-title a').first().text().trim() : '';
        const name = epTitle ? `${itemName} - ${epTitle}` : itemName;
        const poster = $(el).find('img').first().attr('src');
        results.push({
          name,
          url: href,
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Anime',
          poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
        });
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?search_param=animes&s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.anime-list-content div.anime-card-container').each((_, el) => {
    const href = normalizeUrl($(el).find('div.anime-card-poster a').first().attr('href'), MAIN_URL);
    if (!href) return;
    const title = $(el).find('div.anime-card-title h3 a').first().text().trim();
    if (!title) return;
    const poster = $(el).find('img.img-responsive').first().attr('src');
    results.push({
      name: title,
      url: href,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Anime',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

interface WitEpisodeJson {
  url?: string;
  number?: string | number;
  title?: string;
}

/** Decodes `var processedEpisodeData = '<b64>.<b64>'` via char-wise XOR. */
function decodeEpisodeData(encoded: string): WitEpisodeJson[] {
  const parts = encoded.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return [];
  let part1 = '';
  let part2 = '';
  try {
    part1 = Buffer.from(parts[0], 'base64').toString('utf-8');
    part2 = Buffer.from(parts[1], 'base64').toString('utf-8');
  } catch {
    return [];
  }
  if (!part1 || !part2) return [];
  let json = '';
  for (let i = 0; i < part1.length; i++) {
    json += String.fromCharCode(part1.charCodeAt(i) ^ part2.charCodeAt(i % part2.length));
  }
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as WitEpisodeJson[]) : [];
  } catch {
    return [];
  }
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url, url);
  const $ = cheerio.load(html);
  const title = $('h1.anime-details-title').first().text().trim();
  if (!title) throw new Error(`[WitAnime] no title for page: ${url}`);
  const posterAttr = $('div.anime-thumbnail img').first().attr('src');
  const poster = posterAttr ? resolveUrl(posterAttr, url) : undefined;
  const description = $('p.anime-story').first().text().trim() || undefined;

  let isMovie = false;
  $('.anime-info').each((_, el) => {
    const info = $(el).text();
    if (info.includes('النوع:') && info.includes('Movie')) isMovie = true;
  });

  const encoded = /var\s+processedEpisodeData\s*=\s*'([^']+)'/.exec(html)?.[1];
  const raw = encoded ? decodeEpisodeData(encoded) : [];
  const episodes: Episode[] = [];
  raw.forEach((ep, idx) => {
    if (!ep.url) return;
    const epUrl = normalizeUrl(String(ep.url), url);
    if (!epUrl) return;
    const parsed = typeof ep.number === 'number' ? ep.number : parseInt(String(ep.number ?? ''), 10);
    episodes.push({
      season: 1,
      episode: Number.isNaN(parsed) ? idx + 1 : parsed,
      name: String(ep.number ?? ep.title ?? 'حلقة'),
      url: epUrl,
      data: epUrl,
    });
  });

  if (episodes.length === 0) {
    return { url, title, description, poster, data: url, type: isMovie ? 'Movie' : 'Anime' };
  }
  episodes.sort((a, b) => a.episode - b.episode);
  return { url, title, description, poster, data: url, type: 'Anime', episodes };
}

function cleanBase64(s: string): string {
  return s.replace(/[^A-Za-z0-9+/=]/g, '');
}

function b64ToString(input: string | undefined): string {
  if (!input) return '';
  try {
    return Buffer.from(cleanBase64(input), 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

function lookupRegistry(reg: unknown, sid: string): unknown {
  if (reg === null || reg === undefined || typeof reg !== 'object') return null;
  if (Array.isArray(reg)) {
    const idx = parseInt(sid, 10);
    return !Number.isNaN(idx) && idx >= 0 && idx < reg.length ? reg[idx] : null;
  }
  const rec = reg as Record<string, unknown>;
  if (sid in rec) return rec[sid];
  return rec[String(parseInt(sid, 10))] ?? null;
}

function getParamOffsetFromConfig(config: unknown): number {
  try {
    if (config !== null && typeof config === 'object' && !Array.isArray(config)) {
      const rec = config as Record<string, unknown>;
      if (typeof rec['k'] !== 'string') return 0;
      const idx = parseInt(b64ToString(rec['k'] as string), 10);
      if (Number.isNaN(idx)) return 0;
      const d = rec['d'];
      if (Array.isArray(d)) {
        const v: unknown = d[idx];
        return typeof v === 'number' ? v : 0;
      }
    }
  } catch {
    // ignore
  }
  return 0;
}

/** Reverses the x18c resource blob, base64-decodes it, drops trailing bytes. */
function decodeX18cResource(resourceRaw: unknown, paramOffset: number): string {
  let raw = '';
  if (typeof resourceRaw === 'string') {
    raw = resourceRaw;
  } else if (resourceRaw !== null && typeof resourceRaw === 'object' && !Array.isArray(resourceRaw)) {
    const rec = resourceRaw as Record<string, unknown>;
    const v = rec['r'] ?? rec['resource'] ?? rec['data'];
    if (typeof v === 'string') raw = v;
  }
  if (!raw) return '';
  let decoded: Buffer;
  try {
    decoded = Buffer.from(cleanBase64([...raw].reverse().join('')), 'base64');
  } catch {
    return '';
  }
  if (decoded.length === 0) return '';
  const kept =
    paramOffset > 0 && paramOffset <= decoded.length
      ? decoded.subarray(0, decoded.length - paramOffset)
      : decoded;
  return kept.toString('utf-8').replace(/\0/g, '').trim();
}

function hexToBytes(hex: string | undefined): Buffer {
  if (!hex) return Buffer.alloc(0);
  const cleaned = hex.replace(/[^0-9a-fA-F]/g, '');
  if (cleaned.length === 0 || cleaned.length % 2 !== 0) return Buffer.alloc(0);
  return Buffer.from(cleaned, 'hex');
}

function xorWithKey(data: Buffer, key: Buffer): Buffer {
  if (key.length === 0) return data;
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) {
    out[i] = (data[i] ?? 0) ^ (key[i % key.length] ?? 0);
  }
  return out;
}

function processPxChunk(hex: string | undefined, secret: Buffer): string {
  const data = hexToBytes(hex);
  if (data.length === 0) return '';
  return xorWithKey(data, secret).toString('utf-8').replace(/\0/g, '').trim();
}

function parsePx9FromScript(js: string): {
  mr: string | null;
  xList: string[];
  pMap: Map<string, string[]>;
} {
  const mr = /var\s+_m\s*=\s*\{\s*"r"\s*:\s*"([^"]+)"/.exec(js)?.[1] ?? null;
  const xList: string[] = [];
  const xBody = /var\s+_x\s*=\s*\[(.*?)\]\s*;/s.exec(js)?.[1];
  if (xBody) {
    for (const m of xBody.matchAll(/"([^"]*)"/g)) xList.push(m[1] ?? '');
  }
  const pMap = new Map<string, string[]>();
  for (const m of js.matchAll(/var\s+(_p\d+)\s*=\s*\[(.*?)\]\s*;/gs)) {
    const items: string[] = [];
    for (const q of (m[2] ?? '').matchAll(/"([^"]*)"/g)) items.push(q[1] ?? '');
    pMap.set(m[1] ?? '', items);
  }
  return { mr, xList, pMap };
}

function decryptPx9All(mrBase64: string | null, xList: string[], pDict: Map<string, string[]>): string[] {
  if (!mrBase64) return [];
  let secret: Buffer;
  try {
    secret = Buffer.from(mrBase64, 'base64');
  } catch {
    return [];
  }
  const results: string[] = [];
  const count = Math.max(xList.length, pDict.size);
  for (let i = 0; i < count; i++) {
    const chunks = pDict.get(`_p${i}`);
    if (!chunks) continue;
    let seq: number[] | null = null;
    if (i < xList.length) {
      try {
        const arr: unknown = JSON.parse(processPxChunk(xList[i], secret));
        if (Array.isArray(arr) && arr.every((v): v is number => typeof v === 'number')) {
          seq = arr;
        }
      } catch {
        seq = null;
      }
    }
    const decrypted = chunks.map((ch) => processPxChunk(ch, secret));
    let final: string;
    if (seq && seq.length === decrypted.length) {
      const order = seq;
      const placed = new Array<string>(decrypted.length).fill('');
      decrypted.forEach((text, j) => {
        const pos = order[j] ?? -1;
        if (pos >= 0 && pos < placed.length) {
          placed[pos] = text;
        } else {
          const fallback = placed.indexOf('');
          if (fallback >= 0) placed[fallback] = text;
        }
      });
      final = placed.join('');
    } else {
      final = decrypted.join('');
    }
    const trimmed = final.replace(/\0/g, '').trim();
    if (trimmed) results.push(trimmed);
  }
  return results;
}

/** Decodes yonaplay `go_to_player('<b64>')` entries to raw URLs. */
async function decodeYonaplayLinks(yonaplayUrl: string, referer: string): Promise<string[]> {
  let html: string;
  try {
    html = await fetchHtml(yonaplayUrl, referer);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const m of html.matchAll(/go_to_player\('([^']+)'\)[\s\S]*?<span>([^<]+)<\/span>/g)) {
    let fixed = cleanBase64(m[1] ?? '');
    const pad = fixed.length % 4;
    if (pad !== 0) fixed += '='.repeat(4 - pad);
    try {
      const decoded = Buffer.from(fixed, 'base64').toString('utf-8').trim();
      if (decoded) out.push(decoded);
    } catch {
      // ignore malformed entries
    }
  }
  return out;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let html: string;
  try {
    html = await fetchHtml(data, data);
  } catch {
    return [];
  }

  const mParts = [1, 2, 3, 4].map((n) => new RegExp(`_m${n}\\s*=\\s*"([^"]+)"`).exec(html)?.[1] ?? '');
  const frameworkHash = mParts.every((p) => p !== '') ? mParts.join('') : FRAMEWORK_HASH_FALLBACK;

  const zT = /var\s+_zT\s*=\s*"([^"]+)"/.exec(html)?.[1] ?? '';
  const zV = /var\s+_zV\s*=\s*"([^"]+)"/.exec(html)?.[1] ?? '';
  let resourceReg: unknown = null;
  let configReg: unknown = null;
  try {
    resourceReg = JSON.parse(b64ToString(zT));
  } catch {
    resourceReg = null;
  }
  try {
    configReg = JSON.parse(b64ToString(zV));
  } catch {
    configReg = null;
  }

  const $ = cheerio.load(html);
  const candidates: string[] = [];
  $('a.server-link').each((_, el) => {
    const sid = $(el).attr('data-server-id');
    if (!sid) return;
    const link = decodeX18cResource(
      lookupRegistry(resourceReg, sid),
      getParamOffsetFromConfig(lookupRegistry(configReg, sid))
    );
    if (!link) return;
    candidates.push(
      link.includes('yonaplay.net/embed.php') && !link.includes('apiKey=')
        ? `${link}&apiKey=${frameworkHash}`
        : link
    );
  });

  const { mr, xList, pMap } = parsePx9FromScript(html);
  for (const dl of decryptPx9All(mr, xList, pMap)) {
    const httpIndex = dl.indexOf('http');
    const final = (httpIndex >= 0 ? dl.substring(httpIndex) : dl).replace(/\0/g, '').trim();
    if (final.startsWith('http')) candidates.push(final);
  }

  const seen = new Set<string>();
  const streams: StreamResult[] = [];

  async function pushLink(link: string): Promise<void> {
    if (seen.has(link)) return;
    seen.add(link);
    try {
      const extracted = await extractStream(link, data);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[WitAnime] unsupported host, skipping: ${link}`);
    }
  }

  for (const candidate of candidates) {
    if (candidate.includes('mega.nz')) {
      console.warn(`[WitAnime] mega webview link not portable, skipping: ${candidate}`);
      continue;
    }
    if (candidate.includes('yonaplay.net')) {
      for (const decoded of await decodeYonaplayLinks(candidate, data)) {
        if (decoded.includes('mega.nz')) {
          console.warn(`[WitAnime] mega webview link not portable, skipping: ${decoded}`);
          continue;
        }
        await pushLink(decoded);
      }
      continue;
    }
    await pushLink(candidate);
  }
  return streams;
}

export const witAnimeScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Anime'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
