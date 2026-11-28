// Port of kotlin-source/Multi/Animejara.kt
// (class Animejara, display name "Animejara").
//
// Faithfully ported: getMainPage (/inicio episode cards + /catalogo cards),
// search (/catalogo/?q=), load (/episode/ URL normalisation,
// TEMPORADAS_DATA seasons JSON => S/E episodes), loadLinks
// (#reproductor-wrapper iframe => player page => playVideo("url")
// onclick entries via extractStream).
//
// Port-arounds:
// - Kotlin loadExtractor(...) => TS extractStream(...); unsupported hosts
//   are caught, warned, and skipped.
// - Kotlin amap(...) => TS sequential for-loop with try/catch.
// - Score/ShowStatus from load(): LoadResult has no such fields, dropped.
// - OVA maps to TS type 'Anime' (no OVA in the TS MediaType union).
// - TS getMainPage(page?) flattens the "Episodios nuevos" (/inicio)
//   section only; the catalog/genre sections have no TS equivalent
//   (getMainPage takes no section).

// CF-protected site (confirmed Cloudflare JS challenge 2026-10-07):
// requiresCloudflare: true, all GETs go through cfFetch from
// src/cloudflare/fetch.js instead of axios.get.
import * as cheerio from 'cheerio';
import { cfFetch } from '../../cloudflare/fetch.js';
import type { Episode, LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';

const PROVIDER_ID = 'Animejara';
const PROVIDER_NAME = 'Animejara';

const MAIN_URL = 'https://animejara.com';
const TIMEOUT = 10000;

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
};

interface EpisodeData {
  numero_episodio?: string;
  poster_episodio?: string;
  nombre_episodio?: string;
}

interface SeasonData {
  numero_temporada?: number;
  episodios?: EpisodeData[];
}

function resolveUrl(href: string | undefined, base: string): string {
  if (!href) return base;
  try {
    return new URL(href.trim(), base).href;
  } catch {
    return href;
  }
}

function speImageSrc(img: { attr(n: string): string | undefined }): string | undefined {
  const src = img.attr('data-src')?.trim() || img.attr('src')?.trim();
  return src ? resolveUrl(src, MAIN_URL) : undefined;
}

async function fetchHtml(url: string, referer?: string): Promise<string> {
  const res = await cfFetch(url, {
    headers: {
      ...HEADERS,
      Referer: referer ?? `${MAIN_URL}/`,
    },
    timeout: TIMEOUT,
    responseType: 'text',
  });
  return typeof res.data === 'string' ? res.data : String(res.data ?? '');
}

async function getMainPage(): Promise<MediaResult[]> {
  const $ = cheerio.load(await fetchHtml(`${MAIN_URL}/inicio`));
  const results: MediaResult[] = [];
  $('div.anime-grid a.ep-card').each((_, el) => {
    const card = $(el);
    const title = card.find('div.ep-info div.ep-name').first().text().trim();
    const href = card.attr('href');
    if (!href || !title) return;
    const epTag = card.find('div.ep-poster-wrap span.ep-tag').first().text().trim();
    const poster = speImageSrc(card.find('div.ep-poster-wrap img').first());
    results.push({
      name: epTag ? `${title} - ${epTag}` : title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Anime',
      poster,
    });
  });
  return results;
}

async function search(query: string, page = 1): Promise<MediaResult[]> {
  const url =
    page <= 1
      ? `${MAIN_URL}/catalogo/?q=${encodeURIComponent(query)}`
      : `${MAIN_URL}/catalogo/?q=${encodeURIComponent(query)}&paged=${page}`;
  const $ = cheerio.load(await fetchHtml(url));
  const results: MediaResult[] = [];
  $('div.anime-grid div.anime-card-wrapper').each((_, el) => {
    const card = $(el);
    const link = card.find('a.anime-card').first();
    const href = link.attr('href');
    const title = card.find('h3.card-title').first().text().trim();
    if (!href || !title) return;
    const poster = speImageSrc(card.find('div.card-poster-wrapper img.card-poster').first());
    results.push({
      name: title,
      url: resolveUrl(href, MAIN_URL),
      provider: PROVIDER_ID,
      providerName: PROVIDER_NAME,
      type: 'Anime',
      poster,
    });
  });
  return results;
}

