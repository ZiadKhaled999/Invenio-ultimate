// Port of kotlin-source/Arabic/youtube.kt
// (class YoutubeProvider, display name "YouTube", Arabic section).
//
// Reuse note: the Kotlin source is built on Android-only APIs
// (SharedPreferences, PreferenceManager, OkHttp interceptors,
// NewPipe-style Innertube pagination, channel/playlist caches) that
// cannot be ported to dependency-free TypeScript. The English
// YoutubeProvider port (src/providers/English/Youtube.ts) already
// implements the portable core — plain-HTTP scraping of youtube.com
// pages (ytInitialData renderers for search/trending/channel/playlist,
// ytInitialPlayerResponse streamingData + itag picking for loadLinks).
// This Arabic provider reuses that exact core and only re-labels
// results to this registry id with language 'ar'.
//
// Registry-id deviation: the Kotlin class name 'YoutubeProvider' is
// already taken by the English provider, so this scraper registers as
// 'YoutubeAr' (MediaResult.provider / StreamResult.provider follow the
// registry id per contract §4.3).

import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { youtubeScraper as englishYoutube } from '../English/Youtube.js';

const PROVIDER_ID = 'YoutubeAr';
const PROVIDER_NAME = 'YouTube';

function relabel(results: MediaResult[]): MediaResult[] {
  return results.map((r) => ({ ...r, provider: PROVIDER_ID, providerName: PROVIDER_NAME, language: 'ar' }));
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  return relabel(await englishYoutube.getMainPage?.(page) ?? []);
}

async function search(query: string, page?: number): Promise<MediaResult[]> {
  return relabel(await englishYoutube.search(query, page));
}

async function load(url: string): Promise<LoadResult> {
  return englishYoutube.load(url);
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  const streams = await englishYoutube.loadLinks(data, season, episode);
  return streams.map((s) => ({ ...s, provider: PROVIDER_ID }));
}

export const youtubeArScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Others', 'Live', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
