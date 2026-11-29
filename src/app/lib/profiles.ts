/**
 * Single source of truth for profiles and everything owned by a profile.
 *
 * Every profile is a fully separate account surface: its own watchlist, its own
 * settings, its own maturity gate. Nothing is shared between profiles —
 * switching profiles swaps the entire data set.
 */
import type { MediaItem, MaturityAudience } from '../types.js';
import type { AvatarConfig } from './dicebear.js';

export interface Profile {
  id: string;
  name: string;
  /**
   * Rendered avatar. DiceBear profiles store an SVG data URI produced by
   * `renderAvatar`; profiles that have never been customised keep a bundled PNG.
   */
  avatar: string;
  /** Kids profiles only ever see PG-or-lower titles. Exactly one always exists. */
  isKids?: boolean;
  /** 4-digit PIN lock for switching into a profile. */
  pin?: string;
  /** Hashed PIN (never store plaintext). */
  pinHash?: string;
  /** DiceBear style + options, so the mascot can be rebuilt at any size. */
  avatarConfig?: AvatarConfig;
  /** Onboarding taste picks associated with this profile. */
  tasteFavorites?: string[];
}

export interface ProfileSettings {
  autoplay: boolean;
  autoplayNext: boolean;
  matureAudio: boolean;
  language: string;
  subtitles: boolean;
}

export interface MediaList {
  id: string;
  name: string;
  itemIds: string[];
  /** Full item snapshots — lists are independent from the watchlist. */
  items: MediaItem[];
  createdAt: number;
}

export interface ProfileData {
  watchlist: MediaItem[];
  settings: ProfileSettings;
  continueWatching: MediaItem[];
  lists: MediaList[];
}

const PROFILES_KEY = 'invenio_profiles';
const ACTIVE_KEY = 'invenio_active_profile';
const DATA_PREFIX = 'invenio_profile_data:';
const ONBOARDING_KEY = 'invenio_onboarding';

/** Netflix caps a household at six members. */
export const MAX_PROFILES = 6;
export const MIN_PROFILES = 1;

/** Household rule: exactly one kids profile (5 normal + 1 kids). */
export const MAX_KIDS_PROFILES = 1;
export const MAX_ADULT_PROFILES = MAX_PROFILES - MAX_KIDS_PROFILES;

export const PROFILE_AVATARS = ['/oti.png', '/oti2.png', '/oti3.png', '/oti4.png'];

const DEFAULT_SETTINGS: ProfileSettings = {
  autoplay: true,
  autoplayNext: true,
  matureAudio: false,
  language: 'English',
  subtitles: false,
};

export const DEFAULT_PROFILES: Profile[] = [
  { id: 'p1', name: 'Alex', avatar: '/oti.png' },
  { id: 'p2', name: 'Sarah', avatar: '/oti2.png' },
  { id: 'p3', name: 'Kids', avatar: '/oti3.png', isKids: true },
  { id: 'p4', name: 'Taylor', avatar: '/oti4.png' },
  { id: 'p5', name: 'Jordan', avatar: '/oti.png' },
  { id: 'p6', name: 'Guest', avatar: '/oti2.png' },
];

/* ------------------------------------------------------------------ *
 * Storage helpers
 * ------------------------------------------------------------------ */

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked — profile state simply won't persist.
  }
}

/**
 * Strip heavy MediaDetails arrays (`episodes`, `castMembers`, `crewMembers`,
 * `videos`, `posters`, `backdrops`, `reviews`, `recommendations`) so synced
 * payloads stay small and never exceed browser or server size caps.
 */
