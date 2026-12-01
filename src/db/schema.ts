import {
  pgTable, text, boolean, integer, bigint, jsonb, timestamp, uuid, index, primaryKey, foreignKey,
} from 'drizzle-orm/pg-core';
import type { MediaItem } from '../shared/types.js';

/* ---------- accounts (mirrors Clerk user) ---------- */
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email'),
  firstName: text('first_name'),
  lastName: text('last_name'),
  imageUrl: text('image_url'),
  onboarding: jsonb('onboarding').$type<Record<string, unknown> | null>(),
  activeProfileId: text('active_profile_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/* ---------- profiles ---------- */
export const profiles = pgTable('profiles', {
  id: text('id').notNull(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  avatar: text('avatar').notNull(),
  avatarConfig: jsonb('avatar_config').$type<unknown>(),
  tasteFavorites: jsonb('taste_favorites').$type<string[] | null>(),
  isKids: boolean('is_kids').default(false).notNull(),
  pinHash: text('pin_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.id] }),
  userIdx: index('profiles_user_idx').on(t.userId),
}));

export const profileSettings = pgTable('profile_settings', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  autoplay: boolean('autoplay').default(true).notNull(),
  autoplayNext: boolean('autoplay_next').default(true).notNull(),
  matureAudio: boolean('mature_audio').default(false).notNull(),
  language: text('language').default('English').notNull(),
  subtitles: boolean('subtitles').default(false).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'profile_settings_profile_fk',
  }).onDelete('cascade'),
}));

/* ---------- per-profile media data ---------- */
export const watchlistItems = pgTable('watchlist_items', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  media: jsonb('media').$type<MediaItem>().notNull(),
  addedAt: bigint('added_at', { mode: 'number' }).notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.mediaId] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'watchlist_items_profile_fk',
  }).onDelete('cascade'),
}));

/* ---------- per-profile markdown notes ---------- */
export const notes = pgTable('notes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  content: text('content').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  userIdx: index('notes_user_idx').on(t.userId),
  mediaIdx: index('notes_media_idx').on(t.userId, t.profileId, t.mediaId),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'notes_profile_fk',
  }).onDelete('cascade'),
}));

export const continueWatching = pgTable('continue_watching', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  episodeId: text('episode_id'),
  currentTime: integer('current_time').notNull(),
  duration: integer('duration').notNull(),
  seasonNumber: integer('season_number'),
  episodeNumber: integer('episode_number'),
  lastWatchedAt: bigint('last_watched_at', { mode: 'number' }).notNull(),
  media: jsonb('media').$type<MediaItem>().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.mediaId, t.episodeId] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'continue_watching_profile_fk',
  }).onDelete('cascade'),
}));

export const mediaLists = pgTable('media_lists', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  /** Nullable so public lists survive profile deletion as frozen read-only snapshots. */
  profileId: text('profile_id'),
  name: text('name').notNull(),
  isPublic: boolean('is_public').default(false).notNull(),
  isFrozen: boolean('is_frozen').default(false).notNull(),
  shareSlug: text('share_slug').unique(),
  authorProfileId: text('author_profile_id'),
  authorName: text('author_name'),
  authorAvatar: text('author_avatar'),
  remixedFromListId: text('remixed_from_list_id'),
  remixedFromSlug: text('remixed_from_slug'),
  remixedFromAuthorName: text('remixed_from_author_name'),
  remixedSourceSnapshot: jsonb('remixed_source_snapshot').$type<string[] | null>(),
  remixCount: integer('remix_count').default(0).notNull(),
  publishedAt: bigint('published_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  userIdx: index('media_lists_user_idx').on(t.userId, t.profileId),
  slugIdx: index('media_lists_slug_idx').on(t.shareSlug),
  authorIdx: index('media_lists_author_idx').on(t.authorProfileId, t.isPublic),
}));

export const mediaListItems = pgTable('media_list_items', {
  listId: text('list_id').notNull().references(() => mediaLists.id, { onDelete: 'cascade' }),
  mediaId: text('media_id').notNull(),
  position: integer('position').notNull(),
  media: jsonb('media').$type<MediaItem>().notNull(),
  addedAt: bigint('added_at', { mode: 'number' }).notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.listId, t.mediaId] }),
}));

