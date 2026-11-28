// Port of kotlin-source/Arabic/lody.kt
// (class LodyNet, display name "LodyNet").
//
// Faithfully ported: getMainPage (IndexNewlyField sections + pinned),
// search (RequestSearch.php JSON + per-result poster harvest), load
// (category-page redirect, episode slider, movie fallback), loadLinks
// (SeoData.Id + ServersWatch, base64 embeds, RequestServerEmbed POST,
// vidlo sources ladder, lodynet embed iframe, extractStream routing).
//
// Port-arounds:
// - tags/recommendations from load(): LoadResult has no such fields,
//   dropped (categories merged out).
// - Kotlin amap() fan-out => sequential for-loops (search poster harvest
//   and server processing).
// - SmartPlayer AES-CBC decrypt (javax.crypto, custom IV candidates over
//   api/v1/video) is Android-crypto-specific and NOT ported; those embeds
//   fall through to extractStream with warn+skip instead of emitting
//   unplayable API URLs.
// - android.util.Base64 => Buffer.from(..., 'base64').

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'LodyNet';
const PROVIDER_NAME = 'LodyNet';

const MAIN_URL = 'https://lodynet.watch';
const SEARCH_API = `${MAIN_URL}/wp-content/themes/Lodynet2020/Api/RequestSearch.php`;
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';

interface SearchResultJson {
  Title?: string | null;
  Url?: string;
  Cover?: string | null;
}

