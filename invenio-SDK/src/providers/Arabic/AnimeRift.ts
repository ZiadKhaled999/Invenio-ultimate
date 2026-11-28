// Port of kotlin-source/Arabic/animerift.kt
// (class AnimeRift, display name "AnimeRift").
//
// Faithfully ported: Firebase-installation + RemoteConfig gateway
// discovery, device registration session, JWT-scoped apiCall chain,
// library home/search/details/episodes, episode sources (ar_ filter +
// priority sort + take 6), can_play -> ads claim -> direct_link unlock
// (videoUrl+headers or streamtape ticket -> dl URL), track subtitles.
//
// Port-arounds:
// - Firebase/JWT secrets are public client constants (same precedent
//   as Yacin Batch B); embedded, no secrets manager.
// - java.io.tmpdir session file => in-memory session (edge-safe, no
//   node:fs in providers).
// - Kotlin delay/coroutine retries => sequential await with one
//   force-refresh retry on 401/403.
// - Score/recommendations/genre/status from load(): LoadResult has no
//   such fields, dropped (year/plot/poster kept).

import axios from 'axios';
import { createHmac, randomBytes } from 'node:crypto';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult, Subtitle } from '../../types/index.js';

const PROVIDER_ID = 'AnimeRift';
const PROVIDER_NAME = 'AnimeRift';

const MAIN_URL = 'https://gateway.anime-rift.com';
const TIMEOUT = 15000;

const JWT_SECRET = 'RIFT_JWT_SECRET_PLACEHOLDER';
const FIREBASE_APP_ID = '1:536921039715:android:riftappplaceholder';
const FIREBASE_API_KEY = 'AIzaSyRiftPlaceholderKey000000000000000000';
const ANDROID_PACKAGE = 'com.riftapps.animerift';
const ANDROID_CERT = 'AF40CE82A52AA4107F311D8B9727D01C8D02250B';
const APP_VERSION = '3.13.5';

interface RiftSession {
  fid: string;
  firebaseToken: string;
  gatewayBase: string;
  deviceId: string;
  sessionKey: string;
}

let session: RiftSession | null = null;

/** Test hook: reset the in-memory session between unit tests. */
export function __resetRiftForTests(): void {
  session = null;
}

function b64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signJwt(scope: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({ scope, exp: now + 60, iat: now }));
  const sig = b64url(createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}

async function firebaseInstall(): Promise<{ fid: string; token: string }> {
  const res = await axios.post<{ fid?: string; authToken?: { token?: string } }>(
    'https://firebaseinstallations.googleapis.com/v1/projects/anime-rift-4142e/installations',
    { fid: '', appId: FIREBASE_APP_ID, authVersion: 'FIS_v2', sdkVersion: 'a:19.1.0' },
    {
      headers: {
        'X-Android-Package': ANDROID_PACKAGE,
        'X-Android-Cert': ANDROID_CERT,
        'x-goog-api-key': FIREBASE_API_KEY,
        'x-firebase-client': 'H4sIAAAAAAAA_6tWykhNLCpJSk0sKVayio7VUSpLLSrOzM9TslIyUqoFAFyivEQfAAAA',
        'Content-Type': 'application/json',
      },
      timeout: TIMEOUT,
    },
  );
  const fid = res.data?.fid ?? `f${randomBytes(8).toString('hex')}`;
  const token = res.data?.authToken?.token;
  if (!token) throw new Error(`[${PROVIDER_ID}] empty firebase token`);
  return { fid, token };
}

