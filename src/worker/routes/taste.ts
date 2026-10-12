import type { Express, Request, Response } from 'express';
import type { MediaItem, MaturityAudience } from '../../shared/types.js';
import { cachedResponse } from '../lib/cache.js';
import { filterForAudience, isKidSafe } from '../lib/maturity.js';
import { getTastePicks } from '../lib/taste.js';

const DEFAULT_PICKS = 8;
const MAX_PICKS = 16;

/**
 * GET /api/taste
 *
 * Serves the onboarding "What are you in the mood for?" step with real TMDB
 * posters instead of local placeholder art. Mixes movies and series, skips
 * anything without a poster, and honours the kids profile filter.
 */
export function registerTasteRoute(app: Express): void {
  app.get('/api/taste', async (req: Request, res: Response) => {
    try {
      const audience: MaturityAudience = req.query.kids === '1' || req.query.audience === 'kids' ? 'kids' : 'mature';
      const rawCount = Number.parseInt((req.query.count as string) || '', 10);
      const count = Number.isFinite(rawCount)
        ? Math.min(Math.max(rawCount, 1), MAX_PICKS)
        : DEFAULT_PICKS;
      const seed = (req.query.seed as string) || '';
      const rawLanguages = (req.query.languages as string) || (req.query.lang as string) || '';
      const languages = rawLanguages
        ? rawLanguages.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const countryIso = (req.query.countryIso as string) || '';
      const countryName = (req.query.countryName as string) || '';

      const reqUrl = req.originalUrl || req.url;
      const response = await cachedResponse(reqUrl, 120, async () => {
        const picks = filterForAudience(await getTastePicks(count, audience, seed, languages, countryIso, countryName), audience);

        const items = picks.filter((item) => Boolean(item.poster));
        const body = items.length > 0 ? items : (await fallbackTaste(audience, languages)).slice(0, count);

        return new Response(
          JSON.stringify({
            items: body,
            audience,
            count: body.length,
            cached: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      res.send(await response.text());
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Taste fetch failed', code: 'INTERNAL_ERROR', status: 500 });
    }
  });
}

/**
 * Last-resort list. Hard-coded TMDB ids with real poster paths so onboarding
 * still works with no API key and no network.
 */
async function fallbackTaste(audience: MaturityAudience, languages: string[] = []): Promise<MediaItem[]> {
  const { FALLBACK_TASTE, filterFallbackByLanguages } = await import('../lib/taste.js');
  const filtered = filterFallbackByLanguages ? filterFallbackByLanguages(FALLBACK_TASTE, languages) : FALLBACK_TASTE;
  return filterForAudience(filtered, audience).filter(isKidSafe);
}
