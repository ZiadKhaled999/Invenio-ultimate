// Port of kotlin-source/German/ARD.kt
// (class ARD, display name "ARD").
//
// Faithfully ported: getMainPage (every mainPageOf category is fetched in
// parallel and flattened — the TS getMainPage signature cannot pass a
// MainPageRequest, so the per-category selection of the Kotlin app is
// lost), search (shows + vods), load (series grouping / episode item /
// live stream), and loadLinks (embedded streams + subtitles, live HLS,
// or ItemInfo -> episode info fetch).
//
// Port-arounds:
// - Calendar/SimpleDateFormat program-information parsing: replaced with
//   Date-based comparisons on the ISO-ish broadcast timestamps.
// - addTrailer(): LoadResult has no trailer field; dropped.
// - tags/runTime/duration/contentRating/comingSoon: LoadResult has no
//   such fields; dropped (only title/description/poster/year are mapped).
// - The Kotlin never calls loadExtractor — all links are direct
//   .m3u8/.mp4 URLs — so extractStream is intentionally not used here.

import axios from 'axios';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
  Subtitle,
} from '../../types/index.js';

const PROVIDER_ID = 'ARD';
const PROVIDER_NAME = 'ARD';

const MAIN_URL = 'https://api.ardmediathek.de';
const PROGRAM_API_URL = 'https://programm-api.ard.de';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';

const REQUEST_TIMEOUT_MS = 10000;

const PAGE_SIZE = 30;
const IMAGE_QUALITY = 1080;
const THUMBNAIL_QUALITY = 480;
const MAX_PAGE_SIZE = 200;
const MAX_SERIES_EPISODE_COUNT = 500;

// mainPageOf categories from the Kotlin source.
const MAIN_PAGE_CATEGORIES = [
  'home',
  'editorial/filme',
  'editorial/serien',
  'editorial/dokus',
  'editorial/geschichte',
  'editorial/investigativ',
];

// Extra live channels appended to the "Jetzt Live" list (ZDF family),
// hardcoded in the Kotlin source.
const EXTRA_LIVE_LINKS: LiveStream[] = [
  {
    name: 'ZDF',
    url: 'http://zdf-hls-15.akamaized.net/hls/live/2016498/de/high/master.m3u8',
    thumbUrl: 'https://www.zdf.de/assets/2400-zdf-100~768x432',
  },
  {
    name: 'ZDF neo',
    url: 'http://zdf-hls-16.akamaized.net/hls/live/2016499/de/high/master.m3u8',
    thumbUrl: 'https://www.zdf.de/assets/2400-zdfneo-100~768x432',
  },
  {
    name: 'ZDF info',
    url: 'http://zdf-hls-17.akamaized.net/hls/live/2016500/de/high/master.m3u8',
    thumbUrl: 'https://www.zdf.de/assets/2400-zdfinfo-100~768x432',
  },
];

// ---------------------------------------------------------------------------
// Backend JSON shapes (field names exactly those touched by the Kotlin
// provider; @JsonProperty names are primary, @JsonAlias handled in code).
// ---------------------------------------------------------------------------

interface ItemInfo {
  id: string;
  type: string;
}

interface LiveStream {
  name: string;
  url: string;
  thumbUrl: string;
}

interface Image {
  src?: string | null;
  title?: string | null;
}

interface Link {
  id?: string | null;
  title?: string | null;
  type?: string | null;
}

interface Teaser {
  availableTo?: string | null;
  broadcastedOn?: string | null;
  broadcastEnd?: string | null;
  duration?: number | null;
  id: string;
  images?: Record<string, Image>;
  title?: string | null;
  show?: unknown;
  links?: { target?: Link | null } | null;
  coreAssetType?: string | null;
  synopsis?: string | null;
  maturityContentRating?: string | null;
  publicationService?: { name?: string | null; publisherType?: string | null } | null;
}

interface SearchResponse {
  id: string;
  teasers: Teaser[];
  title: string;
  type: string;
}

interface HomePageDetailsResponse {
  widgets: Widget[];
}

