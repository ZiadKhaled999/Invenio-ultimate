--> statement-breakpoint
DROP TABLE IF EXISTS "liked_items";

CREATE TABLE IF NOT EXISTS "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notes_user_idx" ON "notes" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notes_media_idx" ON "notes" USING btree ("user_id","profile_id","media_id");
