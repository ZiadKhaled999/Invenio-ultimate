import { CLOUDFLARE_CAPABILITY } from './capability.js';

const CACHE_PATH = `${process.cwd()}/node_modules/.cache/invenio-cf-cookies.json`;
const dirOf = (p: string): string => p.slice(0, p.lastIndexOf('/'));
const DEFAULT_TTL_MS = 30 * 60 * 1000;

interface CacheEntry {
  cookies: Record<string, string>;
  expiresAtMs: number;
}

export function hostOf(url: string): string {
  return new URL(url).host;
}

/**
 * Lazy fs facade. Only imported when the runtime can persist. On Workers /
 * Vercel Edge / Deno Deploy, every method is a no-op so the cookie jar runs
 * purely in-memory without pulling node:fs into the module graph.
 */
interface FsFacade {
  existsSync(p: string): boolean;
  mkdirSync(p: string, opts: { recursive: boolean }): void;
  readFileSync(p: string, enc: string): string;
  writeFileSync(p: string, data: string): void;
}

let fsPromise: Promise<FsFacade | null> | null = null;

async function getFs(): Promise<FsFacade | null> {
  if (CLOUDFLARE_CAPABILITY !== 'full') return null;
  if (fsPromise === null) {
    fsPromise = import('node:fs')
      .then((m) => ({
        existsSync: m.existsSync,
        mkdirSync: m.mkdirSync,
        readFileSync: m.readFileSync as FsFacade['readFileSync'],
        writeFileSync: m.writeFileSync,
      }))
      .catch(() => null);
  }
  return fsPromise;
}

export class CookieJar {
  private entries = new Map<string, CacheEntry>();

  constructor() {
    // Hydration is now async and lazy. Callers don't await — the first
    // get() call triggers hydration and uses whatever is available.
    void this.hydrate();
  }

  private async hydrate(): Promise<void> {
    const fs = await getFs();
    if (fs === null) return;
    try {
      if (!fs.existsSync(CACHE_PATH)) return;
      const raw = fs.readFileSync(CACHE_PATH, 'utf8');
      const data = JSON.parse(raw) as Record<string, CacheEntry>;
      const now = Date.now();
      for (const [host, entry] of Object.entries(data)) {
        if (entry && typeof entry.expiresAtMs === 'number' && entry.expiresAtMs > now) {
          this.entries.set(host, entry);
        }
      }
    } catch {
      // best-effort: start empty
    }
  }

  private async persist(): Promise<void> {
    const fs = await getFs();
    if (fs === null) return;
    try {
      fs.mkdirSync(dirOf(CACHE_PATH), { recursive: true });
      fs.writeFileSync(CACHE_PATH, JSON.stringify(Object.fromEntries(this.entries)));
    } catch {
      // best-effort only
    }
  }

  get(host: string): Record<string, string> | undefined {
    const entry = this.entries.get(host);
    if (!entry) return undefined;
    if (entry.expiresAtMs <= Date.now()) {
      this.entries.delete(host);
      return undefined;
    }
    return entry.cookies;
  }

  set(host: string, cookies: Record<string, string>, ttlMs: number = DEFAULT_TTL_MS): void {
    this.entries.set(host, { cookies, expiresAtMs: Date.now() + ttlMs });
    void this.persist();
  }

  has(host: string): boolean {
    const cookies = this.get(host);
    return cookies !== undefined && 'cf_clearance' in cookies;
  }

  /** Remove all entries (mainly for tests). */
  clear(): void {
    this.entries.clear();
    void this.persist();
  }
}

export const cfCookies = new CookieJar();
