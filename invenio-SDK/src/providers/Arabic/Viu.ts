// Port of kotlin-source/Arabic/viu.kt
// (class Viu, display name "Viu").
//
// Faithfully ported: auth-token lifecycle (cached with expiry),
// getMainPage (home/index banner + grids), search (/search/video with
// series[] + movie[]), load (vod/product-list episodes with ccs+pid
// JSON data), loadLinks (vod/detail subtitles + playback/distribute
// quality map, direct streams).
//
// Port-arounds:
// - Java UUID => crypto.randomUUID(); Kotlin coroutines => async/await.
// - Pseudo-URLs ($mainUrl/load?type=..&id=..) are internal carriers,
//   kept verbatim.
// - Movies have no product-list in Kotlin (load returns null); TS load
//   falls back to /vod/detail to derive ccs_product_id so movie links
//   still resolve when the API provides one.
// - Score/area/country metadata from load(): LoadResult has no such
//   fields, dropped.

import axios from 'axios';
import { randomUUID } from 'node:crypto';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult, Subtitle } from '../../types/index.js';

const PROVIDER_ID = 'Viu';
const PROVIDER_NAME = 'Viu';

const MAIN_URL = 'https://www.viu.com';
const MOBILE_API = 'https://api-gateway-global.viu.com/api/mobile';
const TOKEN_URL = 'https://api-gateway-global.viu.com/api/auth/token';
const PLAYBACK_URL = 'https://api-gateway-global.viu.com/api/playback/distribute';
const TIMEOUT = 15000;
const UA = 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

const AREA_ID = '1004';
const COUNTRY_CODE = 'IQ';
const LANGUAGE_ID = '6';

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

/** Test hook: reset the cached auth token between unit tests. */
export function __resetViuForTests(): void {
  cachedToken = null;
  tokenExpiresAt = 0;
}

async function authToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;
  const deviceId = randomUUID();
  const res = await axios.post<{ token?: string; expires_in?: number; data?: { token?: string; expires_in?: number } }>(
    TOKEN_URL,
    new URLSearchParams({
      countryCode: COUNTRY_CODE,
      platform: 'android',
      platformFlagLabel: 'phone',
      language: LANGUAGE_ID,
      deviceId,
      dataTrackingDeviceId: deviceId,
      osVersion: '33',
      appVersion: '2.23.0',
      buildVersion: '790',
      carrierId: '0',
      carrierName: 'null',
      appBundleId: 'com.vuclip.viu',
      flavour: 'all',
    }).toString(),
    {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        Referer: `${MAIN_URL}/`,
        Origin: MAIN_URL,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      timeout: TIMEOUT,
    },
  );
  const token = res.data?.token ?? res.data?.data?.token;
  if (!token) throw new Error(`[${PROVIDER_ID}] empty auth token`);
  const expiresIn = res.data?.expires_in ?? res.data?.data?.expires_in ?? 3600;
  cachedToken = token;
  tokenExpiresAt = Date.now() + expiresIn * 1000 - 60_000;
  return token;
}

async function apiGet<T>(params: Record<string, string>): Promise<T> {
  const token = await authToken();
  const res = await axios.get<T>(MOBILE_API, {
    params,
    headers: { 'User-Agent': 'okhttp/4.12.0', Authorization: `Bearer ${token}` },
    timeout: TIMEOUT,
  });
  return res.data;
}

interface ViuProduct {
  productId?: string | number;
  id?: string | number;
  seriesId?: string | number;
  seriesName?: string;
  title?: string;
  synopsis?: string;
  coverLandscapeImageUrl?: string;
  seriesCoverLandscapeImageUrl?: string;
  cover_image_url?: string;
  poster_url?: string;
  image_url?: string;
  product_image_url?: string;
  is_movie?: number;
}

function str(v: unknown): string | null {
  if (typeof v === 'string' && v) return v;
  if (typeof v === 'number') return String(v);
  return null;
}

