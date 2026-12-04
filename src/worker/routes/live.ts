import { Express, Request, Response } from 'express';
import type { MaturityAudience } from '../../shared/types.js';
import { getPublicChannels } from '../lib/liveChannels.js';
import { getLiveSports } from '../lib/liveSports.js';

function parseAudience(raw: unknown): MaturityAudience {
  return String(raw || '').toLowerCase() === 'kids' ? 'kids' : 'mature';
}

export function registerLiveRoutes(app: Express): void {
  app.get('/api/live/channels', async (req: Request, res: Response) => {
    try {
      const audience = parseAudience(req.query.audience);
      const category = typeof req.query.category === 'string' ? req.query.category : 'All channels';
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const sort = typeof req.query.sort === 'string' ? req.query.sort : 'a-z';
      const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 5000;

      const data = await getPublicChannels({
        audience,
        category,
        query,
        sort,
        limit: Number.isFinite(limitRaw) ? limitRaw : 5000,
      });

      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120');
      res.json({
        channels: data.channels,
        categories: data.categories,
        totalCount: data.totalCount,
        audience,
        cached: data.cached,
      });
    } catch {
      res.status(500).json({ error: 'Failed to fetch live channels', code: 'LIVE_CHANNELS_FAILED' });
    }
  });

  app.get('/api/live/categories', async (req: Request, res: Response) => {
    try {
      const audience = parseAudience(req.query.audience);
      const data = await getPublicChannels({ audience, limit: 500 });
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120');
      res.json({
        categories: data.categories,
        totalCount: data.totalCount,
        audience,
      });
    } catch {
      res.status(500).json({ error: 'Failed to fetch live categories', code: 'LIVE_CATEGORIES_FAILED' });
    }
  });

  app.get('/api/live/sports', async (req: Request, res: Response) => {
    try {
      const audience = parseAudience(req.query.audience);
      if (audience === 'kids') {
        res.setHeader('Cache-Control', 'public, max-age=60');
        res.json({
          leagues: [],
          featured: [],
          gamesByLeague: {},
          updatedAt: Date.now(),
        });
        return;
      }

      const data = await getLiveSports();
      res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60');
      res.json(data);
    } catch {
      res.status(500).json({ error: 'Failed to fetch live sports', code: 'LIVE_SPORTS_FAILED' });
    }
  });
}
