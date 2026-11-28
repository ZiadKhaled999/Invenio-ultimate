import type { Express, Request, Response } from 'express';
import type { MediaType, StreamHint } from '../../shared/types.js';
import { getProvider } from '../providers/registry.js';
import { cachedResponse } from '../lib/cache.js';

function parseSeasonEpisode(value: unknown): number | undefined | null {
  if (value === undefined || value === null || value === '') return undefined;
  const s = Array.isArray(value) ? (value[0] as string) : (value as string);
  // Must be a plain integer string
  if (typeof s !== 'string' || !/^\d+$/.test(s.trim())) return null;
  const n = parseInt(s.trim(), 10);
  if (!Number.isInteger(n) || n < 0 || n > 99) return null;
  return n;
}

function parseHint(query: Request['query']): StreamHint | undefined {
  const rawTitle = typeof query.title === 'string' ? query.title.trim().slice(0, 200) : '';
  const rawOrig = typeof query.originalTitle === 'string' ? query.originalTitle.trim().slice(0, 200) : '';
  const rawYear = typeof query.year === 'string' && /^\d{4}$/.test(query.year.trim())
    ? parseInt(query.year.trim(), 10)
    : undefined;
  const rawType = typeof query.type === 'string' ? query.type.trim().toLowerCase() : '';
  const type: MediaType | undefined = rawType === 'movie' || rawType === 'series' ? rawType : undefined;
  const rawLangs = typeof query.languages === 'string'
    ? query.languages.split(',').map((l) => l.trim().slice(0, 12)).filter(Boolean).slice(0, 5)
    : undefined;

  if (!rawTitle && !rawOrig && !rawYear && !type && (!rawLangs || rawLangs.length === 0)) {
    return undefined;
  }

  return {
    title: rawTitle || undefined,
    originalTitle: rawOrig || undefined,
    year: rawYear && rawYear >= 1880 && rawYear <= 2100 ? rawYear : undefined,
    type,
    languages: rawLangs && rawLangs.length > 0 ? rawLangs : undefined,
  };
}

export function registerStreamsRoute(app: Express): void {
  app.get('/api/streams/:provider/:id', async (req: Request, res: Response) => {
    try {
      const { provider: providerName, id } = req.params;
      const season = parseSeasonEpisode(req.query.season);
      const episode = parseSeasonEpisode(req.query.episode);
      if (season === null || episode === null) {
        res.status(400).json({ error: 'Invalid season/episode (must be integers 0..99)', code: 'BAD_REQUEST', status: 400 });
        return;
      }
      const hint = parseHint(req.query);
      const reqUrl = req.originalUrl || req.url;

      const response = await cachedResponse(reqUrl, 120, async () => {
        const p = getProvider(providerName);
        if (!p) {
          return new Response(
            JSON.stringify({ error: `Provider ${providerName} not found`, code: 'NOT_FOUND', status: 404 }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const list = await p.streams(id, season, episode, hint);
        return new Response(
          JSON.stringify({ streams: list, provider: providerName }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      const body = await response.text();
      res.send(body);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Streams failed', code: 'INTERNAL_ERROR', status: 500 });
    }
  });
}
