import { saveLocalNotes, type Note } from './notes.js';
import {
  MAX_PROFILES,
  getProfiles,
  isProfilesDirty,
  notifyProfileSubscribers,
  setCloudHydrated,
  syncCloudNow,
  type Profile,
} from './profiles.js';
import { hasPin } from './pin.js';
import { notifySettingsSubscribers } from './settings.js';
import { markMigrated } from './migrateToCloud.js';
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

export async function hydrateFromCloud(getToken: () => Promise<string | null>): Promise<boolean> {
  try {
    const token = await getToken();
    if (!token) return false;
    const res = await fetch('/api/account/state', {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const state = await res.json();

    let needsUploadAfterHydrate = false;

    const localProfiles = getProfiles();
    const localDirty = isProfilesDirty();

    if (Array.isArray(state.profiles) && state.profiles.length > 0) {
      const cloudProfiles: Profile[] = state.profiles.map((p: any) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        avatarConfig: p.avatarConfig,
        ...(Array.isArray(p.tasteFavorites) ? { tasteFavorites: p.tasteFavorites } : {}),
        isKids: p.isKids,
        pinHash: p.pinHash,
        // never restore plaintext pin
        pin: undefined,
      }));

      let finalProfiles = cloudProfiles;
      if (localDirty && localProfiles.length > 0) {
        // Preserve unsynced local profile additions/edits and include any cloud profiles missing locally
        const localIds = new Set(localProfiles.map((p) => p.id));
        finalProfiles = [
          ...localProfiles,
          ...cloudProfiles.filter((cp) => !localIds.has(cp.id)),
        ].slice(0, MAX_PROFILES);
        needsUploadAfterHydrate = true;
      }

      writeJSON(PROFILES_KEY, finalProfiles);
      for (const p of finalProfiles) {
        if (Array.isArray(p.tasteFavorites) && p.tasteFavorites.length > 0) {
          writeJSON(`invenio_profile_taste:${p.id}`, p.tasteFavorites);
        }
      }

      // Restore or refresh active profile cleanly:
      // - If the user already had an active profile in localStorage (page reload), keep & refresh it.
      // - On a fresh sign-in / new device (no existingActive), only auto-enter when there is a single
      //   un-PINned profile; otherwise keep activeProfile unset so ProfileGate shows all profiles & enforces PINs.
      const existingActive = readJSON<Profile | null>(ACTIVE_KEY, null);
      if (existingActive?.id) {
        const refreshed = finalProfiles.find((p) => p.id === existingActive.id) ?? null;
        if (refreshed) {
          writeJSON(ACTIVE_KEY, refreshed);
        } else {
          removeKey(ACTIVE_KEY);
        }
      } else if (finalProfiles.length === 1 && !hasPin(finalProfiles[0])) {
        writeJSON(ACTIVE_KEY, finalProfiles[0]);
      } else {
        removeKey(ACTIVE_KEY);
      }

      markMigrated();
    } else if (localProfiles.length > 0) {
      // Local has profiles from recent onboarding/legacy storage while cloud is still empty — push them up.
      needsUploadAfterHydrate = true;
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
      await syncCloudNow({ pruneMissingProfiles: false });
    }

    return true;
  } catch (err) {
    console.warn('hydrateFromCloud failed:', err);
    return false;
  }
}
