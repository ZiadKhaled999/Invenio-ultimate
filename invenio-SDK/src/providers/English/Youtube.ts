// YouTube provider — ported from kotlin-source/English/YoutubeProvider.kt (class YoutubeProvider).
//
// Port-around note: the Kotlin source is built entirely on Android-only APIs that
// cannot be ported to dependency-free TypeScript:
//   - NewPipe extractor (ServiceList.YouTube search/kiosk/stream/channel/playlist
//     extractors, StreamInfo) for search, trending, video/channel/playlist metadata.
//   - Cloudstream's loadExtractor (Yextractor) for resolving YouTube formats.
// Both are replaced here with plain HTTP scraping of youtube.com pages (axios only):
//   - search      -> GET /results?search_query=… + ytInitialData video/channel/
//                    playlist renderers (mirrors InfoItem.toSearchResponse -> Others).
//   - getMainPage -> GET /feed/trending + ytInitialData renderers (mirrors the
//                    "Trending" kiosk; other kiosk tabs need Innertube, see below).
//   - load        -> video: watch page ytInitialPlayerResponse videoDetails
//                    (Live iff isLiveContent, mirroring streamType LIVE check);
//                    channel/playlist: ytInitialData renderers -> TvSeries episodes.
//   - loadLinks   -> ytInitialPlayerResponse streamingData; itag picking inline:
//                    prefer 22 (mp4 720p), then 18 (mp4 360p), then any other
//                    progressive format with a plain url, then the HLS manifest.
// Limitations (kept dependency-free on purpose):
//   - Innertube continuation tokens (Kotlin pageCache/searchPageCache) are not
//     portable without an API key, so search/getMainPage with page > 1 return [].
//   - Channel/playlist loads only include the first HTML page of videos (~30 items);
//     Kotlin fetched up to 5 pages via NewPipe.
//   - Signature-ciphered formats (signatureCipher, no plain url) are skipped —
//     deciphering needs the player JS. If only ciphered formats exist, loadLinks
//     falls back to the HLS manifest and throws if that is absent too.
//   - LoadResult has no actors/tags/duration fields, so uploader/tags/duration
//     from loadVideo/loadChannel/loadPlaylist are intentionally dropped.
import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
  Subtitle,
} from '../../types/index.js';

const MAIN_URL = 'https://www.youtube.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'en-US,en;q=0.9',
};

type JsonObject = Record<string, any>;

/** Extract a `varName = {...}` JSON blob from a YouTube HTML page (brace-balanced). */
function extractJsonObject(html: string, varName: string): unknown | null {
  const marker = html.indexOf(varName);
  if (marker === -1) return null;
  const eq = html.indexOf('=', marker + varName.length);
  if (eq === -1) return null;
  const start = html.indexOf('{', eq);
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let stringChar = '';
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === stringChar) {
        inString = false;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      stringChar = ch;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Join YouTube {simpleText} / {runs:[{text}]} title shapes into plain text. */
function asText(node: unknown): string {
  if (typeof node === 'string') return node;
  if (node && typeof node === 'object') {
    const o = node as JsonObject;
    if (typeof o['simpleText'] === 'string') return o['simpleText'] as string;
    if (Array.isArray(o['runs'])) {
      return (o['runs'] as unknown[])
        .map((r) => (r && typeof (r as JsonObject)['text'] === 'string' ? ((r as JsonObject)['text'] as string) : ''))
        .join('');
    }
  }
  return '';
}

/** Last (highest-res) thumbnail url from a {thumbnails:[{url}]} node or array. */
function lastThumbUrl(node: unknown): string | undefined {
  const arr = Array.isArray(node) ? node : (node as JsonObject)?.thumbnails;
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const url = (arr[arr.length - 1] as JsonObject)?.url;
  if (typeof url !== 'string' || url.length === 0) return undefined;
  return url.startsWith('//') ? 'https:' + url : url;
}

/** Depth-first search for the first value stored under `key` anywhere in the tree. */
function findFirst(root: unknown, key: string): any {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
    } else if (node && typeof node === 'object') {
      const o = node as JsonObject;
      if (key in o) return o[key];
      const values = Object.values(o);
      for (let i = values.length - 1; i >= 0; i--) stack.push(values[i]);
    }
  }
  return undefined;
}

