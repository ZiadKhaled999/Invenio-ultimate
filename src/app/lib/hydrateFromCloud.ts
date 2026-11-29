import { hashPin } from './pin.js';
import { saveLocalNotes, type Note } from './notes.js';

const PROFILES_KEY = 'invenio_profiles';
const ACTIVE_KEY = 'invenio_active_profile';
const DATA_PREFIX = 'invenio_profile_data:';
const SETTINGS_KEY = 'invenio_platform_settings';
const ONBOARDING_KEY = 'invenio_onboarding';

function writeJSON(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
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
  return [...byKey.values()];
}

export async function hydrateFromCloud(getToken: () => Promise<string | null>): Promise<boolean> {
  try {
    const token = await getToken();
    if (!token) return false;
    const res = await fetch('/api/account/state', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return false;
    const state = await res.json();

    // Profiles
    if (Array.isArray(state.profiles)) {
      const profiles = state.profiles.map((p: any) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        avatarConfig: p.avatarConfig,
        isKids: p.isKids,
        pinHash: p.pinHash,
        // never restore plaintext pin
        pin: undefined,
      }));
      writeJSON(PROFILES_KEY, profiles);
      if (state.activeProfileId) {
        // Every other profile key is JSON — getActiveProfile() JSON.parses it.
        writeJSON(ACTIVE_KEY, state.activeProfileId);
      }
    }

    // Per-profile data
    if (state.profileData) {
      for (const [pid, data] of Object.entries(state.profileData as any)) {
        const key = `${DATA_PREFIX}${pid}`;
        let next = data;
        if (data && typeof data === 'object') {
          try {
            const local = JSON.parse(localStorage.getItem(key) || 'null');
            if (local && typeof local === 'object') {
              next = {
                ...local,
                ...data,
                continueWatching: mergeContinueWatching((local as any).continueWatching, (data as any).continueWatching),
              };
            }
          } catch { /* ignore malformed local state */ }
        }
        writeJSON(key, next);
      }
    }

    // Details state (ratings, watched, etc.) — store under per-profile keys
    const details = state.details;
    if (details) {
      for (const pid of Object.keys(details.ratings ?? {})) {
        writeJSON(`invenio_ratings:${pid}`, details.ratings[pid] ?? {});
      }
      for (const pid of Object.keys(details.watchedTitles ?? {})) {
        writeJSON(`invenio_watched_titles:${pid}`, details.watchedTitles[pid] ?? {});
      }
      for (const pid of Object.keys(details.watchedEpisodes ?? {})) {
        writeJSON(`invenio_watched_episodes:${pid}`, details.watchedEpisodes[pid] ?? {});
      }
      for (const pid of Object.keys(details.notInterested ?? {})) {
        writeJSON(`invenio_not_interested:${pid}`, details.notInterested[pid] ?? {});
      }
      // playback positions — the cloud key is `mediaId:episodeKey`, and the
      // episodeKey already encodes provider|mediaId|episode. The player stores
      // these as `pos_<episodeKey>`.
      for (const map of Object.values(details.playbackPositions ?? {})) {
        for (const [key, pos] of Object.entries(map as Record<string, unknown>)) {
          const separator = String(key).indexOf(':');
          if (separator < 0) continue;
          const episodeKey = String(key).slice(separator + 1);
          localStorage.setItem(`pos_${episodeKey}`, String(pos));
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
        localStorage.setItem('invenio_interface_language', state.platformSettings.interfaceLanguage);
      }
    }

    // Onboarding
    if (state.onboarding) {
      writeJSON(ONBOARDING_KEY, state.onboarding);
    }

    return true;
  } catch {
    return false;
  }
}
