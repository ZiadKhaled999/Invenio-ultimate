import { Invenio, SCRAPER_REGISTRY, parseQuality } from 'invenio-sdk';
import type {
  LoadResult,
  MediaResult,
  ProviderInfo as SdkProviderInfo,
  StreamResult,
  Subtitle as SdkSubtitle,
} from 'invenio-sdk';
import type { StreamHint, StreamInfo, StreamSubtitle } from '../../shared/types.js';

/**
 * Providers in invenio-SDK that index clips/trailers/live-TV/audiobooks rather than
 * full feature movies & series episodes. Excluded from automatic movie/series stream matching.
 */
const EXCLUDED_STREAM_PROVIDERS = new Set([
  'youtube',
  'Youtube',
  'YoutubeAr',
  'dailymotion',
  'DailymotionProvider',
  'twitch',
  'TwitchProvider',
  'invidious',
  'InvidiousProvider',
  'tvgarden',
  'TVGarden',
  'tokybook',
  'Tokybook',
  'iptvorg',
  'IptvOrgProvider',
  'plutotv',
  'PlutoTV',
  'yacin',
  'famelack',
  'replaymatch',
  'streamed',
  'huhuToLive',
]);


export function resolveSdkProviderId(raw: string): string {
  if (!raw) return raw;
  const reg = SCRAPER_REGISTRY as Record<string, { id: string; name: string }>;
  if (reg[raw]) return raw;
  for (const key of Object.keys(reg)) {
    const s = reg[key];
    if (s && (s.id === raw || s.name === raw)) return key;
  }
  return raw;
}

let invenioInstance: Invenio | null = null;