function videoIdFromInput(input: string): string | null {
  const s = input.trim();
  let m = s.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (m) return m[1];
  m = s.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (m) return m[1];
  m = s.match(/youtube\.com\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  return null;
}

function playlistIdFromUrl(url: string): string | null {
  const m = url.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

function pushVideoResult(out: MediaResult[], seen: Set<string>, videoId: string, title: string, poster?: string): void {
  const url = MAIN_URL + '/watch?v=' + videoId;
  if (seen.has(url)) return;
  seen.add(url);
  out.push({
    name: title || 'Unknown',
    url,
    provider: 'YoutubeProvider',
    providerName: 'YouTube',
    type: 'Others',
    poster,
  });
}

/**
 * Collect video/channel/playlist renderers from a ytInitialData tree.
 * Mirrors Kotlin InfoItem.toSearchResponse: everything maps to 'Others'.
 */
function collectSearchItems(root: unknown, limit = 40): MediaResult[] {
  const out: MediaResult[] = [];
  const seen = new Set<string>();
  const stack: unknown[] = [root];
  while (stack.length > 0 && out.length < limit) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      continue;
    }
    if (!node || typeof node !== 'object') continue;
    const o = node as JsonObject;
    const video = o['videoRenderer'] ?? o['gridVideoRenderer'] ?? o['compactVideoRenderer'] ?? o['playlistVideoRenderer'] ?? o['reelItemRenderer'];
    if (video && typeof video === 'object') {
      const id = (video as JsonObject)['videoId'];
      if (typeof id === 'string') {
        pushVideoResult(out, seen, id, asText((video as JsonObject)['title']), lastThumbUrl((video as JsonObject)['thumbnail']));
      }
      continue;
    }
    const channel = o['channelRenderer'];
    if (channel && typeof channel === 'object') {
      const c = channel as JsonObject;
      const channelId = c['channelId'];
      const canonical = (c['navigationEndpoint'] as JsonObject)?.browseEndpoint?.canonicalBaseUrl;
      const url =
        typeof canonical === 'string'
          ? MAIN_URL + canonical
          : typeof channelId === 'string'
            ? MAIN_URL + '/channel/' + (channelId as string)
            : null;
      if (url && !seen.has(url)) {
        seen.add(url);
        out.push({
          name: asText(c['title']) || 'Unknown',
          url,
          provider: 'YoutubeProvider',
          providerName: 'YouTube',
          type: 'Others',
          poster: lastThumbUrl(c['thumbnail']),
        });
      }
      continue;
    }
    const playlist = o['playlistRenderer'];
    if (playlist && typeof playlist === 'object') {
      const p = playlist as JsonObject;
      const pid = p['playlistId'];
      if (typeof pid === 'string') {
        const url = MAIN_URL + '/playlist?list=' + pid;
        if (!seen.has(url)) {
          seen.add(url);
          out.push({
            name: asText(p['title']) || 'Unknown',
            url,
            provider: 'YoutubeProvider',
            providerName: 'YouTube',
            type: 'Others',
            poster: lastThumbUrl(p['thumbnail'] ?? p['thumbnails']),
          });
        }
      }
      continue;
    }
    const values = Object.values(o);
    for (let i = values.length - 1; i >= 0; i--) stack.push(values[i]);
  }
  return out;
}

/** Collect watch-url episodes from a channel/playlist ytInitialData tree. */
function collectEpisodes(root: unknown, limit = 60): Episode[] {
  const out: Episode[] = [];
  const seen = new Set<string>();
  const stack: unknown[] = [root];
  while (stack.length > 0 && out.length < limit) {
    const node = stack.pop();
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      continue;
    }
    if (!node || typeof node !== 'object') continue;
    const o = node as JsonObject;
    const video = o['videoRenderer'] ?? o['gridVideoRenderer'] ?? o['compactVideoRenderer'] ?? o['playlistVideoRenderer'];
    if (video && typeof video === 'object') {
      const id = (video as JsonObject)['videoId'];
      if (typeof id === 'string') {
        const url = MAIN_URL + '/watch?v=' + id;
        if (!seen.has(url)) {
          seen.add(url);
          out.push({
            season: 1,
            episode: out.length + 1,
            name: asText((video as JsonObject)['title']) || 'Unknown',
            url,
            data: url,
          });
        }
      }
      continue;
    }
    const values = Object.values(o);
    for (let i = values.length - 1; i >= 0; i--) stack.push(values[i]);
  }
  return out;
}

function parseCaptions(playerResponse: JsonObject): Subtitle[] {
  const tracks = playerResponse['captions']?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!Array.isArray(tracks)) return [];
  const out: Subtitle[] = [];
  for (const t of tracks) {
    const track = t as JsonObject;
    if (typeof track['baseUrl'] !== 'string') continue;
    out.push({
      url: track['baseUrl'] as string,
      lang: typeof track['languageCode'] === 'string' ? (track['languageCode'] as string) : 'und',
      label: asText(track['name']) || (typeof track['languageCode'] === 'string' ? (track['languageCode'] as string) : 'subtitle'),
      source: 'YouTube',
    });
  }
  return out;
}

