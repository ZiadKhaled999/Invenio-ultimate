// Port of kotlin-source/Arabic/Anim3rb/anim3rbProvider.kt
// (class Anime3rb, display name "Anime3rb", language "ar").
//
// CF provider: requiresCloudflare: true, all GETs go through
// src/cloudflare/cfFetch(). Search POSTs to /livewire/update go through
// plain axios.post (cfFetch is GET-only); a failed search POST returns []
// (mirrors Kotlin's non-200 => emptyList()).
//
// Faithfully ported: getMainPage (pinned "الأنميات المثبتة" + #videos
// latest + "آخر الأنميات المضافة" glide video-cards, flattened), search
// (Livewire: CSRF + wire:snapshot from the landing page, POST JSON
// {updates:{query}}, parse components[0].effects.html a.simple-title-card
// cards), load (h1 minus "الحلقة N", img[alt*=بوستر] poster, p.synopsis
// desc, .video-list anchors reversed into episodes), loadLinks (vid3rb
// player URL regex, video_sources JSON, premium skipped, per-label
// quality).
//
// Port-arounds:
// - kotlin-source/Arabic/Anim3rb/CloudflareSolver.kt (Android WebView +
//   CookieManager cookie hunter) is Android-specific and NOT ported; TS
//   uses the shared cfFetch() layer (camoufox-js solve once on 403/503/429,
//   cf_clearance cookie cached + retried).
// - Kotlin savedCookies (set-cookie harvested on the landing GET, replayed
//   on the Livewire POST) => TS harvests set-cookie from the cfFetch
//   landing-page response and forwards name=value pairs as the POST Cookie
//   header.
// - Kotlin's third player-URL unescape (.replace("\\u0026", "&") applied
//   AFTER backslash stripping) is a no-op since the backslashes are already
//   gone, so it is dropped; backslash + &amp; unescapes are kept.
// - Kotlin wire:snapshot entity-unescape (Jsoup Parser.unescapeEntities) is
//   unneeded: cheerio already decodes entities in attribute values. The
//   wire:id/wire:snapshot attributes are read via .attr() (exact-name
//   lookup) instead of CSS selectors to avoid colon-escaping issues.
// - Kotlin TvType set {Anime, AnimeMovie, OVA} => types: ['Anime']
//   (OVA/AnimeMovie -> Anime per repo mapping; Torrent n/a). Per-search-card
//   movie signals (badge contains Movie/Film, "فيلم" in title) map to
//   MediaResult type 'Movie', else 'Anime'.
// - Kotlin newAnimeSearchResponse addDubStatus(episodeCount) has no TS
//   equivalent; the episode count is dropped.
// - Kotlin load() always returns a TvSeries response even with zero
//   episodes; TS returns type 'Movie' when no .video-list anchors exist
//   (episodes[] is required for series) and type 'Anime' otherwise.
// - Kotlin newEpisode(episode = null) => TS Episode.episode is a required
//   number, so unparseable counts fall back to the card's position.
// - vid3rb.com has no TS host extractor: the player URL is still offered to
//   extractStream() first (warn + skip on UnsupportedHostError), and the
//   ported inline video_sources JSON parse remains the primary path.
//   Generic iframe/anchor embeds on the episode page are routed through
//   extractStream() with warn + skip.
// - posterHeaders/recommendations from load(): LoadResult has no such
//   fields, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';
import { cfFetch } from '../../cloudflare/fetch.js';

const PROVIDER_ID = 'Anime3rb';
const PROVIDER_NAME = 'Anime3rb';

const MAIN_URL = 'https://anime3rb.com';
const PLAYER_HOST = 'https://video.vid3rb.com/';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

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

