// Port of kotlin-source/German/Southpark.kt
// (open class Southpark, display name "Southpark").
//
// Faithfully ported: getMainPage (per-season episode lists from VTMD context
// API), search (site search API), load (JSON-LD script from episode page),
// and loadLinks which fetches the m3u8 stream source from the topaz API.
//
// Port-arounds:
// - Kotlin newExtractorLink with ExtractorLinkType.M3U8 => TS StreamResult
//   with type 'hls'.
// - Kotlin fixUrl => TS resolveUrl.
// - addImdbId/id from load(): LoadResult has no such field, dropped.
// - Duration from load(): LoadResult has no such field, dropped.

import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Southpark';
const PROVIDER_NAME = 'Southpark';

const MAIN_URL = 'https://www.southpark.de';
const STREAMS_URL = 'https://topaz.viacomcbs.digital';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf seasons: { uuid: name } from the Kotlin source.
const SEASONS: { id: string; name: string }[] = [
  { id: '25eeb8de-ed8e-11e0-aca6-0026b9414f30', name: 'Season 1' },
  { id: '25eeb97e-ed8e-11e0-aca6-0026b9414f30', name: 'Season 2' },
  { id: '25eeba14-ed8e-11e0-aca6-0026b9414f30', name: 'Season 3' },
  { id: '25eebaaa-ed8e-11e0-aca6-0026b9414f30', name: 'Season 4' },
  { id: '25eebb4a-ed8e-11e0-aca6-0026b9414f30', name: 'Season 5' },
  { id: '25eebbea-ed8e-11e0-aca6-0026b9414f30', name: 'Season 6' },
  { id: '25eebc76-ed8e-11e0-aca6-0026b9414f30', name: 'Season 7' },
  { id: '25eebd16-ed8e-11e0-aca6-0026b9414f30', name: 'Season 8' },
  { id: '25eec14e-ed8e-11e0-aca6-0026b9414f30', name: 'Season 9' },
  { id: '25eebdac-ed8e-11e0-aca6-0026b9414f30', name: 'Season 10' },
  { id: '25eebe42-ed8e-11e0-aca6-0026b9414f30', name: 'Season 11' },
  { id: '25eebeec-ed8e-11e0-aca6-0026b9414f30', name: 'Season 12' },
  { id: '25eebf82-ed8e-11e0-aca6-0026b9414f30', name: 'Season 13' },
  { id: '25eec018-ed8e-11e0-aca6-0026b9414f30', name: 'Season 14' },
  { id: '25eec0b8-ed8e-11e0-aca6-0026b9414f30', name: 'Season 15' },
  { id: 'dc5c66e0-4a7c-4e74-8ef0-dff684353b8e', name: 'Season 16' },
  { id: '63a32034-1ea6-492d-b95b-9433e3f62f8d', name: 'Season 17' },
  { id: 'c6cbd5e3-7eae-4cc3-94b7-119c8d412f99', name: 'Season 18' },
  { id: '19eabca7-b00f-4a06-ac66-c9529cef2834', name: 'Season 19' },
  { id: '879fd28e-c96b-4f9d-a437-e05c1bcf80aa', name: 'Season 20' },
  { id: 'fb76a7de-1c31-4186-abf9-2be2e3af4312', name: 'Season 21' },
  { id: '896b2aa3-ac17-11e8-b956-70df2f866ace', name: 'Season 22' },
  { id: '26f238f8-b354-11e9-9fb2-70df2f866ace', name: 'Season 23' },
  { id: '3ab1469d-f582-11ea-834d-70df2f866ace', name: 'Season 24' },
  { id: 'f7f6dc67-7d50-11ec-a4f1-70df2f866ace', name: 'Season 25' },
  { id: '948aa4df-9036-11ed-ad8e-0e40cf2fc285', name: 'Season 26' },
  { id: '40a55f82-213c-11f0-b405-16fff45bc035', name: 'Season 27' },
];

interface Image {
  width: number;
  height: number;
  aspectRatio: number;
  url: string;
}

interface Meta {
  header: { title: string | Record<string, unknown> };
  subHeader: string | null;
  date: string;
  description: string | null;
}

interface Item {
  itemType?: string | null;
  id: string;
  pkId?: string | null;
  media: { duration?: string | null; image: Image };
  meta: Meta;
  url: string;
}

interface ContextResp {
  isEpisodes: boolean;
  items: Item[];
}

interface SearchResp {
  metadata: unknown;
  response: { items: Item[] };
}