export function slimMedia<T extends MediaItem>(m: T): T {
  if (!m || typeof m !== 'object') return m;
  const src = m as unknown as Record<string, unknown>;
  const slim: Record<string, unknown> = {
    id: String(src.id ?? ''),
    provider: String(src.provider ?? 'tmdb'),
    title: String(src.title ?? ''),
    type: src.type === 'series' ? 'series' : 'movie',
  };
  if (src.poster !== undefined) slim.poster = src.poster;
  if (src.banner !== undefined) slim.banner = src.banner;
  if (src.backdrop !== undefined) slim.backdrop = src.backdrop;
  if (src.logo !== undefined) slim.logo = src.logo;
  if (typeof src.overview === 'string' && src.overview.length > 0) {
    slim.overview = src.overview.length > 600 ? src.overview.slice(0, 600) : src.overview;
  }
  if (src.year !== undefined) slim.year = src.year;
  if (src.rating !== undefined) slim.rating = src.rating;
  if (Array.isArray(src.genre)) slim.genre = src.genre;
  if (Array.isArray(src.genreIds)) slim.genreIds = src.genreIds;
  if (src.imdbId !== undefined) slim.imdbId = src.imdbId;
  if (src.seasonsCount !== undefined) slim.seasonsCount = src.seasonsCount;
  if (src.episodesCount !== undefined) slim.episodesCount = src.episodesCount;
  if (src.trailerKey !== undefined) slim.trailerKey = src.trailerKey;
  if (src.trailerUrl !== undefined) slim.trailerUrl = src.trailerUrl;
  if (src.adult !== undefined) slim.adult = Boolean(src.adult);
  if (src.certification !== undefined) slim.certification = src.certification;
  if (src.releaseDate !== undefined) slim.releaseDate = src.releaseDate;
  if (src.originalLanguage !== undefined) slim.originalLanguage = src.originalLanguage;
  if (src.originCountry !== undefined) slim.originCountry = src.originCountry;
  if (src.runtime !== undefined) slim.runtime = src.runtime;
  // ContinueWatching progress fields if present
  if (typeof src.currentTime === 'number' && Number.isFinite(src.currentTime)) {
    slim.currentTime = Math.max(0, Math.round(src.currentTime));
  }
  if (typeof src.duration === 'number' && Number.isFinite(src.duration)) {
    slim.duration = Math.max(0, Math.round(src.duration));
  }
  if (src.episodeId !== undefined) slim.episodeId = String(src.episodeId);
  if (typeof src.seasonNumber === 'number' && Number.isFinite(src.seasonNumber)) {
    slim.seasonNumber = Math.round(src.seasonNumber);
  }
  if (typeof src.episodeNumber === 'number' && Number.isFinite(src.episodeNumber)) {
    slim.episodeNumber = Math.round(src.episodeNumber);
  }
  if (typeof src.lastWatchedAt === 'number' && Number.isFinite(src.lastWatchedAt)) {
    slim.lastWatchedAt = Math.round(src.lastWatchedAt);
  }
  return slim as unknown as T;
}

let cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;
let cloudSyncRetryTimer: ReturnType<typeof setTimeout> | null = null;
let cloudSyncRetryCount = 0;

/** Clerk token source injected by App so cloud sync never depends on the
 * global `window.Clerk` script object being present/initialised. */
let cloudTokenProvider: (() => Promise<string | null>) | null = null;
export function setCloudTokenProvider(provider: (() => Promise<string | null>) | null): void {
  cloudTokenProvider = provider;
}

export async function getCloudToken(): Promise<string | null> {
  if (cloudTokenProvider) {
    try {
      const t = await cloudTokenProvider();
      if (t) return t;
    } catch { /* fall through to window.Clerk */ }
  }
  try {
    const clerk = (window as any).Clerk;
    return (await clerk?.session?.getToken?.()) ?? null;
  } catch {
    return null;
  }
}

function buildSyncPayload(): Record<string, unknown> {
  const rawProfiles = getProfiles();
  const profiles = rawProfiles.map((p) => {
    const localTaste = readJSON<string[] | null>(`invenio_profile_taste:${p.id}`, null);
    return {
      ...p,
      pin: undefined,
      ...(Array.isArray(localTaste) && localTaste.length > 0 ? { tasteFavorites: localTaste } : {}),
    };
  });
  const profileData = Object.fromEntries(
    profiles.map((p) => {
      const d = getProfileData(p.id);
      return [
        p.id,
        {
          ...d,
          watchlist: (d.watchlist ?? []).map((m) => slimMedia(m)),
          continueWatching: (d.continueWatching ?? []).map((m) => slimMedia(m)),
          lists: (d.lists ?? []).map((l) => ({
            ...l,
            items: (l.items ?? []).map((m) => slimMedia(m)),
          })),
        },
      ];
    })
  );
  const onboarding = readOnboarding();
  const activeProfileId = getActiveProfile()?.id ?? null;
  return {
    profiles,
    ...(activeProfileId ? { activeProfileId } : {}),
    profileData,
    ...(onboarding ? { onboarding } : {}),
  };
}

