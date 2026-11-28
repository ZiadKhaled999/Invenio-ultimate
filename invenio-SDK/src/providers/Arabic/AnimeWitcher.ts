// Port of kotlin-source/Arabic/animewitcher.kt
// (class AnimeWitcherProvider, display name "AnimeWitcher").
//
// Faithfully ported: Algolia recent/series search indexes (with
// Firestore constants refresh on failure), load (series detail hit +
// Firestore episodes_summery grid), loadLinks (servers2/all_servers
// with servers fallback, per-name resolver switch, PD-first + quality
// sort, KF direct vs loadExtractor routing).
//
// Port-arounds:
// - Algolia/Firebase client keys are public app keys (same precedent
//   as Yacin Batch B); embedded, no secrets manager.
// - MF/ST/MG/BU pass-through, AR/WC redirect-chase via axios
//   maxRedirects/responseUrl; VT two-step scrape kept.
// - Kotlin amap() fan-out => TS sequential for-loop with try/catch.
// - Rating/dubbed/details-state kept only as Completed/Ongoing
//   inference is dropped (LoadResult has no status field); year kept.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'AnimeWitcher';
const PROVIDER_NAME = 'AnimeWitcher';

const MAIN_URL = 'https://animewitcher.com';
const TIMEOUT = 15000;

const FIREBASE_API_KEY = 'AIzaSyAcbWRwfFNnCpoydDXlEALWnM_TYVcJOMU';
const FIREBASE_PROJECT = 'animewitcher-1c66d';
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents`;

let algoliaAppId = 'D8LH9I7ZL7';
let algoliaApiKey = 'b56c01ef52540ef334bcdbaa00ded9e4';
const wordCache = new Map<string, Record<string, string>>();

/** Test hook: reset Algolia keys + word cache between unit tests. */
export function __resetWitcherForTests(): void {
  algoliaAppId = 'D8LH9I7ZL7';
  algoliaApiKey = 'b56c01ef52540ef334bcdbaa00ded9e4';
  wordCache.clear();
}

function algoliaHeaders(): Record<string, string> {
  return {
    'X-Algolia-Application-Id': algoliaAppId,
    'X-Algolia-API-Key': algoliaApiKey,
    'User-Agent': 'Algolia for Android (3.27.0); Android (16)',
    'Content-Type': 'application/json',
  };
}

interface AlgoliaHit {
  objectID?: string;
  name?: string;
  poster_uri?: string;
  anime_id?: string;
  episode_id?: string;
  episode_name?: string;
}

async function refreshAlgoliaKeys(): Promise<void> {
  try {
    const res = await axios.get<{ fields?: Record<string, { mapValue?: { fields?: Record<string, { stringValue?: string }> } }> }>(
      `${FIRESTORE}/Settings/constants?key=${FIREBASE_API_KEY}`,
      { timeout: TIMEOUT },
    );
    const fields = res.data?.fields ?? {};
    const search = fields['search_settings']?.mapValue?.fields ?? {};
    const appId =
      search['app_id_v3']?.stringValue || search['app_id']?.stringValue || search['app_id_v2']?.stringValue;
    const apiKey = search['api_key']?.stringValue;
    if (appId) algoliaAppId = appId;
    if (apiKey) algoliaApiKey = apiKey;
  } catch {
    // Keep existing keys.
  }
}

async function algoliaQuery(index: string, params: string, retries = 1): Promise<AlgoliaHit[]> {
  const url = `https://${algoliaAppId}-dsn.algolia.net/1/indexes/${index}/query`;
  try {
    const res = await axios.post<{ hits?: AlgoliaHit[] }>(
      url,
      { params },
      { headers: algoliaHeaders(), timeout: TIMEOUT, validateStatus: () => true },
    );
    if (res.status !== 200 && retries > 0) {
      await refreshAlgoliaKeys();
      return algoliaQuery(index, params, retries - 1);
    }
    return res.data?.hits ?? [];
  } catch {
    return [];
  }
}

