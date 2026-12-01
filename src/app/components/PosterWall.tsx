import { useEffect, useState } from 'react';
import { TiltedGridHero, type TiltedGridImage } from '../../components/ui/tilted-grid-hero.js';
import { detectCountry } from '../lib/useUserCountry.js';
import { fetchSearch } from '../lib/api.js';
import type { MediaItem } from '../types.js';

/* The landing hero's background band. A curved row of TMDB artwork streams
   across the hero behind the headline and sign-up form; the scrim keeps the
   copy legible. The band itself is decorative, so it is hidden from
   assistive tech. */

const MAX_TILES = 16;
const PAGES = [1, 2];

/** Stable key for a title, so sequels/duplicates don't eat up the band. */
function titleKey(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .split(/[:\-–]/)[0]
    .replace(/\b(part|chapter)?\s*(\d+|ii|iii|iv|v|vi)\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  let seed = 0;
  for (const ch of seedStr) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rnd = mulberry32(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Backdrops make the most cinematic tiles; posters are the fallback. */
function artFor(item: MediaItem): string {
  const src = item.banner || item.poster || '';
  if (!src) return '';
  return src.replace(/\/t\/p\/(original|w\d+)\//, `/t/p/w780/`);
}

function buildImages(items: MediaItem[], seedStr: string): TiltedGridImage[] {
  const ids = new Set<string>();
  const keys = new Set<string>();
  const srcs = new Set<string>();
  const out: TiltedGridImage[] = [];

  for (const item of seededShuffle(items, seedStr)) {
    const src = artFor(item);
    if (!src || ids.has(item.id) || srcs.has(src)) continue;
    const key = titleKey(item.title);
    if (key && keys.has(key)) continue;
    ids.add(item.id);
    srcs.add(src);
    if (key) keys.add(key);
    out.push({ src, alt: item.title });
    if (out.length >= MAX_TILES) break;
  }

  return out;
}

async function loadPool(country: string): Promise<MediaItem[]> {
  const calls = PAGES.flatMap((page) => [
    fetchSearch('', 'movie', page, 'all', 'mature', [], country),
    fetchSearch('', 'series', page, 'all', 'mature', [], country),
  ]);
  const results = await Promise.all(calls.map((call) => call.catch(() => null)));
  return results.flatMap((res) => res?.items ?? []);
}

export function PosterWall({ seed = [] }: { seed?: MediaItem[] }) {
  const [images, setImages] = useState<TiltedGridImage[]>([]);

  // Show the hero's own trending titles immediately while the wider pool
  // loads, so the band is never late to the first paint.
  useEffect(() => {
    if (seed.length === 0) return;
    setImages((prev) => (prev.length > 0 ? prev : buildImages(seed, 'seed')));
  }, [seed]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const country = await detectCountry().catch(() => 'US');
      if (cancelled) return;

      let pool = await loadPool(country);
      if (cancelled) return;

      let built = buildImages(pool, country);
      // A small region can have a thin catalog: top up with the global feed.
      if (built.length < MAX_TILES) {
        const global = await loadPool('');
        if (cancelled) return;
        pool = [...pool, ...global];
        built = buildImages(pool, country);
      }

      if (!cancelled && built.length > 0) setImages(built);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (images.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      <TiltedGridHero
        images={images}
        speed={4}
        tileHeight={42}
        aspectRatio={16 / 9}
        gap={6}
        axis={52}
        curve={80}
        fade={12}
        className="h-full w-full"
      />
      <div className="poster-wall-scrim" aria-hidden="true" />
    </div>
  );
}
