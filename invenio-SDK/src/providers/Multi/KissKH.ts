// Port of kotlin-source/Multi/KissKH.kt
// (class KissKH, display name "KissKH").
//
// Faithfully ported: getMainPage (/api/DramaList/List sections), search
// (/api/DramaList/Search), load (/api/DramaList/Drama/{id} with Movie vs
// TvSeries branch, reversed episodes carrying {title,eps,id,epsId} JSON),
// loadLinks (Google Apps Script kkey fetch → Episode .png API → Video /
// ThirdParty links: m3u8/mp4 direct, others via extractStream; Sub API
// subtitles attached to every stream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - TMDB enrichment in load() (hardcoded api_key in Kotlin, Turkish
//   overview/backdrop matching) is dropped: LoadResult has no such fields
//   and secrets must come from process.env. Description/poster come from
//   the KissKH API directly.
// - The custom OkHttp getVideoInterceptor (decrypts .txt subtitle bodies
//   at the HTTP layer) has no axios equivalent: subtitle URLs are passed
//   through as Subtitle entries unwatched; body decryption is player-side
//   and out of scope.
// - settingsForProvider.enableAdult has no TS equivalent: entries whose
//   label contains "RAW" are always skipped (safest default).
// - Kotlin M3u8Helper.generateM3u8 (multi-variant expansion) => single
//   direct hls StreamResult (no variant expansion in TS).
// - Tags/country/showStatus from load(): LoadResult has no such fields,
//   dropped. Anime responses map to TS type 'TvSeries' (list-level).
// - Series episodes carry no season in Kotlin Data: TS uses season 1 with
//   episode = eps.number (fallback: position). LoadResult.data for series
//   is a JSON array of episode payloads; loadLinks(data, season?, episode?)
//   selects by episode number.
// - BLOCKED (verified 2026-10-07): homepage answers HTTP 200 to Node, but
//   every /api/* endpoint answers HTTP 451 "Unavailable For Legal Reasons"
//   (Cloudflare geo-block) to both curl and Node — needs solver/egress
//   outside the blocked region.

import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
  Subtitle,
} from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'KissKH';
const PROVIDER_NAME = 'KissKH';

const MAIN_URL = 'https://kisskh.id';
const TIMEOUT = 10000;

// Google Apps Script key helpers used by the Kotlin source.
const KISSKH_API =
  'https://script.google.com/macros/s/AKfycbzn8B31PuDxzaMa9_CQ0VGEDasFqfzI5bXvjaIZH4DM8DNq9q6xj1ALvZNz_JT3jF0suA/exec?id=';
const KISSKH_SUB =
  'https://script.google.com/macros/s/AKfycbyq6hTj0ZhlinYC6xbggtgo166tp6XaDKBCGtnYk8uOfYBUFwwxBui0sGXiu_zIFmA/exec?id=';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:144.0) Gecko/20100101 Firefox/144.0';

interface Media {
  episodesCount?: number;
  thumbnail?: string;
  label?: string;
  id?: number;
  title?: string;
}

interface EpisodePayload {
  title?: string;
  eps?: number;
  id?: number;
  epsId?: number;
}

interface Sources {
  Video?: string;
  ThirdParty?: string;
}

interface SubEntry {
  src?: string;
  label?: string;
}

interface Responses {
  data?: Media[];
}

interface EpisodesEntry {
  id?: number;
  number?: number;
  sub?: number;
}

interface MediaDetail {
  description?: string;
  releaseDate?: string;
  status?: string;
  type?: string;
  country?: string;
  episodes?: EpisodesEntry[];
  thumbnail?: string;
  id?: number;
  title?: string;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function slugify(str: string): string {
  return str.replace(/[^a-zA-Z0-9]/g, '-');
}

function getLanguage(label: string): string {
  return label === 'Indonesia' ? 'Indonesian' : label;
}

function tryParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function mediaToResult(media: Media): MediaResult | null {
  if (!media.title || media.id === undefined || media.id === null) return null;
  if (media.label?.includes('RAW')) return null;
  return {
    name: media.title,
    url: `${MAIN_URL}/${media.title}/${media.id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: media.thumbnail?.trim() || undefined,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const section = '&type=0&sub=0&country=0&status=0&order=2';
  const res = await axios.get<string>(`${MAIN_URL}/api/DramaList/List?page=${page}${section}`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const parsed = tryParse<Responses>(typeof res.data === 'string' ? res.data : '');
  if (!parsed?.data) throw new Error(`[${PROVIDER_ID}] invalid list response`);
  return parsed.data.map((m) => mediaToResult(m)).filter((r): r is MediaResult => r !== null);
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<string>(
    `${MAIN_URL}/api/DramaList/Search?q=${encodeURIComponent(query)}&type=0`,
    {
      headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
      timeout: TIMEOUT,
      responseType: 'text',
    }
  );
  const parsed = tryParse<Media[]>(typeof res.data === 'string' ? res.data : '');
  if (!parsed) throw new Error(`[${PROVIDER_ID}] invalid search response`);
  return parsed.map((m) => mediaToResult(m)).filter((r): r is MediaResult => r !== null);
}

async function load(url: string): Promise<LoadResult> {
  const parts = url.split('/').filter((p) => p.length > 0);
  const id = parts[parts.length - 1] ?? '';
  const titleSlug = parts[parts.length - 2] ?? '';
  const res = await axios.get<MediaDetail>(`${MAIN_URL}/api/DramaList/Drama/${id}?isq=false`, {
    headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/Drama/${slugify(titleSlug)}?id=${id}` },
    timeout: TIMEOUT,
  });
  const detail = res.data;
  if (!detail || !detail.title) throw new Error(`[${PROVIDER_ID}] invalid drama response`);
  if (!detail.episodes || detail.episodes.length === 0) {
    throw new Error(`[${PROVIDER_ID}] no episodes for ${url}`);
  }

  const payloads: EpisodePayload[] = detail.episodes.map((eps) => ({
    title: detail.title,
    eps: eps.number !== undefined ? Math.trunc(eps.number) : undefined,
    id: detail.id,
    epsId: eps.id,
  }));
  const episodes: Episode[] = payloads.map((p, index) => {
    const display = p.eps !== undefined ? String(p.eps) : String(index + 1);
    const data = JSON.stringify(p);
    return {
      season: 1,
      episode: p.eps ?? index + 1,
      name: `Episode ${display}`,
      url: data,
      data,
    };
  });

  const isMovie = detail.type === 'Movie' || episodes.length === 1;
  const year = detail.releaseDate?.split('-')[0]
    ? parseInt(detail.releaseDate.split('-')[0] as string, 10)
    : undefined;
  return {
    url,
    title: detail.title,
    description: detail.description ?? undefined,
    poster: detail.thumbnail?.trim() || undefined,
    year: year !== undefined && !Number.isNaN(year) ? year : undefined,
    data: isMovie ? (episodes[0]?.data ?? '') : JSON.stringify(payloads),
    type: isMovie ? 'Movie' : 'TvSeries',
    episodes: isMovie ? episodes : [...episodes].reverse(),
  };
}

