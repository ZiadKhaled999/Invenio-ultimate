// Port of kotlin-source/Arabic/Phoenix.kt
// (class AnimePhoenixProvider, display name "anime-phoenix").
//
// Faithfully ported: getMainPage (latest + home-cols + movies sections),
// search (phoenix_search AJAX POST with nonce + HTML fallback), load
// (hero title/poster, movie watch button, /episodes/ grid with
// token/sig AJAX pagination), loadLinks (base64 JSON server blobs,
// iframe unwrap, GDrive direct, type=direct passthrough).
//
// Port-arounds:
// - Kotlin amap() (concurrent map) => TS sequential for-loop with try/catch.
// - android.util.Base64 => Buffer.from(..., 'base64'); URLDecoder =>
//   decodeURIComponent.
// - loadExtractor => extractStream with warn+skip on UnsupportedHostError.
// - Middle-episode URL synthesis kept (prefix + numeric range fill).

// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all GETs go through cfFetch from
// src/cloudflare/fetch.js instead of axios.get.
import axios from 'axios';
import * as cheerio from 'cheerio';
import { cfFetch } from '../../cloudflare/fetch.js';
import { cfCookies, hostOf } from '../../cloudflare/cookies.js';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'AnimePhoenixProvider';
const PROVIDER_NAME = 'anime-phoenix';

const MAIN_URL = 'https://anime-phoenix.com';
const TIMEOUT = 15000;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html',
      'Accept-Language': 'ar,en-US',
      Referer: MAIN_URL,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

const CHALLENGE_STATUSES = new Set([403, 503, 429]);

/** JSON variant of postForm for admin-ajax endpoints returning objects. */
async function postJson<T>(url: string, body: string, headers: Record<string, string>): Promise<T> {
  try {
    const res = await axios.post<T>(url, body, { headers, timeout: TIMEOUT });
    return res.data;
  } catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (status === undefined || !CHALLENGE_STATUSES.has(status)) throw err;
    await cfFetch(MAIN_URL);
    const jar = cfCookies.get(hostOf(url));
    const cookie = jar
      ? Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join('; ')
      : undefined;
    const retry = await axios.post<T>(url, body, {
      headers: cookie ? { ...headers, Cookie: cookie } : headers,
      timeout: TIMEOUT,
    });
    return retry.data;
  }
}