export async function syncCloudNow(opts: { keepaliveIfSmall?: boolean; isRetry?: boolean } = {}): Promise<boolean> {
  const token = await getCloudToken();
  if (!token) {
    // If Clerk session just activated, token may become ready a moment later — retry once.
    if (!opts.isRetry && !cloudSyncRetryTimer) {
      cloudSyncRetryTimer = setTimeout(() => {
        cloudSyncRetryTimer = null;
        void syncCloudNow({ isRetry: true });
      }, 1000);
    }
    return false;
  }

  const body = JSON.stringify(buildSyncPayload());
  // Browsers silently reject fetch(..., { keepalive: true }) when body > 64 KiB.
  const useKeepalive = Boolean(opts.keepaliveIfSmall && body.length <= 60_000);

  try {
    const res = await fetch('/api/account/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body,
      ...(useKeepalive ? { keepalive: true } : {}),
    });
    if (!res.ok) {
      console.warn(`Cloud sync failed (${res.status})`);
      if (cloudSyncRetryCount < 2 && !cloudSyncRetryTimer) {
        cloudSyncRetryCount += 1;
        cloudSyncRetryTimer = setTimeout(() => {
          cloudSyncRetryTimer = null;
          void syncCloudNow({ isRetry: true });
        }, 3000);
      }
      return false;
    }
    cloudSyncRetryCount = 0;
    return true;
  } catch (err) {
    console.warn('Cloud sync error:', err);
    if (cloudSyncRetryCount < 2 && !cloudSyncRetryTimer) {
      cloudSyncRetryCount += 1;
      cloudSyncRetryTimer = setTimeout(() => {
        cloudSyncRetryTimer = null;
        void syncCloudNow({ isRetry: true });
      }, 3000);
    }
    return false;
  }
}

function sendCloudSync(): void {
  void syncCloudNow();
}

export function scheduleCloudSync(): void {
  if (cloudSyncTimer) clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    cloudSyncTimer = null;
    sendCloudSync();
  }, 1500);
}

/** Send any pending sync immediately (e.g. when the page is being closed). */
export function flushCloudSync(): void {
  if (!cloudSyncTimer) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = null;
  void syncCloudNow({ keepaliveIfSmall: true });
}

/** Subscribers are notified so every mounted profile surface stays in sync. */
const listeners = new Set<() => void>();

export function subscribeToProfiles(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  listeners.forEach((listener) => listener());
}

/** Notify mounted subscribers after external cache hydration without triggering a sync writeback. */
export function notifyProfileSubscribers(): void {
  emit();
}

/* ------------------------------------------------------------------ *
 * Profile list
 * ------------------------------------------------------------------ */

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== 'object') return false;
  const p = value as Profile;
  return typeof p.id === 'string' && typeof p.name === 'string' && typeof p.avatar === 'string';
}

/**
 * Guarantees exactly one kids profile exists (5 normal + 1 kids).
 * Repairs any stored list: demotes extra kids profiles to adult, and if no
 * kids member exists converts the last profile (never the primary) to kids —
 * or appends a Kids placeholder when there is room.
 */
export function ensureKidsProfile(profiles: Profile[]): Profile[] {
  const capped = profiles.slice(0, MAX_PROFILES);
  if (capped.length === 0) {
    return [
      {
        id: 'p1',
        name: 'Kids',
        avatar: PROFILE_AVATARS[0],
        isKids: true,
      },
    ];
  }

  let kidsSeen = 0;
  const normalized = capped.map((p, i) => {
    const wantsKids = p.isKids === true;
    if (wantsKids && kidsSeen < MAX_KIDS_PROFILES && i !== 0) {
      kidsSeen++;
      return { ...p, isKids: true as const };
    }
    // Primary profile is always an adult; extra kids beyond the first are demoted.
    const { isKids: _dropped, ...rest } = p;
    return rest as Profile;
  });

  if (kidsSeen === 0) {
    if (normalized.length < MAX_PROFILES) {
      normalized.push({
        id: nextProfileId(normalized),
        name: 'Kids',
        avatar: PROFILE_AVATARS[normalized.length % PROFILE_AVATARS.length],
        isKids: true,
      });
    } else {
      // Household is full with no kids member — convert the last slot to kids.
      const last = normalized[normalized.length - 1];
      normalized[normalized.length - 1] = { ...last, isKids: true };
    }
  }

  return normalized;
}

