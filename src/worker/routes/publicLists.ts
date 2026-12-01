import type { Express, Request, Response } from 'express';
import { withPublicDb, withUserDb } from '../../db/client.js';
import { mediaLists, mediaListItems, profiles } from '../../db/schema.js';
import { eq, and, asc, desc, inArray, sql } from 'drizzle-orm';
import { getAuthUserId } from '../lib/auth.js';
import { filterForAudience } from '../lib/maturity.js';
import type {
  MediaItem,
  MediaList,
  PublicAuthorListSummary,
  PublicAuthorListsResponse,
  PublicListResponse,
} from '../../shared/types.js';

const MAX_ID_LEN = 160;
const MAX_LISTS_PER_PROFILE = 100;

function boundedStr(val: unknown, maxLen = MAX_ID_LEN): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  return trimmed;
}

async function readBody(req: any): Promise<any> {
  if (req?.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req?.json === 'function') {
    try {
      return await req.json();
    } catch {
      return {};
    }
  }
  return {};
}

async function resolveViewerContext(
  userId: string | null,
  viewerProfileId: string | null,
): Promise<{ viewerIsKids: boolean; verifiedProfileId: string | null }> {
  if (!userId || !viewerProfileId) {
    return { viewerIsKids: false, verifiedProfileId: null };
  }
  try {
    return await withUserDb(userId, async (db) => {
      const row = await db
        .select({ id: profiles.id, isKids: profiles.isKids })
        .from(profiles)
        .where(and(eq(profiles.userId, userId), eq(profiles.id, viewerProfileId)))
        .then((r) => r[0]);
      if (!row) return { viewerIsKids: false, verifiedProfileId: null };
      return { viewerIsKids: Boolean(row.isKids), verifiedProfileId: row.id };
    });
  } catch {
    return { viewerIsKids: false, verifiedProfileId: null };
  }
}

