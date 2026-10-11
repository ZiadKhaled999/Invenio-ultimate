/**
 * Single-deployment Worker entry: API + SPA static assets in one Worker.
 *
 * Routing is controlled by wrangler.toml:
 * - `assets.not_found_handling = "single-page-application"` → non-asset
 *   navigations serve /index.html without invoking this code.
 * - `assets.run_worker_first = ["/api/*"]` → /api/* always invokes this code.
 *
 * So this fetch() only needs to:
 *  1. Answer /api/* via the existing CloudflareRouter.
 *  2. Fall back to env.ASSETS for anything else that reaches us
 *     (non-navigation subrequests, direct asset fetches from code).
 */

import { CloudflareRouter } from './cloudflare-adapter.js';
import { registerWorkerRoutes } from './index.js';

interface Env {
  ASSETS: { fetch(request: Request | string): Promise<Response> };
  TMDB_API_KEY?: string;
  VIDSRC_RCP_DOMAIN?: string;
  STREMIO_ADDON_URL?: string;
  [key: string]: unknown;
}

const router = new CloudflareRouter();
// Register API routes once at isolate startup (module singleton).
registerWorkerRoutes(router as never);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return router.handle(request, env as Record<string, unknown>);
    }

    // Anything else that reaches the Worker (should be rare: assets-first
    // routing serves static files before us) → serve from static assets,
    // which also applies the SPA fallback (index.html).
    return env.ASSETS.fetch(request);
  },
};