function hitToResult(hit: AlgoliaHit): MediaResult | null {
  const animeId = hit.anime_id ?? hit.objectID;
  if (!animeId || !hit.name) return null;
  const payload = encodeURIComponent(JSON.stringify(hit));
  return {
    name: hit.name,
    url: `${MAIN_URL}/watch/${encodeURIComponent(animeId)}?data=${payload}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: hit.poster_uri || undefined,
  };
}

const RECENT_ATTRS =
  'attributesToRetrieve=["name","date","doc_ref","episode_id","anime_id","episode_name","title","poster_uri","poster_url_aniList","type","tags","thumb_uri","comments_closed","filler","note"]';

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const hits = await algoliaQuery('recent', `${RECENT_ATTRS}&hitsPerPage=30&page=${page - 1}&query=`);
  return hits.map(hitToResult).filter((r): r is MediaResult => r !== null);
}

const SERIES_ATTRS =
  'attributesToRetrieve=["objectID","name","poster_uri","type","details","tags","story","english_title","poster","rating","dubbed","path"]';

async function search(query: string): Promise<MediaResult[]> {
  const hits = await algoliaQuery(
    'series',
    `${SERIES_ATTRS}&hitsPerPage=50&page=0&query=${encodeURIComponent(query)}`,
  );
  return hits.map(hitToResult).filter((r): r is MediaResult => r !== null);
}

interface FsValue {
  stringValue?: string;
  integerValue?: string;
  booleanValue?: boolean;
  mapValue?: { fields?: Record<string, FsValue> };
  arrayValue?: { values?: FsValue[] };
}

async function fsGet(path: string): Promise<Record<string, FsValue>> {
  const res = await axios.get<{ fields?: Record<string, FsValue> }>(
    `${FIRESTORE}/${path}?key=${FIREBASE_API_KEY}`,
    { timeout: TIMEOUT },
  );
  return res.data?.fields ?? {};
}

function strVal(v: FsValue | undefined): string {
  return v?.stringValue ?? '';
}

function numVal(v: FsValue | undefined, fallback: number): number {
  if (v?.integerValue !== undefined) return parseInt(v.integerValue, 10) || fallback;
  const n = parseInt(v?.stringValue ?? '', 10);
  return Number.isNaN(n) ? fallback : n;
}

async function load(url: string): Promise<LoadResult> {
  const afterSlash = url.split('/').filter(Boolean).pop() ?? '';
  const animeId = decodeURIComponent(afterSlash.split('?')[0] ?? '');
  if (!animeId) throw new Error(`[${PROVIDER_ID}] missing anime id in ${url}`);

  let name = '';
  let poster: string | undefined;
  let description: string | undefined;
  let year: number | undefined;
  try {
    const hits = await algoliaQuery('series', `filters=objectID:"${animeId.replace(/"/g, '\\"')}"`);
    const hit = hits[0] as (AlgoliaHit & { story?: string; poster?: { medium?: string }; details?: { year?: string } }) | undefined;
    if (hit) {
      name = hit.name ?? '';
      poster = hit.poster_uri || hit.poster?.medium || undefined;
      description = hit.story || undefined;
      year = parseInt(hit.details?.year ?? '', 10) || undefined;
    }
  } catch {
    // Fall through to ?data= fallback.
  }
  if (!name) {
    try {
      const embedded = JSON.parse(decodeURIComponent(url.split('?data=')[1] ?? '')) as AlgoliaHit;
      name = embedded.name ?? animeId;
      poster = poster ?? embedded.poster_uri ?? undefined;
    } catch {
      name = animeId;
    }
  }

  const cleanPath = animeId;
  const summary = await fsGet(
    `anime_list/${encodeURIComponent(cleanPath)}/episodes_summery/summery`,
  );
  const values = summary['episodes']?.arrayValue?.values ?? [];
  const episodes = values
    .map((v, i) => {
      const f = v.mapValue?.fields ?? {};
      const docId = strVal(f['doc_id']) || String(i + 1);
      const arTitle = f['title_translated']?.mapValue?.fields?.['ar']?.stringValue;
      const epName = strVal(f['name']) || arTitle || `الحلقة ${docId}`;
      return {
        season: 1,
        episode: numVal(f['number'], i + 1),
        name: epName,
        url: `${cleanPath}|${docId}`,
        data: `${cleanPath}|${docId}`,
        poster: strVal(f['thumb_uri']) || undefined,
      };
    })
    .sort((a, b) => a.episode - b.episode);

  return {
    url, title: name, description, poster, year, data: url, type: 'TvSeries',
    episodes: episodes.map(({ poster: _p, ...rest }) => rest),
  };
}

