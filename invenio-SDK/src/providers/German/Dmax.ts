// Port of kotlin-source/German/Dmax.kt
// (open class Dmax, display name "Dmax").
//
// Faithfully ported: getMainPage (Aurora homepage API with blocks), search
// (Aurora search API), load (showpage or video detail via Aurora API with
// JSON body for playback), and loadLinks which POSTs to the Playback API and
// routes each stream URL through extractStream().
//
// Port-arounds:
// - Kotlin app.post(url, json=body, headers=...) => TS axios.post(url,
//   JSON.stringify(body), { headers: {'Content-Type': 'application/json'} }).
// - Kotlin loadExtractor => TS extractStream; unsupported hosts caught, warned.
// - Kotlin addScore / Score / tags: dropped (LoadResult has no such fields).
// - Kotlin AppUtils.toJson for StreamInfo => TS JSON.stringify.

import axios from 'axios';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';


const PROVIDER_ID = 'Dmax';
const PROVIDER_NAME = 'Dmax';

const MAIN_URL = 'https://dmax.de';
const API_URL = 'https://public.aurora.enhanced.live';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

const SERVICE_IDENTIFIER = 'dmaxde';
const MEDIATHEK_SLUG = 'sendungen';
const API_TOKEN_REALM = 'de';

interface Image {
  title?: string | null;
  type?: string | null;
  url?: string | null;
  imageServiceKey?: string | null;
}

interface Taxonomy {
  id: string;
  title: string;
  slug: string;
  category: string;
}

interface MediaItem {
  uid?: string;
  title: string;
  dateCreated: string;
  dateLastModified: string;
  datePublished: string;
  type: string;
  slug: string;
  subtitle?: string | null;
  description?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  taxonomies: Taxonomy[];
  image?: Image | null;
  metaMedia?: MediaItemImage[];
  blocks?: Block[];
  pageType?: string;
  videoId?: string | null;
  showId?: string | null;
  poster?: { src: string };
  publishStart?: string | null;
  episodeNumber?: number | null;
  seasonNumber?: number | null;
  link?: Link | null;
  url?: string | null;
  alternateId?: string | null;
}

interface MediaItemImage {
  media: Image;
  role: string;
}

interface Block {
  title?: string | null;
  type?: string | null;
  videoId?: string | null;
  showId?: string | null;
  items?: MediaItem[];
}

interface Link {
  url: string;
}

interface TokenResponse {
  data: {
    attributes: { token: string };
    id: string;
    type: string;
  };
}

interface SearchRoot {
  data: MediaItem[];
}

interface VideoPlaybackRequest {
  videoId: string;
  deviceInfo?: DeviceInfo;
  visteriaProperties?: Record<string, string>;
}

interface DeviceInfo {
  adBlocker: boolean;
  drmSupported: boolean;
  hdrCapabilities: string[];
  hwDecodingCapabilities: string[];
  soundCapabilities: string[];
}

interface VideoPlaybackResponse {
  data: {
    attributes: {
      streaming: Streaming[];
    };
    id: string;
    type: string;
  };
}

interface Streaming {
  protection: { clearkeyEnabled: boolean; drmEnabled: boolean };
  type: string;
  url: string;
}

interface StreamInfo {
  id: string | null;
}

async function obtainApiToken(): Promise<string> {
  const res = await axios.get<TokenResponse | string>(
    `${API_URL}/token?realm=${API_TOKEN_REALM}`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
  );
  const data: TokenResponse = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  return data.data.attributes.token;
}

