import type { Express, Request, Response } from 'express';
import { getProvider } from '../providers/registry.js';
import { cachedResponse } from '../lib/cache.js';

export function registerPersonRoute(app: Express): void {
  app.get('/api/person/:id', async (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
        res.status(400).json({ error: 'Invalid person ID', code: 'BAD_REQUEST', status: 400 });
        return;
      }
      const reqUrl = req.originalUrl || req.url;

      const response = await cachedResponse(reqUrl, 3600, async () => {
        const lowerId = id.toLowerCase();
        const providerName =
          lowerId.startsWith('anilist-staff-') || lowerId.startsWith('anilist-char-')
            ? 'anilist'
            : 'tmdb';
        const p = getProvider(providerName);
        if (!p || typeof p.person !== 'function') {
          return new Response(
            JSON.stringify({ error: 'Person provider not available', code: 'NOT_FOUND', status: 404 }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const personData = await p.person(id);
        if (!personData) {
          return new Response(
            JSON.stringify({ error: 'Person not found', code: 'NOT_FOUND', status: 404 }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }

        return new Response(JSON.stringify(personData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      const body = await response.text();
      res.send(body);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Person details failed', code: 'INTERNAL_ERROR', status: 500 });
    }
  });
}
