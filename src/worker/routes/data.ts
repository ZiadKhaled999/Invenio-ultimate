import type { Express, Request, Response } from 'express';
import { getDb } from '../../db/client.js';
import { getAuthUserId } from '../lib/auth.js';
import {
  users, profiles, profileSettings, watchlistItems,
  continueWatching, mediaLists, mediaListItems, sessions, screenEvents, activityEvents,
  ratings, watchedTitles, watchedEpisodes, notInterested, playbackPositions, platformSettings, notes, feedbacks,
} from '../../db/schema.js';
import { eq, and, lt, inArray, notInArray } from 'drizzle-orm';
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

/**
 * Strip bloated MediaDetails arrays (castMembers, crewMembers, episodes, videos,
 * posters, backdrops, reviews, recommendations) so stored/synced rows stay compact
 * while preserving every MediaItem + ContinueWatching display/playback field.
 */
function slimMedia(m: any): any {
  if (!m || typeof m !== 'object') return m;
  const slim: Record<string, unknown> = {
    id: String(m.id ?? ''),
    provider: String(m.provider ?? 'tmdb'),
    title: String(m.title ?? ''),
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
  if (Array.isArray(m.genre)) slim.genre = m.genre;
  if (Array.isArray(m.genreIds)) slim.genreIds = m.genreIds;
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
  if (m.episodeId !== undefined) slim.episodeId = String(m.episodeId);
  if (m.seasonNumber !== undefined) slim.seasonNumber = toIntOrNull(m.seasonNumber);
  if (m.episodeNumber !== undefined) slim.episodeNumber = toIntOrNull(m.episodeNumber);
  if (m.lastWatchedAt !== undefined) slim.lastWatchedAt = toBigInt(m.lastWatchedAt, nowMs());

  return slim;
}

export function registerDataRoute(app: Express): void {
  // ---- account state ----
  app.get('/api/account/state', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const db = getDb();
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
              const itemsForList = listItemRows
                .filter((i) => i.listId === l.id)
                .sort((a, b) => a.position - b.position);
              return {
                id: l.id,
                name: l.name,
                itemIds: itemsForList.map((i) => i.mediaId),
                items: itemsForList.map((i) => i.media as any),
                createdAt: Number(l.createdAt),
              };
            }),
        };
      }

      return res.json({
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
      });
    } catch (err) {
      console.error('[data] GET /api/account/state failed:', err);
      return res.status(500).json({ error: 'Failed to load account state' });
    }
  });

  // ---- sync (upsert client state safely) ----
  app.post('/api/account/sync', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Unauthorized' });

      const body = await readBody(req);
      const db = getDb();

      const hasActiveProfileId = typeof body.activeProfileId === 'string' && body.activeProfileId.trim().length > 0;
      const hasOnboarding = body.onboarding && typeof body.onboarding === 'object' && Object.keys(body.onboarding).length > 0;

      await db.insert(users).values({
        id: userId,
        email: body.user?.email ?? null,
        firstName: body.user?.firstName ?? null,
        lastName: body.user?.lastName ?? null,
        imageUrl: body.user?.imageUrl ?? null,
        onboarding: hasOnboarding ? body.onboarding : null,
        activeProfileId: hasActiveProfileId ? body.activeProfileId : null,
      }).onConflictDoUpdate({
        target: users.id,
        set: {
          ...(body.user?.email != null ? { email: body.user.email } : {}),
          ...(body.user?.firstName != null ? { firstName: body.user.firstName } : {}),
          ...(body.user?.lastName != null ? { lastName: body.user.lastName } : {}),
          ...(body.user?.imageUrl != null ? { imageUrl: body.user.imageUrl } : {}),
          ...(hasOnboarding ? { onboarding: body.onboarding } : {}),
          ...(hasActiveProfileId ? { activeProfileId: body.activeProfileId } : {}),
          updatedAt: new Date(),
        },
      });

      const profilesRaw = Array.isArray(body.profiles) ? (body.profiles as Profile[]) : [];
      const validProfiles = profilesRaw.filter((p) => p && typeof p.id === 'string' && p.id.trim().length > 0 && typeof p.name === 'string');

      // Upsert profiles
      for (const p of validProfiles) {
        const tasteFavorites = Array.isArray((p as any).tasteFavorites)
          ? (p as any).tasteFavorites.map((x: unknown) => String(x)).filter(Boolean)
          : undefined;
        await db.insert(profiles).values({
          id: p.id,
          userId,
          name: p.name,
          avatar: p.avatar || '/oti.png',
          avatarConfig: p.avatarConfig ?? null,
          tasteFavorites: tasteFavorites ?? null,
          isKids: !!p.isKids,
          pinHash: (p as any).pinHash ?? null,
        }).onConflictDoUpdate({
          target: [profiles.userId, profiles.id],
          set: {
            name: p.name,
            avatar: p.avatar || '/oti.png',
            avatarConfig: p.avatarConfig ?? null,
            ...(tasteFavorites !== undefined ? { tasteFavorites } : {}),
            isKids: !!p.isKids,
            pinHash: (p as any).pinHash ?? null,
            updatedAt: new Date(),
          },
        });
      }

      // Remove profiles deleted by the user (only when caller explicitly passed a non-empty profiles list)
      if (Array.isArray(body.profiles) && validProfiles.length > 0) {
        const keepIds = validProfiles.map((p) => p.id);
        await db.delete(profiles).where(and(eq(profiles.userId, userId), notInArray(profiles.id, keepIds)));
        await db.delete(profileSettings).where(and(eq(profileSettings.userId, userId), notInArray(profileSettings.profileId, keepIds)));
        await db.delete(watchlistItems).where(and(eq(watchlistItems.userId, userId), notInArray(watchlistItems.profileId, keepIds)));
        await db.delete(continueWatching).where(and(eq(continueWatching.userId, userId), notInArray(continueWatching.profileId, keepIds)));
        const staleLists = await db.select({ id: mediaLists.id }).from(mediaLists)
          .where(and(eq(mediaLists.userId, userId), notInArray(mediaLists.profileId, keepIds)));
        if (staleLists.length > 0) {
          await db.delete(mediaLists).where(inArray(mediaLists.id, staleLists.map((l) => l.id)));
        }
      }

      const profileDataIn = (body.profileData && typeof body.profileData === 'object' ? body.profileData : {}) as Record<string, ProfileData>;
      for (const [profileId, data] of Object.entries(profileDataIn)) {
        if (!profileId || !data || typeof data !== 'object') continue;

        // 1. Settings
        const s = data.settings as ProfileSettings | undefined;
        if (s && typeof s === 'object') {
          await db.insert(profileSettings).values({
            userId,
            profileId,
            autoplay: s.autoplay ?? true,
            autoplayNext: s.autoplayNext ?? true,
            matureAudio: s.matureAudio ?? false,
            language: s.language ?? 'English',
            subtitles: s.subtitles ?? false,
          }).onConflictDoUpdate({
            target: [profileSettings.userId, profileSettings.profileId],
            set: {
              autoplay: s.autoplay ?? true,
              autoplayNext: s.autoplayNext ?? true,
              matureAudio: s.matureAudio ?? false,
              language: s.language ?? 'English',
              subtitles: s.subtitles ?? false,
              updatedAt: new Date(),
            },
          });
        }

        // 2. Watchlist: deduplicate + slim before syncing; upsert and prune removed
        if (Array.isArray(data.watchlist)) {
          const dedupWatch = new Map<string, any>();
          for (const m of data.watchlist) {
            if (!m || typeof m.id !== 'string' || !m.id) continue;
            if (!dedupWatch.has(m.id)) dedupWatch.set(m.id, slimMedia(m));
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

        // 3. Continue watching: validate, round integers, deduplicate in memory first, then upsert/prune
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
          for (const m of data.continueWatching) {
            if (!m || typeof m.id !== 'string' || !m.id) continue;
            const episodeId = String((m as any).episodeId ?? '');
            const key = `${m.id}\u0000${episodeId}`;
            const candidate = {
              mediaId: m.id,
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

        // 4. Lists: check ownership so another user's listId can never be overwritten
        if (Array.isArray(data.lists)) {
          const validLists = (data.lists as MediaList[]).filter((l) => l && typeof l.id === 'string' && l.id.trim().length > 0);
          const existingLists = await db.select({ id: mediaLists.id })
            .from(mediaLists)
            .where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));
          const keepListIds = new Set(validLists.map((l) => l.id));

          for (const existing of existingLists) {
            if (!keepListIds.has(existing.id)) {
              await db.delete(mediaLists).where(and(eq(mediaLists.id, existing.id), eq(mediaLists.userId, userId)));
            }
          }

          for (const l of validLists) {
            const existingById = await db.select({ id: mediaLists.id, userId: mediaLists.userId })
              .from(mediaLists)
              .where(eq(mediaLists.id, l.id))
              .then((r) => r[0]);
            if (existingById && existingById.userId !== userId) {
              // Never mutate or attach items to another user's list id
              continue;
            }

            const createdAt = toBigInt(l.createdAt, nowMs());
            await db.insert(mediaLists).values({
              id: l.id,
              userId,
              profileId,
              name: String(l.name ?? 'Untitled list'),
              createdAt,
            }).onConflictDoUpdate({
              target: mediaLists.id,
              set: {
                profileId,
                name: String(l.name ?? 'Untitled list'),
              },
            });

            const dedupItems = new Map<string, { position: number; media: any }>();
            const rawItems = Array.isArray(l.items) ? l.items : [];
            for (let i = 0; i < rawItems.length; i++) {
              const m = rawItems[i];
              if (!m || typeof m.id !== 'string' || !m.id) continue;
              if (!dedupItems.has(m.id)) {
                dedupItems.set(m.id, { position: i, media: slimMedia(m) });
              }
            }
            const keepMediaIds = [...dedupItems.keys()];
            if (keepMediaIds.length === 0) {
              await db.delete(mediaListItems).where(eq(mediaListItems.listId, l.id));
            } else {
              await db.delete(mediaListItems).where(and(
                eq(mediaListItems.listId, l.id),
                notInArray(mediaListItems.mediaId, keepMediaIds),
              ));
              for (const [mediaId, entry] of dedupItems) {
                await db.insert(mediaListItems).values({
                  listId: l.id,
                  mediaId,
                  position: toInt(entry.position, 0),
                  media: entry.media,
                  addedAt: createdAt,
                }).onConflictDoUpdate({
                  target: [mediaListItems.listId, mediaListItems.mediaId],
                  set: { position: toInt(entry.position, 0), media: entry.media },
                });
              }
            }
          }
        }
      }

      // Platform settings
      const ps = body.platformSettings;
      if (ps && typeof ps === 'object') {
        await db.insert(platformSettings).values({
          userId,
          interfaceLanguage: ps.interfaceLanguage ?? 'English',
          contentRegion: ps.contentRegion ?? 'Global / Standard',
          contentCountry: ps.contentCountry ?? null,
          countryIso: ps.countryIso ?? null,
        }).onConflictDoUpdate({
          target: platformSettings.userId,
          set: {
            interfaceLanguage: ps.interfaceLanguage ?? 'English',
            contentRegion: ps.contentRegion ?? 'Global / Standard',
            contentCountry: ps.contentCountry ?? null,
            countryIso: ps.countryIso ?? null,
            updatedAt: new Date(),
          },
        });
      }

      // Details state: merge/upsert entries cleanly instead of wiping cloud state
      // so signing in from a fresh browser/device never deletes prior progress.
      const details = body.details;
      if (details && typeof details === 'object') {
        for (const [profileId, map] of Object.entries(details.ratings ?? {})) {
          if (!profileId || !map || typeof map !== 'object') continue;
          for (const [mediaId, rating] of Object.entries(map as any)) {
            if (!mediaId || rating == null) continue;
            await db.insert(ratings).values({ userId, profileId, mediaId, rating: String(rating) })
              .onConflictDoUpdate({
                target: [ratings.userId, ratings.profileId, ratings.mediaId],
                set: { rating: String(rating), updatedAt: new Date() },
              });
          }
        }
        for (const [profileId, map] of Object.entries(details.watchedTitles ?? {})) {
          if (!profileId || !map || typeof map !== 'object') continue;
          for (const [mediaId, watched] of Object.entries(map as any)) {
            if (!mediaId || !watched) continue;
            await db.insert(watchedTitles).values({ userId, profileId, mediaId, watched: true })
              .onConflictDoUpdate({
                target: [watchedTitles.userId, watchedTitles.profileId, watchedTitles.mediaId],
                set: { watched: true, updatedAt: new Date() },
              });
          }
        }
        for (const [profileId, map] of Object.entries(details.watchedEpisodes ?? {})) {
          if (!profileId || !map || typeof map !== 'object') continue;
          for (const [episodeKey, watched] of Object.entries(map as any)) {
            if (!episodeKey || !watched) continue;
            await db.insert(watchedEpisodes).values({ userId, profileId, episodeKey, watched: true })
              .onConflictDoUpdate({
                target: [watchedEpisodes.userId, watchedEpisodes.profileId, watchedEpisodes.episodeKey],
                set: { watched: true, updatedAt: new Date() },
              });
          }
        }
        for (const [profileId, map] of Object.entries(details.notInterested ?? {})) {
          if (!profileId || !map || typeof map !== 'object') continue;
          for (const [mediaId, flag] of Object.entries(map as any)) {
            if (!mediaId || !flag) continue;
            await db.insert(notInterested).values({ userId, profileId, mediaId }).onConflictDoNothing();
          }
        }
        for (const [profileId, map] of Object.entries(details.playbackPositions ?? {})) {
          if (!profileId || !map || typeof map !== 'object') continue;
          for (const [key, position] of Object.entries(map as any)) {
            const separator = String(key).indexOf(':');
            if (separator < 0) continue;
            const mediaId = String(key).slice(0, separator);
            const episodeKey = String(key).slice(separator + 1);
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

      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/account/sync failed:', err);
      return res.status(500).json({ error: 'Account sync failed' });
    }
  });

  // ---- analytics: session start or attach user/profile ----
  app.post('/api/analytics/session', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      const body = await readBody(req);
      const db = getDb();

      if (userId) {
        await db.insert(users).values({ id: userId }).onConflictDoNothing();
      }

      if (isUuid(body.sessionId)) {
        const existing = await db.select({ id: sessions.id, userId: sessions.userId })
          .from(sessions)
          .where(eq(sessions.id, body.sessionId))
          .then((r) => r[0]);
        if (existing) {
          // Only attach/update if session has no owner or belongs to this verified user
          if (existing.userId === null || (userId && existing.userId === userId)) {
            await db.update(sessions).set({
              ...(userId ? { userId } : {}),
              ...(body.profileId !== undefined ? { profileId: body.profileId ?? null } : {}),
            }).where(eq(sessions.id, existing.id));
          }
          return res.json({ sessionId: existing.id });
        }
      }

      const [row] = await db.insert(sessions).values({
        userId: userId ?? undefined,
        profileId: typeof body.profileId === 'string' ? body.profileId : undefined,
        userAgent: typeof body.userAgent === 'string' ? body.userAgent : undefined,
        browser: typeof body.browser === 'string' ? body.browser : undefined,
        browserVersion: typeof body.browserVersion === 'string' ? body.browserVersion : undefined,
        os: typeof body.os === 'string' ? body.os : undefined,
        osVersion: typeof body.osVersion === 'string' ? body.osVersion : undefined,
        deviceType: typeof body.deviceType === 'string' ? body.deviceType : undefined,
        deviceVendor: typeof body.deviceVendor === 'string' ? body.deviceVendor : undefined,
        deviceModel: typeof body.deviceModel === 'string' ? body.deviceModel : undefined,
        screenWidth: toIntOrNull(body.screenWidth),
        screenHeight: toIntOrNull(body.screenHeight),
        viewportWidth: toIntOrNull(body.viewportWidth),
        viewportHeight: toIntOrNull(body.viewportHeight),
        language: typeof body.language === 'string' ? body.language : undefined,
        timezone: typeof body.timezone === 'string' ? body.timezone : undefined,
        referrer: typeof body.referrer === 'string' ? body.referrer : undefined,
        utmSource: typeof body.utmSource === 'string' ? body.utmSource : undefined,
        utmMedium: typeof body.utmMedium === 'string' ? body.utmMedium : undefined,
        utmCampaign: typeof body.utmCampaign === 'string' ? body.utmCampaign : undefined,
      }).returning({ id: sessions.id });
      return res.json({ sessionId: row.id });
    } catch (err) {
      console.error('[data] POST /api/analytics/session failed:', err);
      return res.status(500).json({ error: 'Failed to start analytics session' });
    }
  });

  // ---- analytics: batch ----
  app.post('/api/analytics/batch', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      const body = await readBody(req);
      const db = getDb();
      const sessionId = body.sessionId;
      if (!isUuid(sessionId)) {
        return res.status(400).json({ error: 'Valid sessionId required', resetSession: true });
      }

      const sess = await db.select({ id: sessions.id, userId: sessions.userId })
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .then((r) => r[0]);
      if (!sess) {
        return res.status(404).json({ error: 'Session not found', resetSession: true });
      }
      if (sess.userId && userId !== sess.userId) {
        return res.status(403).json({ error: 'Forbidden' });
      }

      const effectiveUserId = userId ?? sess.userId ?? undefined;

      if (Array.isArray(body.screenEvents)) {
        for (const e of body.screenEvents) {
          if (!e || typeof e.screen !== 'string' || !e.screen) continue;
          await db.insert(screenEvents).values({
            sessionId,
            userId: effectiveUserId,
            profileId: body.profileId ?? e.profileId ?? undefined,
            screen: e.screen,
            enteredAt: safeDate(e.enteredAt),
            exitedAt: e.exitedAt ? safeDate(e.exitedAt) : undefined,
            durationMs: e.durationMs == null ? undefined : Math.max(0, toBigInt(e.durationMs, 0)),
            meta: e.meta,
          });
        }
      }
      if (Array.isArray(body.activityEvents)) {
        for (const e of body.activityEvents) {
          if (!e || typeof e.type !== 'string' || !e.type) continue;
          await db.insert(activityEvents).values({
            sessionId,
            userId: effectiveUserId,
            profileId: body.profileId ?? e.profileId ?? undefined,
            type: e.type,
            payload: e.payload,
          });
        }
      }
      return res.json({ ok: true });
    } catch (err) {
      console.error('[data] POST /api/analytics/batch failed:', err);
      return res.status(500).json({ error: 'Analytics batch failed' });
    }
  });

  // ---- analytics: session end ----
  app.post('/api/analytics/session/end', async (req: Request, res: Response) => {
    try {
      const body = await readBody(req);
      if (!isUuid(body.sessionId)) return res.status(400).json({ error: 'Valid sessionId required' });
      const db = getDb();
      await db.update(sessions).set({
        endedAt: safeDate(body.endedAt),
        durationMs: body.durationMs == null ? undefined : Math.max(0, toBigInt(body.durationMs, 0)),
      }).where(eq(sessions.id, body.sessionId));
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
      if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const db = getDb();
      if (body.rating === null || body.rating === undefined) {
        await db.delete(ratings).where(and(eq(ratings.userId, userId), eq(ratings.profileId, String(body.profileId)), eq(ratings.mediaId, String(body.mediaId))));
      } else {
        await db.insert(ratings).values({ userId, profileId: String(body.profileId), mediaId: String(body.mediaId), rating: String(body.rating) })
          .onConflictDoUpdate({
            target: [ratings.userId, ratings.profileId, ratings.mediaId],
            set: { rating: String(body.rating), updatedAt: new Date() },
          });
      }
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
      if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const db = getDb();
      if (body.watched === false) {
        await db.delete(watchedTitles).where(and(eq(watchedTitles.userId, userId), eq(watchedTitles.profileId, String(body.profileId)), eq(watchedTitles.mediaId, String(body.mediaId))));
      } else {
        await db.insert(watchedTitles).values({ userId, profileId: String(body.profileId), mediaId: String(body.mediaId), watched: true })
          .onConflictDoUpdate({
            target: [watchedTitles.userId, watchedTitles.profileId, watchedTitles.mediaId],
            set: { watched: true, updatedAt: new Date() },
          });
      }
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
      if (!body.profileId || !body.episodeKey) return res.status(400).json({ error: 'profileId and episodeKey required' });
      const db = getDb();
      if (body.watched === false) {
        await db.delete(watchedEpisodes).where(and(eq(watchedEpisodes.userId, userId), eq(watchedEpisodes.profileId, String(body.profileId)), eq(watchedEpisodes.episodeKey, String(body.episodeKey))));
      } else {
        await db.insert(watchedEpisodes).values({ userId, profileId: String(body.profileId), episodeKey: String(body.episodeKey), watched: true })
          .onConflictDoUpdate({
            target: [watchedEpisodes.userId, watchedEpisodes.profileId, watchedEpisodes.episodeKey],
            set: { watched: true, updatedAt: new Date() },
          });
      }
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
      if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const db = getDb();
      if (body.notInterested === false) {
        await db.delete(notInterested).where(and(eq(notInterested.userId, userId), eq(notInterested.profileId, String(body.profileId)), eq(notInterested.mediaId, String(body.mediaId))));
      } else {
        await db.insert(notInterested).values({ userId, profileId: String(body.profileId), mediaId: String(body.mediaId) }).onConflictDoNothing();
      }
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
      if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const db = getDb();
      const profileId = String(body.profileId);
      const mediaId = String(body.mediaId);
      const episodeKey = String(body.episodeKey ?? '0');
      const position = Math.max(0, toInt(body.position, 0));

      await db.insert(playbackPositions).values({
        userId, profileId, mediaId, episodeKey, position,
      }).onConflictDoUpdate({
        target: [playbackPositions.userId, playbackPositions.profileId, playbackPositions.mediaId, playbackPositions.episodeKey],
        set: { position, updatedAt: new Date() },
      });

      // Mirror the same progress into continue_watching.
      if (body.duration !== undefined && body.media) {
        const episodeId = String(body.episodeId ?? '');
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
      if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      const db = getDb();

      const profileId = String(body.profileId);
      const mediaId = String(body.mediaId);
      // episode_id is part of the primary key, so it can never be NULL.
      const episodeId = String(body.episodeId ?? '');
      const keys = and(
        eq(continueWatching.userId, userId),
        eq(continueWatching.profileId, profileId),
        eq(continueWatching.mediaId, mediaId),
        eq(continueWatching.episodeId, episodeId),
      );

      if (body.watched === true) {
        await db.delete(continueWatching).where(keys);
        return res.json({ ok: true });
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
      const db = getDb();
      await db.insert(users).values({ id: userId }).onConflictDoNothing();
      const ps = body.settings ?? body ?? {};
      await db.insert(platformSettings).values({
        userId,
        interfaceLanguage: ps.interfaceLanguage ?? 'English',
        contentRegion: ps.contentRegion ?? 'Global / Standard',
        contentCountry: ps.contentCountry ?? null,
        countryIso: ps.countryIso ?? null,
      }).onConflictDoUpdate({
        target: platformSettings.userId,
        set: {
          interfaceLanguage: ps.interfaceLanguage ?? 'English',
          contentRegion: ps.contentRegion ?? 'Global / Standard',
          contentCountry: ps.contentCountry ?? null,
          countryIso: ps.countryIso ?? null,
          updatedAt: new Date(),
        },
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
      if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
      if (body.id !== undefined && body.id !== null && !isUuid(body.id)) {
        return res.status(400).json({ error: 'Invalid note id' });
      }

      const db = getDb();
      const content = String(body.content ?? '');

      // Empty notes are never stored. If an existing note is cleared, remove it.
      if (!content.trim()) {
        if (isUuid(body.id)) {
          await db.delete(notes).where(and(eq(notes.id, body.id), eq(notes.userId, userId)));
        }
        return res.json({ ok: true, note: null });
      }

      if (isUuid(body.id)) {
        const [updated] = await db.update(notes).set({ content, updatedAt: new Date() })
          .where(and(eq(notes.id, body.id), eq(notes.userId, userId), eq(notes.profileId, String(body.profileId))))
          .returning();
        if (!updated) return res.status(404).json({ error: 'Note not found' });
        return res.json({ note: { ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() } });
      }

      const [created] = await db.insert(notes).values({
        userId, profileId: String(body.profileId), mediaId: String(body.mediaId), content,
      }).returning();
      return res.json({ note: { ...created, createdAt: created.createdAt.toISOString(), updatedAt: created.updatedAt.toISOString() } });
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
      const db = getDb();
      await db.delete(notes).where(and(eq(notes.id, body.id), eq(notes.userId, userId)));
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
      const rawRating = toInt(body.rating, 0);
      const rating = type === 'rating' ? Math.min(5, Math.max(1, rawRating)) : null;
      if (type === 'rating' && rawRating < 1) return res.status(400).json({ error: 'rating is required' });
      const db = getDb();
      const [created] = await db.insert(feedbacks).values({
        userId,
        profileId: typeof body.profileId === 'string' ? body.profileId : null,
        type,
        rating,
        message,
      }).returning();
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
      const db = getDb();
      const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      await db.delete(screenEvents).where(and(eq(screenEvents.userId, userId), lt(screenEvents.enteredAt, cutoff)));
      await db.delete(activityEvents).where(and(eq(activityEvents.userId, userId), lt(activityEvents.createdAt, cutoff)));
      return res.json({ ok: true, cutoff: cutoff.toISOString() });
    } catch (err) {
      console.error('[data] POST /api/analytics/cleanup failed:', err);
      return res.status(500).json({ error: 'Cleanup failed' });
    }
  });
}