export function getInvenioSdk(): Invenio {
  if (!invenioInstance) {
    invenioInstance = new Invenio({ timeout: 5500 });
  }
  return invenioInstance;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout (${label}) after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Reject HTML embed pages when direct HLS/MP4 playback is expected. */
function looksLikePlayableMediaUrl(raw: string): boolean {
  if (!isValidHttpUrl(raw)) return false;
  try {
    const u = new URL(raw);
    const p = u.pathname.toLowerCase();
    if (p.endsWith('.html') || p.endsWith('.htm') || p.endsWith('.php')) {
      return false;
    }
    if (p.includes('/embed-') || p.includes('/embed/')) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizeTitle(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(\s*(19|20)\d{2}\s*\)/g, ' ')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(norm: string): string[] {
  return norm.split(' ').filter((w) => w.length > 0);
}

function scoreCandidate(
  candidate: MediaResult,
  targetTitle: string,
  originalTitle?: string,
  targetYear?: number,
  targetType?: 'movie' | 'series',
  preferredLanguages?: string[]
): number {
  const pid = candidate.provider;
  if (EXCLUDED_STREAM_PROVIDERS.has(pid) || EXCLUDED_STREAM_PROVIDERS.has(candidate.providerName)) {
    return -1000;
  }

  const candNorm = normalizeTitle(candidate.name || '');
  if (!candNorm) return -1000;

  const queries = [normalizeTitle(targetTitle)];
  if (originalTitle) {
    const origNorm = normalizeTitle(originalTitle);
    if (origNorm && !queries.includes(origNorm)) queries.push(origNorm);
  }

  let bestTitleScore = -1000;
  for (const qNorm of queries) {
    if (!qNorm) continue;
    if (candNorm === qNorm) {
      bestTitleScore = Math.max(bestTitleScore, 120);
      continue;
    }
    const qTokens = tokenize(qNorm);
    const cTokens = tokenize(candNorm);
    if (qTokens.length === 0 || cTokens.length === 0) continue;

    const cSet = new Set(cTokens);
    const qSet = new Set(qTokens);
    let overlap = 0;
    for (const t of qSet) {
      if (cSet.has(t)) overlap += 1;
    }
    const recall = overlap / qSet.size;
    const precision = overlap / cSet.size;

    if (recall === 1 && precision >= 0.5) {
      bestTitleScore = Math.max(bestTitleScore, 85 + Math.round(precision * 25));
    } else if (recall >= 0.75 && precision >= 0.5) {
      bestTitleScore = Math.max(bestTitleScore, 65 + Math.round(((recall + precision) / 2) * 20));
    } else if (
      qNorm.length >= 5 &&
      (candNorm.startsWith(qNorm) || qNorm.startsWith(candNorm)) &&
      Math.min(qNorm.length, candNorm.length) / Math.max(qNorm.length, candNorm.length) >= 0.65
    ) {
      bestTitleScore = Math.max(bestTitleScore, 70);
    }
  }

  if (bestTitleScore < 60) {
    return -1000;
  }

  let score = bestTitleScore;

  // Type alignment
  const candType = (candidate.type || '').toLowerCase();
  if (candType === 'live' || candType === 'music') return -1000;
  if (targetType === 'movie') {
    if (candType === 'movie') score += 20;
    else if (candType === 'tvseries' || candType === 'asiandrama') score -= 35;
  } else if (targetType === 'series') {
    if (candType === 'tvseries' || candType === 'anime' || candType === 'asiandrama') score += 20;
    else if (candType === 'movie') score -= 35;
  }

  // Year alignment
  if (targetYear && candidate.year) {
    const diff = Math.abs(targetYear - candidate.year);
    if (diff === 0) score += 30;
    else if (diff === 1) score += 15;
    else if (diff <= 2) score += 0;
    else score -= 60;
  }

  // Preferred content language boost
  if (preferredLanguages && preferredLanguages.length > 0 && candidate.language) {
    const candLang = candidate.language.toLowerCase();
    if (preferredLanguages.some((l) => l.toLowerCase() === candLang)) {
      score += 15;
    }
  }

  // Slight preference for reliable multi/direct scrapers
  if (candidate.language === 'en' || candidate.language === 'Multi') {
    score += 5;
  }

  return score;
}

function mapSubtitles(subs?: SdkSubtitle[]): StreamSubtitle[] | undefined {
  if (!Array.isArray(subs) || subs.length === 0) return undefined;
  const cleaned = subs
    .filter((s) => s && typeof s.url === 'string' && isValidHttpUrl(s.url))
    .map((s) => ({
      url: s.url,
      lang: s.lang || 'en',
      label: s.label || s.lang || 'Subtitles',
      source: s.source || 'invenio-sdk',
    }));
  return cleaned.length > 0 ? cleaned : undefined;
}

function mapStreamResult(s: StreamResult, providerId: string, providerLabel?: string): StreamInfo | null {
  if (!s || typeof s.url !== 'string' || !looksLikePlayableMediaUrl(s.url)) {
    return null;
  }
  const quality = (s.quality || '').trim() || 'Auto';
  const format = s.type === 'mp4' ? 'mp4' : 'hls';
  const displaySource = providerLabel || s.provider || providerId;
  return {
    title: quality && quality.toLowerCase() !== 'auto' ? `${displaySource} • ${quality}` : `${displaySource} • Direct`,
    url: s.url,
    quality,
    type: format,
    format,
    headers: s.headers && Object.keys(s.headers).length > 0 ? s.headers : undefined,
    provider: s.provider || providerId,
    subtitles: mapSubtitles(s.subtitles),
  };
}

function selectEpisodeTarget(details: LoadResult, season?: number, episode?: number): string {
  const episodes = details.episodes;
  if (!Array.isArray(episodes) || episodes.length === 0 || (season === undefined && episode === undefined)) {
    return details.data;
  }

  const targetSeason = season ?? 1;
  const targetEpisode = episode ?? 1;

  const exact = episodes.find(
    (ep) => ep.season === targetSeason && ep.episode === targetEpisode
  );
  if (exact) {
    return exact.data || exact.url || details.data;
  }

  // Some anime/single-season providers index episodes by episode number only
  const byEpisodeOnly = episodes.find((ep) => ep.episode === targetEpisode && (ep.season === 0 || ep.season === 1));
  if (byEpisodeOnly) {
    return byEpisodeOnly.data || byEpisodeOnly.url || details.data;
  }

  return details.data;
}

export async function resolveProviderItemStreams(
  providerId: string,
  itemUrl: string,
  season?: number,
  episode?: number
): Promise<StreamInfo[]> {
  const sdk = getInvenioSdk();
  const resolvedId = resolveSdkProviderId(providerId);
  const scraper = SCRAPER_REGISTRY[resolvedId];
  const providerLabel = scraper?.name || providerId;

  const details = await withTimeout(
    sdk.getDetails({ provider: resolvedId, url: itemUrl }),
    5500,
    `details ${resolvedId}`
  );

  const streamData = selectEpisodeTarget(details, season, episode);
  if (!streamData) return [];

  const rawStreams = await withTimeout(
    sdk.getStreams({
      provider: resolvedId,
      data: streamData,
      season,
      episode,
    }),
    7500,
    `streams ${resolvedId}`
  );

  const mapped: StreamInfo[] = [];
  for (const r of rawStreams) {
    const item = mapStreamResult(r, providerId, providerLabel);
    if (item) mapped.push(item);
  }
  return mapped;
}

export async function resolveStreamsByQuery(hint: StreamHint & { season?: number; episode?: number }): Promise<StreamInfo[]> {
  const query = (hint.title || '').replace(/\(\s*(19|20)\d{2}\s*\)/g, '').trim();
  if (!query) return [];

  const sdk = getInvenioSdk();
  const targetType = hint.type === 'series' ? 'series' : 'movie';

  // For movies filter SDK search to 'Movie'; for series omit `type` so TvSeries, Anime & AsianDrama all participate.
  let candidates: MediaResult[] = [];
  try {
    candidates = await withTimeout(
      sdk.search({
        query,
        type: targetType === 'movie' ? 'Movie' : undefined,
      }),
      6000,
      `search ${query}`
    );
  } catch {
    candidates = [];
  }

  // Fallback to originalTitle if main title yielded no good candidates
  if (candidates.length === 0 && hint.originalTitle && hint.originalTitle.trim() !== query) {
    try {
      candidates = await withTimeout(
        sdk.search({
          query: hint.originalTitle.trim(),
          type: targetType === 'movie' ? 'Movie' : undefined,
        }),
        5000,
        `search orig ${hint.originalTitle}`
      );
    } catch {
      candidates = [];
    }
  }

  if (candidates.length === 0) return [];

  // Score and pick the single highest-scoring candidate per distinct provider
  const bestByProvider = new Map<string, { candidate: MediaResult; score: number }>();
  for (const c of candidates) {
    const score = scoreCandidate(
      c,
      query,
      hint.originalTitle,
      hint.year,
      targetType,
      hint.languages
    );
    if (score < 60) continue;

    const existing = bestByProvider.get(c.provider);
    if (!existing || score > existing.score) {
      bestByProvider.set(c.provider, { candidate: c, score });
    }
  }

  const topProviders = Array.from(bestByProvider.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  if (topProviders.length === 0) return [];

  const settled = await Promise.allSettled(
    topProviders.map(({ candidate }) =>
      resolveProviderItemStreams(
        candidate.provider,
        candidate.url,
        targetType === 'series' ? (hint.season ?? 1) : undefined,
        targetType === 'series' ? (hint.episode ?? 1) : undefined
      )
    )
  );

  const collected: StreamInfo[] = [];
  const seenUrls = new Set<string>();
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    for (const s of r.value) {
      if (seenUrls.has(s.url)) continue;
      seenUrls.add(s.url);
      collected.push(s);
    }
  }

  // Sort: HTTPS before HTTP, HLS/higher quality first
  return collected.sort((a, b) => {
    const aHttps = a.url.startsWith('https://') ? 1 : 0;
    const bHttps = b.url.startsWith('https://') ? 1 : 0;
    if (aHttps !== bHttps) return bHttps - aHttps;

    const aQual = parseQuality(a.quality || '');
    const bQual = parseQuality(b.quality || '');
    if (aQual !== bQual) return bQual - aQual;

    const aHls = a.type === 'hls' || a.format === 'hls' ? 1 : 0;
    const bHls = b.type === 'hls' || b.format === 'hls' ? 1 : 0;
    return bHls - aHls;
  });
}

export function listSdkProviders(filter?: { language?: string; type?: string }): SdkProviderInfo[] {
  return getInvenioSdk().getProviders(filter);
}

export async function searchSdkCatalog(params: {
  query: string;
  provider?: string;
  language?: string;
  type?: string;
  page?: number;
}): Promise<MediaResult[]> {
  const sdk = getInvenioSdk();
  return withTimeout(sdk.search(params), 7000, `sdk-search ${params.query}`);
}
