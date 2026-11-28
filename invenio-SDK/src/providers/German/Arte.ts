// Port of kotlin-source/German/Arte.kt
// (open class Arte, display name "Arte").
//
// Faithfully ported: getMainPage (page-gateway zone API with collection
// pagination), search (SEARCH page API), load (series via collections API +
// episode pagination; movie via player config API), and loadLinks which
// emits each stream URL as a StreamResult.
//
// Port-arounds:
// - Kotlin newExtractorLink with quality from stream.mainQuality.label => TS
//   StreamResult with quality parsed from the label digits.
// - Kotlin runCatching / parsedSafe => TS try/catch + null guards.
// - addScore / Score from load(): LoadResult has no score field, dropped.
// - Duration / runTime: LoadResult has no such field, dropped.

import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';

const PROVIDER_ID = 'Arte';
const PROVIDER_NAME = 'Arte';

const MAIN_URL = 'https://www.arte.tv';
const API_BASE_URL = 'https://api.arte.tv';
const CLIENT = 'web';
const LANG = 'de';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf categories from the Kotlin source.
const MAIN_PAGE_CATEGORIES = [
  'AVN',
  'CIN',
  'SER',
  'HIS',
  'SCI',
  'CPO',
  'DEC',
  'ACT',
];

interface Quality {
  code: string;
  label: string;
}

interface Stream {
  url: string;
  versions: unknown[];
  mainQuality: Quality;
  slot: number;
  protocol: string;
}

interface Attributes {
  provider: string;
  metadata: {
    providerId: string;
    language: string;
    title: string;
    subtitle?: string | null;
    description: string;
    images: Image[];
    link: { url: string; deeplink: string };
    config: { url: string; replay?: string | null; playlist: string };
    duration: { seconds: number };
    episodic: boolean;
  };
  live: boolean;
  rights?: { begin: string; end: string } | null;
  streams: Stream[];
}

interface PlayerData {
  id: string;
  type: string;
  attributes: Attributes;
}

interface PlayerConfigResponse {
  data: PlayerData;
}

interface Image {
  url: string;
  caption?: string | null;
}

interface Kind {
  code: string;
  isCollection: boolean;
  label?: string | null;
}

interface Availability {
  end: string;
  start: string;
  type: string;
  upcomingDate: string;
  hasVideoStreams: boolean;
  remainingDays?: number | null;
}

interface Genre {
  id: number;
  deeplink: string;
  label: string;
  genreName: string;
  itemLabel: string;
  url: string;
}

interface ResultItem {
  deeplink?: string | null;
  id: string;
  kind: Kind;
  mainImage?: Image | null;
  shortDescription?: string | null;
  subtitle?: string | null;
  title: string;
  trackingPixel: string;
  type: string;
  availability?: Availability | null;
  duration: number;
  genre?: Genre | null;
  programId?: string | null;
  teaserText?: string | null;
  url: string;
}

interface ZoneContent {
  data: ResultItem[];
  pagination?: Pagination | null;
}

interface Pagination {
  page: number;
  pages: number;
}

interface DisplayOptions {
  template: string;
}

interface Zone {
  id: string;
  title: string;
  slug?: string | null;
  content?: ZoneContent | null;
  displayOptions?: DisplayOptions | null;
}

interface ZoneInfoResponse {
  zones: Zone[];
}

interface MediaListResponse {
  zones: Zone[];
}

interface ProgramMetadata {
  title: string;
  description: string;
  publish?: { online?: string | null };
  og: { image: Image };
}

