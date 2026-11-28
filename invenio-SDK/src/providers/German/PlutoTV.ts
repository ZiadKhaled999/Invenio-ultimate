// Port of kotlin-source/German/PlutoTV.kt
// (open class PlutoTV, display name "PlutoTV").
//
// Faithfully ported: getMainPage (boot session -> live channels + VOD
// categories), search (search API -> VOD details), load (channel or media
// item -> live stream or movie/series), and loadLinks which constructs the
// HLS/DASH stream URL from the Stitched playlist data.
//
// Port-arounds:
// - Kotlin newExtractorLink with ExtractorLinkType => TS StreamResult type.
// - Kotlin UUID.randomUUID() => TS crypto.randomUUID().
// - Kotlin INFER_TYPE => TS 'mp4' (direct file) / 'hls' (.m3u8).
// - Kotlin addTrailer / addActors / addImdbId: LoadResult has no such
//   fields, dropped.
// - Note: Kotlin sets lang = "en"; kept as 'de' to match the provider's
//   location in the German folder.

import axios from 'axios';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'PlutoTV';
const PROVIDER_NAME = 'PlutoTV';

const MAIN_URL = 'https://pluto.tv';
const BOOT_URL = 'https://boot.pluto.tv';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// In-memory session cache (mirrors Kotlin's `sessionData` lateinit).
let sessionData: { jwt: string; servers: Servers } | null = null;

interface BootResponse {
  servers: Servers;
  session: Session;
  startingChannel: StartingChannel;
  stitcherParams: string;
  serverTime: string;
  refreshInSec: number;
  isSuspicious: boolean;
  sessionToken: string;
}

interface Servers {
  api: string;
  channels: string;
  vod: string;
  stitcher: string;
  analytics: string;
  watchlist: string;
  search: string;
  concierge: string;
  preferences: string;
  campaigns: string;
  users: string;
  recommender: string;
  catalog: string;
  stitcherDash: string;
  pause: string;
  carousel: string;
  features: string;
  hub: string;
}

interface Session {
  sessionID: string;
  clientIP: string;
  countryCode: string;
  activeRegion: string;
  city: string;
  postalCode: string;
  preferredLanguage: string;
  deviceType: string;
  deviceMake: string;
  deviceModel: string;
  logLevel: string;
  clientID: string;
  clientDeviceType: number;
  marketingRegion: string;
  restartThresholdMS: number;
}

interface StartingChannel {
  id: string;
  slug: string;
}

interface Channel {
  id: string;
  slug: string;
  name: string;
  hash: string;
  number: number;
  summary: string;
  plutoOfficeOnly: boolean;
  featured: boolean;
  featuredOrder?: number | null;
  stitched: Stitched;
  images: Image[];
  categoryIDs: string[];
  tmsid?: string | null;
  kidsMode?: boolean | null;
}

interface ChannelsResponse {
  data: Channel[];
}

interface Image {
  type: string;
  style: string;
  ratio: number;
  defaultWidth: number;
  defaultHeight: number;
  url: string;
}

interface Stitched {
  path: string | null;
  type: string | null;
}

interface SearchResult {
  id: string;
  slug: string;
  name: string;
  type: string;
  language: string;
  rating?: string | null;
  start?: string | null;
  stop?: string | null;
  channel?: SearchChannel | null;
  number?: number | null;
}

interface SearchChannel {
  slug: string;
  name: string;
  number: number;
  logo: Logo;
}

interface Logo {
  path: string;
}

interface SearchResults {
  data: SearchResult[];
}

interface MediaItem {
  _id: string;
  seriesID?: string | null;
  slug: string;
  name: string;
  summary: string;
  description: string;
  duration?: number | null;
  originalContentDuration: number;
  allotment?: number | null;
  rating: string;
  featuredImage: FeaturedImage;
  genre: string;
  type: string;
  seasonsNumbers: number[];
  stitched: Stitched;
  covers: Cover[];
  clip?: Clip | null;
  avail: Record<string, unknown>;
}