/** Returns the single kids profile, if any. */
export function getKidsProfile(profiles: Profile[]): Profile | undefined {
  return profiles.find((p) => p.isKids === true);
}

/** True when the household already has its one allowed kids profile. */
export function hasKidsProfile(profiles: Profile[] = getProfiles()): boolean {
  return profiles.some((p) => p.isKids === true);
}

/** True when `profile` may be marked as kids (no other kids profile exists). */
export function canMarkAsKids(profiles: Profile[], profileId: string): boolean {
  const kids = getKidsProfile(profiles);
  return !kids || kids.id === profileId;
}

export function nextProfileId(profiles: Profile[]): string {
  const used = new Set(profiles.map((p) => p.id));
  let n = profiles.length + 1;
  while (used.has(`p${n}`)) n++;
  return `p${n}`;
}

export function getProfiles(): Profile[] {
  const stored = readJSON<unknown>(PROFILES_KEY, null);
  const list = Array.isArray(stored) ? stored.filter(isProfile) : [];

  if (list.length === 0) {
    // No static/default profiles are seeded. A household is created only
    // through the onboarding flow (or by explicitly adding a profile), so a
    // brand-new or signed-out account never inherits shared demo profiles.
    return [];
  }

  // Migrate legacy households (multiple kids / no kids) to 5 + 1.
  const kidsCount = list.filter((p) => p.isKids === true).length;
  if (kidsCount !== MAX_KIDS_PROFILES || list.length > MAX_PROFILES) {
    const normalized = ensureKidsProfile(list);
    writeJSON(PROFILES_KEY, normalized);
    return normalized;
  }
  return list;
}

export function saveProfiles(profiles: Profile[]): Profile[] {
  const capped = ensureKidsProfile(profiles.slice(0, MAX_PROFILES));
  writeJSON(PROFILES_KEY, capped);
  emit();
  scheduleCloudSync();
  return capped;
}

export function getActiveProfile(): Profile | null {
  const stored = readJSON<unknown>(ACTIVE_KEY, null);
  return isProfile(stored) ? stored : null;
}

export function setActiveProfile(profile: Profile): void {
  writeJSON(ACTIVE_KEY, profile);
  emit();
  scheduleCloudSync();
}

/** Counts kids profiles in the household (always 0 or 1 after normalization). */
export function countKidsProfiles(profiles: Profile[] = getProfiles()): number {
  return profiles.filter((p) => p.isKids === true).length;
}

/* ------------------------------------------------------------------ *
 * Per-profile data: watchlist, settings
 * ------------------------------------------------------------------ */

/**
 * Migrates the pre-profiles single-account keys into the first adult profile so
 * existing users do not lose their watchlist. Only migrates when the stored
 * watchlist is empty and legacy data is non-empty (merge, never overwrite).
 * Tracked per-profile so one profile's migration never blocks another's.
 */
const migratedProfiles = new Set<string>();

function migrateLegacyWatchlist(profileId: string, stored: Partial<ProfileData> | null): MediaItem[] {
  if (migratedProfiles.has(profileId)) return [];
  migratedProfiles.add(profileId);
  const existing = Array.isArray(stored?.watchlist) ? stored.watchlist : [];
  // Never clobber: only migrate into an empty watchlist.
  if (existing.length > 0) return [];
  const legacy = readJSON<MediaItem[]>('invenio_watchlist', []);
  if (!Array.isArray(legacy) || legacy.length === 0) return [];
  // Merge (dedupe) rather than overwrite, preserving other stored fields.
  const merged: MediaItem[] = [...existing];
  for (const m of legacy) {
    if (m?.id && !merged.some((x) => x?.id === m.id)) merged.push(m);
  }
  writeJSON(`${DATA_PREFIX}${profileId}`, { ...(stored ?? {}), watchlist: merged });
  return merged;
}

