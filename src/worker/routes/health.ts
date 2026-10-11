import { Express, Request, Response } from 'express';

export function registerHealthRoute(app: Express): void {
  app.get('/api/health', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-cache');
    const rawKey = process.env.TMDB_API_KEY || '';
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      hasTmdbKey: Boolean(rawKey && rawKey !== 'YOUR_TMDB_API_KEY'),
    });
  });
}
