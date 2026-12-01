import type { Express, Request, Response } from 'express';
import { withUserDb, type DbTx } from '../../db/client.js';
import { getAuthUserId, mintSessionEndToken, verifySessionEndToken } from '../lib/auth.js';
import {
  users, profiles, profileSettings, watchlistItems,
  continueWatching, mediaLists, mediaListItems, listRemixes, sessions, screenEvents, activityEvents,
  ratings, watchedTitles, watchedEpisodes, notInterested, playbackPositions, platformSettings, notes, feedbacks,
} from '../../db/schema.js';
import { eq, and, asc, lt, inArray, notInArray, sql } from 'drizzle-orm';
import type { Profile, ProfileData, ProfileSettings, MediaList } from '../../app/lib/profiles.js';

async function readBody(req: any): Promise<any> {
  if (req?.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req?.json === 'function') {
    try { return await req.json(); } catch { return {}; }
  }
  return {};
}

function nowMs(): number {
  return Date.now();
}

const PG_INT_MIN = -2147483648;
const PG_INT_MAX = 2147483647;
const MAX_ID_LEN = 160;
const MAX_PROFILES_SYNC = 12;
const MAX_LISTS_PER_PROFILE = 100;
const MAX_ITEMS_PER_LIST = 500;
const MAX_NOTE_CHARS = 50_000;
const MAX_FEEDBACK_CHARS = 5_000;
const MAX_ANALYTICS_EVENTS = 100;
const VALID_RATINGS = new Set(['like', 'love', 'not']);

function boundedStr(val: unknown, maxLen = MAX_ID_LEN): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  return trimmed;
}

function optBoundedStr(val: unknown, maxLen = 256): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

const MAX_AVATAR_LEN = 65_536;
function optBoundedAvatar(val: unknown): string {
  if (typeof val !== 'string') return '/oti.png';
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_LEN) return '/oti.png';
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/svg+xml')
  ) {
    return trimmed;
  }
  return '/oti.png';
}

function toInt(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(PG_INT_MAX, Math.max(PG_INT_MIN, Math.round(n)));
}

function toIntOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.min(PG_INT_MAX, Math.max(PG_INT_MIN, Math.round(n)));
}

function toBigInt(val: unknown, fallback = Date.now()): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(n);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(val: unknown): val is string {
  return typeof val === 'string' && UUID_RE.test(val);
}

function safeDate(val: unknown, fallback = new Date()): Date {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === 'number' || typeof val === 'string') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}

async function isProfileOwned(tx: DbTx, userId: string, profileId: string): Promise<boolean> {
  const row = await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.userId, userId), eq(profiles.id, profileId)))
    .then((r) => r[0]);
  return Boolean(row);
}

/**
 * Strip bloated MediaDetails arrays (castMembers, crewMembers, episodes, videos,
 * posters, backdrops, reviews, recommendations) so stored/synced rows stay compact
 * while preserving every MediaItem + ContinueWatching display/playback field.
 */
function slimMedia(m: any): any {
  if (!m || typeof m !== 'object') return m;
  const slim: Record<string, unknown> = {
    id: String(m.id ?? '').slice(0, MAX_ID_LEN),
    provider: String(m.provider ?? 'tmdb').slice(0, 64),
    title: String(m.title ?? '').slice(0, 300),
    type: m.type === 'series' ? 'series' : 'movie',
  };
  if (m.poster !== undefined) slim.poster = m.poster;
  if (m.banner !== undefined) slim.banner = m.banner;
  if (m.backdrop !== undefined) slim.backdrop = m.backdrop;
  if (m.logo !== undefined) slim.logo = m.logo;
  if (typeof m.overview === 'string' && m.overview.length > 0) {
    slim.overview = m.overview.length > 600 ? m.overview.slice(0, 600) : m.overview;
  }
  if (m.year !== undefined) slim.year = m.year;
  if (m.rating !== undefined) slim.rating = m.rating;
  if (Array.isArray(m.genre)) slim.genre = m.genre.slice(0, 20);
  if (Array.isArray(m.genreIds)) slim.genreIds = m.genreIds.slice(0, 20);
  if (m.imdbId !== undefined) slim.imdbId = m.imdbId;
  if (m.seasonsCount !== undefined) slim.seasonsCount = m.seasonsCount;
  if (m.episodesCount !== undefined) slim.episodesCount = m.episodesCount;
  if (m.trailerKey !== undefined) slim.trailerKey = m.trailerKey;
  if (m.trailerUrl !== undefined) slim.trailerUrl = m.trailerUrl;
  if (m.adult !== undefined) slim.adult = Boolean(m.adult);
  if (m.certification !== undefined) slim.certification = m.certification;
  if (m.releaseDate !== undefined) slim.releaseDate = m.releaseDate;
  if (m.originalLanguage !== undefined) slim.originalLanguage = m.originalLanguage;
  if (m.originCountry !== undefined) slim.originCountry = m.originCountry;
  if (m.runtime !== undefined) slim.runtime = m.runtime;

  // Continue watching fields (if present)
  if (m.currentTime !== undefined) slim.currentTime = Math.max(0, toInt(m.currentTime, 0));
  if (m.duration !== undefined) slim.duration = Math.max(0, toInt(m.duration, 0));
  if (m.episodeId !== undefined) slim.episodeId = String(m.episodeId).slice(0, MAX_ID_LEN);
  if (m.seasonNumber !== undefined) slim.seasonNumber = toIntOrNull(m.seasonNumber);
  if (m.episodeNumber !== undefined) slim.episodeNumber = toIntOrNull(m.episodeNumber);
  if (m.lastWatchedAt !== undefined) slim.lastWatchedAt = toBigInt(m.lastWatchedAt, nowMs());

  return slim;
}

function generateShareSlug(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(7);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

async function allocateUniqueShareSlug(tx: DbTx): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateShareSlug();
    const existing = await tx
      .select({ id: mediaLists.id })
      .from(mediaLists)
      .where(eq(mediaLists.shareSlug, candidate))
      .then((r) => r[0]);
    if (!existing) return candidate;
  }
  return `${generateShareSlug()}${Math.random().toString(36).slice(2, 5)}`;
}

function serializeMediaList(
  row: typeof mediaLists.$inferSelect,
  itemsRows: (typeof mediaListItems.$inferSelect)[],
  viewerProfileId?: string | null,
): MediaList {
  const sorted = [...itemsRows].sort((a, b) => a.position - b.position);
  const isAuthorViewing = Boolean(viewerProfileId && row.profileId && row.profileId === viewerProfileId);
  return {
    id: row.id,
    name: row.name,
    itemIds: sorted.map((i) => i.mediaId),
    items: sorted.map((i) => i.media as any),
    createdAt: Number(row.createdAt),
    isPublic: Boolean(row.isPublic),
    isFrozen: Boolean(row.isFrozen),
    shareSlug: row.shareSlug ?? null,
    authorProfileId: row.authorProfileId ?? null,
    authorName: row.authorName ?? null,
    authorAvatar: row.authorAvatar ?? null,
    remixedFromListId: row.remixedFromListId ?? null,
    remixedFromSlug: row.remixedFromSlug ?? null,
    remixedFromAuthorName: row.remixedFromAuthorName ?? null,
    remixedSourceSnapshot: Array.isArray(row.remixedSourceSnapshot) ? row.remixedSourceSnapshot : null,
    ...(isAuthorViewing ? { remixCount: Number(row.remixCount ?? 0) } : {}),
    publishedAt: row.publishedAt != null ? Number(row.publishedAt) : null,
  };
}

