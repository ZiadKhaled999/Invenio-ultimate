import type {
  MediaItem,
  MediaList,
  PublicAuthorListsResponse,
  PublicListResponse,
} from '../types.js';
import { slimMedia } from './profiles.js';
import { cloudMutation, getCloudToken } from './syncEngine.js';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  code?: string;
  /** True when the write was accepted locally and will be replayed by the outbox. */
  queued?: boolean;
}

/**
 * Custom lists are server-authoritative, but the last server snapshot is also
 * cached locally so a reload or an offline start shows the lists immediately
 * instead of an empty screen. Every successful fetch overwrites the cache.
 */
const inMemoryListsByProfile = new Map<string, MediaList[]>();
const listsListeners = new Set<() => void>();
const LISTS_CACHE_PREFIX = 'invenio_lists_cache:';

function readCachedLists(profileId: string): MediaList[] {
  try {
    const raw = localStorage.getItem(`${LISTS_CACHE_PREFIX}${profileId}`);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? (parsed as MediaList[]) : [];
  } catch {
    return [];
  }
}

function writeCachedLists(profileId: string, lists: MediaList[]): void {
  try {
    localStorage.setItem(`${LISTS_CACHE_PREFIX}${profileId}`, JSON.stringify(lists));
  } catch { /* storage unavailable — memory still works */ }
}

export function subscribeToLists(listener: () => void): () => void {
  listsListeners.add(listener);
  return () => listsListeners.delete(listener);
}

function emitListsChange(): void {
  listsListeners.forEach((fn) => fn());
}

export function getInMemoryLists(profileId: string | null | undefined): MediaList[] {
  if (!profileId) return [];
  if (!inMemoryListsByProfile.has(profileId)) {
    inMemoryListsByProfile.set(profileId, readCachedLists(profileId));
  }
  return inMemoryListsByProfile.get(profileId) ?? [];
}

export function setInMemoryLists(profileId: string, lists: MediaList[]): void {
  inMemoryListsByProfile.set(profileId, lists);
  writeCachedLists(profileId, lists);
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
  writeCachedLists(profileId, next);
  emitListsChange();
  return next;
}

