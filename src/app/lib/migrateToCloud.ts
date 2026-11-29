import { getProfiles, getActiveProfile, getProfileData, readOnboarding } from './profiles.js';
import { getSettings } from './settings.js';
import { hashPin } from './pin.js';
import { episodeKeyFor } from './playbackKeys.js';
import { getWatchHistory } from '../../utils/storage.js';
import { useUser } from '@clerk/react';

const MIGRATION_FLAG = 'invenio_migrated_v1';

export function hasMigrated(): boolean {
  return localStorage.getItem(MIGRATION_FLAG) === '1';
}

export function markMigrated(): void {
  localStorage.setItem(MIGRATION_FLAG, '1');
}

function readStore(key: string): Record<string, any> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function collectLocalState(user: any) {
  const profilesRaw = getProfiles();
  const profiles = await Promise.all(profilesRaw.map(async (p) => ({
    ...p,
    pin: undefined,
    pinHash: p.pin ? await hashPin(p.pin) : p.pinHash,
  })));
  const profileData = Object.fromEntries(profiles.map((p) => [p.id, getProfileData(p.id)]));

  // Merge legacy global watch history into the first profile if it has none.
  try {
    const legacyHistory = JSON.parse(localStorage.getItem('cinebox_history') || localStorage.getItem('invenio_history') || '[]');
    if (Array.isArray(legacyHistory) && legacyHistory.length > 0 && profiles.length > 0) {
      const firstId = profiles[0].id;
      const existing = profileData[firstId]?.continueWatching ?? [];
      if (existing.length === 0) {
        profileData[firstId] = { ...profileData[firstId], continueWatching: legacyHistory };
      }
    }
  } catch { /* ignore */ }

  const ratings: Record<string, Record<string, string>> = {};
  const watchedTitles: Record<string, Record<string, boolean>> = {};
  const watchedEpisodes: Record<string, Record<string, boolean>> = {};
  const notInterested: Record<string, Record<string, boolean>> = {};
  const playbackPositions: Record<string, Record<string, number>> = {};

  for (const p of profiles) {
    ratings[p.id] = readStore(`invenio_ratings:${p.id}`);
    watchedTitles[p.id] = readStore(`invenio_watched_titles:${p.id}`);
    watchedEpisodes[p.id] = readStore(`invenio_watched_episodes:${p.id}`);
    notInterested[p.id] = readStore(`invenio_not_interested:${p.id}`);
  }

  // Derive resume positions from the watch-history records so the cloud key
  // uses the same provider|mediaId|episode format the player writes.
  const positions: Record<string, number> = {};
  for (const entry of getWatchHistory()) {
    if (!entry?.media?.id || !Number.isFinite(entry.currentTime)) continue;
    const key = episodeKeyFor(
      entry.media.provider || 'tmdb',
      entry.media.id,
      entry.episodeNumber ?? 0
    );
    positions[key] = entry.currentTime;
  }
  if (profiles.length > 0) {
    playbackPositions[profiles[0].id] = positions;
  }

  return {
    user: {
      email: user?.primaryEmailAddress?.emailAddress ?? null,
      firstName: user?.firstName ?? null,
      lastName: user?.lastName ?? null,
      imageUrl: user?.imageUrl ?? null,
    },
    profiles,
    activeProfileId: getActiveProfile()?.id ?? null,
    profileData,
    platformSettings: getSettings(),
    onboarding: readOnboarding(),
    details: { ratings, watchedTitles, watchedEpisodes, notInterested, playbackPositions },
  };
}

export async function runMigrationIfNeeded(
  isSignedIn: boolean,
  user: any,
  getToken: () => Promise<string | null>
): Promise<boolean> {
  if (!isSignedIn || hasMigrated()) return false;
  try {
    const token = await getToken();
    const payload = await collectLocalState(user);
    const res = await fetch('/api/account/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    markMigrated();
    return true;
  } catch {
    return false;
  }
}