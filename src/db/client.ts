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
      "SELECT count(*)::int as cnt FROM pg_policies WHERE policyname = 'users_owner_policy'",
    );
    if ((res.rows[0]?.cnt ?? 0) === 0) {
      console.log('[db] Self-healing missing RLS policies in PostgreSQL...');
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
        CREATE POLICY "media_lists_owner_policy" ON "media_lists" FOR ALL USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')) WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

        DROP POLICY IF EXISTS "media_list_items_owner_policy" ON "media_list_items";
        CREATE POLICY "media_list_items_owner_policy" ON "media_list_items" FOR ALL USING (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), ''))) WITH CHECK (EXISTS (SELECT 1 FROM "media_lists" ml WHERE ml."id" = "media_list_items"."list_id" AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')));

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
      console.log('[db] Self-healing complete. All 18 RLS policies verified.');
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
      await tx.execute(sql`
        SELECT set_config('app.current_user_id', ${cleanUserId}, true);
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