interface ProgramInfo {
  code: string;
  language: string;
  support: string;
  type: string;
  level: number;
  url: string;
  deeplink: string;
  slug: string;
  metadata: ProgramMetadata;
  zones: Zone[];
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function extractProgramId(url: string): string | null {
  const match = /^\/videos\/(.+?)\//.exec(url);
  if (match) return match[1];
  // Fallback: try the last path segment
  const match2 = /^\/videos\/(.+?)(\/)?$/.exec(url);
  return match2 ? match2[1] : null;
}

function isSeries(programId: string): boolean {
  return programId.startsWith('RC');
}

function qualityFromLabel(label: string | undefined): string {
  if (!label) return 'Unknown';
  const num = label.match(/\d+/);
  return num ? `${num[0]}p` : 'Unknown';
}

function resultItemToSearchResponse(item: ResultItem): MediaResult | null {
  if (item.kind?.code === 'TOPIC') return null;
  const type = item.kind?.code === 'SHOW' ? 'TvSeries' : 'Movie';
  const name = item.title;
  if (!name || !item.url) return null;
  return {
    name,
    url: resolveUrl(item.url, `${MAIN_URL}/`),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type,
    poster: item.mainImage?.url?.replace('__SIZE__', '380x214'),
    year: item.availability?.start?.slice(0, 4)
      ? parseInt(item.availability.start.slice(0, 4), 10)
      : undefined,
  };
}

async function fetchZoneInfo(zoneId: string): Promise<ZoneInfoResponse | null> {
  try {
    const res = await axios.get<ZoneInfoResponse | string>(
      `${API_BASE_URL}/api/emac/v4/${LANG}/${CLIENT}/pages/${zoneId}`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
    );
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  } catch {
    return null;
  }
}

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const categoryId of MAIN_PAGE_CATEGORIES) {
    try {
      const info = await fetchZoneInfo(categoryId);
      const zones = info?.zones ?? [];
      for (const zone of zones) {
        const data = zone.content?.data ?? [];
        const filtered = data.filter((item) => item.kind?.code !== 'TOPIC');
        for (const item of filtered) {
          const result = resultItemToSearchResponse(item);
          if (result) results.push(result);
        }
      }
    } catch {
      // Skip categories that fail.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  try {
    const res = await axios.get<MediaListResponse | string>(
      `${API_BASE_URL}/api/emac/v4/${LANG}/${CLIENT}/pages/SEARCH/`,
      {
        params: { page: 1, query },
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT,
      }
    );
    const data: MediaListResponse =
      typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    const items = (data?.zones ?? []).flatMap((zone) => {
      const zdata = zone.content?.data ?? [];
      return zdata.filter((item) => item.kind?.code !== 'TOPIC');
    });
    return items
      .map(resultItemToSearchResponse)
      .filter((item): item is MediaResult => item !== null);
  } catch {
    return [];
  }
}

