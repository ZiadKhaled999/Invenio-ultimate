import { useState, useEffect } from 'react';
import type { MediaItem } from '../types.js';

const WATCHLIST_KEY = 'invenio_watchlist';

export function useWatchlist() {
  const [watchlist, setWatchlist] = useState<MediaItem[]>(() => {
    try {
      const raw = localStorage.getItem(WATCHLIST_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch (e) {}
  }, [watchlist]);

  const isInWatchlist = (id: string): boolean => {
    return watchlist.some((item) => item.id === id);
  };

  const toggleWatchlist = (item: MediaItem) => {
    setWatchlist((prev) => {
      const exists = prev.some((i) => i.id === item.id);
      if (exists) {
        return prev.filter((i) => i.id !== item.id);
      } else {
        return [item, ...prev];
      }
    });
  };

  return { watchlist, isInWatchlist, toggleWatchlist };
}