interface ServerJson {
  Name?: string | null;
  Embed?: string | null;
  Id?: number | null;
  Encrypted?: boolean | null;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function posterFromStyleOrAttr(
  $: cheerio.CheerioAPI,
  el: AnyNode,
): string | undefined {
  const dataSrc = $(el).attr('data-src')?.trim();
  if (dataSrc) return dataSrc;
  const style = $(el).attr('style') ?? '';
  const m = /url\s*\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(style);
  return m?.[1]?.trim() || undefined;
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function decodeB64(input: string): string {
  if (!input.trim()) return '';
  try {
    return Buffer.from(input.trim(), 'base64').toString('utf-8');
  } catch {
    return '';
  }
}

function qualityFromLabel(label: string): string {
  const m = /(\d{3,4})\s*p?/i.exec(label);
  return m?.[1] ? `${m[1]}p` : 'Unknown';
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MAIN_URL));
  const results: MediaResult[] = [];
  $('#IndexPinned .ItemPinnedField').each((_, item) => {
    const name = $(item).find('.NewlyTitle').first().text().trim();
    const href = $(item).find('a').first().attr('href');
    if (!name || !href) return;
    const cover = $(item).find('.NewlyCover').first();
    results.push({
      name,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: cover.length ? posterFromStyleOrAttr($, cover[0] as AnyNode) : undefined,
    });
  });
  $('.IndexNewlyField').each((_, container) => {
    $(container)
      .find('.ItemNewlyField')
      .each((_, item) => {
        const name = $(item).find('.NewlyTitle').first().text().trim();
        const href = $(item).find('a').first().attr('href');
        if (!name || !href) return;
        const cover = $(item).find('.NewlyCover').first();
        results.push({
          name,
          url: resolveUrl(href, MAIN_URL),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Movie',
          poster: cover.length ? posterFromStyleOrAttr($, cover[0] as AnyNode) : undefined,
        });
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<string>(
    `${SEARCH_API}?value=${encodeURIComponent(query)}`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT, responseType: 'text' },
  );
  const text = typeof res.data === 'string' ? res.data : '';
  let items: SearchResultJson[] = [];
  try {
    const parsed = JSON.parse(text) as unknown;
    const raw = Array.isArray(parsed) && parsed.length >= 2 ? parsed[1] : [];
    items = Array.isArray(raw) ? (raw as SearchResultJson[]) : [];
  } catch {
    return [];
  }
  const results: MediaResult[] = [];
  for (const item of items) {
    if (!item.Url || !item.Title) continue;
    const fullLink = resolveUrl(item.Url, MAIN_URL);
    let poster = item.Cover || undefined;
    try {
      const $$ = cheerio.load(await fetchHtml(fullLink));
      const cover = $$('#CoverSingle').first();
      poster =
        (cover.length ? posterFromStyleOrAttr($$, cover[0] as AnyNode) : undefined) ??
        poster;
    } catch {
      // Keep the API cover.
    }
    results.push({
      name: item.Title,
      url: fullLink,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'TvSeries',
      poster,
    });
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  let $ = cheerio.load(await fetchHtml(url));
  const isCategory = $('#ListEpisodes').length === 0 && $('#AreaNewly .ItemNewly a').length > 0;
  if (isCategory) {
    const firstEp = $('#AreaNewly .ItemNewly a').first().attr('href');
    if (firstEp) {
      const doc = cheerio.load(await fetchHtml(resolveUrl(firstEp, MAIN_URL)));
      if (doc('#ListEpisodes').length > 0 || doc('#AreaWetch').length > 0) $ = doc;
    }
  }

  let title = $('h1#PrimaryTitle').first().text().trim();
  title = title.replace(/\s*-*\s*(\d+\s*|)\s*(الحلقة|حلقة)\s*\d+.*/g, '').trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const description = $('#ContentDetails p').first().text().trim() || undefined;
  const cover = $('#CoverSingle').first();
  const poster = cover.length ? posterFromStyleOrAttr($, cover[0] as AnyNode) : undefined;
  const yearText = $('#DateDetails').first().attr('content') ?? '';
  const year = parseInt(yearText.slice(0, 4), 10) || undefined;

  const episodes = $('#ListEpisodes .ItemEpisode, #ListEpisodes .CurrentEpisode')
    .toArray()
    .map((el) => {
      const href = $(el).attr('href');
      const epName = $(el).text().trim();
      if (!href || !epName) return null;
      const abs = resolveUrl(href, MAIN_URL);
      const fromId = parseInt(($(el).attr('id') ?? '').replace('Ep', ''), 10);
      return {
        season: 1,
        episode: Number.isNaN(fromId) ? parseInt(/(\d+)/.exec(epName)?.[1] ?? '0', 10) || 0 : fromId,
        name: epName,
        url: abs,
        data: abs,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);

  if (episodes.length > 0) {
    return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes };
  }
  return { url, title, description, poster, year, data: url, type: 'Movie' };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const pageHtml = await fetchHtml(data);
  const $ = cheerio.load(pageHtml);
  const scriptContent = $('script')
    .toArray()
    .map((el) => $(el).html() ?? '')
    .join('\n');
  const postId = /SeoData\.Id\s*=\s*(\d+)/.exec(scriptContent)?.[1];
  if (!postId) return [];
  const tokenVidlo = /"TokenVidlo"\s*:\s*"([^"]+)"/.exec(pageHtml)?.[1] ?? '';

  let servers: ServerJson[] = [];
  const serversJson = /ServersWatch\s*:\s*(\[\s*\{.*?\}\s*\])/s.exec(scriptContent)?.[1];
  if (serversJson) {
    try {
      const parsed = JSON.parse(serversJson) as ServerJson[];
      if (Array.isArray(parsed)) servers = parsed;
    } catch {
      // Fall through to button parsing.
    }
  }
  if (servers.length === 0) {
    $('#AllServerWatch button').each((_, btn) => {
      const serverId = /SwitchServer\(this,\s*(\d+)/.exec($(btn).attr('onclick') ?? '')?.[1];
      if (serverId) {
        servers.push({ Name: $(btn).text().trim(), Id: parseInt(serverId, 10), Encrypted: true });
      }
    });
  }

  let baseUrl = MAIN_URL;
  try {
    const u = new URL(data);
    baseUrl = `${u.protocol}//${u.host}`;
  } catch {
    // Keep MAIN_URL.
  }
  const embedApi = `${baseUrl}/wp-content/themes/Lodynet2020/Api/RequestServerEmbed.php`;
  const streams: StreamResult[] = [];

  for (const server of servers) {
    try {
      let embedUrl = '';
      if (server.Embed?.trim()) {
        embedUrl = decodeB64(server.Embed);
      } else if (server.Encrypted && server.Id != null) {
        const res = await axios.post<string>(
          embedApi,
          new URLSearchParams({ PostID: postId, ServerID: String(server.Id) }).toString(),
          {
            headers: {
              'User-Agent': UA,
              'X-Requested-With': 'XMLHttpRequest',
              Referer: data,
              Origin: baseUrl,
              Accept: '*/*',
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            },
            timeout: TIMEOUT,
            responseType: 'text',
          },
        );
        embedUrl = (typeof res.data === 'string' ? res.data : '').trim().replace(/"/g, '').replace(/\\\//g, '/');
      }
      if (embedUrl.startsWith('//')) embedUrl = `https:${embedUrl}`;
      if (!embedUrl.startsWith('http')) continue;

      const name = server.Name ?? '';
      const isVidlo =
        name.toLowerCase().includes('vidlo') ||
        name.toLowerCase().includes('vid lo') ||
        embedUrl.toLowerCase().includes('vidlo');
      if (isVidlo) {
        const withToken = tokenVidlo
          ? embedUrl.includes('?')
            ? `${embedUrl}&${tokenVidlo.replace(/^\?/, '')}`
            : `${embedUrl}${tokenVidlo}`
          : embedUrl;
        try {
          const vidloRes = await axios.get<string>(withToken, {
            headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
            timeout: TIMEOUT,
            responseType: 'text',
          });
          const vidloHtml = typeof vidloRes.data === 'string' ? vidloRes.data : '';
          const sourcesBlock = /sources\s*:\s*\[(.*?)\]/s.exec(vidloHtml)?.[1] ?? '';
          const files = [...sourcesBlock.matchAll(/file\s*:\s*"([^"]+)"/g)].map((m) => m[1] as string);
          const labels = [...sourcesBlock.matchAll(/label\s*:\s*"([^"]+)"/g)].map((m) => m[1] as string);
          files.forEach((file, i) => {
            const label = labels[i] ?? 'Unknown';
            streams.push({
              url: file,
              quality: file.endsWith('.m3u8') ? 'Unknown' : qualityFromLabel(label),
              type: file.endsWith('.m3u8') ? 'hls' : 'mp4',
              headers: { Referer: `${MAIN_URL}/` },
              subtitles: [],
              provider: PROVIDER_ID,
            });
          });
        } catch {
          // Vidlo fetch is best-effort.
        }
        continue;
      }

      if (embedUrl.includes('lodynet') && embedUrl.includes('/embed')) {
        try {
          const embedDoc = cheerio.load(await fetchHtml(embedUrl));
          const realSource = embedDoc('iframe').first().attr('src');
          if (realSource) embedUrl = realSource;
        } catch {
          // Keep the original embed URL.
        }
      }
      try {
        const extracted = await extractStream(embedUrl, data);
        for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
      }
    } catch {
      // Per-server failures are isolated.
    }
  }
  return streams;
}

export const lodyScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