interface ServerModel {
  name: string;
  quality: string;
  link: string;
  originalLink: string;
  openBrowser: boolean;
}

function qualityRank(q: string): number {
  const m = /(\d{3,4})/.exec(q);
  return m?.[1] ? parseInt(m[1], 10) : 0;
}

async function fetchServers(cleanPath: string, episodeId: string): Promise<ServerModel[]> {
  const paths = [
    `anime_list/${encodeURIComponent(cleanPath)}/episodes/${encodeURIComponent(episodeId)}/servers2/all_servers`,
    `anime_list/${encodeURIComponent(cleanPath)}/episodes/${encodeURIComponent(episodeId)}/servers`,
  ];
  for (const path of paths) {
    try {
      const fields = await fsGet(path);
      const values = fields['servers']?.arrayValue?.values ?? [];
      const servers: ServerModel[] = [];
      for (const v of values) {
        const f = v.mapValue?.fields ?? {};
        servers.push({
          name: strVal(f['name']),
          quality: strVal(f['quality']),
          link: strVal(f['link']),
          originalLink: strVal(f['original_link']),
          openBrowser: f['open_browser']?.booleanValue ?? false,
        });
      }
      if (servers.length > 0) return servers;
      if (path.endsWith('/servers')) {
        try {
          const res = await axios.get<{ documents?: Array<{ fields?: Record<string, FsValue> }> }>(
            `${FIRESTORE}/${path}?key=${FIREBASE_API_KEY}`,
            { timeout: TIMEOUT },
          );
          for (const doc of res.data?.documents ?? []) {
            const f = doc.fields ?? {};
            const visible = f['visible']?.booleanValue;
            if (visible === false) continue;
            servers.push({
              name: strVal(f['name']),
              quality: strVal(f['quality']),
              link: strVal(f['link']),
              originalLink: strVal(f['original_link']),
              openBrowser: false,
            });
          }
          if (servers.length > 0) return servers;
        } catch {
          // Fall through.
        }
      }
    } catch {
      // Try the next path.
    }
  }
  return [];
}

async function serverWords(name: string): Promise<Record<string, string>> {
  const cached = wordCache.get(name.toUpperCase());
  if (cached) return cached;
  const words: Record<string, string> = {};
  try {
    const fields = await fsGet(`Settings/servers/servers/${encodeURIComponent(name)}`);
    for (const [k, v] of Object.entries(fields)) {
      if (v.stringValue) words[k] = v.stringValue;
    }
  } catch {
    // Best-effort.
  }
  wordCache.set(name.toUpperCase(), words);
  return words;
}