export function getProfileData(profileId: string | null): ProfileData {
  if (!profileId) {
    return { watchlist: [], settings: { ...DEFAULT_SETTINGS }, continueWatching: [], lists: [] };
  }

  const stored = readJSON<Partial<ProfileData> | null>(`${DATA_PREFIX}${profileId}`, null);
  const legacyWatchlist = migrateLegacyWatchlist(profileId, stored);

  const watchlist = Array.isArray(stored?.watchlist) && stored.watchlist.length > 0
    ? stored!.watchlist!
    : legacyWatchlist;
  const continueWatching = Array.isArray(stored?.continueWatching) ? stored!.continueWatching! : [];
  const rawLists = Array.isArray(stored?.lists) ? stored!.lists! : [];

  // Normalize lists: ensure `items` exists and backfill snapshots from
  // watchlist/continue watching so legacy id-only lists become visible.
  const catalog = new Map<string, MediaItem>();
  [...watchlist, ...continueWatching].forEach((m) => {
    if (m && !catalog.has(m.id)) catalog.set(m.id, m);
  });
  rawLists.forEach((l: any) => {
    (Array.isArray(l?.items) ? l.items : []).forEach((m: MediaItem) => {
      if (m?.id && !catalog.has(m.id)) catalog.set(m.id, m);
    });
  });
  const lists: MediaList[] = rawLists.map((l: any) => {
    const items: MediaItem[] = Array.isArray(l?.items)
      ? [...l.items]
      : [];
    const ids: string[] = Array.isArray(l?.itemIds) ? [...l.itemIds] : [];
    // Backfill missing snapshots from catalog
    ids.forEach((id) => {
      if (!items.some((m) => m?.id === id)) {
        const found = catalog.get(id);
        if (found) items.push(found);
      }
    });
    // Rebuild id list from union (items first, then legacy ids)
    const mergedIds = [...items.map((m) => m.id)];
    ids.forEach((id) => {
      if (!mergedIds.includes(id)) mergedIds.push(id);
    });
    return {
      id: String(l?.id ?? ''),
      name: String(l?.name ?? 'Untitled list'),
      itemIds: mergedIds,
      items,
      createdAt: typeof l?.createdAt === 'number' ? l.createdAt : Date.now(),
    };
  });

  return {
    watchlist,
    continueWatching,
    lists,
    settings: { ...DEFAULT_SETTINGS, ...(stored?.settings || {}) },
  };
}

export function saveProfileData(profileId: string, data: ProfileData): void {
  const compact: ProfileData = {
    ...data,
    watchlist: (data.watchlist ?? []).map((m) => slimMedia(m)),
    continueWatching: (data.continueWatching ?? []).map((m) => slimMedia(m)),
    lists: (data.lists ?? []).map((l) => ({
      ...l,
      items: (l.items ?? []).map((m) => slimMedia(m)),
    })),
  };
  writeJSON(`${DATA_PREFIX}${profileId}`, compact);
  emit();
  scheduleCloudSync();
}

export function updateProfileSettings(profileId: string, patch: Partial<ProfileSettings>): ProfileSettings {
  const current = getProfileData(profileId);
  const settings = { ...current.settings, ...patch };
  saveProfileData(profileId, { ...current, settings });
  return settings;
}

/* ------------------------------------------------------------------ *
 * Collections
 * ------------------------------------------------------------------ */

function toggleInList(list: MediaItem[], item: MediaItem): MediaItem[] {
  const exists = list.some((i) => i.id === item.id);
  return exists ? list.filter((i) => i.id !== item.id) : [item, ...list];
}