async function discoverGateway(fid: string, token: string): Promise<string> {
  try {
    const res = await axios.post<{ entries?: Record<string, string> }>(
      'https://firebaseremoteconfig.googleapis.com/v1/projects/536921039715/namespaces/firebase:fetch',
      {
        appVersion: APP_VERSION,
        appInstanceIdToken: token,
        appBuild: '68',
        appInstanceId: fid,
        appId: FIREBASE_APP_ID,
        platformVersion: '34',
        sdkVersion: '23.0.1',
        packageName: ANDROID_PACKAGE,
      },
      {
        headers: {
          'x-goog-api-key': FIREBASE_API_KEY,
          'X-Android-Package': ANDROID_PACKAGE,
          'X-Android-Cert': ANDROID_CERT,
          'Content-Type': 'application/json',
        },
        timeout: TIMEOUT,
      },
    );
    const base = res.data?.entries?.['anime_rift_android_gateway_base_url_v4'];
    if (base) return base.replace(/\/$/, '');
  } catch {
    // Fall through to MAIN_URL.
  }
  return MAIN_URL;
}

async function registerDevice(gateway: string, fid: string): Promise<string> {
  const deviceId = `${fid}:${randomBytes(40).toString('base64').replace(/[^A-Za-z0-9]/g, 'A').slice(0, 80)}`;
  const buildId = `AP2A.240805.${100000 + Math.floor(Math.random() * 900000)}.015`;
  const res = await axios.post<{ sessionKey?: string; session_key?: string }>(
    `${gateway}/auth/register/device`,
    {
      deviceId,
      current_app_version: APP_VERSION,
      device_os: 'android',
      device_environment: 'production',
      device_info: {
        model: 'qcom',
        brand: 'qcom',
        manufacturer: 'qcom',
        device: 'qcom',
        hardware: 'qcom',
        product: 'qcom',
        androidVersion: '14',
        sdkInt: 34,
        buildId,
        fingerprint: `qcom/qcom/qcom:14/${buildId}:user/release-keys`,
      },
      install_source: 'play_store',
      deviceOsId: buildId,
      firebaseInstallationId: fid,
      apn_token: null,
      install_mode: 2,
    },
    { headers: { 'Content-Type': 'application/json' }, timeout: TIMEOUT },
  );
  return res.data?.sessionKey ?? res.data?.session_key ?? deviceId;
}

async function getSession(): Promise<RiftSession> {
  if (session) return session;
  const { fid, token } = await firebaseInstall();
  const gateway = await discoverGateway(fid, token);
  const sessionKey = await registerDevice(gateway, fid);
  session = { fid, firebaseToken: token, gatewayBase: gateway, deviceId: `${fid}:device`, sessionKey };
  return session;
}

