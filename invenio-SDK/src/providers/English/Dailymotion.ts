import axios from 'axios';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const MAIN_URL = 'https://api.dailymotion.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

interface DailymotionListItem {
  id: string;
  title: string;
  thumbnail_360_url?: string;
}

interface DailymotionListResponse {
  list?: DailymotionListItem[];
}

interface DailymotionVideoResponse {
  id: string;
  title: string;
  description?: string;
  thumbnail_720_url?: string;
}

function toSearchResponse(item: { id: string; title: string; thumbnail_360_url?: string }): MediaResult {
  return {
    name: item.title,
    url: 'https://www.dailymotion.com/video/' + item.id,
    provider: 'DailymotionProvider',
    providerName: 'Dailymotion',
    type: 'Movie',
    poster: item.thumbnail_360_url,
  };
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const res = await axios.get<DailymotionListResponse>(MAIN_URL + '/videos', {
    params: { fields: 'id,title,thumbnail_360_url', limit: 26, page },
    headers: { 'User-Agent': UA },
  });
  return (res.data?.list ?? []).map(toSearchResponse);
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const res = await axios.get<DailymotionListResponse>(MAIN_URL + '/videos', {
    params: { fields: 'id,title,thumbnail_360_url', limit: 26, page, search: query },
    headers: { 'User-Agent': UA },
  });
  return (res.data?.list ?? []).map(toSearchResponse);
}

async function load(url: string): Promise<LoadResult> {
  const match = url.match(/dailymotion\.com\/video\/([a-zA-Z0-9]+)/);
  if (!match) {
    throw new Error(`Invalid Dailymotion URL: ${url}`);
  }
  const videoId = match[1];
  const res = await axios.get<DailymotionVideoResponse>(MAIN_URL + '/video/' + videoId, {
    params: { fields: 'id,title,description,thumbnail_720_url' },
    headers: { 'User-Agent': UA },
  });
  const data = res.data;
  return {
    url: 'https://www.dailymotion.com/video/' + data.id,
    title: data.title,
    description: data.description,
    poster: data.thumbnail_720_url,
    data: data.id,
    type: 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const videoId = data;
  const embedUrl = 'https://www.dailymotion.com/embed/video/' + videoId;
  const res = await axios.get<{ qualities?: Record<string, { url?: string; type?: string }> }>(
    'https://www.dailymotion.com/player/metadata/video/' + videoId,
    {
      headers: {
        'User-Agent': UA,
        Referer: embedUrl,
      },
    },
  );
  const meta = res.data;
  const streams: StreamResult[] = [];
  for (const [quality, info] of Object.entries(meta?.qualities || {})) {
    if (quality === 'auto') continue;
    if (!info?.url) continue;
    streams.push({
      url: info.url,
      quality: quality + 'p',
      type: info.type === 'application/x-mpegURL' ? 'hls' : 'mp4',
      headers: {
        'User-Agent': UA,
        Referer: embedUrl,
        Origin: 'https://www.dailymotion.com',
      },
      subtitles: [],
      provider: 'DailymotionProvider',
    });
  }
  streams.sort((a, b) => parseInt(b.quality, 10) - parseInt(a.quality, 10));
  return streams;
}

export const dailymotionScraper: ProviderScraper = {
  id: 'DailymotionProvider',
  name: 'Dailymotion',
  language: 'en',
  types: ['Others'],
  getMainPage,
  search,
  load,
  loadLinks,
};