function selectPayload(data: string, episode?: number): EpisodePayload | null {
  const parsed = tryParse<EpisodePayload | EpisodePayload[]>(data);
  if (!parsed) return null;
  if (Array.isArray(parsed)) {
    return parsed.find((p) => p.eps === episode) ?? parsed[0] ?? null;
  }
  return parsed;
}

async function fetchKey(base: string, epsId: number): Promise<string> {
  const res = await axios.get<string>(`${base}${epsId}&version=2.8.10`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const text = typeof res.data === 'string' ? res.data : String(res.data ?? '');
  try {
    const obj = JSON.parse(text) as { key?: string };
    if (obj?.key) return obj.key;
  } catch {
    // fall through to regex/trim
  }
  return /"key"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? text.trim();
}

function directStream(url: string, referer: string, quality: string, hls: boolean): StreamResult {
  return {
    url,
    quality,
    type: hls ? 'hls' : 'mp4',
    headers: { 'User-Agent': UA, Referer: referer, Origin: MAIN_URL },
    subtitles: [],
    provider: PROVIDER_ID,
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  void season;
  const payload = selectPayload(data, episode);
  if (!payload || payload.epsId === undefined) return [];

  const kkey = await fetchKey(KISSKH_API, payload.epsId);
  const videoApiUrl = `${MAIN_URL}/api/DramaList/Episode/${payload.epsId}.png?err=false&ts=&time=&kkey=${encodeURIComponent(kkey)}`;
  const videoReferer = `${MAIN_URL}/Drama/${slugify(payload.title ?? '')}/Episode-${payload.eps}?id=${payload.id}&ep=${payload.epsId}&page=0&pageSize=100`;
  const videoRes = await axios.get<Sources>(videoApiUrl, {
    headers: { 'User-Agent': UA, Referer: videoReferer },
    timeout: TIMEOUT,
  });
  const source = videoRes.data;

  const streams: StreamResult[] = [];
  for (const link of [source.Video, source.ThirdParty]) {
    if (!link) continue;
    try {
      if (link.includes('.m3u8')) {
        streams.push(directStream(resolveUrl(link, MAIN_URL), `${MAIN_URL}/`, 'Auto', true));
      } else if (link.includes('mp4')) {
        streams.push(directStream(resolveUrl(link, MAIN_URL), MAIN_URL, '720p', false));
      } else {
        const target = link.split('=http')[0] ?? link;
        const extracted = await extractStream(target, `${MAIN_URL}/`);
        for (const stream of extracted) {
          streams.push({ ...stream, provider: PROVIDER_ID });
        }
      }
    } catch {
      console.warn(`[KissKH] unsupported host, skipping: ${link}`);
    }
  }

  const subtitles: Subtitle[] = [];
  try {
    const kkey1 = await fetchKey(KISSKH_SUB, payload.epsId);
    const subRes = await axios.get<string>(
      `${MAIN_URL}/api/Sub/${payload.epsId}?kkey=${encodeURIComponent(kkey1)}`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT, responseType: 'text' }
    );
    const subs = tryParse<SubEntry[]>(typeof subRes.data === 'string' ? subRes.data : '');
    for (const sub of subs ?? []) {
      if (!sub.src || !sub.label) continue;
      subtitles.push({
        url: sub.src,
        lang: getLanguage(sub.label),
        label: sub.label,
        source: PROVIDER_NAME,
      });
    }
  } catch {
    console.warn(`[KissKH] failed to fetch subtitles for eps ${payload.epsId}`);
  }
  for (const stream of streams) {
    stream.subtitles.push(...subtitles);
  }
  return streams;
}

export const kissKHScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries', 'AsianDrama'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