function arraysEqualExact(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function registerDataRoute(app: Express): void {
  // ---- account state ----
  app.get('/api/account/state', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const payload = await withUserDb(userId, async (db) => {
        await db.insert(users).values({ id: userId }).onConflictDoNothing();

        const profileRows = await db.select().from(profiles).where(eq(profiles.userId, userId));
        const profileList: Profile[] = profileRows.map((r) => ({
          id: r.id,
          name: r.name,
          avatar: r.avatar,
          avatarConfig: r.avatarConfig as any,
          tasteFavorites: Array.isArray(r.tasteFavorites) ? r.tasteFavorites : undefined,
          isKids: r.isKids,
          pin: undefined,
          pinHash: r.pinHash ?? undefined,
        }));

        const settingsRows = await db.select().from(profileSettings).where(eq(profileSettings.userId, userId));
        const settingsMap = new Map(settingsRows.map((r) => [r.profileId, r]));

        const watchRows = await db.select().from(watchlistItems).where(eq(watchlistItems.userId, userId));
        const cwRows = await db.select().from(continueWatching).where(eq(continueWatching.userId, userId));
        const listRows = await db.select().from(mediaLists).where(eq(mediaLists.userId, userId));
        const listIds = listRows.map((l) => l.id);
        const listItemRows = listIds.length > 0
          ? await db.select().from(mediaListItems).where(inArray(mediaListItems.listId, listIds))
          : [];

        const userRow = await db.select().from(users).where(eq(users.id, userId)).then((r) => r[0]);
        const platformRow = await db.select().from(platformSettings).where(eq(platformSettings.userId, userId)).then((r) => r[0]);

        const ratingRows = await db.select().from(ratings).where(eq(ratings.userId, userId));
        const watchedTitleRows = await db.select().from(watchedTitles).where(eq(watchedTitles.userId, userId));
        const watchedEpisodeRows = await db.select().from(watchedEpisodes).where(eq(watchedEpisodes.userId, userId));
        const notInterestedRows = await db.select().from(notInterested).where(eq(notInterested.userId, userId));
        const positionRows = await db.select().from(playbackPositions).where(eq(playbackPositions.userId, userId));
        // Drop empty notes so drafts never accumulate in the database.
        await db.delete(notes).where(and(eq(notes.userId, userId), eq(notes.content, '')));
        const noteRows = await db.select().from(notes).where(eq(notes.userId, userId));

        const profileData: Record<string, ProfileData> = {};
        for (const p of profileList) {
          const s = settingsMap.get(p.id);
          profileData[p.id] = {
            watchlist: watchRows.filter((r) => r.profileId === p.id).map((r) => r.media as any),
            settings: s ? {
              autoplay: s.autoplay,
              autoplayNext: s.autoplayNext,
              matureAudio: s.matureAudio,
              language: s.language,
              subtitles: s.subtitles,
            } : { autoplay: true, autoplayNext: true, matureAudio: false, language: 'English', subtitles: false },
            continueWatching: cwRows
              .filter((r) => r.profileId === p.id)
              .sort((a, b) => Number(b.lastWatchedAt) - Number(a.lastWatchedAt))
              .map((r) => ({
                ...(r.media as any),
                currentTime: r.currentTime,
                duration: r.duration,
                ...(r.episodeId ? { episodeId: r.episodeId } : {}),
                ...(r.seasonNumber != null ? { seasonNumber: r.seasonNumber } : {}),
                ...(r.episodeNumber != null ? { episodeNumber: r.episodeNumber } : {}),
                lastWatchedAt: Number(r.lastWatchedAt),
              })),
            lists: listRows
              .filter((l) => l.profileId === p.id)
              .map((l) => {
                const itemsForList = listItemRows.filter((i) => i.listId === l.id);
                return serializeMediaList(l, itemsForList, p.id);
              }),
          };
        }

        return {
          user: {
            id: userId,
            email: userRow?.email ?? null,
            firstName: userRow?.firstName ?? null,
            lastName: userRow?.lastName ?? null,
            imageUrl: userRow?.imageUrl ?? null,
          },
          profiles: profileList,
          activeProfileId: userRow?.activeProfileId ?? null,
          profileData,
          platformSettings: platformRow ? {
            interfaceLanguage: platformRow.interfaceLanguage,
            contentRegion: platformRow.contentRegion,
            contentCountry: platformRow.contentCountry,
            countryIso: platformRow.countryIso,
          } : null,
          onboarding: userRow?.onboarding ?? null,
          notes: noteRows.map((n) => ({
            id: n.id,
            profileId: n.profileId,
            mediaId: n.mediaId,
            content: n.content,
            createdAt: n.createdAt.toISOString(),
            updatedAt: n.updatedAt.toISOString(),
          })),
          details: {
            ratings: ratingRows.reduce((acc: any, r) => {
              acc[r.profileId] = acc[r.profileId] || {};
              acc[r.profileId][r.mediaId] = r.rating;
              return acc;
            }, {}),
            watchedTitles: watchedTitleRows.reduce((acc: any, r) => {
              acc[r.profileId] = acc[r.profileId] || {};
              acc[r.profileId][r.mediaId] = r.watched;
              return acc;
            }, {}),
            watchedEpisodes: watchedEpisodeRows.reduce((acc: any, r) => {
              acc[r.profileId] = acc[r.profileId] || {};
              acc[r.profileId][r.episodeKey] = r.watched;
              return acc;
            }, {}),
            notInterested: notInterestedRows.reduce((acc: any, r) => {
              acc[r.profileId] = acc[r.profileId] || {};
              acc[r.profileId][r.mediaId] = true;
              return acc;
            }, {}),
            playbackPositions: positionRows.reduce((acc: any, r) => {
              acc[r.profileId] = acc[r.profileId] || {};
              acc[r.profileId][`${r.mediaId}:${r.episodeKey}`] = r.position;
              return acc;
            }, {}),
          },
        };
      });

      res.setHeader('Cache-Control', 'no-store');
      return res.json(payload);
    } catch (err) {
      console.error('[data] GET /api/account/state failed:', err);
      return res.status(500).json({ error: 'Failed to load account state' });
    }
  });

  // ---- sync (upsert client state safely inside RLS transaction) ----
  app.post('/api/account/sync', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);

      await withUserDb(userId, async (db) => {
        const hasActiveProfileId = typeof body.activeProfileId === 'string' && body.activeProfileId.trim().length > 0 && body.activeProfileId.trim().length <= MAX_ID_LEN;
        const hasOnboarding = body.onboarding && typeof body.onboarding === 'object' && !Array.isArray(body.onboarding) && Object.keys(body.onboarding).length > 0;

        await db.insert(users).values({
          id: userId,
          email: optBoundedStr(body.user?.email, 320) ?? null,
          firstName: optBoundedStr(body.user?.firstName, 120) ?? null,
          lastName: optBoundedStr(body.user?.lastName, 120) ?? null,
          imageUrl: optBoundedStr(body.user?.imageUrl, 1024) ?? null,
          onboarding: hasOnboarding ? body.onboarding : null,
          activeProfileId: hasActiveProfileId ? body.activeProfileId.trim() : null,
        }).onConflictDoUpdate({
          target: users.id,
          set: {
            ...(body.user?.email != null ? { email: optBoundedStr(body.user.email, 320) ?? null } : {}),
            ...(body.user?.firstName != null ? { firstName: optBoundedStr(body.user.firstName, 120) ?? null } : {}),
            ...(body.user?.lastName != null ? { lastName: optBoundedStr(body.user.lastName, 120) ?? null } : {}),
            ...(body.user?.imageUrl != null ? { imageUrl: optBoundedStr(body.user.imageUrl, 1024) ?? null } : {}),
            ...(hasOnboarding ? { onboarding: body.onboarding } : {}),
            ...(hasActiveProfileId ? { activeProfileId: body.activeProfileId.trim() } : {}),
            updatedAt: new Date(),
          },
        });

        const profilesRaw = Array.isArray(body.profiles) ? (body.profiles as Profile[]).slice(0, MAX_PROFILES_SYNC) : [];
        const validProfiles = profilesRaw.filter(
          (p) => p && typeof p.id === 'string' && p.id.trim().length > 0 && p.id.trim().length <= MAX_ID_LEN && typeof p.name === 'string',
        );

        // Upsert profiles first so composite FKs hold for all child writes
        for (const p of validProfiles) {
          const cleanProfileId = p.id.trim();
          const cleanName = p.name.trim().slice(0, 80) || 'Profile';
          const tasteFavorites = Array.isArray((p as any).tasteFavorites)
            ? (p as any).tasteFavorites.slice(0, 50).map((x: unknown) => String(x).slice(0, MAX_ID_LEN)).filter(Boolean)
            : undefined;
          const safeAvatar = optBoundedAvatar(p.avatar);
          await db.insert(profiles).values({
            id: cleanProfileId,
            userId,
            name: cleanName,
            avatar: safeAvatar,
            avatarConfig: p.avatarConfig ?? null,
            tasteFavorites: tasteFavorites ?? null,
            isKids: !!p.isKids,
            pinHash: optBoundedStr((p as any).pinHash, 256) ?? null,
          }).onConflictDoUpdate({
            target: [profiles.userId, profiles.id],
            set: {
              name: cleanName,
              avatar: safeAvatar,
              avatarConfig: p.avatarConfig ?? null,
              ...(tasteFavorites !== undefined ? { tasteFavorites } : {}),
              isKids: !!p.isKids,
              pinHash: optBoundedStr((p as any).pinHash, 256) ?? null,
              updatedAt: new Date(),
            },
          });
        }

        // Remove deleted profiles & cascade all per-profile child tables (unless merge-only sync)
        const shouldPruneMissing = body.pruneMissingProfiles !== false;
        if (shouldPruneMissing && Array.isArray(body.profiles) && validProfiles.length > 0) {
          const keepIds = validProfiles.map((p) => p.id.trim());
          await db.delete(profileSettings).where(and(eq(profileSettings.userId, userId), notInArray(profileSettings.profileId, keepIds)));
          await db.delete(watchlistItems).where(and(eq(watchlistItems.userId, userId), notInArray(watchlistItems.profileId, keepIds)));
          await db.delete(continueWatching).where(and(eq(continueWatching.userId, userId), notInArray(continueWatching.profileId, keepIds)));
          await db.delete(notes).where(and(eq(notes.userId, userId), notInArray(notes.profileId, keepIds)));
          await db.delete(ratings).where(and(eq(ratings.userId, userId), notInArray(ratings.profileId, keepIds)));
          await db.delete(watchedTitles).where(and(eq(watchedTitles.userId, userId), notInArray(watchedTitles.profileId, keepIds)));
          await db.delete(watchedEpisodes).where(and(eq(watchedEpisodes.userId, userId), notInArray(watchedEpisodes.profileId, keepIds)));
          await db.delete(notInterested).where(and(eq(notInterested.userId, userId), notInArray(notInterested.profileId, keepIds)));
          await db.delete(playbackPositions).where(and(eq(playbackPositions.userId, userId), notInArray(playbackPositions.profileId, keepIds)));
          const stalePrivateLists = await db.select({ id: mediaLists.id }).from(mediaLists)
            .where(and(eq(mediaLists.userId, userId), eq(mediaLists.isPublic, false), notInArray(mediaLists.profileId, keepIds)));
          if (stalePrivateLists.length > 0) {
            await db.delete(mediaLists).where(inArray(mediaLists.id, stalePrivateLists.map((l) => l.id)));
          }
          await db.delete(profiles).where(and(eq(profiles.userId, userId), notInArray(profiles.id, keepIds)));
        }

        // Load verified owned profile IDs for this user so no unowned/stale profileId can ever be written
        const ownedProfileRows = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.userId, userId));
        const ownedProfileIds = new Set(ownedProfileRows.map((r) => r.id));

        const profileDataIn = (body.profileData && typeof body.profileData === 'object' && !Array.isArray(body.profileData)
          ? body.profileData
          : {}) as Record<string, ProfileData>;

        for (const [rawProfileId, data] of Object.entries(profileDataIn)) {
          const profileId = boundedStr(rawProfileId);
          if (!profileId || !ownedProfileIds.has(profileId) || !data || typeof data !== 'object') continue;

          // 1. Settings
          const s = data.settings as ProfileSettings | undefined;
          if (s && typeof s === 'object') {
            await db.insert(profileSettings).values({
              userId,
              profileId,
              autoplay: s.autoplay ?? true,
              autoplayNext: s.autoplayNext ?? true,
              matureAudio: s.matureAudio ?? false,
              language: optBoundedStr(s.language, 64) ?? 'English',
              subtitles: s.subtitles ?? false,
            }).onConflictDoUpdate({
              target: [profileSettings.userId, profileSettings.profileId],
              set: {
                autoplay: s.autoplay ?? true,
                autoplayNext: s.autoplayNext ?? true,
                matureAudio: s.matureAudio ?? false,
                language: optBoundedStr(s.language, 64) ?? 'English',
                subtitles: s.subtitles ?? false,
                updatedAt: new Date(),
              },
            });
          }

          // 2. Watchlist: deduplicate + slim before syncing; upsert and prune removed
          if (Array.isArray(data.watchlist)) {
            const dedupWatch = new Map<string, any>();
            for (const m of data.watchlist.slice(0, 1000)) {
              const mediaId = boundedStr(m?.id);
              if (!mediaId) continue;
              if (!dedupWatch.has(mediaId)) dedupWatch.set(mediaId, slimMedia(m));
            }
            const keepWatchIds = [...dedupWatch.keys()];
            if (keepWatchIds.length === 0) {
              await db.delete(watchlistItems).where(and(eq(watchlistItems.userId, userId), eq(watchlistItems.profileId, profileId)));
            } else {
              await db.delete(watchlistItems).where(and(
                eq(watchlistItems.userId, userId),
                eq(watchlistItems.profileId, profileId),
                notInArray(watchlistItems.mediaId, keepWatchIds),
              ));
              const addedAt = nowMs();
              for (const [mediaId, media] of dedupWatch) {
                await db.insert(watchlistItems).values({
                  userId, profileId, mediaId, media, addedAt,
                }).onConflictDoUpdate({
                  target: [watchlistItems.userId, watchlistItems.profileId, watchlistItems.mediaId],
                  set: { media },
                });
              }
            }
          }

          // 3. Continue watching
          if (Array.isArray(data.continueWatching)) {
            const dedupCw = new Map<string, {
              mediaId: string;
              episodeId: string;
              currentTime: number;
              duration: number;
              seasonNumber: number | null;
              episodeNumber: number | null;
              lastWatchedAt: number;
              media: any;
            }>();
            for (const m of data.continueWatching.slice(0, 300)) {
              const mediaId = boundedStr(m?.id);
              if (!mediaId) continue;
              const episodeId = String((m as any).episodeId ?? '').slice(0, MAX_ID_LEN);
              const key = `${mediaId}\u0000${episodeId}`;
              const candidate = {
                mediaId,
                episodeId,
                currentTime: Math.max(0, toInt((m as any).currentTime, 0)),
                duration: Math.max(0, toInt((m as any).duration, 0)),
                seasonNumber: toIntOrNull((m as any).seasonNumber),
                episodeNumber: toIntOrNull((m as any).episodeNumber),
                lastWatchedAt: toBigInt((m as any).lastWatchedAt, nowMs()),
                media: slimMedia(m),
              };
              const existing = dedupCw.get(key);
              if (!existing || candidate.lastWatchedAt >= existing.lastWatchedAt) {
                dedupCw.set(key, candidate);
              }
            }

            const existingCwRows = await db.select({
              mediaId: continueWatching.mediaId,
              episodeId: continueWatching.episodeId,
            }).from(continueWatching).where(and(eq(continueWatching.userId, userId), eq(continueWatching.profileId, profileId)));

            for (const row of existingCwRows) {
              const key = `${row.mediaId}\u0000${row.episodeId ?? ''}`;
              if (!dedupCw.has(key)) {
                await db.delete(continueWatching).where(and(
                  eq(continueWatching.userId, userId),
                  eq(continueWatching.profileId, profileId),
                  eq(continueWatching.mediaId, row.mediaId),
                  eq(continueWatching.episodeId, row.episodeId ?? ''),
                ));
              }
            }

            for (const cw of dedupCw.values()) {
              await db.insert(continueWatching).values({
                userId, profileId, ...cw,
              }).onConflictDoUpdate({
                target: [continueWatching.userId, continueWatching.profileId, continueWatching.mediaId, continueWatching.episodeId],
                set: {
                  currentTime: cw.currentTime,
                  duration: cw.duration,
                  seasonNumber: cw.seasonNumber,
                  episodeNumber: cw.episodeNumber,
                  lastWatchedAt: cw.lastWatchedAt,
                  media: cw.media,
                },
              });
            }
          }

          // 4. Lists are server-authoritative via direct /api/lists/* endpoints.
          //    /api/account/sync only seeds legacy lists if this profile has zero server lists yet.
          if (Array.isArray(data.lists) && data.lists.length > 0) {
            const existingLists = await db.select({ id: mediaLists.id })
              .from(mediaLists)
              .where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));
            if (existingLists.length === 0) {
              const validLists = (data.lists as MediaList[])
                .slice(0, MAX_LISTS_PER_PROFILE)
                .filter((l) => l && typeof l.id === 'string' && l.id.trim().length > 0 && l.id.trim().length <= MAX_ID_LEN);

              for (const l of validLists) {
                const listId = l.id.trim();
                const existingById = await db.select({ id: mediaLists.id, userId: mediaLists.userId })
                  .from(mediaLists)
                  .where(eq(mediaLists.id, listId))
                  .then((r) => r[0]);
                if (existingById) continue;

                const createdAt = toBigInt(l.createdAt, nowMs());
                const listName = optBoundedStr(l.name, 120) ?? 'Untitled list';
                await db.insert(mediaLists).values({
                  id: listId,
                  userId,
                  profileId,
                  name: listName,
                  createdAt,
                }).onConflictDoNothing();

                const dedupItems = new Map<string, { position: number; media: any }>();
                const rawItems = Array.isArray(l.items) ? l.items.slice(0, MAX_ITEMS_PER_LIST) : [];
                for (let i = 0; i < rawItems.length; i++) {
                  const m = rawItems[i];
                  const mediaId = boundedStr(m?.id);
                  if (!mediaId) continue;
                  if (!dedupItems.has(mediaId)) {
                    dedupItems.set(mediaId, { position: i, media: slimMedia(m) });
                  }
                }
                for (const [mediaId, entry] of dedupItems) {
                  await db.insert(mediaListItems).values({
                    listId,
                    mediaId,
                    position: toInt(entry.position, 0),
                    media: entry.media,
                    addedAt: createdAt,
                  }).onConflictDoNothing();
                }
              }
            }
          }
        }

        // Platform settings
        const ps = body.platformSettings;
        if (ps && typeof ps === 'object' && !Array.isArray(ps)) {
          await db.insert(platformSettings).values({
            userId,
            interfaceLanguage: optBoundedStr(ps.interfaceLanguage, 64) ?? 'English',
            contentRegion: optBoundedStr(ps.contentRegion, 120) ?? 'Global / Standard',
            contentCountry: optBoundedStr(ps.contentCountry, 120) ?? null,
            countryIso: optBoundedStr(ps.countryIso, 12) ?? null,
          }).onConflictDoUpdate({
            target: platformSettings.userId,
            set: {
              interfaceLanguage: optBoundedStr(ps.interfaceLanguage, 64) ?? 'English',
              contentRegion: optBoundedStr(ps.contentRegion, 120) ?? 'Global / Standard',
              contentCountry: optBoundedStr(ps.contentCountry, 120) ?? null,
              countryIso: optBoundedStr(ps.countryIso, 12) ?? null,
              updatedAt: new Date(),
            },
          });
        }

        // Details state: only write for verified owned profiles
        const details = body.details;
        if (details && typeof details === 'object' && !Array.isArray(details)) {
          for (const [rawPid, map] of Object.entries(details.ratings ?? {})) {
            const profileId = boundedStr(rawPid);
            if (!profileId || !ownedProfileIds.has(profileId) || !map || typeof map !== 'object') continue;
            for (const [rawMid, rating] of Object.entries(map as any)) {
              const mediaId = boundedStr(rawMid);
              if (!mediaId || typeof rating !== 'string' || !VALID_RATINGS.has(rating)) continue;
              await db.insert(ratings).values({ userId, profileId, mediaId, rating })
                .onConflictDoUpdate({
                  target: [ratings.userId, ratings.profileId, ratings.mediaId],
                  set: { rating, updatedAt: new Date() },
                });
            }
          }
          for (const [rawPid, map] of Object.entries(details.watchedTitles ?? {})) {
            const profileId = boundedStr(rawPid);
            if (!profileId || !ownedProfileIds.has(profileId) || !map || typeof map !== 'object') continue;
            for (const [rawMid, watched] of Object.entries(map as any)) {
              const mediaId = boundedStr(rawMid);
              if (!mediaId || !watched) continue;
              await db.insert(watchedTitles).values({ userId, profileId, mediaId, watched: true })
                .onConflictDoUpdate({
                  target: [watchedTitles.userId, watchedTitles.profileId, watchedTitles.mediaId],
                  set: { watched: true, updatedAt: new Date() },
                });
            }
          }
          for (const [rawPid, map] of Object.entries(details.watchedEpisodes ?? {})) {
            const profileId = boundedStr(rawPid);
            if (!profileId || !ownedProfileIds.has(profileId) || !map || typeof map !== 'object') continue;
            for (const [rawEpKey, watched] of Object.entries(map as any)) {
              const episodeKey = boundedStr(rawEpKey);
              if (!episodeKey || !watched) continue;
              await db.insert(watchedEpisodes).values({ userId, profileId, episodeKey, watched: true })
                .onConflictDoUpdate({
                  target: [watchedEpisodes.userId, watchedEpisodes.profileId, watchedEpisodes.episodeKey],
                  set: { watched: true, updatedAt: new Date() },
                });
            }
          }
          for (const [rawPid, map] of Object.entries(details.notInterested ?? {})) {
            const profileId = boundedStr(rawPid);
            if (!profileId || !ownedProfileIds.has(profileId) || !map || typeof map !== 'object') continue;
            for (const [rawMid, flag] of Object.entries(map as any)) {
              const mediaId = boundedStr(rawMid);
              if (!mediaId || !flag) continue;
              await db.insert(notInterested).values({ userId, profileId, mediaId }).onConflictDoNothing();
            }
          }
          for (const [rawPid, map] of Object.entries(details.playbackPositions ?? {})) {
            const profileId = boundedStr(rawPid);
            if (!profileId || !ownedProfileIds.has(profileId) || !map || typeof map !== 'object') continue;
            for (const [key, position] of Object.entries(map as any)) {
              const separator = String(key).indexOf(':');
              if (separator < 0) continue;
              const mediaId = boundedStr(String(key).slice(0, separator));
              const episodeKey = boundedStr(String(key).slice(separator + 1));
              if (!mediaId || !episodeKey) continue;
              const posInt = Math.max(0, toInt(position, 0));
              await db.insert(playbackPositions).values({ userId, profileId, mediaId, episodeKey, position: posInt })
                .onConflictDoUpdate({
                  target: [playbackPositions.userId, playbackPositions.profileId, playbackPositions.mediaId, playbackPositions.episodeKey],
                  set: { position: posInt, updatedAt: new Date() },
                });
            }
          }
        }
      });

      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/account/sync failed:', err);
      return res.status(500).json({ error: 'Account sync failed' });
    }
  });

  // ---- server-authoritative granular routes ----

  // Profile save (create or update)
  app.post('/api/profiles/save', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const p = body.profile;
      const cleanProfileId = boundedStr(p?.id);
      if (!cleanProfileId) return res.status(400).json({ error: 'Valid profile id is required' });

      const cleanName = optBoundedStr(p?.name, 80) || 'Profile';
      const safeAvatar = optBoundedAvatar(p?.avatar);
      const tasteFavorites = Array.isArray(p?.tasteFavorites)
        ? p.tasteFavorites.slice(0, 50).map((x: unknown) => String(x).slice(0, MAX_ID_LEN)).filter(Boolean)
        : undefined;

      await withUserDb(userId, async (db) => {
        await db.insert(users).values({ id: userId }).onConflictDoNothing();

        await db.insert(profiles).values({
          id: cleanProfileId,
          userId,
          name: cleanName,
          avatar: safeAvatar,
          avatarConfig: p?.avatarConfig ?? null,
          tasteFavorites: tasteFavorites ?? null,
          isKids: !!p?.isKids,
          pinHash: optBoundedStr(p?.pinHash, 256) ?? null,
        }).onConflictDoUpdate({
          target: [profiles.userId, profiles.id],
          set: {
            name: cleanName,
            avatar: safeAvatar,
            avatarConfig: p?.avatarConfig ?? null,
            ...(tasteFavorites !== undefined ? { tasteFavorites } : {}),
            isKids: !!p?.isKids,
            pinHash: optBoundedStr(p?.pinHash, 256) ?? null,
            updatedAt: new Date(),
          },
        });

        const s = body.settings as ProfileSettings | undefined;
        if (s && typeof s === 'object') {
          await db.insert(profileSettings).values({
            userId,
            profileId: cleanProfileId,
            autoplay: s.autoplay ?? true,
            autoplayNext: s.autoplayNext ?? true,
            matureAudio: s.matureAudio ?? false,
            language: optBoundedStr(s.language, 64) ?? 'English',
            subtitles: s.subtitles ?? false,
          }).onConflictDoUpdate({
            target: [profileSettings.userId, profileSettings.profileId],
            set: {
              autoplay: s.autoplay ?? true,
              autoplayNext: s.autoplayNext ?? true,
              matureAudio: s.matureAudio ?? false,
              language: optBoundedStr(s.language, 64) ?? 'English',
              subtitles: s.subtitles ?? false,
              updatedAt: new Date(),
            },
          });
        }

        // Keep active (non-frozen) public list author attribution synced with profile name/avatar edits
        await db.update(mediaLists)
          .set({
            authorName: cleanName,
            authorAvatar: safeAvatar,
            updatedAt: new Date(),
          })
          .where(and(
            eq(mediaLists.userId, userId),
            eq(mediaLists.profileId, cleanProfileId),
            eq(mediaLists.isFrozen, false),
          ));
      });

      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/profiles/save failed:', err);
      return res.status(500).json({ error: 'Failed to save profile' });
    }
  });

  // Profile delete
  app.post('/api/profiles/delete', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      if (!profileId) return res.status(400).json({ error: 'profileId is required' });

      const status = await withUserDb(userId, async (db) => {
        const owned = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.userId, userId));
        if (owned.length <= 1) {
          return 400 as const;
        }
        if (!owned.some((p) => p.id === profileId)) {
          return 404 as const;
        }

        await db.delete(profiles).where(and(eq(profiles.userId, userId), eq(profiles.id, profileId)));

        await db.update(users)
          .set({ activeProfileId: null, updatedAt: new Date() })
          .where(and(eq(users.id, userId), eq(users.activeProfileId, profileId)));

        return 200 as const;
      });

      if (status === 400) return res.status(400).json({ error: 'Cannot delete only profile' });
      if (status === 404) return res.status(404).json({ error: 'Profile not found' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/profiles/delete failed:', err);
      return res.status(500).json({ error: 'Failed to delete profile' });
    }
  });

  // Profile settings update
  app.post('/api/profiles/settings', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const s = body.settings as Partial<ProfileSettings> | undefined;
      if (!profileId || !s || typeof s !== 'object') {
        return res.status(400).json({ error: 'profileId and settings required' });
      }

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;

        await db.insert(profileSettings).values({
          userId,
          profileId,
          autoplay: s.autoplay ?? true,
          autoplayNext: s.autoplayNext ?? true,
          matureAudio: s.matureAudio ?? false,
          language: optBoundedStr(s.language, 64) ?? 'English',
          subtitles: s.subtitles ?? false,
        }).onConflictDoUpdate({
          target: [profileSettings.userId, profileSettings.profileId],
          set: {
            ...(s.autoplay !== undefined ? { autoplay: s.autoplay } : {}),
            ...(s.autoplayNext !== undefined ? { autoplayNext: s.autoplayNext } : {}),
            ...(s.matureAudio !== undefined ? { matureAudio: s.matureAudio } : {}),
            ...(s.language !== undefined ? { language: optBoundedStr(s.language, 64) ?? 'English' } : {}),
            ...(s.subtitles !== undefined ? { subtitles: s.subtitles } : {}),
            updatedAt: new Date(),
          },
        });

        return 200 as const;
      });

      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/profiles/settings failed:', err);
      return res.status(500).json({ error: 'Failed to save profile settings' });
    }
  });

  // Watchlist toggle
  app.post('/api/watchlist/toggle', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.media?.id);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and media.id required' });

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;

        const existing = await db.select({ mediaId: watchlistItems.mediaId })
          .from(watchlistItems)
          .where(and(
            eq(watchlistItems.userId, userId),
            eq(watchlistItems.profileId, profileId),
            eq(watchlistItems.mediaId, mediaId),
          ))
          .then((r) => r[0]);

        if (existing) {
          await db.delete(watchlistItems).where(and(
            eq(watchlistItems.userId, userId),
            eq(watchlistItems.profileId, profileId),
            eq(watchlistItems.mediaId, mediaId),
          ));
          return { status: 200 as const, inWatchlist: false };
        } else {
          const media = slimMedia(body.media);
          await db.insert(watchlistItems).values({
            userId,
            profileId,
            mediaId,
            media,
            addedAt: nowMs(),
          });
          return { status: 200 as const, inWatchlist: true };
        }
      });

      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true, inWatchlist: status.inWatchlist });
    } catch (err) {
      console.error('[data] POST /api/watchlist/toggle failed:', err);
      return res.status(500).json({ error: 'Failed to toggle watchlist item' });
    }
  });

  // Server-authoritative list fetch for active profile (zero localStorage dependency)
  app.get('/api/lists', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const profileId = boundedStr(req.query.profileId);
      if (!profileId) return res.status(400).json({ error: 'profileId required' });

      const result = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return { status: 403 as const };

        const rows = await db
          .select()
          .from(mediaLists)
          .where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .orderBy(asc(mediaLists.createdAt));

        const listIds = rows.map((r) => r.id);
        const itemRows = listIds.length > 0
          ? await db.select().from(mediaListItems).where(inArray(mediaListItems.listId, listIds))
          : [];

        const lists = rows.map((row) =>
          serializeMediaList(row, itemRows.filter((i) => i.listId === row.id), profileId),
        );
        return { status: 200 as const, lists };
      });

      if (result.status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ lists: result.lists });
    } catch (err) {
      console.error('[data] GET /api/lists failed:', err);
      return res.status(500).json({ error: 'Failed to load custom lists' });
    }
  });

  // Media list create (supports isPublic + optional initialItem)
  app.post('/api/lists/create', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listName = optBoundedStr(body.name, 120) || 'Untitled list';
      const listId = boundedStr(body.id) || `list_${nowMs()}_${Math.random().toString(36).substring(2, 9)}`;
      const wantPublic = Boolean(body.isPublic);
      if (!profileId) return res.status(400).json({ error: 'profileId required' });

      const result = await withUserDb(userId, async (db) => {
        const profileRow = await db
          .select()
          .from(profiles)
          .where(and(eq(profiles.userId, userId), eq(profiles.id, profileId)))
          .then((r) => r[0]);
        if (!profileRow) return { status: 403 as const, error: 'Profile not owned by user' };
        if (wantPublic && profileRow.isKids) {
          return { status: 403 as const, error: 'Kids profiles cannot create public lists' };
        }

        const existingCount = await db
          .select({ id: mediaLists.id })
          .from(mediaLists)
          .where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));
        if (existingCount.length >= MAX_LISTS_PER_PROFILE) {
          return { status: 400 as const, error: 'List limit reached for this profile' };
        }

        const ts = nowMs();
        const shareSlug = wantPublic ? await allocateUniqueShareSlug(db) : null;

        const [inserted] = await db
          .insert(mediaLists)
          .values({
            id: listId,
            userId,
            profileId,
            name: listName,
            isPublic: wantPublic,
            isFrozen: false,
            shareSlug,
            authorProfileId: profileRow.id,
            authorName: profileRow.name,
            authorAvatar: profileRow.avatar,
            publishedAt: wantPublic ? ts : null,
            createdAt: ts,
            updatedAt: new Date(),
          })
          .onConflictDoNothing()
          .returning();

        const createdRow = inserted ?? (await db.select().from(mediaLists).where(eq(mediaLists.id, listId)).then((r) => r[0]));
        if (!createdRow) return { status: 500 as const, error: 'Failed to persist list' };

        const insertedItems: (typeof mediaListItems.$inferSelect)[] = [];
        const initMediaId = boundedStr(body.initialItem?.id);
        if (initMediaId) {
          const media = slimMedia(body.initialItem);
          const [itemRow] = await db
            .insert(mediaListItems)
            .values({
              listId: createdRow.id,
              mediaId: initMediaId,
              position: 0,
              media,
              addedAt: ts,
            })
            .onConflictDoNothing()
            .returning();
          if (itemRow) insertedItems.push(itemRow);
        }

        return {
          status: 200 as const,
          list: serializeMediaList(createdRow, insertedItems, profileId),
        };
      });

      if (result.status !== 200) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ ok: true, listId: result.list.id, list: result.list });
    } catch (err) {
      console.error('[data] POST /api/lists/create failed:', err);
      return res.status(500).json({ error: 'Failed to create list' });
    }
  });

  // Media list visibility toggle (Public <-> Private with anti-spam remix edit gate & strict 2-step name confirmation)
  app.post('/api/lists/visibility', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listId = boundedStr(body.listId);
      const isPublic = typeof body.isPublic === 'boolean' ? body.isPublic : null;
      if (!profileId || !listId || isPublic === null) {
        return res.status(400).json({ error: 'profileId, listId, and boolean isPublic required' });
      }

      const result = await withUserDb(userId, async (db) => {
        const profileRow = await db
          .select()
          .from(profiles)
          .where(and(eq(profiles.userId, userId), eq(profiles.id, profileId)))
          .then((r) => r[0]);
        if (!profileRow) return { status: 403 as const, code: 'FORBIDDEN', error: 'Profile not owned by user' };

        const listRow = await db
          .select()
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (!listRow) return { status: 404 as const, code: 'NOT_FOUND', error: 'List not found' };
        if (listRow.isFrozen) {
          return { status: 403 as const, code: 'LIST_FROZEN', error: 'This list is permanently read-only.' };
        }

        const itemRows = await db
          .select()
          .from(mediaListItems)
          .where(eq(mediaListItems.listId, listId))
          .orderBy(asc(mediaListItems.position));

        if (isPublic) {
          if (profileRow.isKids) {
            return { status: 403 as const, code: 'KIDS_FORBIDDEN', error: 'Kids profiles cannot publish public lists.' };
          }
          // Anti-spam remix gate: remixed lists must have real content or order changes vs original snapshot
          if (Array.isArray(listRow.remixedSourceSnapshot)) {
            const currentOrderedIds = itemRows.map((i) => i.mediaId);
            if (arraysEqualExact(currentOrderedIds, listRow.remixedSourceSnapshot)) {
              return {
                status: 409 as const,
                code: 'REMIX_UNMODIFIED',
                error: 'You have not modified this remixed list yet. Add, remove, or reorder titles before making it public.',
              };
            }
          }

          const shareSlug = listRow.shareSlug || (await allocateUniqueShareSlug(db));
          const [updated] = await db
            .update(mediaLists)
            .set({
              isPublic: true,
              shareSlug,
              authorProfileId: listRow.authorProfileId || profileRow.id,
              authorName: profileRow.name,
              authorAvatar: profileRow.avatar,
              publishedAt: listRow.publishedAt ?? nowMs(),
              updatedAt: new Date(),
            })
            .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
            .returning();

          return {
            status: 200 as const,
            list: serializeMediaList(updated ?? listRow, itemRows, profileId),
          };
        } else {
          // Strict exact case-sensitive match (no trim, no case folding)
          if (listRow.isPublic) {
            const confirmName = typeof body.confirmName === 'string' ? body.confirmName : '';
            if (confirmName !== listRow.name) {
              return {
                status: 400 as const,
                code: 'NAME_MISMATCH',
                error: 'List name does not match exactly. Check capitalization and spaces.',
              };
            }
          }

          const [updated] = await db
            .update(mediaLists)
            .set({
              isPublic: false,
              updatedAt: new Date(),
            })
            .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
            .returning();

          return {
            status: 200 as const,
            list: serializeMediaList(updated ?? listRow, itemRows, profileId),
          };
        }
      });

      if (result.status !== 200) {
        return res.status(result.status).json({ error: result.error, code: result.code });
      }
      return res.json({ ok: true, list: result.list });
    } catch (err) {
      console.error('[data] POST /api/lists/visibility failed:', err);
      return res.status(500).json({ error: 'Failed to update list visibility' });
    }
  });

  // Media list rename
  app.post('/api/lists/rename', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listId = boundedStr(body.listId);
      const name = optBoundedStr(body.name, 120);
      if (!profileId || !listId || !name) return res.status(400).json({ error: 'profileId, listId and name required' });

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;

        const existing = await db
          .select({ id: mediaLists.id, isFrozen: mediaLists.isFrozen })
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (!existing) return 404 as const;
        if (existing.isFrozen) return 403 as const;

        await db.update(mediaLists)
          .set({ name, updatedAt: new Date() })
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));

        return 200 as const;
      });

      if (status === 403) return res.status(403).json({ error: 'Action not allowed for this list or profile' });
      if (status === 404) return res.status(404).json({ error: 'List not found' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/lists/rename failed:', err);
      return res.status(500).json({ error: 'Failed to rename list' });
    }
  });

  // Media list delete
  app.post('/api/lists/delete', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listId = boundedStr(body.listId);
      if (!profileId || !listId) return res.status(400).json({ error: 'profileId and listId required' });

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;

        const existing = await db
          .select({ id: mediaLists.id, isFrozen: mediaLists.isFrozen })
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (existing?.isFrozen) return 403 as const;

        await db.delete(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));

        return 200 as const;
      });

      if (status === 403) return res.status(403).json({ error: 'Action not allowed for this list or profile' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/lists/delete failed:', err);
      return res.status(500).json({ error: 'Failed to delete list' });
    }
  });

  // Media list item add
  app.post('/api/lists/item/add', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listId = boundedStr(body.listId);
      const mediaId = boundedStr(body.media?.id);
      if (!profileId || !listId || !mediaId) return res.status(400).json({ error: 'profileId, listId and media.id required' });

      const status = await withUserDb(userId, async (db) => {
        const listRow = await db.select({ id: mediaLists.id, isFrozen: mediaLists.isFrozen })
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (!listRow) return 404 as const;
        if (listRow.isFrozen) return 403 as const;

        const existingItems = await db
          .select({ mediaId: mediaListItems.mediaId, position: mediaListItems.position })
          .from(mediaListItems)
          .where(eq(mediaListItems.listId, listId));
        const maxPos = existingItems.reduce((max, item) => Math.max(max, item.position), -1);
        const already = existingItems.find((i) => i.mediaId === mediaId);
        const nextPos = typeof body.position === 'number'
          ? toInt(body.position, maxPos + 1)
          : (already ? already.position : maxPos + 1);

        const media = slimMedia(body.media);
        await db.insert(mediaListItems).values({
          listId,
          mediaId,
          position: nextPos,
          media,
          addedAt: nowMs(),
        }).onConflictDoUpdate({
          target: [mediaListItems.listId, mediaListItems.mediaId],
          set: { media, position: nextPos },
        });

        await db.update(mediaLists).set({ updatedAt: new Date() }).where(eq(mediaLists.id, listId));

        return 200 as const;
      });

      if (status === 403) return res.status(403).json({ error: 'This list is frozen read-only' });
      if (status === 404) return res.status(404).json({ error: 'List not found or not owned' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/lists/item/add failed:', err);
      return res.status(500).json({ error: 'Failed to add item to list' });
    }
  });

  // Media list item remove
  app.post('/api/lists/item/remove', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listId = boundedStr(body.listId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !listId || !mediaId) return res.status(400).json({ error: 'profileId, listId and mediaId required' });

      const status = await withUserDb(userId, async (db) => {
        const listRow = await db.select({ id: mediaLists.id, isFrozen: mediaLists.isFrozen })
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (!listRow) return 404 as const;
        if (listRow.isFrozen) return 403 as const;

        await db.delete(mediaListItems)
          .where(and(eq(mediaListItems.listId, listId), eq(mediaListItems.mediaId, mediaId)));

        await db.update(mediaLists).set({ updatedAt: new Date() }).where(eq(mediaLists.id, listId));

        return 200 as const;
      });

      if (status === 403) return res.status(403).json({ error: 'This list is frozen read-only' });
      if (status === 404) return res.status(404).json({ error: 'List not found or not owned' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/lists/item/remove failed:', err);
      return res.status(500).json({ error: 'Failed to remove item from list' });
    }
  });

  // Media list items reorder (persists drag-and-drop position order directly to Neon)
  app.post('/api/lists/reorder', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const listId = boundedStr(body.listId);
      const orderedIdsRaw: unknown[] = Array.isArray(body.orderedMediaIds) ? body.orderedMediaIds : [];
      if (!profileId || !listId || orderedIdsRaw.length === 0) {
        return res.status(400).json({ error: 'profileId, listId and orderedMediaIds required' });
      }

      const orderedIds: string[] = [];
      const seen = new Set<string>();
      for (const raw of orderedIdsRaw.slice(0, MAX_ITEMS_PER_LIST)) {
        const clean = boundedStr(raw);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          orderedIds.push(clean);
        }
      }

      const result = await withUserDb(userId, async (db) => {
        const listRow = await db
          .select({ id: mediaLists.id, isFrozen: mediaLists.isFrozen })
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (!listRow) return { status: 404 as const };
        if (listRow.isFrozen) return { status: 403 as const };

        const existingItems = await db
          .select()
          .from(mediaListItems)
          .where(eq(mediaListItems.listId, listId))
          .orderBy(asc(mediaListItems.position));

        const existingSet = new Set(existingItems.map((i) => i.mediaId));
        const finalOrder: string[] = [];
        for (const id of orderedIds) {
          if (existingSet.has(id)) finalOrder.push(id);
        }
        for (const item of existingItems) {
          if (!finalOrder.includes(item.mediaId)) finalOrder.push(item.mediaId);
        }

        for (let idx = 0; idx < finalOrder.length; idx++) {
          await db
            .update(mediaListItems)
            .set({ position: idx })
            .where(and(eq(mediaListItems.listId, listId), eq(mediaListItems.mediaId, finalOrder[idx])));
        }

        await db.update(mediaLists).set({ updatedAt: new Date() }).where(eq(mediaLists.id, listId));
        return { status: 200 as const, itemIds: finalOrder };
      });

      if (result.status === 403) return res.status(403).json({ error: 'This list is frozen read-only' });
      if (result.status === 404) return res.status(404).json({ error: 'List not found or not owned' });
      return res.json({ ok: true, itemIds: result.itemIds });
    } catch (err) {
      console.error('[data] POST /api/lists/reorder failed:', err);
      return res.status(500).json({ error: 'Failed to reorder list items' });
    }
  });

  // Author-only remix count stats endpoint (open/focus + 60s light polling)
  app.get('/api/lists/:listId/stats', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const listId = boundedStr(req.params.listId);
      const profileId = boundedStr(req.query.profileId);
      if (!listId || !profileId) return res.status(400).json({ error: 'listId and profileId required' });

      const result = await withUserDb(userId, async (db) => {
        const listRow = await db
          .select({
            id: mediaLists.id,
            profileId: mediaLists.profileId,
            remixCount: mediaLists.remixCount,
            isPublic: mediaLists.isPublic,
            isFrozen: mediaLists.isFrozen,
            shareSlug: mediaLists.shareSlug,
          })
          .from(mediaLists)
          .where(and(eq(mediaLists.id, listId), eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)))
          .then((r) => r[0]);
        if (!listRow) return null;
        return listRow;
      });

      if (!result) return res.status(404).json({ error: 'List not found' });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        remixCount: Number(result.remixCount ?? 0),
        isPublic: Boolean(result.isPublic),
        isFrozen: Boolean(result.isFrozen),
        shareSlug: result.shareSlug ?? null,
      });
    } catch (err) {
      console.error('[data] GET /api/lists/:listId/stats failed:', err);
      return res.status(500).json({ error: 'Failed to load list stats' });
    }
  });

  // ---- analytics: session start or attach user/profile (authenticated + RLS) ----
  app.post('/api/analytics/session', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);

      const sessionId = await withUserDb(userId, async (db) => {
        await db.insert(users).values({ id: userId }).onConflictDoNothing();

        const requestedProfileId = boundedStr(body.profileId);
        const safeProfileId = requestedProfileId && (await isProfileOwned(db, userId, requestedProfileId))
          ? requestedProfileId
          : undefined;

        if (isUuid(body.sessionId)) {
          const existing = await db.select({ id: sessions.id, userId: sessions.userId })
            .from(sessions)
            .where(and(eq(sessions.id, body.sessionId), eq(sessions.userId, userId)))
            .then((r) => r[0]);
          if (existing) {
            if (safeProfileId !== undefined) {
              await db.update(sessions).set({
                profileId: safeProfileId,
              }).where(and(eq(sessions.id, existing.id), eq(sessions.userId, userId)));
            }
            return existing.id;
          }
        }

        const [row] = await db.insert(sessions).values({
          userId,
          profileId: safeProfileId,
          userAgent: optBoundedStr(body.userAgent, 512),
          browser: optBoundedStr(body.browser, 100),
          browserVersion: optBoundedStr(body.browserVersion, 64),
          os: optBoundedStr(body.os, 100),
          osVersion: optBoundedStr(body.osVersion, 64),
          deviceType: optBoundedStr(body.deviceType, 64),
          deviceVendor: optBoundedStr(body.deviceVendor, 100),
          deviceModel: optBoundedStr(body.deviceModel, 100),
          screenWidth: toIntOrNull(body.screenWidth),
          screenHeight: toIntOrNull(body.screenHeight),
          viewportWidth: toIntOrNull(body.viewportWidth),
          viewportHeight: toIntOrNull(body.viewportHeight),
          language: optBoundedStr(body.language, 64),
          timezone: optBoundedStr(body.timezone, 100),
          referrer: optBoundedStr(body.referrer, 512),
          utmSource: optBoundedStr(body.utmSource, 128),
          utmMedium: optBoundedStr(body.utmMedium, 128),
          utmCampaign: optBoundedStr(body.utmCampaign, 128),
        }).returning({ id: sessions.id });
        return row.id;
      });

      const sessionEndToken = await mintSessionEndToken(sessionId, userId);
      return res.json({ sessionId, ...(sessionEndToken ? { sessionEndToken } : {}) });
    } catch (err) {
      console.error('[data] POST /api/analytics/session failed:', err);
      return res.status(500).json({ error: 'Failed to start analytics session' });
    }
  });

  // ---- analytics: batch (authenticated + RLS) ----
  app.post('/api/analytics/batch', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const sessionId = body.sessionId;
      if (!isUuid(sessionId)) {
        return res.status(400).json({ error: 'Valid sessionId required', resetSession: true });
      }

      const result = await withUserDb(userId, async (db) => {
        const sess = await db.select({ id: sessions.id, userId: sessions.userId })
          .from(sessions)
          .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
          .then((r) => r[0]);
        if (!sess) {
          return 'not_found' as const;
        }

        const topProfileId = boundedStr(body.profileId);

        if (Array.isArray(body.screenEvents)) {
          for (const e of body.screenEvents.slice(0, MAX_ANALYTICS_EVENTS)) {
            const screen = boundedStr(e?.screen, 128);
            if (!screen) continue;
            await db.insert(screenEvents).values({
              sessionId,
              userId,
              profileId: topProfileId ?? boundedStr(e?.profileId) ?? undefined,
              screen,
              enteredAt: safeDate(e.enteredAt),
              exitedAt: e.exitedAt ? safeDate(e.exitedAt) : undefined,
              durationMs: e.durationMs == null ? undefined : Math.max(0, toBigInt(e.durationMs, 0)),
              meta: e.meta && typeof e.meta === 'object' && !Array.isArray(e.meta) ? e.meta : undefined,
            });
          }
        }
        if (Array.isArray(body.activityEvents)) {
          for (const e of body.activityEvents.slice(0, MAX_ANALYTICS_EVENTS)) {
            const type = boundedStr(e?.type, 128);
            if (!type) continue;
            await db.insert(activityEvents).values({
              sessionId,
              userId,
              profileId: topProfileId ?? boundedStr(e?.profileId) ?? undefined,
              type,
              payload: e.payload && typeof e.payload === 'object' && !Array.isArray(e.payload) ? e.payload : undefined,
            });
          }
        }
        return 'ok' as const;
      });

      if (result === 'not_found') {
        return res.status(404).json({ error: 'Session not found', resetSession: true });
      }
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/analytics/batch failed:', err);
      return res.status(500).json({ error: 'Analytics batch failed' });
    }
  });

  // ---- analytics: session end (Clerk Bearer JWT OR signed sessionEndToken from sendBeacon) ----
  app.post('/api/analytics/session/end', async (req: Request, res: Response) => {
    try {
      const body = await readBody(req);
      if (!isUuid(body.sessionId)) return res.status(400).json({ error: 'Valid sessionId required' });

      const bearerUserId = await getAuthUserId(req);
      const tokenUserId = bearerUserId
        ? null
        : await verifySessionEndToken(body.sessionEndToken, body.sessionId);
      const verifiedUserId = bearerUserId || tokenUserId;
      if (!verifiedUserId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      await withUserDb(verifiedUserId, async (db) => {
        await db.update(sessions).set({
          endedAt: safeDate(body.endedAt),
          durationMs: body.durationMs == null ? undefined : Math.max(0, toBigInt(body.durationMs, 0)),
        }).where(and(eq(sessions.id, body.sessionId), eq(sessions.userId, verifiedUserId)));
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/analytics/session/end failed:', err);
      return res.status(500).json({ error: 'Failed to end session' });
    }
  });

  // ---- granular details-state writes ----
  app.post('/api/details/rate', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      if (body.rating !== null && body.rating !== undefined && !VALID_RATINGS.has(String(body.rating))) {
        return res.status(400).json({ error: 'Invalid rating value' });
      }

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;
        if (body.rating === null || body.rating === undefined) {
          await db.delete(ratings).where(and(eq(ratings.userId, userId), eq(ratings.profileId, profileId), eq(ratings.mediaId, mediaId)));
        } else {
          const rating = String(body.rating);
          await db.insert(ratings).values({ userId, profileId, mediaId, rating })
            .onConflictDoUpdate({
              target: [ratings.userId, ratings.profileId, ratings.mediaId],
              set: { rating, updatedAt: new Date() },
            });
        }
        return 200 as const;
      });
      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/details/rate failed:', err);
      return res.status(500).json({ error: 'Failed to save rating' });
    }
  });

  app.post('/api/details/watched-title', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;
        if (body.watched === false) {
          await db.delete(watchedTitles).where(and(eq(watchedTitles.userId, userId), eq(watchedTitles.profileId, profileId), eq(watchedTitles.mediaId, mediaId)));
        } else {
          await db.insert(watchedTitles).values({ userId, profileId, mediaId, watched: true })
            .onConflictDoUpdate({
              target: [watchedTitles.userId, watchedTitles.profileId, watchedTitles.mediaId],
              set: { watched: true, updatedAt: new Date() },
            });
        }
        return 200 as const;
      });
      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/details/watched-title failed:', err);
      return res.status(500).json({ error: 'Failed to save watched title' });
    }
  });

  app.post('/api/details/watched-episode', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const episodeKey = boundedStr(body.episodeKey);
      if (!profileId || !episodeKey) return res.status(400).json({ error: 'profileId and episodeKey required' });

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;
        if (body.watched === false) {
          await db.delete(watchedEpisodes).where(and(eq(watchedEpisodes.userId, userId), eq(watchedEpisodes.profileId, profileId), eq(watchedEpisodes.episodeKey, episodeKey)));
        } else {
          await db.insert(watchedEpisodes).values({ userId, profileId, episodeKey, watched: true })
            .onConflictDoUpdate({
              target: [watchedEpisodes.userId, watchedEpisodes.profileId, watchedEpisodes.episodeKey],
              set: { watched: true, updatedAt: new Date() },
            });
        }
        return 200 as const;
      });
      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/details/watched-episode failed:', err);
      return res.status(500).json({ error: 'Failed to save watched episode' });
    }
  });

  app.post('/api/details/not-interested', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;
        if (body.notInterested === false) {
          await db.delete(notInterested).where(and(eq(notInterested.userId, userId), eq(notInterested.profileId, profileId), eq(notInterested.mediaId, mediaId)));
        } else {
          await db.insert(notInterested).values({ userId, profileId, mediaId }).onConflictDoNothing();
        }
        return 200 as const;
      });
      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/details/not-interested failed:', err);
      return res.status(500).json({ error: 'Failed to save not-interested preference' });
    }
  });

  app.post('/api/playback/position', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const episodeKey = boundedStr(body.episodeKey ?? '0') ?? '0';
      const position = Math.max(0, toInt(body.position, 0));

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;

        await db.insert(playbackPositions).values({
          userId, profileId, mediaId, episodeKey, position,
        }).onConflictDoUpdate({
          target: [playbackPositions.userId, playbackPositions.profileId, playbackPositions.mediaId, playbackPositions.episodeKey],
          set: { position, updatedAt: new Date() },
        });

        if (body.duration !== undefined && body.media) {
          const episodeId = String(body.episodeId ?? '').slice(0, MAX_ID_LEN);
          const cw = {
            currentTime: position,
            duration: Math.max(0, toInt(body.duration, 0)),
            seasonNumber: toIntOrNull(body.seasonNumber),
            episodeNumber: toIntOrNull(body.episodeNumber),
            lastWatchedAt: toBigInt(body.lastWatchedAt, nowMs()),
            media: slimMedia(body.media),
          };
          await db.insert(continueWatching).values({
            userId, profileId, mediaId, episodeId, ...cw,
          }).onConflictDoUpdate({
            target: [continueWatching.userId, continueWatching.profileId, continueWatching.mediaId, continueWatching.episodeId],
            set: cw,
          });
        }
        return 200 as const;
      });
      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/playback/position failed:', err);
      return res.status(500).json({ error: 'Failed to save playback position' });
    }
  });

  // Per-progress write for Continue Watching.
  app.post('/api/continue-watching', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const episodeId = String(body.episodeId ?? '').slice(0, MAX_ID_LEN);

      const status = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return 403 as const;

        const keys = and(
          eq(continueWatching.userId, userId),
          eq(continueWatching.profileId, profileId),
          eq(continueWatching.mediaId, mediaId),
          eq(continueWatching.episodeId, episodeId),
        );

        if (body.watched === true) {
          await db.delete(continueWatching).where(keys);
          return 200 as const;
        }

        const currentTime = Math.max(0, toInt(body.currentTime, 0));
        const duration = Math.max(0, toInt(body.duration, 0));
        const seasonNumber = toIntOrNull(body.seasonNumber);
        const episodeNumber = toIntOrNull(body.episodeNumber);
        const lastWatchedAt = toBigInt(body.lastWatchedAt, nowMs());
        const media = slimMedia(body.media ?? { id: mediaId, provider: 'tmdb', title: '', type: 'movie' });

        await db.insert(continueWatching).values({
          userId, profileId, mediaId, episodeId,
          currentTime, duration, seasonNumber, episodeNumber, lastWatchedAt, media,
        }).onConflictDoUpdate({
          target: [continueWatching.userId, continueWatching.profileId, continueWatching.mediaId, continueWatching.episodeId],
          set: { currentTime, duration, seasonNumber, episodeNumber, lastWatchedAt, media },
        });
        return 200 as const;
      });
      if (status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/continue-watching failed:', err);
      return res.status(500).json({ error: 'Failed to save continue watching' });
    }
  });

  app.post('/api/settings/platform', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const ps = body.settings ?? body ?? {};

      await withUserDb(userId, async (db) => {
        await db.insert(users).values({ id: userId }).onConflictDoNothing();
        await db.insert(platformSettings).values({
          userId,
          interfaceLanguage: optBoundedStr(ps.interfaceLanguage, 64) ?? 'English',
          contentRegion: optBoundedStr(ps.contentRegion, 120) ?? 'Global / Standard',
          contentCountry: optBoundedStr(ps.contentCountry, 120) ?? null,
          countryIso: optBoundedStr(ps.countryIso, 12) ?? null,
        }).onConflictDoUpdate({
          target: platformSettings.userId,
          set: {
            interfaceLanguage: optBoundedStr(ps.interfaceLanguage, 64) ?? 'English',
            contentRegion: optBoundedStr(ps.contentRegion, 120) ?? 'Global / Standard',
            contentCountry: optBoundedStr(ps.contentCountry, 120) ?? null,
            countryIso: optBoundedStr(ps.countryIso, 12) ?? null,
            updatedAt: new Date(),
          },
        });
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/settings/platform failed:', err);
      return res.status(500).json({ error: 'Failed to save platform settings' });
    }
  });

  // ---- markdown notes (per profile, per title) ----
  app.post('/api/notes/save', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const profileId = boundedStr(body.profileId);
      const mediaId = boundedStr(body.mediaId);
      if (!profileId || !mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      if (body.id !== undefined && body.id !== null && !isUuid(body.id)) {
        return res.status(400).json({ error: 'Invalid note id' });
      }

      const rawContent = String(body.content ?? '');
      if (rawContent.length > MAX_NOTE_CHARS) {
        return res.status(400).json({ error: `Note exceeds ${MAX_NOTE_CHARS} character limit` });
      }

      const result = await withUserDb(userId, async (db) => {
        if (!(await isProfileOwned(db, userId, profileId))) return { status: 403 as const };

        if (!rawContent.trim()) {
          if (isUuid(body.id)) {
            await db.delete(notes).where(and(eq(notes.id, body.id), eq(notes.userId, userId), eq(notes.profileId, profileId)));
          }
          return { status: 200 as const, body: { ok: true, note: null } };
        }

        if (isUuid(body.id)) {
          const [updated] = await db.update(notes).set({ content: rawContent, updatedAt: new Date() })
            .where(and(eq(notes.id, body.id), eq(notes.userId, userId), eq(notes.profileId, profileId)))
            .returning();
          if (!updated) return { status: 404 as const };
          return {
            status: 200 as const,
            body: { note: { ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() } },
          };
        }

        const [created] = await db.insert(notes).values({
          userId, profileId, mediaId, content: rawContent,
        }).returning();
        return {
          status: 200 as const,
          body: { note: { ...created, createdAt: created.createdAt.toISOString(), updatedAt: created.updatedAt.toISOString() } },
        };
      });

      if (result.status === 403) return res.status(403).json({ error: 'Profile not owned by user' });
      if (result.status === 404) return res.status(404).json({ error: 'Note not found' });
      return res.json(result.body);
    } catch (err) {
      console.error('[data] POST /api/notes/save failed:', err);
      return res.status(500).json({ error: 'Failed to save note' });
    }
  });

  app.post('/api/notes/delete', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      if (!isUuid(body.id)) return res.status(400).json({ error: 'Valid note id required' });

      await withUserDb(userId, async (db) => {
        await db.delete(notes).where(and(eq(notes.id, body.id), eq(notes.userId, userId)));
      });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/notes/delete failed:', err);
      return res.status(500).json({ error: 'Failed to delete note' });
    }
  });

  // ---- user feedback (rating + bug report) ----
  app.post('/api/feedback', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const body = await readBody(req);
      const type = body.type === 'bug' ? 'bug' : body.type === 'rating' ? 'rating' : null;
      const message = String(body.message ?? '').trim();
      if (!type || !message) return res.status(400).json({ error: 'type and message are required' });
      if (message.length > MAX_FEEDBACK_CHARS) {
        return res.status(400).json({ error: `Feedback exceeds ${MAX_FEEDBACK_CHARS} character limit` });
      }
      const rawRating = toInt(body.rating, 0);
      const rating = type === 'rating' ? Math.min(5, Math.max(1, rawRating)) : null;
      if (type === 'rating' && rawRating < 1) return res.status(400).json({ error: 'rating is required' });

      const requestedProfileId = boundedStr(body.profileId);

      const created = await withUserDb(userId, async (db) => {
        await db.insert(users).values({ id: userId }).onConflictDoNothing();
        const safeProfileId = requestedProfileId && (await isProfileOwned(db, userId, requestedProfileId))
          ? requestedProfileId
          : null;
        const [row] = await db.insert(feedbacks).values({
          userId,
          profileId: safeProfileId,
          type,
          rating,
          message,
        }).returning();
        return row;
      });
      return res.json({ ok: true, id: created.id });
    } catch (err) {
      console.error('[data] POST /api/feedback failed:', err);
      return res.status(500).json({ error: 'Failed to submit feedback' });
    }
  });

  // ---- analytics retention cleanup (manual/admin trigger) ----
  app.post('/api/analytics/cleanup', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });
      const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      await withUserDb(userId, async (db) => {
        await db.delete(screenEvents).where(and(eq(screenEvents.userId, userId), lt(screenEvents.enteredAt, cutoff)));
        await db.delete(activityEvents).where(and(eq(activityEvents.userId, userId), lt(activityEvents.createdAt, cutoff)));
      });
      return res.json({ ok: true, cutoff: cutoff.toISOString() });
    } catch (err) {
      console.error('[data] POST /api/analytics/cleanup failed:', err);
      return res.status(500).json({ error: 'Cleanup failed' });
    }
  });
}