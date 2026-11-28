// Port of kotlin-source/Brazilian/EmbedTV.kt (MainAPI class EmbedTv).
// Live-TV channel aggregator (NOT a TMDB embed aggregator): channel cards on the
// homepage link to per-channel player pages whose <script> tags (or a
// [data-stream] attribute) hold the direct .m3u8 URL or a .txt stream-list URL.
// Android-only APIs ported around with plain HTTP:
// - `app.get(url).document` -> axios GET + cheerio.
// - `M3u8Helper.generateM3u8(name, txtUrl, ...)` (fetches a .txt file listing
//   stream URLs and expands it into links) -> axios GET of the .txt file +
//   regex extraction of the .m3u8 URLs it contains.
// - `android.util.Base64` / `ByteArrayOutputStream` are imported in the Kotlin
//   source but never used, so nothing to port.
// - ErrorLoadingException -> plain Error.
import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const MAIN_SITE = 'https://embedtv.cv';
const BASE_URL = 'https://www4.embedtv.cv';
const FALLBACK_ICON = 'https://embedtv.best/assets/icon.png';
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36';
const PROVIDER_ID = 'EmbedTV';
const PROVIDER_NAME = 'EmbedTV';

const BLOCKED_CHANNELS = new Set(['sexyhot', 'playboy']);

function fixImageUrl(url: string): string {
  if (url.includes('cloudfront.net')) {
    const cleanUrl = url.split('?')[0];
    return `${cleanUrl}?width=300&height=170&fit=crop&format=webp`;
  }
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('http')) return url;
  if (url.startsWith('/')) return `${MAIN_SITE}${url}`;
  return url;
}

function imgSrc(el: { attr(name: string): string | undefined }): string | undefined {
  const dataSrc = el.attr('data-src')?.trim();
  if (dataSrc) return dataSrc;
  return el.attr('src')?.trim() || undefined;
}

function toLiveResult(name: string, url: string, poster?: string): MediaResult {
  return {
    name,
    url,
    provider: PROVIDER_ID,
    providerName: PROVIDER_NAME,
    type: 'Live',
    poster,
  };
}

async function fetchDocument(url: string): Promise<cheerio.CheerioAPI> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: BASE_URL, Origin: BASE_URL },
    responseType: 'text',
  });
  return cheerio.load(res.data);
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = await fetchDocument(MAIN_SITE);
  const results: MediaResult[] = [];

  // "Jogos de Hoje" football section (flattened; Kotlin groups it as its own row).
  $('.session.futebol .card').each((_i, card) => {
    const el = $(card);
    const channelId = (el.attr('data-channel') ?? '').trim();
    if (!channelId || BLOCKED_CHANNELS.has(channelId)) return;
    const gameName = el.find('h3').first().text().trim();
    if (!gameName) return;
    const imageUrl = el.find('img').first().length ? imgSrc(el.find('img').first()) : undefined;
    if (!imageUrl) return;
    const time = el.find('span').first().text().trim();
    const displayName = time ? `${gameName} (${time})` : gameName;
    results.push(
      toLiveResult(displayName, `${BASE_URL}/${channelId}?source=jogos`, fixImageUrl(imageUrl)),
    );
  });

  // Per-category channel rows (flattened; Kotlin keeps each category as a row).
  $('.categorie').each((_i, category) => {
    const cards = $(category).find('.card');
    cards.each((_j, card) => {
      const el = $(card);
      const channelId = (el.attr('data-channel') ?? '').trim();
      if (!channelId || BLOCKED_CHANNELS.has(channelId)) return;
      const channelName = el.find('h3').first().text().trim();
      if (!channelName) return;
      const imageUrl = el.find('img').first().length ? imgSrc(el.find('img').first()) : undefined;
      if (!imageUrl) return;
      results.push(toLiveResult(channelName, `${BASE_URL}/${channelId}`, fixImageUrl(imageUrl)));
    });
  });

  if (results.length === 0) {
    throw new Error('Nenhum canal encontrado.');
  }
  return results;
}

async function search(query: string, _page = 1): Promise<MediaResult[]> {
  const $ = await fetchDocument(MAIN_SITE);
  const results: MediaResult[] = [];
  const q = query.toLowerCase();

  $('.card').each((_i, card) => {
    const el = $(card);
    const channelId = (el.attr('data-channel') ?? '').trim();
    if (!channelId || BLOCKED_CHANNELS.has(channelId)) return;
    const channelName = el.find('h3').first().text().trim();
    if (!channelName) return;
    if (!channelName.toLowerCase().includes(q)) return;
    const imageUrl = el.find('img').first().length ? imgSrc(el.find('img').first()) : undefined;
    if (!imageUrl) return;

    const timeEl = el.find('span').first();
    const hasHorario = timeEl.length > 0;
    const finalUrl = hasHorario
      ? `${BASE_URL}/${channelId}?source=jogos`
      : `${BASE_URL}/${channelId}`;
    const time = hasHorario ? timeEl.text().trim() : '';
    const displayName = time ? `${channelName} (${time})` : channelName;
    results.push(toLiveResult(displayName, finalUrl, fixImageUrl(imageUrl)));
  });

  return results;
}

