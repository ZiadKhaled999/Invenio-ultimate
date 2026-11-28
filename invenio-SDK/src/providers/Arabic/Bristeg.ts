// Port of kotlin-source/Arabic/bristegProvider.kt
// (class BrstejProvider, display name "bristege").
//
// Faithfully ported: getMainPage (5 PHP category sections), search
// (/search.php?keywords=), load (SeasonsBox season/episode grid),
// loadLinks (a.xtgo watch->play two-hop, WatchServer buttons +
// Playerholder iframe, direct file/src regex, else extractStream).
//
// Port-arounds:
// - Kotlin amap()/coroutineScope fan-out => TS sequential for-loop.
// - The custom JsUnpacker (Dean Edwards packer) + jwplayer.setup parse
//   => direct media-URL regex only; packed embeds fall through to
//   extractStream instead of a dedicated unpacker.
// - getQualityFromName("HD") => 'Unknown' (no numeric quality); kept.
// - tags from load(): LoadResult has no such field, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'BrstejProvider';
const PROVIDER_NAME = 'bristege';

const MAIN_URL = 'https://amd.brstej.com';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: Array<[string, string]> = [
  ['index.php', 'الرئيسية'],
  ['category818.php?cat=prss7-2025', 'مسلسلات برستيج'],
  ['category.php?cat=movies2-2224', 'افلام'],
  ['category.php?cat=ramdan1-2024', 'مسلسلات رمضان 2024'],
  ['newvideo.php', 'أخر الاضافات'],
];

function buildAbsoluteUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  const s = href.trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('//')) return `https:${s}`;
  try {
    return new URL(s, base.endsWith('/') ? base : `${base}/`).href;
  } catch {
    return s;
  }
}

function cleanPosterUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let s = raw.trim();
  if (!s) return undefined;
  s = s.replace(/^https?:\/\/i\d?\.wp\.com\//, 'https://');
  s = s.split('?')[0] ?? s;
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  return buildAbsoluteUrl(s, MAIN_URL);
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: referer ?? MAIN_URL },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const a = $(el).find('div.caption h3 a[href!="#modal-login-form"]').first();
  const href = a.attr('href');
  const title = a.attr('title')?.trim() || a.text().trim();
  if (!href || !title) return null;
  const img = $(el).find('div.pm-video-thumb img').first();
  const poster = cleanPosterUrl(
    img.attr('data-echo')?.trim() || img.attr('data-original')?.trim() || img.attr('src')?.trim(),
  );
  const url = buildAbsoluteUrl(href, MAIN_URL);
  const series = href.includes('series1.php') || href.includes('view-serie.php');
  return {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: series ? 'TvSeries' : 'Movie',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const [path] of SECTIONS) {
    const url = page > 1 ? `${MAIN_URL}/${path}&page=${page}` : `${MAIN_URL}/${path}`;
    try {
      const $ = cheerio.load(await fetchHtml(url));
      $("ul[class*='pm-ul-browse-videos'] > li, ul[class*='pm-ul-carousel-videos'] > li").each(
        (_, el) => {
          const r = toSearchResult($, el);
          if (r) results.push(r);
        },
      );
    } catch {
      // Skip failed sections.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/search.php?keywords=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('ul.pm-ul-browse-videos > li').each((_, el) => {
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('div.pm-video-heading h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = cleanPosterUrl($("meta[property='og:image']").first().attr('content')?.trim());
  const description = $('div.pm-video-description > div.txtv').first().text().trim() || undefined;

  const tags: string[] = [];
  $('dl.dl-horizontal p strong').each((_, el) => {
    if ($(el).text().includes('اقسام')) {
      $(el)
        .parent()
        .find('~ span a span')
        .each((_, t) => {
          const text = $(t).text().trim();
          if (text) tags.push(text);
        });
    }
  });
  const isMovieByTag = tags.some((t) => t.includes('افلام') || t.includes('فلم'));
  const seasonItems = $('div.SeasonsBoxUL ul li').toArray();
  const hasActualEpisodes = seasonItems.some((li) => {
    const id = $(li).attr('data-serie') ?? $(li).text().trim();
    return $(`div.SeasonsEpisodes[data-serie='${id}'] a`).length > 0;
  });
  const isSeries = seasonItems.length > 0 && hasActualEpisodes && !isMovieByTag;

  if (!isSeries) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }

  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  for (const li of seasonItems) {
    const seasonName = $(li).text().trim();
    const serieId = $(li).attr('data-serie')?.trim() ?? seasonName;
    const seasonNum = parseInt(serieId, 10) || 1;
    $(`div.SeasonsEpisodes[data-serie='${serieId}'] a`).each((_, a) => {
      const href = $(a).attr('href');
      const name = $(a).attr('title')?.trim() || $(a).text().trim();
      if (!href) return;
      const abs = buildAbsoluteUrl(href, url);
      episodes.push({
        season: seasonNum,
        episode: parseInt($(a).find('em').first().text().trim(), 10) || 0,
        name: name || seasonName || undefined,
        url: abs,
        data: abs,
      });
    });
  }
  episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
}

const DIRECT_RE =
  /(?:file|src)\s*:\s*['"](https?:\/\/[^'"]+)['"]|['"](https?:\/\/[^'"]+\.(?:m3u8|mp4)[^'"]*)['"]/i;

async function loadLinks(data: string): Promise<StreamResult[]> {
  let docHtml = await fetchHtml(data, MAIN_URL);
  let $ = cheerio.load(docHtml);
  const playHref = $('a.xtgo').first().attr('href');
  if (playHref) {
    try {
      docHtml = await fetchHtml(buildAbsoluteUrl(playHref, data), data);
      $ = cheerio.load(docHtml);
    } catch {
      // Keep the original doc.
    }
  }

  const embeds = new Map<string, string>();
  $('div#WatchServers button.watchButton, div#WatchServers button.watchbutton').each((_, btn) => {
    const embed = $(btn).attr('data-embed-url')?.trim() || $(btn).attr('data-embed')?.trim();
    if (embed) embeds.set(embed, $(btn).text().trim() || 'server');
  });
  const holderSrc = $('div#Playerholder iframe').first().attr('src')?.trim();
  if (holderSrc) embeds.set(holderSrc, 'player');

  const streams: StreamResult[] = [];
  for (const [rawEmbed, serverName] of embeds) {
    const embedUrl = buildAbsoluteUrl(rawEmbed, data);
    try {
      const embedHtml = await fetchHtml(embedUrl, data);
      const direct = DIRECT_RE.exec(embedHtml)?.[1] ?? DIRECT_RE.exec(embedHtml)?.[2];
      if (direct) {
        streams.push({
          url: direct,
          quality: 'Unknown',
          type: direct.includes('.m3u8') ? 'hls' : 'mp4',
          headers: { Referer: embedUrl },
          subtitles: [],
          provider: PROVIDER_ID,
        });
        continue;
      }
    } catch {
      // Fall through to extractStream.
    }
    try {
      const extracted = await extractStream(embedUrl, data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping (${serverName}): ${embedUrl}`);
    }
  }
  return streams;
}

export const brstejScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