async function load(url: string): Promise<LoadResult> {
  let cleanUrl = url;
  if (url.includes('/episode/')) {
    const slug = url
      .replace(/\/$/, '')
      .split('/episode/')[1]
      ?.replace(/-\d+x\d+$/, '');
    if (slug) cleanUrl = resolveUrl(`/anime/${slug}`, MAIN_URL);
  }

  const $ = cheerio.load(await fetchHtml(cleanUrl, cleanUrl));
  const title = $('h1.anime-title-desktop, h1.anime-title-mobile').first().text().trim();
  if (!title) throw new Error(`[${PROVIDER_ID}] no title found at ${cleanUrl}`);
  const poster = $('div.poster-container img.main-poster-img').first().attr('src')?.trim() || undefined;
  const plot = $('div.anime-sinopsis-contenedor div').first().text().trim() || undefined;
  const yearText = $('div.anime-bottom-bar div.stat-item:has(i.fa-calendar-alt) span').first().text().trim();

  const scripts = $('script')
    .toArray()
    .map((el) => $(el).html() ?? '');
  const slug =
    scripts
      .map((script) => /const\s+ANIME_SLUG\s*=\s*'([^']+)'/.exec(script)?.[1])
      .find((s): s is string => !!s) ??
    cleanUrl.replace(/\/$/, '').split('/').pop() ??
    '';
  const jsonRaw = scripts
    .map((script) => /const\s+TEMPORADAS_DATA\s*=\s*(\[[\s\S]*?\]);/.exec(script)?.[1])
    .find((s): s is string => !!s);

  const episodes: Episode[] = [];
  if (jsonRaw) {
    let seasons: SeasonData[] = [];
    try {
      seasons = JSON.parse(jsonRaw) as SeasonData[];
    } catch {
      seasons = [];
    }
    for (const season of seasons) {
      const sNum = season.numero_temporada ?? 1;
      for (const ep of season.episodios ?? []) {
        const epNum = parseInt(ep.numero_episodio ?? '', 10);
        if (!epNum) continue;
        episodes.push({
          season: sNum,
          episode: epNum,
          name: ep.nombre_episodio?.trim() || `Temporada ${sNum} - Episodio ${epNum}`,
          url: resolveUrl(`/episode/${slug}-${sNum}x${epNum}/`, MAIN_URL),
          data: resolveUrl(`/episode/${slug}-${sNum}x${epNum}/`, MAIN_URL),
        });
      }
    }
  }

  return {
    url: cleanUrl,
    title,
    description: plot,
    poster: poster ? resolveUrl(poster, cleanUrl) : undefined,
    year: yearText ? parseInt(yearText, 10) : undefined,
    data: cleanUrl,
    type: 'Anime',
    episodes,
  };
}

async function loadLinks(data: string): Promise<StreamResult[]> {
  const $ = cheerio.load(await fetchHtml(data, data));
  const iframeSrc = $('div#reproductor-wrapper iframe#iframe-video').first().attr('src')?.trim();
  if (!iframeSrc) return [];
  const fixedUrl = resolveUrl(iframeSrc, data);

  const player = cheerio.load(await fetchHtml(fixedUrl, data));
  const rawUrls: string[] = [];
  player('ul#logo-list li[onclick]').each((_, el) => {
    const rawUrl = /playVideo\(["']\s*(https?:\/\/[^"'\s]+)/.exec(player(el).attr('onclick') ?? '')?.[1];
    if (rawUrl) rawUrls.push(rawUrl);
  });

  const streams: StreamResult[] = [];
  for (const rawUrl of rawUrls) {
    try {
      const extracted = await extractStream(rawUrl, fixedUrl);
      for (const stream of extracted) {
        streams.push({ ...stream, provider: PROVIDER_ID });
      }
    } catch {
      console.warn(`[${PROVIDER_ID}] unsupported host, skipping: ${rawUrl}`);
    }
  }
  return streams;
}

export const animejaraScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'mx',
  types: ['Anime'],
  requiresCloudflare: true,
  getMainPage,
  search,
  load,
  loadLinks,
};
