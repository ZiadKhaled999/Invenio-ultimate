import { saveLocalNotes, type Note } from './notes.js';
import {
  MAX_PROFILES,
  getProfiles,
  newProfileId,
  notifyProfileSubscribers,
  setCloudHydrated,
  syncCloudNow,
  type Profile,
} from './profiles.js';
import { hasPin } from './pin.js';
import { notifySettingsSubscribers } from './settings.js';
import { setInMemoryLists } from './listsApi.js';
import type { MediaList } from '../types.js';

const PROFILES_KEY = 'invenio_profiles';
const ACTIVE_KEY = 'invenio_active_profile';
const DATA_PREFIX = 'invenio_profile_data:';
const SETTINGS_KEY = 'invenio_platform_settings';
const ONBOARDING_KEY = 'invenio_onboarding';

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
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

function removeKey(key: string): void {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

/** Legacy per-device ids (`p1`, `p2`, …) collide across devices. */
function isLegacyProfileId(id: string): boolean {
  return /^p\d+$/.test(id);
}

/**
 * Re-key a profile that only exists on this device and still carries a legacy
 * colliding id. Its per-profile storage is moved along so nothing is lost.
 */
function rekeyLocalProfile(oldId: string): string {
  const nextId = newProfileId();
  const movable = [
    `${DATA_PREFIX}${oldId}`,
    `invenio_profile_taste:${oldId}`,
    `invenio_ratings:${oldId}`,
    `invenio_watched_titles:${oldId}`,
    `invenio_watched_episodes:${oldId}`,
    `invenio_not_interested:${oldId}`,
  ];
  for (const key of movable) {
    const raw = localStorage.getItem(key);
    if (raw == null) continue;
    const nextKey = key.replace(oldId, nextId);
    try { localStorage.setItem(nextKey, raw); localStorage.removeItem(key); } catch { /* ignore */ }
  }
  const active = readJSON<Profile | null>(ACTIVE_KEY, null);
  if (active?.id === oldId) writeJSON(ACTIVE_KEY, { ...active, id: nextId });
  return nextId;
}

/**
 * Merge locally saved progress with the cloud snapshot so a failed/partial
 * sync never wipes Continue Watching. Newest `lastWatchedAt` wins per title.
 */
function mergeContinueWatching(local: unknown, cloud: unknown): unknown[] {
  if (!Array.isArray(cloud) && !Array.isArray(local)) return [];
  const byKey = new Map<string, any>();
  for (const item of [...(Array.isArray(local) ? local : []), ...(Array.isArray(cloud) ? cloud : [])]) {
    if (!item || !item.id) continue;
    const key = `${item.id}|${item.episodeId ?? ''}`;
    const existing = byKey.get(key);
    if (!existing || Number(item.lastWatchedAt ?? 0) >= Number(existing.lastWatchedAt ?? 0)) {
      byKey.set(key, item);
    }
  }
  return [...byKey.values()].sort((a, b) => Number(b.lastWatchedAt ?? 0) - Number(a.lastWatchedAt ?? 0));
}

function mergeRecordMaps(key: string, cloudMap: Record<string, unknown> | undefined): void {
  const localMap = readJSON<Record<string, unknown>>(key, {});
  const merged = { ...(localMap && typeof localMap === 'object' ? localMap : {}), ...(cloudMap ?? {}) };
  writeJSON(key, merged);
}

export interface HydrationResult {
  ok: boolean;
  /** False when the request failed before we could read the account state. */
  reason?: 'no-token' | 'request-failed' | 'network';
}

/**
 * Pull the authoritative account snapshot and merge it into local storage.
 *
 * Cloud is authoritative for profile identity: a profile that exists in the
 * cloud keeps its cloud name/avatar on every device. Local-only profiles are
 * preserved (and re-keyed if they still use a legacy colliding id) so offline
 * additions are additive rather than destructive.
 */
export async function hydrateFromCloud(getToken: () => Promise<string | null>): Promise<HydrationResult> {
  let res: Response;
  try {
    const token = await getToken();
    if (!token) return { ok: false, reason: 'no-token' };
    res = await fetch('/api/account/state', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch (err) {
    console.warn('[hydrate] account state request failed:', err);
    return { ok: false, reason: 'network' };
  }

  if (!res.ok) {
    console.warn(`[hydrate] account state failed (${res.status})`);
    return { ok: false, reason: 'request-failed' };
  }

  let state: any;
  try {
    state = await res.json();
  } catch {
    return { ok: false, reason: 'request-failed' };
  }

  try {
    let needsUploadAfterHydrate = false;

    const localProfiles = getProfiles();
    const cloudProfiles: Profile[] = Array.isArray(state.profiles)
      ? state.profiles
          .filter((p: any) => p && typeof p.id === 'string' && p.id.length > 0)
          .map((p: any) => ({
            id: p.id,
            name: p.name,
            avatar: p.avatar,
            avatarConfig: p.avatarConfig,
            ...(Array.isArray(p.tasteFavorites) ? { tasteFavorites: p.tasteFavorites } : {}),
            isKids: p.isKids,
            pinHash: p.pinHash,
            // never restore plaintext pin
            pin: undefined,
          }))
      : [];

    if (cloudProfiles.length > 0) {
      const cloudIds = new Set(cloudProfiles.map((p) => p.id));
      const localOnly = localProfiles.filter((p) => !cloudIds.has(p.id));

      // Preserve offline-created profiles, but never with a legacy colliding id.
      const adopted: Profile[] = localOnly.map((p) => {
        if (!isLegacyProfileId(p.id)) return p;
        const nextId = rekeyLocalProfile(p.id);
        needsUploadAfterHydrate = true;
        return { ...p, id: nextId };
      });
      // Any profile that exists only on this device (offline creation, or a
      // save that never reached the server) is pushed up so other devices can
      // see it. Snapshot sync is upsert-only, so this cannot delete anything.
      if (localOnly.length > 0) needsUploadAfterHydrate = true;

      // Existing local profiles that also exist in the cloud only ever had
      // their display fields overwritten by another device's `p1`. Cloud wins,
      // but unsynced local-only profiles are appended, never dropped.
      const finalProfiles = [...cloudProfiles, ...adopted].slice(0, MAX_PROFILES);

      writeJSON(PROFILES_KEY, finalProfiles);
      for (const p of finalProfiles) {
        if (Array.isArray(p.tasteFavorites) && p.tasteFavorites.length > 0) {
          writeJSON(`invenio_profile_taste:${p.id}`, p.tasteFavorites);
        }
      }

      const existingActive = readJSON<Profile | null>(ACTIVE_KEY, null);
      const cloudActiveId = typeof state.activeProfileId === 'string' ? state.activeProfileId : null;
      if (existingActive?.id) {
        const refreshed = finalProfiles.find((p) => p.id === existingActive.id) ?? null;
        if (refreshed) writeJSON(ACTIVE_KEY, refreshed);
        else removeKey(ACTIVE_KEY);
      } else if (cloudActiveId && finalProfiles.some((p) => p.id === cloudActiveId) && !hasPin(finalProfiles.find((p) => p.id === cloudActiveId)!)) {
        // Restore the account's last-used profile on a fresh device when it has no PIN.
        writeJSON(ACTIVE_KEY, finalProfiles.find((p) => p.id === cloudActiveId)!);
      } else if (finalProfiles.length === 1 && !hasPin(finalProfiles[0])) {
        writeJSON(ACTIVE_KEY, finalProfiles[0]);
      } else {
        removeKey(ACTIVE_KEY);
      }
    } else {
      // Cloud has no profiles yet. Keep whatever this device already has and
      // upload it, but never invent a profile here — onboarding owns that.
      if (localProfiles.length > 0) {
        needsUploadAfterHydrate = true;
      } else {
        removeKey(ACTIVE_KEY);
        removeKey(PROFILES_KEY);
      }
    }

    // Per-profile data
    if (state.profileData && typeof state.profileData === 'object') {
      for (const [pid, data] of Object.entries(state.profileData as Record<string, any>)) {
        if (!data || typeof data !== 'object') continue;
        // Custom lists live strictly in server-fetched React/in-memory state (never localStorage)
        const cloudLists = Array.isArray(data.lists) ? (data.lists as MediaList[]) : [];
        setInMemoryLists(pid, cloudLists);

        const key = `${DATA_PREFIX}${pid}`;
        const local = readJSON<Record<string, any> | null>(key, null);
        const cloudWatch = Array.isArray(data.watchlist) ? data.watchlist : [];
        const localWatch = Array.isArray(local?.watchlist) ? local!.watchlist : [];
        const nextLocalOnly = {
          ...(local && typeof local === 'object' ? local : {}),
          settings: data.settings ?? local?.settings,
          watchlist: cloudWatch.length > 0 || localWatch.length === 0 ? cloudWatch : localWatch,
          continueWatching: mergeContinueWatching(local?.continueWatching, data.continueWatching),
        };
        delete (nextLocalOnly as any).lists;
        writeJSON(key, nextLocalOnly);
      }
    }

    // Details state (ratings, watched, etc.) — merge with local so unsynced changes aren't dropped
    const details = state.details;
    if (details && typeof details === 'object') {
      for (const pid of Object.keys(details.ratings ?? {})) {
        mergeRecordMaps(`invenio_ratings:${pid}`, details.ratings[pid]);
      }
      for (const pid of Object.keys(details.watchedTitles ?? {})) {
        mergeRecordMaps(`invenio_watched_titles:${pid}`, details.watchedTitles[pid]);
      }
      for (const pid of Object.keys(details.watchedEpisodes ?? {})) {
        mergeRecordMaps(`invenio_watched_episodes:${pid}`, details.watchedEpisodes[pid]);
      }
      for (const pid of Object.keys(details.notInterested ?? {})) {
        mergeRecordMaps(`invenio_not_interested:${pid}`, details.notInterested[pid]);
      }
      for (const map of Object.values(details.playbackPositions ?? {})) {
        if (!map || typeof map !== 'object') continue;
        for (const [key, pos] of Object.entries(map as Record<string, unknown>)) {
          const separator = String(key).indexOf(':');
          if (separator < 0) continue;
          const episodeKey = String(key).slice(separator + 1);
          const n = Number(pos);
          if (episodeKey && Number.isFinite(n) && n >= 0) {
            try { localStorage.setItem(`pos_${episodeKey}`, String(n)); } catch { /* ignore */ }
          }
        }
      }
    }

    // Markdown notes, grouped by profile + media so each title keeps its own set.
    if (Array.isArray(state.notes)) {
      const grouped = new Map<string, Note[]>();
      for (const note of state.notes as Note[]) {
        if (!note?.profileId || !note?.mediaId || !note.content?.trim()) continue;
        const key = `${note.profileId}\u0000${note.mediaId}`;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key)!.push(note);
      }
      for (const [key, notes] of grouped) {
        const [profileId, mediaId] = key.split('\u0000');
        saveLocalNotes(profileId, mediaId, notes);
      }
    }

    // Platform settings
    if (state.platformSettings) {
      writeJSON(SETTINGS_KEY, state.platformSettings);
      if (state.platformSettings.interfaceLanguage) {
        try { localStorage.setItem('invenio_interface_language', state.platformSettings.interfaceLanguage); } catch { /* ignore */ }
      }
      notifySettingsSubscribers();
    }

    // Onboarding
    if (state.onboarding) {
      writeJSON(ONBOARDING_KEY, state.onboarding);
    }

    setCloudHydrated(true);
    notifyProfileSubscribers();

    if (needsUploadAfterHydrate) {
      // Include library snapshots: the server merges them (upsert-only), so a
      // device that was offline when it added titles still pushes them up.
      await syncCloudNow({ includeLibrary: true });
    }

    return { ok: true };
  } catch (err) {
    console.warn('hydrateFromCloud failed:', err);
    return { ok: false, reason: 'request-failed' };
  }
}
