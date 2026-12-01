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
    'Allow: /llms.txt',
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

export function buildLlmsTxt(origin?: string): string {
  const base = resolveCanonicalOrigin(origin);
  return `# INVENIO

> INVENIO (${base}/) is a free, ad-free media discovery hub and Progressive Web App (PWA) for exploring trending movies, TV series, anime, documentaries, world cinema, cast filmographies, and multi-provider HLS video streams without subscription fees.

## Overview

INVENIO aggregates public metadata from TMDB and external streaming indexes into a unified cinema interface with instant search, custom watchlists, folder organization, and multi-profile household synchronization. No video files are hosted or stored on INVENIO servers.

## Key Features

- **Free Movie & TV Series Discovery**: Browse trending releases, top-rated films, box office collections, ongoing television seasons, episode guides, and cast/crew biographies.
- **Multi-Provider HLS Playback**: Built-in HLS video streaming player with automatic mirror failover, adaptive bitrate support, and multi-language subtitle tracks.
- **Household Profiles & Kids Mode**: Create multiple profiles with custom avatars, optional PIN protection, and dedicated Kids Mode maturity filtering (G / PG / TV-Y / TV-G).
- **Regional Cinema & Bilingual UI**: Filter movies and shows by country and language, with native English and Arabic (RTL) interface support.
- **Offline-Ready PWA**: Install INVENIO directly on iOS, Android, macOS, and Windows for app-like playback, custom lists, and cloud-synced watch progress.

## Primary Public URLs

- [Home & Discovery Hub](${base}/): Main landing page, trending movies and TV highlights, platform features, and FAQ.
- [Movies Directory](${base}/movies): Popular, trending, and top-rated feature films and cinema collections.
- [TV Series Directory](${base}/tv): Popular television shows, seasons, episode summaries, and series trailers.
- [Privacy Policy](${base}/legal/privacy): Data minimization practices and third-party boundary disclosures.
- [Terms of Service](${base}/legal/terms-of-service): Platform rules and automated metadata indexing scope.
- [Terms and Conditions](${base}/legal/terms-and-conditions): Eligibility, Kids Mode safety, and usage guidelines.
- [DMCA Policy](${base}/legal/dmca): Copyright compliance and non-hosting metadata index statement.

## Machine-Readable Indexes

- [XML Sitemap](${base}/sitemap.xml)
- [Robots Policy](${base}/robots.txt)
`;
}

export async function buildSitemapXml(origin?: string): Promise<string> {
  const base = resolveCanonicalOrigin(origin);
  const today = new Date().toISOString().split('T')[0];

  const staticEntries: Array<{ loc: string }> = [
    { loc: `${base}/` },
    { loc: `${base}/movies` },
    { loc: `${base}/tv` },
    { loc: `${base}/legal/privacy` },
    { loc: `${base}/legal/terms-of-service` },
    { loc: `${base}/legal/terms-and-conditions` },
    { loc: `${base}/legal/dmca` },
  ];

  const dynamicEntries: Array<{ loc: string }> = [];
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
      dynamicEntries.push({ loc });
    }

    for (const item of series.slice(0, 20)) {
      if (!item?.id) continue;
      const loc = `${base}/tv/${encodeURIComponent(item.id)}/details`;
      if (seen.has(loc)) continue;
      seen.add(loc);
      dynamicEntries.push({ loc });
    }
  } catch {
    // Non-fatal: static routes still produce a valid sitemap.
  }

  const allEntries = [...staticEntries, ...dynamicEntries];
  const urlNodes = allEntries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`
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

  app.get('/llms.txt', (_req: Request, res: Response) => {
    const body = buildLlmsTxt(process.env.APP_URL);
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
