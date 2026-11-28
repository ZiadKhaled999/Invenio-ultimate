// Port of kotlin-source/English/TwitchProvider.kt (class TwitchProvider, name "Twitch").
// Sources: twitchtracker.com HTML scrape (channels, games, search, channel pages).
// Port notes:
// - getMainPage covers the "Top global live streams" section (GET
//   https://twitchtracker.com/channels/live?page=N, table#channels rows). The
//   per-game subsections (top 5 games, each expanded via an extra page fetch)
//   are skipped to avoid extra requests / Cloudflare 503s; no Android-only APIs
//   were involved, everything is plain HTTP + HTML parsing.
// - loadLinks inlines the Kotlin inner TwitchExtractor class (public helper at
//   https://pwn.sh/tools/streamapi.py?url=<twitch.tv url>, already public in the
//   repo source) instead of routing through extractStream, since none of the
//   shared host extractors handle twitch.tv URLs. Returned URLs are direct
//   .m3u8 playlists, emitted as hls StreamResults.
// - No embedded private API key / client-id exists in the Kotlin source.
import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const MAIN_URL = 'https://twitchtracker.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const TIMEOUT = 10000;
const STREAM_API = 'https://pwn.sh/tools/streamapi.py';

interface StreamApiResponse {
  success: boolean;
  urls?: Record<string, string> | null;
}

function normalizeImage(src: string | undefined): string | undefined {
  if (!src) return undefined;
  if (src.startsWith('//')) return 'https:' + src;
  return src;
}

function parseChannelRows(html: string, selector: string): MediaResult[] {
  const $ = cheerio.load(html);
  const results: MediaResult[] = [];
  $(selector).each((_, el) => {
    const row = $(el);
    const anchors = row.find('a');
    const href = anchors.attr('href') ?? '';
    const linkName = href.split('/').filter(Boolean).pop() ?? '';
    if (!linkName) return;
    let name = linkName;
    for (let i = 0; i < anchors.length; i++) {
      const text = anchors.eq(i).text().trim();
      if (text) {
        name = text;
        break;
      }
    }
    results.push({
      name,
      url: MAIN_URL + '/' + linkName,
      provider: 'TwitchProvider',
      providerName: 'Twitch',
      type: 'Live',
      poster: normalizeImage(row.find('img').attr('src')),
    });
  });
  return results;
}

async function getMainPage(page = 1): Promise<MediaResult[]> {
  const res = await axios.get<string>(MAIN_URL + '/channels/live', {
    params: { page: String(page) },
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return parseChannelRows(res.data, 'table#channels tr');
}

async function search(query: string): Promise<MediaResult[]> {
  const res = await axios.get<string>(MAIN_URL + '/search', {
    params: { q: query },
    headers: { 'User-Agent': UA, Referer: MAIN_URL },
    timeout: TIMEOUT,
  });
  return parseChannelRows(res.data, 'table.tops tr');
}

async function load(url: string): Promise<LoadResult> {
  const realUrl = url.split('/').filter(Boolean).pop() ?? url;
  if (!realUrl) {
    throw new Error(`Invalid Twitch URL: ${url}`);
  }
  const res = await axios.get<string>(MAIN_URL + '/' + realUrl, {
    headers: { 'User-Agent': UA, Referer: MAIN_URL },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(res.data);
  const name = $('div#app-title').text().trim();
  if (!name) {
    throw new Error('Could not load page, please try again.');
  }
  const image = normalizeImage($('div#app-logo > img').attr('src'));
  const embedImage = normalizeImage($('div.embed-responsive > img').attr('src'));
  const description = $("div[style='word-wrap:break-word;font-size:12px;']").text().trim() || undefined;
  const twitchUrl = 'https://twitch.tv/' + realUrl;
  return {
    url: twitchUrl,
    title: name,
    description,
    poster: embedImage ?? image,
    data: twitchUrl,
    type: 'Live',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const res = await axios.get<StreamApiResponse>(STREAM_API, {
    params: { url: data },
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const urls = res.data?.urls ?? {};
  const streams: StreamResult[] = [];
  for (const [label, streamUrl] of Object.entries(urls)) {
    if (!streamUrl) continue;
    streams.push({
      url: streamUrl,
      quality: label,
      type: 'hls',
      headers: { 'User-Agent': UA },
      subtitles: [],
      provider: 'TwitchProvider',
    });
  }
  streams.sort((a, b) => (parseInt(b.quality, 10) || 0) - (parseInt(a.quality, 10) || 0));
  return streams;
}

export const twitchScraper: ProviderScraper = {
  id: 'TwitchProvider',
  name: 'Twitch',
  language: 'en',
  types: ['Live'],
  getMainPage,
  search,
  load,
  loadLinks,
};