async function load(url: string): Promise<LoadResult> {
  const isFromJogos = url.includes('source=jogos');
  const cleanUrl = url.replace('?source=jogos', '');
  const channelId = cleanUrl.substring(cleanUrl.lastIndexOf('/') + 1);

  if (BLOCKED_CHANNELS.has(channelId)) {
    throw new Error('Canal não disponível');
  }

  const $ = await fetchDocument(MAIN_SITE);
  // Cheerio has no querySelector with escaped quotes needed; use filter instead
  // of an attribute selector to avoid quoting issues.
  const channelCard = $('.card')
    .filter((_i, el) => $(el).attr('data-channel') === channelId)
    .first();

  if (channelCard.length === 0) {
    return {
      url: cleanUrl,
      title: `Canal ${channelId}`,
      data: cleanUrl,
      type: 'Live',
      poster: FALLBACK_ICON,
    };
  }

  const realChannelName = channelCard.find('h3').first().text().trim() || `Canal ${channelId}`;
  const channelImg = channelCard.find('img').first();
  const defaultImage =
    (channelImg.length ? imgSrc(channelImg) : undefined) ?? FALLBACK_ICON;

  const gameCard = $('.session.futebol .card')
    .filter((_i, el) => $(el).attr('data-channel') === channelId)
    .first();

  let displayImage = defaultImage;
  let displayTitle = realChannelName;
  let plot = `Assista ${realChannelName} ao vivo no EmbedTv`;
  if (isFromJogos) {
    const gameImg = gameCard.find('img').first();
    displayImage = (gameImg.length ? imgSrc(gameImg) : undefined) ?? defaultImage;
    const gameName = gameCard.find('h3').first().text().trim() || realChannelName;
    const time = gameCard.find('span').first().text().trim();
    displayTitle = time ? `${realChannelName} - ${gameName} (${time})` : realChannelName;
    plot = time ? `${realChannelName} - ${gameName} (${time})` : `${realChannelName} - ${gameName}`;
  }

  return {
    url: cleanUrl,
    title: displayTitle,
    description: plot,
    poster: fixImageUrl(displayImage),
    data: cleanUrl,
    type: 'Live',
  };
}

function extractStreamUrl($: cheerio.CheerioAPI): string | undefined {
  let streamUrl: string | undefined;

  $('script').each((_i, script) => {
    if (streamUrl) return;
    const content = $(script).html() ?? '';
    if (!content) return;

    const m3u8Stream = /stream:\s*"([^"]+\.m3u8[^"]*)"/.exec(content);
    if (m3u8Stream) {
      streamUrl = m3u8Stream[1];
      return;
    }
    const genericM3u8 = /https?:\/\/[^"'\s<>]+\.m3u8[^"'\s<>]*/.exec(content);
    if (genericM3u8) {
      streamUrl = genericM3u8[0];
      return;
    }
    const txtStream = /stream:\s*"([^"]+\.txt[^"]*)"/.exec(content);
    if (txtStream) {
      streamUrl = txtStream[1];
    }
  });

  if (!streamUrl) {
    const dataStream = $('[data-stream]').first().attr('data-stream')?.trim();
    streamUrl = dataStream || undefined;
  }

  if (streamUrl) {
    // Mirror the Kotlin punycode workaround.
    streamUrl = streamUrl.replace(
      'xn--d1ma04s8hp12.cloudfront.lat',
      'd1ma04s8hp12.cloudfront.lat',
    );
  }
  return streamUrl;
}

function toHlsResult(streamUrl: string, headers: Record<string, string>): StreamResult {
  return {
    url: streamUrl,
    quality: 'Auto',
    type: 'hls',
    headers,
    subtitles: [],
    provider: PROVIDER_NAME,
  };
}

// Plain-HTTP port of M3u8Helper.generateM3u8: download the .txt stream list and
// expand every .m3u8 (or bare http) line it contains into a StreamResult.
async function expandTxtStreamList(
  txtUrl: string,
  headers: Record<string, string>,
): Promise<StreamResult[]> {
  const res = await axios.get<string>(txtUrl, {
    headers: { ...headers, Accept: '*/*' },
    responseType: 'text',
  });
  const body = res.data ?? '';
  const found = new Set<string>();
  const m3u8Urls = body.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/g) ?? [];
  for (const u of m3u8Urls) found.add(u);
  if (found.size === 0) {
    for (const line of body.split(/[\r\n]+/)) {
      const trimmed = line.trim().replace(/^[a-zA-Z0-9+/=]+\|/, '');
      if (/^https?:\/\/\S+$/.test(trimmed)) found.add(trimmed);
    }
  }
  return [...found].map((u) => toHlsResult(u, headers));
}

async function loadLinks(data: string, _season?: number, _episode?: number): Promise<StreamResult[]> {
  const cleanUrl = data.split('?')[0];

  const pageHeaders: Record<string, string> = {
    Referer: BASE_URL,
    Origin: BASE_URL,
    'User-Agent': UA,
  };
  const res = await axios.get<string>(cleanUrl, {
    headers: pageHeaders,
    responseType: 'text',
  });
  const $ = cheerio.load(res.data);

  const streamUrl = extractStreamUrl($);
  if (!streamUrl) return [];

  const streamHeaders: Record<string, string> = {
    Accept: '*/*',
    'Accept-Language': 'pt-BR,pt;q=0.9',
    Connection: 'keep-alive',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'cross-site',
    Referer: BASE_URL,
    Origin: BASE_URL,
    'User-Agent': UA,
  };

  if (streamUrl.endsWith('.txt')) {
    return expandTxtStreamList(streamUrl, streamHeaders);
  }
  return [toHlsResult(streamUrl, streamHeaders)];
}

export const embedTvScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'pt',
  types: ['Live'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
