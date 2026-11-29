CREATE TABLE "not_interested" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "not_interested_user_id_profile_id_media_id_pk" PRIMARY KEY("user_id","profile_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"interface_language" text DEFAULT 'English' NOT NULL,
	"content_region" text DEFAULT 'Global / Standard' NOT NULL,
	"content_country" text,
	"country_iso" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "playback_positions" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"episode_key" text NOT NULL,
	"position" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "playback_positions_user_id_profile_id_media_id_episode_key_pk" PRIMARY KEY("user_id","profile_id","media_id","episode_key")
);
--> statement-breakpoint
CREATE TABLE "ratings" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"rating" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ratings_user_id_profile_id_media_id_pk" PRIMARY KEY("user_id","profile_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "watched_episodes" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"episode_key" text NOT NULL,
	"watched" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watched_episodes_user_id_profile_id_episode_key_pk" PRIMARY KEY("user_id","profile_id","episode_key")
);
--> statement-breakpoint
CREATE TABLE "watched_titles" (
	"user_id" text NOT NULL,
	"profile_id" text NOT NULL,
	"media_id" text NOT NULL,
	"watched" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "watched_titles_user_id_profile_id_media_id_pk" PRIMARY KEY("user_id","profile_id","media_id")
);
--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;