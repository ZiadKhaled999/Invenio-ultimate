CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid,
	"user_id" text,
	"profile_id" text,
	"type" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "continue_watching" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"episode_id" text,
	"current_time" integer NOT NULL,
	"duration" integer NOT NULL,
	"season_number" integer,
	"episode_number" integer,
	"last_watched_at" bigint NOT NULL,
	"media" jsonb NOT NULL,
	CONSTRAINT "continue_watching_user_id_profile_id_media_id_episode_id_pk" PRIMARY KEY("user_id","profile_id","media_id","episode_id")
);
--> statement-breakpoint
CREATE TABLE "liked_items" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"media" jsonb NOT NULL,
	"added_at" bigint NOT NULL,
	CONSTRAINT "liked_items_user_id_profile_id_media_id_pk" PRIMARY KEY("user_id","profile_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "media_list_items" (
	"list_id" text NOT NULL,
	"media_id" text NOT NULL,
	"position" integer NOT NULL,
	"media" jsonb NOT NULL,
	"added_at" bigint NOT NULL,
	CONSTRAINT "media_list_items_list_id_media_id_pk" PRIMARY KEY("list_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "media_lists" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_settings" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"autoplay" boolean DEFAULT true NOT NULL,
	"autoplay_next" boolean DEFAULT true NOT NULL,
	"mature_audio" boolean DEFAULT false NOT NULL,
	"language" text DEFAULT 'English' NOT NULL,
	"subtitles" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profile_settings_user_id_profile_id_pk" PRIMARY KEY("user_id","profile_id")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" text NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"avatar" text NOT NULL,
	"avatar_config" jsonb,
	"is_kids" boolean DEFAULT false NOT NULL,
	"pin_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "screen_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" text,
	"profile_id" text,
	"screen" text NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"exited_at" timestamp with time zone,
	"duration_ms" bigint,
	"meta" jsonb
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"profile_id" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"duration_ms" bigint,
	"user_agent" text,
	"browser" text,
	"browser_version" text,
	"os" text,
	"os_version" text,
	"device_type" text,
	"device_vendor" text,
	"device_model" text,
	"screen_width" integer,
	"screen_height" integer,
	"viewport_width" integer,
	"viewport_height" integer,
	"language" text,
	"timezone" text,
	"referrer" text,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"ip_hash" text
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text,
	"first_name" text,
	"last_name" text,
	"image_url" text,
	"onboarding" jsonb,
	"active_profile_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "watchlist_items" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"media" jsonb NOT NULL,
	"added_at" bigint NOT NULL,
	CONSTRAINT "watchlist_items_user_id_profile_id_media_id_pk" PRIMARY KEY("user_id","profile_id","media_id")
);
--> statement-breakpoint
ALTER TABLE "media_list_items" ADD CONSTRAINT "media_list_items_list_id_media_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."media_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screen_events" ADD CONSTRAINT "screen_events_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_events_user_idx" ON "activity_events" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "activity_events_type_idx" ON "activity_events" USING btree ("type");--> statement-breakpoint
CREATE INDEX "media_lists_user_idx" ON "media_lists" USING btree ("user_id","profile_id");--> statement-breakpoint
CREATE INDEX "profiles_user_idx" ON "profiles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "screen_events_session_idx" ON "screen_events" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "screen_events_screen_idx" ON "screen_events" USING btree ("screen");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_started_idx" ON "sessions" USING btree ("started_at");