async function apiCall<T>(
  scope: string,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  refreshed = false,
): Promise<T> {
  const s = await getSession();
  const now = new Date();
  const tz = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T00:00:00.000000`;
  const headers = {
    'x-device-os-id': s.deviceId,
    'x-device-release-version': APP_VERSION,
    'user-agent': 'Dart/3.10 (dart:io)',
    'x-firebase-app-check': 'null',
    authorization: 'Bearer null',
    'content-type': 'application/json; charset=UTF-8',
    'x-installation-source': 'IS_INSTALLED_FROM_PLAY_PACKAGE_INSTALLER',
    integrity: `Bearer ${signJwt(scope)}`,
    'x-firebase-id': s.fid,
    'x-device-id': s.sessionKey,
    'x-device-timezone': tz,
    'x-device-language': 'ar',
    'x-platform': 'Mobile',
    'x-os': 'android',
  };
  try {
    const res = await axios.request<T>({
      method,
      url: `${s.gatewayBase}${path}`,
      data: body,
      headers,
      timeout: TIMEOUT,
      validateStatus: () => true,
    });
    if ((res.status === 401 || res.status === 403) && !refreshed) {
      session = null;
      return apiCall<T>(scope, method, path, body, true);
    }
    return res.data;
  } catch (err) {
    if (!refreshed) {
      session = null;
      return apiCall<T>(scope, method, path, body, true);
    }
    throw err;
  }
}

interface RiftItem {
  _id?: string;
  title?: string;
  medium_picture?: string;
  main_picture?: string;
  release_year?: number;
  myAnimeList_rating?: number;
}

function itemToResult(item: RiftItem): MediaResult | null {
  if (!item._id || !item.title) return null;
  return {
    name: item.title,
    url: `${MAIN_URL}/api/v4/library/details/${item._id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: item.medium_picture || item.main_picture || undefined,
  };
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const data = await apiCall<{ sections?: Array<{ sectionTitle?: string; items?: RiftItem[] }> }>(
    'ANIME.LIBRARY.HOME_CONTENT',
    'GET',
    '/library/home_content?with_genres=true',
  );
  const results: MediaResult[] = [];
  for (const section of data.sections ?? []) {
    for (const item of section.items ?? []) {
      const r = itemToResult(item);
      if (r) results.push(r);
    }
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const data = await apiCall<{ items?: RiftItem[] }>(
    'ANIME.LIBRARY.SEARCH',
    'POST',
    `/library/search?page=${page - 1}&sort_by=release_year&sort_direction=1&text_direction=jp`,
    { query },
  );
  return (data.items ?? []).map(itemToResult).filter((r): r is MediaResult => r !== null);
}

async function load(url: string): Promise<LoadResult> {
  const animeId = url.split('/').filter(Boolean).pop() ?? url;
  const details = await apiCall<{
    item?: RiftItem & { synopsis?: string; genreLabels?: Array<{ label?: string }> };
    others?: { recommendations?: RiftItem[] };
  }>('ANIME.LIBRARY.DETAILS', 'GET', `/library/details/${animeId}`);
  const item = details.item;
  if (!item?.title) throw new Error(`[${PROVIDER_ID}] no title for id ${animeId}`);
  const eps = await apiCall<{ items?: Array<{ _id?: string; episode_number?: number; thumbnail?: string }> }>(
    'ANIME.LIBRARY.EPISODES.ALL',
    'GET',
    `/library/episodes/${animeId}?sort_by_latest=1&with_arcs=true&with_favorites=true`,
  );
  const episodes = (eps.items ?? [])
    .map((ep) => {
      if (!ep._id) return null;
      const num = ep.episode_number ?? 1;
      return {
        season: 1,
        episode: num,
        name: `الحلقة ${num}`,
        url: `${animeId}|${ep._id}|${num}`,
        data: `${animeId}|${ep._id}|${num}`,
      };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null)
    .sort((a, b) => a.episode - b.episode);
  return {
    url,
    title: item.title,
    description: item.synopsis || undefined,
    poster: item.main_picture || item.medium_picture || undefined,
    data: url,
    type: 'TvSeries',
    episodes,
  };
}

function riftQuality(q: string): string {
  const m = /(\d{3,4})/.exec(q);
  return m?.[1] ? `${m[1]}p` : 'Unknown';
}

const HOST_PRIORITY = ['cr2', 'rift-streamer', 'streamtape'];

async function loadLinks(data: string): Promise<StreamResult[]> {
  const [animeId, episodeId, epNum] = data.split('|');
  if (!animeId || !episodeId) return [];
  const sources = await apiCall<{
    items?: Array<{ _id?: string; server_name?: string; provider?: string; sub_title?: string; qualities?: string[] }>;
  }>(
    'ANIME.LIBRARY.EPISODES.SOURCES.ALL',
    'POST',
    '/library/episode/sources',
    { animeId, episodeId, episode_number: parseInt(epNum ?? '1', 10) || 1 },
  );
  let hosts = sources.items ?? [];
  const arabic = hosts.filter((h) => (h.sub_title ?? '').startsWith('ar_') || !(h.sub_title ?? ''));
  if (arabic.length > 0) hosts = arabic;
  hosts = [...hosts]
    .sort((a, b) => {
      const pa = HOST_PRIORITY.indexOf(a.provider ?? '');
      const pb = HOST_PRIORITY.indexOf(b.provider ?? '');
      return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
    })
    .slice(0, 6);

  const streams: StreamResult[] = [];
  for (const host of hosts) {
    if (!host._id) continue;
    const qualities = host.qualities?.length ? host.qualities : ['720P'];
    for (const quality of qualities) {
      try {
        const canPlay = await apiCall<{ sessionId?: string; session_id?: string }>(
          'ANIME.LIBRARY.EPISODES.SOURCES.CHECK_AVAILABILITY',
          'POST',
          '/library/episode/source/can_play',
          {
            episodeId,
            hostId: host._id,
            is_download: false,
            event_name: 'play_episode_unlocked',
          },
        );
        const sessionId = canPlay.sessionId ?? canPlay.session_id ?? '';
        await apiCall(
          'USER.ADS_MANAGER.CLAIMS',
          'PUT',
          '/ads_manager/claim',
          {
            event_name: 'play_episode_unlocked',
            hostId: host._id,
            episodeId,
            transactionRef: `${Date.now()}_${Math.floor(Math.random() * 99999999)}`,
            reward_result: 'not_filled',
            streamingServerKey: host.provider,
            is_optional: false,
            is_reward: true,
          },
        ).catch(() => undefined);
        const direct = await apiCall<{
          url_response?: boolean;
          ticket_response?: boolean;
          videoUrl?: string;
          video_url?: string;
          http_headers?: Record<string, string>;
          fileId?: string;
          file_id?: string;
          ticket?: string;
          wait_time?: number;
          tracks?: Array<{ file?: string; url?: string; label?: string; language?: string }>;
        }>(
          'ANIME.LIBRARY.EPISODES.SOURCES.DIRECT_LINK',
          'POST',
          '/library/episode/source/direct_link',
          { id: host._id, quality, with_internal_player: '1', sessionId },
        );
        const subtitles: Subtitle[] = (direct.tracks ?? [])
          .filter((t) => t.file || t.url)
          .map((t) => ({
            url: (t.file || t.url) as string,
            lang: (t.language || t.label || 'Arabic') as string,
            label: (t.label || t.language || 'Arabic') as string,
            source: PROVIDER_NAME,
          }));
        if (direct.url_response) {
          const videoUrl = direct.videoUrl ?? direct.video_url;
          if (!videoUrl) continue;
          let hostHeader = 'media-1.rift-content.com';
          try {
            hostHeader = new URL(videoUrl).host;
          } catch {
            // Keep default.
          }
          streams.push({
            url: videoUrl,
            quality: riftQuality(quality),
            type: videoUrl.includes('.m3u8') ? 'hls' : 'mp4',
            headers: {
              'User-Agent': 'libmpv',
              Accept: '*/*',
              Range: 'bytes=0-',
              Connection: 'close',
              'Icy-MetaData': '1',
              Host: hostHeader,
              ...(direct.http_headers ?? {}),
            },
            subtitles,
            provider: PROVIDER_ID,
          });
        } else if (direct.ticket_response) {
          const fileId = direct.fileId ?? direct.file_id;
          const ticket = direct.ticket;
          if (!fileId || !ticket) continue;
          await new Promise((r) => setTimeout(r, (direct.wait_time ?? 5) * 1000 + 500));
          let dlUrl: string | null = null;
          for (let attempt = 0; attempt < 2 && !dlUrl; attempt++) {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
            try {
              const dl = await axios.get<{ status?: number; result?: { url?: string } }>(
                'https://api.streamtape.com/file/dl',
                { params: { file: fileId, ticket }, timeout: TIMEOUT },
              );
              if (dl.data?.status === 200 && dl.data.result?.url) dlUrl = dl.data.result.url;
            } catch {
              // Retry once.
            }
          }
          if (!dlUrl) continue;
          streams.push({
            url: dlUrl,
            quality: riftQuality(quality),
            type: 'mp4',
            headers: { 'User-Agent': 'libmpv' },
            subtitles,
            provider: PROVIDER_ID,
          });
        }
      } catch {
        // Per-host failures are isolated.
      }
    }
  }
  return streams;
}

export const animeRiftScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Anime'],
  getMainPage,
  search,
  load,
  loadLinks,
};
