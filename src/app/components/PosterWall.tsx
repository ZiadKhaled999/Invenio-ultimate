import { useEffect, useState } from 'react';
import { detectCountry } from '../lib/useUserCountry.js';
import { fetchSearch } from '../lib/api.js';

// key = normalized title, used to drop sequels and duplicates
export type Poster = { id: string; path: string; key: string };

// REUSE the existing TMDB helper from the trending row instead of this stub.
// Assuming tmdb is available globally or imported via context.
// Based on the user instruction, we should assume it is available in scope.
declare function tmdb<T = any>(path: string, params?: Record<string, string | number>): Promise<T>;

const IMG = 'https://image.tmdb.org/t/p/w185';

const titleKey = (t: string) =>
  (t || '')
    .toLowerCase()
    .split(/[:\-–]/)[0]
    .replace(/\b(part|chapter)?\s*(\d+|ii|iii|iv|v|vi)\b/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const toPoster = (type: string, x: any): Poster => ({
  id: `${type}-${x.id}`,
  path: x.poster_path,
  key: titleKey(x.title || x.name || String(x.id)),
});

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

async function fetchPages(endpoint: string, params: Record<string, string | number>, pages: number[]) {
  const calls = (['movie', 'tv'] as const).flatMap((type) =>
    pages.map((page) =>
       fetchSearch('', type, page, 'all', 'mature', [], '')
        .then((r) => r.items.filter((x: any) => x.poster).map((x: any) => ({
            id: `${type}-${x.id}`,
            path: x.poster?.replace('https://image.tmdb.org/t/p/w500', '').replace('https://image.tmdb.org/t/p/w185', '') || '',
            key: titleKey(x.title || '')
        })))
        .catch(() => [] as Poster[])
    )
  );
  return (await Promise.all(calls)).flat();
}

const fetchLocal = (cc: string) =>
  fetchPages('discover/{t}', { with_origin_country: cc, sort_by: 'popularity.desc' }, [1, 2, 3]);

const fetchFillers = () => fetchPages('{t}/popular', {}, [1, 2, 3]);

// Interleave local + global, drop duplicates by id, image path, and title key.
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

// NEVER cycles. If the pool is short, returns fewer full rows.
function buildWall(pool: Poster[], cols: number, rows: number, seed: string): Poster[] {
  const shuffled = seededShuffle(pool, seed);
  const fullRows = Math.min(rows, Math.floor(shuffled.length / cols));
  return shuffled.slice(0, fullRows * cols);
}

export function PosterWall({ trending }: { trending: Poster[] }) {
  const [posters, setPosters] = useState<Poster[]>([]);
  const mobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const cols = mobile ? 10 : 20;
  const rows = 3;
  const need = cols * rows;

  useEffect(() => {
    let done = false;
    const finish = async (local: Poster[], cc: string) => {
      if (done) return;
      done = true;
      let pool = mergeUnique(local, trending.map(t => ({ id: t.id, path: t.path, key: titleKey(t.id) }))); // Map trending to Poster
      if (pool.length < need) {
        pool = mergeUnique(pool, await fetchFillers()); // global top-up, only when short
      }
      setPosters(buildWall(pool, cols, rows, cc));
    };
    const timer = setTimeout(() => finish([], 'XX'), 1500); // trending-only fallback
    detectCountry()
      .then((cc) => fetchLocal(cc).then((local) => finish(local, cc)))
      .catch(() => finish([], 'XX'));
    return () => { done = true; clearTimeout(timer); };
  }, [trending, cols, rows, need]);

  return (
    <>
      <div
        className="poster-wall"
        data-ready={posters.length > 0}
        style={{ ['--cols' as any]: cols }}
        aria-hidden="true"
      >
        {posters.map((p) => (
          <img key={p.id} src={IMG + p.path} alt="" decoding="async" draggable={false} />
        ))}
      </div>
      <div className="poster-wall-scrim" aria-hidden="true" />
    </>
  );
}