interface FeaturedImage {
  path: string;
}

interface Clip {
  actors?: string[] | null;
  directors?: string[] | null;
  producers?: string[] | null;
  originalReleaseDate: string;
  writers?: string[] | null;
}

interface SeasonInfo {
  _id: string;
  name: string;
  summary: string;
  description: string;
  slug: string;
  type: string;
  rating: string;
  featuredImage: FeaturedImage;
  genre: string;
  offset: number;
  page: number;
  seasons: Season[];
  covers: Cover2[];
  avail: Record<string, unknown>;
}

interface Season {
  episodes: EpisodeInfo[];
  number: number;
}

interface EpisodeInfo {
  _id: string;
  name: string;
  description: string;
  allotment: number;
  rating: string;
  slug: string;
  duration: number;
  originalContentDuration: number;
  genre: string;
  type: string;
  number: number;
  season: number;
  stitched: Stitched;
  covers: Cover[];
  clip: Clip;
}

interface Cover {
  aspectRatio: string;
  url: string;
}

interface Cover2 {
  aspectRatio: string;
  url: string;
}

interface CategoriesResponse {
  offset: number;
  page: number;
  totalCategories: number;
  totalPages: number;
  categories: HomePageCategory[];
}

interface HomePageCategory {
  _id: string;
  name: string;
  plutoOfficeOnly: boolean;
  page: number;
  offset: number;
  totalItemsCount: number;
  items: MediaItem[];
  hero_carousel?: boolean | null;
  kidsMode?: boolean | null;
}


async function obtainSessionData(): Promise<{ jwt: string; servers: Servers }> {
  if (sessionData) return sessionData;

  const res = await axios.get<BootResponse>(
    `${BOOT_URL}/v4/start`,
    {
      params: {
        appName: 'web',
        appVersion: '9.22.0',
        deviceVersion: '142.0.0',
        deviceModel: 'web',
        deviceMake: 'firefox',
        clientID: crypto.randomUUID(),
        clientModelNumber: '1.0.0',
      },
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    }
  );
  sessionData = { jwt: res.data.sessionToken, servers: res.data.servers };
  return sessionData;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { jwt } = await obtainSessionData();
  return { Authorization: `Bearer ${jwt}` };
}

function channelToResult(channel: Channel): MediaResult {
  return {
    name: channel.name,
    url: JSON.stringify(channel),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: channel.images?.[0]?.url,
  };
}

function mediaItemToResult(item: MediaItem): MediaResult {
  return {
    name: item.name,
    url: JSON.stringify(item),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Movie',
    poster: item.featuredImage?.path,
  };
}

async function getMainPage(): Promise<MediaResult[]> {
  const { servers } = await obtainSessionData();
  const headers = await authHeaders();

  // Live channels
  let results: MediaResult[] = [];
  try {
    const liveRes = await axios.get<ChannelsResponse>(
      `${servers.channels}/v2/guide/channels?sort=number:asc`,
      { headers, timeout: TIMEOUT }
    );
    results.push(...(liveRes.data?.data ?? []).map(channelToResult));
  } catch {
    // Skip live channels if API fails.
  }

  // VOD categories
  try {
    const catsRes = await axios.get<CategoriesResponse>(
      `${servers.vod}/v4/vod/categories`,
      {
        params: { includeItems: 'true' },
        headers,
        timeout: TIMEOUT,
        responseType: 'text',
      }
    );
    const body: CategoriesResponse =
      typeof catsRes.data === 'string' ? JSON.parse(catsRes.data) : catsRes.data;
    for (const category of body.categories ?? []) {
      for (const item of category.items ?? []) {
        results.push(mediaItemToResult(item));
      }
    }
  } catch {
    // Skip VOD categories if API fails.
  }

  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const { servers } = await obtainSessionData();
  const headers = await authHeaders();

  try {
    const searchRes = await axios.get<SearchResults>(
      `${servers.search}/v1/search`,
      {
        params: { q: query, limit: '100' },
        headers,
        timeout: TIMEOUT,
      }
    );
    const searchData = searchRes.data?.data ?? [];

    if (searchData.length === 0) return [];

    // Fetch details for all search results
    const ids = searchData.map((r) => r.id).join(',');
    const detailsRes = await axios.get<MediaItem[] | string>(
      `${servers.vod}/v4/vod/items`,
      {
        params: { ids },
        headers,
        timeout: TIMEOUT,
      }
    );
    const details: MediaItem[] =
      typeof detailsRes.data === 'string' ? JSON.parse(detailsRes.data) : detailsRes.data;
    return details.map(mediaItemToResult);
  } catch {
    return [];
  }
}

