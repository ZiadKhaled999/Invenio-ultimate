import { useEffect, useState } from 'react';
import { TiltedGridHero } from './TiltedGridHero.js';

export type Poster = { id: string; path: string; key: string };

async function detectCountry(): Promise<string> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2000);
    const res = await fetch('https://api.country.is/', { signal: ctrl.signal });
    clearTimeout(timer);
    const { country } = await res.json();
    if (/^[A-Z]{2}$/.test(country)) return country;
  } catch {}
  const region = navigator.language?.split('-')[1]?.toUpperCase();
  return /^[A-Z]{2}$/.test(region || '') ? region! : 'US';
}

const titleKey = (t: string) =>
  (t || '')
    .toLowerCase()
    .split(/[:\-–]/)[0]
    .replace(/\b(part|chapter)?\s*(\d+|ii|iii|iv|v|vi)\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seedStr: string): T[] {
  let seed = 0;
  for (const ch of seedStr) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rnd = mulberry32(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function fetchPages(pages: number[]) {
  const calls = (['movie', 'tv'] as const).flatMap((type) =>
    pages.map(async (page) => {
      try {
        const res = await fetch(`/api/search?q=&provider=${type}&page=${page}&category=all&audience=mature`);
        const r = await res.json();
        return (r.items || []).filter((x: any) => x.poster).map((x: any) => ({
          id: `${type}-${x.id}`,
          path: x.poster || '',
          key: titleKey(x.title || '')
        }));
      } catch {
        return [] as Poster[];
      }
    })
  );
  return (await Promise.all(calls)).flat();
}

function mergeUnique(local: Poster[], global: Poster[]): Poster[] {
  const ids = new Set<string>(), paths = new Set<string>(), keys = new Set<string>();
  const out: Poster[] = [];
  const max = Math.max(local.length, global.length);
  for (let i = 0; i < max; i++) {
    for (const p of [local[i], global[i]]) {
      if (!p?.path || ids.has(p.id) || paths.has(p.path) || (p.key && keys.has(p.key))) continue;
      ids.add(p.id); paths.add(p.path); if (p.key) keys.add(p.key);
      out.push(p);
    }
  }
  return out;
}

export function PosterWall({ trending }: { trending: Poster[] }) {
  const [posters, setPosters] = useState<Poster[]>([]);

  useEffect(() => {
    let done = false;
    const finish = async (local: Poster[], cc: string) => {
      if (done) return;
      done = true;
      let pool = mergeUnique(local, trending.map((t: any) => ({ id: t.id, path: t.poster || t.path || '', key: titleKey(t.title || t.id) })));
      if (pool.length < 12) {
        const fillers = await fetchPages([1, 2]);
        pool = mergeUnique(pool, fillers);
      }
      setPosters(seededShuffle(pool, cc).slice(0, 12));
    };
    const timer = setTimeout(() => finish([], 'XX'), 1500);
    detectCountry()
      .then((cc) => fetchPages([1, 2]).then((local) => finish(local, cc)))
      .catch(() => finish([], 'XX'));
    return () => { done = true; clearTimeout(timer); };
  }, [trending]);

  const images = posters.length > 0
    ? posters.map(p => ({ src: p.path, alt: p.key }))
    : [
        { src: "https://image.tmdb.org/t/p/w500/qNBAXBIQlnOThrVvA6mA2B5ggV6.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/wrguBPXF1DFFgPEKNDPKQSUCms5.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/dzBTzeSKKeeIg60K4b7bT9gE263.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/wWba3TaojhK7NdycRhoQpsG0FaH.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/z1p34vh7dEOnLDMACztflUVFNY0.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/kDp1vUBnMpe8akTvrJl3APL1Bn4.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/pFlaoHTZeyNkG83vxsAJiGzfSsa.jpg", alt: "Movie poster" },
        { src: "https://image.tmdb.org/t/p/w500/uxzzxijgPIY7slzFvMotPv8wjKA.jpg", alt: "Movie poster" }
      ];

  return (
    <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
      <TiltedGridHero
        images={images}
        speed={5}
        tileHeight={65}
        aspectRatio={2/3}
        gap={4}
        axis={50}
        curve={60}
        fade={10}
        className="w-full h-full"
      />
      <div className="poster-wall-scrim" aria-hidden="true" />
    </div>
  );
}
