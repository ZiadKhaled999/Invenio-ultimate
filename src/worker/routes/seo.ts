import type { Express, Request, Response } from 'express';
import { TMDBProvider } from '../providers/tmdb.js';
import { cachedResponse } from '../lib/cache.js';
import { resolveCanonicalOrigin } from '../lib/seo-meta.js';

const tmdb = new TMDBProvider();

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRobotsTxt(origin?: string): string {
  const base = resolveCanonicalOrigin(origin);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /movies',
    'Allow: /tv',
    'Allow: /browse/',
    'Allow: /movie/',
    'Allow: /tv/',
    'Allow: /person/',
    'Allow: /legal/',
    '',
    'Disallow: /api/',
    'Disallow: /settings',
    'Disallow: /profiles',
    'Disallow: /watchlist',
    'Disallow: /search?',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n');
}

export async function buildSitemapXml(origin?: string): Promise<string> {
  const base = resolveCanonicalOrigin(origin);
  const today = new Date().toISOString().split('T')[0];

  const staticEntries: Array<{ loc: string; changefreq: string; priority: string }> = [
    { loc: `${base}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${base}/movies`, changefreq: 'daily', priority: '0.9' },
    { loc: `${base}/tv`, changefreq: 'daily', priority: '0.9' },
    { loc: `${base}/legal/privacy`, changefreq: 'monthly', priority: '0.3' },
    { loc: `${base}/legal/terms-of-service`, changefreq: 'monthly', priority: '0.3' },
    { loc: `${base}/legal/terms-and-conditions`, changefreq: 'monthly', priority: '0.3' },
    { loc: `${base}/legal/dmca`, changefreq: 'monthly', priority: '0.3' },
  ];

  const dynamicEntries: Array<{ loc: string; changefreq: string; priority: string }> = [];
  const seen = new Set<string>(staticEntries.map((e) => e.loc));

  try {
    const [movies, series] = await Promise.race([
      Promise.all([
        tmdb.getTrending(1, 'movie', 'mature').catch(() => []),
        tmdb.getTrending(1, 'series', 'mature').catch(() => []),
      ]),
      new Promise<[never[], never[]]>((resolve) =>
        setTimeout(() => resolve([[], []]), 2500)
      ),
    ]);

    for (const item of movies.slice(0, 20)) {
      if (!item?.id) continue;
      const loc = `${base}/movie/${encodeURIComponent(item.id)}/details`;
      if (seen.has(loc)) continue;
      seen.add(loc);
      dynamicEntries.push({ loc, changefreq: 'weekly', priority: '0.8' });
    }

    for (const item of series.slice(0, 20)) {
      if (!item?.id) continue;
      const loc = `${base}/tv/${encodeURIComponent(item.id)}/details`;
      if (seen.has(loc)) continue;
      seen.add(loc);
      dynamicEntries.push({ loc, changefreq: 'weekly', priority: '0.8' });
    }
  } catch {
    // Non-fatal: static routes still produce a valid sitemap.
  }

  const allEntries = [...staticEntries, ...dynamicEntries];
  const urlNodes = allEntries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

export function registerSeoRoutes(app: Express): void {
  app.get('/robots.txt', (_req: Request, res: Response) => {
    const body = buildRobotsTxt(process.env.APP_URL);
    res.status(200);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(body);
  });

  app.get('/sitemap.xml', async (req: Request, res: Response) => {
    try {
      const reqUrl = req.originalUrl || req.url;
      const response = await cachedResponse(reqUrl, 3600, async () => {
        const xml = await buildSitemapXml(process.env.APP_URL);
        return new Response(xml, {
          status: 200,
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=3600, s-maxage=3600',
          },
        });
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      const body = await response.text();
      res.send(body);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Sitemap generation failed' });
    }
  });
}
