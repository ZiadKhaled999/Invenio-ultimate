/**
 * Single-deployment Worker entry: API + SEO + Security Headers + SPA static assets.
 *
 * Deployed as Cloudflare Pages Advanced Mode `_worker.js` (`dist/_worker.js`):
 *  1. Answer `/api/*`, `/sitemap.xml`, `/robots.txt`, and `/llms.txt` via CloudflareRouter.
 *  2. Serve static assets from `env.ASSETS` with OWASP security headers.
 *  3. For HTML SPA page navigations (including Googlebot & AI crawlers),
 *     inject route-specific canonical URLs, OpenGraph/Twitter tags,
 *     Schema.org JSON-LD, pre-rendered HTML shells, HTTP Link canonical header,
 *     and true HTTP 404 status for non-existent paths.
 */

import { CloudflareRouter } from './cloudflare-adapter.js';
import { registerWorkerRoutes } from './index.js';
import { applySeoToHtml, buildSecurityHeadersMap, resolveSeoForPath } from './lib/seo-meta.js';

interface Env {
  ASSETS: { fetch(request: Request | string): Promise<Response> };
  TMDB_API_KEY?: string;
  STREMIO_ADDON_URL?: string;
  APP_URL?: string;
  [key: string]: unknown;
}

const router = new CloudflareRouter();
registerWorkerRoutes(router as never);

function bridgeEnv(env: Env): void {
  const proc = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process;
  if (!proc?.env || !env || typeof env !== 'object') return;
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string' && !(k in proc.env)) {
      proc.env[k] = v;
    }
  }
}

function hasStaticExtension(pathname: string): boolean {
  const last = pathname.split('/').pop() || '';
  return /\.[a-z0-9]{2,8}$/i.test(last);
}

function applySecurityHeaders(headers: Headers, host: string): void {
  const sec = buildSecurityHeadersMap(host);
  for (const [k, v] of Object.entries(sec)) {
    headers.set(k, v);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    bridgeEnv(env);

    if (
      url.pathname.startsWith('/api/') ||
      url.pathname === '/sitemap.xml' ||
      url.pathname === '/robots.txt' ||
      url.pathname === '/llms.txt'
    ) {
      const resp = await router.handle(request, env as Record<string, unknown>);
      const headers = new Headers(resp.headers);
      applySecurityHeaders(headers, url.hostname);
      return new Response(resp.body, {
        status: resp.status,
        statusText: resp.statusText,
        headers,
      });
    }

    // Pass static assets through directly with security headers
    if (hasStaticExtension(url.pathname) || (request.method !== 'GET' && request.method !== 'HEAD')) {
      const staticRes = await env.ASSETS.fetch(request);
      const headers = new Headers(staticRes.headers);
      applySecurityHeaders(headers, url.hostname);
      return new Response(staticRes.body, {
        status: staticRes.status,
        statusText: staticRes.statusText,
        headers,
      });
    }

    // Fetch SPA shell from Pages ASSETS
    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get('content-type') || '';

    if (!assetResponse.ok || !contentType.includes('text/html')) {
      return assetResponse;
    }

    try {
      const html = await assetResponse.text();
      const seoMeta = await resolveSeoForPath(
        url.pathname,
        url.search,
        typeof env.APP_URL === 'string' ? env.APP_URL : undefined
      );
      const enhancedHtml = applySeoToHtml(html, seoMeta);

      const headers = new Headers(assetResponse.headers);
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.delete('Content-Length');
      applySecurityHeaders(headers, url.hostname);
      headers.set('X-Robots-Tag', seoMeta.robots);
      headers.set('Link', `<${seoMeta.canonicalUrl}>; rel="canonical"`);

      return new Response(request.method === 'HEAD' ? null : enhancedHtml, {
        status: seoMeta.isNotFound ? 404 : assetResponse.status,
        headers,
      });
    } catch {
      return env.ASSETS.fetch(request);
    }
  },
};
