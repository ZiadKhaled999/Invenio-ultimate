// Ported from kotlin-source/English/InternetArchiveProvider.kt
// (class InternetArchiveProvider, display name "Internet Archive").
//
// Port notes:
// - The Kotlin provider uses only plain HTTP (app.get), JSON parsing and a
//   small Jsoup HTML cleanup, all of which are portable; the Jsoup usage in
//   cleanHtml() is ported with cheerio. No Android-only APIs are used.
// - For the single-file (movie/audio) case, Kotlin loadLinks() calls
//   loadExtractor("https://archive.org/details/$data"). That URL is not an
//   embed host supported by our extractors (see src/extractors/index.ts), so
//   instead of routing it through extractStream (which would throw
//   UnsupportedHostError) this port fetches
//   https://archive.org/metadata/<identifier> over plain HTTP and returns the
//   direct file URLs as mp4 StreamResults with Referer headers.
import axios from 'axios';
import * as cheerio from 'cheerio';
import type {
  Episode,
  LoadResult,
  MediaResult,
  ProviderScraper,
  StreamResult,
} from '../../types/index.js';

const MAIN_URL = 'https://archive.org';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const PROVIDER_ID = 'InternetArchiveProvider';
const PROVIDER_NAME = 'Internet Archive';
const TIMEOUT_MS = 10000;
const PLAYLIST_TYPE = 'video-playlist';

interface SearchDoc {
  identifier: string;
  mediatype?: string;
  title?: string;
}

interface AdvancedSearchResponse {
  response?: {
    docs?: SearchDoc[];
  };
}

interface RawMediaEntry {
  identifier: string;
  mediatype?: string;
  title?: string | string[];
  description?: string | string[];
  subject?: string | string[];
  creator?: string | string[];
  date?: string | string[];
}

interface RawMediaFile {
  name?: string;
  format?: string;
  title?: string;
  original?: string;
  length?: string | number;
  size?: string | number;
  height?: string | number;
}

interface MetadataResponse {
  metadata?: RawMediaEntry;
  files?: RawMediaFile[] | Record<string, RawMediaFile>;
  dir?: string;
  server?: string;
}

interface MediaEntry {
  identifier: string;
  mediatype: string;
  title?: string;
  description?: string;
  subject?: string[];
  creator?: string[];
  date?: string;
}

interface MediaFile {
  name: string;
  format: string;
  title?: string;
  original?: string;
  length?: string;
  size: number;
  height?: number;
  lengthInSeconds: number;
}

interface URLData {
  url: string;
  format: string;
  size: number;
  quality: number;
}

interface LoadData {
  urlData: URLData[];
  type: string;
}

function firstString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

function asArray(value: string | string[] | undefined | null): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  return Array.isArray(value) ? value : [value];
}

function toNumber(value: string | number | undefined | null): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : undefined;
}

function lengthToSeconds(time: string): number {
  const parts = time.split(':');
  if (parts.length === 2) {
    const minutes = parseFloat(parts[0]) || 0;
    const seconds = parseFloat(parts[1]) || 0;
    return minutes * 60 + seconds;
  }
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]) || 0;
    const minutes = parseFloat(parts[1]) || 0;
    const seconds = parseFloat(parts[2]) || 0;
    return hours * 3600 + minutes * 60 + seconds;
  }
  return 0;
}

function lengthInSeconds(length: string | undefined): number {
  if (!length) return 0;
  const direct = parseFloat(length);
  if (Number.isFinite(direct)) return direct;
  if (length.includes(':')) return lengthToSeconds(length);
  return 0;
}

function normalizeEntry(raw: RawMediaEntry): MediaEntry {
  return {
    identifier: raw.identifier,
    mediatype: raw.mediatype ?? '',
    title: firstString(raw.title),
    description: firstString(raw.description),
    subject: asArray(raw.subject),
    creator: asArray(raw.creator),
    date: firstString(raw.date),
  };
}

function normalizeFile(raw: RawMediaFile): MediaFile | null {
  if (!raw.name) return null;
  const length = raw.length !== undefined ? String(raw.length) : undefined;
  return {
    name: raw.name,
    format: raw.format ?? '',
    title: raw.title,
    original: raw.original,
    length,
    size: toNumber(raw.size) ?? 0,
    height: toNumber(raw.height),
    lengthInSeconds: lengthInSeconds(length),
  };
}

