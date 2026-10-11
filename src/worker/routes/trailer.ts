import type { Express, Request, Response } from 'express';
import { getProvider } from '../providers/registry.js';
import { cachedResponse } from '../lib/cache.js';

export function registerTrailerRoute(app: Express): void {
  app.get('/api/trailer/:provider/:id', async (req: Request, res: Response) => {
    try {
      const { provider: providerName, id } = req.params;
      const reqUrl = req.originalUrl || req.url;

      const response = await cachedResponse(reqUrl, 3600, async () => {
        const p = getProvider(providerName);
        if (!p) {
          return new Response(
            JSON.stringify({ error: `Provider ${providerName} not found`, code: 'NOT_FOUND', status: 404 }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const details = await p.details(id);
        const trailerKey = details.trailerKey;
        const trailerUrl = details.trailerUrl;

        return new Response(JSON.stringify({
          id,
          title: details.title,
          trailerKey,
          trailerUrl: trailerUrl || (trailerKey ? `https://www.youtube.com/watch?v=${trailerKey}` : undefined),
          videos: details.videos || [],
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      const body = await response.text();
      res.send(body);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Trailer fetch failed', code: 'INTERNAL_ERROR', status: 500 });
    }
  });
}