function generateListId(): string {
  return `list_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

export function toggleWatchlistItem(profileId: string, item: MediaItem): MediaItem[] {
  const data = getProfileData(profileId);
  const watchlist = toggleInList(data.watchlist, item);
  saveProfileData(profileId, { ...data, watchlist });
  return watchlist;
}

export function createList(profileId: string, name: string): MediaList {
  const data = getProfileData(profileId);
  const newList: MediaList = {
    id: generateListId(),
    name,
    itemIds: [],
    items: [],
    createdAt: Date.now(),
  };
  saveProfileData(profileId, { ...data, lists: [...data.lists, newList] });
  return newList;
}

export function deleteList(profileId: string, listId: string): MediaList[] {
  const data = getProfileData(profileId);
  const lists = data.lists.filter((l) => l.id !== listId);
  saveProfileData(profileId, { ...data, lists });
  return lists;
}

export function renameList(profileId: string, listId: string, name: string): MediaList[] {
  const data = getProfileData(profileId);
  const lists = data.lists.map((l) => (l.id === listId ? { ...l, name } : l));
  saveProfileData(profileId, { ...data, lists });
  return lists;
}

export function addItemToList(profileId: string, listId: string, item: MediaItem | string): MediaList[] {
  const data = getProfileData(profileId);
  // Resolve a full snapshot when only an id is given (legacy callers).
  const catalog = new Map<string, MediaItem>();
  [...data.watchlist, ...data.continueWatching].forEach((m) => {
    if (m && !catalog.has(m.id)) catalog.set(m.id, m);
  });
  data.lists.forEach((l) => {
    (l.items ?? []).forEach((m) => {
      if (m?.id && !catalog.has(m.id)) catalog.set(m.id, m);
    });
  });
  const snapshot: MediaItem | null =
    typeof item === 'string' ? catalog.get(item) ?? null : item;
  const itemId = typeof item === 'string' ? item : item.id;

  const lists = data.lists.map((l) => {
    if (l.id !== listId) return l;
    const items = Array.isArray(l.items) ? [...l.items] : [];
    const itemIds = Array.isArray(l.itemIds) ? [...l.itemIds] : [];
    if (!itemIds.includes(itemId)) itemIds.push(itemId);
    if (snapshot && !items.some((m) => m.id === itemId)) items.push(snapshot);
    return { ...l, itemIds, items };
  });
  saveProfileData(profileId, { ...data, lists });
  return lists;
}

export function removeItemFromList(profileId: string, listId: string, itemId: string): MediaList[] {
  const data = getProfileData(profileId);
  const lists = data.lists.map((l) =>
    l.id === listId
      ? {
          ...l,
          itemIds: (l.itemIds ?? []).filter((id) => id !== itemId),
          items: (l.items ?? []).filter((m) => m.id !== itemId),
        }
      : l
  );
  saveProfileData(profileId, { ...data, lists });
  return lists;
}

export function getListItems(profileId: string, listId: string): MediaItem[] {
  const data = getProfileData(profileId);
  const list = data.lists.find((l) => l.id === listId);
  if (!list) return [];
  // Independent: prefer stored snapshots, fall back to watchlist for legacy ids.
  if (Array.isArray(list.items) && list.items.length > 0) return [...list.items];
  const itemMap = new Map(data.watchlist.map((item) => [item.id, item]));
  return (list.itemIds ?? []).map((id) => itemMap.get(id)).filter((item): item is MediaItem => !!item);
}

export function getAllLists(profileId: string): MediaList[] {
  return getProfileData(profileId).lists;
}

/* ------------------------------------------------------------------ *
 * Onboarding output
 * ------------------------------------------------------------------ */

export interface OnboardingDraft {
  primaryName: string;
  extraNames: string[];
  kidsFlags: boolean[];
}

/**
 * Turns the onboarding form into household members: the primary
 * (always adult) plus every named extra. No filler/placeholder profiles
 * are added — the profiles screen shows exactly the names the user typed
 * (plus the single kids placeholder appended by `ensureKidsProfile` when
 * the user did not flag one, as Step 3 promises "we'll keep one for you").
 * Only the first flagged extra becomes kids — any further flags are
 * ignored so the household stays within 5 normal + 1 kids.
 */
export function buildHousehold(draft: OnboardingDraft): Profile[] {
  const profiles: Profile[] = [];

  const primaryName = draft.primaryName.trim() || 'Me';
  profiles.push({
    id: 'p1',
    name: primaryName,
    avatar: PROFILE_AVATARS[profiles.length % PROFILE_AVATARS.length],
  });

  let kidsAssigned = false;
  for (let i = 0; i < draft.extraNames.length; i++) {
    const name = draft.extraNames[i]?.trim();
    if (!name) continue;
    const wantsKids = draft.kidsFlags[i] === true && !kidsAssigned;
    if (wantsKids) kidsAssigned = true;
    profiles.push({
      id: `p${profiles.length + 1}`,
      name,
      avatar: PROFILE_AVATARS[profiles.length % PROFILE_AVATARS.length],
      // Only the first flagged extra becomes kids; primary is never kids.
      isKids: wantsKids || undefined,
    });
  }

  return ensureKidsProfile(profiles);
}

export function readOnboarding(): Record<string, unknown> | null {
  return readJSON<Record<string, unknown> | null>(ONBOARDING_KEY, null);
}

export function writeOnboarding(payload: Record<string, unknown>): void {
  writeJSON(ONBOARDING_KEY, payload);
  scheduleCloudSync();
}

/* ------------------------------------------------------------------ *
 * Audience helper
 * ------------------------------------------------------------------ */

/** The single question every content surface asks: who is watching? */
export function getAudience(profile: Profile | null): MaturityAudience {
  return profile?.isKids === true ? 'kids' : 'mature';
}