function newListId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `list_${crypto.randomUUID()}`;
    }
  } catch { /* fall through */ }
  return `list_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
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
  const listId = newListId();
  const name = opts.name.trim() || 'Untitled list';
  const isPublic = Boolean(opts.isPublic);
  const result = await cloudMutation({
    path: '/api/lists/create',
    body: {
      profileId,
      id: listId,
      name,
      isPublic,
      ...(opts.initialItem ? { initialItem: slimMedia(opts.initialItem) } : {}),
    },
    key: `list-create:${listId}`,
    priority: 10,
    label: `Create list "${name}"`,
  });

  if (!result.ok) {
    return { ok: false, status: result.status, error: result.error || 'Failed to create list' };
  }

  // Prefer the server row; otherwise keep an optimistic local copy that the
  // outbox eventually persists (the id is client-generated, so they match).
  const serverList = result.body?.list as MediaList | undefined;
  const list: MediaList = serverList ?? {
    id: listId,
    name,
    isPublic,
    isFrozen: false,
    itemIds: opts.initialItem ? [opts.initialItem.id] : [],
    items: opts.initialItem ? [opts.initialItem] : [],
    createdAt: Date.now(),
  };
  updateInMemoryLists(profileId, (prev) =>
    prev.some((l) => l.id === list.id) ? prev.map((l) => (l.id === list.id ? list : l)) : [...prev, list],
  );
  return {
    ok: true,
    status: result.status,
    data: list,
    queued: result.queued || undefined,
  };
}

export async function setListVisibilityRemoteApi(
  profileId: string,
  listId: string,
  isPublic: boolean,
  confirmName?: string,
): Promise<ApiResult<MediaList>> {
  const result = await cloudMutation({
    path: '/api/lists/visibility',
    body: {
      profileId,
      listId,
      isPublic,
      ...(confirmName !== undefined ? { confirmName } : {}),
    },
    key: `list-visibility:${listId}`,
    priority: 10,
    label: 'List visibility',
  });

  if (!result.ok) {
    return { ok: false, status: result.status, error: result.error || 'Failed to update visibility', code: result.body?.code };
  }

  const serverList = result.body?.list as MediaList | undefined;
  const next = updateInMemoryLists(profileId, (prev) =>
    prev.map((l) => {
      if (l.id !== listId) return l;
      if (serverList) return serverList;
      const updated = { ...l, isPublic };
      if (!isPublic && updated.shareSlug) delete (updated as any).shareSlug;
      return updated;
    }),
  );
  const updated = serverList ?? next.find((l) => l.id === listId);
  if (!updated) return { ok: false, status: result.status, error: 'List not found locally' };
  return { ok: true, status: result.status, data: updated, queued: result.queued || undefined };
}

export async function renameListRemoteApi(
  profileId: string,
  listId: string,
  name: string,
): Promise<ApiResult<MediaList[]>> {
  const result = await cloudMutation({
    path: '/api/lists/rename',
    body: { profileId, listId, name },
    key: `list-rename:${listId}`,
    priority: 10,
    label: 'Rename list',
  });
  if (!result.ok) {
    return { ok: false, status: result.status, error: result.error || 'Failed to rename list' };
  }
  const next = updateInMemoryLists(profileId, (prev) =>
    prev.map((l) => (l.id === listId ? { ...l, name } : l)),
  );
  return { ok: true, status: result.status, data: next, queued: result.queued || undefined };
}

export async function deleteListRemoteApi(
  profileId: string,
  listId: string,
): Promise<ApiResult<MediaList[]>> {
  const result = await cloudMutation({
    path: '/api/lists/delete',
    body: { profileId, listId },
    key: `list-delete:${listId}`,
    priority: 10,
    label: 'Delete list',
  });
  if (!result.ok && result.status !== 404) {
    return { ok: false, status: result.status, error: result.error || 'Failed to delete list' };
  }
  const next = updateInMemoryLists(profileId, (prev) => prev.filter((l) => l.id !== listId));
  return { ok: true, status: result.status, data: next, queued: result.queued || undefined };
}

export async function addItemToListRemoteApi(
  profileId: string,
  listId: string,
  item: MediaItem,
): Promise<ApiResult<MediaList[]>> {
  const slim = slimMedia(item);
  const result = await cloudMutation({
    path: '/api/lists/item/add',
    body: { profileId, listId, media: slim },
    key: `list-add:${listId}:${slim.id}`,
    priority: 10,
    label: 'Add to list',
  });
  if (!result.ok) {
    return { ok: false, status: result.status, error: result.error || 'Failed to add item to list' };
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
  return { ok: true, status: result.status, data: next, queued: result.queued || undefined };
}

export async function removeItemFromListRemoteApi(
  profileId: string,
  listId: string,
  mediaId: string,
): Promise<ApiResult<MediaList[]>> {
  const result = await cloudMutation({
    path: '/api/lists/item/remove',
    body: { profileId, listId, mediaId },
    key: `list-remove:${listId}:${mediaId}`,
    priority: 10,
    label: 'Remove from list',
  });
  if (!result.ok && result.status !== 404) {
    return { ok: false, status: result.status, error: result.error || 'Failed to remove item from list' };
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
  return { ok: true, status: result.status, data: next, queued: result.queued || undefined };
}

export async function reorderListRemoteApi(
  profileId: string,
  listId: string,
  orderedItems: MediaItem[],
): Promise<ApiResult<MediaList[]>> {
  const orderedIds = orderedItems.map((m) => m.id);
  const result = await cloudMutation({
    path: '/api/lists/reorder',
    body: { profileId, listId, orderedMediaIds: orderedIds },
    key: `list-reorder:${listId}`,
    priority: 10,
    label: 'Reorder list',
  });
  if (!result.ok) {
    return { ok: false, status: result.status, error: result.error || 'Failed to save item order' };
  }
  const next = updateInMemoryLists(profileId, (prev) =>
    prev.map((l) =>
      l.id === listId
        ? { ...l, itemIds: orderedIds, items: orderedItems }
        : l,
    ),
  );
  return { ok: true, status: result.status, data: next, queued: result.queued || undefined };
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