function isVideoFile(file: MediaFile): boolean {
  if (file.lengthInSeconds < 10.0) return false;
  const format = file.format;
  return (
    format.toLowerCase().includes('mpeg') ||
    format.startsWith('H.264') ||
    format.startsWith('Matroska') ||
    format.startsWith('DivX') ||
    format.startsWith('Ogg Video')
  );
}

interface SeasonEpisodePattern {
  regex: RegExp;
  /** 1-based group index of the season, or 0 when the pattern has no season. */
  season: number;
  /** 1-based group index of the episode. */
  episode: number;
}

const SEASON_EPISODE_PATTERNS: SeasonEpisodePattern[] = [
  { regex: /S(\d+)E(\d+)/i, season: 1, episode: 2 },
  { regex: /S(\d+)\s*E(\d+)/i, season: 1, episode: 2 },
  { regex: /Season\s*(\d+)\D*Episode\s*(\d+)/i, season: 1, episode: 2 },
  // "Episode 1 Season 1": groups are (episode, season).
  { regex: /Episode\s*(\d+)\D*Season\s*(\d+)/i, season: 2, episode: 1 },
  { regex: /Episode\s*(\d+)/i, season: 0, episode: 1 },
];

function extractEpisodeInfo(fileName: string): [number | null, number | null] {
  for (const { regex, season, episode } of SEASON_EPISODE_PATTERNS) {
    const match = regex.exec(fileName);
    if (match) {
      const seasonNum = season > 0 ? parseInt(match[season], 10) : NaN;
      const episodeNum = parseInt(match[episode], 10);
      return [
        Number.isNaN(seasonNum) ? null : seasonNum,
        Number.isNaN(episodeNum) ? null : episodeNum,
      ];
    }
  }
  return [null, null];
}

const KNOWN_QUALITIES = new Set([144, 240, 360, 480, 720, 1080, 1440, 2160]);

function extractQuality(height: number | undefined): number {
  if (height !== undefined && KNOWN_QUALITIES.has(height)) return height;
  return 0;
}

function qualityLabel(quality: number): string {
  return quality > 0 ? `${quality}p` : 'Unknown';
}

function getCleanedName(fileName: string): string {
  const base = fileName.substring(fileName.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  const withoutExt = dot >= 0 ? base.substring(0, dot) : base;
  return withoutExt.replace(/_/g, ' ');
}

function getUniqueName(fileName: string): string {
  const cleaned = getCleanedName(fileName);
  const dot = cleaned.lastIndexOf('.');
  const withoutExt = dot >= 0 ? cleaned.substring(0, dot) : cleaned;
  return withoutExt.replace(/512kb/g, '').trim();
}

function cleanHtml(html: string): string {
  const $ = cheerio.load(html);
  // Jsoup unwrap() removes the tag but keeps its children.
  $('font').each((_, el) => {
    $(el).replaceWith($(el).html() ?? '');
  });
  const divs = $('div');
  if (divs.length > 0) {
    const last = divs.last();
    last.replaceWith(last.html() ?? '');
  }
  return $('body').html() ?? '';
}

function detailsUrl(identifier: string): string {
  return `${MAIN_URL}/details/${identifier}`;
}

function identifierFromUrl(url: string): string {
  const clean = url.split('?')[0].split('#')[0];
  const parts = clean.split('/').filter((p) => p.length > 0);
  return parts[parts.length - 1] ?? url;
}

function identifierFromData(data: string): string {
  // Data is either a bare identifier or a details-page URL.
  const trimmed = data.trim();
  if (trimmed.includes('/')) return identifierFromUrl(trimmed);
  return trimmed;
}

async function fetchMetadata(
  identifier: string,
): Promise<{ entry: MediaEntry; files: MediaFile[]; dir: string; server: string }> {
  const res = await axios.get<MetadataResponse>(`${MAIN_URL}/metadata/${identifier}`, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT_MS,
  });
  if (!res.data?.metadata) {
    throw new Error(`Invalid metadata response for identifier: ${identifier}`);
  }
  const rawFiles = res.data.files;
  const rawList: RawMediaFile[] = Array.isArray(rawFiles)
    ? rawFiles
    : rawFiles
      ? Object.values(rawFiles)
      : [];
  const files: MediaFile[] = [];
  for (const raw of rawList) {
    const file = normalizeFile(raw);
    if (file) files.push(file);
  }
  return {
    entry: normalizeEntry(res.data.metadata),
    files,
    dir: res.data.dir ?? '',
    server: res.data.server ?? '',
  };
}

