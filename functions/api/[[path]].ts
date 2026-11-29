import { CloudflareRouter } from '../../src/worker/cloudflare-adapter.js';
import { registerWorkerRoutes } from '../../src/worker/index.js';

const router = new CloudflareRouter();
registerWorkerRoutes(router as never);

const DEFAULT_TMDB_API_KEY = '05d198e19b7e1a7230ba197f11422379';

export async function onRequest(context: any): Promise<Response> {
  const env = { ...(context.env || {}) } as Record<string, unknown>;
  if (!env.TMDB_API_KEY) env.TMDB_API_KEY = DEFAULT_TMDB_API_KEY;
  return router.handle(context.request, env);
}
