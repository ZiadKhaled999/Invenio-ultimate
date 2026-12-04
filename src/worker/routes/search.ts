import type { Express, Request, Response } from 'express';
import { enabledProviders, getProvider } from '../providers/registry.js';
import { cachedResponse } from '../lib/cache.js';
import { filterForAudience, isExplicitNsfwQuery } from '../lib/maturity.js';
import { normalizeMatchTitle, type AniListSearchMatch } from '../providers/anilist.js';
import { isAnimeMedia } from '../../shared/anime.js';
import { MediaItem, MaturityAudience } from '../../shared/types.js';

function stripInternalSearchFields(item: AniListSearchMatch | MediaItem): MediaItem {
  const { _matchTitles, _popularity, ...clean } = item as AniListSearchMatch;
  void _matchTitles;
  void _popularity;
  return clean;
}

function mergeTmdbAndAniList(
  query: string,
  tmdbItems: MediaItem[],
  aniItems: AniListSearchMatch[]
): MediaItem[] {
  if (aniItems.length === 0) return tmdbItems;
  if (tmdbItems.length === 0) return aniItems.map(stripInternalSearchFields);

  const qNorm = normalizeMatchTitle(query);

  // Build normalized lookup of TMDB results so identical anime already on TMDB aren't duplicated
  const tmdbNormalized = tmdbItems.map((item) => ({
    item,
    normTitle: normalizeMatchTitle(item.title || ''),
  }));

  const uniqueAniExactOrPrefix: MediaItem[] = [];
  const uniqueAniRest: MediaItem[] = [];

  for (const ani of aniItems) {
    const candidateNorms = Array.from(
      new Set(
        [ani.title, ...(ani._matchTitles || [])]
          .map((t) => normalizeMatchTitle(t || ''))
          .filter(Boolean)
      )
    );

    const matchedTmdb = tmdbNormalized.find(({ item, normTitle }) => {
      if (!normTitle || !candidateNorms.includes(normTitle)) return false;
      if (item.type !== ani.type) return false;
      if (ani.year && item.year && Math.abs(ani.year - item.year) <= 1) return true;
      return isAnimeMedia(item);
    });

    if (matchedTmdb) {
      // Mark matched TMDB anime entry cleanly so downstream player routes to AnimeEmbed
      if (matchedTmdb.item.isAnime === undefined) {
        matchedTmdb.item.isAnime = true;
      }
      continue;
    }

    const cleanAni = stripInternalSearchFields(ani);
    const isStrongMatch =
      qNorm.length >= 2 &&
      candidateNorms.some((t) => t === qNorm || t.startsWith(qNorm));

    if (isStrongMatch) {
      uniqueAniExactOrPrefix.push(cleanAni);
    } else {
      uniqueAniRest.push(cleanAni);
    }
  }

  // Keep TMDB exact/strong matches first (e.g. mainstream films/shows like "Inception"),
  // then surface strong unique AniList matches (OVAs, specials, sequels missing from TMDB),
  // followed by remaining TMDB results and remaining unique AniList items.
  const tmdbTopMatches: MediaItem[] = [];
  const tmdbOther: MediaItem[] = [];
  for (const entry of tmdbNormalized) {
    const isTmdbStrong =
      qNorm.length >= 2 &&
      (entry.normTitle === qNorm || entry.normTitle.startsWith(qNorm));
    if (isTmdbStrong) {
      tmdbTopMatches.push(entry.item);
    } else {
      tmdbOther.push(entry.item);
    }
  }

  return [...tmdbTopMatches, ...uniqueAniExactOrPrefix, ...tmdbOther, ...uniqueAniRest];
}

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
          providerName === 'anime' ||
          providerName.startsWith('genre-') ||
          !getProvider(providerName)
        ) {
          typeFilter = providerName;
          effectiveProvider = 'all';
        }

        const trimmedQ = q.trim();
        const isAnimeFilter = typeFilter === 'anime' || typeFilter.startsWith('anime-');
        const shouldIncludeAniList =
          trimmedQ.length > 0 &&
          (typeFilter === 'all' ||
            typeFilter === 'movie' ||
            typeFilter === 'series' ||
            isAnimeFilter);

        if (effectiveProvider === 'all' || !effectiveProvider) {
          const tmdbProvider = getProvider('tmdb');
          const anilistProvider = shouldIncludeAniList ? getProvider('anilist') : undefined;

          if (tmdbProvider || anilistProvider) {
            const [tmdbItems, aniItems] = await Promise.all([
              tmdbProvider && !isAnimeFilter
                ? tmdbProvider.search(q, page, typeFilter, audience, languages, countryIso).catch(() => [])
                : Promise.resolve([] as MediaItem[]),
              anilistProvider
                ? (anilistProvider
                    .search(trimmedQ, page, typeFilter, audience, languages, countryIso)
                    .catch(() => []) as Promise<AniListSearchMatch[]>)
                : Promise.resolve([] as AniListSearchMatch[]),
            ]);

            if (isAnimeFilter && tmdbProvider && aniItems.length < 10) {
              const tmdbFallbackAnime = await tmdbProvider
                .search(q, page, 'all', audience, languages, countryIso)
                .then((list) => list.filter((item) => isAnimeMedia(item)))
                .catch(() => []);
              items = mergeTmdbAndAniList(trimmedQ, tmdbFallbackAnime, aniItems);
            } else {
              items = mergeTmdbAndAniList(trimmedQ, tmdbItems, aniItems);
            }
          } else {
            const results = await Promise.all(
              enabledProviders().map((p) =>
                p.search(q, page, typeFilter, audience, languages, countryIso).catch(() => [])
              )
            );
            items = results.flat().map(stripInternalSearchFields);
          }
        } else {
          const p = getProvider(effectiveProvider);
          if (p) {
            const raw = await p.search(q, page, typeFilter, audience, languages, countryIso).catch(() => []);
            items = raw.map(stripInternalSearchFields);
          }
        }

        // Non-TMDB providers ignore the audience argument, so filter strictly here too.
        items = filterForAudience(items, audience, trimmedQ ? { requireStrictUncertified: true } : undefined);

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
