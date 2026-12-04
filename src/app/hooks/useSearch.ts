import { useState, useEffect, useCallback } from 'react';
import { fetchSearch } from '../lib/api.js';
import { filterForAudience } from '../lib/maturity.js';
import type { MediaItem, MaturityAudience } from '../types.js';

// Deterministic seeded shuffle function using LCG algorithm
function seededShuffle<T>(array: T[], seed: number): T[] {
  const shuffled = [...array];
  if (shuffled.length <= 1) return shuffled;
  
  let m = shuffled.length;
  let t;
  let i;
  let currentSeed = seed;

  while (m) {
    // Standard Linear Congruential Generator parameters
    currentSeed = (currentSeed * 9301 + 49297) % 233280;
    const rnd = currentSeed / 233280;
    i = Math.floor(rnd * m--);
    t = shuffled[m];
    shuffled[m] = shuffled[i];
    shuffled[i] = t;
  }
  return shuffled;
}

export function useSearch(
  query: string,
  selectedGenre = 'all',
  audience: MaturityAudience = 'mature',
  languages: string[] = [],
  countryIso = ''
) {
  const languagesKey = languages.join(',');
  const [allItems, setAllItems] = useState<MediaItem[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(true);

  // Random session bucket from 0 to 9 to show 10 different home feed feeds across users
  const [bucketSeed, setBucketSeed] = useState<number>(() => {
    try {
      const saved = sessionStorage.getItem('invenio_feed_bucket_seed');
      if (saved !== null) {
        return parseInt(saved, 10);
      }
      const val = Math.floor(Math.random() * 10);
      sessionStorage.setItem('invenio_feed_bucket_seed', val.toString());
      return val;
    } catch {
      return Math.floor(Math.random() * 10);
    }
  });

  // Automatically rotate/update the feed seed every 3 minutes (180,000ms) for high freshness
  useEffect(() => {
    if (query !== '') return;

    const interval = setInterval(() => {
      setBucketSeed((prev) => {
        const nextSeed = (prev + 1) % 10;
        try {
          sessionStorage.setItem('invenio_feed_bucket_seed', nextSeed.toString());
        } catch {}
        return nextSeed;
      });
    }, 180000); // 3 minutes

    return () => clearInterval(interval);
  }, [query]);

  // Reset catalog when query, genre, profile audience or countryIso changes
  useEffect(() => {
    setAllItems([]);
    setItems([]);
    setPage(1);
    setHasMore(true);
  }, [query, selectedGenre, audience, languagesKey, countryIso]);

  // Initial load effect
  useEffect(() => {
    let isCancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchSearch(query, selectedGenre, 1, 'all', audience, languages, countryIso);
        if (!isCancelled) {
          // Filter again locally so a kids profile never sees a mature title.
          const fetched = filterForAudience(res.items || [], audience);
          setAllItems(fetched);
          setHasMore(fetched.length > 0);
        }
      } catch (err: any) {
        if (!isCancelled) {
          setError(err.message || 'Search failed');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    if (query === '') {
      load();
      return () => {
        isCancelled = true;
      };
    }

    const timer = setTimeout(load, 250);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [query, selectedGenre, audience, languagesKey, countryIso]);

  // Real-time pagination loader triggers on scroll matches
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    setLoadingMore(true);
    const nextPage = page + 1;

    try {
      const res = await fetchSearch(query, selectedGenre, nextPage, 'all', audience, languages, countryIso);
      const newItems = filterForAudience(res.items || [], audience);
      if (newItems.length === 0) {
        setHasMore(false);
      } else {
        setAllItems(prev => {
          const seen = new Set(prev.map(i => i.id));
          const uniqueNew = newItems.filter(i => !seen.has(i.id));
          return [...prev, ...uniqueNew];
        });
        setPage(nextPage);
      }
    } catch (e) {
      console.warn('Infinite scroll page fetch exception:', e);
    } finally {
      setLoadingMore(false);
    }
  }, [page, loading, loadingMore, hasMore, query, selectedGenre, audience, languagesKey, countryIso]);

  // Dynamic filtering and seeded bucket shuffling of currently loaded items
  useEffect(() => {
    let baseItems = filterForAudience(allItems, audience);

    // Apply shuffle bucket only to the main feed/genres (not during active text search queries)
    if (query === '' && baseItems.length > 0) {
      baseItems = seededShuffle(baseItems, bucketSeed);
    }

    // Since we now fetch specifically based on category/genre from the server, 
    // we use baseItems directly for standard, kdrama, and genre feeds
    const cleanGenre = selectedGenre.replace(/^genre-/, '').toLowerCase();
    
    if (
      selectedGenre === 'all' || 
      selectedGenre === 'series' || 
      selectedGenre === 'movie' || 
      selectedGenre === 'anime' ||
      selectedGenre === 'kdrama' ||
      selectedGenre.startsWith('anime-') ||
      selectedGenre.startsWith('genre-')
    ) {
      setItems(baseItems);
    } else if (selectedGenre === 'new') {
      setItems(baseItems.filter(item => (item.year && item.year >= 2020) || (item.rating && item.rating >= 8.3)));
    } else {
      const filtered = baseItems.filter(item => {
        const genreList = (item.genre || []).map(g => g.toLowerCase());
        return genreList.includes(cleanGenre) || genreList.some(g => g.includes(cleanGenre));
      });
      setItems(filtered.length > 0 ? filtered : baseItems);
    }
  }, [allItems, selectedGenre, bucketSeed, query, audience]);

  return { items, loading, loadingMore, error, hasMore, loadMore };
}