function videoFilesOf(files: MediaFile[]): MediaFile[] {
  return files.filter(isVideoFile);
}

function toSearchResponse(doc: SearchDoc): MediaResult {
  const type = doc.mediatype === 'audio' ? 'Music' : 'Movie';
  return {
    name: doc.title || doc.identifier,
    url: detailsUrl(doc.identifier),
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type,
    poster: `${MAIN_URL}/services/img/${doc.identifier}`,
  };
}

async function advancedSearch(query: string, page: number): Promise<MediaResult[]> {
  const res = await axios.get<AdvancedSearchResponse>(`${MAIN_URL}/advancedsearch.php`, {
    params: {
      q: `${query} mediatype:(movies OR audio)`,
      'fl[]': ['identifier', 'title', 'mediatype'],
      rows: 26,
      page,
      output: 'json',
    },
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT_MS,
  });
  return (res.data?.response?.docs ?? []).map(toSearchResponse);
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const res = await axios.get<AdvancedSearchResponse>(`${MAIN_URL}/advancedsearch.php`, {
    params: {
      q: 'mediatype:(movies)',
      'fl[]': ['identifier', 'title', 'mediatype'],
      rows: 26,
      page,
      output: 'json',
    },
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT_MS,
  });
  return (res.data?.response?.docs ?? []).map(toSearchResponse);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  return advancedSearch(query, page);
}

interface EpisodeBuild {
  episode: Episode;
  urlData: URLData[];
}

function buildPlaylistEpisodes(
  videoFiles: MediaFile[],
  server: string,
  dir: string,
): EpisodeBuild[] {
  // Group files by cleaned name; each group becomes one episode carrying
  // every quality/format variant, mirroring the Kotlin urlMap.
  const urlMap = new Map<string, { representative: MediaFile; urlData: URLData[] }>();
  for (const file of videoFiles) {
    const key = getCleanedName(file.original ?? file.name);
    const videoFileUrl = `https://${server}${dir}/${file.name}`;
    const item: URLData = {
      url: videoFileUrl,
      format: file.format,
      size: file.size,
      quality: extractQuality(file.height),
    };
    const existing = urlMap.get(key);
    if (existing) {
      existing.urlData.push(item);
    } else {
      urlMap.set(key, { representative: file, urlData: [item] });
    }
  }

  const builds: EpisodeBuild[] = [];
  for (const [key, group] of urlMap) {
    const file = group.representative;
    const sourceName = file.original ?? file.name;
    const [season, episodeNum] = extractEpisodeInfo(sourceName);
    const loadData: LoadData = { urlData: group.urlData, type: PLAYLIST_TYPE };
    builds.push({
      episode: {
        season: season ?? 0,
        episode: episodeNum ?? 0,
        name: file.title || key,
        data: JSON.stringify(loadData),
      },
      urlData: group.urlData,
    });
  }

  // Fill in ordinal episode numbers where the filename had none, then sort
  // like the Kotlin compareBy(season, episode).
  builds.forEach((b, index) => {
    if (b.episode.episode === 0) b.episode.episode = index + 1;
  });
  builds.sort((a, b) => {
    if (a.episode.season !== b.episode.season) return a.episode.season - b.episode.season;
    if (a.episode.episode !== b.episode.episode) return a.episode.episode - b.episode.episode;
    return (a.episode.name ?? '').localeCompare(b.episode.name ?? '');
  });

  return builds;
}

