/**
 * Shared DTOs for client and worker API communication.
 */

export type MediaType = 'movie' | 'series';

/** Maturity audience of a profile. `kids` hides anything rated above PG. */
export type MaturityAudience = 'kids' | 'mature';

export interface MediaItem {
  id: string;
  provider: string;
  title: string;
  poster?: string;
  banner?: string;
  backdrop?: string;
  logo?: string;
  overview?: string;
  year?: number;
  type: MediaType;
  rating?: number;
  genre?: string[];
  imdbId?: string;
  seasonsCount?: number;
  episodesCount?: number;
  trailerKey?: string;
  trailerUrl?: string;
  /** Raw TMDB genre ids, used for precise kids-mode filtering. */
  genreIds?: number[];
  /** TMDB adult flag. Always hides a title from kids profiles. */
  adult?: boolean;
  /** Raw TMDB certification string (e.g. "PG-13", "TV-14"). */
  certification?: string;
  /** Full release date string (e.g. "2024-12-25"). */
  releaseDate?: string;
  /** Original spoken or production language ISO code (e.g. "ja", "ar", "es"). */
  originalLanguage?: string;
  /** Origin country code (e.g. "JP", "EG", "DE"). */
  originCountry?: string;
  /** True for Japanese anime titles (Animation + JP origin). */
  isAnime?: boolean;
}

export interface Episode {
  number: number;
  title: string;
  id: string;
  episodeNumber?: number;
  seasonNumber?: number;
  duration?: string;
  overview?: string;
  still?: string;
  thumbnail?: string;
  rating?: number;
  voteAverage?: number;
}

export interface Season {
  number: number;
  name?: string;
  seasonNumber?: number;
  episodeCount?: number;
  episodes: Episode[];
}

export interface CastMember {
  id?: number | string;
  name: string;
  character?: string;
  profileUrl?: string;
}

export interface CrewMember {
  id?: number | string;
  name: string;
  job?: string;
  department?: string;
  profileUrl?: string;
}

export interface PersonCredit {
  id: string;
  provider?: string;
  title: string;
  poster?: string;
  banner?: string;
  year?: number;
  type: MediaType;
  rating?: number;
  character?: string;
  job?: string;
  department?: string;
  popularity?: number;
}

export interface PersonDetails {
  id: number | string;
  name: string;
  biography?: string;
  birthday?: string;
  deathday?: string;
  placeOfBirth?: string;
  knownForDepartment?: string;
  profileUrl?: string;
  imdbId?: string;
  popularity?: number;
  knownFor: MediaItem[];
  castCredits: PersonCredit[];
  crewCredits: PersonCredit[];
  allCredits: PersonCredit[];
}

export interface VideoItem {
  id: string;
  key: string;
  name: string;
  type: string;
  site: string;
  url: string;
  thumbnail?: string;
  official?: boolean;
}

export interface MediaReview {
  id: string;
  author: string;
  avatarUrl?: string;
  date?: string;
  rating?: number;
  content: string;
}

export interface MediaDetails extends MediaItem {
  description?: string;
  genres?: string[];
  runtime?: number;
  cast?: string[];
  castMembers?: CastMember[];
  crewMembers?: CrewMember[];
  director?: string;
  seasons?: Season[];
  episodes?: Episode[];
  tagline?: string;
  status?: string;
  firstAired?: string;
  lastAired?: string;
  networks?: string[];
  studios?: string[];
  countries?: string[];
  originalLanguage?: string;
  episodeLength?: string;
  recommendations?: MediaItem[];
  reviews?: MediaReview[];
  // Unified extras: same API shape for movies AND series.
  // Only seasons/episodes are series-only. Everything else is populated for both.
  videos?: VideoItem[];
  posters?: string[];
  backdrops?: string[];
  photos?: string[];
  logos?: string[];
}

export interface MovieCollection {
  id: string;
  collectionId: number;
  title: string;
  overview?: string;
  poster?: string;
  banner?: string;
  rating?: number;
  partsCount?: number;
  parts: MediaItem[];
  castMembers?: CastMember[];
  crewMembers?: CrewMember[];
  posters?: string[];
  backdrops?: string[];
  photos?: string[];
}

export interface StreamSubtitle {
  url: string;
  lang: string;
  label: string;
  source: string;
}

export interface StreamHint {
  title?: string;
  originalTitle?: string;
  year?: number;
  type?: MediaType;
  imdbId?: string;
  languages?: string[];
  isAnime?: boolean;
  animeChecked?: boolean;
  logo?: string;
  originalLanguage?: string;
  originCountry?: string;
  genreIds?: number[];
}

