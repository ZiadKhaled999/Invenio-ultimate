import type { Express, Request, Response } from 'express';
import { enabledProviders, getProvider } from '../providers/registry.js';
import { cachedResponse } from '../lib/cache.js';
import { filterForAudience, isExplicitNsfwQuery } from '../lib/maturity.js';
import { MediaItem, MaturityAudience } from '../../shared/types.js';

export function registerSearchRoute(app: Express): void {
  app.get('/api/search', async (req: Request, res: Response) => {
    try {
      const q = (req.query.q as string) || '';
      const providerName = (req.query.provider as string) || 'all';
      const category = (req.query.category as string) || 'all';
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const audience: MaturityAudience =
        req.query.audience === 'kids' || req.query.kids === '1' ? 'kids' : 'mature';
      const languagesParam = req.query.languages as string | undefined;
      const languages = languagesParam ? languagesParam.split(',').filter(Boolean) : [];
      const countryIso = (req.query.countryIso as string) || '';
      const reqUrl = req.originalUrl || req.url;

      if (audience === 'kids' && q && isExplicitNsfwQuery(q)) {
        res.json({
          items: [],
          provider: providerName,
          audience,
          cached: false,
        });
        return;
      }

      const isTrendingFeed =
        providerName === 'trending' ||
        category === 'trending' ||
        providerName === 'anime-trending' ||
        category === 'anime-trending';
      const ttlSeconds = isTrendingFeed ? 120 : 300;

      const response = await cachedResponse(reqUrl, ttlSeconds, async () => {
        let items: MediaItem[] = [];
        let typeFilter = 'all';
        let effectiveProvider = providerName;

        // Map frontend categories and genres to search types
        if (providerName === 'all' && category && category !== 'all') {
          typeFilter = category;
          effectiveProvider = 'all';
        } else if (
          providerName === 'movie' ||
          providerName === 'series' ||
          providerName === 'kdrama' ||
          providerName.startsWith('genre-') ||
          !getProvider(providerName)
        ) {
          typeFilter = providerName;
          effectiveProvider = 'all';
        }

        if (effectiveProvider === 'all' || !effectiveProvider) {
          // Direct fast TMDB search with page and type support
          const tmdbProvider = getProvider('tmdb');
          if (tmdbProvider) {
            items = await tmdbProvider.search(q, page, typeFilter, audience, languages, countryIso).catch(() => []);
          } else {
            // Fallback if TMDB is not found
            const results = await Promise.all(
              enabledProviders().map((p) => p.search(q, page, typeFilter, audience, languages, countryIso).catch(() => []))
            );
            items = results.flat();
          }
        } else {
          const p = getProvider(effectiveProvider);
          if (p) {
            items = await p.search(q, page, typeFilter, audience, languages, countryIso).catch(() => []);
          }
        }

        // Non-TMDB providers ignore the audience argument, so filter strictly here too.
        items = filterForAudience(items, audience, q ? { requireStrictUncertified: true } : undefined);

        const seen = new Set<string>();
        const deduped = items.filter((item) => {
          const key = `${item.type}-${item.title.toLowerCase().trim()}-${item.year || ''}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

        return new Response(
          JSON.stringify({
            items: deduped,
            provider: providerName,
            audience,
            cached: false,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      const body = await response.text();
      res.send(body);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Search failed', code: 'INTERNAL_ERROR', status: 500 });
    }
  });
}
