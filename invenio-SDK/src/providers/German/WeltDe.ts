// Port of kotlin-source/German/WeltDe.kt
// (class WeltDe, display name "Welt").
//
// Faithfully ported: getMainPage (reportage categories), search (site search
// API), load (article detail with no-script video sources), and loadLinks
// which constructs StreamResults directly from video source URLs.
//
// Port-arounds:
// - Kotlin newExtractorLink => TS StreamResult with type inferred from source.
// - Kotlin fixUrl => TS resolveUrl.
// - Kotlin runCatching => TS try/catch for related videos.
// - tags/actors/recommendations from load(): LoadResult has no such fields,
//   dropped.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'WeltDe';
const PROVIDER_NAME = 'Welt';

const MAIN_URL = 'https://www.welt.de';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

const SEARCH_PAGE_SIZE = 50;

interface SearchItem {
  id: string;
  url: string;
  subType: string;
  teaserImage: string;
  headline: string;
  intro: string;
  publicationDate: string;
  lastModifiedDate: string;
  sectionPath: string;
  sectionLabel: string;
  topic?: string | null;
  type: string;
  premium: boolean;
  sponsored: boolean;
  hasVideoOpener: boolean;
  productStory: boolean;
}

interface SearchResult {
  query: string;
  offset: number;
  totalResults: number;
  items: SearchItem[];
}

interface VideoSource {
  source: string;
  type: string;
}

interface VideoSources {
  sources: VideoSource[];
}

interface RecommendationData {
  headline: string;
  webUrl: string;
  publicationDate: string;
  teaserMedia?: { imageUrl?: string | null };
}

interface Recommendation {
  data: RecommendationData;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function resolveUrlNull(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  return resolveUrl(href, base);
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      'User-Agent': UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-GPC': '1',
      'Cache-Control': 'no-cache',
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

// mainPageOf categories from the Kotlin source.
const MAIN_PAGE_CATEGORIES = [
  'reportage',
  'dokumentation',
  'magazin',
  'talk',
];

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const category of MAIN_PAGE_CATEGORIES) {
    try {
      const html = await fetchHtml(`${MAIN_URL}/mediathek/${category}/`);
      const $ = cheerio.load(html);
      $('section.c-stage').each((_, section) => {
        $(section)
          .find('article')
          .each((_, article) => {
            const title = $(article).find('h4').text().trim();
            const href = $(article).find('h4 a').attr('href');
            const poster = $(article).find('picture img').attr('src');
            if (!href || !title) return;
            results.push({
              name: title,
              url: resolveUrl(href, MAIN_URL),
              provider: PROVIDER_ID,
              providerName: PROVIDER_NAME,
              type: 'Documentary',
              poster: resolveUrlNull(poster, MAIN_URL) ?? undefined,
            });
          });
      });
    } catch {
      // Skip categories that fail.
    }
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const offset = (page - 1) * SEARCH_PAGE_SIZE;
  try {
    const res = await axios.get<SearchResult>(
      `${MAIN_URL}/api/search/${query}`,
      {
        params: {
          offset: offset.toString(),
          section: 'mediathek',
        },
        headers: {
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64; rv:149.0) Gecko/20100101 Firefox/149.0',
          'Accept-Language': 'en-US,en;q=0.9',
          'Sec-GPC': '1',
          'Cache-Control': 'no-cache',
        },
        timeout: TIMEOUT,
      }
    );
    return (res.data?.items ?? []).map((it): MediaResult => {
      const year = it.publicationDate?.slice(0, 4);
      return {
        name: it.headline,
        url: it.url,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Documentary',
        poster: it.teaserImage,
        year: year && /^\d{4}$/.test(year) ? parseInt(year, 10) : undefined,
      };
    });
  } catch {
    return [];
  }
}

function extractYear(dateStr: string | undefined): number | undefined {
  if (!dateStr) return undefined;
  // Kotlin reverses the string and takes digits after the last non-digit,
  // then reverses back. Equivalent to extracting the year.
  const reversed = dateStr.split('').reverse().join('');
  const match = reversed.match(/^\D*(\d{4})/);
  if (match?.[1]) {
    return parseInt(match[1].split('').reverse().join(''), 10);
  }
  return undefined;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);

  // Extract the article ID from the URL (last 24-char hex segment)
  const id = url.substring(url.lastIndexOf('/') - 23 > 0 ? url.lastIndexOf('/') - 23 : url.length);

  const contentRoot = $('.c-article-page');
  const title = contentRoot.find('.c-article-header h2').text();
  const yearStr = contentRoot.find('.c-article-header__date').text();
  const year = extractYear(yearStr);
  const plot = contentRoot.find('.c-article-page__intro, .c-rich-text-renderer').first().text().trim();

  // Video sources from noscript > video > source
  const video = contentRoot.find('noscript video');
  const poster = video.attr('poster');
  const videoSources: VideoSource[] = [];
  video.find('source').each((_, src) => {
    const sourceUrl = $(src).attr('src');
    const sourceType = $(src).attr('type');
    if (sourceUrl) {
      videoSources.push({ source: sourceUrl, type: sourceType ?? '' });
    }
  });

     // Related videos (best-effort)
  let related: MediaResult[] = [];
  try {
    const relatedRes = await axios.get<Recommendation[]>(
      `${MAIN_URL}/api/articles/mlt/video/${id}`,
      {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
      }
    );
    related = (relatedRes.data ?? []).map((it): MediaResult => {
      return {
        name: it.data.headline,
        url: resolveUrl(it.data.webUrl, MAIN_URL),
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Documentary',
        poster: it.data.teaserMedia?.imageUrl ?? undefined,
        year: it.data.publicationDate?.slice(0, 4)
          ? parseInt(it.data.publicationDate.slice(0, 4), 10)
          : undefined,
      };
    });
  } catch {
    // Related videos are best-effort.
  }

  return {
    url,
    title,
    description: plot || undefined,
    poster,
    year: Number.isNaN(year ?? 0) ? undefined : year,
    data: JSON.stringify({ sources: videoSources, related }),
    type: 'Documentary',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let parsed: VideoSources;
  try {
    const wrapper = JSON.parse(data);
    parsed = wrapper.sources ?? wrapper;
  } catch {
    return [];
  }

  const sources: VideoSource[] = parsed.sources ?? [];
  return sources.map((source): StreamResult => {
    const isM3u8 = source.type === 'application/x-mpegURL';
    return {
      url: source.source,
      quality: 'Unknown',
      type: isM3u8 ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    };
  });
}

export const weltDeScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Documentary'],
  getMainPage,
  search,
  load,
  loadLinks,
};
