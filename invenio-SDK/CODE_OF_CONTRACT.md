# Code of Contract

> **Purpose:** This document is the single source of truth for any agent working on the Invenio-SDK (aka "Nvenu SDK") project. It captures the project's mission, architecture, TypeScript contracts, Kotlin-to-TypeScript porting methodology, and agent instructions. Everything below must be true before, during, and after any change to the codebase.

---

## 1. Project Mission

**Invenio-SDK** is a TypeScript/Node.js ESM SDK that ports the **CloudStream Android Kotlin** provider ecosystem (133 in-scope providers across 6 supported languages: Arabic, Brazilian, English, German, Hindi, Multi) into TypeScript. The SDK enables streaming content discovery and playback across ~130 providers covering 6 languages. (Indonesian, Italian, Ukrainian, Bangladeshi, Vietnamese — 148 files — have been removed from `kotlin-source/` and are out of scope.)

Key constraints:
- **Kotlin source (`kotlin-source/`) is read-only reference** — never import from it at runtime.
- **No Android dependencies** (no `android.*`, `kotlinx.coroutines`, `com.lagradost.*`, `com.fasterxml.jackson.*`, `org.jsoup.*`, `com.horis.cncverse.*`, or closed-source extractor packs).
- **No API keys in source** — secrets come from environment variables (`process.env`).

---

## 2. Git History & Project Evolution

The project was built in 7 commits over a single day (Oct 6, 2026) by a single author (`weroperking` / Mohamed Khaled):

| Commit | Purpose |
|--------|---------|
| `54d85e9` — Initial commit | Empty README. |
| `002673c` — Kotlin Provider Code | 288 Kotlin provider files imported as the reference base (96,853 lines). |
| `15b56e9` — Move provider files | Reorganized 288 Kotlin files into `kotlin-source/<Language>/` folders; deleted root copies. |
| `1b2c036` — Phase 3 TypeScript implementation | **Core infrastructure created:** `src/types/index.ts`, `src/scrapers/index.ts`, `src/core/`, `src/extractors/`, first 11 TS providers (English + Brazilian), test suite (contract, unit, e2e), `tsconfig.json`, `vitest.config.ts`. Deleted 288 Kotlin files from `src/` (they belong in `kotlin-source/`). 327 files changed. |
| `8e2c6b4` — Implementation brief | Added `plans/phase2-solver-plus-phase5-tier2.md` and `Nextchat.md` (roadmap planning). |
| `140383f` — Cloudflare solver | Implemented `src/cloudflare/` (`solver.ts`, `fetch.ts`, `cookies.ts`, `index.ts`) + solver tests. |
| `5883f06` — Hindi providers | Added 7 Hindi TS providers (CineStream, CineTmdb, MoviesDrive, Moviesmod, VegaMovies) + registry update. 10 files changed. |

**Current state:** 53 registered providers (9 English + 11 Brazilian + 26 German + 7 Hindi), 7 extractors (streamtape, doodstream, filemoon, voe, vidhide, vidmoly, streamwish), Cloudflare solver infrastructure.

---

## 3. Architecture Overview

### 3.1 Layer Diagram

```
┌─────────────────────────────────────────────────────────┐
│                    User / Application                    │
└─────────────────────────────────────────────────────────┘
                          │
                   ┌──────┴──────┐
                   │  Invenio    │  (src/core/Invenio.ts — facade)
                   │  Facade     │
                   └──────┬──────┘
        ┌────────┬──────────┼──────────┬──────────┐
        │        │          │          │          │
        ▼        ▼          ▼          ▼          ▼
   ┌────────┐ ┌────────┐ ┌───────┐ ┌──────────┐ ┌──────────────┐
   │Router  │ │Stream  │ │Repository│ │Plugin    │ │SCRAPER_REGISTRY│
   │(search)│ │Resolver│ │Manager  │ │Registry  │ │(src/scrapers/) │
   └────────┘ ┌────────┘ └────────┘ └──────────┘ └──────────────┘
              │     │
              ▼     ▼
     ┌────────┐ ┌──────────┐
     │Provider│ │Extractor │
     │Scraper │ │ (host)   │
     │(search,│ │          │
     │ load,  │ └──────────┘
     │ loadLinks)│
     └────────┘

   src/providers/<Lang>/<Name>.ts  →  src/extractors/<host>.ts
```

### 3.2 Data Flow: search → getDetails → getStreams