async function load(url: string): Promise<LoadResult> {
  const programId = extractProgramId(url);
  if (!programId) {
    throw new Error(`Could not extract program ID from URL: ${url}`);
  }

  if (isSeries(programId)) {
    const res = await axios.get<ProgramInfo | string>(
      `${API_BASE_URL}/api/emac/v4/${LANG}/${CLIENT}/collections/${programId}`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
    );
    const seriesInfo: ProgramInfo = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;

    const episodes: Episode[] = [];
    for (const zone of seriesInfo.zones) {
      if (zone.displayOptions?.template === 'single-collectionContent') continue;
      const seasonSlug = zone.slug ?? '';
      const seasonSuffix = substringAfterLast(seasonSlug, '-');
      const seasonNumber = seasonSuffix.match(/\d+/)?.[0]
        ? parseInt(seasonSuffix.match(/\d+/)?.[0] ?? '0', 10)
        : 0;

      const zoneData = zone.content?.data ?? [];
      for (const item of zoneData) {
        const numberMatch = item.title?.match(/\((\d+)\/\d+\)/)?.[1];
        const episodeNumber = numberMatch ? parseInt(numberMatch, 10) : episodes.length + 1;
        episodes.push({
          season: seasonNumber,
          episode: episodeNumber,
          name: [item.title, item.subtitle].filter(Boolean).join(' - ') || undefined,
          data: JSON.stringify({ url: item.url }),
          url: resolveUrl(item.url, `${MAIN_URL}/`),
        });
      }

      // Paginate through remaining pages
      const maxPage = zone.content?.pagination?.pages ?? 1;
      const currentPageStart = zone.content?.pagination?.page ?? 1;
      for (let pageNum = currentPageStart + 1; pageNum <= maxPage; pageNum++) {
        const zoneIdParts = zone.id.split('_');
        const paginationZoneId = zoneIdParts[0];
        let paginationUrl = `${API_BASE_URL}/api/emac/v4/${LANG}/${CLIENT}/zones/${paginationZoneId}/content?page=${pageNum}&collectionId=${programId}`;
        if (zoneIdParts.length === 3) {
          paginationUrl += `&subCollectionId=${zoneIdParts[2]}`;
        }
        try {
          const pageRes = await axios.get<ZoneContent | string>(paginationUrl, {
            headers: { 'User-Agent': UA },
            timeout: TIMEOUT,
          });
          const pageData: ZoneContent =
            typeof pageRes.data === 'string' ? JSON.parse(pageRes.data) : pageRes.data;
          for (const item of pageData?.data ?? []) {
            const numberMatch = item.title?.match(/\((\d+)\/\d+\)/)?.[1];
            const episodeNumber = numberMatch ? parseInt(numberMatch, 10) : episodes.length + 1;
            episodes.push({
              season: seasonNumber,
              episode: episodeNumber,
              name: [item.title, item.subtitle].filter(Boolean).join(' - ') || undefined,
              data: JSON.stringify({ url: item.url }),
              url: resolveUrl(item.url, `${MAIN_URL}/`),
            });
          }
        } catch {
          // Skip pagination failures.
        }
      }
    }

    return {
      url,
      title: seriesInfo.metadata.title,
      description: seriesInfo.metadata.description,
      poster: seriesInfo.metadata.og.image.url,
      year: seriesInfo.metadata.publish?.online?.slice(0, 4)
        ? parseInt(seriesInfo.metadata.publish?.online?.slice(0, 4) ?? '0', 10)
        : undefined,
      data: JSON.stringify({ programId, type: 'TvSeries' }),
      type: 'TvSeries',
      episodes,
    };
  } else {
    const res = await axios.get<PlayerConfigResponse | string>(
      `${API_BASE_URL}/api/player/v2/config/${LANG}/${programId}`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
    );
    const response: PlayerConfigResponse =
      typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    const attrs = response.data.attributes;
    const metadata = attrs.metadata;

    return {
      url,
      title: metadata.title,
      description: metadata.description,
      poster: metadata.images?.[0]?.url,
      year: attrs.rights?.begin?.slice(0, 4)
        ? parseInt(attrs.rights.begin.slice(0, 4), 10)
        : undefined,
      data: JSON.stringify({ programId, type: 'Movie' }),
      type: 'Movie',
    };
  }
}

// Helper: substringAfterLast equivalent
function substringAfterLast(str: string, delimiter: string): string {
  const idx = str.lastIndexOf(delimiter);
  return idx >= 0 ? str.slice(idx + 1) : str;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let parsed: { programId?: string; type?: string };
  try {
    parsed = JSON.parse(data);
  } catch {
    // Legacy: bare URL
    const programId = extractProgramId(data);
    if (!programId) return [];
    parsed = { programId, type: 'Movie' };
  }

  const programId = parsed.programId;
  if (!programId) return [];

  const res = await axios.get<PlayerConfigResponse | string>(
    `${API_BASE_URL}/api/player/v2/config/${LANG}/${programId}`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
  );
  const response: PlayerConfigResponse =
    typeof res.data === 'string' ? JSON.parse(res.data) : res.data;

  const streams: StreamResult[] = [];
  for (const stream of response.data.attributes.streams ?? []) {
    const url = stream.url;
    if (!url) continue;
    streams.push({
      url,
      quality: qualityFromLabel(stream.mainQuality?.label),
      type: url.includes('.m3u8') ? 'hls' : 'mp4',
      headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    });
  }
  return streams;
}

export const arteScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
