// Port of kotlin-source/Multi/OKRU.kt
// (class OKRU, display name "OKRu").
//
// Faithfully ported: getMainPage (showcase section, page>1 anonymVideo POST,
// ugrid_i/video-card grid + serial video-channels-vitrine-slider regex
// branch), search (page 1 VideoContentBlock POST + video-search-result
// data-props JSON; page>1 fetchSearchResult text/plain JSON POST),
// load (album /video/c series branch with paginated VideoAlbumBlock POSTs,
// non-album film branch via og:video meta or /videoembed/ fallback),
// loadLinks (direct .m3u8/.mp4 inline, everything else via extractStream).
//
// Port-arounds:
// - Kotlin mainPage (7 sections: showcase/kino/serial) => TS getMainPage
//   flattens the default "/video/showcase" section only (getMainPage takes
//   no section); the serial-slider regex is applied whenever present,
//   regardless of section.
// - Kotlin page>1 POST failures propagate => TS wraps them best-effort in
//   try/catch and falls back to the page-1 document.
// - Kotlin amap()/loadExtractor(...) => TS sequential for-loop with
//   try/catch + extractStream(url, referer); unsupported hosts warned+skipped.
// - Kotlin toOkruEpisode() sets no season/episode numbers => TS assigns
//   season 1 / episode index+1 after dedupe+reverse.
// - Kotlin OkRuExtractor (dedicated ok.ru host extractor) has no TS
//   equivalent in src/extractors, so ok.ru page/embed URLs go through
//   generic extractStream() and warn+skip on UnsupportedHostError.
// - ShowStatus/duration/tags/recommendations from load(): LoadResult has no
//   such fields, dropped.
//
// Status note (verified 2026-10-07): homepage/showcase live HTTP 200.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'OKRU';
const PROVIDER_NAME = 'OKRu';

const MAIN_URL = 'https://ok.ru';
const SHOWCASE_POST_URL =
  `${MAIN_URL}/video/showcase?st.cmd=anonymVideo&st.m=SHOWCASE&st.ft=showcase` +
  '&st.furl=%2Fvideo%2Fshowcase&cmd=VideoUniversalContentBlock';
const SEARCH_POST_URL =
  `${MAIN_URL}/video/search?st.cmd=video&st.psft=showcase&st.m=SEARCH&st.ft=search` +
  '&st.fuvh=on&st.furl=%2Fvideo%2Fshowcase&cmd=VideoContentBlock';
const FETCH_SEARCH_URL = `${MAIN_URL}/web-api/v2/video/fetchSearchResult`;
const GWT_TOKEN = '9579ea2eT1774883610506';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface SearchThumbnail {
  small?: string;
  big?: string;
}

interface SearchMovie {
  id?: string;
  title?: string;
  thumbnail?: SearchThumbnail;
}

interface SearchItem {
  name?: string;
  imageUrl?: string;
  movie?: SearchMovie;
}

interface SearchVideos {
  list?: SearchItem[];
  hasMore?: boolean;
}

interface SearchData {
  videos?: SearchVideos;
}

