// Port of kotlin-source/German/Moflix.kt
// (open class Moflix, display name "Moflix").
//
// Faithfully ported: getMainPage (channel API with perPage=50), search
// (search API filtered by "title" modelType), load (title detail API with
// season/episode enumeration or movie video links), and loadLinks which
// routes each iframe src through extractStream().
//
// Port-arounds:
// - Kotlin loadExtractor(url, referer, ...) => TS extractStream(url, referer);
//   unsupported hosts are caught, warned, and skipped.
// - Kotlin Score.from / Score.from10 => dropped (LoadResult has no score).
// - addImdbId / addTMDbId / addTrailer / addDate: LoadResult has no such
//   fields, dropped.
// - Kotlin amap (concurrent map) => TS sequential for-loop.

import axios from 'axios';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Moflix';
const PROVIDER_NAME = 'Moflix';

const MAIN_URL = 'https://moflix-stream.xyz';
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36';
const TIMEOUT = 10000;

// mainPageOf sections: { id: name }
const MAIN_PAGE_SECTIONS = [
  { id: '351/channelables.order:asc', name: 'Kürzlich hinzugefügt' },
  { id: '345/popularity:desc', name: 'Movie-Datenbank' },
  { id: '352/channelables.order:asc', name: 'Angesagte Serien' },
  { id: '358/channelables.order:asc', name: 'Kinder & Familien' },
];

interface Videos {
  category: string | null;
  src: string | null;
  quality: string | null;
}

interface TitleData {
  id: unknown;
  name: string | null;
  poster: string | null;
  backdrop: string | null;
  release_date: string | null;
  year: number | null;
  runtime: number | null;
  description: string | null;
  certification: string | null;
  rating: number | null;
  imdb_id: string | null;
  tmdb_id: string | null;
  status: string | null;
  is_series: boolean | null;
  videos: Videos[] | null;
  keywords: Keywords[] | null;
}

interface Keywords {
  display_name: string | null;
}

interface Data {
  id: unknown;
  name: string | null;
  poster: string | null;
  backdrop: string | null;
  release_date: string | null;
  model_type: string | null;
}

interface SeasonData {
  id: number | null;
  number: number | null;
  poster: string | null;
  release_date: string | null;
}

interface EpisodeData {
  id: number | null;
  name: string | null;
  description: string | null;
  season_number: number | null;
  episode_number: number | null;
  rating: number | null;
  poster: string | null;
  release_date: string | null;
  status: string | null;
  videos: Videos[] | null;
}

interface Pagination {
  data: Data[];
}

interface Seasons {
  data: SeasonData[];
}

interface Episodes {
  data: EpisodeData[];
  episode: EpisodeData | null;
}

interface Credits {
  actors: Actors[];
}

interface Actors {
  name: string | null;
  poster: string | null;
  pivot: Pivot | null;
}

interface Pivot {
  character: string | null;
}

interface Responses {
  pagination?: Pagination | null;
  title?: TitleData | null;
  seo?: unknown;
  credits?: Credits | null;
  seasons?: Seasons | null;
  episodes?: Episodes | null;
  titles?: Data[];
  results?: Data[];
}

function getType(isSeries: boolean | null | undefined): 'Movie' | 'TvSeries' {
  return isSeries === true ? 'TvSeries' : 'Movie';
}

function compress(poster: string | null | undefined): string | undefined {
  if (!poster) return undefined;
  return poster.replace('/original/', '/w500/');
}

function dataToResult(item: Data): MediaResult | null {
  if (!item.name) return null;
  return {
    name: item.name,
    url: `${item.id}`,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'TvSeries',
    poster: compress(item.poster),
  };
}

function extractId(url: string): string {
  const chunk = '/titles/';
  if (url.includes(chunk)) {
    return url.substring(url.indexOf(chunk) + chunk.length).split('/')[0];
  }
  return url.split('/').pop()!;
}

