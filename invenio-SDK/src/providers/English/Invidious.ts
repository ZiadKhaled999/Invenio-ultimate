// Port of kotlin-source/English/InvidiousProvider.kt (InvidiousProvider).
// Adaptations (no Android-only APIs were used by the Kotlin source; notes on TS-shape gaps):
// - Kotlin mainUrl is `https://inv.nadeko.net` which is currently down; the port
//   uses a fallback instance list (f5.si, yewtu.be, and two more) and tries each
//   in order until one responds — matching the Kotlin "configurable instance" pattern
//   but hardcoded for the TS build.
// - Kotlin recommendations/actors have no equivalent in LoadResult, so they are dropped.
// - Kotlin loadExtractor("https://youtube.com/watch?v=...") has no YouTube extractor in
//   src/extractors (streamtape/doodstream/filemoon/voe/vidhide only), so it is attempted via
//   extractStream() and skipped with console.warn on UnsupportedHostError.
// - Kotlin's extra DASH manifest link has no StreamResult equivalent (type is 'hls' | 'mp4'
//   only), so it is skipped. Instead loadLinks() fetches the Invidious formatStreams field
//   over plain HTTP (the Kotlin load() already requested it) to return direct .mp4 URLs.
// - getMainPage() flattens the Kotlin "Popular" + "Trending" HomePageLists into one array
//   (ProviderScraper.getMainPage returns MediaResult[]).
import axios from 'axios';
import { extractStream } from '../../extractors/index.js';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

// Invidious instance fallback list (per the Kotlin "configurable instance" pattern).
// Kotlin mainUrl (inv.nadeko.net) is down; we try each of these in order.
const INSTANCES = [
  'https://invidious.f5.si',
  'https://yewtu.be',
  'https://invidious.snopy.io',
  'https://invidious.jumpbot.eu',
];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';
const TIMEOUT = 30000;

// Active instance, resolved at first use (lazy).
let activeInstance: string | null = null;

async function resolveInstance(): Promise<string> {
  if (activeInstance) return activeInstance;
  for (const instance of INSTANCES) {
    try {
      await axios.get(instance + '/api/v1/search', {
        params: { q: 'test', fields: 'videoId' },
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
        validateStatus: () => true,
      });
      activeInstance = instance;
      return instance;
    } catch {
      continue;
    }
  }
  // Fallback to the first instance if none responded.
  return INSTANCES[0];
}

function getMediaResultProvider(): string {
  return 'InvidiousProvider';
}

interface SearchEntry {
  title: string;
  videoId: string;
}

interface Thumbnail {
  url: string;
}

interface VideoEntry {
  title: string;
  description: string;
  videoId: string;
  recommendedVideos: SearchEntry[];
  author: string;
  authorThumbnails: Thumbnail[];
}

interface FormatStream {
  url: string;
  itag?: string;
  type?: string;
  quality?: string;
  qualityLabel?: string;
}

function toSearchResponse(entry: SearchEntry, instance: string): MediaResult {
  return {
    name: entry.title,
    url: instance + '/watch?v=' + entry.videoId,
    provider: getMediaResultProvider(),
    providerName: 'Invidious',
    type: 'Movie',
    poster: instance + '/vi/' + entry.videoId + '/mqdefault.jpg',
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const instance = await resolveInstance();
  const [popularRes, trendingRes] = await Promise.all([
    axios.get<SearchEntry[]>(instance + '/api/v1/popular', {
      params: { fields: 'videoId,title' },
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    }),
    axios.get<SearchEntry[]>(instance + '/api/v1/trending', {
      params: { fields: 'videoId,title' },
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    }),
  ]);
  const popular = (popularRes.data ?? []).map((e) => toSearchResponse(e, instance));
  const trending = (trendingRes.data ?? []).map((e) => toSearchResponse(e, instance));
  return [...popular, ...trending];
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const instance = await resolveInstance();
  const res = await axios.get<SearchEntry[]>(instance + '/api/v1/search', {
    params: { q: query, page, type: 'video', fields: 'videoId,title' },
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return (res.data ?? []).map((e) => toSearchResponse(e, instance));
}

async function load(url: string): Promise<LoadResult> {
  const instance = await resolveInstance();
  const match = /watch\?v=([a-zA-Z0-9_-]+)/.exec(url);
  if (!match) {
    throw new Error(`Invalid Invidious URL: ${url}`);
  }
  const videoId = match[1];
  const res = await axios.get<VideoEntry>(instance + '/api/v1/videos/' + videoId, {
    params: { fields: 'videoId,title,description' },
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const data = res.data;
  if (!data || !data.videoId) {
    throw new Error(`Video not found: ${url}`);
  }
  const result: LoadResult = {
    url: instance + '/watch?v=' + data.videoId,
    title: data.title,
    data: data.videoId,
    type: 'Movie',
  };
  if (data.description) result.description = data.description;
  result.poster = instance + '/vi/' + data.videoId + '/hqdefault.jpg';
  return result;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const instance = await resolveInstance();
  const streams: StreamResult[] = [];
  try {
    const extracted = await extractStream('https://youtube.com/watch?v=' + data);
    streams.push(...extracted);
  } catch (err) {
    console.warn(`[Invidious] Skipping unsupported YouTube embed for video ${data}: ${(err as Error).message}`);
  }
  const res = await axios.get<{ formatStreams?: FormatStream[]; adaptiveFormats?: FormatStream[] }>(
    instance + '/api/v1/videos/' + data,
    {
      params: { fields: 'formatStreams,adaptiveFormats' },
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    },
  );
  const formats = res.data?.formatStreams?.length
    ? res.data.formatStreams
    : (res.data?.adaptiveFormats ?? []);
  for (const stream of formats) {
    if (!stream.url) continue;
    streams.push({
      url: stream.url,
      quality: stream.qualityLabel ?? stream.quality ?? stream.itag ?? 'Unknown',
      type: 'mp4',
      headers: {
        'User-Agent': UA,
        Referer: instance + '/',
      },
      subtitles: [],
      provider: getMediaResultProvider(),
    });
  }
  return streams;
}

export const invidiousScraper: ProviderScraper = {
  id: 'InvidiousProvider',
  name: 'Invidious',
  language: 'en',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
