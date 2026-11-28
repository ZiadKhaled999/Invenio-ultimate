// Port of kotlin-source/Arabic/syria.kt
// (class SyriaLiveProvider, display name "SyriaLive").
//
// Faithfully ported: getMainPage (live matches from d.syrlive.com +
// news cards), search (?s=), load (match-info table vs article),
// loadLinks (iframe -> AlbaPlayerControl base64 payload or Clappr source,
// plus .video-serv links via extractStream).
//
// Port-arounds:
// - Kotlin M3u8Helper.generateM3u8 => TS direct m3u8/mp4 StreamResult
//   (no variant-playlist expansion; single stream per payload).
// - android.util.Base64 => Buffer.from(..., 'base64').
// - loadExtractor => extractStream with warn+skip on UnsupportedHostError.

import axios from 'axios';
import * as cheerio from 'cheerio';
import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'SyriaLiveProvider';
const PROVIDER_NAME = 'SyriaLive';

const MAIN_URL = 'https://www.syrlive.com';
const MATCHES_URL = 'https://d.syrlive.com/';
const TIMEOUT = 10000;
const UA =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

function fixUrl(url: string | undefined, base: string = MAIN_URL): string {
  if (!url) return base;
  const s = url.trim();
  if (s.startsWith('//')) return `https:${s}`;
  if (!s.startsWith('http')) return `${base}${s.startsWith('/') ? '' : '/'}${s}`;
  return s;
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await axios.get<string>(url, {
    headers: { 'User-Agent': UA, Referer: referer ?? 'https://www.google.com/' },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getMainPage(_page = 1): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(MATCHES_URL));
  const results: MediaResult[] = [];
  $('.match-container').each((_, el) => {
    const rightTeam = $(el).find('.right-team .team-name').first().text().trim();
    const leftTeam = $(el).find('.left-team .team-name').first().text().trim();
    const href = $(el).find('a').first().attr('href');
    if (!rightTeam || !leftTeam || !href) return;
    const result = $(el).find('.result').first().text().trim() || 'VS';
    const poster =
      $(el).find('.right-team img').first().attr('data-src') ||
      $(el).find('.right-team img').first().attr('src');
    results.push({
      name: `${rightTeam} ${result} ${leftTeam}`,
      url: fixUrl(href),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Live',
      poster: poster ? fixUrl(poster) : undefined,
    });
  });
  $('.AY-PItem').each((_, el) => {
    const titleEl = $(el).find('.AY-PostTitle a').first();
    const title = titleEl.text().trim();
    const href = titleEl.attr('href');
    if (!title || !href) return;
    const poster =
      $(el).find('img').first().attr('data-src') || $(el).find('img').first().attr('src');
    results.push({
      name: title,
      url: fixUrl(href),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? fixUrl(poster) : undefined,
    });
  });
  return results;
}

async function search(query: string): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/?s=${encodeURIComponent(query)}`));
  const results: MediaResult[] = [];
  $('.AY-PItem').each((_, el) => {
    const titleEl = $(el).find('.AY-PostTitle a').first();
    const title = titleEl.text().trim();
    const href = titleEl.attr('href');
    if (!title || !href) return;
    const poster = $(el).find('img').first().attr('data-src');
    results.push({
      name: title,
      url: fixUrl(href),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Movie',
      poster: poster ? fixUrl(poster) : undefined,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  const $ = cheerio.load(await fetchHtml(url));
  const title = $('.EntryTitle').first().text().trim() || 'No Title';
  const poster =
    $("meta[property='og:image']").first().attr('content') ||
    $('.teamlogo').first().attr('data-src');
  const rows = $('.AY-MatchInfo table tr').toArray();
  let description: string | undefined;
  if (rows.length > 0) {
    const parts: string[] = [];
    for (const row of rows) {
      const key = $(row).find('th').text().trim();
      const value = $(row).find('td').text().trim();
      if (key && value) parts.push(`${key}: ${value}`);
    }
    description = parts.join('\n') || undefined;
  } else {
    description = $('.entry-content p').text().trim() || undefined;
  }
  return {
    url,
    title,
    description,
    poster: poster ? fixUrl(poster) : undefined,
    data: url,
    type: url.includes('/matches/') || rows.length > 0 ? 'Live' : 'Movie',
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const streams: StreamResult[] = [];
  try {
    const $ = cheerio.load(await fetchHtml(data));
    const iframeSrc = $('.entry-content iframe').first().attr('src');
    if (iframeSrc) {
      const playerUrl = fixUrl(iframeSrc);
      const playerHtml = await fetchHtml(playerUrl, data);
      const albaMatch = /AlbaPlayerControl\('([^']+)'/.exec(playerHtml);
      if (albaMatch?.[1]) {
        try {
          const streamUrl = Buffer.from(albaMatch[1], 'base64').toString('utf-8').trim();
          if (streamUrl) {
            streams.push({
              url: streamUrl,
              quality: 'Unknown',
              type: streamUrl.includes('.m3u8') ? 'hls' : 'mp4',
              headers: {
                'User-Agent': UA,
                Referer: playerUrl,
                Origin: 'https://player.syria-player.live',
                Accept: '*/*',
              },
              subtitles: [],
              provider: PROVIDER_ID,
            });
          }
        } catch {
          // Ignore undecodable payloads.
        }
      } else if (playerHtml.includes('Clappr.Player')) {
        const clapprMatch = /source\s*:\s*"([^"]+)"/.exec(playerHtml);
        const streamUrl = clapprMatch?.[1];
        if (streamUrl) {
          streams.push({
            url: streamUrl,
            quality: 'Unknown',
            type: streamUrl.includes('.m3u8') ? 'hls' : 'mp4',
            headers: { 'User-Agent': UA, Referer: playerUrl },
            subtitles: [],
            provider: PROVIDER_ID,
          });
        }
      }
    }
    const extraLinks = $('.video-serv a')
      .toArray()
      .map((el) => $(el).attr('href'))
      .filter((h): h is string => !!h && h.trim().length > 0);
    for (const href of extraLinks) {
      try {
        const extracted = await extractStream(fixUrl(href), data);
        for (const s of extracted) streams.push({ ...s, provider: PROVIDER_ID });
      } catch {
        console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${href}`);
      }
    }
  } catch {
    // Return whatever was collected.
  }
  return streams;
}

export const syriaScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'ar',
  types: ['Live', 'Movie'],
  getMainPage,
  search,
  load,
  loadLinks,
};