type YouTubeUrlType = 'Video' | 'Channel' | 'Playlist' | 'Unknown';

/** Mirrors Kotlin getUrlType branch order (watch URLs win over playlist URLs). */
function getUrlType(url: string): YouTubeUrlType {
  if (url.includes('/watch?v=') || url.includes('youtu.be/')) return 'Video';
  if (url.includes('/channel/') || url.includes('/@') || url.includes('/c/')) return 'Channel';
  if (url.includes('/playlist?list=') || (url.includes('/watch?v=') && url.includes('&list='))) return 'Playlist';
  return 'Unknown';
}

async function loadVideo(url: string): Promise<LoadResult> {
  const videoId = videoIdFromInput(url);
  if (!videoId) throw new Error(`Invalid YouTube video URL: ${url}`);
  const canonical = MAIN_URL + '/watch?v=' + videoId;
  const res = await axios.get<string>(canonical, { headers: HEADERS, timeout: TIMEOUT });
  const player = extractJsonObject(res.data, 'ytInitialPlayerResponse') as JsonObject | null;
  if (!player) throw new Error(`Failed to parse YouTube watch page for ${canonical}`);
  const details = (player['videoDetails'] ?? {}) as JsonObject;
  const title =
    (typeof details['title'] === 'string' && (details['title'] as string)) ||
    asText(findFirst(extractJsonObject(res.data, 'ytInitialData'), 'videoPrimaryInfoRenderer')?.title) ||
    'Unknown';
  const description = typeof details['shortDescription'] === 'string' ? (details['shortDescription'] as string) : undefined;
  const poster = lastThumbUrl(details['thumbnail']);
  const isLive = details['isLiveContent'] === true;
  return {
    url: canonical,
    title,
    description,
    poster,
    data: canonical,
    type: isLive ? 'Live' : 'Others',
  };
}

async function loadChannel(url: string): Promise<LoadResult> {
  // Kotlin opens the channel's videos tab; try the URL as-is first, then /videos.
  const candidates = url.includes('/videos') ? [url] : [url, url.replace(/\/$/, '') + '/videos'];
  let initialData: unknown | null = null;
  let usedUrl = url;
  for (const candidate of candidates) {
    const res = await axios.get<string>(candidate, { headers: HEADERS, timeout: TIMEOUT });
    const parsed = extractJsonObject(res.data, 'ytInitialData');
    if (parsed && collectEpisodes(parsed, 1).length > 0) {
      initialData = parsed;
      usedUrl = candidate;
      break;
    }
    if (!initialData && parsed) {
      initialData = parsed;
      usedUrl = candidate;
    }
  }
  if (!initialData) throw new Error(`Failed to parse YouTube channel page for ${url}`);
  const meta = findFirst(initialData, 'channelMetadataRenderer') ?? {};
  const header = findFirst(initialData, 'c4TabbedHeaderRenderer') ?? {};
  const title = asText((meta as JsonObject)['title']) || asText((header as JsonObject)['title']) || 'Unknown';
  const description =
    (typeof (meta as JsonObject)['description'] === 'string' ? ((meta as JsonObject)['description'] as string) : undefined) || undefined;
  const avatar = lastThumbUrl((header as JsonObject)['avatar']) ?? lastThumbUrl((meta as JsonObject)['avatar']);
  const poster = lastThumbUrl((header as JsonObject)['banner']) ?? avatar;
  return {
    url,
    title,
    description,
    poster,
    data: usedUrl,
    type: 'TvSeries',
    episodes: collectEpisodes(initialData),
  };
}

async function loadPlaylist(url: string): Promise<LoadResult> {
  const playlistId = playlistIdFromUrl(url);
  if (!playlistId) throw new Error(`Invalid YouTube playlist URL: ${url}`);
  const res = await axios.get<string>(MAIN_URL + '/playlist?list=' + playlistId, { headers: HEADERS, timeout: TIMEOUT });
  const initialData = extractJsonObject(res.data, 'ytInitialData');
  if (!initialData) throw new Error(`Failed to parse YouTube playlist page for ${url}`);
  const primary = findFirst(initialData, 'playlistSidebarPrimaryInfoRenderer') ?? {};
  const secondary = findFirst(initialData, 'playlistSidebarSecondaryInfoRenderer') ?? {};
  const title = asText((primary as JsonObject)['title']) || 'Unknown';
  const description =
    asText((secondary as JsonObject)['description']) ||
    (typeof (primary as JsonObject)['description'] === 'string' ? ((primary as JsonObject)['description'] as string) : '') ||
    undefined;
  const poster = lastThumbUrl(findFirst(initialData, 'playlistSidebarThumbnailRenderer')?.thumbnail);
  return {
    url: MAIN_URL + '/playlist?list=' + playlistId,
    title,
    description,
    poster,
    data: MAIN_URL + '/playlist?list=' + playlistId,
    type: 'TvSeries',
    episodes: collectEpisodes(initialData),
  };
}

