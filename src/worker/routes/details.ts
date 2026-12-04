import type { Express, Request, Response } from 'express';
import { getProvider } from '../providers/registry.js';
import { TMDBProvider } from '../providers/tmdb.js';
import type { MediaDetails } from '../../shared/types.js';
import { cachedResponse } from '../lib/cache.js';

const tmdbFallback = new TMDBProvider();

/** Strip quality/packaging noise like "(4K UHD)", "[HDR]", "2160p" so TMDB search matches. */
function cleanTitleForSearch(title: string): string {
  return title
    .replace(/\(.*?\)/g, ' ')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\b(4K|UHD|HDR|BluRay|Blu-Ray|WEB-DL|WEBRip|HDTV|HDRip|2160p|1080p|720p|480p|DUAL-AUDIO|HINDI-DUB|Season\s*\d+|S\d+\s*E\d+)\b/gi, ' ')
    .replace(/[-_|:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
/**
 * Enrich details from providers that don't ship cast/crew (stremio returns
 * only string names, dramachi/4khdhub/circleftp return nothing) by looking
 * the title up on TMDB and copying its credits (with profile photos).
 * This is what makes the "Cast & Crew" row show circular photos like the
 * reference instead of disappearing or showing initials-only avatars.
 */
async function enrichWithTmdbCredits(details: MediaDetails): Promise<MediaDetails> {
  try {
    if (Array.isArray((details as any).castMembers) && (details as any).castMembers.length > 0) {
      return details;
    }
    if (!details.title) return details;
    const typeHint = details.type === 'series' ? 'series' : details.type === 'movie' ? 'movie' : 'all';
    // Try raw title first, then a cleaned title (strips "(4K UHD)" etc.).
    let results = await tmdbFallback.search(details.title, 1, typeHint);
    const cleaned = cleanTitleForSearch(details.title);
    if ((!results || results.length === 0) && cleaned && cleaned.toLowerCase() !== details.title.toLowerCase() && cleaned.length >= 3) {
      results = await tmdbFallback.search(cleaned, 1, typeHint);
    }
    if (!results || results.length === 0) return details;
    // Prefer same type + same year match, otherwise first result.
    const pick =
      results.find((r) => r.type === details.type && details.year && r.year === details.year) ||
      results.find((r) => r.type === details.type) ||
      results[0];
    if (!pick) return details;
    const tmdbDetails = await tmdbFallback.details(pick.id);
    if (!tmdbDetails) return details;
    const out: MediaDetails = { ...details };
    if (Array.isArray((tmdbDetails as any).castMembers) && (tmdbDetails as any).castMembers.length > 0) {
      (out as any).castMembers = (tmdbDetails as any).castMembers;
    }
    if (Array.isArray((tmdbDetails as any).crewMembers) && (tmdbDetails as any).crewMembers.length > 0) {
      (out as any).crewMembers = (tmdbDetails as any).crewMembers;
    }
    if ((!out.cast || out.cast.length === 0) && Array.isArray((tmdbDetails as any).cast)) {
      out.cast = (tmdbDetails as any).cast;
    }
    if (!(out as any).director && (tmdbDetails as any).director) {
      (out as any).director = (tmdbDetails as any).director;
    }
    // Copy the official TMDB title logo too, so cards/slider show the name
    // poster instead of a plain text fallback when the original provider
    // doesn't ship logos.
    if (!(out as any).logo && (tmdbDetails as any).logo) {
      (out as any).logo = (tmdbDetails as any).logo;
    }
    return out;
  } catch (err) {
    console.warn('TMDB credits enrichment failed:', (err as any)?.message || err);
    return details;
  }
}

export function registerDetailsRoute(app: Express): void {
  app.get('/api/details/:provider/:id', async (req: Request, res: Response) => {
    try {
      const { provider: providerName, id } = req.params;
      const season = req.query.season ? parseInt(req.query.season as string, 10) : undefined;
      const reqUrl = req.originalUrl || req.url;

      const response = await cachedResponse(reqUrl, 1800, async () => {
        const p = getProvider(providerName);
        if (!p) {
          return new Response(
            JSON.stringify({ error: `Provider ${providerName} not found`, code: 'NOT_FOUND', status: 404 }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const details = await p.details(id, season);
        const enriched =
          providerName === 'anilist'
            ? (details as MediaDetails)
            : await enrichWithTmdbCredits(details as MediaDetails);
        return new Response(JSON.stringify(enriched), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      });

      res.status(response.status);
      response.headers.forEach((val, key) => res.setHeader(key, val));
      const body = await response.text();
      res.send(body);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_ERROR';
      res.status(status).json({ error: err.message || 'Details failed', code, status });
    }
  });
}
