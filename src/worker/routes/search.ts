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

function matchesQueryTokens(normText: string, qNorm: string, qTokens: string[]): boolean {
  if (!normText || !qNorm) return false;
  if (normText.includes(qNorm)) return true;
  if (qTokens.length >= 2) {
    return qTokens.every((tok) => normText.includes(tok));
  }
  return false;
}

function mergeTmdbAndAniList(
  query: string,
  tmdbItems: MediaItem[],
  aniItems: AniListSearchMatch[]
): MediaItem[] {
  if (aniItems.length === 0) return tmdbItems;
  if (tmdbItems.length === 0) return aniItems.map(stripInternalSearchFields);

  const qNorm = normalizeMatchTitle(query);
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 2);

  // Build normalized lookup of TMDB results so identical anime already on TMDB aren't duplicated
  const tmdbNormalized = tmdbItems.map((item) => ({
    item,
    normTitle: normalizeMatchTitle(item.title || ''),
  }));

  const aniTier1: MediaItem[] = [];
  const aniTier2: MediaItem[] = [];
  const aniTier3: MediaItem[] = [];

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
    if (qNorm.length >= 2 && candidateNorms.some((t) => t === qNorm || t.startsWith(qNorm))) {
      aniTier1.push(cleanAni);
    } else if (qNorm.length >= 2 && candidateNorms.some((t) => matchesQueryTokens(t, qNorm, qTokens))) {
      aniTier2.push(cleanAni);
    } else {
      aniTier3.push(cleanAni);
    }
  }

  const tmdbTier1: MediaItem[] = [];
  const tmdbTier2: MediaItem[] = [];
  const tmdbTier3: MediaItem[] = [];
  for (const entry of tmdbNormalized) {
    if (qNorm.length >= 2 && (entry.normTitle === qNorm || entry.normTitle.startsWith(qNorm))) {
      tmdbTier1.push(entry.item);
    } else if (qNorm.length >= 2 && matchesQueryTokens(entry.normTitle, qNorm, qTokens)) {
      tmdbTier2.push(entry.item);
    } else {
      tmdbTier3.push(entry.item);
    }
  }

  return [...tmdbTier1, ...aniTier1, ...tmdbTier2, ...aniTier2, ...tmdbTier3, ...aniTier3];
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
        const isAnimeCategoryFeed = typeFilter.startsWith('anime-');
        const isAnimeSearchOnly = typeFilter === 'anime';
        const isTextSearchAnimeEligible =
          trimmedQ.length > 0 &&
          (typeFilter === 'all' ||
            typeFilter === 'movie' ||
            typeFilter === 'series' ||
            isAnimeSearchOnly ||
            isAnimeCategoryFeed);

        if (effectiveProvider === 'all' || !effectiveProvider) {
          const tmdbProvider = getProvider('tmdb');
          const anilistProvider = getProvider('anilist');

          if (trimmedQ.length === 0) {
            // Home browse rows & hero feeds (e.g. trending, upcoming, anime-trending, anime-upcoming, etc.)
            const shouldSupplementHomeWithAniList =
              Boolean(anilistProvider) &&
              isAnimeCategoryFeed &&
              typeFilter !== 'anime-ghibli';

            const [tmdbItems, aniHomeItems] = await Promise.all([
              tmdbProvider
                ? tmdbProvider.search('', page, typeFilter, audience, languages, countryIso).catch(() => [])
                : Promise.resolve([] as MediaItem[]),
              shouldSupplementHomeWithAniList && anilistProvider
                ? (anilistProvider
                    .search('', page, typeFilter, audience, languages, countryIso)
                    .catch(() => []) as Promise<AniListSearchMatch[]>)
                : Promise.resolve([] as AniListSearchMatch[]),
            ]);

            if (isAnimeCategoryFeed && aniHomeItems.length > 0) {
              // Keep TMDB hero slides (8 max) & Ghibli exact; supplement anime-upcoming and sparse feeds with AniList
              if (typeFilter === 'anime-trending') {
                if (tmdbItems.length >= 8) {
                  items = tmdbItems;
                } else {
                  items = mergeTmdbAndAniList('', tmdbItems, aniHomeItems).slice(0, 8);
                }
              } else {
                items = mergeTmdbAndAniList('', tmdbItems, aniHomeItems);
              }
            } else {
              items = tmdbItems;
            }
          } else if (tmdbProvider || anilistProvider) {
            // Active text search
            const [tmdbItems, aniItems] = await Promise.all([
              tmdbProvider
                ? tmdbProvider
                    .search(
                      trimmedQ,
                      page,
                      isAnimeSearchOnly || isAnimeCategoryFeed ? 'all' : typeFilter,
                      audience,
                      languages,
                      countryIso
                    )
                    .then((list) =>
                      isAnimeSearchOnly || isAnimeCategoryFeed ? list.filter((item) => isAnimeMedia(item)) : list
                    )
                    .catch(() => [])
                : Promise.resolve([] as MediaItem[]),
              isTextSearchAnimeEligible && anilistProvider
                ? (anilistProvider
                    .search(trimmedQ, page, typeFilter, audience, languages, countryIso)
                    .catch(() => []) as Promise<AniListSearchMatch[]>)
                : Promise.resolve([] as AniListSearchMatch[]),
            ]);

            items = mergeTmdbAndAniList(trimmedQ, tmdbItems, aniItems);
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