interface ApiSearchResponse {
  result?: SearchData;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parseText(res: { data?: unknown }): string {
  const data = (res as { data?: unknown }).data;
  return typeof data === 'string' ? data : String(data ?? '');
}

function parseMainHtml(html: string): MediaResult[] {
  const results: MediaResult[] = [];

  // Serial branch (faithful to Kotlin isSerial): slider data-props regex.
  const sliderRe = /\{"id":"(.*?)".*?"href":"(.*?)","name":"(.*?)","imageUrl":"(.*?)"/g;
  let m: RegExpExecArray | null;
  while ((m = sliderRe.exec(html)) !== null) {
    const href = (m[2] ?? '').replace(/\\u0026/g, '&');
    const name = m[3] ?? '';
    const poster = (m[4] ?? '').replace(/\\u0026/g, '&');
    if (!href || !name) continue;
    results.push({
      name,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'TvSeries',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  }

  const $ = cheerio.load(html);
  $('div.ugrid_i').each((_, item) => {
    const card = $(item).find('div.video-card').first();
    if (!card.length) return;
    const name = card.find('a.video-card_n').first().text().trim();
    const href = card.find('a.video-card_lk[href]').first().attr('href');
    if (!name || !href) return;
    const poster = card.find('img.video-card_img[src]').first().attr('src');
    results.push({
      name,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });

  const seen = new Set<string>();
  return results.filter((r) => {
    if (seen.has(r.url)) return false;
    seen.add(r.url);
    return true;
  });
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const section = `${MAIN_URL}/video/showcase`;
  let html = await fetchHtml(section);
  if (page > 1) {
    try {
      const $first = cheerio.load(html);
      const lastElem = $first('[data-module="Loader"]').first().attr('data-last-element') || '18';
      const params = new URLSearchParams({
        fetch: 'false',
        'st.page': String(page),
        'st.lastelem': lastElem,
        'gwt.requested': GWT_TOKEN,
      });
      const res = await axios.post<string>(SHOWCASE_POST_URL, params.toString(), {
        headers: {
          ...HEADERS,
          'Content-Type': 'application/x-www-form-urlencoded',
          'ok-screen': 'anonymVideo',
          'X-Requested-With': 'XMLHttpRequest',
        },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      html = parseText(res);
    } catch {
      // Best-effort pagination: keep the page-1 document on POST failure.
    }
  }
  return parseMainHtml(html);
}

function searchDataToResults(searchData: SearchData | null): MediaResult[] {
  const list = searchData?.videos?.list ?? [];
  const results: MediaResult[] = [];
  for (const item of list) {
    const title = item.movie?.title ?? item.name;
    const id = item.movie?.id;
    if (!title || !id) continue;
    const poster = item.movie?.thumbnail?.big ?? item.movie?.thumbnail?.small ?? item.imageUrl;
    results.push({
      name: title,
      url: `${MAIN_URL}/video/${id}`,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  let searchData: SearchData | null = null;
  if (page <= 1) {
    const params = new URLSearchParams({ 'st.v.sq': query, 'gwt.requested': GWT_TOKEN });
    const res = await axios.post<string>(SEARCH_POST_URL, params.toString(), {
      headers: {
        ...HEADERS,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const $ = cheerio.load(parseText(res));
    const jsonStr = $('video-search-result').first().attr('data-props');
    if (jsonStr) {
      try {
        searchData = JSON.parse(jsonStr) as SearchData;
      } catch {
        searchData = null;
      }
    }
  } else {
    const offset = (page - 1) * 30;
    const body = JSON.stringify({
      id: page,
      parameters: {
        displayMode: 'Movie',
        videosOffset: offset,
        channelsOffset: 0,
        searchQuery: query,
        currentStateId: 'video',
        durationType: 'ANY',
        hd: false,
      },
    });
    const res = await axios.post<string>(FETCH_SEARCH_URL, body, {
      headers: {
        ...HEADERS,
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'ok-screen': 'anonymVideo',
        'x-client-flags': 'ms:0;dcss:0;mpv2:1;dz:0',
        'Content-Type': 'text/plain;charset=UTF-8',
      },
      timeout: TIMEOUT,
      responseType: 'text',
    });
    const text = parseText(res);
    if (text.trim()) {
      try {
        searchData = (JSON.parse(text) as ApiSearchResponse).result ?? null;
      } catch {
        searchData = null;
      }
    }
  }
  return searchDataToResults(searchData);
}

function episodeFromCard($: cheerio.CheerioAPI, el: unknown): { data: string; name?: string } | null {
  const card = $(el as never);
  const id = card.find('div.video-card').first().attr('data-id');
  if (!id) return null;
  const name = card.find('a.video-card_n').first().text().trim() || undefined;
  return { data: `${MAIN_URL}/video/${id}`, name };
}

async function load(url: string): Promise<LoadResult> {
  const idMatch = /video\/(\d+)/.exec(url);
  const curl = idMatch?.[1] ? `${MAIN_URL}/video/${idMatch[1]}` : (url.split('?')[0] ?? url);
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const album = url.includes('/video/c');

  const albumTitle =
    $('h3.album-info_name').first().text().trim() || $('meta[property="og:title"]').first().attr('content');
  const filmTitle = $('meta[property="og:title"]').first().attr('content');
  const title = (album ? albumTitle : filmTitle) || $('title').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${url}`);

  if (!album) {
    const poster = $('meta[property="og:image"]').first().attr('content');
    const eurl =
      $('meta[property="og:video:secure_url"]').first().attr('content') ||
      $('meta[property="og:video:url"]').first().attr('content') ||
      curl.replace('/video/', '/videoembed/');
    return {
      url: curl,
      title,
      poster: poster ? resolveUrl(poster, curl) : undefined,
      data: eurl,
      type: 'Movie',
    };
  }

  // Album (series) branch.
  const aid = url.split('/video/c')[1]?.split('?')[0]?.split('/')[0] ?? '';
  const firstPoster = $('div.ugrid_i.js-seen-item-movie img.video-card_img').first().attr('src');

  const epDatas: Array<{ data: string; name?: string }> = [];
  $('div.ugrid_i.js-seen-item-movie').each((_, el) => {
    const ep = episodeFromCard($, el);
    if (ep) epDatas.push(ep);
  });

  // Paginated album fetch, best-effort (cap page>15 like Kotlin).
  let lelem = $('.loader-container').first().attr('data-last-element') ?? '';
  let albumPage = 1;
  let hasNext = !!aid && !!lelem;
  while (hasNext) {
    albumPage += 1;
    try {
      const params = new URLSearchParams({
        fetch: 'false',
        'st.page': String(albumPage),
        'st.lastelem': lelem,
      });
      const res = await axios.post<string>(
        `${MAIN_URL}/video/c${aid}?st.cmd=anonymVideo&st.m=ALBUM&st.ft=album&st.aid=c${aid}&cmd=VideoAlbumBlock`,
        params.toString(),
        {
          headers: {
            ...HEADERS,
            'Content-Type': 'application/x-www-form-urlencoded',
            Referer: url,
            'X-Requested-With': 'XMLHttpRequest',
          },
          timeout: TIMEOUT,
          responseType: 'text',
        }
      );
      const $p = cheerio.load(parseText(res));
      const items = $p('div.ugrid_i.js-seen-item-movie').toArray();
      if (items.length === 0) {
        hasNext = false;
      } else {
        for (const item of items) {
          const ep = episodeFromCard($p, item);
          if (ep) epDatas.push(ep);
        }
        const headers = res.headers as unknown as Record<string, unknown>;
        const fetchedAll = headers['fetchedall'];
        const nextElem =
          $p('.loader-container').first().attr('data-last-element') ??
          (typeof headers['lastelem'] === 'string' ? (headers['lastelem'] as string) : '');
        lelem = nextElem ?? '';
        if (fetchedAll === 'true' || fetchedAll === true) hasNext = false;
        if (!lelem) hasNext = false;
      }
    } catch {
      hasNext = false;
    }
    if (albumPage > 15) hasNext = false;
  }

  const seen = new Set<string>();
  const distinct = epDatas.filter((ep) => {
    if (seen.has(ep.data)) return false;
    seen.add(ep.data);
    return true;
  });
  distinct.reverse();
  if (distinct.length === 0) throw new Error(`[${PROVIDER_ID}] no episodes found at ${url}`);

  if (distinct.length === 1) {
    const only = distinct[0] as { data: string; name?: string };
    return {
      url: curl,
      title,
      poster: firstPoster ? resolveUrl(firstPoster, curl) : undefined,
      data: only.data,
      type: 'Movie',
    };
  }

  const episodes: Episode[] = distinct.map((ep, idx) => ({
    season: 1,
    episode: idx + 1,
    name: ep.name ?? `Episode ${idx + 1}`,
    url: ep.data,
    data: ep.data,
  }));
  return {
    url: curl,
    title,
    poster: firstPoster ? resolveUrl(firstPoster, curl) : undefined,
    data: curl,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const cleanData = data.trim();
  if (/\.(m3u8|mp4)(\?|#|$)/i.test(cleanData)) {
    const isHls = /\.m3u8(\?|#|$)/i.test(cleanData);
    return [
      {
        url: cleanData,
        quality: isHls ? 'Auto' : 'HD',
        type: isHls ? 'hls' : 'mp4',
        headers: { Referer: `${MAIN_URL}/` },
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }
  try {
    const extracted = await extractStream(cleanData, `${MAIN_URL}/`);
    return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${cleanData}`);
    return [];
  }
}

export const okruScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ru',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