async function load(url: string): Promise<LoadResult> {
  switch (getUrlType(url)) {
    case 'Video':
      return loadVideo(url);
    case 'Channel':
      return loadChannel(url);
    case 'Playlist':
      return loadPlaylist(url);
    default:
      throw new Error(`Unsupported YouTube URL: ${url}`);
  }
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  // Search continuations need Innertube tokens (Kotlin searchPageCache) — not portable.
  if (page > 1) return [];
  const res = await axios.get<string>(MAIN_URL + '/results', {
    params: { search_query: query },
    headers: HEADERS,
    timeout: TIMEOUT,
  });
  const initialData = extractJsonObject(res.data, 'ytInitialData');
  if (!initialData) return [];
  return collectSearchItems(initialData);
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  // Kiosk continuations need Innertube tokens (Kotlin pageCache) — not portable.
  if (page > 1) return [];
  try {
    const res = await axios.get<string>(MAIN_URL + '/feed/trending', { headers: HEADERS, timeout: TIMEOUT });
    const initialData = extractJsonObject(res.data, 'ytInitialData');
    if (!initialData) return [];
    return collectSearchItems(initialData);
  } catch {
    return [];
  }
}

async function loadLinks(data: string, _season?: number, episode?: number): Promise<StreamResult[]> {
  let videoId = videoIdFromInput(data);
  if (!videoId) {
    // Series-level token (channel/playlist URL): resolve the requested episode first.
    const loaded = await load(data);
    const episodes = loaded.episodes ?? [];
    const pick = episode ? episodes[episode - 1] : episodes[0];
    if (!pick) throw new Error(`No episodes found for ${data}`);
    videoId = videoIdFromInput(pick.data ?? pick.url ?? '');
    if (!videoId) throw new Error(`Unsupported YouTube loadLinks data: ${data}`);
  }
  const watchUrl = MAIN_URL + '/watch?v=' + videoId;
  const res = await axios.get<string>(watchUrl, { headers: HEADERS, timeout: TIMEOUT });
  const player = extractJsonObject(res.data, 'ytInitialPlayerResponse') as JsonObject | null;
  if (!player) throw new Error(`Failed to parse YouTube player response for ${watchUrl}`);
  const streaming = (player['streamingData'] ?? {}) as JsonObject;
  const formats = Array.isArray(streaming['formats']) ? (streaming['formats'] as JsonObject[]) : [];
  const progressive = formats.filter((f) => typeof f['url'] === 'string');
  const byItag = (itag: number): JsonObject | undefined => progressive.find((f) => f['itag'] === itag);
  // Inline itag picking (replaces Yextractor): prefer 22/mp4-720, then 18/mp4-360.
  const ordered: JsonObject[] = [];
  for (const f of [byItag(22), byItag(18)]) {
    if (f) ordered.push(f);
  }
  for (const f of progressive) {
    if (f['itag'] !== 22 && f['itag'] !== 18) ordered.push(f);
  }
  const headers = {
    'User-Agent': UA,
    Referer: MAIN_URL + '/',
    Origin: MAIN_URL,
  };
  const subtitles = parseCaptions(player);
  const streams: StreamResult[] = ordered.map((f) => ({
    url: f['url'] as string,
    quality:
      typeof f['qualityLabel'] === 'string'
        ? (f['qualityLabel'] as string)
        : typeof f['height'] === 'number'
          ? `${f['height'] as number}p`
          : 'SD',
    type: 'mp4' as const,
    headers,
    subtitles,
    provider: 'YoutubeProvider',
  }));
  if (typeof streaming['hlsManifestUrl'] === 'string') {
    streams.push({
      url: streaming['hlsManifestUrl'] as string,
      quality: 'Auto',
      type: 'hls' as const,
      headers,
      subtitles,
      provider: 'YoutubeProvider',
    });
  }
  if (streams.length === 0) {
    throw new Error(`No playable YouTube streams found for ${watchUrl} (formats may be signature-protected)`);
  }
  return streams;
}

export const youtubeScraper: ProviderScraper = {
  id: 'YoutubeProvider',
  name: 'YouTube',
  language: 'en',
  types: ['Others', 'Live', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
