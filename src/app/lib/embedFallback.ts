import type { MediaItem, StreamInfo, Episode } from '../types.js';
import { isAnimeMedia } from '../../shared/anime.js';

/**
 * TMDB ids map directly onto BingeAPI embed URLs. Used when the stream API
 * returns nothing or fails entirely, so playback never dies on an empty list.
 * Anime titles are routed to AnimeEmbed by the stream resolver and skipped here.
 */
export function buildBingeapiFallback(
  media: MediaItem,
  episode?: Episode | null
): StreamInfo | null {
  const rawAniMatch = String(media.id).trim().match(/^(?:anilist-)?(\d+)$/i);
  if ((media.provider === 'anilist' || String(media.id).toLowerCase().startsWith('anilist-')) && rawAniMatch) {
    const numId = parseInt(rawAniMatch[1], 10);
    if (Number.isSafeInteger(numId) && numId > 0) {
      const epNum = episode?.episodeNumber || episode?.number || 1;
      const u = new URL(`/embed/ani/${numId}/${epNum}`, 'https://animeembed.com');
      const q = new URLSearchParams({
        track: 'sub',
        autoPlay: '1',
        autoSkip: '1',
        accent: 'e50914',
        captionColor: 'ffffff',
      });
      const rawLogo = typeof media.logo === 'string' ? media.logo.trim() : '';
      if (rawLogo.startsWith('https://') && rawLogo.length <= 512 && !rawLogo.toLowerCase().includes('invenio-logo')) {
        q.set('logo', rawLogo);
        q.set('logoPos', 'bl');
      }
      if (media.title) {
        const cleanTitle = media.title.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 100);
        if (cleanTitle) q.set('title', cleanTitle);
      }
      u.search = q.toString();
      return {
        title: 'AnimeEmbed · Server 1 (AniList)',
        url: u.href,
        quality: 'Auto',
        type: 'iframe',
        format: 'iframe',
        provider: 'animeembed',
      };
    }
  }

  if (isAnimeMedia(media)) return null;
  const rawId = String(media.id)
    .replace(/^tmdb-(movie|tv)-/, '')
    .replace(/^tmdb-/, '')
    .trim();
  if (!/^\d+$/.test(rawId)) return null;

  const isTv = media.type === 'series' || Boolean(episode);
  const season = episode?.seasonNumber || 1;
  const epNum = episode?.episodeNumber || episode?.number || 1;
  const path = isTv
    ? `https://bingeapi.st/embed/tv/${rawId}/${season}/${epNum}`
    : `https://bingeapi.st/embed/movie/${rawId}`;

  return {
    title: 'BingeAPI Stream',
    url: `${path}?color=ff0006&bg=d02f2f&servers=91,92,82,88,84,93,87,86,85,94,80,81`,
    quality: 'Auto',
    type: 'iframe',
    format: 'iframe',
    provider: 'bingeapi',
  };
}
