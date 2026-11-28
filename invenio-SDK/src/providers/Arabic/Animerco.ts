// Port of kotlin-source/Arabic/Animerco.kt
// (class animerco, display name "Animerco").
//
// Faithfully ported: dynamic main-URL resolution (GET gat.animerco.org
// final-URL), getMainPage (featured + 3 media sections), search (?s=
// 3-page deduped), load (season lists + episode grids with season-number
// inference + parent-season fallback), loadLinks (dt_main_ajax nonce +
// player_ajax POST -> embed_url/iframe -> megabox Inertia / yonaplay
// base64 / gdrive direct / extractStream routing).
//
// Port-arounds:
// - Kotlin CloudflareKiller + Semaphore(12)/Channel fan-out => plain
//   axios + sequential for-loop (no concurrency limiter needed).
// - Videa/MailRu/EarnVids dedicated extractors => extractStream with
//   warn+skip (no per-host extractor classes in TS).
// - Score/tags from load(): LoadResult has no such fields, dropped.
// - TvType AnimeMovie/OVA => 'Anime'/'Movie' by URL+type text.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Animerco';
const PROVIDER_NAME = 'Animerco';

const GATE_URL = 'https://gat.animerco.org';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';

let resolvedMain: string | null = null;

async function resolveMainUrl(): Promise<string> {
  if (resolvedMain) return resolvedMain;
  try {
    const res = await axios.get(GATE_URL, {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
      maxRedirects: 5,
    });
    const finalUrl =
      (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? GATE_URL;
    resolvedMain = finalUrl.trim().replace(/\/$/, '');
  } catch {
    resolvedMain = GATE_URL;
  }
  return resolvedMain;
}

/** Test hook: reset the cached resolved domain between unit tests. */
export function __resetAnimercoForTests(): void {
  resolvedMain = null;
}

function normalizeHref(href: string | undefined, base: string): string {
  if (!href) return base;
  let s = href.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('http://')) s = `https://${s.slice(7)}`;
  try {
    return new URL(s, base).href;
  } catch {
    return s;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      Referer: referer ?? (await resolveMainUrl()),
    },
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 5,
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function animeCard($: cheerio.CheerioAPI, el: AnyNode, base: string): MediaResult | null {
  const a = $(el).find('a[href]').first();
  const href = a.attr('href');
  const title = $(el).find('div.info a h3').first().text().trim() || a.text().trim();
  if (!href || !title) return null;
  const poster =
    $(el).find('a.image').first().attr('data-src')?.trim() ||
    $(el).find('img').first().attr('data-src')?.trim() ||
    $(el).find('img').first().attr('src')?.trim() ||
    undefined;
  const url = normalizeHref(href, base);
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: url.includes('/movie') ? 'Movie' : 'TvSeries',
    poster,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const base = await resolveMainUrl();
  const $ = cheerio.load(await fetchHtml(base));
  const results: MediaResult[] = [];
  $('div.featured-slider div.anime-card').each((_, el) => {
    const r = animeCard($, el, base);
    if (r) results.push(r);
  });
  const pushSection = (needle: string): void => {
    $('div.media-section').each((_, section) => {
      if (!$(section).text().includes(needle)) return;
      $(section)
        .find('div.episode-card, div.anime-card')
        .each((_, el) => {
          const epSuffix = $(el).find('a.episode span').first().text().trim();
          const r = animeCard($, el, base);
          if (!r) return;
          results.push(epSuffix ? { ...r, name: `${r.name} - ${epSuffix}` } : r);
        });
    });
  };
  pushSection('آخر الحلقات المضافة');
  pushSection('آخر الأنميات المضافة');
  pushSection('آخر الأفلام المضافة');
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const base = await resolveMainUrl();
  const encoded = encodeURIComponent(query);
  const seen = new Set<string>();
  const results: MediaResult[] = [];
  for (let page = 1; page <= 3; page++) {
    const url = page === 1 ? `${base}/?s=${encoded}` : `${base}/page/${page}/?s=${encoded}`;
    let cards: MediaResult[] = [];
    try {
      const $ = cheerio.load(await fetchHtml(url));
      $('div.search-card').each((_, el) => {
        const a = $(el).find('a.image[href]').first();
        const href = a.attr('href');
        const title = $(el).find('div.info h3').first().text().trim();
        if (!href || !title || seen.has(href)) return;
        seen.add(href);
        const poster =
          a.attr('data-src')?.trim() ||
          $(el).find('img').first().attr('data-src')?.trim() ||
          undefined;
        cards.push({
          name: title,
          url: normalizeHref(href, base),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'TvSeries',
          poster: poster || undefined,
        });
      });
    } catch {
      break;
    }
    if (cards.length === 0) break;
    results.push(...cards);
  }
  return results;
}

function seasonNumberFromTitle(title: string): number {
  const m = /(\d+)/.exec(title);
  return m?.[1] ? parseInt(m[1], 10) : 1;
}

async function load(url: string): Promise<LoadResult> {
  const base = await resolveMainUrl();
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('div.media-title h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster =
    $('div.anime-card div.image').first().attr('data-src')?.trim() ||
    $('div.anime-card img').first().attr('src')?.trim() ||
    undefined;
  const description = $('div.media-story div.content p').first().text().trim() || undefined;
  const typeText = $('div.media-info li:contains(النوع) span').first().text().trim();
  const isMovie =
    /movie|film/i.test(typeText) || url.includes('/movies/') || url.includes('/movie/');

  if (isMovie) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }

  const seasonHrefs = $('div.media-seasons ul.episodes-lists li a.title[href]')
    .toArray()
    .map((el) => normalizeHref($(el).attr('href'), base));

  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  if (seasonHrefs.length > 0) {
    for (const seasonUrl of seasonHrefs) {
      let seasonNum = 1;
      try {
        const $$ = cheerio.load(await fetchHtml(seasonUrl, url));
        seasonNum = seasonNumberFromTitle($$('div.media-title h1').first().text().trim());
        $$('ul.episodes-lists#filter li, ul.episodes-lists li').each((_, li) => {
          const a = $$(li).find('a.title[href]').first();
          const href = a.attr('href');
          const name = a.find('h3').first().text().trim() || a.text().trim();
          if (!href || !name) return;
          const epNum =
            parseInt($$(li).attr('data-number') ?? '', 10) ||
            parseInt(/(\d+)/.exec(name)?.[1] ?? '', 10) ||
            0;
          const abs = normalizeHref(href, base);
          episodes.push({ season: seasonNum, episode: epNum, name, url: abs, data: abs });
        });
      } catch {
        // Skip failed season pages.
      }
    }
    if (episodes.length > 0) {
      episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
      return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
    }
  }

  const parentHref = $(
    'a.btn.seasons, a.seasons, div.page-controls a.btn.seasons, div.page-controls a.seasons, a[title*="المواسم"]',
  )
    .first()
    .attr('href');
  if (parentHref && normalizeHref(parentHref, base) !== url) {
    return load(normalizeHref(parentHref, base));
  }
  return {
    url, title, description, poster, data: url, type: 'TvSeries',
    episodes: [{ season: 1, episode: 1, name: title, url, data: url }],
  };
}

interface PlayerAjax {
  embed_url?: string;
  type?: string;
}

function ensureHttps(u: string): string {
  const s = u.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('http://')) return `https://${s.slice(7)}`;
  return s;
}

