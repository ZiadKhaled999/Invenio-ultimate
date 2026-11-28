// Port of kotlin-source/Arabic/yacin.kt
// (class YacineTVProvider, display name "Yacine TV").
//
// Faithfully ported: Firebase-installation token + RemoteConfig dynamic
// API URL, XOR-decrypted (baseKey + `t` header) JSON API, getMainPage
// (categories -> channels), search (name filter), load (LinkData JSON),
// loadLinks (channel streams with header passthrough + elahmad fix).
//
// Port-arounds:
// - Kotlin OkHttp + coroutines => axios + sequential for-loops.
// - Firebase flow (generateFid/token/remote-config) kept: Node crypto
//   replaces SecureRandom, Buffer replaces android.util.Base64.
// - TvType.Live-only provider; load() returns type 'Live'.

import axios from 'axios';
import { randomBytes } from 'node:crypto';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'YacineTVProvider';
const PROVIDER_NAME = 'Yacine TV';

const MAIN_URL = 'https://def11.ycnapi.com/api';
const FALLBACK_URL = 'https://deft.yacinelive.com/api';
const TIMEOUT = 15000;

const FB_PROJECT_ID = 'ycntv-7a08e';
const FB_PROJECT_NUMBER = '692330584196';
const FB_APP_ID = '1:692330584196:android:68ea9f0c920aa17904cad1';
const FB_API_KEY = 'AIzaSyDRKL14PPiXzk7qNUNLgV2IsjasxNpWLeU';
const FB_PKG = 'ver3.ycntivi.off';
const FB_CERT = 'E404353443FB03A54702D53E2C7563D791D92559';
const BASE_KEY = 'c!xZj+N9&G@Ev@vw';
const DALVIK_UA = 'Dalvik/2.1.0 (Linux; U; Android 16; RMX5061 Build/BP2A.250605.015)';

interface YacineData {
  id?: string;
  name?: string;
  logo?: string;
  url?: string;
  headers?: Record<string, unknown>;
}

interface LinkData {
  id: string;
  name: string;
  poster?: string;
}

let cachedUrl: string = MAIN_URL;
let cachedEtag: string | null = null;
let cachedFid: string | null = null;
let cachedToken: string | null = null;

/** Test hook: reset module-level caches between unit tests. */
export function __resetYacinForTests(): void {
  cachedUrl = MAIN_URL;
  cachedEtag = null;
  cachedFid = null;
  cachedToken = null;
}

function generateFid(): string {
  const bytes = randomBytes(17);
  bytes[0] = (bytes[0]! & 0x0f) | 0x70;
  return bytes
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
    .slice(0, 22);
}

async function getFirebaseToken(fid: string): Promise<string> {
  const res = await axios.post<{ authToken?: { token?: string } }>(
    `https://firebaseinstallations.googleapis.com/v1/projects/${FB_PROJECT_ID}/installations`,
    { fid, appId: FB_APP_ID, authVersion: 'FIS_v2', sdkVersion: 'a:18.0.0' },
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Android-Package': FB_PKG,
        'X-Android-Cert': FB_CERT,
        'x-goog-api-key': FB_API_KEY,
        'x-firebase-client':
          'H4sIAAAAAAAA_6tWykhNLCpJSk0sKVayio7VUSpLLSrOzM9TslIyUqoFAFyivEQfAAAA',
        'User-Agent': DALVIK_UA,
      },
      timeout: TIMEOUT,
    },
  );
  const token = res.data?.authToken?.token;
  if (!token) throw new Error(`[${PROVIDER_ID}] empty firebase token`);
  return token;
}

function utcNow(): string {
  const d = new Date();
  const pad = (n: number, l = 2): string => String(n).padStart(l, '0');
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}Z`
  );
}

async function syncDynamicApiUrl(): Promise<string> {
  if (!cachedFid) cachedFid = generateFid();
  if (!cachedToken) cachedToken = await getFirebaseToken(cachedFid);
  try {
    const res = await axios.post<{ state?: string; entries?: Record<string, string> }>(
      `https://firebaseremoteconfig.googleapis.com/v1/projects/${FB_PROJECT_NUMBER}/namespaces/firebase:fetch`,
      {
        appVersion: '3.1',
        firstOpenTime: utcNow(),
        timeZone: 'Asia/Baghdad',
        appInstanceIdToken: cachedToken,
        languageCode: 'ar-IQ',
        appBuild: '4',
        appInstanceId: cachedFid,
        countryCode: 'IQ',
        analyticsUserProperties: {},
        appId: FB_APP_ID,
        platformVersion: '36',
        sdkVersion: '22.0.0',
        packageName: FB_PKG,
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': FB_API_KEY,
          'X-Android-Package': FB_PKG,
          'X-Android-Cert': FB_CERT,
          'X-Goog-Firebase-Installations-Auth': cachedToken,
          'X-Firebase-RC-Fetch-Type': 'BASE/1',
          ...(cachedEtag ? { 'If-None-Match': cachedEtag } : {}),
          'User-Agent': DALVIK_UA,
        },
        timeout: TIMEOUT,
        validateStatus: (s) => s < 500,
      },
    );
    const etag = (res.headers as Record<string, string>)['etag'];
    if (etag) cachedEtag = etag;
    const body = res.data;
    if (body?.state === 'UPDATE' && body.entries?.['defaults']) {
      cachedUrl = `https://${body.entries['defaults']}/api`;
    }
  } catch {
    // Keep the cached URL on failure.
  }
  return cachedUrl;
}

