import { MediaItem } from '../shared/types.js';

const WATCHLIST_KEY = 'cinebox_watchlist';
const HISTORY_KEY = 'cinebox_history';

export interface WatchHistoryItem {
  media: MediaItem;
  currentTime: number;
  duration: number;
  lastWatchedAt: number;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export const getWatchlist = (): MediaItem[] => {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
};

export const isInWatchlist = (id: string): boolean => {
  const list = getWatchlist();
  return list.some(item => item.id === id);
};

export const toggleWatchlist = (media: MediaItem): boolean => {
  const list = getWatchlist();
  const exists = list.some(item => item.id === media.id);
  let updated: MediaItem[];
  if (exists) {
    updated = list.filter(item => item.id !== media.id);
  } else {
    updated = [media, ...list];
  }
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(updated));
  } catch (e) {}
  return !exists;
};

export const getWatchHistory = (): WatchHistoryItem[] => {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
};

export const saveWatchProgress = (
  media: MediaItem,
  currentTime: number,
  duration: number,
  episodeId?: string,
  seasonNumber?: number,
  episodeNumber?: number
): void => {
  if (!media || !duration || duration <= 0) return;
  const history = getWatchHistory();
  const filtered = history.filter(h => h.media.id !== media.id || (episodeId && h.episodeId !== episodeId));
  
  const newItem: WatchHistoryItem = {
    media,
    currentTime,
    duration,
    lastWatchedAt: Date.now(),
    episodeId,
    seasonNumber,
    episodeNumber
  };

  const updated = [newItem, ...filtered].slice(0, 20); // Keep last 20 items
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch (e) {}
};
