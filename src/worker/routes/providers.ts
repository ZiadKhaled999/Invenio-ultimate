import { Express, Request, Response } from 'express';
import { enabledProviders } from '../providers/registry.js';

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
}
