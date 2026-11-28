// Port of kotlin-source/Arabic/krmzy.kt
// (class krmzyProvider, display name "قرمزي").
//
// Faithfully ported: getMainPage (series-list feed), search (?s= vs
// /search/ page 2+), load (singleSeries episode->series redirect, movie
// branch, postEp reversed grid), loadLinks (fullscreen-clickable target,
// ul.serversList embed map, arab-hd/estream obfuscated-page m3u8 probe,
// direct YouTube passthrough, else extractStream).
//
// Port-arounds:
// - Registry-id deviation: Multi already registers 'Krmzy'
//   (https://krmzy.org); this sibling site (https://krmzi.org) registers
//   as 'Krmzi' to avoid collision.
// - Kotlin M3u8Helper.generateM3u8 variant expansion => TS single direct
//   m3u8/mp4 StreamResult per payload (no variant expansion).
// - The eval-packer deobfuscator => direct media-URL regex; packed pages
//   without a direct URL fall through to extractStream.
// - Kotlin log-to-file lines, dropped (console.warn kept for skips).

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Krmzi';
const PROVIDER_NAME = 'قرمزي';

const MAIN_URL = 'https://krmzi.org';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function posterFromStyle(style: string | undefined): string | undefined {
  if (!style) return undefined;
  const m = /url\(['"]?(.*?)['"]?\)/.exec(style);
  return m?.[1]?.trim() || undefined;
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function postEpToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const link = $(el).find('a').first();
  const href = link.attr('href')?.trim();
  const title = link.find('div.title').first().text().trim() || link.attr('title')?.trim();
  if (!href || !title) return null;
  const style = link.find('div.imgSer, div.imgBg').first().attr('style');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: posterFromStyle(style),
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/series-list/page/${page}`));
  const results: MediaResult[] = [];
  $('article.postEp').each((_, el) => {
    const r = postEpToResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page > 1
      ? `${MAIN_URL}/search/${encodeURIComponent(query)}/page/${page}/`
      : `${MAIN_URL}/?s=${encodeURIComponent(query)}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  const cards = $('div.block-post').length > 0 ? $('div.block-post') : $('article.postEp');
  cards.each((_, el) => {
    const link = $(el).find('a').first();
    const href = link.attr('href')?.trim();
    const title =
      link.find('div.title').first().text().trim() || link.attr('title')?.trim() || link.text().trim();
    if (!href || !title) return;
    const style = link.find('div.imgSer, div.imgBg').first().attr('style');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'TvSeries',
      poster: posterFromStyle(style),
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const seriesUrl = $('div.singleSeries div.info h1 a').first().attr('href');
  if (seriesUrl) return load(resolveUrl(seriesUrl, url));

  const title = $('div.info h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = posterFromStyle($('div.cover div.img').first().attr('style'));
  const description = $('div.story').first().text().trim() || undefined;

  if (url.includes('/movies/')) {
    return { url, title, description, poster, data: url, type: 'Movie' };
  }

  const episodes = $('article.postEp')
    .toArray()
    .map((el) => {
      const epUrl = $(el).find('a').first().attr('href');
      if (!epUrl) return null;
      const epTitle = $(el).find('div.title').first().text().trim() || undefined;
      const epNum =
        parseInt($(el).find('div.episodeNum span:last-child').first().text().trim(), 10) || 0;
      const epPoster = posterFromStyle($(el).find('div.imgSer').first().attr('style'));
      const abs = resolveUrl(epUrl, url);
      return {
        season: 1,
        episode: epNum,
        name: epTitle,
        url: abs,
        data: abs,
        poster: epPoster,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .reverse();
  return {
    url,
    title,
    description,
    poster,
    data: url,
    type: 'TvSeries',
    episodes: episodes.map(({ poster: _p, ...rest }) => rest),
  };
}

function ensureHttp(u: string): string {
  const s = u.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function dailymotionFromLi($: cheerio.CheerioAPI, el: AnyNode): string | null {
  const a = $(el).find('code a').first().attr('href')?.trim();
  if (a) return a;
  const text = $(el).find('code').first().text().trim();
  return text.startsWith('http') ? text : null;
}

function buildEmbedUrl(
  $: cheerio.CheerioAPI,
  el: AnyNode,
  serverType: string,
  serverId: string,
): string | null {
  if (serverType === 'youtube') return `https://www.youtube.com/watch?v=${serverId}`;
  if (serverType === 'youtube_in') return `https://www.youtube.com/embed/${serverId}`;
  if (serverType === 'express') return serverId;
  if (serverType === 'dailymotion') return dailymotionFromLi($, el);
  if (serverType === 'facebook') return `https://app.videas.fr/embed/media/${serverId}`;
  if (serverType === 'estream') return `https://arabveturk.com/embed-${serverId}.html`;
  if (serverType === 'arab hd' || serverType === 'arabhd' || serverType === 'arab-hd') {
    return `https://v.turkvearab.com/embed-${serverId}.html`;
  }
  if (serverType === 'box') return `https://youdboox.com/embed-${serverId}.html`;
  if (serverType === 'now') return `https://extreamnow.org/embed-${serverId}.html`;
  if (serverType === 'ok') return ensureHttp(`//ok.ru/videoembed/${serverId}`);
  if (serverType === 'red hd' || serverType === 'redhd' || serverType === 'red-hd') {
    return `https://iplayerhls.com/e/${serverId}`;
  }
  if (serverType === 'pro hd' || serverType === 'prohd' || serverType === 'pro-hd') {
    return `https://ebtv.upns.live/#${serverId}`;
  }
  if (serverType === 'pro') return `https://mdna.upns.online/#${serverId}`;
  return (
    $(el).find('a').first().attr('href')?.trim() || $(el).attr('data-src')?.trim() || null
  );
}

const MEDIA_RE = /['"]?(file)['"]?\s*:\s*['"]([^'"]+)['"]|https?:\/\/[^'"\\\s]+\.(?:m3u8|mp4)[^'"\\\s]*/i;

async function probeReferer(streamUrl: string, originEmbed: string): Promise<string> {
  let iframeHost = 'https://qesen.net/';
  try {
    const u = new URL(originEmbed);
    iframeHost = `${u.protocol}//${u.host}/`;
  } catch {
    // Keep default.
  }
  for (const ref of [iframeHost, 'https://qesen.net/', 'https://newaat.com/']) {
    try {
      const res = await axios.get(streamUrl, {
        headers: { 'User-Agent': UA, Referer: ref },
        timeout: 8000,
        responseType: 'text',
        validateStatus: () => true,
      });
      if (res.status === 200) return ref;
    } catch {
      // Try next.
    }
  }
  return iframeHost;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let hostReferer = MAIN_URL;
  try {
    const u = new URL(data);
    hostReferer = `${u.protocol}//${u.host}/`;
  } catch {
    // Keep MAIN_URL.
  }
  const episodeHtml = await fetchHtml(data);
  const extractorHref = cheerio.load(episodeHtml)('a.fullscreen-clickable').first().attr('href')?.trim();
  if (!extractorHref) return [];
  if (extractorHref.endsWith('.m3u8') || extractorHref.endsWith('.mp4')) {
    return [
      {
        url: extractorHref,
        quality: 'Unknown',
        type: extractorHref.endsWith('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: data },
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }

  const $ = cheerio.load(await fetchHtml(extractorHref, data));
  const items = $('ul.serversList li').toArray();
  const streams: StreamResult[] = [];
  for (const li of items) {
    const serverId = ($(li).attr('data-server') ?? $(li).attr('data-server-id') ?? '').trim();
    const serverType = (
      $(li).attr('data-name') ?? $(li).attr('data-type') ?? ''
    ).toLowerCase().trim();
    const embedUrl = serverId || serverType ? buildEmbedUrl($, li, serverType, serverId) : null;
    if (!embedUrl) continue;

    if (serverType === 'youtube' || serverType === 'youtube_in') {
      streams.push({
        url: embedUrl,
        quality: 'Unknown',
        type: 'mp4',
        headers: { Referer: hostReferer },
        subtitles: [],
        provider: PROVIDER_ID,
      });
      continue;
    }
    if (serverType.includes('arab') || serverType === 'estream') {
      try {
        const obfHtml = await fetchHtml(embedUrl, hostReferer);
        const m = MEDIA_RE.exec(obfHtml)?.[2] ?? MEDIA_RE.exec(obfHtml)?.[0];
        const clean = m?.replace(/\\\//g, '/').trim();
        if (clean?.startsWith('http')) {
          const referer = await probeReferer(clean, embedUrl);
          streams.push({
            url: clean,
            quality: 'Unknown',
            type: clean.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { Referer: referer, Origin: referer.replace(/\/$/, '') },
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
      const extracted = await extractStream(embedUrl, hostReferer);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
    }
  }
  return streams;
}

export const krmziScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