async function getMainPage(): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  for (const { id } of MAIN_PAGE_SECTIONS) {
    const [typeStr, order] = id.split('/');
    try {
      const res = await axios.get<Responses>(
        `${MAIN_URL}/api/v1/channel/${typeStr}?returnContentOnly=true&restriction=&order=${order}&paginate=simple&perPage=50&query=&page=1`,
        {
          headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
          timeout: TIMEOUT,
        }
      );
      const data = res.data?.pagination?.data ?? [];
      for (const item of data) {
        const result = dataToResult(item);
        if (result) results.push(result);
      }
    } catch {
      // Skip sections that fail.
    }
  }
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  try {
    const res = await axios.get<Responses>(
      `${MAIN_URL}/api/v1/search/${encodeURIComponent(query)}?loader=searchPage`,
      {
        headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
        timeout: TIMEOUT,
      }
    );
    const items = (res.data?.results ?? []).filter((it) => it.model_type === 'title');
    return items
      .map(dataToResult)
      .filter((item): item is MediaResult => item !== null);
  } catch {
    return [];
  }
}

async function load(url: string): Promise<LoadResult> {
  const id = extractId(url);
  const res = await axios.get<Responses>(
    `${MAIN_URL}/api/v1/titles/${id}?loader=titlePage`,
    {
      headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
      timeout: TIMEOUT,
    }
  );
  const data = res.data ?? {};

  const titleInfo = data.title;
  if (!titleInfo) {
    throw new Error(`Could not load title from ${url}`);
  }

  const idNum = titleInfo.id;
  const title = titleInfo.name ?? '';
  const poster = titleInfo.poster;
  const year = titleInfo.year ?? undefined;
  const isSeries = titleInfo.is_series;
  const type = getType(isSeries);
     const description = titleInfo.description ?? undefined;

     if (type === 'TvSeries') {
    const episodes: Episode[] = [];
    const seasons = data.seasons?.data ?? [];
    for (const season of seasons) {
      const seasonNum = season.number ?? 0;
      try {
        const epRes = await axios.get<Responses>(
          `${MAIN_URL}/api/v1/titles/${idNum}/seasons/${seasonNum}?loader=seasonPage`,
          { headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` }, timeout: TIMEOUT }
        );
        const epData = epRes.data?.episodes?.data ?? [];
        for (const ep of epData) {
          const status = ep.status?.toLowerCase() === 'upcoming' ? ' • [UPCOMING]' : '';
          episodes.push({
            season: ep.season_number ?? 0,
            episode: ep.episode_number ?? 0,
            name: (ep.name ?? '') + status,
            data: JSON.stringify({
              id: idNum,
              season: ep.season_number,
              episode: ep.episode_number,
              isSeries: true,
            }),
          });
        }
      } catch {
        // Skip seasons that fail to load.
      }
    }

    return {
      url,
      title,
      description,
       poster: poster ?? undefined,
       year: year ?? undefined,
       data: JSON.stringify({ id: idNum, type }),
       type: 'TvSeries',
       episodes,
     };
   }

   // Movie
   const urls = (titleInfo.videos ?? []).filter((it) => it.category?.toLowerCase() === 'full');
   return {
     url,
     title,
     description,
     poster: poster ?? undefined,
    year: year ?? undefined,
    data: JSON.stringify({ id: idNum, isSeries: false, urls }),
    type: 'Movie',
  };
}

async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> {
  let json: {
    id?: unknown;
    season?: number | null;
    episode?: number | null;
    isSeries?: boolean | null;
    urls?: Videos[] | null;
  };
  try {
    json = JSON.parse(data);
  } catch {
    return [];
  }

  let iframes;
  if (json.isSeries === true) {
    const seasonNum = json.season ?? season;
    const epNum = json.episode ?? episode;
    if (seasonNum == null || epNum == null) return [];
    try {
      const res = await axios.get<{ episode?: { videos?: Videos[] | null } }>(
        `${MAIN_URL}/api/v1/titles/${json.id}/seasons/${seasonNum}/episodes/${epNum}?loader=episodePage`,
        {
          headers: { 'User-Agent': UA, Referer: `${MAIN_URL}/` },
          timeout: TIMEOUT,
        }
      );
      iframes = res.data?.episode?.videos?.filter((it) => it.category?.toLowerCase() === 'full') ?? [];
    } catch {
      return [];
    }
  } else {
    iframes = json.urls ?? [];
  }

  const streams: StreamResult[] = [];
  const validSrcs = (iframes ?? []).map((it) => it?.src).filter((src): src is string => typeof src === 'string');
  for (const src of validSrcs) {
    try {
      const extracted = await extractStream(src, `${MAIN_URL}/`);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[Moflix] unsupported host, skipping: ${src}`);
    }
  }
  return streams;
}

export const moflixScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'de',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