```typescript
// 1. Search across all matching providers (parallel, timeout-isolated, deduplicated)
const results = await sdk.search({ query: 'Godfather', type: 'Movie', language: 'en' });
//    → ProviderRouter.searchAll() fan-outs → each scraper.search() → MediaResult[]
//    → deduped by URL

// 2. Load details for a specific result
const details = await sdk.getDetails({ url: results[0].url, provider: results[0].provider });
//    → scraper.load(url) → LoadResult
//    → LoadResult.data is a JSON string (or bare URL for movies)
//    → LoadResult.episodes[] exists for TvSeries

// 3. Resolve streams (optionally with season/episode for series)
const streams = await sdk.getStreams({
  data: details.data,      // passed from LoadResult.data
  provider: results[0].provider,
  season: 1,
  episode: 2,
});
//    → StreamResolver.resolve() → scraper.loadLinks(data, season, episode) → StreamResult[]
//    → sorted by quality descending

// 4. Convenience: one call that chains the above
const watchResult = await sdk.watch({ query: 'Godfather', type: 'Movie' });
//    → returns { stream: StreamResult, subtitles: Subtitle[] } | null
```

### 3.3 Core Components

| Component | File | Responsibility |
|-----------|------|----------------|
| `Invenio` | `src/core/Invenio.ts` | Facade: `search`, `getDetails`, `getStreams`, `watch`, `getTrending`, `getProviders`, `getStatus`, `getSubtitles`. |
| `ProviderRouter` | `src/core/ProviderRouter.ts` | Parallel `searchAll` with per-provider 8s timeout, `allSettled` failure isolation, URL dedup. `searchOne` for single-provider search. |
| `StreamResolver` | `src/core/StreamResolver.ts` | Calls `scraper.loadLinks()` with timeout, sorts results via `sortByQuality()`. |
| `RepositoryManager` | `src/core/RepositoryManager.ts` | Fetches CloudStream repo JSON listings, aggregates plugin metadata with TTL caching. |
| `PluginRegistry` | `src/core/PluginRegistry.ts` | In-memory plugin metadata store with filtering by language/type. |
| `SCRAPER_REGISTRY` | `src/scrapers/index.ts` | `Record<string, ProviderScraper>` — the routing table. `validateRegistry()` checks shape compliance. |

---

## 4. TypeScript Contracts

All contracts live in **`src/types/index.ts`**.

### 4.1 `MediaType`

```typescript
type MediaType =
  | 'Movie'       // Kotlin: TvType.Movie
  | 'TvSeries'    // Kotlin: TvType.TvSeries
  | 'Anime'       // Kotlin: TvType.Anime
  | 'AsianDrama'  // Kotlin: TvType.AsianDrama
  | 'Documentary' // Kotlin: TvType.Documentary
  | 'Live'        // Kotlin: TvType.Live
  | 'Music'       // Kotlin: TvType.Music
  | 'Others';     // Kotlin: TvType.Others
```

> **Note:** `TvType.Torrent` (used by some Hindi meta-providers) has **no equivalent** in the TS union and is dropped.

### 4.2 Core Interfaces

```typescript
interface MediaResult {
  name: string;        // Display title
  url: string;         // Deep-link (can be JSON for ID-based providers)
  provider: string;    // MUST equal scraper.id
  providerName: string; // Human-readable name
  type: string;        // One of MediaType values
  poster?: string;
  year?: number;
  language?: string;
}

interface Episode {
  season: number;
  episode: number;
  name?: string;
  url?: string;         // Often mirrors data
  data?: string;        // JSON payload for loadLinks
}

interface Subtitle {
  url: string;          // Required (no nullable)
  lang: string;
  label: string;
  source: string;       // Provider name or 'OpenSubtitles'
}

interface LoadResult {
  url: string;
  title: string;
  description?: string;
  poster?: string;
  data: string;         // JSON payload passed to loadLinks (or bare URL for movies)
  type: string;         // 'Movie' | 'TvSeries' | 'Live' | ...
  episodes?: Episode[]; // Required for series, optional for movies
}

interface StreamResult {
  url: string;                    // Direct stream URL
  quality: string;               // e.g. '1080p', '720p', 'Auto', 'Unknown'
  type: 'hls' | 'mp4';           // HLS = .m3u8, MP4 = direct file
  headers: Record<string, string>; // Referer, User-Agent, Cookie, etc.
  subtitles: Subtitle[];
  provider: string;              // MUST equal scraper.id
}

interface ProviderScraper {
  id: string;            // Registry key, MUST match Kotlin class name (e.g. 'CineTmdbProvider')
  name: string;          // Display name
  language: string;      // ISO code (en, pt, hi, de, ar, ...)
  types: string[];       // Subset of MediaType
  search(query: string, page?: number): Promise<MediaResult[]>;
  load(url: string): Promise<LoadResult>;
  loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]>;
  getMainPage?(page?: number): Promise<MediaResult[]>;
}
```