interface Widget {
  availableTo?: string | null;
  blockedByFsk?: boolean | null;
  broadcastedOn?: string | null;
  embeddable?: boolean | null;
  geoblocked?: boolean | null;
  id: string;
  image?: Image | null;
  maturityContentRating?: string | null;
  mediaCollection?: MediaCollection | null;
  show?: unknown;
  synopsis?: string | null;
  title: string;
  type: string;
  compilationType?: string | null;
  size?: string | null;
  seasonNumber?: string | null;
  publicationService?: { name?: string | null; publisherType?: string | null } | null;
  teasers?: Teaser[];
  pagination?: Pagination | null;
}

interface Pagination {
  pageNumber: number;
  pageSize: number;
  totalElements: number;
}

interface MediaCollection {
  embedded: Embedded;
  href: string;
}

interface Embedded {
  id?: string | null;
  isGeoBlocked?: boolean;
  meta?: Meta | null;
  _mediaArray?: MediaStreamArray[];
  streams?: Stream[];
  subtitles?: SubtitleInfo[];
}

interface MediaStreamArray {
  _mediaStreamArray?: MediaStream[];
}

interface MediaStream {
  _quality?: string | null;
  _stream?: string;
}

interface Meta {
  availableToDateTime?: string | null;
  broadcastedOnDateTime?: string | null;
  clipSourceName?: string | null;
  durationSeconds?: number | null;
  seriesTitle?: string | null;
  synopsis?: string | null;
  title?: string | null;
}

interface Stream {
  kind?: string | null;
  kindName?: string | null;
  media?: Medum[];
  videoLanguageCode?: string | null;
}

interface Medum {
  aspectRatio?: string | null;
  audios?: unknown[];
  forcedLabel?: string | null;
  isAdaptiveQualitySelectable?: boolean;
  isHighDynamicRange?: boolean;
  maxHResolutionPx?: number | null;
  maxVResolutionPx?: number | null;
  mimeType?: string | null;
  url: string;
  videoCodec?: string | null;
}

interface SubtitleInfo {
  kind?: string | null;
  languageCode?: string | null;
  sources?: SubtitleSource[];
}

interface SubtitleSource {
  kind?: string | null;
  url?: string | null;
}

interface DetailsResponse {
  fskRating?: string | null;
  id?: string | null;
  title: string;
  widgets: Widget[];
  coreAssetType?: string | null;
}

interface GroupingResponse {
  id?: string | null;
  title: string;
  synopsis?: string | null;
  heroImage?: Image | null;
  image?: Image | null;
  widgets: Widget[];
  coreAssetType?: string | null;
  trailer?: { links?: { target?: Link | null } | null } | null;
  publicationService?: { name?: string | null; publisherType?: string | null } | null;
}

interface ProgramResponse {
  channels: ProgramChannel[];
}

