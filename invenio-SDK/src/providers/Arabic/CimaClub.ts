// Port of kotlin-source/Arabic/CimaClubProvider.kt
// (class CimaClub, display name "CimaClub").
//
// Faithfully ported: getMainPage (13 category sections with page/N
// pagination), search (/?s= with space->+ ), load (PostTitle/poster/
// plot/genre/year, allseasonss seasons + allepcont episodes, movie
// data "$url/watch/"), loadLinks (watch=1 POST -> ul#watch servers +
// .ServersList.Download links via extractStream).
//
// Port-arounds:
// - Kotlin amap() (concurrent map) => TS sequential for-loop with try/catch.
// - Tags/contentRating from load(): LoadResult has no such fields,
//   dropped (year kept).
// - Episode dataUrl "$epUrl/watch/||$epUrl/download/" is a loadLinks
//   routing convention; TS loadLinks accepts the raw episode URL (or a
//   ||-joined pair) and POSTs watch=1 to the watch page.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'CimaClub';
const PROVIDER_NAME = 'CimaClub';

const MAIN_URL = 'https://cimacub.com';
const TIMEOUT = 15000;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const SECTIONS: string[] = [
  'category/افلام-اجنبي/',
  'category/افلام-عربي/',
  'category/افلام-هندي/',
  'category/افلام-اسيوية/',
  'category/افلام-انمي/',
  'category/مسلسلات-رمضان-2025/',
  'category/مسلسلات-اجنبي/',
  'category/مسلسلات-تركية/',
  'category/مسلسلات-عربي/',
  'category/مسلسلات-اسيوية/',
  'category/مسلسلات-هندية/',
  'category/مسلسلات-انمي/',
  'category/مسلسلات-مدبلجة/',
];

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(encodeURI(url), {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function toSearchResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const a = $(el).find('a[href]').first();
  const href = a.attr('href');
  const title = $(el).find('.inner--title h2, .inner--title > h2').first().text().trim();
  if (!href || !title) return null;
  const img = $(el).find('img').first();
  const poster = img.attr('data-src')?.trim() || img.attr('src')?.trim() || undefined;
  const series =
    href.includes('/series/') || href.includes('/مسلسل-') || $(el).find('.number').length > 0;
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: series ? 'TvSeries' : 'Movie',
    poster,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const section of SECTIONS) {
    const url = page > 1 ? `${MAIN_URL}/${section}page/${page}/` : `${MAIN_URL}/${section}`;
    try {
      const $ = cheerio.load(await fetchHtml(url));
      $('div.BlocksHolder > div.Small--Box').each((_, el) => {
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
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${query.replace(/ /g, '+')}`));
  const results: MediaResult[] = [];
  $('div.BlocksHolder > div.Small--Box').each((_, el) => {
    const r = toSearchResult($, el);
    if (r) results.push(r);
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('h1.PostTitle').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);
  const poster = $('.MainSingle .left .image img').first().attr('src')?.trim() || undefined;
  const description =
    $('.StoryArea p').first().text().replace('قصة العرض', '').trim() || undefined;
  const yearText = $(".TaxContent a[href*='/release-year/']").first().text().trim();
  const year = parseInt(yearText, 10) || undefined;

  const series =
    url.includes('/series/') ||
    url.includes('/مسلسل-') ||
    $('section.allepcont .row a').length > 1;

  if (!series) {
    return { url, title, description, poster, year, data: `${url.replace(/\/$/, '')}/watch/`, type: 'Movie' };
  }

  const seasonAnchors = $('section.allseasonss .Small--Box a').toArray();
  const episodes: Array<{ season: number; episode: number; name?: string; url: string; data: string }> = [];
  if (seasonAnchors.length > 0) {
    for (const a of seasonAnchors) {
      const href = $(a).attr('href');
      if (!href) continue;
      const seasonUrl = resolveUrl(href, url);
      try {
        const $$ = seasonUrl === url ? $ : cheerio.load(await fetchHtml(seasonUrl));
        const seasonNum =
          parseInt($$(a).find('.epnum span').first().text().trim(), 10) ||
          parseInt($(a).text().replace(/\D/g, ''), 10) ||
          1;
        $$('section.allepcont .row a').each((_, ep) => {
          const epHref = $$(ep).attr('href');
          const epTitle = $$(ep).find('.ep-info h2').first().text().trim() || $$(ep).text().trim();
          if (!epHref) return;
          const abs = resolveUrl(epHref, seasonUrl);
          episodes.push({
            season: seasonNum,
            episode: parseInt($$(ep).find('.epnum').first().text().replace(/\D/g, ''), 10) || 0,
            name: epTitle || undefined,
            url: abs,
            data: `${abs.replace(/\/$/, '')}/watch/`,
          });
        });
      } catch {
        // Skip failed season pages.
      }
    }
  } else {
    $('section.allepcont .row a').each((_, ep) => {
      const epHref = $(ep).attr('href');
      const epTitle = $(ep).find('.ep-info h2').first().text().trim() || $(ep).text().trim();
      if (!epHref) return;
      const abs = resolveUrl(epHref, url);
      episodes.push({
        season: 1,
        episode: parseInt($(ep).find('.epnum').first().text().replace(/\D/g, ''), 10) || 0,
        name: epTitle || undefined,
        url: abs,
        data: `${abs.replace(/\/$/, '')}/watch/`,
      });
    });
  }
  const seen = new Set<string>();
  const distinct = episodes.filter((e) => (seen.has(e.data) ? false : (seen.add(e.data), true)));
  distinct.sort((a, b) => a.season - b.season || a.episode - b.episode);
  return { url, title, description, poster, year, data: url, type: 'TvSeries', episodes: distinct };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const watchUrl = data.includes('||') ? (data.split('||')[0] ?? data) : data;
  const target = watchUrl.endsWith('/watch/') ? watchUrl : `${watchUrl.replace(/\/$/, '')}/watch/`;
  let html = '';
  try {
    const res = await axios.post<string>(
      target,
      new URLSearchParams({ watch: '1' }).toString(),
      {
        headers: {
          'User-Agent': UA,
          Referer: data,
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        timeout: TIMEOUT,
        responseType: 'text',
      },
    );
    html = typeof res.data === 'string' ? res.data : '';
  } catch {
    return [];
  }
  const $ = cheerio.load(html);
  const targets = new Set<string>();
  $('ul#watch li').each((_, el) => {
    const embed = $(el).attr('data-watch')?.trim();
    if (embed) targets.add(embed);
  });
  $('.ServersList.Download a').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (href) targets.add(href);
  });
  const streams: StreamResult[] = [];
  for (const embedUrl of targets) {
    try {
      const extracted = await extractStream(resolveUrl(embedUrl, target), data);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
    }
  }
  return streams;
}

export const cimaClubScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['TvSeries', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
