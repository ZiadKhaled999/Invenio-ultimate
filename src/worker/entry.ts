/**
 * Single-deployment Worker entry: API + SEO + SPA static assets in one Worker.
 *
 * Deployed as Cloudflare Pages Advanced Mode `_worker.js` (`dist/_worker.js`):
 *  1. Answer `/api/*`, `/sitemap.xml`, and `/robots.txt` via CloudflareRouter.
 *  2. Serve static files directly from `env.ASSETS`.
 *  3. For HTML SPA page navigations (including crawlers and social bots),
 *     inject route-specific canonical URLs, OpenGraph/Twitter tags, and
 *     Schema.org JSON-LD into `index.html`.
 */

import { CloudflareRouter } from './cloudflare-adapter.js';
import { registerWorkerRoutes } from './index.js';
import { applySeoToHtml, resolveSeoForPath } from './lib/seo-meta.js';

interface Env {
  ASSETS: { fetch(request: Request | string): Promise<Response> };
  TMDB_API_KEY?: string;
  STREMIO_ADDON_URL?: string;
  APP_URL?: string;
  [key: string]: unknown;
}

const router = new CloudflareRouter();
// Register API & SEO routes once at isolate startup (module singleton).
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    bridgeEnv(env);

    if (
      url.pathname.startsWith('/api/') ||
      url.pathname === '/sitemap.xml' ||
      url.pathname === '/robots.txt'
    ) {
      return router.handle(request, env as Record<string, unknown>);
    }

    // Pass static assets through directly without touching HTML
    if (hasStaticExtension(url.pathname) || (request.method !== 'GET' && request.method !== 'HEAD')) {
      return env.ASSETS.fetch(request);
    }

    // Fetch clean index.html / SPA fallback from Pages ASSETS
    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = assetResponse.headers.get('content-type') || '';

    if (!assetResponse.ok || !contentType.includes('text/html')) {
      return assetResponse;
    }

    // Only rewrite GET responses (HEAD keeps headers cleanly)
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
      headers.set('X-Robots-Tag', seoMeta.robots.includes('noindex') ? 'noindex, follow' : 'index, follow');

      return new Response(request.method === 'HEAD' ? null : enhancedHtml, {
        status: assetResponse.status,
        headers,
      });
    } catch {
      return env.ASSETS.fetch(request);
    }
  },
};
