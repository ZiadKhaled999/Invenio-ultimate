// Port of kotlin-source/Arabic/shahidwbas.kt
// (class ShahidWBasProvider, display name "ShahidWBas").
//
// Faithfully ported: getMainPage (index.php latest + featured category
// rows), search (ajax-search.php POST with queryString), load (SeasonsBox
// tab grid with vid -> play.php?vid= rewrite), loadLinks (list_servers
// data-embed iframe, liiivideo.com master-playlist variant expansion,
// else extractStream).
//
// Port-arounds:
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - android.util.Base64 not needed (no base64 in this provider).
// - Tags from load(): LoadResult has no such field, dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'ShahidWBas';
const PROVIDER_NAME = 'ShahidWBas';

const MAIN_URL = 'https://w30.shahidwbas.tv';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function fixUrl(href: string | undefined, base: string = MAIN_URL): string {
  if (!href) return base;
  const s = href.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/')) return `${base}${s}`;
  return `${base}/${s}`;
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const a = $(el).find("a[href*='watch.php'], a[href]").first();
  const href = a.attr('href')?.trim();
  if (!href || !href.includes('watch.php')) return null;
  const title =
    a.attr('title')?.trim() || $(el).find('.caption h3 a').first().text().trim() || a.text().trim();
  if (!title) return null;
  const img = $(el).find('img').first();
  let poster = img.attr('src')?.trim() || undefined;
  if (!poster) {
    const style = $(el).find('.postImgBg').first().attr('style') ?? '';
    poster = /url\(['"]?(.*?)['"]?\)/.exec(style)?.[1] || undefined;
  }
  const series =
    title.includes('حلقة') || title.includes('الموسم') || $(el).find('.ep').length > 0;
  return {
    name: title,
    url: fixUrl(href),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: series ? 'TvSeries' : 'Movie',
    poster: poster ? fixUrl(poster) : undefined,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/index.php`));
  const results: MediaResult[] = [];
  $('ul.pm-ul-browse-videos li').each((_, el) => {
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  $('div.row.pm-featured-cat-row').each((_, row) => {
    $(row)
      .find('li')
      .each((_, el) => {
        const r = toSearchResult($, el);
        if (r) results.push(r);
      });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.post<string>(
    `${MAIN_URL}/ajax-search.php`,
    new URLSearchParams({ queryString: query }).toString(),
    {
      headers: {
        'User-Agent': UA,
        Referer: `${MAIN_URL}/`,
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      timeout: TIMEOUT,
      responseType: 'text',
    },
  );
  const html = typeof res.data === 'string' ? res.data : '';
  const $ = cheerio.load(`<ul>${html}</ul>`);
  const results: MediaResult[] = [];
  $('li').each((_, el) => {
    if ($(el).find('ul').length > 0 && $(el).children('li').length > 0) return;
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  return results.filter((r, i, arr) => arr.findIndex((x) => x.url === r.url) === i);
}

function vidOf(url: string): string {
  return url.split('vid=')[1]?.split('&')[0] ?? url;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster =
    fixUrl($("meta[property='og:image']").first().attr('content')?.trim()) || undefined;
  const description = $('div[itemprop=description]').first().text().trim() || undefined;

  if ($('div.SeasonsBox').length > 0) {
    const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
    $('div.SeasonsBoxUL button.tablinks').each((index, tab) => {
      const tabText = $(tab).text();
      const seasonNum = parseInt(tabText.replace(/\D/g, ''), 10) || index + 1;
      $(`#Season${index} a[href*='watch.php']`)
        .toArray()
        .reverse()
        .forEach((a) => {
          const href = $(a).attr('href');
          if (!href) return;
          const vid = vidOf(href);
          const name = $(a).text().trim() || undefined;
          const abs = `${MAIN_URL}/play.php?vid=${vid}`;
          episodes.push({
            season: seasonNum,
            episode: parseInt((name ?? '').replace(/\D/g, ''), 10) || 0,
            name,
            url: abs,
            data: abs,
          });
        });
    });
    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode);
    return { url, title, description, poster, data: url, type: 'TvSeries', episodes };
  }
  return {
    url, title, description, poster,
    data: `${MAIN_URL}/play.php?vid=${vidOf(url)}`,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const referer = data.replace('play.php', 'watch.php');
  const $ = cheerio.load(await fetchHtml(data, referer));
  const iframes = $('ul.list_servers li')
    .toArray()
    .map((li) => {
      const embedHtml = $(li).attr('data-embed') ?? '';
      if (!embedHtml) return null;
      const src = cheerio.load(embedHtml)('iframe').first().attr('src')?.trim();
      return src ? fixUrl(src) : null;
    })
    .filter((u): u is string => !!u);

  const streams: StreamResult[] = [];
  for (const iframeUrl of iframes) {
    if (iframeUrl.includes('liiivideo.com')) {
      try {
        const embedHtml = await fetchHtml(iframeUrl, data);
        const master = /file\s*:\s*"(.*?)"/.exec(embedHtml)?.[1];
        if (!master) continue;
        const playlist = await fetchHtml(master, iframeUrl);
        const base = master.includes('/') ? master.slice(0, master.lastIndexOf('/') + 1) : master;
        let currentRes = '0';
        for (const line of playlist.split('\n')) {
          const t = line.trim();
          if (t.startsWith('#')) {
            const res = /RESOLUTION=\d+x(\d+)/.exec(t)?.[1];
            if (res) currentRes = res;
            continue;
          }
          if (t.includes('.m3u8')) {
            const absolute = t.startsWith('http') ? t : `${base}${t}`;
            const q = parseInt(currentRes, 10) || 0;
            streams.push({
              url: absolute,
              quality: q > 0 ? `${q}p` : 'Unknown',
              type: 'hls',
              headers: { Referer: iframeUrl },
              subtitles: [],
              provider: PROVIDER_ID,
            });
          }
        }
        continue;
      } catch {
        // Fall through to extractStream.
      }
    }
    try {
      const extracted = await extractStream(iframeUrl, data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${iframeUrl}`);
    }
  }
  return streams;
}

export const shahidWBasScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