function epCard($: cheerio.CheerioAPI, el: AnyNode, isMovie: boolean): MediaResult | null {
  const a = $(el).is('a') ? $(el) : $(el).find('a').first();
  const href = a.attr('href');
  const name =
    $(el).find('.FJ-Phoenix-Anastasia-EpCard-Name').first().text().trim() ||
    $(el).find('h3').first().text().trim() ||
    a.text().trim();
  if (!href || !name) return null;
  const poster = $(el).find('img').first().attr('src')?.trim() || undefined;
  const clean = name.split(' - ')[0]?.trim() || name;
  return {
    name: clean,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: isMovie || href.includes('/movies/') ? 'Movie' : 'TvSeries',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const url = page > 1 ? `${MAIN_URL}/page/${page}/` : MAIN_URL;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('main .FJ-Phoenix-Anastasia-Latest, main')
    .first()
    .find('a.FJ-Phoenix-Anastasia-EpCard')
    .each((_, el) => {
      const r = epCard($, el, false);
      if (r) results.push(r);
    });
  $('section.home-cols div.home-cols-col').each((_, col) => {
    const sectionMovie = $(col).find('h2.home-cols-title').first().text().trim().includes('فيلم') || false;
    $(col)
      .find('a.home-cols-card')
      .each((_, el) => {
        const href = $(el).attr('href');
        const name = $(el).find('h3.home-cols-name').first().text().trim();
        if (!href || !name) return;
        results.push({
          name,
          url: resolveUrl(href, MAIN_URL),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: href.includes('/movies/') || sectionMovie ? 'Movie' : 'TvSeries',
          poster: $(el).find('img.home-cols-thumb').first().attr('src')?.trim() || undefined,
        });
      });
  });
  $('section.FJ-Phoenix-Anastasia-Movies a.FJ-Phoenix-Anastasia-EpCard').each((_, el) => {
    const r = epCard($, el, true);
    if (r) results.push(r);
  });
  return results;
}

interface PhoenixSearchItem {
  title_ar?: string;
  title_en?: string;
  url?: string;
  thumbnail_url?: string;
  item_type?: string;
}

async function search(query: string): Promise<MediaResult[]> {
  try {
    const searchPage = await fetchHtml(`${MAIN_URL}/search/?q=${encodeURIComponent(query)}`);
    const nonce = /"nonce"\s*:\s*"([a-f0-9]+)"/.exec(searchPage)?.[1] ?? '25ccbcb8fb';
    const res = await postJson<{ success?: boolean; data?: { results?: PhoenixSearchItem[] } }>(
      `${MAIN_URL}/wp-admin/admin-ajax.php`,
      new URLSearchParams({
        action: 'phoenix_search',
        nonce,
        q: query,
        type: 'all',
        genre: '',
        status: '',
        year: '',
        season: '',
        sort: 'relevance',
        page: '1',
        per_page: '25',
        dropdown: '0',
      }).toString(),
      {
        'User-Agent': BROWSER_UA,
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Referer: MAIN_URL,
      }
    );
    const items = res?.data?.results ?? [];
    if (items.length > 0) {
      return items
        .filter((it) => it.title_ar || it.title_en)
        .map((it): MediaResult => {
          const url = resolveUrl(it.url, MAIN_URL);
          const movie = it.item_type === 'movie' || url.includes('/movies/');
          return {
            name: it.title_ar || it.title_en || 'Unknown',
            url,
            provider: PROVIDER_ID,
            providerName: PROVIDER_NAME,
            type: movie ? 'Movie' : 'TvSeries',
            poster: it.thumbnail_url || undefined,
          };
        });
    }
  } catch {
    // Fall through to the HTML fallback.
  }
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search/?q=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('div.FJ-episode-wrap').each((_, el) => {
    const nameEl = $(el).find('a.FJ-Phoenix-Anastasia-EpCard-Name').first();
    const href = nameEl.attr('href') || $(el).find('a').first().attr('href');
    const name = nameEl.text().trim();
    if (!href || !name) return;
    results.push({
      name,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: href.includes('/movies/') ? 'Movie' : 'TvSeries',
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const title =
    $('h1.FJ-Phoenix-Hero-Title').first().text().trim() || $('h1.FJ-CC-Title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('.FJ-Phoenix-Hero-Poster img').first().attr('src')?.trim() || undefined;
  const description = $('.FJ-Phoenix-Desc-Full').first().text().trim() || undefined;
  const isMovie = url.includes('/movies/');

  if (isMovie) {
    const watch = $('a.FJ-Btn-Watch').first().attr('href');
    const data = watch ? resolveUrl(watch, url) : `${url.replace(/\/$/, '')}/watch`;
    return { url, title, description, poster, data, type: 'Movie' };
  }

  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  try {
    const epHtml = await fetchHtml(`${url.replace(/\/$/, '')}/episodes/`);
    const $$ = cheerio.load(epHtml);
    $$('div#episodesGrid a.FJ-episode-wrap').each((_, el) => {
      const href = $$(el).attr('href') || $$(el).find('a').first().attr('href');
      const name =
        $$(el).find('.FJ-Phoenix-Anastasia-EpCard-Name').first().text().trim() || $$(el).text().trim();
      if (!href || !name) return;
      const epNum = parseInt(/(\d+)\s*$/.exec(name)?.[1] ?? '', 10) || 0;
      const abs = resolveUrl(href, url);
      episodes.push({ season: 1, episode: epNum, name, url: abs, data: abs });
    });
    const totalPages =
      parseInt($$('#pagination').first().attr('data-total') ?? '', 10) ||
      parseInt($$('.FJ-Phoenix-Anastasia-Pagination-Wrap').first().attr('data-total') ?? '', 10) ||
      0;
    if (totalPages > 1 && episodes.length > 0) {
      const token = /"token"\s*:\s*"([^"]+)"/.exec(epHtml)?.[1];
      const sig = /"sig"\s*:\s*"([^"]+)"/.exec(epHtml)?.[1];
      if (token && sig) {
        try {
          const last = await cfFetch(
            `${MAIN_URL}/wp-admin/admin-ajax.php?action=fj_get_episodes&token=${encodeURIComponent(token)}&sig=${sig}&page=${totalPages}&sort=oldest&search=`,
            { headers: { 'User-Agent': BROWSER_UA, Referer: url }, timeout: TIMEOUT }
          );
          const lastHtml = (last.data as { data?: { html?: string } } | undefined)?.data?.html ?? '';
          const $$$ = cheerio.load(lastHtml);
          const extra: typeof episodes = [];
          $$$('a.FJ-episode-wrap').each((_, el) => {
            const href = $$$(el).attr('href') || $$$(el).find('a').first().attr('href');
            const name = $$$(el).text().trim();
            if (!href || !name) return;
            const epNum = parseInt(/(\d+)\s*$/.exec(name)?.[1] ?? '', 10) || 0;
            const abs = resolveUrl(href, url);
            extra.push({ season: 1, episode: epNum, name, url: abs, data: abs });
          });
          if (extra.length > 0) {
            const firstEp = Math.min(...episodes.map((e) => e.episode).filter((n) => n > 0));
            const lastEp = Math.max(...extra.map((e) => e.episode).filter((n) => n > 0));
            if (Number.isFinite(firstEp) && Number.isFinite(lastEp) && lastEp > firstEp) {
              const sample = extra[0]!;
              const urlPrefix = sample.url.replace(/\d+\/?$/, '');
              const namePrefix = (sample.name ?? '').replace(/\d+\s*$/, '');
              for (let n = firstEp + 1; n < lastEp; n++) {
                if (episodes.some((e) => e.episode === n) || extra.some((e) => e.episode === n)) continue;
                const abs = `${urlPrefix}${n}`;
                episodes.push({ season: 1, episode: n, name: `${namePrefix}${n}`, url: abs, data: abs });
              }
              episodes.push(...extra);
            }
          }
        } catch {
          // Pagination is best-effort.
        }
      }
    }
  } catch {
    // Fall through to the fallback selector.
  }
  if (episodes.length === 0) {
    $('div.FJ-EpsGrid a')
      .toArray()
      .reverse()
      .forEach((el) => {
        const href = $(el).attr('href') || $(el).attr('title');
        const name = $(el).attr('title')?.trim() || $(el).text().trim();
        if (!href || !name) return;
        const abs = resolveUrl(href, url);
        episodes.push({
          season: 1,
          episode: parseInt(/(\d+)\s*$/.exec(name)?.[1] ?? '', 10) || 0,
          name,
          url: abs,
          data: abs,
        });
      });
  }
  episodes.sort((a, b) => a.episode - b.episode);
  return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
}

function decodeServerBlob(raw: string): { name?: string; type?: string; link?: string } | null {
  try {
    const decoded = Buffer.from(raw.trim(), 'base64').toString('utf-8');
    const json = decodeURIComponent(decoded);
    return JSON.parse(json) as { name?: string; type?: string; link?: string };
  } catch {
    return null;
  }
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data));
  const blobs = $('a.server-link[data-server]')
    .toArray()
    .map((el) => $(el).attr('data-server') ?? '')
    .filter((s) => s.length > 0);
  const streams: StreamResult[] = [];
  for (const blob of blobs) {
    const server = decodeServerBlob(blob);
    if (!server?.link) continue;
    let finalUrl = server.link;
    if (server.type === 'iframe' && server.link.includes('<iframe')) {
      const src = cheerio.load(server.link)('iframe').first().attr('src');
      if (!src) continue;
      finalUrl = resolveUrl(src, data);
    }
    if (finalUrl.includes('drive.google.com')) {
      const fileId =
        /\/file\/d\/([0-9A-Za-z_-]{10,})/.exec(finalUrl)?.[1] ??
        /[?&]id=([0-9A-Za-z_-]{10,})/.exec(finalUrl)?.[1];
      if (fileId) {
        streams.push({
          url: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
          quality: 'Unknown',
          type: 'mp4',
          headers: { Referer: 'https://drive.google.com/' },
          subtitles: [],
          provider: PROVIDER_ID,
        });
        continue;
      }
    }
    if (server.type === 'direct') {
      streams.push({
        url: finalUrl,
        quality: 'Unknown',
        type: finalUrl.includes('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: MAIN_URL },
        subtitles: [],
        provider: PROVIDER_ID,
      });
      continue;
    }
    try {
      const extracted = await extractStream(finalUrl, data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${finalUrl}`);
    }
  }
  return streams;
}

export const phoenixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Anime', 'Movie'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
