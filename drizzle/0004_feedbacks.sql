--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "feedbacks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"profile_id" text,
	"type" text NOT NULL,
	"rating" integer,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedbacks_user_idx" ON "feedbacks" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedbacks_type_idx" ON "feedbacks" USING btree ("type");