async function load(url: string): Promise<LoadResult> {
  const identifier = identifierFromUrl(url);
  const { entry, files, dir, server } = await fetchMetadata(identifier);
  const videoFiles = videoFilesOf(files);
  const uniqueCount = new Set(videoFiles.map((f) => getUniqueName(f.name))).size;
  const isAudio = entry.mediatype === 'audio';
  const title = entry.title || entry.identifier;
  const urlOut = detailsUrl(entry.identifier);
  const description = entry.description ? cleanHtml(entry.description) : undefined;
  const poster = `${MAIN_URL}/services/img/${entry.identifier}`;

  if (uniqueCount <= 1 || isAudio) {
    return {
      url: urlOut,
      title,
      description,
      poster,
      data: entry.identifier,
      type: isAudio ? 'Music' : 'Movie',
    };
  }

  const builds = buildPlaylistEpisodes(videoFiles, server, dir);
  return {
    url: urlOut,
    title,
    description,
    poster,
    data: entry.identifier,
    type: 'TvSeries',
    episodes: builds.map((b) => b.episode),
  };
}

function toStreamResults(urlData: URLData[], referer: string): StreamResult[] {
  return urlData
    .filter((item) => !item.format.endsWith('IA'))
    .sort((a, b) => b.size - a.size)
    .map((item) => ({
      url: item.url,
      quality: qualityLabel(item.quality),
      type: item.url.split('?')[0].toLowerCase().endsWith('.m3u8') ? ('hls' as const) : ('mp4' as const),
      headers: {
        'User-Agent': UA,
        Referer: referer,
      },
      subtitles: [],
      provider: PROVIDER_NAME,
    }));
}

function tryParseLoadData(data: string): LoadData | null {
  const trimmed = data.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<LoadData>;
    if (parsed && parsed.type === PLAYLIST_TYPE && Array.isArray(parsed.urlData)) {
      return { urlData: parsed.urlData, type: parsed.type };
    }
    return null;
  } catch {
    return null;
  }
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  // Case 1: per-episode payload produced by load() for playlists. The
  // payload carries no identifier, so use the site root as the Referer.
  const direct = tryParseLoadData(data);
  if (direct) {
    return toStreamResults(direct.urlData, `${MAIN_URL}/`);
  }

  // Case 2: bare identifier (movie data, or series data + season/episode).
  // The Kotlin movie branch calls loadExtractor() on the details page; that
  // host is unsupported by our extractors, so resolve the direct file URLs
  // from the metadata API instead.
  const identifier = identifierFromData(data);
  const referer = detailsUrl(identifier);
  let meta;
  try {
    meta = await fetchMetadata(identifier);
  } catch (e) {
    console.warn(
      `[${PROVIDER_NAME}] loadLinks: failed to fetch metadata for "${identifier}": ${(e as Error).message}`,
    );
    return [];
  }
  const videoFiles = videoFilesOf(meta.files);
  const uniqueCount = new Set(videoFiles.map((f) => getUniqueName(f.name))).size;
  const isAudio = meta.entry.mediatype === 'audio';

  if (uniqueCount <= 1 || isAudio) {
    const urlData: URLData[] = videoFiles.map((file) => ({
      url: `https://${meta.server}${meta.dir}/${file.name}`,
      format: file.format,
      size: file.size,
      quality: extractQuality(file.height),
    }));
    return toStreamResults(urlData, referer);
  }

  const builds = buildPlaylistEpisodes(videoFiles, meta.server, meta.dir);
  const episodes = builds.map((b) => b.episode);

  let selected: EpisodeBuild | undefined;
  if (season !== undefined || episode !== undefined) {
    const candidates =
      season !== undefined ? builds.filter((b) => b.episode.season === season) : builds;
    if (episode !== undefined) {
      selected =
        candidates.find((b) => b.episode.episode === episode) ?? candidates[episode - 1];
    } else {
      selected = candidates[0];
    }
    if (!selected) {
      console.warn(
        `[${PROVIDER_NAME}] loadLinks: no episode found for identifier "${identifier}" ` +
          `season=${season} episode=${episode} (${episodes.length} episodes available)`,
      );
      return [];
    }
  } else {
    selected = builds[0];
  }
  if (!selected) return [];
  return toStreamResults(selected.urlData, referer);
}

export const internetArchiveScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
