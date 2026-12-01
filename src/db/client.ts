import { Pool } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import { sql } from 'drizzle-orm';
import * as schema from './schema.js';

export type SchemaDb = NeonDatabase<typeof schema>;
export type DbTx = Parameters<Parameters<SchemaDb['transaction']>[0]>[0];

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_RLS_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  return url;
}

let rlsVerified = false;

async function ensureRlsPolicies(pool: Pool): Promise<void> {
  if (rlsVerified) return;
  try {
    const res = await pool.query(
      "SELECT count(*)::int as cnt FROM pg_policies WHERE policyname = 'list_remixes_owner_policy'",
    );
    if ((res.rows[0]?.cnt ?? 0) === 0) {
      console.log('[db] Self-healing RLS policies & Dynamic Custom Lists schema in PostgreSQL...');
      await pool.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'invenio_app') THEN
            CREATE ROLE invenio_app NOLOGIN NOBYPASSRLS;
          END IF;
          BEGIN
            EXECUTE format('GRANT invenio_app TO %I', current_user);
          EXCEPTION WHEN insufficient_privilege THEN
            NULL;
          END;
        END $$;

        -- Dynamic Custom Lists schema evolution (safe & idempotent)
        ALTER TABLE "media_lists" DROP CONSTRAINT IF EXISTS "media_lists_profile_fk";
        ALTER TABLE "media_lists" ALTER COLUMN "profile_id" DROP NOT NULL;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "is_public" boolean NOT NULL DEFAULT false;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "is_frozen" boolean NOT NULL DEFAULT false;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "share_slug" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "author_profile_id" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "author_name" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "author_avatar" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "remixed_from_list_id" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "remixed_from_slug" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "remixed_from_author_name" text;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "remixed_source_snapshot" jsonb;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "remix_count" integer NOT NULL DEFAULT 0;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "published_at" bigint;
        ALTER TABLE "media_lists" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone NOT NULL DEFAULT now();

        CREATE UNIQUE INDEX IF NOT EXISTS "media_lists_share_slug_key" ON "media_lists" ("share_slug") WHERE "share_slug" IS NOT NULL;
        CREATE INDEX IF NOT EXISTS "media_lists_slug_idx" ON "media_lists" ("share_slug");
        CREATE INDEX IF NOT EXISTS "media_lists_author_idx" ON "media_lists" ("author_profile_id", "is_public");

        CREATE TABLE IF NOT EXISTS "list_remixes" (
          "source_list_id" text NOT NULL REFERENCES "media_lists"("id") ON DELETE CASCADE,
          "remixer_user_id" text NOT NULL,
          "remixer_profile_id" text NOT NULL,
          "cloned_list_id" text REFERENCES "media_lists"("id") ON DELETE SET NULL,
          "created_at" timestamp with time zone NOT NULL DEFAULT now(),
          PRIMARY KEY ("source_list_id", "remixer_profile_id")
        );
        CREATE INDEX IF NOT EXISTS "list_remixes_remixer_idx" ON "list_remixes" ("remixer_user_id", "remixer_profile_id");

        CREATE OR REPLACE FUNCTION "handle_profile_delete_media_lists"()
        RETURNS trigger
        LANGUAGE plpgsql
        SECURITY DEFINER
        AS $$
        BEGIN
          DELETE FROM "media_lists"
          WHERE "user_id" = OLD."user_id"
            AND "profile_id" = OLD."id"
            AND "is_public" = false;

          UPDATE "media_lists"
          SET
            "is_frozen" = true,
            "profile_id" = NULL,
            "author_name" = COALESCE(NULLIF("author_name", ''), OLD."name"),
            "author_avatar" = COALESCE(NULLIF("author_avatar", ''), OLD."avatar"),
            "updated_at" = now()
          WHERE "user_id" = OLD."user_id"
            AND "profile_id" = OLD."id"
            AND "is_public" = true;

          RETURN OLD;
        END;
        $$;

        DROP TRIGGER IF EXISTS "profiles_before_delete_media_lists" ON "profiles";
        CREATE TRIGGER "profiles_before_delete_media_lists"
          BEFORE DELETE ON "profiles"
          FOR EACH ROW
          EXECUTE FUNCTION "handle_profile_delete_media_lists"();

        CREATE OR REPLACE FUNCTION "record_list_remix"(
          p_source_list_id text,
          p_remixer_user_id text,
          p_remixer_profile_id text,
          p_cloned_list_id text
        )
        RETURNS integer
        LANGUAGE plpgsql
        SECURITY DEFINER
        AS $$
        DECLARE
          v_source_user_id text;
          v_is_public boolean;
          v_inserted integer := 0;
        BEGIN
          SELECT "user_id", "is_public"
            INTO v_source_user_id, v_is_public
          FROM "media_lists"
          WHERE "id" = p_source_list_id;

          IF NOT FOUND OR v_is_public IS NOT TRUE THEN
            RETURN 0;
          END IF;

          INSERT INTO "list_remixes" ("source_list_id", "remixer_user_id", "remixer_profile_id", "cloned_list_id")
          VALUES (p_source_list_id, p_remixer_user_id, p_remixer_profile_id, p_cloned_list_id)
          ON CONFLICT ("source_list_id", "remixer_profile_id") DO NOTHING;

          GET DIAGNOSTICS v_inserted = ROW_COUNT;

          IF v_inserted > 0 AND v_source_user_id <> p_remixer_user_id THEN
            UPDATE "media_lists"
            SET "remix_count" = "remix_count" + 1
            WHERE "id" = p_source_list_id;
            RETURN 1;
          END IF;

          RETURN 0;
        END;
        $$;

        GRANT USAGE ON SCHEMA public TO invenio_app;
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO invenio_app;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO invenio_app;

        ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "users" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "profiles" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "profile_settings" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "profile_settings" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "watchlist_items" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "watchlist_items" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "notes" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "notes" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "continue_watching" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "continue_watching" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "media_lists" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "media_lists" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "media_list_items" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "media_list_items" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "list_remixes" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "list_remixes" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "ratings" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "ratings" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "watched_titles" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "watched_titles" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "watched_episodes" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "watched_episodes" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "not_interested" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "not_interested" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "playback_positions" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "playback_positions" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "platform_settings" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "platform_settings" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "sessions" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "screen_events" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "screen_events" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "activity_events" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "activity_events" FORCE ROW LEVEL SECURITY;
        ALTER TABLE "feedbacks" ENABLE ROW LEVEL SECURITY;
        ALTER TABLE "feedbacks" FORCE ROW LEVEL SECURITY;

        DROP POLICY IF EXISTS "users_owner_policy" ON "users";
        CREATE POLICY "users_owner_policy" ON "users" FOR ALL USING ("id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "profiles_owner_policy" ON "profiles";
        CREATE POLICY "profiles_owner_policy" ON "profiles" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "profile_settings_owner_policy" ON "profile_settings";
        CREATE POLICY "profile_settings_owner_policy" ON "profile_settings" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "watchlist_items_owner_policy" ON "watchlist_items";
        CREATE POLICY "watchlist_items_owner_policy" ON "watchlist_items" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "notes_owner_policy" ON "notes";
        CREATE POLICY "notes_owner_policy" ON "notes" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "continue_watching_owner_policy" ON "continue_watching";
        CREATE POLICY "continue_watching_owner_policy" ON "continue_watching" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "media_lists_owner_policy" ON "media_lists";
        DROP POLICY IF EXISTS "media_lists_select_policy" ON "media_lists";
        DROP POLICY IF EXISTS "media_lists_insert_policy" ON "media_lists";
        DROP POLICY IF EXISTS "media_lists_update_policy" ON "media_lists";
        DROP POLICY IF EXISTS "media_lists_delete_policy" ON "media_lists";

        CREATE POLICY "media_lists_select_policy" ON "media_lists"
          FOR SELECT USING ("is_public" = true OR "user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
        CREATE POLICY "media_lists_insert_policy" ON "media_lists"
          FOR INSERT WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
        CREATE POLICY "media_lists_update_policy" ON "media_lists"
          FOR UPDATE
          USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND "is_frozen" = false)
          WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND "is_frozen" = false);
        CREATE POLICY "media_lists_delete_policy" ON "media_lists"
          FOR DELETE USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND "is_frozen" = false);

        DROP POLICY IF EXISTS "media_list_items_owner_policy" ON "media_list_items";
        DROP POLICY IF EXISTS "media_list_items_select_policy" ON "media_list_items";
        DROP POLICY IF EXISTS "media_list_items_insert_policy" ON "media_list_items";
        DROP POLICY IF EXISTS "media_list_items_update_policy" ON "media_list_items";
        DROP POLICY IF EXISTS "media_list_items_delete_policy" ON "media_list_items";

        CREATE POLICY "media_list_items_select_policy" ON "media_list_items"
          FOR SELECT USING (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND (ml."is_public" = true OR ml."user_id" = NULLIF(current_setting('app.current_user_id', true), ''))));
        CREATE POLICY "media_list_items_insert_policy" ON "media_list_items"
          FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND ml."is_frozen" = false));
        CREATE POLICY "media_list_items_update_policy" ON "media_list_items"
          FOR UPDATE
          USING (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND ml."is_frozen" = false))
          WITH CHECK (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND ml."is_frozen" = false));
        CREATE POLICY "media_list_items_delete_policy" ON "media_list_items"
          FOR DELETE USING (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND ml."is_frozen" = false));

        DROP POLICY IF EXISTS "list_remixes_owner_policy" ON "list_remixes";
        CREATE POLICY "list_remixes_owner_policy" ON "list_remixes"
          FOR ALL
          USING ("remixer_user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
          WITH CHECK ("remixer_user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "ratings_owner_policy" ON "ratings";
        CREATE POLICY "ratings_owner_policy" ON "ratings" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "watched_titles_owner_policy" ON "watched_titles";
        CREATE POLICY "watched_titles_owner_policy" ON "watched_titles" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "watched_episodes_owner_policy" ON "watched_episodes";
        CREATE POLICY "watched_episodes_owner_policy" ON "watched_episodes" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "not_interested_owner_policy" ON "not_interested";
        CREATE POLICY "not_interested_owner_policy" ON "not_interested" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "playback_positions_owner_policy" ON "playback_positions";
        CREATE POLICY "playback_positions_owner_policy" ON "playback_positions" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "platform_settings_owner_policy" ON "platform_settings";
        CREATE POLICY "platform_settings_owner_policy" ON "platform_settings" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "sessions_owner_policy" ON "sessions";
        CREATE POLICY "sessions_owner_policy" ON "sessions" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "screen_events_owner_policy" ON "screen_events";
        CREATE POLICY "screen_events_owner_policy" ON "screen_events" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "activity_events_owner_policy" ON "activity_events";
        CREATE POLICY "activity_events_owner_policy" ON "activity_events" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "feedbacks_owner_policy" ON "feedbacks";
        CREATE POLICY "feedbacks_owner_policy" ON "feedbacks" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
      `);
      console.log('[db] Self-healing complete. Dynamic Custom Lists + RLS policies verified.');
    }
    rlsVerified = true;
  } catch (err) {
    console.warn('[db] ensureRlsPolicies check failed:', err);
  }
}

/**
 * Execute database work inside a short-lived, per-request Pool transaction
 * with Postgres Row-Level Security (RLS) active:
 *  1) Sets transaction-local `app.current_user_id` (`is_local = true`).
 *  2) Switches to the non-owner `invenio_app` role (`NOBYPASSRLS`) for the
 *     duration of the transaction so Postgres enforces RLS policies even when
 *     `DATABASE_URL` connects as the table owner.
 *  3) Closes the Pool in `finally` for Cloudflare Workers I/O isolation.
 */
export async function withUserDb<T>(
  userId: string,
  fn: (tx: DbTx) => Promise<T>,
): Promise<T> {
  const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!cleanUserId) {
    throw new Error('Authenticated userId is required for database access');
  }

  const pool = new Pool({ connectionString: getDatabaseUrl() });
  try {
    if (!rlsVerified) {
      await ensureRlsPolicies(pool);
    }
    const db = drizzle(pool, { schema });
    return await db.transaction(async (tx) => {
      // NOTE: these must be separate statements. The Neon/Postgres extended
      // protocol (used whenever a statement has parameters) rejects multiple
      // commands in one prepared statement — batching them here made *every*
      // authenticated DB call fail with 42601 "cannot insert multiple commands
      // into a prepared statement".
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${cleanUserId}, true)`);
      await tx.execute(sql`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'invenio_app') THEN
            BEGIN
              EXECUTE 'SET LOCAL ROLE invenio_app';
            EXCEPTION WHEN insufficient_privilege THEN
              NULL;
            END;
          END IF;
        END $$;
      `);
      return await fn(tx);
    });
  } finally {
    await pool.end().catch(() => {});
  }
}

/**
 * Execute public read-only queries under the restricted `invenio_app` role
 * (`NOBYPASSRLS`) with an empty `app.current_user_id`. Postgres RLS strictly
 * restricts access to `is_public = true` rows only.
 */
export async function withPublicDb<T>(
  fn: (tx: DbTx) => Promise<T>,
): Promise<T> {
  const pool = new Pool({ connectionString: getDatabaseUrl() });
  try {
    if (!rlsVerified) {
      await ensureRlsPolicies(pool);
    }
    const db = drizzle(pool, { schema });
    return await db.transaction(async (tx) => {
      // Separate statements — see withUserDb(). Prepared statements cannot
      // contain multiple commands.
      await tx.execute(sql`SELECT set_config('app.current_user_id', '', true)`);
      await tx.execute(sql`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'invenio_app') THEN
            BEGIN
              EXECUTE 'SET LOCAL ROLE invenio_app';
            EXCEPTION WHEN insufficient_privilege THEN
              NULL;
            END;
          END IF;
        END $$;
      `);
      return await fn(tx);
    });
  } finally {
    await pool.end().catch(() => {});
  }
}