async function fetchText(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': 'Mozilla/5.0', ...(referer ? { Referer: referer } : {}) },
    timeout: TIMEOUT,
    responseType: 'text',
    maxRedirects: 5,
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

function between(text: string, a: string, b: string): string {
  const start = text.indexOf(a);
  if (start === -1) return '';
  const end = text.indexOf(b, start + a.length);
  if (end === -1) return '';
  return text.slice(start + a.length, end);
}

async function resolveServer(s: ServerModel): Promise<string | null> {
  const name = s.name.toUpperCase();
  const words = await serverWords(s.name);
  const w = (k: string): string => words[k] ?? '';
  switch (name) {
    case 'MF':
    case 'ST':
    case 'MG':
    case 'BU':
      return s.link || null;
    case 'QI':
      return s.originalLink || s.link || null;
    case 'KF': {
      if (!s.link) return null;
      try {
        const html = await fetchText(s.link);
        const inner = between(html, w('word1'), w('word2'));
        return inner.startsWith('http') ? inner : `https://${inner}`;
      } catch {
        return null;
      }
    }
    case 'PD': {
      if (!s.link) return null;
      try {
        const html = await fetchText(s.link);
        const og = /<meta property="og:video" content="([^"]+)"/.exec(html)?.[1];
        if (og) return og;
        const dl =
          /href="(\/u\/[A-Za-z0-9_-]+)"[^>]*>Download/.exec(html)?.[1] ??
          /(\/u\/[A-Za-z0-9_-]+)/.exec(html)?.[1] ??
          /(https?:\/\/pixeldrain\.com\/u\/[A-Za-z0-9_-]+)/.exec(html)?.[1];
        if (dl) return dl.startsWith('http') ? dl : `https://pixeldrain.com${dl}`;
        return s.link;
      } catch {
        return s.link;
      }
    }
    case 'VT': {
      if (!s.link) return null;
      try {
        const html = await fetchText(s.link);
        const part1 = between(html, w('word1'), w('word2'));
        if (!part1) return null;
        const step2 = await fetchText(`https://vidtube.one${part1}`);
        const part2 = between(step2, w('word3'), w('word4'));
        return part2 ? `https://${part2}` : null;
      } catch {
        return null;
      }
    }
    case 'AR': {
      if (!s.link) return null;
      try {
        const res = await axios.get(s.link, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          timeout: TIMEOUT,
          maxRedirects: 5,
        });
        const finalUrl =
          (res.request as { res?: { responseUrl?: string } })?.res?.responseUrl ?? s.link;
        return finalUrl;
      } catch {
        return null;
      }
    }
    case 'WC': {
      if (!s.link) return null;
      try {
        const res = await axios.get(s.link, {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          timeout: TIMEOUT,
          maxRedirects: 0,
          validateStatus: () => true,
        });
        const loc = (res.headers as Record<string, string>)['location'];
        return loc ?? null;
      } catch {
        return null;
      }
    }
    default: {
      if (!s.link || !w('word1') || !w('word2')) return s.link || null;
      try {
        const html = await fetchText(s.link);
        const inner = between(html, w('word1'), w('word2'));
        return inner || s.link;
      } catch {
        return s.link;
      }
    }
  }
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const [cleanPath, episodeId] = data.split('|');
  if (!cleanPath || !episodeId) return [];
  const servers = await fetchServers(cleanPath, episodeId);
  const sorted = [...servers].sort((a, b) => {
    const aPd = a.name.toUpperCase() === 'PD' ? 0 : 1;
    const bPd = b.name.toUpperCase() === 'PD' ? 0 : 1;
    if (aPd !== bPd) return aPd - bPd;
    return qualityRank(b.quality) - qualityRank(a.quality);
  });
  const streams: StreamResult[] = [];
  for (const s of sorted) {
    const finalUrl = await resolveServer(s).catch((): string | null => null);
    if (!finalUrl || finalUrl.startsWith('<')) continue;
    const quality = qualityRank(s.quality) > 0 ? `${qualityRank(s.quality)}p` : 'Unknown';
    const upper = s.name.toUpperCase();
    if (upper === 'KF') {
      streams.push({
        url: finalUrl,
        quality,
        type: finalUrl.includes('.m3u8') ? 'hls' : 'mp4',
        headers: { Referer: 'https://krakenfiles.com/' },
        subtitles: [],
        provider: PROVIDER_ID,
      });
      continue;
    }
    try {
      const extracted = await extractStream(finalUrl, MAIN_URL);
      for (const e of extracted) streams.push({ ...e, provider: PROVIDER_ID });
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping (${s.name}): ${finalUrl}`);
    }
  }
  return streams;
}

export const animeWitcherScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Anime', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
