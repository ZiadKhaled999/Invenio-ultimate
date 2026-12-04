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