function decrypt(encryptedText: string, tHeader: string): string {
  try {
    const fullKey = Buffer.from(BASE_KEY + tHeader, 'utf-8');
    const decoded = Buffer.from(encryptedText.trim(), 'base64');
    const out = Buffer.alloc(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      out[i] = decoded[i]! ^ fullKey[i % fullKey.length]!;
    }
    return out.toString('utf-8');
  } catch {
    return '';
  }
}

async function fetchYacine(path: string): Promise<YacineData[]> {
  const dynamicUrl = await syncDynamicApiUrl().catch(() => cachedUrl);
  const endpoints = [dynamicUrl, FALLBACK_URL];
  for (const base of endpoints) {
    const fullUrl = `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
    try {
      const res = await axios.get<string>(fullUrl, {
        headers: { 'User-Agent': 'okhttp/4.12.0', Accept: 'application/json' },
        timeout: TIMEOUT,
        responseType: 'text',
      });
      const t = (res.headers as Record<string, string>)['t'] ?? '';
      const body = typeof res.data === 'string' ? res.data : String(res.data ?? '');
      const json = decrypt(body, t);
      if (!json) continue;
      const parsed = JSON.parse(json) as { data?: YacineData[] };
      if (Array.isArray(parsed.data)) return parsed.data;
    } catch {
      // Try the next endpoint.
    }
  }
  return [];
}

function chanToResult(chan: YacineData): MediaResult | null {
  if (!chan.id || !chan.name) return null;
  const data: LinkData = { id: chan.id, name: chan.name, poster: chan.logo };
  return {
    name: chan.name,
    url: JSON.stringify(data),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: chan.logo || undefined,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const cats = await fetchYacine('categories');
  const results: MediaResult[] = [];
  for (const cat of cats) {
    if (!cat.id) continue;
    const channels = await fetchYacine(`categories/${cat.id}/channels`);
    for (const chan of channels) {
      const r = chanToResult(chan);
      if (r) results.push(r);
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const q = query.toLowerCase();
  const cats = await fetchYacine('categories');
  const results: MediaResult[] = [];
  for (const cat of cats) {
    if (!cat.id) continue;
    const channels = await fetchYacine(`categories/${cat.id}/channels`);
    for (const chan of channels) {
      if (!chan.name?.toLowerCase().includes(q)) continue;
      const r = chanToResult(chan);
      if (r) results.push(r);
    }
  }
  return results;
}

async function load(url: string): Promise<LoadResult> {
  let link: LinkData;
  try {
    link = JSON.parse(url) as LinkData;
  } catch {
    throw new Error(`[${PROVIDER_ID}] invalid LinkData JSON`);
  }
  if (!link.id || !link.name) throw new Error(`[${PROVIDER_ID}] invalid LinkData`);
  return {
    url,
    title: link.name,
    description: `شاهد بث مباشر لقناة ${link.name}`,
    poster: link.poster || undefined,
    data: url,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let link: LinkData;
  try {
    link = JSON.parse(data) as LinkData;
  } catch {
    return [];
  }
  const streams = await fetchYacine(`channel/${link.id}`);
  const out: StreamResult[] = [];
  for (const s of streams) {
    const finalUrl = (s.url ?? '').replace('www.elahmad.coo', 'www.elahmad.com');
    if (!finalUrl) continue;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(s.headers ?? {})) {
      if (typeof v === 'string') headers[k] = v;
    }
    if (!headers['User-Agent']) headers['User-Agent'] = 'okhttp/4.12.0';
    if (headers['Referer']) headers['Referer'] = headers['Referer'];
    out.push({
      url: finalUrl,
      quality: 'Unknown',
      type: finalUrl.includes('.m3u8') ? 'hls' : 'mp4',
      headers,
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return out;
}

export const yacinScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