### 4.3 Routing Rules

- `MediaResult.provider` and `StreamResult.provider` **must** equal the scraper `id`.
- Routing is by registry `id`: `searchOne`/`getDetails`/`getStreams` throw `"Unknown provider"` if the id is not in `SCRAPER_REGISTRY`.
- `StreamResolver.resolve` passes `season`/`episode` through to `loadLinks`.
- Unknown hosts in `extractStream` must throw `UnsupportedHostError` — **never return empty silently**.

### 4.4 `validateRegistry()` Contract

The contract test (`tests/contract/scraper.contract.test.ts`) validates:
- No duplicate registry keys
- Every scraper has: non-empty `id`, `name`, `language`; non-empty `types` array; `search`, `load`, `loadLinks` are functions.

---

## 5. Provider Porting Methodology

### 5.1 The Porting Pattern (Proven via 11 successful ports)

Each port follows this template:

```typescript
// 1. Header comment documenting source + port-arounds
import axios from 'axios';
import * as cheerio from 'cheerio';  // Only if the Kotlin uses Jsoup
import type { ... } from '../../types/index.js';
import { extractStream } from '../../extractors/index.js';  // Only if Kotlin uses loadExtractor

const MAIN_URL = 'https://example.com';
const UA = 'Mozilla/5.0 ...';
const TIMEOUT = 10000;
const PROVIDER_ID = 'ExampleProvider';   // MUST match Kotlin class name
const PROVIDER_NAME = 'Example';         // Display name

// 2. Helper functions (fixUrl, resolveUrl, parseSeasonEp, etc.)

async function getMainPage(page = 1): Promise<MediaResult[]> { ... }
async function search(query: string, page?: number): Promise<MediaResult[]> { ... }
async function load(url: string): Promise<LoadResult> { ... }
async function loadLinks(data: string, season?: number, episode?: number): Promise<StreamResult[]> { ... }

export const exampleScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie', 'TvSeries'],
  getMainPage,
  search,
  load,
  loadLinks,
};
```

### 5.2 Kotlin → TypeScript Mapping

| Kotlin | TypeScript | Notes |
|--------|-----------|-------|
| `app.get(url).document` | `axios.get(url, {responseType: 'text'})` + `cheerio.load(html)` | `document` = CheerioAPI `$` |
| `app.post(url, formData).document` | `axios.post(url, params.toString(), {headers: {'Content-Type': 'application/x-www-form-urlencoded'}})` + `cheerio.load(html)` | |
| Jsoup `element.select("selector")` | `$(el).find("selector")` or `$(selector)` | Cheerio has no `:matches()` pseudo-selector |
| `element.attr("href")` | `$(el).attr('href')` | Returns `string \| undefined` in TS |
| `element.text()` | `$(el).text()` | |
| `Jsoup.connect(url).get()` | `axios.get(url, {responseType: 'text'})` | |
| `newMovieSearchResponse(name, url, type)` | `MediaResult { name, url, type, provider, providerName }` | |
| `newMovieLoadResponse(...)` | `LoadResult { url, title, data, type, ... }` | |
| `newTvSeriesLoadResponse(...)` | `LoadResult { url, title, data, type: 'TvSeries', episodes }` | |
| `newEpisode(url) { this.season=S; this.episode=E }` | `Episode { season: S, episode: E, name, data, url }` | |
| `loadExtractor(url, ...) { callback(link) }` | `extractStream(url, referer)` returns `StreamResult[]` | Throws `UnsupportedHostError` for unknown hosts |
| `newExtractorLink(url, quality, ...)` | `StreamResult { url, quality, type, headers, subtitles, provider }` | |
| `BuildConfig.TMDB_API_KEY` | `process.env['TMDB_API_KEY']` | Throws if unset |
| `withContext(Dispatchers.IO) { }` | `async function` / `await` | Coroutines → async/await |
| `runBlocking { }` | Top-level `await` or `async function` with cached lazy evaluation | |
| `tryParseJson<T>(resp.text)` | `try { JSON.parse(s) } catch { null }` | |
| `fixUrl(url, base)` | `new URL(url, base).href` or manual `resolveUrl()` helper | |
| `base64Decode(str)` | `Buffer.from(str, 'base64').toString('utf-8')` | |
| `mainPageOf(... to "...")` | Hardcoded array or section constants + `newHomePageResponse` | TS `getMainPage` returns flat `MediaResult[]` |

