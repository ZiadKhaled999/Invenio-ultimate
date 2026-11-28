import { vi } from 'vitest';

/**
 * Global test double for `ghostfetch`.
 *
 * The real GhostFetch client spawns a Go subprocess that bypasses `nock`,
 * which would make every Cloudflare-provider test hit the live network.
 * This mock replays requests through `axios` (which `nock` intercepts),
 * keeping the suite hermetic. Per-file `vi.mock('ghostfetch')` declarations
 * still take precedence in files that define their own.
 */
vi.mock('ghostfetch', () => ({
  ghostFetch: async (url: string | URL, init?: Record<string, unknown>) => {
    const { default: axios } = await import('axios');
    const headers = init?.['headers'] as Record<string, string> | undefined;
    const res = await axios.request({
      url: String(url),
      method: (init?.['method'] as string | undefined) ?? 'GET',
      headers,
      data: init?.['body'],
      timeout: (init?.['timeout'] as number | undefined) ?? 15000,
      responseType: 'text',
      validateStatus: () => true,
    });
    const body = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    const headerEntries = Object.entries(
      (res.headers ?? {}) as Record<string, unknown>,
    ).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v)]);
    return {
      status: res.status,
      statusText: String(res.status),
      headers: new Map<string, string>(headerEntries),
      text: async () => body,
      setCookies: [],
    };
  },
  ghostFetchCleanup: async () => {},
}));