async function fetchPlayerPageStreams(pageUrl: string, referer: string): Promise<string[]> {
  const found: string[] = [];
  try {
    const html = await fetchHtml(pageUrl, referer);
    const iframe = cheerio.load(html)('iframe').first().attr('src');
    if (iframe) {
      try {
        const inner = await fetchHtml(ensureHttps(iframe), pageUrl);
        for (const m of inner.matchAll(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*/g)) {
          if (m[0]) found.push(m[0]);
        }
      } catch {
        // Best-effort.
      }
    }
    for (const m of html.matchAll(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*/g)) {
      if (m[0]) found.push(m[0]);
    }
  } catch {
    // Best-effort.
  }
  return found;
}

async function decodeYonaplay(yonaUrl: string, base: string, referer: string): Promise<string[]> {
  const out: string[] = [];
  try {
    const html = await fetchHtml(yonaUrl, base);
    const b64 = /go_to_player\('([A-Za-z0-9+/=]+)'\)/.exec(html)?.[1];
    if (b64) {
      let padded = b64.trim();
      while (padded.length % 4 !== 0) padded += '=';
      const decoded = Buffer.from(padded, 'base64').toString('utf-8').trim();
      if (decoded.includes('drive.google.com/file/d/')) {
        const fileId = /\/file\/d\/([0-9A-Za-z_-]{10,})/.exec(decoded)?.[1];
        if (fileId) {
          out.push(`https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`);
          return out;
        }
      }
      if (/^https?:\/\//i.test(decoded)) {
        out.push(decoded);
        return out;
      }
      const inner = decoded.match(/https?:\/\/[^\s"'<>]+/)?.[0];
      if (inner) {
        out.push(inner);
        return out;
      }
    }
    const iframe = cheerio.load(html)('iframe').first().attr('src');
    if (iframe) out.push(ensureHttps(iframe));
  } catch {
    // Best-effort.
  }
  void referer;
  return out;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const base = await resolveMainUrl();
  const ajaxUrl = `${base}/wp-admin/admin-ajax.php`;
  const pageHtml = await fetchHtml(data);
  const $ = cheerio.load(pageHtml);
  const scriptText = $('script#dt_main_ajax-js-extra').html() ?? pageHtml;
  const nonce = /"nonce"\s*:\s*"([a-f0-9]+)"/.exec(scriptText)?.[1] ?? '';

  const buttons = $('ul.server-list li a.option')
    .toArray()
    .map((el) => ({
      name: $(el).find('span.server').first().text().trim() || $(el).text().trim() || 'server',
      post: $(el).attr('data-post') ?? '',
      nume: $(el).attr('data-nume') ?? '',
      type: $(el).attr('data-type') ?? '',
      security: $(el).attr('data-nonce') ?? nonce,
    }))
    .filter((b) => b.post && b.nume);

  const embedTargets: Array<{ abs: string; name: string }> = [];
  for (const btn of buttons) {
    try {
      const res = await axios.post<PlayerAjax | string>(
        ajaxUrl,
        new URLSearchParams({
          action: 'player_ajax',
          post: btn.post,
          nume: btn.nume,
          type: btn.type,
          ...(btn.security ? { security: btn.security, nonce: btn.security } : {}),
        }).toString(),
        {
          headers: {
            'User-Agent': UA,
            Referer: data,
            Accept: 'application/json, text/javascript, */*',
            'X-Requested-With': 'XMLHttpRequest',
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          },
          timeout: TIMEOUT,
          responseType: 'text',
        },
      );
      const raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
      let embed = '';
      try {
        const parsed = (typeof res.data === 'string' ? JSON.parse(raw) : res.data) as PlayerAjax;
        embed = parsed.embed_url ?? '';
      } catch {
        embed = /<iframe[^>]+src=["']([^"']+)["']/.exec(raw)?.[1] ?? '';
      }
      if (embed) embedTargets.push({ abs: ensureHttps(embed), name: btn.name });
    } catch {
      // Skip failed buttons.
    }
  }

  const streams: StreamResult[] = [];
  for (const { abs, name } of embedTargets) {
    const low = abs.toLowerCase();
    if (low.includes('yonaplay.net')) {
      const decoded = await decodeYonaplay(abs, base, data);
      for (const u of decoded) {
        if (u.includes('drive.usercontent.google.com')) {
          streams.push({
            url: u, quality: 'Unknown', type: 'mp4',
            headers: { Referer: 'https://drive.google.com/' }, subtitles: [], provider: PROVIDER_ID,
          });
        } else {
          try {
            const extracted = await extractStream(u, data);
            for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
          } catch {
            console.warn(`[${PROVIDER_ID}] unsupported host, skipping (${name}): ${u}`);
          }
        }
      }
      continue;
    }
    if (low.includes('drive.google.com')) {
      const fileId = /\/file\/d\/([0-9A-Za-z_-]{10,})/.exec(abs)?.[1];
      if (fileId) {
        streams.push({
          url: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
          quality: 'Unknown', type: 'mp4',
          headers: { Referer: 'https://drive.google.com/' }, subtitles: [], provider: PROVIDER_ID,
        });
        continue;
      }
    }
    if (/jwplayer|\.php|player/i.test(abs) && !/\.(m3u8|mp4)/i.test(abs)) {
      const direct = await fetchPlayerPageStreams(abs, data);
      for (const u of direct) {
        streams.push({
          url: u, quality: 'Unknown', type: u.includes('.m3u8') ? 'hls' : 'mp4',
          headers: { Referer: data }, subtitles: [], provider: PROVIDER_ID,
        });
      }
      if (direct.length > 0) continue;
    }
    try {
      const extracted = await extractStream(abs, data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping (${name}): ${abs}`);
    }
  }
  return streams;
}

export const animercoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Anime', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
