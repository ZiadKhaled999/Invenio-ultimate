// Port of kotlin-source/Multi/Streamed.kt
// (class Streamed, display name "Streamed").
//
// Faithfully ported: mainPage sections (17 /api/matches/* listings),
// getMainPage (matches JSON -> live results, empty-source entries dropped),
// search (/api/matches/all with id/title dedupe, startsWith-first ranking and
// Turkish-normalized filtering), load (match lookup by source/match id with
// the Kotlin countdown description), loadLinks (per-source
// /api/stream/<source>/<id> fan-out, viewers>0 sorted first, embed-URL
// dedupe, empty/error fallback to https://embed.st/embed/<type>/<id>/1).
//
// Port-arounds:
// - Kotlin loadExtractor(embedUrl, ...) => TS extractStream(embedUrl,
//   referer); direct .m3u8 embed URLs resolve inline as hls StreamResults,
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin amap()/coroutine fan-out => TS sequential for-loop with
//   try/catch.
// - vpnStatus = MightBeNeeded has no TS equivalent; noted here — viewers in
//   some regions may need a VPN for the API or the embeds to respond.
// - TS ProviderScraper.getMainPage(page?) takes no section argument, so only
//   the default "Live Popular" section is fetched (Kotlin has 17 sections).
// - Stream.viewers is defensively read as number|string (Kotlin does the same
//   runtime check even though the model declares Int).
// - The Turkish countdown description strings are kept verbatim.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Streamed';
const PROVIDER_NAME = 'Streamed';

const MAIN_URL = 'https://streamed.pk';
const TIMEOUT = 10000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:141.0) Gecko/20100101 Firefox/141.0';
const HEADERS = { 'User-Agent': UA };

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

interface StreamedSource {
  id?: string | null;
  source?: string | null;
}

interface StreamedMatch {
  id?: string | null;
  title?: string | null;
  category?: string | null;
  date?: number | null;
  popular?: boolean | null;
  sources?: StreamedSource[] | null;
  poster?: string | null;
}

interface StreamedStream {
  id?: string | null;
  streamNo?: number | null;
  language?: string | null;
  embedUrl?: string | null;
  source?: string | null;
  hd?: boolean | null;
  viewers?: number | string | null;
}

const SECTIONS: Array<[string, string]> = [
  [`${MAIN_URL}/api/matches/live/popular`, 'Live Popular'],
  [`${MAIN_URL}/api/matches/live`, 'Live'],
  [`${MAIN_URL}/api/matches/all-today/popular`, "Today's Popular Matches"],
  [`${MAIN_URL}/api/matches/football/popular`, 'Football'],
  [`${MAIN_URL}/api/matches/fight/popular`, 'Fight'],
  [`${MAIN_URL}/api/matches/american-football/popular`, 'American Football'],
  [`${MAIN_URL}/api/matches/basketball/popular`, 'Basketball'],
  [`${MAIN_URL}/api/matches/tennis/popular`, 'Tennis'],
  [`${MAIN_URL}/api/matches/hockey/popular`, 'Hockey'],
  [`${MAIN_URL}/api/matches/baseball/popular`, 'Baseball'],
  [`${MAIN_URL}/api/matches/darts/popular`, 'Darts'],
  [`${MAIN_URL}/api/matches/motor-sports/popular`, 'Motor Sports'],
  [`${MAIN_URL}/api/matches/golf/popular`, 'Golf'],
  [`${MAIN_URL}/api/matches/billiards/popular`, 'Billiards'],
  [`${MAIN_URL}/api/matches/afl/popular`, 'AFL'],
  [`${MAIN_URL}/api/matches/cricket/popular`, 'Cricket'],
  [`${MAIN_URL}/api/matches/other/popular`, 'Other'],
];

function parseMatches(text: string): StreamedMatch[] {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as StreamedMatch[]) : [];
  } catch {
    return [];
  }
}

