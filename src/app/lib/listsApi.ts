import type {
  MediaItem,
  MediaList,
  PublicAuthorListsResponse,
  PublicListResponse,
} from '../types.js';
import { getCloudToken, slimMedia } from './profiles.js';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  code?: string;
}

/**
 * Pure in-memory React state store for Custom Lists (ZERO localStorage persistence).
 * All list state is strictly server-authoritative and fetched live from Neon via API.
 */
const inMemoryListsByProfile = new Map<string, MediaList[]>();
const listsListeners = new Set<() => void>();

export function subscribeToLists(listener: () => void): () => void {
  listsListeners.add(listener);
  return () => listsListeners.delete(listener);
}

function emitListsChange(): void {
  listsListeners.forEach((fn) => fn());
}

export function getInMemoryLists(profileId: string | null | undefined): MediaList[] {
  if (!profileId) return [];
  return inMemoryListsByProfile.get(profileId) ?? [];
}

export function setInMemoryLists(profileId: string, lists: MediaList[]): void {
  inMemoryListsByProfile.set(profileId, lists);
  emitListsChange();
}

export function clearInMemoryLists(): void {
  inMemoryListsByProfile.clear();
  emitListsChange();
}

function updateInMemoryLists(
  profileId: string,
  updater: (prev: MediaList[]) => MediaList[],
): MediaList[] {
  const prev = getInMemoryLists(profileId);
  const next = updater(prev);
  inMemoryListsByProfile.set(profileId, next);
  emitListsChange();
  return next;
}

async function parseJsonSafe(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchProfileListsRemoteApi(profileId: string): Promise<ApiResult<MediaList[]>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch(`/api/lists?profileId=${encodeURIComponent(profileId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to load lists', code: body?.code };
    }
    const lists = Array.isArray(body?.lists) ? (body.lists as MediaList[]) : [];
    setInMemoryLists(profileId, lists);
    return { ok: true, status: res.status, data: lists };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error while loading lists' };
  }
}

export async function createListRemoteApi(
  profileId: string,
  opts: { name: string; isPublic?: boolean; initialItem?: MediaItem },
): Promise<ApiResult<MediaList>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch('/api/lists/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        profileId,
        name: opts.name,
        isPublic: Boolean(opts.isPublic),
        ...(opts.initialItem ? { initialItem: slimMedia(opts.initialItem) } : {}),
      }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok || !body?.list) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to create list', code: body?.code };
    }
    const created = body.list as MediaList;
    updateInMemoryLists(profileId, (prev) => [...prev, created]);
    return { ok: true, status: res.status, data: created };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error creating list' };
  }
}

export async function setListVisibilityRemoteApi(
  profileId: string,
  listId: string,
  isPublic: boolean,
  confirmName?: string,
): Promise<ApiResult<MediaList>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch('/api/lists/visibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        profileId,
        listId,
        isPublic,
        ...(confirmName !== undefined ? { confirmName } : {}),
      }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok || !body?.list) {
      return {
        ok: false,
        status: res.status,
        error: body?.error || 'Failed to update visibility',
        code: body?.code,
      };
    }
    const updated = body.list as MediaList;
    updateInMemoryLists(profileId, (prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
    return { ok: true, status: res.status, data: updated };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error updating visibility' };
  }
}

export async function renameListRemoteApi(
  profileId: string,
  listId: string,
  name: string,
): Promise<ApiResult<MediaList[]>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch('/api/lists/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId, listId, name }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to rename list' };
    }
    const next = updateInMemoryLists(profileId, (prev) =>
      prev.map((l) => (l.id === listId ? { ...l, name } : l)),
    );
    return { ok: true, status: res.status, data: next };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error renaming list' };
  }
}

export async function deleteListRemoteApi(
  profileId: string,
  listId: string,
): Promise<ApiResult<MediaList[]>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch('/api/lists/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId, listId }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to delete list' };
    }
    const next = updateInMemoryLists(profileId, (prev) => prev.filter((l) => l.id !== listId));
    return { ok: true, status: res.status, data: next };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error deleting list' };
  }
}

export async function addItemToListRemoteApi(
  profileId: string,
  listId: string,
  item: MediaItem,
): Promise<ApiResult<MediaList[]>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const slim = slimMedia(item);
    const res = await fetch('/api/lists/item/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId, listId, media: slim }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to add item to list' };
    }
    const next = updateInMemoryLists(profileId, (prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        const already = (l.items ?? []).some((m) => m.id === slim.id);
        if (already) return l;
        return {
          ...l,
          itemIds: [...(l.itemIds ?? []), slim.id],
          items: [...(l.items ?? []), slim],
        };
      }),
    );
    return { ok: true, status: res.status, data: next };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error adding item' };
  }
}

export async function removeItemFromListRemoteApi(
  profileId: string,
  listId: string,
  mediaId: string,
): Promise<ApiResult<MediaList[]>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch('/api/lists/item/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId, listId, mediaId }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to remove item from list' };
    }
    const next = updateInMemoryLists(profileId, (prev) =>
      prev.map((l) =>
        l.id === listId
          ? {
              ...l,
              itemIds: (l.itemIds ?? []).filter((id) => id !== mediaId),
              items: (l.items ?? []).filter((m) => m.id !== mediaId),
            }
          : l,
      ),
    );
    return { ok: true, status: res.status, data: next };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error removing item' };
  }
}

export async function reorderListRemoteApi(
  profileId: string,
  listId: string,
  orderedItems: MediaItem[],
): Promise<ApiResult<MediaList[]>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  const orderedIds = orderedItems.map((m) => m.id);
  try {
    const res = await fetch('/api/lists/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ profileId, listId, orderedMediaIds: orderedIds }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to save item order' };
    }
    const next = updateInMemoryLists(profileId, (prev) =>
      prev.map((l) =>
        l.id === listId
          ? { ...l, itemIds: orderedIds, items: orderedItems }
          : l,
      ),
    );
    return { ok: true, status: res.status, data: next };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error saving order' };
  }
}

export async function fetchListStatsRemoteApi(
  listId: string,
  profileId: string,
): Promise<ApiResult<{ remixCount: number; isPublic: boolean; isFrozen: boolean }>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  try {
    const res = await fetch(
      `/api/lists/${encodeURIComponent(listId)}/stats?profileId=${encodeURIComponent(profileId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      },
    );
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to fetch list stats' };
    }
    const count = Number(body?.remixCount ?? 0);
    updateInMemoryLists(profileId, (prev) =>
      prev.map((l) =>
        l.id === listId
          ? {
              ...l,
              remixCount: count,
              isPublic: typeof body?.isPublic === 'boolean' ? body.isPublic : l.isPublic,
              isFrozen: typeof body?.isFrozen === 'boolean' ? body.isFrozen : l.isFrozen,
            }
          : l,
      ),
    );
    return {
      ok: true,
      status: res.status,
      data: {
        remixCount: count,
        isPublic: Boolean(body?.isPublic),
        isFrozen: Boolean(body?.isFrozen),
      },
    };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error loading stats' };
  }
}