interface EpisodeInfo {
  '@context': string;
  '@type': string;
  '@id': string;
  name: string;
  description: string;
  url: string;
  episodeNumber: number;
  partOfSeason: { '@type': string; name: string; seasonNumber: number };
  partOfSeries: {
    '@type': string;
    '@id': string;
    name: string;
    url: string;
    description: string;
    sameAs: string[];
  };
  releasedEvent: unknown;
  video: Video | null;
}

interface Video {
  '@type': string;
  name: string;
  description: string;
  duration: string;
  thumbnailUrl: string;
  uploadDate: string;
  contentUrl: string;
  transcript: string;
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function getTitle(meta: Meta): string {
  const header = meta.header.title;
  let text: string;
  if (typeof header === 'string') {
    text = header;
  } else {
    text = (header as Record<string, unknown>)['text'] as string;
  }
  return `${text} ${meta.subHeader ?? ''}`.trim();
}

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const { id } of SEASONS) {
    try {
      const res = await axios.get<ContextResp | string>(
        `${MAIN_URL}/en/api/context/mgid%3Aarc%3Aseason%3Asouthpark.intl%3A${id}/episode/1/1`,
        { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
      );
      const data: ContextResp = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
      const items = data?.items ?? [];
      for (const item of items) {
        if (item.meta?.description == null) continue; // filter out non-episode entries
        const title = getTitle(item.meta);
        const href = item.url;
        if (!href) continue;
        results.push({
          name: title,
          url: resolveUrl(href, MAIN_URL),
          provider: PROVIDER_ID,
          providerName: PROVIDER_NAME,
          type: 'Movie',
          poster: resolveUrl(item.media?.image?.url, MAIN_URL),
          year: item.meta.date?.slice(-4) ? parseInt(item.meta.date.slice(-4), 10) : undefined,
        });
      }
    } catch {
      // Skip seasons that fail.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  try {
    const res = await axios.get<SearchResp | string>(
      `${MAIN_URL}/api/search?q=${encodeURIComponent(query)}&activeTab=Episode&searchFilter=site&pageNumber=0&rowsPerPage=20`,
      { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
    );
    const data: SearchResp = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    const items = data?.response?.items ?? [];
    const results: MediaResult[] = [];
    for (const item of items) {
      if (item?.meta == null) continue;
      const title = getTitle(item.meta);
      const href = item.url;
      if (!href) continue;
      results.push({
        name: title,
        url: resolveUrl(href, MAIN_URL),
        provider: PROVIDER_ID,
        providerName: PROVIDER_NAME,
        type: 'Movie',
        poster: resolveUrl(item.media?.image?.url, MAIN_URL),
        year: item.meta.date?.slice(-4) ? parseInt(item.meta.date.slice(-4), 10) : undefined,
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function load(url: string): Promise<LoadResult> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  const html = typeof res.data === 'string' ? res.data : String(res.data ?? '');

  // Extract JSON-LD script
  const scriptStart = html.lastIndexOf('<script type="application/ld+json">');
  if (scriptStart < 0) {
    throw new Error('no script data found');
  }
  const afterTag = html.slice(scriptStart + '<script type="application/ld+json">'.length);
  const scriptEnd = afterTag.indexOf('</script>');
  const scriptText = afterTag.slice(0, scriptEnd >= 0 ? scriptEnd : undefined).trim();

  const resp: EpisodeInfo = JSON.parse(scriptText);

  const result: LoadResult = {
    url,
    title: resp.name,
    description: resp.description || undefined,
    data: JSON.stringify({ id: resp['@id'] }),
    type: 'Movie',
  };
  if (resp.video) {
    result.poster = resolveUrl(resp.video.thumbnailUrl, MAIN_URL);
    result.year = resp.video.uploadDate?.slice(0, 4)
      ? parseInt(resp.video.uploadDate.slice(0, 4), 10)
      : undefined;
  } else {
    // currently unavailable or not yet released
  }
  return result;
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  let parsed: { id: string };
  try {
    parsed = JSON.parse(data);
  } catch {
    return [];
  }
  const id = parsed.id;
  if (!id) return [];

  const res = await axios.get<unknown | string>(
    `${STREAMS_URL}/topaz/api/mgid:arc:episode:shared.southpark.gsa.en:${id}/mica.json?clientPlatform=mobile`,
    { headers: { 'User-Agent': UA }, timeout: TIMEOUT }
  );
  const resp = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  const streamUrl = (resp as { stitchedstream?: { source?: string } })?.stitchedstream?.source;
  if (!streamUrl) return [];

  return [
    {
      url: streamUrl,
      quality: 'Auto',
      type: 'hls',
      headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
      subtitles: [],
      provider: PROVIDER_ID,
    },
  ];
}

export const southparkScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
