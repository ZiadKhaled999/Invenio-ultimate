import { useCallback, useEffect, useState } from 'react';
import type { MediaItem, MediaList } from '../types.js';
import {
  getProfileData,
  saveProfileData,
  subscribeToProfiles,
  createList,
  deleteList,
  renameList,
  addItemToList,
  removeItemFromList,
  getListItems,
  getAllLists,
  type Profile,
  type ProfileData,
  type ProfileSettings,
} from '../lib/profiles.js';

/**
 * Per-profile collections. Every hook instance is scoped to one profile id, so
 * two profiles watching at once can never see each other's watchlist or likes.
 */
export function useProfileCollections(profileId: string | null | undefined) {
  const [data, setData] = useState<ProfileData>(() => getProfileData(profileId ?? null));

  useEffect(() => {
    setData(getProfileData(profileId ?? null));
  }, [profileId]);

  // Another surface (profile gate, another tab) mutated this profile's data.
  useEffect(() => subscribeToProfiles(() => setData(getProfileData(profileId ?? null))), [profileId]);

  const persist = useCallback(
    (next: ProfileData) => {
      setData(next);
      if (profileId) saveProfileData(profileId, next);
    },
    [profileId]
  );

  const isInWatchlist = useCallback(
    (id: string) => data.watchlist.some((item) => item.id === id),
    [data.watchlist]
  );

  const isLiked = useCallback((id: string) => data.likes.some((item) => item.id === id), [data.likes]);

  const toggleWatchlist = useCallback(
    (item: MediaItem) => {
      if (!profileId) return;
      // Re-read fresh data to avoid lost updates from stale closure `data`.
      const fresh = getProfileData(profileId);
      const exists = fresh.watchlist.some((i) => i.id === item.id);
      persist({
        ...fresh,
        watchlist: exists ? fresh.watchlist.filter((i) => i.id !== item.id) : [item, ...fresh.watchlist],
      });
    },
    [persist, profileId]
  );

  const toggleLike = useCallback(
    (item: MediaItem) => {
      if (!profileId) return;
      const fresh = getProfileData(profileId);
      const exists = fresh.likes.some((i) => i.id === item.id);
      persist({
        ...fresh,
        likes: exists ? fresh.likes.filter((i) => i.id !== item.id) : [item, ...fresh.likes],
      });
    },
    [persist, profileId]
  );

  const updateSettings = useCallback(
    (patch: Partial<ProfileSettings>) => {
      if (!profileId) return;
      const fresh = getProfileData(profileId);
      persist({ ...fresh, settings: { ...fresh.settings, ...patch } });
    },
    [persist, profileId]
  );

  const removeFromWatchlist = useCallback(
    (id: string) => {
      if (!profileId) return;
      const fresh = getProfileData(profileId);
      persist({ ...fresh, watchlist: fresh.watchlist.filter((i) => i.id !== id) });
    },
    [persist, profileId]
  );

  // List management (guard null profileId — no-ops without an active profile)
  const lists = data.lists;
  const createNewList = useCallback(
    (name: string) => {
      if (!profileId) throw new Error('No active profile');
      return createList(profileId, name);
    },
    [profileId]
  );
  const deleteListById = useCallback(
    (listId: string) => {
      if (!profileId) return [];
      return deleteList(profileId, listId);
    },
    [profileId]
  );
  const renameListById = useCallback(
    (listId: string, name: string) => {
      if (!profileId) return [];
      return renameList(profileId, listId, name);
    },
    [profileId]
  );
  const addItemToListById = useCallback(
    (listId: string, item: MediaItem | string) => {
      if (!profileId) return [];
      return addItemToList(profileId, listId, item);
    },
    [profileId]
  );
  const removeItemFromListById = useCallback(
    (listId: string, itemId: string) => {
      if (!profileId) return [];
      return removeItemFromList(profileId, listId, itemId);
    },
    [profileId]
  );
  const getItemsInList = useCallback(
    (listId: string) => {
      if (!profileId) return [];
      return getListItems(profileId, listId);
    },
    [profileId]
  );

  return {
    watchlist: data.watchlist,
    likes: data.likes,
    settings: data.settings,
    continueWatching: data.continueWatching,
    lists,
    isInWatchlist,
    isLiked,
    toggleWatchlist,
    toggleLike,
    updateSettings,
    removeFromWatchlist,
    createNewList,
    deleteListById,
    renameListById,
    addItemToListById,
    removeItemFromListById,
    getItemsInList,
  };
}

/** Aggregate view of a profile used by the profile switcher cards. */
export function useProfileSummary(profile: Profile | null) {
  const [data, setData] = useState<ProfileData>(() => getProfileData(profile?.id ?? null));

  useEffect(() => {
    setData(getProfileData(profile?.id ?? null));
  }, [profile?.id]);

  useEffect(
    () => subscribeToProfiles(() => setData(getProfileData(profile?.id ?? null))),
    [profile?.id]
  );

  return {
    watchlistCount: data.watchlist.length,
    likesCount: data.likes.length,
  };
}
