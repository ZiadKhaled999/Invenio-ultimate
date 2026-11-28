// Port of kotlin-source/Multi/Tokybook.kt
// (class Tokybook, display name "Tokybook").
//
// Faithfully ported: getMainPage (search/audiobooks POST with keyword/limit/
// offset, {content} vs [] body shapes), search (search/instant POST),
// load (post-details POST => playlist POST => tracks-as-episodes with
// `cleanId|streamToken|src` data), loadLinks (direct audio file inline,
// otherwise extractStream).
//
// Port-arounds:
// - Kotlin TvType.AudioBook + TvType.Others collapse to the single TS
//   'Others' MediaType for search/main-page results; series-style load
//   keeps 'TvSeries' (audiobook parts as episodes), as in Kotlin.
// - Kotlin mainPage (All Audiobooks + New Books Monthly sections) => TS
//   getMainPage(page?) flattens the default "All Audiobooks"
//   (search/audiobooks) section only (getMainPage takes no section); the
//   monthly GET branch returns [] for page>1, as in Kotlin.
// - Kotlin uses okhttp requestBody/json helpers => TS posts JSON-stringified
//   bodies with application/json + Origin/Referer/X-Requested-With headers.
// - Kotlin loadExtractor(data) on the pipe payload => TS splits '|' and
//   takes the last part (bare src also accepted), returns direct
//   .m3u8/.mp4/.mp3 streams inline, else extractStream() warn+skip.
// - authors/narrators actors from load(): LoadResult has no such field,
//   dropped.
//
// Status note (verified 2026-10-07): DNS NXDOMAIN for bare + www domains
// (press reports "temporarily closing" July 2026) — ported faithfully
// against the documented JSON API with mocked tests.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Tokybook';
const PROVIDER_NAME = 'Tokybook';

const MAIN_URL = 'https://tokybook.com';
const TIMEOUT = 10000;

const COMMON_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0',
  Accept: '*/*',
  'Accept-Language': 'tr-TR,tr;q=0.8,en-US;q=0.5,en;q=0.3',
};

interface AudiobookItem {
  title?: string;
  dynamicSlugId?: string;
  coverImage?: string;
}

interface PostDetails {
  audioBookId?: string;
  postDetailToken?: string;
  title?: string;
  coverImage?: string;
  description?: string;
}

interface PlaylistTrack {
  src?: string;
  trackTitle?: string;
}

interface PlaylistData {
  streamToken?: string;
  tracks?: PlaylistTrack[];
}

async function postText(url: string, body: unknown, extraHeaders: Record<string, string>): Promise<string> {
  const res = await axios.post<string>(url, JSON.stringify(body), {
    headers: {
      ...COMMON_HEADERS,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function parseItems(text: string): AudiobookItem[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  try {
    if (trimmed.startsWith('{')) {
      const obj = JSON.parse(trimmed) as { content?: unknown };
      return Array.isArray(obj.content) ? (obj.content as AudiobookItem[]) : [];
    }
    const arr: unknown = JSON.parse(trimmed);
    return Array.isArray(arr) ? (arr as AudiobookItem[]) : [];
  } catch {
    return [];
  }
}

function toResult(item: AudiobookItem): MediaResult | null {
  const title = typeof item.title === 'string' ? item.title : '';
  const slug = typeof item.dynamicSlugId === 'string' ? item.dynamicSlugId : '';
  if (!title || !slug) return null;
  const poster = typeof item.coverImage === 'string' ? item.coverImage : undefined;
  return {
    name: title,
    url: `${MAIN_URL}/post/${slug}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Others',
    poster: poster || undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const limit = 12;
  const offset = (page - 1) * limit;
  const text = await postText(
    `${MAIN_URL}/api/v1/search/audiobooks`,
    { keyword: '', limit, offset },
    {
      Origin: MAIN_URL,
      Referer: `${MAIN_URL}/audiobooks`,
      'X-Requested-With': 'XMLHttpRequest',
    }
  );
  return parseItems(text)
    .map(toResult)
    .filter((r): r is MediaResult => r !== null);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const limit = 20;
  const offset = (page - 1) * limit;
  const trimmed = query.trim();
  const text = await postText(
    `${MAIN_URL}/api/v1/search/instant`,
    { query: trimmed, limit, offset },
    {
      Origin: MAIN_URL,
      Referer: `${MAIN_URL}/search?q=${trimmed}`,
      'X-Requested-With': 'XMLHttpRequest',
    }
  );
  if (!text.trim()) return [];
  let content: unknown;
  try {
    content = (JSON.parse(text.trim()) as { content?: unknown }).content;
  } catch {
    return [];
  }
  if (!Array.isArray(content)) return [];
  return (content as AudiobookItem[]).map(toResult).filter((r): r is MediaResult => r !== null);
}

function parseJsonObject<T>(text: string): T | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as T;
    return null;
  } catch {
    return null;
  }
}

async function load(url: string): Promise<LoadResult> {
  const slug = url.substring(url.lastIndexOf('/') + 1);

  const postBodyText = await postText(`${MAIN_URL}/api/v1/search/post-details`, { dynamicSlugId: slug }, {});
  const postData = parseJsonObject<PostDetails>(postBodyText.trim());
  const rawId = postData?.audioBookId;
  if (!postData || !rawId) throw new Error(`[${PROVIDER_ID}] no audiobook details at ${url}`);
  const cleanId = rawId.substring(rawId.lastIndexOf('/') + 1);
  const detailToken = postData.postDetailToken ?? '';

  const playlistBodyText = await postText(
    `${MAIN_URL}/api/v1/playlist`,
    { audioBookId: rawId, postDetailToken: detailToken },
    {}
  );
  const playlistData = parseJsonObject<PlaylistData>(playlistBodyText.trim());
  const streamToken = typeof playlistData?.streamToken === 'string' ? playlistData.streamToken : '';
  const tracks = Array.isArray(playlistData?.tracks) ? (playlistData.tracks as PlaylistTrack[]) : [];

  const episodes: Episode[] = tracks
    .filter((t) => typeof t.src === 'string' && (t.src as string).length > 0)
    .map((t, idx) => {
      const src = t.src as string;
      const name =
        typeof t.trackTitle === 'string' && t.trackTitle.trim() ? t.trackTitle.trim() : `Part ${idx + 1}`;
      return {
        season: 1,
        episode: idx + 1,
        name,
        url: src,
        data: `${cleanId}|${streamToken}|${src}`,
      };
    });

  const rawDescription = typeof postData.description === 'string' ? postData.description : '';
  const description = rawDescription ? cheerio.load(rawDescription).text().trim() || undefined : undefined;

  return {
    url,
    title: postData.title ?? '',
    description,
    poster: postData.coverImage || undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const parts = data.split('|');
  const src = (parts[parts.length - 1] ?? '').trim();
  if (!src) return [];
  if (/\.(m3u8|mp4|mp3)(\?|#|$)/i.test(src)) {
    const isHls = /\.m3u8(\?|#|$)/i.test(src);
    return [
      {
        url: src,
        quality: 'Unknown',
        type: isHls ? 'hls' : 'mp4',
        headers: { Referer: `${MAIN_URL}/` },
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }
  try {
    const extracted = await extractStream(src, `${MAIN_URL}/`);
    return extracted.map((s) => ({ ...s, provider: PROVIDER_ID }));
  } catch {
    console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${src}`);
    return [];
  }
}

export const tokybookScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
