import { UpstreamError } from './errors.js';

/**
 * Standard fetch HTTP wrapper with retry and custom headers support.
 */
export async function httpFetch(
  url: string,
  options: RequestInit = {},
  retries = 2,
  timeoutMs = 8000
): Promise<Response> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('User-Agent')) {
    headers.set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MovieBoxWeb/1.0');
  }

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, headers, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) return res;
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const retryAfter = res.headers.get('retry-after');
        let delayMs = 500 * (attempt + 1) + Math.random() * 250;
        if (retryAfter) {
          const seconds = parseFloat(retryAfter);
          if (Number.isFinite(seconds)) {
            delayMs = Math.max(delayMs, seconds * 1000 + Math.random() * 250);
          }
        }
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      return res;
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        const delayMs = 500 * (attempt + 1) + Math.random() * 250;
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  throw new UpstreamError(`Failed to fetch from ${url}: ${lastError?.message || 'Network error'}`);
}