### 5.3 What Translates Directly

- `app.get(url).document` → `axios.get` + `cheerio.load`
- `app.post(url, formData).document` → `axios.post` + `cheerio.load`
- Jsoup selectors (`select`, `selectFirst`, `attr`, `text`)
- `fixUrl()` helper
- `mainPageOf()` sections → section constants
- `newMovieSearchResponse()` / `newTvSeriesSearchResponse()`
- `newMovieLoadResponse()` / `newTvSeriesLoadResponse()`
- `base64Decode()`
- `loadExtractor(url)` → `extractStream(url)`
- `parseQuality()` / `Qualities` enum → `parseQuality()` / `sortByQuality()`

### 5.4 What Requires Port-Arounds (Deliberate Deviations)

| Kotlin Feature | Port-Around |
|---------------|-------------|
| `BuildConfig.TMDB_API_KEY` / `SIMKL_CLIENT_ID` | `process.env` variables; throw informative error if missing |
| `CloudflareKiller` / CF challenge solving | `src/cloudflare/cfFetch()` or best-effort cookie jar |
| Android `WebView` / `CookieManager` / `Semaphore` | `axios` cookie jars or in-memory cache |
| `DubStatus`, `SearchQuality`, `Score` enums | Dropped (no TS equivalent); quality inferred from URLs/headers |
| TMDB/Cinemeta enrichment (actors, trailers, ratings) | Dropped — `LoadResult` has no such fields |
| `getTvdbData()` / actor enrichment | Dropped |
| `withContext(Dispatchers.IO)` / coroutines | `async/await` |
| Closed-source extractor packs (`CineStreamExtractors`, `GDFlix`, `HubCloud`, `VCloud`, `Driveleech`, `fastdlserver`) | Route through `extractStream()` → `UnsupportedHostError` → `console.warn` + skip |
| `TvType.Torrent` | Dropped from `types` (no TS MediaType equivalent) |

### 5.5 Porting Patterns by Provider Family

#### Pattern A: HTML Scraper (CineAgora, EmbedTV, ARD, Aniworld, Kinoger, Serienstream, MediaCCC)

These are the most faithful ports (near 1:1 line-for-line). The Kotlin uses `app.get(url).document` (cheerio) and Jsoup selectors.

- **getMainPage**: Fetches homepage, parses category cards → `MediaResult[]`
- **search**: POST or GET with query → parse results → `MediaResult[]`
- **load**: Fetches media page, extracts title/poster/description; for series, extracts episodes
- **loadLinks**: Fetches player/embed page, collects iframe URLs + inline `.m3u8`/`.mp4` URLs, routes through `extractStream()`

Common helpers:
- `fixUrl(url, base)` — resolves relative URLs
- `resolveUrl(href, base)` — uses `new URL(href, base).href`

#### Pattern B: Xtream-Codes API Backend (StreamFlix)

- No HTML scraping; talks to JSON backend via `api_proxy.php`
- `getMainPage`: Fetches categories, paginates `get_vod_streams`/`get_series`
- `search`: Filters cached arrays by query string
- `load`: Calls `get_vod_info`/`get_series_info` + `get_stream_url`
- `loadLinks`: Returns direct stream URL; quality sniffed via tkhd-box scan (Range request)

Key deviation: TMDB enrichment replaced by direct API metadata.

#### Pattern C: Meta-Provider / Aggregator (CineSimkl, CineStream, CineTmdb)

These are **not** site scrapers — they're metadata aggregators (Simkl API, Cinemeta, Kitsu, TMDB).

- `data` comes from JSON API responses (not HTML scraping)
- `loadLinks` is a **no-op**: returns `[]` with `console.warn` — streaming requires the closed `CineStreamExtractors` source pack
- They work for metadata discovery (search, browse, details) only
- Require `process.env['TMDB_API_KEY']` or `process.env['SIMKL_CLIENT_ID']` (throws if unset)
- `TvType.Torrent` in Kotlin → dropped from `types` in TS

#### Pattern D: NetMirror-style JSON Backend (NetflixMirror, HotStarMirror, PrimeVideoMirror, DisneyPlus)