export const listRemixes = pgTable('list_remixes', {
  sourceListId: text('source_list_id').notNull().references(() => mediaLists.id, { onDelete: 'cascade' }),
  remixerUserId: text('remixer_user_id').notNull(),
  remixerProfileId: text('remixer_profile_id').notNull(),
  clonedListId: text('cloned_list_id').references(() => mediaLists.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.sourceListId, t.remixerProfileId] }),
  remixerIdx: index('list_remixes_remixer_idx').on(t.remixerUserId, t.remixerProfileId),
}));

/* ---------- details-screen state ---------- */
export const ratings = pgTable('ratings', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  rating: text('rating').notNull(), // like | love | not
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.mediaId] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'ratings_profile_fk',
  }).onDelete('cascade'),
}));

export const watchedTitles = pgTable('watched_titles', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  watched: boolean('watched').default(true).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.mediaId] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'watched_titles_profile_fk',
  }).onDelete('cascade'),
}));

export const watchedEpisodes = pgTable('watched_episodes', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  episodeKey: text('episode_key').notNull(),
  watched: boolean('watched').default(true).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.episodeKey] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'watched_episodes_profile_fk',
  }).onDelete('cascade'),
}));

export const notInterested = pgTable('not_interested', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.mediaId] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'not_interested_profile_fk',
  }).onDelete('cascade'),
}));

export const playbackPositions = pgTable('playback_positions', {
  userId: text('user_id').notNull(),
  profileId: text('profile_id').notNull(),
  mediaId: text('media_id').notNull(),
  episodeKey: text('episode_key').notNull(),
  position: integer('position').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.profileId, t.mediaId, t.episodeKey] }),
  profileFk: foreignKey({
    columns: [t.userId, t.profileId],
    foreignColumns: [profiles.userId, profiles.id],
    name: 'playback_positions_profile_fk',
  }).onDelete('cascade'),
}));

/* ---------- platform settings (account-level) ---------- */
export const platformSettings = pgTable('platform_settings', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  interfaceLanguage: text('interface_language').default('English').notNull(),
  contentRegion: text('content_region').default('Global / Standard').notNull(),
  contentCountry: text('content_country'),
  countryIso: text('country_iso'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

/* ---------- analytics ---------- */
export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  profileId: text('profile_id'),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  durationMs: bigint('duration_ms', { mode: 'number' }),
  userAgent: text('user_agent'),
  browser: text('browser'),
  browserVersion: text('browser_version'),
  os: text('os'),
  osVersion: text('os_version'),
  deviceType: text('device_type'),
  deviceVendor: text('device_vendor'),
  deviceModel: text('device_model'),
  screenWidth: integer('screen_width'),
  screenHeight: integer('screen_height'),
  viewportWidth: integer('viewport_width'),
  viewportHeight: integer('viewport_height'),
  language: text('language'),
  timezone: text('timezone'),
  referrer: text('referrer'),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  ipHash: text('ip_hash'),
}, (t) => ({
  userIdx: index('sessions_user_idx').on(t.userId),
  startedIdx: index('sessions_started_idx').on(t.startedAt),
}));

export const screenEvents = pgTable('screen_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  userId: text('user_id'),
  profileId: text('profile_id'),
  screen: text('screen').notNull(),
  enteredAt: timestamp('entered_at', { withTimezone: true }).notNull(),
  exitedAt: timestamp('exited_at', { withTimezone: true }),
  durationMs: bigint('duration_ms', { mode: 'number' }),
  meta: jsonb('meta').$type<Record<string, unknown>>(),
}, (t) => ({
  sessionIdx: index('screen_events_session_idx').on(t.sessionId),
  screenIdx: index('screen_events_screen_idx').on(t.screen),
}));

export const activityEvents = pgTable('activity_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').references(() => sessions.id, { onDelete: 'cascade' }),
  userId: text('user_id'),
  profileId: text('profile_id'),
  type: text('type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  userIdx: index('activity_events_user_idx').on(t.userId),
  typeIdx: index('activity_events_type_idx').on(t.type),
}));

/* ---------- user feedback (rating + bug reports) ---------- */
export const feedbacks = pgTable('feedbacks', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  profileId: text('profile_id'),
  type: text('type').notNull(), // 'rating' | 'bug'
  rating: integer('rating'), // 1..5 for ratings, null for bug reports
  message: text('message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  userIdx: index('feedbacks_user_idx').on(t.userId),
  typeIdx: index('feedbacks_type_idx').on(t.type),
}));