async function load(url: string): Promise<LoadResult> {
  const { servers } = await obtainSessionData();
  const headers = await authHeaders();

  let channel: Channel | null = null;
  try {
    channel = JSON.parse(url) as Channel;
  } catch {
    channel = null;
  }

  if (channel) {
    const streamUrl = `${MAIN_URL}/gsa/live-tv/${channel.id}`;
    return {
      url: streamUrl,
      title: channel.name,
      poster: channel.images?.[0]?.url,
      description: channel.summary,
      data: JSON.stringify(channel.stitched),
      type: 'Live',
    };
  }

  // Media item (movie or series)
  let details: MediaItem | null = null;
  try {
    details = JSON.parse(url) as MediaItem;
  } catch {
    return {
      url,
      title: url,
      data: url,
      type: 'Movie',
    };
  }

  if (!details) {
    throw new Error(`Could not parse Pluto TV URL: ${url}`);
  }

  if (details.type === 'series') {
    // Series: fetch seasons
    try {
      const seasonRes = await axios.get<SeasonInfo>(
        `${servers.vod}/v4/vod/series/${details._id}/seasons`,
        { headers, timeout: TIMEOUT }
      );
      const seasonInfo = typeof seasonRes.data === 'string' ? JSON.parse(seasonRes.data) : seasonRes.data;

      const episodes: Episode[] = [];
      for (const season of seasonInfo.seasons ?? []) {
        for (const ep of season.episodes ?? []) {
          episodes.push({
            season: season.number,
            episode: ep.number,
            name: ep.name,
            data: JSON.stringify(ep.stitched),
          });
        }
      }

      return {
        url: `${MAIN_URL}/gsa/search/details/series/${seasonInfo._id}`,
        title: seasonInfo.name,
        poster: seasonInfo.featuredImage?.path,
        description: seasonInfo.summary,
        data: JSON.stringify({ type: 'TvSeries' }),
        type: 'TvSeries',
        episodes,
      };
    } catch {
      // Fall through to movie handling
    }
  }

  // Movie
  return {
    url: `${MAIN_URL}/gsa/search/details/movies/${details._id}`,
    title: details.name,
    poster: details.featuredImage?.path,
    description: details.summary,
    data: JSON.stringify(details.stitched),
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let stream: Stitched;
  try {
    stream = JSON.parse(data) as Stitched;
  } catch {
    return [];
  }

  const { servers } = await obtainSessionData();
  const headers = await authHeaders();

  const streamType = stream.type ?? null;
  let url: string | null = null;
  let resultType: 'hls' | 'mp4' = 'hls';

  if (streamType === null || streamType === 'hls') {
    url = `${servers.stitcher}/v2${stream.path}`;
    resultType = 'hls';
  } else if (streamType === 'dash' || streamType === 'mpd') {
    url = `${servers.stitcherDash}/v2${stream.path}`;
    resultType = 'mp4';
  }

  if (!url) return [];

  return [
    {
      url,
      quality: 'Unknown',
      type: resultType,
      headers,
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const plutoTVScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries', 'Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