export interface StreamInfo {
  title?: string;
  url: string;
  quality?: string;
  headers?: Record<string, string>;
  type?: 'hls' | 'mp4' | 'dash' | 'iframe';
  format?: 'hls' | 'mp4' | 'm3u8' | 'iframe';
  provider: string;
  qualities?: { label: string; url: string; format?: string }[];
  subtitles?: StreamSubtitle[];
}

export interface MediaList {
  id: string;
  name: string;
  itemIds: string[];
  /** Full item snapshots — lists are independent from the watchlist. */
  items: MediaItem[];
  createdAt: number;
  isPublic?: boolean;
  isFrozen?: boolean;
  shareSlug?: string | null;
  authorProfileId?: string | null;
  authorName?: string | null;
  authorAvatar?: string | null;
  remixedFromListId?: string | null;
  remixedFromSlug?: string | null;
  remixedFromAuthorName?: string | null;
  remixedSourceSnapshot?: string[] | null;
  /** Exclusively populated for the creating author profile. */
  remixCount?: number;
  publishedAt?: number | null;
}

export interface PublicListResponse {
  id: string;
  name: string;
  shareSlug: string;
  isPublic: boolean;
  isFrozen: boolean;
  authorProfileId: string | null;
  authorName: string;
  authorAvatar: string;
  items: MediaItem[];
  itemCount: number;
  isOwnerAccount: boolean;
  isCreatingProfile: boolean;
  canRemix: boolean;
  viewerIsKids: boolean;
  createdAt: number;
}

export interface PublicAuthorListSummary {
  id: string;
  name: string;
  shareSlug: string;
  itemCount: number;
  previewPosters: string[];
  createdAt: number;
}

export interface PublicAuthorListsResponse {
  authorProfileId: string;
  authorName: string;
  authorAvatar: string;
  lists: PublicAuthorListSummary[];
}

export interface ApiError {
  error: string;
  code: string;
  status: number;
}

export interface SearchResponse {
  items: MediaItem[];
  provider: string;
  audience?: MaturityAudience;
  cached: boolean;
}

/** Payload of GET /api/taste — real TMDB posters for the onboarding mood step. */
export interface TasteResponse {
  items: MediaItem[];
  audience: MaturityAudience;
  count: number;
  cached: boolean;
}

export interface StreamsResponse {
  streams: StreamInfo[];
  provider: string;
}

export interface ProviderInfo {
  name: string;
  displayName: string;
  enabled: boolean;
}

export type LiveChannelCategory =
  | 'All channels'
  | '24/7'
  | 'Sports'
  | 'News'
  | 'Entertainment'
  | 'Kids'
  | 'Locals';

export interface LiveProgram {
  title: string;
  description?: string;
  start: number;
  end: number;
  progress?: number;
  minutesLeft?: number;
  episodeLabel?: string;
}

export interface LiveChannel {
  id: string;
  name: string;
  logo?: string;
  category: Exclude<LiveChannelCategory, 'All channels'>;
  audience: MaturityAudience;
  epgId?: string;
  groupTitle?: string;
  sourceLabels: string[];
  currentProgram?: LiveProgram | null;
  nextProgram?: LiveProgram | null;
}

export interface LiveCategoryCount {
  id: LiveChannelCategory;
  label: string;
  count: number;
}

export interface LiveChannelsResponse {
  channels: LiveChannel[];
  categories: LiveCategoryCount[];
  totalCount: number;
  audience: MaturityAudience;
  cached: boolean;
}

export interface LiveEpgResponse {
  channelId: string;
  date: string;
  current: LiveProgram | null;
  next: LiveProgram | null;
}

export interface SportsTeam {
  id: string;
  name: string;
  shortName: string;
  abbreviation: string;
  logo?: string;
  record?: string;
  score?: string;
  color?: string;
}

export interface SportsGame {
  id: string;
  leagueId: string;
  leagueName: string;
  leagueShort: string;
  status: 'live' | 'scheduled' | 'final';
  statusDetail: string;
  startTime: string;
  venue?: string;
  broadcast?: string;
  home: SportsTeam;
  away: SportsTeam;
  channelId?: string;
}

export interface SportsLeagueSummary {
  id: string;
  name: string;
  shortName: string;
  logo?: string;
  liveCount: number;
  totalCount: number;
}

export interface LiveSportsResponse {
  leagues: SportsLeagueSummary[];
  featured: SportsGame[];
  gamesByLeague: Record<string, SportsGame[]>;
  updatedAt: number;
}

