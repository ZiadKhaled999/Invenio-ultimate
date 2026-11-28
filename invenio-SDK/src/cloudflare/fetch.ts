import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import type { GhostResponse } from 'ghostfetch';
import { cfCookies, hostOf } from './cookies.js';
import { CLOUDFLARE_CAPABILITY, warnUnsupportedOnce } from './capability.js';
import { CloudflareUnsupportedError } from './errors.js';

export interface CfFetchOptions extends AxiosRequestConfig {
  /** Explicitly opt out of Cloudflare solving for this request. */
  skipCloudflare?: boolean;
}

// Map our internal capability check — GhostFetch's Go binary can't run on
// edge runtimes either, so the same guard applies.
function isCfAvailable(): boolean {
  return CLOUDFLARE_CAPABILITY === 'full';
}

/**
 * Mirror GhostFetch's observed Set-Cookie values into our shared jar.
 * Three providers (Wcoflix, CinemaCity, Phoenix) read cfCookies directly
 * for their POST retry path — this keeps that pattern working.
 */
function syncJar(url: string, res: GhostResponse): void {
  const raw = res.setCookies;
  if (!raw || raw.length === 0) return;
  const parsed: Record<string, string> = {};
  for (const entry of raw) {
    const pair = entry.split(';', 1)[0] ?? '';
    const eq = pair.indexOf('=');
    if (eq > 0) parsed[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
  }
  if (Object.keys(parsed).length === 0) return;
  const host = hostOf(url);
  cfCookies.set(host, { ...cfCookies.get(host), ...parsed });
}

export async function cfFetch(url: string, opts?: CfFetchOptions): Promise<AxiosResponse> {
  const { skipCloudflare, headers: optHeaders, method, data, timeout, ...rest } = opts ?? {};

  if (skipCloudflare === true || !isCfAvailable()) {
    // Plain axios path for opt-out / edge. Lazy-imported so the CF path
    // doesn't force axios into the bundle for edge consumers.
    const { default: axios } = await import('axios');
    try {
      return await axios.request({
        url,
        method: method ?? 'GET',
        headers: optHeaders,
        data,
        timeout,
        ...rest,
      });
    } catch (err) {
      if (CLOUDFLARE_CAPABILITY === 'unsupported') {
        warnUnsupportedOnce();
        throw new CloudflareUnsupportedError(url);
      }
      throw err;
    }
  }

  // GhostFetch path — TLS fingerprint spoofing, HTTP/2 fingerprint matching,
  // and JS challenge solving are all enabled by default. Lazy-imported to
  // keep this module edge-safe (the Go engine only spawns on Node).
  const { ghostFetch } = await import('ghostfetch');
  const res = await ghostFetch(url, {
    browser: 'Chrome_131',
    method: method ?? 'GET',
    headers: {
      'Accept-Language': 'ar,en;q=0.9',
      ...((optHeaders as Record<string, string> | undefined) ?? {}),
    },
    body: typeof data === 'string' ? data : data !== undefined ? JSON.stringify(data) : undefined,
    ...(timeout !== undefined ? { timeout } : {}),
  });

  syncJar(url, res);
  const bodyText = await res.text();

  return {
    data: bodyText,
    status: res.status,
    statusText: res.statusText ?? String(res.status),
    // GhostResponse.headers is a ReadonlyMap — must be materialized,
    // a direct cast would produce an empty object at runtime.
    headers: Object.fromEntries(res.headers),
    config: (opts ?? {}) as AxiosRequestConfig,
  } as AxiosResponse;
}

/** Call once at process shutdown if you launched GhostFetch. */
export async function cfFetchCleanup(): Promise<void> {
  if (isCfAvailable()) {
    const { ghostFetchCleanup } = await import('ghostfetch');
    await ghostFetchCleanup();
  }
}