function cardName(p: ViuProduct): string {
  return p.seriesName || p.title || p.synopsis?.split('-')[0]?.trim() || 'Unknown';
}

function cardPoster(p: ViuProduct): string | undefined {
  return (
    p.coverLandscapeImageUrl ||
    p.seriesCoverLandscapeImageUrl ||
    p.image_url ||
    p.cover_image_url ||
    p.product_image_url ||
    undefined
  );
}

function movieCard(p: ViuProduct): MediaResult | null {
  const id = str(p.productId ?? p.id);
  if (!id) return null;
  return {
    name: cardName(p),
    url: `${MAIN_URL}/load?type=movie&id=${id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: cardPoster(p),
  };
}

function seriesCard(p: ViuProduct): MediaResult | null {
  const id = str(p.seriesId ?? p.id);
  if (!id) return null;
  return {
    name: cardName(p),
    url: `${MAIN_URL}/load?type=series&id=${id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: cardPoster(p),
  };
}

function toCard(p: ViuProduct): MediaResult | null {
  return p.is_movie === 1 ? movieCard(p) : seriesCard(p);
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const home = await apiGet<{
    data?: { banner?: ViuProduct[]; grid?: Array<{ name?: string; product?: ViuProduct[] }> };
  }>({
    r: '/home/index',
    platform_flag_label: 'phone',
    language_flag_id: LANGUAGE_ID,
    ut: '0',
    area_id: AREA_ID,
    os_flag_id: '2',
    countryCode: COUNTRY_CODE,
  });
  const results: MediaResult[] = [];
  for (const item of home.data?.banner ?? []) {
    const r = toCard(item);
    if (r) results.push(r);
  }
  for (const grid of home.data?.grid ?? []) {
    for (const item of grid.product ?? []) {
      const r = toCard(item);
      if (r) results.push(r);
    }
  }
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const data = await apiGet<{ data?: { series?: ViuProduct[]; movie?: ViuProduct[] } }>({
    r: '/search/video',
    platform_flag_label: 'web',
    keyword: query,
    page: String(page),
    limit: '20',
    area_id: AREA_ID,
    language_flag_id: LANGUAGE_ID,
  });
  const results: MediaResult[] = [];
  for (const s of data.data?.series ?? []) {
    const r = seriesCard(s);
    if (r) results.push(r);
  }
  for (const m of data.data?.movie ?? []) {
    const r = movieCard(m);
    if (r) results.push(r);
  }
  return results;
}

interface ViuEpisodeItem {
  product_id?: string | number;
  ccs_product_id?: string;
  number?: string | number;
  synopsis?: string;
  description?: string;
  cover_image_url?: string;
  series_category_name?: string;
}

function parseLoadUrl(url: string): { type: string; id: string } {
  const type = /[?&]type=(movie|series)/.exec(url)?.[1] ?? 'series';
  const id = /[?&]id=([^&]+)/.exec(url)?.[1] ?? '';
  return { type, id };
}

async function load(url: string): Promise<LoadResult> {
  const { type, id } = parseLoadUrl(url);
  if (!id) throw new Error(`[${PROVIDER_ID}] missing id in ${url}`);

  if (type === 'series') {
    const data = await apiGet<{
      data?: { product_list?: ViuEpisodeItem[] };
    }>({
      r: '/vod/product-list',
      platform_flag_label: 'phone',
      os_flag_id: '2',
      series_id: id,
      size: '1000',
      area_id: AREA_ID,
      language_flag_id: LANGUAGE_ID,
    });
    const list = data.data?.product_list ?? [];
    const first = list[0];
    const title =
      first?.synopsis?.split('-')[0]?.trim() || first?.series_category_name || `Series ${id}`;
    const episodes = list
      .map((ep) => {
        const ccs = ep.ccs_product_id;
        const pid = str(ep.product_id);
        if (!ccs || !pid) return null;
        const num = typeof ep.number === 'number' ? ep.number : parseInt(String(ep.number ?? ''), 10);
        return {
          season: 1,
          episode: Number.isNaN(num) ? 0 : num,
          name: ep.synopsis || `Episode ${num}`,
          url: JSON.stringify({ ccs, pid }),
          data: JSON.stringify({ ccs, pid }),
        };
      })
      .filter((e): e is NonNullable<typeof e> => e !== null)
      .sort((a, b) => a.episode - b.episode);
    return {
      url, title,
      poster: first?.cover_image_url || undefined,
      data: url, type: 'TvSeries', episodes,
    };
  }

  const detail = await apiGet<{
    data?: { current_product?: { ccs_product_id?: string; synopsis?: string; cover_image_url?: string } };
  }>({
    r: '/vod/detail',
    product_id: id,
    platform_flag_label: 'phone',
    language_flag_id: LANGUAGE_ID,
    area_id: AREA_ID,
    os_flag_id: '2',
    countryCode: COUNTRY_CODE,
  });
  const current = detail.data?.current_product;
  return {
    url,
    title: current?.synopsis?.split('-')[0]?.trim() || `Movie ${id}`,
    poster: current?.cover_image_url || undefined,
    data: JSON.stringify({ ccs: current?.ccs_product_id ?? '', pid: id }),
    type: 'Movie',
  };
}

function viuQuality(name: string): string {
  const upper = name.toUpperCase();
  for (const q of ['1080', '720', '480', '240']) {
    if (upper.includes(q)) return `${q}p`;
  }
  return 'Unknown';
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let pid = '';
  let ccs = '';
  try {
    const parsed = JSON.parse(data) as { ccs?: string; pid?: string };
    pid = parsed.pid ?? '';
    ccs = parsed.ccs ?? '';
  } catch {
    return [];
  }
  if (!pid) return [];

  const token = await authToken();
  const authed = { 'User-Agent': 'okhttp/4.12.0', Authorization: `Bearer ${token}` };

  let subtitles: Subtitle[] = [];
  try {
    const detail = await axios.get<{
      data?: { current_product?: { subtitle?: Array<{ name?: string; code?: string; iso_code?: string; url?: string; subtitle_url?: string }> } };
    }>(MOBILE_API, {
      params: {
        r: '/vod/detail',
        product_id: pid,
        platform_flag_label: 'phone',
        language_flag_id: LANGUAGE_ID,
        area_id: AREA_ID,
        os_flag_id: '2',
        countryCode: COUNTRY_CODE,
      },
      headers: authed,
      timeout: TIMEOUT,
    });
    subtitles = (detail.data?.data?.current_product?.subtitle ?? [])
      .filter((s) => s.url || s.subtitle_url)
      .map((s) => ({
        url: (s.url || s.subtitle_url) as string,
        lang: (s.iso_code || s.code || s.name || 'ar') as string,
        label: (s.name || s.code || 'Arabic') as string,
        source: PROVIDER_NAME,
      }));
  } catch {
    // Subtitles are best-effort.
  }

  if (!ccs) return [];
  const playback = await axios.get<{ data?: { stream?: { url?: Record<string, string> } } }>(
    PLAYBACK_URL,
    {
      params: {
        ccs_product_id: ccs,
        platform_flag_label: 'phone',
        language_flag_id: LANGUAGE_ID,
        area_id: AREA_ID,
      },
      headers: authed,
      timeout: TIMEOUT,
    },
  );
  const urlMap = playback.data?.data?.stream?.url ?? {};
  return Object.entries(urlMap)
    .filter(([, u]) => !!u)
    .map(([q, u]) => ({
      url: u,
      quality: viuQuality(q),
      type: (u.includes('.m3u8') ? 'hls' : 'mp4') as 'hls' | 'mp4',
      headers: { Referer: `${MAIN_URL}/` },
      subtitles,
      provider: PROVIDER_ID,
    }));
}

export const viuScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Movie', 'TvSeries', 'AsianDrama'],
  getMainPage,
  search,
  load,
  loadLinks,
};