export async function fetchPublicListRemoteApi(
  slug: string,
  viewerProfileId?: string | null,
): Promise<ApiResult<PublicListResponse>> {
  try {
    const token = await getCloudToken();
    const qs = viewerProfileId ? `?profileId=${encodeURIComponent(viewerProfileId)}` : '';
    const res = await fetch(`/api/public/lists/${encodeURIComponent(slug)}${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      cache: 'no-store',
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'List not found' };
    }
    return { ok: true, status: res.status, data: body as PublicListResponse };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Failed to load shared list' };
  }
}

export async function fetchAuthorPublicListsRemoteApi(
  authorProfileId: string,
  viewerProfileId?: string | null,
): Promise<ApiResult<PublicAuthorListsResponse>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in to view creator public lists' };
  }
  try {
    const qs = viewerProfileId ? `?profileId=${encodeURIComponent(viewerProfileId)}` : '';
    const res = await fetch(`/api/public/authors/${encodeURIComponent(authorProfileId)}/lists${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return { ok: false, status: res.status, error: body?.error || 'Could not load author lists' };
    }
    return { ok: true, status: res.status, data: body as PublicAuthorListsResponse };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error loading author lists' };
  }
}

export async function remixPublicListRemoteApi(
  slug: string,
  targetProfileId: string,
): Promise<ApiResult<MediaList>> {
  const token = await getCloudToken();
  if (!token) {
    return { ok: false, status: 401, error: 'Sign in to remix lists' };
  }
  try {
    const res = await fetch(`/api/public/lists/${encodeURIComponent(slug)}/remix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ targetProfileId }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok || !body?.list) {
      return { ok: false, status: res.status, error: body?.error || 'Failed to remix list' };
    }
    const remixed = body.list as MediaList;
    updateInMemoryLists(targetProfileId, (prev) => [...prev, remixed]);
    return { ok: true, status: res.status, data: remixed };
  } catch (err: any) {
    return { ok: false, status: 0, error: err?.message || 'Network error remixing list' };
  }
}

export function buildPublicListUrl(slug: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://invenio-ultimate.pages.dev';
  return `${origin}/l/${encodeURIComponent(slug)}`;
}
