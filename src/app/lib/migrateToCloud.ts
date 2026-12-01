import { getProfiles, getActiveProfile, getProfileData, readOnboarding, slimMedia } from './profiles.js';
import { getSettings } from './settings.js';
import { hashPin } from './pin.js';
import { episodeKeyFor } from './playbackKeys.js';
import { getWatchHistory } from '../../utils/storage.js';
import { cloudMutation } from './syncEngine.js';

const MIGRATION_FLAG = 'invenio_migrated_v1';

export function hasMigrated(): boolean {
  return localStorage.getItem(MIGRATION_FLAG) === '1';
}

export function markMigrated(): void {
  try { localStorage.setItem(MIGRATION_FLAG, '1'); } catch { /* ignore */ }
}

function readStore<T = Record<string, any>>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function collectLocalState(user: any) {
  const profilesRaw = getProfiles();
  const profiles = await Promise.all(profilesRaw.map(async (p) => {
    const taste = readStore<string[]>(`invenio_profile_taste:${p.id}`);
    return {
      ...p,
      pin: undefined,
      pinHash: p.pin ? await hashPin(p.pin) : p.pinHash,
      ...(Array.isArray(taste) && taste.length > 0 ? { tasteFavorites: taste } : {}),
    };
  }));

  const profileData: Record<string, any> = {};
  for (const p of profiles) {
    const d = getProfileData(p.id);
    profileData[p.id] = {
      ...d,
      watchlist: (d.watchlist ?? []).map((m) => slimMedia(m)),
      continueWatching: (d.continueWatching ?? []).map((m) => slimMedia(m)),
      lists: (d.lists ?? []).map((l) => ({
        ...l,
        items: (l.items ?? []).map((m) => slimMedia(m)),
      })),
    };
  }

  // Merge legacy global watch history into the first profile if it has none.
  try {
    const legacyHistory = JSON.parse(localStorage.getItem('cinebox_history') || localStorage.getItem('invenio_history') || '[]');
    if (Array.isArray(legacyHistory) && legacyHistory.length > 0 && profiles.length > 0) {
      const firstId = profiles[0].id;
      const existing = profileData[firstId]?.continueWatching ?? [];
      if (existing.length === 0) {
        profileData[firstId] = {
          ...profileData[firstId],
          continueWatching: legacyHistory.map((m: any) => slimMedia(m)),
        };
      }
    }
  } catch { /* ignore */ }

  const ratings: Record<string, Record<string, string>> = {};
  const watchedTitles: Record<string, Record<string, boolean>> = {};
  const watchedEpisodes: Record<string, Record<string, boolean>> = {};
  const notInterested: Record<string, Record<string, boolean>> = {};
  const playbackPositions: Record<string, Record<string, number>> = {};

  for (const p of profiles) {
    const r = readStore<Record<string, string>>(`invenio_ratings:${p.id}`);
    if (r && Object.keys(r).length > 0) ratings[p.id] = r;
    const wt = readStore<Record<string, boolean>>(`invenio_watched_titles:${p.id}`);
    if (wt && Object.keys(wt).length > 0) watchedTitles[p.id] = wt;
    const we = readStore<Record<string, boolean>>(`invenio_watched_episodes:${p.id}`);
    if (we && Object.keys(we).length > 0) watchedEpisodes[p.id] = we;
    const ni = readStore<Record<string, boolean>>(`invenio_not_interested:${p.id}`);
    if (ni && Object.keys(ni).length > 0) notInterested[p.id] = ni;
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
    positions[key] = Math.max(0, Math.round(entry.currentTime));
  }
  if (profiles.length > 0 && Object.keys(positions).length > 0) {
    playbackPositions[profiles[0].id] = positions;
  }

  const onboarding = readOnboarding();
  const hasExplicitPlatformSettings = Boolean(
    localStorage.getItem('invenio_platform_settings') ||
    localStorage.getItem('invenio_interface_language') ||
    onboarding
  );

  const details: Record<string, unknown> = {};
  if (Object.keys(ratings).length > 0) details.ratings = ratings;
  if (Object.keys(watchedTitles).length > 0) details.watchedTitles = watchedTitles;
  if (Object.keys(watchedEpisodes).length > 0) details.watchedEpisodes = watchedEpisodes;
  if (Object.keys(notInterested).length > 0) details.notInterested = notInterested;
  if (Object.keys(playbackPositions).length > 0) details.playbackPositions = playbackPositions;

  const activeProfileId = getActiveProfile()?.id ?? null;

  return {
    user: {
      email: user?.primaryEmailAddress?.emailAddress ?? null,
      firstName: user?.firstName ?? null,
      lastName: user?.lastName ?? null,
      imageUrl: user?.imageUrl ?? null,
    },
    ...(profiles.length > 0 ? { profiles, profileData } : {}),
    ...(activeProfileId ? { activeProfileId } : {}),
    ...(hasExplicitPlatformSettings ? { platformSettings: getSettings() } : {}),
    ...(onboarding ? { onboarding } : {}),
    ...(Object.keys(details).length > 0 ? { details } : {}),
    // Never delete existing cloud profiles during initial client-to-cloud migration
    pruneMissingProfiles: false,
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
    if (!token) return false;
    const payload = await collectLocalState(user);
    const hasLocalState = Boolean(
      payload.profiles ||
      payload.platformSettings ||
      payload.onboarding ||
      payload.details
    );
    if (!hasLocalState) {
      markMigrated();
      return true;
    }
    const res = await cloudMutation({
      path: '/api/account/sync',
      body: payload,
      key: 'legacy-migration',
      priority: 3,
      label: 'Legacy migration',
    });
    // A queued upload is durable (the outbox replays it), so the one-time flag
    // may be set. A rejected upload leaves the flag unset so it retries next load.
    if (!res.ok) return false;
    markMigrated();
    return true;
  } catch {
    return false;
  }
}