- Kotlin uses a shared `com.horis.cncverse` plugin package (not in snapshot)
- Common infrastructure:
  - `bypass(url)` → Cloudflare cookie solver (`t_hash_t` cookie), replaced with plain-HTTP cookie harvest
  - `resolveApiUrl()` → not in snapshot; worked around by trying known mirror bases
  - `buildNewTvHeaders()` → not in snapshot; approximated with plain JSON/XHR headers
  - `getVideoInterceptor()` → OkHttp interceptor for `Cookie: hd=on`; folded into `StreamResult.headers`
  - `newtv/player.php` → primary stream resolution endpoint
  - `play.php` / `playlist.php` → native stream flow (NetflixMirror only)
  - `net27.cc` → TMDB-embed fallback (NetflixMirror only)

### 5.6 The "Megix" Family (Hindi Providers)

All 7 Hindi providers (`com.megix` package) share a common architecture:

| Component | Kotlin | TypeScript Port |
|-----------|--------|-----------------|
| Dynamic main URL | `basemainUrl` from `urls.json` | Lazy in-process cache of `urls.json` |
| Metadata enrichment | `aiometadata` (cinemeta) | Best-effort, skipped if IMDb id unparseable |
| Series detection | Various heuristics | URL patterns + episode array presence |
| Episode extraction | `maxbutton-download-links` / `h5 > a` | Cheerio selectors |
| loadLinks routing | `GDFlix`, `HubCloud`, `VCloud`, `Driveleech`, `fastdlserver` extractors | `extractStream()` + warn + skip on `UnsupportedHostError` |
| Base64 decoding | `Base64.decode` | `Buffer.from(str, 'base64')` |
| Cloudflare | `CloudflareKiller` | Plain axios (sites may not need it now) |

---

## 6. Host Extractors

Extractors live in **`src/extractors/`** and implement:

```typescript
interface HostExtractor {
  name: string;           // 'Streamtape', 'Doodstream', etc.
  domains: string[];      // e.g. ['streamtape.com', 'streamtape.to']
  matchesUrl(url: string): boolean;
  extract(url: string, referer?: string): Promise<StreamResult[]>;
}
```

**Routing:** `extractStream(url)` → `findExtractor(url)` → `extractor.extract(url)`. No match → throws `UnsupportedHostError`.

### Registered Extractors

| Extractor | Domains | File |
|-----------|---------|------|
| Streamtape | streamtape.com, streamtape.to, strtape.cloud, streamta.pe | `streamtape.ts` |
| Doodstream | dood.watch, doodstream.com, dood.to, doods.pro, dood.li, dood.pm, d000d.com, ds2play.com, playmogo.com | `doodstream.ts` |
| Filemoon | filemoon.sx, filemoon.to, filemoon.in, filemoon.nl, moonmov.pro, byse.sx, byse., bysefrontend | `filemoon.ts` |
| Voe | voe.sx, voeunblock.com, voeunblock1.com, voeunblock2.com, voeunbl0ck.com, voeunblck.com, voeunblk.com, maxfinishseveral.com | `voe.ts` |
| Vidhide | vidhidepro.com, vidhide.com, vidhidevip.com, hidevids.net, vidhidefull.com | `vidhide.ts` |
| Vidmoly | vidmoly.to, vidmoly.me, vidmoly.net, vidmoly.biz | `vidmoly.ts` |
| StreamWish | streamwish.to, streamwish.com, swhoi.com, wishfast.top, animezd.com, khadhnayad.com, hglink.to, embedwish.com | `streamwish.ts` |

### Missing Extractors (Referenced by Kotlin)

| Extractor | Used By | Status |
|-----------|---------|--------|
| GDFlix / gdlink | MoviesDrive, Moviesmod, Bollyflix | Missing — route via `extractStream` + warn |
| HubCloud | MoviesDrive | Missing |
| VCloud | VegaMovies | Missing |
| Driveleech + bypass | Moviesmod | Missing |
| fastdlserver | MoviesDrive, Moviesmod | Missing |
| CineStreamExtractors | CineSimkl, CineStream, CineTmdb | Not in repo — `loadLinks` returns `[]` |

**Rule:** When Kotlin uses a dedicated extractor class, TS should add it to `EXTRACTORS` in `src/extractors/index.ts`. Until then, `loadLinks` routes through generic `extractStream()` which throws `UnsupportedHostError` → caught, warned, skipped.

---

## 7. Cloudflare Solver

**`src/cloudflare/`** provides automatic Cloudflare challenge solving.

### Architecture

```
cfFetch(url)
  → axios.get(url, { headers: DEFAULT_USER_AGENT })
  → if 403/503/429 → check cfCookies cache for host
  → if cached cf_clearance → retry with Cookie header
  → if miss → cloudflareSolver.solve(url)
  → cache cookies → retry with Cookie header
```

