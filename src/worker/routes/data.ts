import type { Express, Request, Response } from 'express';
import { getDb } from '../../db/client.js';
import { getAuthUserId } from '../lib/auth.js';
import {
  users, profiles, profileSettings, watchlistItems,
  continueWatching, mediaLists, mediaListItems, sessions, screenEvents, activityEvents,
  ratings, watchedTitles, watchedEpisodes, notInterested, playbackPositions, platformSettings, notes, feedbacks,
} from '../../db/schema.js';
import { eq, and, lt } from 'drizzle-orm';
import type { Profile, ProfileData, ProfileSettings, MediaList } from '../../app/lib/profiles.js';
import type { PlatformSettings } from '../../app/lib/settings.js';

async function readBody(req: any): Promise<any> {
  if (req?.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req?.json === 'function') {
    try { return await req.json(); } catch { return {}; }
  }
  return {};
}

function nowMs() { return Date.now(); }

export function registerDataRoute(app: Express): void {
  // ---- account state ----
  app.get('/api/account/state', async (req: Request, res: Response) => {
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
      isKids: r.isKids,
      pin: undefined,
      pinHash: r.pinHash ?? undefined,
    }));

    const settingsRows = await db.select().from(profileSettings).where(eq(profileSettings.userId, userId));
    const settingsMap = new Map(settingsRows.map((r) => [r.profileId, r]));

    const watchRows = await db.select().from(watchlistItems).where(eq(watchlistItems.userId, userId));
    const cwRows = await db.select().from(continueWatching).where(eq(continueWatching.userId, userId));
    const listRows = await db.select().from(mediaLists).where(eq(mediaLists.userId, userId));
    const listItemRows = await db.select().from(mediaListItems);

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
        continueWatching: cwRows.filter((r) => r.profileId === p.id).map((r) => r.media as any),
        lists: listRows
          .filter((l) => l.profileId === p.id)
          .map((l) => ({
            id: l.id,
            name: l.name,
            itemIds: listItemRows.filter((i) => i.listId === l.id).map((i) => i.mediaId),
            items: listItemRows.filter((i) => i.listId === l.id).map((i) => i.media as any),
            createdAt: Number(l.createdAt),
          })),
      };
    }

    res.json({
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
  });

  // ---- sync (upsert full client state) ----
  app.post('/api/account/sync', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const body = await readBody(req);
    const db = getDb();

    await db.insert(users).values({
      id: userId,
      email: body.user?.email ?? null,
      firstName: body.user?.firstName ?? null,
      lastName: body.user?.lastName ?? null,
      imageUrl: body.user?.imageUrl ?? null,
      onboarding: body.onboarding ?? null,
      activeProfileId: body.activeProfileId ?? null,
    }).onConflictDoUpdate({
      target: users.id,
      set: {
        ...(body.user?.email !== undefined ? { email: body.user.email } : {}),
        ...(body.user?.firstName !== undefined ? { firstName: body.user.firstName } : {}),
        ...(body.user?.lastName !== undefined ? { lastName: body.user.lastName } : {}),
        ...(body.user?.imageUrl !== undefined ? { imageUrl: body.user.imageUrl } : {}),
        ...(body.onboarding !== undefined ? { onboarding: body.onboarding } : {}),
        ...(body.activeProfileId !== undefined ? { activeProfileId: body.activeProfileId } : {}),
        updatedAt: new Date(),
      },
    });

    const profilesIn = (body.profiles ?? []) as Profile[];
    // upsert profiles
    for (const p of profilesIn) {
      await db.insert(profiles).values({
        id: p.id,
        userId,
        name: p.name,
        avatar: p.avatar,
        avatarConfig: p.avatarConfig ?? null,
        isKids: !!p.isKids,
        pinHash: (p as any).pinHash ?? null,
      }).onConflictDoUpdate({
        target: [profiles.userId, profiles.id],
        set: {
          name: p.name,
          avatar: p.avatar,
          avatarConfig: p.avatarConfig ?? null,
          isKids: !!p.isKids,
          pinHash: (p as any).pinHash ?? null,
          updatedAt: new Date(),
        },
      });
    }

    const profileDataIn = (body.profileData ?? {}) as Record<string, ProfileData>;
    for (const [profileId, data] of Object.entries(profileDataIn)) {
      // settings
      const s = data.settings as ProfileSettings;
      await db.insert(profileSettings).values({
        userId,
        profileId,
        autoplay: s?.autoplay ?? true,
        autoplayNext: s?.autoplayNext ?? true,
        matureAudio: s?.matureAudio ?? false,
        language: s?.language ?? 'English',
        subtitles: s?.subtitles ?? false,
      }).onConflictDoUpdate({
        target: [profileSettings.userId, profileSettings.profileId],
        set: {
          autoplay: s?.autoplay ?? true,
          autoplayNext: s?.autoplayNext ?? true,
          matureAudio: s?.matureAudio ?? false,
          language: s?.language ?? 'English',
          subtitles: s?.subtitles ?? false,
          updatedAt: new Date(),
        },
      });

      // watchlist: replace set
      await db.delete(watchlistItems).where(and(eq(watchlistItems.userId, userId), eq(watchlistItems.profileId, profileId)));
      for (const m of data.watchlist ?? []) {
        if (!m || !m.id) continue;
        await db.insert(watchlistItems).values({
          userId, profileId, mediaId: m.id, media: m, addedAt: nowMs(),
        }).onConflictDoNothing();
      }

      // continue watching
      await db.delete(continueWatching).where(and(eq(continueWatching.userId, userId), eq(continueWatching.profileId, profileId)));
      for (const m of data.continueWatching ?? []) {
        if (!m || !m.id) continue;
        // episode_id is part of the primary key, so Postgres implicitly makes
        // it NOT NULL. Movies have no episode id — use a stable sentinel
        // instead of NULL, which would abort the whole sync after the DELETE.
        await db.insert(continueWatching).values({
          userId, profileId, mediaId: m.id, episodeId: String((m as any).episodeId ?? ''),
          currentTime: (m as any).currentTime ?? 0,
          duration: (m as any).duration ?? 0,
          seasonNumber: (m as any).seasonNumber ?? null,
          episodeNumber: (m as any).episodeNumber ?? null,
          lastWatchedAt: (m as any).lastWatchedAt ?? nowMs(),
          media: m,
        }).onConflictDoNothing();
      }

      // lists
      const existingLists = await db.select().from(mediaLists).where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));
      for (const l of existingLists) {
        await db.delete(mediaListItems).where(eq(mediaListItems.listId, l.id));
      }
      await db.delete(mediaLists).where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, profileId)));
      for (const l of (data.lists ?? []) as MediaList[]) {
        await db.insert(mediaLists).values({
          id: l.id, userId, profileId, name: l.name, createdAt: l.createdAt ?? nowMs(),
        }).onConflictDoNothing();
        for (let i = 0; i < (l.items ?? []).length; i++) {
          const m = l.items[i];
          await db.insert(mediaListItems).values({
            listId: l.id, mediaId: m.id, position: i, media: m, addedAt: l.createdAt ?? nowMs(),
          }).onConflictDoNothing();
        }
      }
    }

    // platform settings
    const ps = body.platformSettings;
    if (ps) {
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

    // Details state is replaced only when the caller provides a full snapshot
    // (one-time migration). Partial profile syncs must never wipe rows that
    // were written by the granular /api/details/* and /api/playback/* routes.
    const details = body.details;
    if (details && typeof details === 'object') {
      // ratings
      await db.delete(ratings).where(eq(ratings.userId, userId));
      for (const [profileId, map] of Object.entries(details.ratings ?? {})) {
        for (const [mediaId, rating] of Object.entries(map as any)) {
          await db.insert(ratings).values({ userId, profileId, mediaId, rating: String(rating) }).onConflictDoNothing();
        }
      }
      // watched titles
      await db.delete(watchedTitles).where(eq(watchedTitles.userId, userId));
      for (const [profileId, map] of Object.entries(details.watchedTitles ?? {})) {
        for (const [mediaId, watched] of Object.entries(map as any)) {
          await db.insert(watchedTitles).values({ userId, profileId, mediaId, watched: !!watched }).onConflictDoNothing();
        }
      }
      // watched episodes
      await db.delete(watchedEpisodes).where(eq(watchedEpisodes.userId, userId));
      for (const [profileId, map] of Object.entries(details.watchedEpisodes ?? {})) {
        for (const [episodeKey, watched] of Object.entries(map as any)) {
          await db.insert(watchedEpisodes).values({ userId, profileId, episodeKey, watched: !!watched }).onConflictDoNothing();
        }
      }
      // not interested
      await db.delete(notInterested).where(eq(notInterested.userId, userId));
      for (const [profileId, map] of Object.entries(details.notInterested ?? {})) {
        for (const mediaId of Object.keys(map as any)) {
          await db.insert(notInterested).values({ userId, profileId, mediaId }).onConflictDoNothing();
        }
      }
      // playback positions
      await db.delete(playbackPositions).where(eq(playbackPositions.userId, userId));
      for (const [profileId, map] of Object.entries(details.playbackPositions ?? {})) {
        for (const [key, position] of Object.entries(map as any)) {
          const separator = String(key).indexOf(':');
          if (separator < 0) continue;
          const mediaId = String(key).slice(0, separator);
          const episodeKey = String(key).slice(separator + 1);
          await db.insert(playbackPositions).values({ userId, profileId, mediaId, episodeKey, position: Number(position) }).onConflictDoNothing();
        }
      }
    }

    res.json({ ok: true });
  });

  // ---- analytics: session start ----
  app.post('/api/analytics/session', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    const body = await readBody(req);
    const db = getDb();
    const [row] = await db.insert(sessions).values({
      userId: userId ?? undefined,
      profileId: body.profileId ?? undefined,
      userAgent: body.userAgent,
      browser: body.browser,
      browserVersion: body.browserVersion,
      os: body.os,
      osVersion: body.osVersion,
      deviceType: body.deviceType,
      deviceVendor: body.deviceVendor,
      deviceModel: body.deviceModel,
      screenWidth: body.screenWidth,
      screenHeight: body.screenHeight,
      viewportWidth: body.viewportWidth,
      viewportHeight: body.viewportHeight,
      language: body.language,
      timezone: body.timezone,
      referrer: body.referrer,
      utmSource: body.utmSource,
      utmMedium: body.utmMedium,
      utmCampaign: body.utmCampaign,
    }).returning({ id: sessions.id });
    res.json({ sessionId: row.id });
  });

  // ---- analytics: batch ----
  app.post('/api/analytics/batch', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    const body = await readBody(req);
    const db = getDb();
    const sessionId = body.sessionId as string | undefined;
    if (Array.isArray(body.screenEvents)) {
      for (const e of body.screenEvents) {
        await db.insert(screenEvents).values({
          sessionId: sessionId!,
          userId: userId ?? body.userId ?? undefined,
          profileId: body.profileId ?? e.profileId ?? undefined,
          screen: e.screen,
          enteredAt: new Date(e.enteredAt ?? Date.now()),
          exitedAt: e.exitedAt ? new Date(e.exitedAt) : undefined,
          durationMs: e.durationMs,
          meta: e.meta,
        });
      }
    }
    if (Array.isArray(body.activityEvents)) {
      for (const e of body.activityEvents) {
        await db.insert(activityEvents).values({
          sessionId: sessionId ?? undefined,
          userId: userId ?? body.userId ?? undefined,
          profileId: body.profileId ?? e.profileId ?? undefined,
          type: e.type,
          payload: e.payload,
        });
      }
    }
    res.json({ ok: true });
  });

  // ---- analytics: session end ----
  app.post('/api/analytics/session/end', async (req: Request, res: Response) => {
    const body = await readBody(req);
    const db = getDb();
    if (!body.sessionId) return res.status(400).json({ error: 'sessionId required' });
    await db.update(sessions).set({
      endedAt: new Date(body.endedAt ?? Date.now()),
      durationMs: body.durationMs ?? undefined,
    }).where(eq(sessions.id, body.sessionId));
    res.json({ ok: true });
  });

  // ---- granular details-state writes ----
  app.post('/api/details/rate', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
    if (body.rating === null) {
      await db.delete(ratings).where(and(eq(ratings.userId, userId), eq(ratings.profileId, body.profileId), eq(ratings.mediaId, body.mediaId)));
    } else {
      await db.insert(ratings).values({ userId, profileId: body.profileId, mediaId: body.mediaId, rating: String(body.rating) })
        .onConflictDoUpdate({ target: [ratings.userId, ratings.profileId, ratings.mediaId], set: { rating: String(body.rating), updatedAt: new Date() } });
    }
    res.json({ ok: true });
  });

  app.post('/api/details/watched-title', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
    if (body.watched === false) {
      await db.delete(watchedTitles).where(and(eq(watchedTitles.userId, userId), eq(watchedTitles.profileId, body.profileId), eq(watchedTitles.mediaId, body.mediaId)));
    } else {
      await db.insert(watchedTitles).values({ userId, profileId: body.profileId, mediaId: body.mediaId, watched: true })
        .onConflictDoUpdate({ target: [watchedTitles.userId, watchedTitles.profileId, watchedTitles.mediaId], set: { watched: true, updatedAt: new Date() } });
    }
    res.json({ ok: true });
  });

  app.post('/api/details/watched-episode', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    if (!body.profileId || !body.episodeKey) return res.status(400).json({ error: 'profileId and episodeKey required' });
    if (body.watched === false) {
      await db.delete(watchedEpisodes).where(and(eq(watchedEpisodes.userId, userId), eq(watchedEpisodes.profileId, body.profileId), eq(watchedEpisodes.episodeKey, body.episodeKey)));
    } else {
      await db.insert(watchedEpisodes).values({ userId, profileId: body.profileId, episodeKey: body.episodeKey, watched: true })
        .onConflictDoUpdate({ target: [watchedEpisodes.userId, watchedEpisodes.profileId, watchedEpisodes.episodeKey], set: { watched: true, updatedAt: new Date() } });
    }
    res.json({ ok: true });
  });

  app.post('/api/details/not-interested', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
    if (body.notInterested === false) {
      await db.delete(notInterested).where(and(eq(notInterested.userId, userId), eq(notInterested.profileId, body.profileId), eq(notInterested.mediaId, body.mediaId)));
    } else {
      await db.insert(notInterested).values({ userId, profileId: body.profileId, mediaId: body.mediaId }).onConflictDoNothing();
    }
    res.json({ ok: true });
  });

  app.post('/api/playback/position', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
    const episodeKey = body.episodeKey ?? '0';
    const position = Math.max(0, Number(body.position ?? 0));
    await db.insert(playbackPositions).values({
      userId, profileId: body.profileId, mediaId: body.mediaId, episodeKey, position,
    }).onConflictDoUpdate({
      target: [playbackPositions.userId, playbackPositions.profileId, playbackPositions.mediaId, playbackPositions.episodeKey],
      set: { position, updatedAt: new Date() },
    });

    // Mirror the same progress into continue_watching. This route is called
    // every few seconds by both direct video and iframe playback, so the row
    // exists even when the debounced full-state sync never completes.
    if (body.duration !== undefined && body.media) {
      const episodeId = String(body.episodeId ?? '');
      const cw = {
        currentTime: position,
        duration: Math.max(0, Number(body.duration ?? 0)),
        seasonNumber: body.seasonNumber == null ? null : Number(body.seasonNumber),
        episodeNumber: body.episodeNumber == null ? null : Number(body.episodeNumber),
        lastWatchedAt: Number(body.lastWatchedAt ?? nowMs()),
        media: body.media,
      };
      await db.insert(continueWatching).values({
        userId, profileId: body.profileId, mediaId: body.mediaId, episodeId, ...cw,
      }).onConflictDoUpdate({
        target: [continueWatching.userId, continueWatching.profileId, continueWatching.mediaId, continueWatching.episodeId],
        set: cw,
      });
    }
    res.json({ ok: true });
  });

  // Per-progress write for Continue Watching. The full-state /api/account/sync
  // is debounced and can fail as a whole; this keeps each watched title in the
  // database immediately, independent of that sync.
  app.post('/api/continue-watching', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });

    // episode_id is part of the primary key, so it can never be NULL.
    const episodeId = String(body.episodeId ?? '');
    const keys = and(
      eq(continueWatching.userId, userId),
      eq(continueWatching.profileId, body.profileId),
      eq(continueWatching.mediaId, body.mediaId),
      eq(continueWatching.episodeId, episodeId),
    );

    if (body.watched === true) {
      await db.delete(continueWatching).where(keys);
      return res.json({ ok: true });
    }

    const currentTime = Math.max(0, Number(body.currentTime ?? 0));
    const duration = Math.max(0, Number(body.duration ?? 0));
    const seasonNumber = body.seasonNumber == null ? null : Number(body.seasonNumber);
    const episodeNumber = body.episodeNumber == null ? null : Number(body.episodeNumber);
    const lastWatchedAt = Number(body.lastWatchedAt ?? nowMs());
    const media = body.media ?? {};
    await db.insert(continueWatching).values({
      userId, profileId: body.profileId, mediaId: body.mediaId, episodeId,
      currentTime, duration, seasonNumber, episodeNumber, lastWatchedAt, media,
    }).onConflictDoUpdate({
      target: [continueWatching.userId, continueWatching.profileId, continueWatching.mediaId, continueWatching.episodeId],
      set: { currentTime, duration, seasonNumber, episodeNumber, lastWatchedAt, media },
    });
    res.json({ ok: true });
  });

  app.post('/api/settings/platform', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const db = getDb();
    const ps = body.settings ?? body;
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
    res.json({ ok: true });
  });

  // ---- markdown notes (per profile, per title) ----
  app.post('/api/notes/save', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    if (!body.profileId || !body.mediaId) return res.status(400).json({ error: 'profileId and mediaId required' });
    const db = getDb();
    const content = String(body.content ?? '');

    // Empty notes are never stored. If an existing note is cleared, remove it.
    if (!content.trim()) {
      if (body.id) {
        await db.delete(notes).where(and(eq(notes.id, body.id), eq(notes.userId, userId)));
      }
      return res.json({ ok: true, note: null });
    }

    if (body.id) {
      const [updated] = await db.update(notes).set({ content, updatedAt: new Date() })
        .where(and(eq(notes.id, body.id), eq(notes.userId, userId), eq(notes.profileId, body.profileId)))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Note not found' });
      return res.json({ note: { ...updated, createdAt: updated.createdAt.toISOString(), updatedAt: updated.updatedAt.toISOString() } });
    }

    const [created] = await db.insert(notes).values({
      userId, profileId: body.profileId, mediaId: body.mediaId, content,
    }).returning();
    res.json({ note: { ...created, createdAt: created.createdAt.toISOString(), updatedAt: created.updatedAt.toISOString() } });
  });

  app.post('/api/notes/delete', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    if (!body.id) return res.status(400).json({ error: 'id required' });
    const db = getDb();
    await db.delete(notes).where(and(eq(notes.id, body.id), eq(notes.userId, userId)));
    res.json({ ok: true });
  });

  // ---- user feedback (rating + bug report) ----
  app.post('/api/feedback', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const body = await readBody(req);
    const type = body.type === 'bug' ? 'bug' : body.type === 'rating' ? 'rating' : null;
    const message = String(body.message ?? '').trim();
    if (!type || !message) return res.status(400).json({ error: 'type and message are required' });
    const rating = type === 'rating' ? Math.min(5, Math.max(1, Number(body.rating) || 0)) : null;
    if (type === 'rating' && !rating) return res.status(400).json({ error: 'rating is required' });
    const db = getDb();
    const [created] = await db.insert(feedbacks).values({
      userId,
      profileId: body.profileId ?? null,
      type,
      rating,
      message,
    }).returning();
    res.json({ ok: true, id: created.id });
  });

  // ---- analytics retention cleanup (manual/admin trigger) ----
  app.post('/api/analytics/cleanup', async (req: Request, res: Response) => {
    const userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const db = getDb();
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    await db.delete(screenEvents).where(lt(screenEvents.enteredAt, cutoff));
    await db.delete(activityEvents).where(lt(activityEvents.createdAt, cutoff));
    res.json({ ok: true, cutoff: cutoff.toISOString() });
  });
}