function posterFor(match: StreamedMatch): string | undefined {
  const poster = match.poster ?? '';
  if (!poster) return undefined;
  if (poster.includes('api')) return resolveUrl(poster, MAIN_URL);
  return `${MAIN_URL}/api/images/badge/${match.id}.webp`;
}

function matchToResult(match: StreamedMatch): MediaResult | null {
  const title = match.title;
  if (!title) return null;
  const firstSourceId = match.sources?.[0]?.id ?? match.id;
  if (!firstSourceId) return null;
  return {
    name: title,
    url: `${MAIN_URL}/watch/${firstSourceId}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: posterFor(match),
  };
}

async function fetchMatches(url: string): Promise<StreamedMatch[]> {
  const res = await axios.get<string>(url, {
    headers: HEADERS,
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const text = typeof res.data === 'string' ? res.data : String(res.data ?? '[]');
  return parseMatches(text);
}

// Default section only: TS getMainPage takes no section argument.
async function getMainPage(): Promise<MediaResult[]> {
  const matches = await fetchMatches(SECTIONS[0][0]);
  const results: MediaResult[] = [];
  for (const match of matches) {
    if (!match.sources || match.sources.length === 0) continue;
    const item = matchToResult(match);
    if (item) results.push(item);
  }
  return results;
}

function normalizeTurkish(s: string): string {
  let res = s.toLowerCase();
  const map: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
  };
  for (const [k, v] of Object.entries(map)) res = res.split(k).join(v);
  res = res.normalize('NFD').replace(/[\u0300-\u036f]+/g, '');
  return res.replace(/[^a-z0-9 ]/g, '').trim();
}

async function search(query: string): Promise<MediaResult[]> {
  const matches = await fetchMatches(`${MAIN_URL}/api/matches/all`);
  if (matches.length === 0) return [];
  const seen = new Map<string, StreamedMatch>();
  for (const m of matches) {
    const key = m.id ?? m.title ?? `${Math.random()}`;
    if (!seen.has(key)) seen.set(key, m);
  }
  const unique = [...seen.values()];
  const q = query.toLowerCase().trim();
  const normalizedQuery = normalizeTurkish(q);
  const rank = (m: StreamedMatch): number => {
    const t = (m.title ?? '').toLowerCase();
    if (t.startsWith(q)) return 2;
    if (t.includes(q)) return 1;
    return 0;
  };
  unique.sort((a, b) => rank(b) - rank(a) || (a.title ?? '').localeCompare(b.title ?? ''));
  const filtered = unique.filter((m) => {
    const titleNorm = normalizeTurkish(m.title ?? '');
    const sourceMatch =
      m.sources?.some((src) => normalizeTurkish(src.id ?? '').includes(normalizedQuery)) ?? false;
    return titleNorm.includes(normalizedQuery) || sourceMatch;
  });
  const results: MediaResult[] = [];
  for (const m of filtered) {
    const item = matchToResult(m);
    if (item) results.push(item);
  }
  return results;
}

function countdownDescription(date: number | null | undefined): string {
  if (date === null || date === undefined) return 'Maç zamanı bilgisi bulunamadı';
  const currentTime = Date.now();
  const matchTime = date > 1000000000000 ? date : date * 1000;
  if (matchTime > currentTime) {
    const remainingMinutes = Math.floor((matchTime - currentTime) / (1000 * 60));
    const hours = Math.floor(remainingMinutes / 60);
    const minutes = remainingMinutes % 60;
    if (hours > 24) {
      const days = Math.floor(hours / 24);
      return `Maça kalan süre: ${days} gün ${hours % 24} saat`;
    }
    if (hours > 0) return `Maça kalan süre: ${hours} saat ${minutes} dakika`;
    if (minutes > 0) return `Maça kalan süre: ${minutes} dakika`;
    return 'Maç yakında başlayacak';
  }
  return 'Maç şu anda canlı veya tamamlandı - Bağlantı bulunamazsa basılıp tutup bağlantıları yenilemeyi deneyebilirsiniz.';
}

async function load(url: string): Promise<LoadResult> {
  const sourceId = url.substring(url.lastIndexOf('/') + 1);
  const matches = await fetchMatches(`${MAIN_URL}/api/matches/all`);
  const match =
    matches.find((m) => m.sources?.some((s) => s.id === sourceId) === true || m.id === sourceId) ?? null;
  if (!match) throw new Error(`[${PROVIDER_ID}] no match found for ${url}`);
  const title = match.title ?? 'Bilinmeyen Başlık';
  const sourcesCount = match.sources?.length ?? 0;
  const description =
    sourcesCount > 1
      ? `${countdownDescription(match.date)}\n\nMevcut kaynak sayısı: ${sourcesCount}`
      : countdownDescription(match.date);
  return {
    url,
    title,
    description,
    poster: posterFor(match),
    data: url,
    type: 'Live',
  };
}

function viewersOf(s: StreamedStream): number {
  const v = s.viewers;
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return parseInt(v, 10) || 0;
  return 0;
}

function isDirectStreamUrl(url: string): boolean {
  return /\.(m3u8|mp4)(\?|#|$)/i.test(url);
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const sourceId = data.substring(data.lastIndexOf('/') + 1);
  const matches = await fetchMatches(`${MAIN_URL}/api/matches/all`);
  const match =
    matches.find((m) => m.sources?.some((s) => s.id === sourceId) === true || m.id === sourceId) ?? null;
  if (!match) return [];

  const allStreams: Array<{ stream: StreamedStream; sourceType: string }> = [];
  for (const source of match.sources ?? []) {
    const sType = source.source;
    const sId = source.id;
    if (!sType || !sId) continue;
    try {
      const res = await axios.get<string>(`${MAIN_URL}/api/stream/${sType}/${sId}`, {
        headers: HEADERS,
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const text = typeof res.data === 'string' ? res.data : String(res.data ?? '[]');
      let streams: StreamedStream[] = [];
      try {
        const parsed: unknown = JSON.parse(text);
        if (Array.isArray(parsed)) streams = parsed as StreamedStream[];
      } catch {
        streams = [];
      }
      if (streams.length > 0) {
        for (const s of streams) allStreams.push({ stream: s, sourceType: sType });
      } else {
        allStreams.push({
          stream: {
            id: sId,
            streamNo: 1,
            language: 'English',
            embedUrl: `https://embed.st/embed/${sType}/${sId}/1`,
            source: sType,
            hd: true,
            viewers: 0,
          },
          sourceType: sType,
        });
      }
    } catch {
      allStreams.push({
        stream: {
          id: sId,
          streamNo: 1,
          language: 'English',
          embedUrl: `https://embed.st/embed/${sType}/${sId}/1`,
          source: sType,
          hd: true,
          viewers: 0,
        },
        sourceType: sType,
      });
    }
  }

  const positive = allStreams
    .filter((e) => viewersOf(e.stream) > 0)
    .sort((a, b) => viewersOf(b.stream) - viewersOf(a.stream));
  const zero = allStreams.filter((e) => viewersOf(e.stream) <= 0);
  const ordered = [...positive, ...zero];

  const seen = new Set<string>();
  const streams: StreamResult[] = [];
  for (const { stream } of ordered) {
    const embedUrl = stream.embedUrl ?? '';
    if (!embedUrl || seen.has(embedUrl)) continue;
    seen.add(embedUrl);
    if (isDirectStreamUrl(embedUrl)) {
      const isHls = /\.m3u8(\?|#|$)/i.test(embedUrl);
      streams.push({
        url: embedUrl,
        quality: isHls ? 'Auto' : stream.hd === true ? 'HD' : 'SD',
        type: isHls ? 'hls' : 'mp4',
        headers: { ...HEADERS, Referer: `${MAIN_URL}/` },
        subtitles: [],
        provider: PROVIDER_ID,
      });
      continue;
    }
    try {
      const extracted = await extractStream(embedUrl, `${MAIN_URL}/`);
      for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${embedUrl}`);
    }
  }
  return streams;
}

export const streamedScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
