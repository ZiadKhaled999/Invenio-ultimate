import { useCallback, useEffect, useState } from 'react';
import type { MediaItem, MediaList } from '../types.js';
import {
  getProfileData,
  saveProfileData,
  subscribeToProfiles,
  toggleWatchlistRemote,
  saveProfileSettingsRemote,
  type Profile,
  type ProfileData,
  type ProfileSettings,
} from '../lib/profiles.js';
import {
  addItemToListRemoteApi,
  createListRemoteApi,
  deleteListRemoteApi,
  fetchListStatsRemoteApi,
  fetchProfileListsRemoteApi,
  getInMemoryLists,
  removeItemFromListRemoteApi,
  renameListRemoteApi,
  reorderListRemoteApi,
  setListVisibilityRemoteApi,
  subscribeToLists,
  type ApiResult,
} from '../lib/listsApi.js';

/**
 * Per-profile collections. Custom lists are 100% server-authoritative in React state
 * (zero localStorage persistence or offline queue).
 */
export function useProfileCollections(profileId: string | null | undefined) {
  const [data, setData] = useState<ProfileData>(() => getProfileData(profileId ?? null));
  const [lists, setLists] = useState<MediaList[]>(() => getInMemoryLists(profileId));
  const [listsLoading, setListsLoading] = useState<boolean>(false);

  useEffect(() => {
    setData(getProfileData(profileId ?? null));
    setLists(getInMemoryLists(profileId));
  }, [profileId]);

  const refreshLists = useCallback(async (): Promise<MediaList[]> => {
    if (!profileId) return [];
    setListsLoading(true);
    try {
      const res = await fetchProfileListsRemoteApi(profileId);
      if (res.ok && res.data) {
        setLists(res.data);
        return res.data;
      }
      return getInMemoryLists(profileId);
    } finally {
      setListsLoading(false);
    }
  }, [profileId]);

  // Fetch custom lists live from Neon whenever active profileId changes
  useEffect(() => {
    if (!profileId) {
      setLists([]);
      return;
    }
    void refreshLists();
  }, [profileId, refreshLists]);

  useEffect(() => subscribeToProfiles(() => setData(getProfileData(profileId ?? null))), [profileId]);
  useEffect(() => subscribeToLists(() => setLists(getInMemoryLists(profileId))), [profileId]);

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

  const toggleWatchlist = useCallback(
    (item: MediaItem) => {
      if (!profileId) return;
      const fresh = getProfileData(profileId);
      const exists = fresh.watchlist.some((i) => i.id === item.id);
      persist({
        ...fresh,
        watchlist: exists ? fresh.watchlist.filter((i) => i.id !== item.id) : [item, ...fresh.watchlist],
      });
      void toggleWatchlistRemote(profileId, item, exists ? 'remove' : 'add');
    },
    [persist, profileId]
  );

  const updateSettings = useCallback(
    (patch: Partial<ProfileSettings>) => {
      if (!profileId) return;
      const fresh = getProfileData(profileId);
      persist({ ...fresh, settings: { ...fresh.settings, ...patch } });
      void saveProfileSettingsRemote(profileId, patch);
    },
    [persist, profileId]
  );

  const removeFromWatchlist = useCallback(
    (id: string) => {
      if (!profileId) return;
      const fresh = getProfileData(profileId);
      persist({ ...fresh, watchlist: fresh.watchlist.filter((i) => i.id !== id) });
      void toggleWatchlistRemote(profileId, { id, provider: 'tmdb', title: '', type: 'movie' }, 'remove');
    },
    [persist, profileId]
  );

  // ---- Server-authoritative Custom List actions ----
  const createNewList = useCallback(
    async (
      name: string,
      opts?: { isPublic?: boolean; initialItem?: MediaItem },
    ): Promise<ApiResult<MediaList>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await createListRemoteApi(profileId, {
        name,
        isPublic: opts?.isPublic,
        initialItem: opts?.initialItem,
      });
    },
    [profileId]
  );

  const setListVisibility = useCallback(
    async (
      listId: string,
      isPublic: boolean,
      confirmName?: string,
    ): Promise<ApiResult<MediaList>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await setListVisibilityRemoteApi(profileId, listId, isPublic, confirmName);
    },
    [profileId]
  );

  const deleteListById = useCallback(
    async (listId: string): Promise<ApiResult<MediaList[]>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await deleteListRemoteApi(profileId, listId);
    },
    [profileId]
  );

  const renameListById = useCallback(
    async (listId: string, name: string): Promise<ApiResult<MediaList[]>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await renameListRemoteApi(profileId, listId, name);
    },
    [profileId]
  );

  const addItemToListById = useCallback(
    async (listId: string, item: MediaItem): Promise<ApiResult<MediaList[]>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await addItemToListRemoteApi(profileId, listId, item);
    },
    [profileId]
  );

  const removeItemFromListById = useCallback(
    async (listId: string, itemId: string): Promise<ApiResult<MediaList[]>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await removeItemFromListRemoteApi(profileId, listId, itemId);
    },
    [profileId]
  );

  const reorderListItemsById = useCallback(
    async (listId: string, orderedItems: MediaItem[]): Promise<ApiResult<MediaList[]>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await reorderListRemoteApi(profileId, listId, orderedItems);
    },
    [profileId]
  );

  const refreshListStatsById = useCallback(
    async (listId: string): Promise<ApiResult<{ remixCount: number; isPublic: boolean; isFrozen: boolean }>> => {
      if (!profileId) return { ok: false, status: 400, error: 'No active profile' };
      return await fetchListStatsRemoteApi(listId, profileId);
    },
    [profileId]
  );

  const getItemsInList = useCallback(
    (listId: string): MediaItem[] => {
      const list = lists.find((l) => l.id === listId);
      if (!list) return [];
      return Array.isArray(list.items) ? [...list.items] : [];
    },
    [lists]
  );

  return {
    watchlist: data.watchlist,
    settings: data.settings,
    continueWatching: data.continueWatching,
    lists,
    listsLoading,
    refreshLists,
    isInWatchlist,
    toggleWatchlist,
    updateSettings,
    removeFromWatchlist,
    createNewList,
    setListVisibility,
    deleteListById,
    renameListById,
    addItemToListById,
    removeItemFromListById,
    reorderListItemsById,
    refreshListStatsById,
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
  };
}
