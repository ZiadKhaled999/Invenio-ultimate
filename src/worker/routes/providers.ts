import { Express, Request, Response } from 'express';
import { enabledProviders } from '../providers/registry.js';
import { listSdkProviders, searchSdkCatalog } from '../lib/invenio-aggregator.js';

export function registerProvidersRoute(app: Express): void {
  app.get('/api/providers', (_req: Request, res: Response) => {
    const list = enabledProviders().map((p) => ({
      name: p.name,
      displayName: p.displayName,
      enabled: p.enabled,
    }));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(list);
  });

  app.get('/api/sdk/providers', (req: Request, res: Response) => {
    const language = typeof req.query.language === 'string' ? req.query.language.trim().slice(0, 16) : undefined;
    const type = typeof req.query.type === 'string' ? req.query.type.trim().slice(0, 24) : undefined;
    const providers = listSdkProviders({
      language: language || undefined,
      type: type || undefined,
    });
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({ count: providers.length, providers });
  });

  app.get('/api/sdk/search', async (req: Request, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 200) : '';
      if (!q) {
        res.status(400).json({ error: 'Missing query parameter q', code: 'BAD_REQUEST', status: 400 });
        return;
      }
      const provider = typeof req.query.provider === 'string' ? req.query.provider.trim().slice(0, 64) : undefined;
      const language = typeof req.query.language === 'string' ? req.query.language.trim().slice(0, 16) : undefined;
      const type = typeof req.query.type === 'string' ? req.query.type.trim().slice(0, 24) : undefined;

      const results = await searchSdkCatalog({
        query: q,
        provider: provider || undefined,
        language: language || undefined,
        type: type || undefined,
      });
      res.json({ count: results.length, items: results });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'SDK search failed', code: 'INTERNAL_ERROR', status: 500 });
    }
  });
}
