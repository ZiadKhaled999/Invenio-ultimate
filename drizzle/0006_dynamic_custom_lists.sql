-- Migration 0006: Dynamic Custom Lists (public links, frozen survival on profile delete,
-- per-profile remix ledger, atomic SECURITY DEFINER counter, and strict RLS policies).

-- 1. Drop cascading FK from media_lists -> profiles so public lists survive profile deletion.
ALTER TABLE "media_lists" DROP CONSTRAINT IF EXISTS "media_lists_profile_fk";
--> statement-breakpoint
ALTER TABLE "media_lists" ALTER COLUMN "profile_id" DROP NOT NULL;
--> statement-breakpoint

-- 2. Extend media_lists with dynamic public sharing, freeze lock, snapshot, and attribution fields.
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
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "media_lists_share_slug_key" ON "media_lists" ("share_slug") WHERE "share_slug" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "media_lists_slug_idx" ON "media_lists" ("share_slug");
CREATE INDEX IF NOT EXISTS "media_lists_author_idx" ON "media_lists" ("author_profile_id", "is_public");
--> statement-breakpoint

-- 3. Per-profile remix ledger (counts at most 1 remix per destination profile).
CREATE TABLE IF NOT EXISTS "list_remixes" (
  "source_list_id" text NOT NULL REFERENCES "media_lists"("id") ON DELETE CASCADE,
  "remixer_user_id" text NOT NULL,
  "remixer_profile_id" text NOT NULL,
  "cloned_list_id" text REFERENCES "media_lists"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("source_list_id", "remixer_profile_id")
);
CREATE INDEX IF NOT EXISTS "list_remixes_remixer_idx" ON "list_remixes" ("remixer_user_id", "remixer_profile_id");
--> statement-breakpoint

-- 4. Trigger on profiles deletion:
--    - Private lists owned by the deleted profile are deleted.
--    - Public lists owned by the deleted profile survive forever as frozen read-only snapshots.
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
--> statement-breakpoint

DROP TRIGGER IF EXISTS "profiles_before_delete_media_lists" ON "profiles";
CREATE TRIGGER "profiles_before_delete_media_lists"
  BEFORE DELETE ON "profiles"
  FOR EACH ROW
  EXECUTE FUNCTION "handle_profile_delete_media_lists"();
--> statement-breakpoint

-- 5. Atomic cross-user remix recorder & counter function (enforces 1 count per profile & excludes author's household).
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
--> statement-breakpoint

-- 6. Grants and Row-Level Security (RLS) policies for Dynamic Custom Lists.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "list_remixes" TO invenio_app;
ALTER TABLE "list_remixes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "list_remixes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DROP POLICY IF EXISTS "media_lists_owner_policy" ON "media_lists";
DROP POLICY IF EXISTS "media_lists_select_policy" ON "media_lists";
DROP POLICY IF EXISTS "media_lists_insert_policy" ON "media_lists";
DROP POLICY IF EXISTS "media_lists_update_policy" ON "media_lists";
DROP POLICY IF EXISTS "media_lists_delete_policy" ON "media_lists";

CREATE POLICY "media_lists_select_policy" ON "media_lists"
  FOR SELECT
  USING (
    "is_public" = true
    OR "user_id" = NULLIF(current_setting('app.current_user_id', true), '')
  );

CREATE POLICY "media_lists_insert_policy" ON "media_lists"
  FOR INSERT
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), ''));

CREATE POLICY "media_lists_update_policy" ON "media_lists"
  FOR UPDATE
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND "is_frozen" = false)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND "is_frozen" = false);

CREATE POLICY "media_lists_delete_policy" ON "media_lists"
  FOR DELETE
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '') AND "is_frozen" = false);
--> statement-breakpoint

DROP POLICY IF EXISTS "media_list_items_owner_policy" ON "media_list_items";
DROP POLICY IF EXISTS "media_list_items_select_policy" ON "media_list_items";
DROP POLICY IF EXISTS "media_list_items_insert_policy" ON "media_list_items";
DROP POLICY IF EXISTS "media_list_items_update_policy" ON "media_list_items";
DROP POLICY IF EXISTS "media_list_items_delete_policy" ON "media_list_items";

CREATE POLICY "media_list_items_select_policy" ON "media_list_items"
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND (
          ml."is_public" = true
          OR ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        )
    )
  );

CREATE POLICY "media_list_items_insert_policy" ON "media_list_items"
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        AND ml."is_frozen" = false
    )
  );

CREATE POLICY "media_list_items_update_policy" ON "media_list_items"
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        AND ml."is_frozen" = false
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        AND ml."is_frozen" = false
    )
  );

CREATE POLICY "media_list_items_delete_policy" ON "media_list_items"
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM "media_lists" ml
      WHERE ml."id" = "media_list_items"."list_id"
        AND ml."user_id" = NULLIF(current_setting('app.current_user_id', true), '')
        AND ml."is_frozen" = false
    )
  );
--> statement-breakpoint

DROP POLICY IF EXISTS "list_remixes_owner_policy" ON "list_remixes";
CREATE POLICY "list_remixes_owner_policy" ON "list_remixes"
  FOR ALL
  USING ("remixer_user_id" = NULLIF(current_setting('app.current_user_id', true), ''))
  WITH CHECK ("remixer_user_id" = NULLIF(current_setting('app.current_user_id', true), ''));
