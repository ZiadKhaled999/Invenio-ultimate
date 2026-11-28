// Port of kotlin-source/German/NetzkinoProvider.kt
// (class NetzkinoProvider, display name "Netzkino").
//
// Faithfully ported: getMainPage (homepage categories JSON), search (WP JSON
// search), load (movie detail JSON => customFields serialized as data), and
// loadLinks which constructs direct MP4 stream URLs from the streaming list.
//
// Port-arounds:
// - Kotlin newExtractorLink() => TS StreamResult; quality is inferred from
//   the URL since the Kotlin source uses Qualities.Unknown.
// - tags/actors/duration/score from load(): LoadResult has no such fields,
//   dropped (only title/description/poster/year/data are mapped).
// - addActors(): LoadResult has no actors field, dropped.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'NetzkinoProvider';
const PROVIDER_NAME = 'Netzkino';

const MAIN_URL = 'https://api.netzkino.de.simplecache.net';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

interface CustomFields {
  Streaming: string[];
  featured_img_all?: string[];
  Duration?: string[];
  Jahr?: string[];
  'IMDb-Bewertung'?: string[];
  Stars?: string[];
  [key: string]: unknown;
}

interface Post {
  id: number;
  slug: string;
  title: string;
  content: string;
  thumbnail: string;
  custom_fields: CustomFields;
}

interface HomepageCategory {
  title: string;
  posts: Post[];
}

interface IndexResponse {
  homepage_categories: HomepageCategory[];
}

interface SearchResp {
  posts: Post[];
}

function streamTypeForUrl(url: string): 'hls' | 'mp4' {
  return url.includes('.m3u8') ? 'hls' : 'mp4';
}

function postToResult(post: Post): MediaResult {
  return {
    name: post.title,
    url: `${MAIN_URL}/capi-2.0a/movies/${post.id}.json?d=www`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: post.thumbnail,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const res = await axios.get<IndexResponse>(`${MAIN_URL}/capi-2.0a/index.json?d=www`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const cats = res.data?.homepage_categories ?? [];
  return cats.flatMap((cat) => (cat.posts ?? []).map(postToResult));
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<SearchResp>(
    `${MAIN_URL}/capi-2.0a/search?q=${encodeURIComponent(query)}&d=www`,
    {
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    }
  );
  const posts = res.data?.posts ?? [];
  return posts.map(postToResult);
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<Post>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const post = res.data;
  const customFields = post.custom_fields;

  return {
    url,
    title: post.title,
    description: post.content || undefined,
    poster: customFields.featured_img_all?.[0] ?? post.thumbnail,
    year: customFields.Jahr?.[0]?.slice(0, 4)
      ? parseInt(customFields.Jahr[0].slice(0, 4), 10)
      : undefined,
    data: JSON.stringify(customFields),
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let customFields: CustomFields;
  try {
    customFields = JSON.parse(data) as CustomFields;
  } catch {
    return [];
  }

  const streams: StreamResult[] = [];
  for (const streamSlug of customFields.Streaming ?? []) {
    const streamUrl = `https://pmd.netzkino-seite.netzkino.de/${streamSlug}.mp4`;
    const isHls = streamUrl.includes('.m3u8');
    streams.push({
      url: streamUrl,
      quality: isHls ? 'Auto' : 'HD',
      type: streamTypeForUrl(streamUrl),
      headers: { Referer: 'https://www.netzkino.de/', 'User-Agent': UA },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const netzkinoScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