interface ProgramChannel {
  id: string;
  crid: string;
  timeSlots: Teaser[][];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Mirrors Kotlin's getImageUrl(): swap the {width} placeholder. */
function getImageUrl(url: string | null | undefined, highQuality: boolean): string | undefined {
  if (!url) return undefined;
  const quality = highQuality ? IMAGE_QUALITY : THUMBNAIL_QUALITY;
  return url.replace('{width}', String(quality));
}

function firstImageSrc(images: Record<string, Image> | undefined): string | undefined {
  const first = Object.values(images ?? {})[0];
  return first?.src ?? undefined;
}

function parseDateString(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function todayDateString(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function streamTypeForUrl(url: string): 'hls' | 'mp4' {
  return url.includes('.m3u8') ? 'hls' : 'mp4';
}

/** Mirrors Kotlin's `broadcastedOn?.take(4)?.toIntOrNull()`. */
function yearOf(value: string | null | undefined): number | undefined {
  const raw = value?.slice(0, 4) ?? '';
  const year = Number(raw);
  return raw.length === 4 && !Number.isNaN(year) ? year : undefined;
}

// ---------------------------------------------------------------------------
// getMainPage / search
// ---------------------------------------------------------------------------

/** Port of Teaser.getID(). */
function getTeaserId(teaser: Teaser): string {
  return teaser.links?.target?.id ?? teaser.id;
}

function getType(coreAssetType: string | null | undefined): 'Movie' | 'TvSeries' | 'Live' {
  if (coreAssetType?.endsWith('LIVESTREAM') === true) return 'Live';
  if (coreAssetType?.endsWith('SERIES') === true || coreAssetType === 'SINGLE') return 'TvSeries';
  return 'Movie';
}

function teaserToSearchResponse(teaser: Teaser): MediaResult | null {
  // results without coreAssetType are no media items, but rather info pages
  if (teaser.coreAssetType == null) return null;
  // external target links are not supported, e.g. from ZDF
  if (teaser.links?.target?.type?.endsWith('external') === true) return null;
  const type = getType(teaser.coreAssetType);
  const name = teaser.title;
  if (!name) return null;
  return {
    name,
    url: JSON.stringify({ id: getTeaserId(teaser), type }),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type,
    poster: getImageUrl(firstImageSrc(teaser.images), false),
    year: yearOf(teaser.broadcastedOn),
  };
}

function liveStreamToSearchResponse(stream: LiveStream): MediaResult {
  return {
    name: stream.name,
    url: JSON.stringify(stream),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster: stream.thumbUrl,
  };
}

/** Port of fetchProgramInformation(): currently-running program per channel. */
async function fetchProgramInformation(): Promise<Map<string, Teaser>> {
  const program = new Map<string, Teaser>();
  try {
    const res = await axios.get<ProgramResponse>(
      `${PROGRAM_API_URL}/program/api/program?day=${todayDateString()}`,
      { headers: { 'User-Agent': UA }, timeout: REQUEST_TIMEOUT_MS }
    );
    const now = new Date();
    for (const channel of res.data?.channels ?? []) {
      const teaser = (channel.timeSlots ?? []).flat().find((t) => {
        const start = parseDateString(t.broadcastedOn?.slice(0, 19) ?? null);
        const end = parseDateString(t.broadcastEnd?.slice(0, 19) ?? null);
        if (!start || !end) return false;
        return start < now && now < end;
      });
      if (teaser) program.set(channel.crid, teaser);
    }
  } catch {
    // Program information is best-effort; the live list still renders.
  }
  return program;
}

async function getMainPage(): Promise<MediaResult[]> {
  const results = await Promise.all(
    MAIN_PAGE_CATEGORIES.map(async (category) => {
      const res = await axios.get<HomePageDetailsResponse>(`${MAIN_URL}/page-gateway/pages/ard/${category}`, {
        headers: { 'User-Agent': UA },
        timeout: REQUEST_TIMEOUT_MS,
      });
      const widgets = res.data?.widgets ?? [];
      if (category === 'home') {
        // "Jetzt Live" list: live teasers plus the hardcoded ZDF channels.
        const liveTeasers = widgets
          .filter((w) => w.title.toLowerCase().includes('tv-programm'))
          .flatMap((w) => w.teasers ?? []);
        let liveList: MediaResult[];
        try {
          const programInfo = await fetchProgramInformation();
          liveList = liveTeasers
            .map((channel) => {
              const info = programInfo.get(getTeaserId(channel));
              if (info) {
                const merged: Teaser = { ...channel, title: `${info.title} (${channel.title})` };
                return teaserToSearchResponse(merged);
              }
              return teaserToSearchResponse(channel);
            })
            .filter((item): item is MediaResult => item !== null);
        } catch {
          liveList = liveTeasers
            .map((item) => teaserToSearchResponse(item))
            .filter((item): item is MediaResult => item !== null);
        }
        return [...liveList, ...EXTRA_LIVE_LINKS.map(liveStreamToSearchResponse)];
      }
      return widgets
        .filter((w) => w.title.toLowerCase().includes('tv-programm') === false)
        .flatMap((w) => w.teasers ?? [])
        .map((item) => teaserToSearchResponse(item))
        .filter((item): item is MediaResult => item !== null);
    })
  );
  return results.flat();
}

async function search(query: string): Promise<MediaResult[]> {
  const [shows, vods] = await Promise.all(
    ['shows', 'vods'].map(async (type) => {
      const res = await axios.get<SearchResponse>(`${MAIN_URL}/search-system/search/${type}/ard`, {
        params: {
          query,
          pageSize: PAGE_SIZE,
          platform: 'MEDIA_THEK',
          sortingCriteria: 'SCORE_DESC',
        },
        headers: { 'User-Agent': UA },
        timeout: REQUEST_TIMEOUT_MS,
      });
      return (res.data?.teasers ?? [])
        .map((item) => teaserToSearchResponse(item))
        .filter((item): item is MediaResult => item !== null);
    })
  );
  return [...shows, ...vods];
}

// ---------------------------------------------------------------------------
// load
// ---------------------------------------------------------------------------

function teaserToEpisode(
  teaser: Teaser,
  season: Widget,
  index: number,
  type: 'Movie' | 'TvSeries' | 'Live'
): Episode {
  return {
    season: Number(season.seasonNumber) || 0,
    episode: index,
    name: teaser.title ?? undefined,
    data: JSON.stringify({ id: getTeaserId(teaser), type }),
    url: getImageUrl(firstImageSrc(teaser.images), false) ?? '',
  };
}

async function getEpisodesFromSeason(
  season: Widget,
  type: 'Movie' | 'TvSeries' | 'Live'
): Promise<Episode[]> {
  const teasers = season.teasers ?? [];
  if (season.pagination == null || teasers.length === season.pagination.totalElements) {
    return teasers.map((teaser, index) => teaserToEpisode(teaser, season, index + 1, type));
  }

  // Already fetched episodes need to be re-fetched with the larger page
  // size used by the embedded widget endpoint.
  const collected: Teaser[] = [];
  const target = Math.min(season.pagination.totalElements, MAX_SERIES_EPISODE_COUNT);
  let pageNumber = 0;
  while (collected.length < target) {
    try {
      const res = await axios.get<Widget>(`${MAIN_URL}/page-gateway/widgets/ard/asset/${season.id}`, {
        params: { pageNumber, pageSize: MAX_PAGE_SIZE, embedded: 'true' },
        headers: { 'User-Agent': UA },
        timeout: REQUEST_TIMEOUT_MS,
      });
      collected.push(...(res.data?.teasers ?? []));
    } catch {
      // stop fetching episode info on errors to avoid infinite loading times
      break;
    }
    pageNumber += 1;
  }
  const list = collected.length > 0 ? collected : teasers;
  return list.map((teaser, index) => teaserToEpisode(teaser, season, index + 1, type));
}

async function loadSeries(url: string, seriesId: string): Promise<LoadResult> {
  const res = await axios.get<GroupingResponse>(`${MAIN_URL}/page-gateway/pages/ard/grouping/${seriesId}`, {
    params: { seasoned: 'true', embedded: 'true' },
    headers: { 'User-Agent': UA },
    timeout: REQUEST_TIMEOUT_MS,
  });
  const data = res.data;
  const type = getType(data.coreAssetType);
  const episodes = (
    await Promise.all(
      (data.widgets ?? [])
        .filter((w) => w.compilationType?.startsWith('itemsOf') === true)
        .map((season) => getEpisodesFromSeason(season, type))
    )
  ).flat();

  const result: LoadResult = {
    url,
    title: data.title,
    data: JSON.stringify({ id: seriesId, type }),
    type: 'TvSeries',
    episodes,
  };
  const poster = getImageUrl(data.heroImage?.src ?? data.image?.src, true);
  if (poster) result.poster = poster;
  if (data.synopsis) result.description = data.synopsis;
  return result;
}

async function fetchEpisodeInfo(episodeId: string): Promise<DetailsResponse> {
  const res = await axios.get<DetailsResponse>(`${MAIN_URL}/page-gateway/pages/ard/item/${episodeId}`, {
    params: { embedded: 'true', mcV6: 'true' },
    headers: { 'User-Agent': UA },
    timeout: REQUEST_TIMEOUT_MS,
  });
  return res.data;
}

function findPlayerInfo(widgets: Widget[] | undefined): Widget | undefined {
  return (widgets ?? []).find((w) => w.type.startsWith('player'));
}

async function loadEpisode(url: string, episodeId: string): Promise<LoadResult> {
  const response = await fetchEpisodeInfo(episodeId);
  const streamInfo = findPlayerInfo(response.widgets);
  const embedded = streamInfo?.mediaCollection?.embedded;
  const type = getType(response.coreAssetType);

  const result: LoadResult = {
    url,
    title: response.title,
    data: JSON.stringify(embedded ?? { id: episodeId, type }),
    type,
  };
  const poster = getImageUrl(streamInfo?.image?.src, true);
  if (poster) result.poster = poster;
  if (streamInfo?.synopsis) result.description = streamInfo.synopsis;
  if (type === 'Live') {
    result.type = 'Live';
  }
  return result;
}

async function load(url: string): Promise<LoadResult> {
  const liveStream = tryParseJson<LiveStream>(url);
  if (liveStream != null && liveStream.url) {
    return {
      url: liveStream.url,
      title: liveStream.name,
      data: JSON.stringify(liveStream),
      type: 'Live',
      poster: liveStream.thumbUrl,
    };
  }

  const itemInfo = tryParseJson<ItemInfo>(url);
  if (itemInfo == null || !itemInfo.id) {
    throw new Error(`Invalid ${PROVIDER_NAME} url: ${url}`);
  }

  if (itemInfo.type === 'TvSeries') {
    return loadSeries(url, itemInfo.id);
  }
  return loadEpisode(url, itemInfo.id);
}

// ---------------------------------------------------------------------------
// loadLinks
// ---------------------------------------------------------------------------

function tryParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function embeddedToStreams(embedded: Embedded): StreamResult[] {
  const streams: StreamResult[] = [];
  for (const stream of embedded.streams ?? []) {
    for (const media of stream.media ?? []) {
      if (!media?.url) continue;
      streams.push({
        url: media.url,
        quality: media.maxVResolutionPx != null ? `${media.maxVResolutionPx}p` : 'Unknown',
        type: streamTypeForUrl(media.url),
        headers: { Referer: `${MAIN_URL}/`, 'User-Agent': UA },
        subtitles: [],
        provider: PROVIDER_ID,
      });
    }
  }
  return streams;
}

function embeddedToSubtitles(embedded: Embedded): Subtitle[] {
  const subtitles: Subtitle[] = [];
  for (const subtitle of embedded.subtitles ?? []) {
    for (const source of subtitle.sources ?? []) {
      const url = source?.url;
      if (!url) continue;
      subtitles.push({
        url,
        lang: subtitle.languageCode ?? '',
        label: subtitle.languageCode ?? '',
        source: PROVIDER_NAME,
      });
    }
  }
  return subtitles;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  // JSON data can either be of type Embedded, LiveStream or ItemInfo.
  const liveStream = tryParseJson<LiveStream>(data);
  if (liveStream != null && liveStream.url) {
    return [
      {
        url: liveStream.url,
        quality: '1080p',
        type: streamTypeForUrl(liveStream.url),
        headers: { Referer: `${MAIN_URL}/`, 'User-Agent': UA },
        subtitles: [],
        provider: PROVIDER_ID,
      },
    ];
  }

  let embedded = tryParseJson<Embedded>(data);
  if (embedded == null || embedded.meta == null) {
    const itemInfo = tryParseJson<ItemInfo>(data);
    if (itemInfo == null || !itemInfo.id) return [];
    const episodeInfo = await fetchEpisodeInfo(itemInfo.id);
    embedded = findPlayerInfo(episodeInfo.widgets)?.mediaCollection?.embedded ?? null;
  }

  if (embedded == null) return [];

  const subtitles = embeddedToSubtitles(embedded);
  const streams = embeddedToStreams(embedded).map((stream) => ({
    ...stream,
    subtitles,
  }));
  return streams;
}

export const ardScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries', 'Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
