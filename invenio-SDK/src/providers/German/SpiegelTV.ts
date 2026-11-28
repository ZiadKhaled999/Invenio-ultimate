// Port of kotlin-source/German/SpiegelTV.kt
// (open class SpiegelTV, display name "SpiegelTv").
//
// Faithfully ported: getMainPage (article teasers from /thema/spiegel-tv/),
// search (site search API filtering for video results), load (ld+json metadata
// + JW player video sources), and loadLinks which constructs StreamResults
// directly from JW Player playlist sources.
//
// Port-arounds:
// - Kotlin newExtractorLink => TS StreamResult with type inferred from source.
// - Kotlin Date().year => TS new Date().getFullYear().
// - addScore / Score: LoadResult has no score field, dropped.
// - Kotlin SearchResponseList / newSearchResponseList: TS search returns flat
//   MediaResult[] with page handling.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'SpiegelTV';
const PROVIDER_NAME = 'SpiegelTv';

const MAIN_URL = 'https://www.spiegel.de';
const JW_PLAYER_URL = 'https://cdn.jwplayer.com';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

const PAGE_SIZE = 20;

interface SearchResultItem {
  header_image?: string | null;
  heading: string;
  id: string;
  intro?: string | null;
  is_breaking: boolean;
  is_live: boolean;
  publish_date: number;
  slug: string;
  style: string;
  teaser: unknown;
  title: string;
  type: string;
  url: string;
  authors?: unknown[] | null;
  author_details_prefix?: string | null;
}

interface SearchResponseRoot {
  num_results: number;
  results: SearchResultItem[];
  aggregations: Record<string, unknown>;
}

interface VideoDataItem {
  '@context'?: string;
  '@type': string;
  articleSection?: string | null;
  dateCreated?: string | null;
  dateModified?: string | null;
  datePublished?: string | null;
  headline?: string | null;
  isAccessibleForFree?: boolean | null;
  keywords?: string[] | null;
  mainEntityOfPage?: string | null;
  name?: string | null;
  url?: string | null;
  image: string[];
  contentUrl?: string | null;
  description?: string | null;
  duration?: string | null;
  uploadDate?: string | null;
}

interface JwPlayerSource {
  file: string;
  type: string;
}

interface JwPlayerPlaylist {
  title: string;
  mediaid: string;
  link: string;
  image: string;
  duration: number;
  content_source_type: string;
  pubdate: number;
  updated: number;
  description: string;
  tags: string;
  sources: JwPlayerSource[];
  jwpseg: string[];
  import_guid?: string | null;
  import_id?: string | null;
}

interface JwPlayerResponse {
  title: string;
  description: string;
  kind: string;
  playlist: JwPlayerPlaylist[];
  feed_instance_id?: string;
}

function resolveUrlNull(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'en-US,en;q=0.9',
      ...(referer ? { Referer: referer } : {}),
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function articleToResult($: cheerio.CheerioAPI, el: AnyNode): MediaResult | null {
  const title = $(el).find('h2 > a').attr('title')?.trim();
  const href = $(el).find('h2 > a').attr('href');
  if (!href || !title) return null;
  const pictureImg = $(el).find('picture > img').first();
  const poster = pictureImg.attr('data-src') || pictureImg.attr('src');
  return {
    name: title,
    url: resolveUrlNull(href, MAIN_URL) ?? href,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Documentary',
    poster: resolveUrlNull(poster, MAIN_URL) ?? undefined,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const html = await fetchHtml(`${MAIN_URL}/thema/spiegel-tv/`);
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $('[data-block-el=articleTeaser] > article').each((_, el) => {
    const result = articleToResult($, el);
    if (result) results.push(result);
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const offset = (page - 1) * PAGE_SIZE;
  const res = await axios.get<SearchResponseRoot>(
    `${MAIN_URL}/services/sitesearch/search`,
    {
      params: {
        q: query,
        segments: 'spon',
        page_size: PAGE_SIZE.toString(),
        page: page.toString(),
        offset: offset.toString(),
      },
      headers: {
        'User-Agent': UA,
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
      },
      timeout: TIMEOUT,
    }
  );
  const results = (res.data?.results ?? [])
    .filter((it) => it.style === 'video')
    .map((it): MediaResult => {
      const date = new Date(it.publish_date * 1000);
      const year = Number.isNaN(date.getTime()) ? undefined : date.getFullYear();
      return {
        name: it.heading,
        url: it.url,
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Documentary',
        year,
      };
    });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);

  const rawData = $('script[type="application/ld+json"]').first().text();
  if (!rawData) {
    throw new Error('no script data found');
  }

  const data: VideoDataItem[] = JSON.parse(rawData);
  const metadata = data.find((it) => it['@type'] === 'NewsArticle');
  const video = data.find((it) => it['@type'] === 'VideoObject');

  if (!metadata || !video?.contentUrl) {
    throw new Error('Could not find metadata or video content');
  }

  // Related videos
  const related: MediaResult[] = [];
  $('section[data-area=related_articles] ul > li').each((_, li) => {
    const a = $(li).find('a').first();
    const name = a.attr('title') ?? '';
    const href = a.attr('href') ?? '';
    if (!href) return;
    const img = $(li).find('picture img').first();
    const posterSrc = img.attr('data-src') || img.attr('src') || '';
    related.push({
      name,
      url: resolveUrlNull(href, MAIN_URL) ?? href,
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Documentary',
      poster: resolveUrlNull(posterSrc, MAIN_URL) ?? undefined,
    });
  });

  // Extract video ID for JW player lookup
  const videoId = video.contentUrl.substring(video.contentUrl.lastIndexOf('/')).split('.')[0];
  if (!videoId) {
    throw new Error('Could not extract video ID');
  }

  return {
    url,
    title: metadata.headline ?? '',
    description: $('header[data-area=intro] div.RichText').first().text().trim() || undefined,
    poster: metadata.image?.[0],
    year: metadata.datePublished?.slice(0, 4)
      ? parseInt(metadata.datePublished.slice(0, 4), 10)
      : undefined,
    data: JSON.stringify({ videoId, related }),
    type: 'Documentary',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let parsed: { videoId?: string };
  try {
    parsed = JSON.parse(data);
  } catch {
    return [];
  }

  const videoId = parsed.videoId;
  if (!videoId) return [];

  const res = await axios.get<JwPlayerResponse>(`${JW_PLAYER_URL}/v2/media/${videoId}`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });

  const sources = (res.data?.playlist ?? []).flatMap((p) => p.sources ?? []);
  return sources.map((source): StreamResult => {
    return {
      url: source.file,
      quality: 'Unknown',
      type: source.type?.includes('m3u8') ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA },
      subtitles: [],
      provider: PROVIDER_ID,
    };
  });
}

export const spiegelTVScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Documentary'],
  getMainPage,
  search,
  load,
  loadLinks,
};