function toAbsoluteUrl(url: string): string {
  const t = url.trim();
  if (t.startsWith('http')) return t;
  if (t.startsWith('//')) return `https:${t}`;
  if (t.startsWith('/')) return `${MAIN_URL}${t}`;
  return `${MAIN_URL}/${t}`;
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

function cleanTitleText(text: string): string {
  return text
    .replace(/\\n/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/بترجمة.*/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cardToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const node = $(el);
  const href = node.is('a') ? node.attr('href') : node.find('a').first().attr('href');
  if (!href) return null;
  const title = cleanTitleText(node.find('h3.title-name').first().text());
  if (!title) return null;
  const posterRaw = node.find('img').first().attr('src');
  return {
    name: title,
    url: toAbsoluteUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Anime',
    poster: posterRaw ? resolveUrl(posterRaw, MAIN_URL) : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/`));
  const results: MediaResult[] = [];
  const pushGlideCards = (root: cheerio.Cheerio<AnyNode>): void => {
    root.find('.glide__slide:not(.glide__slide--clone) a.video-card').each((_, el) => {
      const r = cardToResult($, el);
      if (r) results.push(r);
    });
  };

  const pinnedHeader = $('h2:contains(الأنميات المثبتة)').first();
  if (pinnedHeader.length) pushGlideCards(pinnedHeader.parent().parent().parent());

  $('#videos a.video-card').each((_, el) => {
    const r = cardToResult($, el);
    if (r) results.push(r);
  });

  const addedHeader = $('h3:contains(آخر الأنميات المضافة)').first();
  if (addedHeader.length) pushGlideCards(addedHeader.parent().parent().parent());

  return results;
}

interface LivewireUpdateResponse {
  components?: Array<{ effects?: { html?: string } }>;
}

async function search(query: string): Promise<MediaResult[]> {
  const landing = await cfFetch(`${MAIN_URL}/`, {
    headers: baseHeaders(`${MAIN_URL}/`),
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const landingHtml = typeof landing.data === 'string' ? landing.data : String(landing.data ?? '');
  const $ = cheerio.load(landingHtml);

  const csrf = $('script[src*="livewire.min.js"]').first().attr('data-csrf');
  let snapshot: string | undefined;
  $('form').each((_, f) => {
    if (snapshot) return;
    const s = $(f).attr('wire:snapshot');
    if (s) snapshot = s;
  });
  if (!csrf || !snapshot) return [];

  const rawCookies = landing.headers['set-cookie'];
  const cookie = Array.isArray(rawCookies) ? rawCookies.map((c) => c.split(';')[0]).join('; ') : undefined;

  let liveHtml: string | undefined;
  try {
    const res = await axios.post<LivewireUpdateResponse>(
      `${MAIN_URL}/livewire/update`,
      {
        _token: csrf,
        components: [{ snapshot, updates: { query }, calls: [] }],
      },
      {
        headers: {
          'User-Agent': UA,
          Accept: '*/*',
          'Content-Type': 'application/json',
          Origin: MAIN_URL,
          Referer: `${MAIN_URL}/`,
          ...(cookie ? { Cookie: cookie } : {}),
        },
        timeout: TIMEOUT,
      }
    );
    liveHtml = res.data?.components?.[0]?.effects?.html;
  } catch {
    return [];
  }
  if (!liveHtml) return [];

  const $$ = cheerio.load(liveHtml);
  const results: MediaResult[] = [];
  $$('a.simple-title-card').each((_, item) => {
    const el = $$(item);
    const href = el.attr('href');
    if (!href) return;
    const rawTitle = el.find('h4').first().text().trim();
    if (!rawTitle) return;
    const title = cleanTitleText(rawTitle);
    if (!title) return;
    const image = el.find('img').first().attr('src');
    const rating = el.find('.badge').first().text().trim();
    const isMovie = /Movie|Film/i.test(rating) || title.includes('فيلم');
    results.push({
      name: title,
      url: toAbsoluteUrl(href),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: isMovie ? 'Movie' : 'Anime',
      poster: image ? resolveUrl(image, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url, url));

  const h1 = $('h1').first().text() ?? '';
  const title =
    h1.replace(/الحلقة \d+/g, '').trim() ||
    $('meta[property="og:title"]').attr('content')?.trim() ||
    'Unknown';
  const posterRaw = $('img[alt*="بوستر"]').first().attr('src');
  const poster = posterRaw ? resolveUrl(posterRaw, url) : undefined;
  const synopsis = $('p.synopsis').first().text().trim();
  const metaDesc = $('meta[name="description"]').attr('content')?.trim() ?? '';
  const description = synopsis || metaDesc || undefined;

  const anchors = $('.video-list a').toArray().reverse();
  const episodes: Episode[] = [];
  anchors.forEach((el, idx) => {
    const href = $(el).attr('href');
    if (!href) return;
    const link = toAbsoluteUrl(href);
    const videoData = $(el).find('.video-data').first();
    const epText = videoData.children().eq(0).text().trim();
    const epName = videoData.children().eq(1).text().trim();
    const parsed = parseInt(epText.replace(/\D/g, ''), 10);
    episodes.push({
      season: 1,
      episode: Number.isNaN(parsed) ? idx + 1 : parsed,
      name: epName || epText || undefined,
      url: link,
      data: link,
    });
  });

  if (episodes.length === 0) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }
  return { url, title, description, poster, data: url, type: 'Anime', episodes };
}

const PLAYER_RE = /https:(?:\\\/|\/){2}video\.vid3rb\.com(?:\\\/|\/)player(?:\\\/|\/)[^"']+/;
const VIDEO_SOURCES_RE = /var\s+video_sources\s*=\s*(\[.*?\]);/s;

interface Vid3rbSource {
  src?: unknown;
  label?: unknown;
  premium?: unknown;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let html: string | null = null;
  try {
    html = await fetchHtml(data, data);
  } catch {
    return [];
  }
  if (!html) return [];

  const streams: StreamResult[] = [];
  const seen = new Set<string>();

  // 1. vid3rb player URL (ported Kotlin playerPattern).
  const playerMatch = PLAYER_RE.exec(html);
  const playerUrl = playerMatch ? playerMatch[0].replace(/\\/g, '').replace(/&amp;/g, '&') : null;
  if (playerUrl) {
    seen.add(playerUrl);
    try {
      const via = await extractStream(playerUrl, data);
      for (const s of via) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[Anime3rb] unsupported host, skipping: ${playerUrl}`);
    }
    try {
      const res = await cfFetch(playerUrl, {
        headers: {
          'User-Agent': UA,
          Referer: `${MAIN_URL}/`,
          Host: 'video.vid3rb.com',
          'Sec-Fetch-Dest': 'iframe',
          'Sec-Fetch-Site': 'cross-site',
        },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const playerHtml = typeof res.data === 'string' ? res.data : String(res.data ?? '');
      const jm = VIDEO_SOURCES_RE.exec(playerHtml);
      if (jm) {
        const list = JSON.parse(jm[1]) as Vid3rbSource[];
        for (const item of list) {
          const src = String(item.src ?? '')
            .replace(/\\/g, '')
            .replace(/&amp;/g, '&');
          if (!src) continue;
          if (String(item.premium) === 'true') continue;
          const label = item.label !== undefined ? String(item.label) : 'Unknown';
          const digits = label.replace(/\D/g, '');
          streams.push({
            url: src,
            quality: digits ? `${digits}p` : 'default',
            type: src.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: PLAYER_HOST },
            subtitles: [],
            provider: PROVIDER_ID,
          });
        }
      }
    } catch {
      console.warn(`[Anime3rb] failed to resolve vid3rb player: ${playerUrl}`);
    }
  }

  // 2. Generic embeds -> extractStream (warn + skip).
  const $ = cheerio.load(html);
  const candidates: string[] = [];
  $('iframe[src]').each((_, el) => {
    const u = normalizeUrl($(el).attr('src'), data);
    if (u && !u.includes('vid3rb.com')) candidates.push(u);
  });
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href') ?? '';
    const low = href.toLowerCase();
    if (low.includes('player') || low.includes('embed') || low.includes('video') || low.includes('watch')) {
      const u = normalizeUrl(href, data);
      if (u && !u.includes('vid3rb.com')) candidates.push(u);
    }
  });
  for (const link of candidates) {
    if (seen.has(link)) continue;
    seen.add(link);
    try {
      const extracted = await extractStream(link, data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[Anime3rb] unsupported host, skipping: ${link}`);
    }
  }

  return streams;
}

export const anim3rbScraper: ProviderScraper = {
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
