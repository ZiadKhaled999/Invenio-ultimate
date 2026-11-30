-- Migration 0005: Dual-level security — Postgres Row-Level Security (RLS),
-- restricted application role (NOBYPASSRLS), orphan cleanup, and referential FKs.

-- 1. Clean any historical orphaned child rows before attaching strict FKs.
DELETE FROM "profile_settings" ps
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = ps.user_id AND p.id = ps.profile_id);
--> statement-breakpoint
DELETE FROM "watchlist_items" wi
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = wi.user_id AND p.id = wi.profile_id);
--> statement-breakpoint
DELETE FROM "notes" n
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = n.user_id AND p.id = n.profile_id);
--> statement-breakpoint
DELETE FROM "continue_watching" cw
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = cw.user_id AND p.id = cw.profile_id);
--> statement-breakpoint
DELETE FROM "media_lists" ml
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = ml.user_id AND p.id = ml.profile_id);
--> statement-breakpoint
DELETE FROM "ratings" r
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = r.user_id AND p.id = r.profile_id);
--> statement-breakpoint
DELETE FROM "watched_titles" wt
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = wt.user_id AND p.id = wt.profile_id);
--> statement-breakpoint
DELETE FROM "watched_episodes" we
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = we.user_id AND p.id = we.profile_id);
--> statement-breakpoint
DELETE FROM "not_interested" ni
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = ni.user_id AND p.id = ni.profile_id);
--> statement-breakpoint
DELETE FROM "playback_positions" pp
WHERE NOT EXISTS (SELECT 1 FROM "profiles" p WHERE p.user_id = pp.user_id AND p.id = pp.profile_id);
--> statement-breakpoint
DELETE FROM "activity_events" ae
WHERE ae.session_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "sessions" s WHERE s.id = ae.session_id);
--> statement-breakpoint
DELETE FROM "feedbacks" f
WHERE NOT EXISTS (SELECT 1 FROM "users" u WHERE u.id = f.user_id);
--> statement-breakpoint

-- 2. Add missing composite foreign keys for strict profile/user/session integrity.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profile_settings_profile_fk') THEN
    ALTER TABLE "profile_settings"
      ADD CONSTRAINT "profile_settings_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'watchlist_items_profile_fk') THEN
    ALTER TABLE "watchlist_items"
      ADD CONSTRAINT "watchlist_items_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notes_profile_fk') THEN
    ALTER TABLE "notes"
      ADD CONSTRAINT "notes_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'continue_watching_profile_fk') THEN
    ALTER TABLE "continue_watching"
      ADD CONSTRAINT "continue_watching_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'media_lists_profile_fk') THEN
    ALTER TABLE "media_lists"
      ADD CONSTRAINT "media_lists_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ratings_profile_fk') THEN
    ALTER TABLE "ratings"
      ADD CONSTRAINT "ratings_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'watched_titles_profile_fk') THEN
    ALTER TABLE "watched_titles"
      ADD CONSTRAINT "watched_titles_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'watched_episodes_profile_fk') THEN
    ALTER TABLE "watched_episodes"
      ADD CONSTRAINT "watched_episodes_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'not_interested_profile_fk') THEN
    ALTER TABLE "not_interested"
      ADD CONSTRAINT "not_interested_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'playback_positions_profile_fk') THEN
    ALTER TABLE "playback_positions"
      ADD CONSTRAINT "playback_positions_profile_fk"
      FOREIGN KEY ("user_id", "profile_id") REFERENCES "public"."profiles"("user_id", "id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'activity_events_session_id_sessions_id_fk') THEN
    ALTER TABLE "activity_events"
      ADD CONSTRAINT "activity_events_session_id_sessions_id_fk"
      FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feedbacks_user_id_users_id_fk') THEN
    ALTER TABLE "feedbacks"
      ADD CONSTRAINT "feedbacks_user_id_users_id_fk"
      FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade;
  END IF;
END $$;
--> statement-breakpoint

-- 3. Provision restricted application role (NOBYPASSRLS) so SET LOCAL ROLE invenio_app enforces RLS
--    even when Neon connects via the owner role.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'invenio_app') THEN
    CREATE ROLE invenio_app NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  ELSE
    ALTER ROLE invenio_app NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  BEGIN
    EXECUTE format('GRANT invenio_app TO %I', current_user);
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO invenio_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO invenio_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO invenio_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO invenio_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO invenio_app;
--> statement-breakpoint

-- 4. Enable and FORCE Row-Level Security across all 18 tables.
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
--> statement-breakpoint

-- 5. Strict user-scoped RLS policies bound to transaction-local app.current_user_id.
DROP POLICY IF EXISTS "users_owner_policy" ON "users";
CREATE POLICY "users_owner_policy" ON "users"
  FOR ALL
  USING ("id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "profiles_owner_policy" ON "profiles";
CREATE POLICY "profiles_owner_policy" ON "profiles"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "profile_settings_owner_policy" ON "profile_settings";
CREATE POLICY "profile_settings_owner_policy" ON "profile_settings"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "watchlist_items_owner_policy" ON "watchlist_items";
CREATE POLICY "watchlist_items_owner_policy" ON "watchlist_items"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "notes_owner_policy" ON "notes";
CREATE POLICY "notes_owner_policy" ON "notes"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "continue_watching_owner_policy" ON "continue_watching";
CREATE POLICY "continue_watching_owner_policy" ON "continue_watching"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "media_lists_owner_policy" ON "media_lists";
CREATE POLICY "media_lists_owner_policy" ON "media_lists"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "media_list_items_owner_policy" ON "media_list_items";
CREATE POLICY "media_list_items_owner_policy" ON "media_list_items"
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "ratings_owner_policy" ON "ratings";
CREATE POLICY "ratings_owner_policy" ON "ratings"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "watched_titles_owner_policy" ON "watched_titles";
CREATE POLICY "watched_titles_owner_policy" ON "watched_titles"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "watched_episodes_owner_policy" ON "watched_episodes";
CREATE POLICY "watched_episodes_owner_policy" ON "watched_episodes"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "not_interested_owner_policy" ON "not_interested";
CREATE POLICY "not_interested_owner_policy" ON "not_interested"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "playback_positions_owner_policy" ON "playback_positions";
CREATE POLICY "playback_positions_owner_policy" ON "playback_positions"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "platform_settings_owner_policy" ON "platform_settings";
CREATE POLICY "platform_settings_owner_policy" ON "platform_settings"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "sessions_owner_policy" ON "sessions";
CREATE POLICY "sessions_owner_policy" ON "sessions"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "screen_events_owner_policy" ON "screen_events";
CREATE POLICY "screen_events_owner_policy" ON "screen_events"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "activity_events_owner_policy" ON "activity_events";
CREATE POLICY "activity_events_owner_policy" ON "activity_events"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
--> statement-breakpoint

DROP POLICY IF EXISTS "feedbacks_owner_policy" ON "feedbacks";
CREATE POLICY "feedbacks_owner_policy" ON "feedbacks"
  FOR ALL
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