export function registerPublicListsRoute(app: Express): void {
  // Public shared list view (/l/:slug) — works both logged-out (visitor funnel) and logged-in
  app.get('/api/public/lists/:slug', async (req: Request, res: Response) => {
    try {
      const slug = boundedStr(req.params.slug, 64);
      if (!slug) return res.status(400).json({ error: 'Valid share slug is required' });

      const userId = await getAuthUserId(req);
      const viewerProfileId = boundedStr(req.query.profileId);
      const { viewerIsKids, verifiedProfileId } = await resolveViewerContext(userId, viewerProfileId);

      const data = await withPublicDb(async (db) => {
        const listRow = await db
          .select()
          .from(mediaLists)
          .where(and(eq(mediaLists.shareSlug, slug), eq(mediaLists.isPublic, true)))
          .then((r) => r[0]);

        if (!listRow) return null;

        const rawItems = await db
          .select()
          .from(mediaListItems)
          .where(eq(mediaListItems.listId, listRow.id))
          .orderBy(asc(mediaListItems.position));

        return { listRow, rawItems };
      });

      if (!data) {
        return res.status(404).json({ error: 'This shared list does not exist or is now private.' });
      }

      const { listRow, rawItems } = data;
      const mappedItems: MediaItem[] = rawItems.map((r) => r.media as MediaItem);
      const visibleItems = viewerIsKids ? filterForAudience(mappedItems, 'kids') : mappedItems;

      const isOwnerAccount = Boolean(userId && listRow.userId === userId);
      const isCreatingProfile = Boolean(
        isOwnerAccount && verifiedProfileId && listRow.profileId === verifiedProfileId,
      );

      // Strictly omit remixCount and internal remixedSourceSnapshot on public responses
      const responsePayload: PublicListResponse = {
        id: listRow.id,
        name: listRow.name,
        shareSlug: listRow.shareSlug || slug,
        isPublic: true,
        isFrozen: Boolean(listRow.isFrozen),
        authorProfileId: listRow.authorProfileId ?? null,
        authorName: listRow.authorName || 'Curator',
        authorAvatar: listRow.authorAvatar || '/oti.png',
        items: visibleItems,
        itemCount: visibleItems.length,
        isOwnerAccount,
        isCreatingProfile,
        canRemix: Boolean(userId && !isCreatingProfile),
        viewerIsKids,
        createdAt: Number(listRow.createdAt),
      };

      res.setHeader('Cache-Control', 'no-store');
      return res.json(responsePayload);
    } catch (err) {
      console.error('[publicLists] GET /api/public/lists/:slug failed:', err);
      return res.status(500).json({ error: 'Failed to load shared list' });
    }
  });

  // Creator's other public lists directory — logged-in users ONLY (visitors cannot browse other lists)
  app.get('/api/public/authors/:authorProfileId/lists', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) {
        return res.status(401).json({ error: 'Sign in to view all public lists by this creator.' });
      }

      const authorProfileId = boundedStr(req.params.authorProfileId);
      if (!authorProfileId) return res.status(400).json({ error: 'authorProfileId is required' });

      const viewerProfileId = boundedStr(req.query.profileId);
      const { viewerIsKids } = await resolveViewerContext(userId, viewerProfileId);

      const rows = await withPublicDb(async (db) => {
        const listRows = await db
          .select()
          .from(mediaLists)
          .where(and(eq(mediaLists.authorProfileId, authorProfileId), eq(mediaLists.isPublic, true)))
          .orderBy(desc(mediaLists.publishedAt), desc(mediaLists.createdAt));

        if (listRows.length === 0) return { listRows: [], itemRows: [] };

        const ids = listRows.map((l) => l.id);
        const itemRows = await db
          .select()
          .from(mediaListItems)
          .where(inArray(mediaListItems.listId, ids))
          .orderBy(asc(mediaListItems.position));

        return { listRows, itemRows };
      });

      if (rows.listRows.length === 0) {
        return res.status(404).json({ error: 'No public collections found for this creator.' });
      }

      const firstList = rows.listRows[0];
      const summaries: PublicAuthorListSummary[] = rows.listRows
        .filter((l) => Boolean(l.shareSlug))
        .map((l) => {
          const listMedia = rows.itemRows
            .filter((it) => it.listId === l.id)
            .map((it) => it.media as MediaItem);
          const filteredMedia = viewerIsKids ? filterForAudience(listMedia, 'kids') : listMedia;
          const previewPosters = filteredMedia
            .map((m) => m.poster || m.banner || m.backdrop || '')
            .filter(Boolean)
            .slice(0, 4);
          return {
            id: l.id,
            name: l.name,
            shareSlug: l.shareSlug as string,
            itemCount: filteredMedia.length,
            previewPosters,
            createdAt: Number(l.createdAt),
          };
        });

      const payload: PublicAuthorListsResponse = {
        authorProfileId,
        authorName: firstList.authorName || 'Curator',
        authorAvatar: firstList.authorAvatar || '/oti.png',
        lists: summaries,
      };

      res.setHeader('Cache-Control', 'no-store');
      return res.json(payload);
    } catch (err) {
      console.error('[publicLists] GET /api/public/authors/:authorProfileId/lists failed:', err);
      return res.status(500).json({ error: 'Failed to load creator lists' });
    }
  });

  // Remix a public list into a chosen household profile (logged-in only)
  app.post('/api/public/lists/:slug/remix', async (req: Request, res: Response) => {
    try {
      const userId = await getAuthUserId(req);
      if (!userId) return res.status(401).json({ error: 'Sign in to remix lists' });

      const slug = boundedStr(req.params.slug, 64);
      const body = await readBody(req);
      const targetProfileId = boundedStr(body.targetProfileId);
      if (!slug || !targetProfileId) {
        return res.status(400).json({ error: 'slug and targetProfileId are required' });
      }

      // 1. Read public source list snapshot safely under public RLS
      const source = await withPublicDb(async (db) => {
        const listRow = await db
          .select()
          .from(mediaLists)
          .where(and(eq(mediaLists.shareSlug, slug), eq(mediaLists.isPublic, true)))
          .then((r) => r[0]);

        if (!listRow) return null;

        const rawItems = await db
          .select()
          .from(mediaListItems)
          .where(eq(mediaListItems.listId, listRow.id))
          .orderBy(asc(mediaListItems.position));

        return { listRow, rawItems };
      });

      if (!source) {
        return res.status(404).json({ error: 'This shared list does not exist or is private.' });
      }

      const { listRow: sourceList, rawItems } = source;

      // 2. Clone into user's chosen profile under strict owner RLS
      const result = await withUserDb(userId, async (db) => {
        const targetProfile = await db
          .select()
          .from(profiles)
          .where(and(eq(profiles.userId, userId), eq(profiles.id, targetProfileId)))
          .then((r) => r[0]);

        if (!targetProfile) {
          return { status: 403 as const, error: 'Selected profile is not owned by your account.' };
        }

        if (sourceList.userId === userId && sourceList.profileId === targetProfile.id) {
          return { status: 400 as const, error: 'This list already belongs to this profile.' };
        }

        const existingCount = await db
          .select({ id: mediaLists.id })
          .from(mediaLists)
          .where(and(eq(mediaLists.userId, userId), eq(mediaLists.profileId, targetProfile.id)));
        if (existingCount.length >= MAX_LISTS_PER_PROFILE) {
          return { status: 400 as const, error: 'List limit reached for the selected profile.' };
        }

        // Kids maturity gate enforced on cloned items
        const sourceMedia = rawItems.map((r) => r.media as MediaItem);
        const clonedMedia = targetProfile.isKids
          ? filterForAudience(sourceMedia, 'kids')
          : sourceMedia;
        const clonedOrderedIds = clonedMedia.map((m) => String(m.id));

        const ts = Date.now();
        const newListId = `list_${ts}_${Math.random().toString(36).substring(2, 9)}`;

        const [insertedList] = await db
          .insert(mediaLists)
          .values({
            id: newListId,
            userId,
            profileId: targetProfile.id,
            name: sourceList.name,
            isPublic: false,
            isFrozen: false,
            shareSlug: null,
            authorProfileId: targetProfile.id,
            authorName: targetProfile.name,
            authorAvatar: targetProfile.avatar,
            remixedFromListId: sourceList.id,
            remixedFromSlug: sourceList.shareSlug,
            remixedFromAuthorName: sourceList.authorName || 'Curator',
            remixedSourceSnapshot: clonedOrderedIds,
            remixCount: 0,
            publishedAt: null,
            createdAt: ts,
            updatedAt: new Date(),
          })
          .returning();

        for (let idx = 0; idx < clonedMedia.length; idx++) {
          const mediaItem = clonedMedia[idx];
          await db.insert(mediaListItems).values({
            listId: newListId,
            mediaId: String(mediaItem.id),
            position: idx,
            media: mediaItem as any,
            addedAt: ts,
          }).onConflictDoNothing();
        }

        // Deduplicated cross-account remix counter increment via SECURITY DEFINER function
        await db.execute(
          sql`SELECT record_list_remix(${sourceList.id}, ${userId}, ${targetProfile.id}, ${newListId})`,
        );

        const serialized: MediaList = {
          id: insertedList.id,
          name: insertedList.name,
          itemIds: clonedOrderedIds,
          items: clonedMedia,
          createdAt: Number(insertedList.createdAt),
          isPublic: false,
          isFrozen: false,
          shareSlug: null,
          authorProfileId: targetProfile.id,
          authorName: targetProfile.name,
          authorAvatar: targetProfile.avatar,
          remixedFromListId: insertedList.remixedFromListId ?? null,
          remixedFromSlug: insertedList.remixedFromSlug ?? null,
          remixedFromAuthorName: insertedList.remixedFromAuthorName ?? null,
          remixedSourceSnapshot: clonedOrderedIds,
          remixCount: 0,
          publishedAt: null,
        };

        return { status: 200 as const, list: serialized };
      });

      if (result.status !== 200) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ ok: true, list: result.list });
    } catch (err) {
      console.error('[publicLists] POST /api/public/lists/:slug/remix failed:', err);
      return res.status(500).json({ error: 'Failed to remix list' });
    }
  });
}
