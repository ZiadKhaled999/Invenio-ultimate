// Port of kotlin-source/German/Filmo.kt
// (class Filmo, display name "Filmo").
//
// Faithfully ported: getMainPage (popular-spotlight + video-row sections),
// search (search results grid), load (details-group metadata + iframe link),
// and loadLinks which routes each iframe source through extractStream().
//
// Port-arounds:
// - Kotlin amap() (concurrent map) => TS sequential for-loop with try/catch.
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - addScore/addActors/tags from load(): LoadResult has no such fields,
//   dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Filmo';
const PROVIDER_NAME = 'Filmo';

const MAIN_URL = 'https://filmo.to';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64; rv:152.0) Gecko/20100101 Firefox/152.0',
};

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      ...HEADERS,
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function sectionToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const movieEl = $(el).find('.popular-spotlight-card__link, a.video-card').first();
  const title = movieEl.find('[class*=title]').text().trim();
  const href = movieEl.attr('href');
  if (!href || !title) return null;
  const poster = movieEl.find('.ft-packshot img').attr('src');
  return {
    name: title,
    url: resolveUrl(href, MAIN_URL),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/popular`);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('section.popular-spotlight, div.video-row').each((_, section) => {
    const result = sectionToResult($, section);
    if (result) results.push(result);
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/search?q=${encodeURIComponent(query)}`);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('section.search-top-results article > a, a.movie-poster-grid-card').each((_, el) => {
    const title = $(el).find('[class*=__title]').text().trim();
    const href = $(el).attr('href');
    if (!href || !title) return;
    const poster = $(el).find('img').attr('src');
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);

  const details = $('div.details-group dl').toArray().reduce<Record<string, string>>((acc, el) => {
    const key = $(el).find('dt').text().trim();
    const val = $(el).find('dd').text().trim();
    acc[key] = val;
    return acc;
  }, {});

  const title = $('.primary-container h1').text().trim();
  const poster = $('.primary-container img.ft-packshot-meta').attr('src');

  return {
    url,
    title,
    description: $('p.movie-detail-synopsis').text().trim() || undefined,
    poster: poster ? resolveUrl(poster, MAIN_URL) : undefined,
    year: details['Erscheinungsdatum']?.slice(0, 4)
      ? parseInt(details['Erscheinungsdatum'].slice(0, 4), 10)
      : undefined,
    data: url,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const html = await fetchHtml(data);
  const $ = cheerio.load(html);

  const linkPayloads = $('script[src*="meinecloud.click/ddl"]')
    .toArray()
    .map((el) => $(el).attr('src'))
    .filter((src): src is string => !!src);

  const streams: StreamResult[] = [];
  for (const payloadUrl of linkPayloads) {
    try {
      const payloadRes = await axios.get<string>(payloadUrl, {
        headers: { ...HEADERS, Referer: data },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const payloadText = typeof payloadRes.data === 'string' ? payloadRes.data : String(payloadRes.data ?? '');
      const linkMatch = /\'([^\']*http[^\']*)\'/.exec(payloadText);
      const targetUrl = linkMatch?.[1] ?? '';
      if (!targetUrl) continue;

      // Follow redirect to get the final embed URL
      try {
        const res = await axios.get<string>(targetUrl, {
          headers: { ...HEADERS, Referer: data },
          timeout: TIMEOUT,
          maxRedirects: 5,
        });
        const finalUrl = ((res.request as { res?: { responseUrl?: string } })?.res?.responseUrl) || targetUrl;

        try {
          const extracted = await extractStream(finalUrl, `${MAIN_URL}/`);
          for (const stream of extracted) {
            streams.push({ ...stream, provider: PROVIDER_ID });
          }
        } catch {
          console.warn(`[Filmo] unsupported host, skipping: ${finalUrl}`);
        }
      } catch {
        console.warn(`[Filmo] failed to follow redirect: ${targetUrl}`);
      }
    } catch {
      console.warn(`[Filmo] failed to load payload: ${payloadUrl}`);
    }
  }

  // Also check for iframe-based links
  const iframeSrc = $('iframe[src*="meinecloud.click/movie"]')
    .first()
    .attr('src');
  if (iframeSrc) {
    try {
      const iframeRes = await axios.get<string>(resolveUrl(iframeSrc, data), {
        headers: { ...HEADERS, Referer: data },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const $iframe = cheerio.load(typeof iframeRes.data === 'string' ? iframeRes.data : '');
      const iframeLinks = $iframe('._player-mirrors li')
        .toArray()
        .map((li) => $iframe(li).attr('data-link'))
        .filter((link): link is string => !!link)
        .map((link) => resolveUrl(link, MAIN_URL));

      for (const link of iframeLinks) {
        try {
          const extracted = await extractStream(link, `${MAIN_URL}/`);
          for (const stream of extracted) {
            streams.push({ ...stream, provider: PROVIDER_ID });
          }
        } catch {
          console.warn(`[Filmo] unsupported host, skipping: ${link}`);
        }
      }
    } catch {
      console.warn(`[Filmo] failed to load iframe links`);
    }
  }

  return streams;
}

export const filmoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
