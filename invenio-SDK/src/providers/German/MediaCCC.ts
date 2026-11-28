// Port of kotlin-source/German/MediaCCC.kt
// (class MediaCCC, display name "C3TV").
//
// Faithfully ported: getMainPage (recent events JSON), search (events search
// JSON), load (single event JSON; recordings array serialized into LoadResult
// data), and loadLinks which turns each video recording into a StreamResult
// and each text recording into a Subtitle.
//
// Port-arounds:
// - Kotlin loadLinks() returns Boolean and drives separate stream/subtitle
//   callbacks; the TS contract returns StreamResult[] with subtitles attached,
//   so collected text recordings are attached to every video stream.
// - tags/duration/actors from load(): LoadResult has no such fields, dropped.
// - comingSoon (empty recordings) has no LoadResult equivalent; the event is
//   still returned and loadLinks yields no streams for it.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult, Subtitle } from '../../types/index.js';

const PROVIDER_ID = 'MediaCCC';
const PROVIDER_NAME = 'C3TV';

const MAIN_URL = 'https://api.media.ccc.de';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// ---------------------------------------------------------------------------
// JSON shapes (field names mirror the Kotlin data classes)
// ---------------------------------------------------------------------------

interface EventsResponse {
  events?: Event[] | null;
}

interface Event {
  guid?: string;
  title?: string;
  subtitle?: string | null;
  slug?: string | null;
  link?: string | null;
  description?: string | null;
  original_language?: string | null;
  persons?: string[] | null;
  tags?: string[] | null;
  view_count?: number | null;
  promoted?: boolean | null;
  date?: string | null;
  release_date?: string | null;
  updated_at?: string | null;
  length?: number | null;
  duration?: number | null;
  thumb_url?: string | null;
  poster_url?: string | null;
  timeline_url?: string | null;
  thumbnails_url?: string | null;
  frontend_link?: string;
  url?: string;
  conference_title?: string | null;
  conference_url?: string | null;
  recordings?: Recording[] | null;
}

interface Recording {
  length?: number | null;
  mime_type: string;
  language: string;
  filename: string;
  state: string;
  folder: string;
  high_quality: boolean;
  width?: number | null;
  height?: number | null;
  updated_at: string;
  recording_url: string;
  url: string;
  event_url: string;
  conference_url: string;
}

// ---------------------------------------------------------------------------
// getMainPage / search / load
// ---------------------------------------------------------------------------

function toMediaResult(event: Event): MediaResult | null {
  const title = event.title?.trim();
  const url = event.frontend_link?.trim();
  if (!title || !url) return null;
  const result: MediaResult = {
    name: title,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Others',
  };
  const poster = event.thumb_url?.trim() || event.poster_url?.trim();
  if (poster) result.poster = poster;
  return result;
}

async function getMainPage(): Promise<MediaResult[]> {
  const res = await axios.get<EventsResponse>(`${MAIN_URL}/public/events/recent`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    timeout: TIMEOUT,
  });
  return (res.data?.events ?? [])
    .map((event) => toMediaResult(event))
    .filter((item): item is MediaResult => item !== null);
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<EventsResponse>(`${MAIN_URL}/public/events/search`, {
    params: { q: query },
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    timeout: TIMEOUT,
  });
  return (res.data?.events ?? [])
    .map((event) => toMediaResult(event))
    .filter((item): item is MediaResult => item !== null);
}

async function load(url: string): Promise<LoadResult> {
  const slug = url.substring(url.lastIndexOf('/') + 1);
  const res = await axios.get<Event>(`${MAIN_URL}/public/events/${slug}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    timeout: TIMEOUT,
  });
  const event = res.data;
  const title = event.title ?? '';
  const result: LoadResult = {
    url,
    title,
    data: JSON.stringify(event.recordings ?? []),
    type: 'Others',
  };
  const poster = event.poster_url?.trim() || event.thumb_url?.trim();
  if (poster) result.poster = poster;
  if (event.description) result.description = event.description;
  return result;
}

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------

function streamTypeForUrl(url: string): 'hls' | 'mp4' {
  return url.includes('.m3u8') ? 'hls' : 'mp4';
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let recordings: Recording[] = [];
  try {
    const parsed: unknown = JSON.parse(data);
    if (Array.isArray(parsed)) {
      recordings = (parsed as Recording[]).filter(
        (rec): rec is Recording => typeof rec?.mime_type === 'string'
      );
    }
  } catch {
    return [];
  }
  if (recordings.length === 0) return [];

  const subtitles: Subtitle[] = recordings
    .filter((rec) => rec.mime_type.startsWith('text'))
    .map((rec) => ({
      url: rec.url,
      lang: rec.language,
      label: rec.language,
      source: PROVIDER_NAME,
    }));

  const streams: StreamResult[] = [];
  for (const rec of recordings) {
    if (!rec.mime_type.startsWith('video')) continue;
    const streamUrl = rec.recording_url;
    if (!streamUrl) continue;
    streams.push({
      url: streamUrl,
      quality: rec.height ? `${rec.height}p` : 'Unknown',
      type: streamTypeForUrl(streamUrl),
      headers: { Referer: '' },
      subtitles,
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const mediaCCCScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