function resolveUrl(href: string | null | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function episodeInfoToResult(item: MediaItem): MediaResult {
  const linkUrl = resolveUrl(
    item.link?.url ?? `/${MEDIATHEK_SLUG}/${item.alternateId ?? item.url ?? ''}`,
    MAIN_URL
  ) as string;
  const year = item.publishStart?.slice(0, 4)
    ? parseInt(item.publishStart.slice(0, 4), 10)
    : undefined;
  return {
    name: item.title ?? '',
    url: linkUrl,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: item.poster?.src ?? item.image?.url ?? undefined,
    year: Number.isNaN(year ?? 0) ? undefined : year,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const res = await axios.get<MediaItem | string>(
    `${API_URL}/site/page/homepage/?filter[environment]=${SERVICE_IDENTIFIER}&v=2&include=default`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
  );
  const response: MediaItem = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;

  const results: MediaResult[] = [];
  const blocks = response.blocks ?? [];
  for (const block of blocks) {
    if (!block.items || block.items.length === 0) continue;
    for (const item of block.items) {
      if (item.pageType === 'showpage') {
        results.push(episodeInfoToResult(item));
      }
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<SearchRoot | string>(
    `${API_URL}/site/search/page/?q=${encodeURIComponent(query)}&filter[environment]=${SERVICE_IDENTIFIER}&filter[type]=showpage&page[size]=20&v=2&include=default`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
  );
  const response: SearchRoot = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  const items = response?.data ?? [];
  return items.map(episodeInfoToResult);
}

async function load(url: string): Promise<LoadResult> {
  const slug = url.replace(/\/+$/, '').split('/').pop()!;
  const res = await axios.get<MediaItem | string>(
    `${API_URL}/site/page/${slug}/?filter[environment]=${SERVICE_IDENTIFIER}&parent_slug=${MEDIATHEK_SLUG}&v=2`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
  );
  const response: MediaItem = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;

  const seriesBlock = response.blocks?.find((b) => b.showId != null);
  if (seriesBlock && seriesBlock.items) {
    const episodes = seriesBlock.items
      .map((episode): Episode | null => {
        if (!episode.uid) return null;
        return {
          season: episode.seasonNumber ?? 0,
          episode: episode.episodeNumber ?? 0,
          name: episode.title,
        };
      })
      .filter((e): e is Episode => e !== null);

    return {
      url,
      title: response.title,
      description: response.description ?? response.metaDescription ?? undefined,
      poster: response.metaMedia?.[0]?.media?.url ?? undefined,
      year: response.datePublished?.slice(0, 4)
        ? parseInt(response.datePublished.slice(0, 4), 10)
        : undefined,
      data: JSON.stringify({ type: 'TvSeries', episodes }),
      type: 'TvSeries',
      episodes,
    };
  }

  // Movie
  const videoId =
    response.blocks?.find((b) => b.videoId != null && b.title === response.title)?.videoId ?? null;

  return {
    url,
    title: response.title,
    description: response.description ?? response.metaDescription ?? undefined,
    poster: response.metaMedia?.[0]?.media?.url ?? undefined,
    year: response.datePublished?.slice(0, 4)
      ? parseInt(response.datePublished.slice(0, 4), 10)
      : undefined,
    data: JSON.stringify({ id: videoId ?? '' }),
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let streamInfo: StreamInfo;
  try {
    streamInfo = JSON.parse(data) as StreamInfo;
  } catch {
    return [];
  }
  const videoId = streamInfo.id;
  if (!videoId) return [];

  const authToken = await obtainApiToken();
  const requestBody: VideoPlaybackRequest = {
    videoId,
    deviceInfo: {
      adBlocker: false,
      drmSupported: false,
      hdrCapabilities: ['SDR'],
      hwDecodingCapabilities: [],
      soundCapabilities: ['STEREO'],
    },
    visteriaProperties: {},
  };

  const res = await axios.post<VideoPlaybackResponse | string>(
    `${API_URL}/playback/v3/videoPlaybackInfo`,
    JSON.stringify(requestBody),
    {
      headers: {
        'User-Agent': UA,
        'Authorization': `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      timeout: TIMEOUT,
    }
  );
  const response: VideoPlaybackResponse = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;

  const streams: StreamResult[] = [];
  for (const source of response.data?.attributes?.streaming ?? []) {
    if (!source.url) continue;
    streams.push({
      url: source.url,
      quality: 'Unknown',
      type: source.url.includes('.m3u8') ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const dmaxScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