### Key Details

| Component | Value |
|-----------|-------|
| `DEFAULT_USER_AGENT` | `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36` (matches Kotlin `EXACT_USER_AGENT`) |
| Cookie cache path | `node_modules/.cache/invenio-cf-cookies.json` |
| Cookie TTL | 30 minutes |
| Default solve timeout | 60 seconds |
| Challenge statuses | 403, 503, 429 |
| Browser | `camoufox-js` (Camoufox) — a privacy-focused Playwright fork |

### Usage

```typescript
import { cfFetch } from '../cloudflare/index.js';
const res = await cfFetch(url, { skipCloudflare: false });
```

> No provider currently uses `cfFetch` — Hindi providers that used `CloudflareKiller` in Kotlin have plain `axios` in TS (sites may no longer need it, or it's a TODO).

### Test Isolation

```typescript
beforeEach(() => {
  cfCookies.clear();  // Must clear between tests
});
```

---

## 8. Core Facade API

### `Invenio` Constructor

```typescript
const sdk = new Invenio({
  language: 'en',        // Default language filter
  timeout: 8000,         // Per-provider timeout in ms (default 8000)
  cacheTtl: 3600000,     // Cache TTL for repo plugins
  opensubtitlesKey: '...', // For OpenSubtitles (stub — not implemented)
});
```

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `search` | `(p: SearchParams) => Promise<MediaResult[]>` | Search all or single provider |
| `getDetails` | `(p: DetailsParams) => Promise<LoadResult>` | Load details for a URL+provider |
| `getStreams` | `(p: StreamsParams) => Promise<StreamResult[]>` | Resolve streams from LoadResult.data |
| `watch` | `(p: WatchParams) => Promise<{ stream, subtitles } \| null>` | search → getDetails → getStreams chain |
| `getTrending` | `(p?: TrendingParams) => Promise<MediaResult[]>` | Aggregated getMainPage from matching providers |
| `getProviders` | `(f?: ProvidersFilter) => ProviderInfo[]` | List all providers with metadata |
| `getStatus` | `() => Record<string, 'ok' \| 'blocked' \| 'unknown'>` | Always returns `'unknown'` |
| `getSubtitles` | `(p: SubtitlesParams) => Promise<Subtitle[]>` | **Stub** — always returns `[]` |
| `setLanguage` | `(l: string) => void` | Set default language |
| `setOptions` | `(o: Partial<InvenioOptions>) => void` | Merge options |
| `addScraper` | `(s: ProviderScraper) => void` | Add a provider at runtime |
| `addRepository` | `(url: string) => void` | Add a CloudStream repo |
| `refreshPlugins` | `() => Promise<PluginMetadata[]>` | Fetch + cache plugin listings |

---

## 9. Testing Conventions

### 9.1 Test Commands

```bash
npm test                                   # Unit + contract (mocked, safe)
npx vitest run <path>                      # Single test file
npm run test:e2e                           # Live network tests (30s timeout)
npm run test:all                           # All tests
npm run build                              # tsc -p tsconfig.json (src/ → dist/)
npm run format                             # prettier --write
```

### 9.2 Unit Test Pattern (follow `tests/unit/dailymotion.test.ts`)

```typescript
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  nock('https://api.example.com')
    .get('/path')
    .query(true)
    .persist()
    .reply(200, { ... });
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});
```

### 9.3 Cloudflare Test Pattern (follow `tests/unit/cloudflare/solver.test.ts`)

- Mock `camoufox-js` with `vi.hoisted` + `vi.mock`
- Clear `cfCookies` in `beforeEach`
- Use `pageDouble` mock for `goto`/`evaluate`/`cookies`/`url`/`close`

### 9.4 Contract Test

`tests/contract/scraper.contract.test.ts` validates `SCRAPER_REGISTRY` shape:
- No duplicate keys
- Every scraper has valid `id`, `name`, `language`, `types`, and function `search`, `load`, `loadLinks`

### 9.5 Current Test Count

  - **74 tests passing** (33 existing + 41 new)
  - Cloudflare solver: 4 mocked tests (solve, timeout, retry, passthrough)
  - Extractors: 7 extractors with matchURL + extract tests
  - Dailymotion: search, load, loadLinks tests
  - Contract: registry shape validation
  - E2e: 1 live search test (excluded from `npm test`)

---

## 10. Build & TypeScript Rules

### 10.1 tsconfig.json

```json
{
  "compilerOptions": {
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "target": "ES2022",
    "lib": ["ES2022"]
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

### 10.2 Rules

1. **All relative imports must use `.js` suffix** even for `.ts` files: `import type { ... } from '../../types/index.js'`
2. **Types imported via `import type`** — never runtime imports for type-only usage
3. **`noUnusedLocals` / `noUnusedParameters` are ON** — no dead code, prefix unused params with `_`
4. **Tests are excluded from build** — typechecked only by vitest, not `tsc`
5. **Node `>=22.15.0` required**, ESM (`"type": "module"`)
6. **Never edit `dist/`** — generated by `tsc`

### 10.3 Dependencies

| Runtime | Dev |
|---------|-----|
| `axios` ^1.7.0 | `@types/node` ^22.0.0 |
| `camoufox-js` ^0.12.1 | `nock` ^13.5.0 |
| `cheerio` ^1.0.0 | `typescript` ^5.5.0 |
| | `vitest` ^2.0.0 |

---

## 11. Adding a New Provider

### Step 1: Create the provider file

```bash
src/providers/<Language>/<Name>.ts
```

Export `<name>Scraper: ProviderScraper` using `axios` + `cheerio`.

### Step 2: Register in the scraper registry

File: `src/scrapers/index.ts`

```typescript
import { exampleScraper } from '../providers/Language/Example.js';

const SCRAPERS: ProviderScraper[] = [
  // ... existing
  exampleScraper,
];
```

The registry id (`s.id`) is used as the routing key.

### Step 3: Update PROVIDER_STATUS.md

Flip status from `queued` to `done` (or `blocked`). Add tier if not present.

### Step 4: Verify

```bash
npm test       # Must pass (contract + unit)
npm run build  # Must pass (no TS errors)
```

---

## 12. Adding a New Host Extractor

1. Create `src/extractors/<host>.ts` implementing `HostExtractor`
2. Add to `EXTRACTORS` array in `src/extractors/index.ts`
3. Add unit tests in `tests/unit/extractors.test.ts`
4. Run `npm test`

---

## 13. Roadmap & Priorities

| Phase | Target | Prerequisites |
|-------|--------|---------------|
| Phase 1 (done) | Core infrastructure + 12 providers | — |
| Phase 2 (done) | Cloudflare solver | — |
| Tier 1 retry (done) | 6 blocked English/Brazilian providers | Diagnosed: 3 Brazil (TLS failures — sites down); 2 English (search fixed to /mobile/search.php; load limited by Cloudflare cookie wall on net22.cc); 1 Invidious (instance fallback list added) |
| Hindi bulk (done) | 7 Hindi providers | Registered in SCRAPER_REGISTRY ✓ |
| German batch (done) | XCineBase ported + registered | 26 German providers registered; XCineBase newly added |
| Arabic CF | 7 providers with Cloudflare | Solver ready — can start immediately |

### Blocked Providers (Tier 1)

| Provider | Status | Issue |
|----------|--------|-------|
| CineAgora | blocked | DNS resolves to private IP (11.9.0.1, TTL=1); site offline; cineagora.com is parked |
| EmbedTV | blocked | Cloudflare 526 — origin TLS error (origin unreachable, not a CF challenge) |
| StreamFlix | blocked | Cloudflare 525 — SSL handshake failure (origin unreachable, not a CF challenge) |
| DisneyPlus | blocked | /mobile/hs/* endpoints deprecated server-side; search fixed to /mobile/search.php; load/post.php needs t_hash_t cookie from net22.cc (currently down, 530) |
| HotStarMirror | blocked | /mobile/hs/* endpoints deprecated server-side; search fixed to /mobile/search.php; load/post.php needs t_hash_t cookie from net22.cc (currently down, 530) |
| Invidious | done | Kotlin mainUrl (inv.nadeko.net) was down; TS now uses fallback instance list (f5.si, yewtu.be, snopy.io, jumpbot.eu) with automatic failover |

### Immediate Blockers

1. **Hindi providers** — 7 files exist in `src/providers/Hindi/` and are registered in `SCRAPER_REGISTRY` ✓
2. **Missing extractors** — GDFlix, HubCloud, VCloud, Driveleech, fastdlserver, CineStreamExtractors

---

## 14. Provider Status Reference

`PROVIDER_STATUS.md` is the master list (133 supported providers across 6 languages; 148 providers in 5 removed languages — Indonesian, Italian, Ukrainian, Bangladeshi, Vietnamese — are excluded as out of scope). Status values:

| Status | Meaning |
|--------|---------|
| `queued` | Not ported yet |
| `done` | Ported, registered, passing tests |
| `blocked` | Ported but non-functional (site down, backend issue, TLS failure) |

Tiers: Tier 1 = priority (English, Brazilian, Hindi), Tier 2 = bulk (German, Arabic).

### Registered Providers (as of Oct 6, 2026)

| Language | Provider | ID | Types |
|----------|----------|----|-------|
| English | Dailymotion | `DailymotionProvider` | Others |
| English | InternetArchive | `InternetArchiveProvider` | Others |
| English | Invidious | `InvidiousProvider` | Others |
| English | Twitch | `TwitchProvider` | Live |
| English | YouTube | `YoutubeProvider` | Others, Live, TvSeries |
| English | NetflixMirror | `NetflixMirrorProvider` | Movie, TvSeries |
| English | DisneyPlus | `DisneyPlusProvider` | Movie, TvSeries, Anime, AsianDrama |
| English | HotStarMirror | `HotStarMirrorProvider` | Movie, TvSeries, Anime, AsianDrama |
| English | PrimeVideoMirror | `PrimeVideoMirrorProvider` | Movie, TvSeries, Anime, AsianDrama |
| Brazilian | StreamFlix | `StreamFlix` | Movie, TvSeries |
| Brazilian | CineAgora | `CineAgora` | Movie, TvSeries |
| Brazilian | EmbedTV | `EmbedTv` | Live |

### Hindi Providers (registered ✓)

| Provider | File | Kotlin |
|----------|------|--------|
| Bollyflix | `src/providers/Hindi/Bollyflix.ts` | `BollyflixProvider` |
| CineSimkl | `src/providers/Hindi/CineSimkl.ts` | `CineSimklProvider` |
| CineStream | `src/providers/Hindi/CineStream.ts` | `CineStreamProvider` |
| CineTmdb | `src/providers/Hindi/CineTmdb.ts` | `CineTmdbProvider` |
| MoviesDrive | `src/providers/Hindi/MoviesDrive.ts` | `MoviesDriveProvider` |
| Moviesmod | `src/providers/Hindi/Moviesmod.ts` | `MoviesmodProvider` |
| VegaMovies | `src/providers/Hindi/VegaMovies.ts` | `VegaMoviesProvider` |

---

## 15. Key Design Principles

1. **Fidelity First** — Mirror Kotlin logic line-by-line where possible (regex, selectors, API calls)
2. **Explicit Port-Around Comments** — Every deviation documented in header comments
3. **Contract Compliance** — `ProviderScraper` shape exactly matches `src/types/index.ts`
4. **Graceful Degradation** — Missing extractors → `extractStream()` + `console.warn` + continue, never crash
5. **Env Var for Secrets** — `process.env.TMDB_API_KEY`, `process.env.SIMKL_CLIENT_ID`, etc.
6. **No Android Imports** — Zero `android.*`, `kotlinx.coroutines`, `com.lagradost.*` in TS
7. **Cheerio over Jsoup** — API differences noted (no `:matches()`, different attribute access)
8. **JSON Serialization for Data Passing** — `LoadResult.data` = JSON string with all context needed by `loadLinks`
9. **Never Return Empty Silently** — Unknown hosts must throw `UnsupportedHostError`

---

## 16. Debug & CLI Infrastructure (added Oct 7, 2026)

- **`src/debug/` is opt-in diagnostics, never default behavior.** `ProviderRouter`/`StreamResolver` accept an optional `observer: RouterObserver`; `Invenio` attaches a `DebugObserver` only with `debug: true` (also honored via `setOptions`). Without it, `searchAll()` keeps its silent `allSettled` drop.
- **Infra must not touch provider files.** Debug/CLI changes are confined to `src/debug/`, `src/cli/`, `src/core/`, `src/types/`, `src/index.ts`.
- **Zero new runtime dependencies.** The logger is a `debug`-compatible local implementation (env: `INVENIO_DEBUG=1` / `DEBUG=invenio*`); the CLI uses hand-rolled arg parsing. Do not add `commander`/`debug`/`tsx` without justification.
- **CLI contract:** commands `search`, `details`, `streams`, `play`, `doctor`, `providers`; `--json` for machine output; exit `0`/`1`. `bin.invenio` → `./dist/cli/index.js` with shebang. Test CLI via exported pure helpers (`parseArgs`, `buildMpvCommand`), never by spawning `dist/` from vitest.
