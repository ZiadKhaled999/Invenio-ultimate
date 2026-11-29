<div align="center">

# INVENIO

### Media discovery & streaming hub — one codebase, two runtimes, one route table

[![stack](https://img.shields.io/badge/stack-TypeScript%20%7C%20React%2019%20%7C%20Express%204%20%7C%20Workers-0b0f19?style=flat-square)](package.json)
[![runtime](https://img.shields.io/badge/runtime-Cloudflare%20Workers-blueviolet?style=flat-square)](wrangler.toml)
[![auth](https://img.shields.io/badge/auth-Clerk-6C5CE7?style=flat-square)](src/app/lib/clerk.ts)
[![database](https://img.shields.io/badge/database-Neon%20%2F%20Drizzle-00E599?style=flat-square)](src/db/schema.ts)
[![sdk](https://img.shields.io/badge/SDK-131%20providers-orange?style=flat-square)](invenio-SDK/)
[![license](https://img.shields.io/badge/license-UNLICENSED-red?style=flat-square)](package.json)

**Search → Details → Streams → Play.** Metadata comes from TMDB, playback is delivered through a single embedded-player stream, and every user-facing surface is gated behind a real Clerk session.

</div>

---

## Table of contents

1. [What INVENIO is (and is not)](#1-what-invenio-is-and-is-not)
2. [At a glance](#2-at-a-glance)
3. [Quick start](#3-quick-start)
4. [Architecture](#4-architecture)
5. [Technology stack](#5-technology-stack)
6. [API reference](#6-api-reference)
7. [Caching system](#7-caching-system)
8. [Provider system](#8-provider-system)
9. [The `/api/proxy` gateway](#9-the-apiproxy-gateway)
10. [Persistence & data model](#10-persistence--data-model)
11. [Frontend application](#11-frontend-application)
12. [Authentication & safety model](#12-authentication--safety-model)
13. [The `invenio-SDK` package](#13-the-invenio-sdk-package)
14. [Configuration reference](#14-configuration-reference)
15. [Build & deployment](#15-build--deployment)
16. [Testing & verification](#16-testing--verification)
17. [Known limitations & stale-documentIndex](#17-known-limitations--stale-documentation)
18. [Troubleshooting](#18-troubleshooting)
19. [Repository map & document index](#19-repository-map--document-index)

---

## 1. What INVENIO is (and is not)

**INVENIO** is a single-page media-discovery application whose API and static assets are deployed as **one Cloudflare Worker**. The same route table is also mounted into a local Express server for development, so backend code is written once and runs in both places.

| It is | It is not |
|---|---|
| A metadata aggregator built on the TMDB v3 API | A host of media files — no content is stored or served from the project |
| A discovery UI with profiles, watchlists, notes, ratings, and kids mode | A bypass tool for DRM, paywalls, or authentication |
| A single Worker (`src/worker/entry.ts`) serving both `/api/*` and the SPA | A Cloudflare Pages Functions app (the old `functions/` directory is gone) |
| A workspace that **installs** the local `invenio-SDK` package (currently dormant — no runtime imports) | A publisher of scraped provider libraries from this repo (the SDK has its own contract) |
| Fail-closed on authentication: without a valid Clerk key, nothing renders | An app with a "demo mode" or local-auth backdoor — those were removed deliberately |
| A UI with 7-step onboarding, six profiles per household, and per-profile kids mode | A URL-router app — navigation is React state; `react-router-dom` is installed but unused |

> **Legal boundary:** providers requiring closed-network access or authentication/DRM bypass (`MovieBox`, `DhakaFlix`) are intentionally skipped. See `SKIPPED.md`. Do not re-enable them.

---

## 2. At a glance

| Dimension | Value | Source of truth |
|---|---|---|
| Deployable unit | 1 Worker + `dist/` static assets | `wrangler.toml` |
| Worker entry | `src/worker/entry.ts` | `wrangler.toml: main` |
| Worker name | `invenio` | `wrangler.toml: name` |
| Compatibility date / flags | `2026-10-07` / `nodejs_compat` | `wrangler.toml` |
| Asset fallback | SPA (`index.html` for unknown paths) | `assets.not_found_handling` |
| Worker-first paths | `/api/*` | `assets.run_worker_first` |
| Registered API routes | **25** (11 GET content/metadata + 14 account/analytics/notes routes) | `src/worker/index.ts`, `src/worker/routes/` |
| Registered providers in live API | **1** (`tmdb`) | `src/worker/providers/registry.ts` |
| Provider classes present in worker tree | 5 (`tmdb`, `stremio`, `dramachi`, `fourkhdhub`, `circleftp`) — 4 unregistered | `src/worker/providers/` |
| SDK providers in registry | **131** across 6 source folders (121 enabled, 17 Cloudflare-protected) | `invenio-SDK/src/scrapers/index.ts` |
| SDK runtime usage in the app | **None** — installed as a `file:` dependency but not imported | `package.json`, commit `ae9f7d0` |
| Cache TTL range | 120 s – 3600 s, 500-entry in-process LRU-ish Map | `src/worker/lib/cache.ts` |
| Router hard ceiling | 25 s race (armed *after* handler resolution) | `src/worker/cloudflare-adapter.ts` |
| Proxy limits | HTTPS-only, 200 MB, 10 s upstream timeout, no redirects | `src/worker/routes/proxy.ts` |
| Auth | Clerk (`pk_test_`/`pk_live_` key + live session) | `src/app/lib/clerk.ts`, `src/app/App.tsx` |
| Database | Neon Postgres via Drizzle ORM, 17 tables | `src/db/schema.ts` |
| UI languages | English + Arabic (RTL) | `src/app/i18n/` |
| Installed package manager | npm (`package-lock.json`); `bun.lock` was removed | repo root |

### Provider distribution (SDK, by source folder)

```mermaid
pie showData
    title 131 registered SDK providers by source folder
    "Arabic" : 39
    "Multi (regional tags)" : 39
    "German" : 26
    "Brazilian" : 11
    "English" : 9
    "Hindi" : 7
```

> Counts are exact per-folder `src/providers/*.ts` files in `invenio-SDK` (39 + 39 + 26 + 11 + 9 + 7 = 131). **10 providers are `enabled: false`** (stubs), so 121 are enabled by default; **17** set `requiresCloudflare: true`. The `language` **tag** is independent of the folder — e.g. `--language en` matches ~32 providers, not just the 9 in `English/`.

---

## 3. Quick start

### Prerequisites

| Requirement | Why | Notes |
|---|---|---|
| Node.js | Runs `tsx server.ts`, Vite, Wrangler | SDK sub-package requires `>=22.15.0` |
| npm | Only supported package manager | Use `package-lock.json`; do not restore `bun.lock` |
| Clerk publishable key | Boot-time auth gate | Baked into the client at `vite build` time |
| Clerk secret key | Verifies Bearer tokens in `/api/*` data routes | Worker secret / server `.env` |
| Neon `DATABASE_URL` | Account sync, notes, analytics, settings | Only needed for `/api/account/*`, `/api/details/*`, `/api/notes/*`, `/api/analytics/*`, `/api/playback/*`, `/api/settings/*` |
| `TMDB_API_KEY` (optional) | Real metadata + collections | A demo fallback key is hard-coded in `tmdb.ts` / `taste.ts` |
| Cloudflare account | Deployment only | `npx wrangler login` or `CLOUDFLARE_API_TOKEN` |

### Commands

```bash
# 1. Install
npm install

# 1b. On a CLEAN checkout, build the SDK first — its dist/ is gitignored
#     (the old predev/predeploy hooks were removed; without this, tsc/Vite can fail)
npm run sdk:build

# 2. Local development — Express + Vite middleware (http://localhost:3000)
npm run dev                 # alias: npm start

# 3. Local development that mirrors production routing
npm run dev:worker          # vite build && wrangler dev

# 4. Typecheck (there is no ESLint or app test runner)
npm run lint                # tsc --noEmit

# 5. Build client assets (+ worker esbuild bundle)
npm run build

# 6. Deploy (never deploy with just `npm run build`)
npm run deploy:dry          # validation only, no auth required
npm run deploy              # vite build && wrangler deploy
```

### Local environment files

| File | Used by | Contents |
|---|---|---|
| `.env` | `server.ts` via `dotenv.config()` | `PORT`, `APP_URL`, `TMDB_API_KEY`, `CLERK_SECRET_KEY`, `DATABASE_URL`, `VITE_CLERK_PUBLISHABLE_KEY`, optional `GEMINI_API_KEY` |
| `.env.example` | template | Same keys, blank values |
| `.dev.vars` | `wrangler dev` | `TMDB_API_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, plus any Worker secrets you need locally |
| `.dev.vars.example` | template | Commented placeholders only |

> Secrets are never committed. Production secrets go through `npm run secret:tmdb` (`wrangler secret put TMDB_API_KEY`) and the equivalent `wrangler secret put …` calls. `wrangler.toml` holds non-secret `[vars]` only.

---

## 4. Architecture

### 4.1 System overview

```mermaid
flowchart TB
    User["Browser / installed PWA"] --> Edge{"Cloudflare edge (assets-first)"}

    Edge -->|"static file / unknown navigation"| Assets["ASSETS binding (dist/)"]
    Assets --> SPA["index.html → SPA fallback"]
    SPA --> App["React 19 app (src/app/App.tsx)"]

    Edge -->|"/api/* (run_worker_first)"| Worker["Worker entry: src/worker/entry.ts"]
    Worker --> Router["CloudflareRouter (Express-shaped shim)"]

    Router --> Meta["Metadata routes: search / taste / details / trailer / streams / person / collections"]
    Router --> Data["Data routes: account / analytics / notes / ratings / settings / playback"]
    Router --> Proxy["/api/proxy (media gateway)"]

    Meta --> Cache["cachedResponse(): in-process Map, X-Cache headers"]
    Cache --> Registry["Provider registry (only 'tmdb' registered)"]
    Registry --> TMDBAPI["TMDB v3 API (themoviedb.org)"]
    Registry --> Binge["bingeapi.st iframe stream"]

    Data --> Clerk["@clerk/backend verifyToken()"]
    Data --> Neon[("Neon Postgres (Drizzle ORM)")]

    Proxy -->|"HTTPS only, no redirects, ≤200 MB"| Origin["Upstream video / HLS origin"]

    App -->|"fetch('/api/...') with 10 s timeout"| Edge
    App --> ClerkUI["ClerkProvider (session gate)"]
```

### 4.2 Two runtimes, one route table

Both runtimes call the **same** `registerWorkerRoutes(app)` function from `src/worker/index.ts`. Only the shell around it differs.

```mermaid
flowchart LR
    subgraph Local["Local dev — Node"]
        CLI["npm run dev<br/>tsx server.ts"] --> Express["Express 4<br/>express.json() + permissive CORS"]
        Express --> Routes["registerWorkerRoutes(app)"]
        Express --> Vite["Vite middlewareMode<br/>index.html transform"]
    end

    subgraph Prod["Production — Cloudflare"]
        Deploy["npm run deploy<br/>wrangler deploy"] --> Entry["src/worker/entry.ts"]
        Entry --> Router["CloudflareRouter"]
        Router --> Routes
        Entry --> Assets["env.ASSETS.fetch()"]
    end
```

| Concern | Local Express (`server.ts`) | Production Worker (`entry.ts`) |
|---|---|---|
| Entry command | `npm run dev` / `npm start` | `npm run deploy` → `wrangler.toml: main` |
| API registration | `registerWorkerRoutes(app)` | Same function, called on a `CloudflareRouter` singleton |
| CORS | `*` / `GET, POST, OPTIONS` / `Content-Type, Authorization` | `*` on all responses; `OPTIONS` → 204 with `Range` allowed too |
| Request body | `express.json()` gives `req.body` | No body parser: handlers use `req.json()` via adapter |
| Static files | Vite middleware (dev) or `express.static('dist')` + wildcard SPA fallback (production mode) | `env.ASSETS.fetch(request)`; SPA fallback handled by `wrangler.toml` |
| Port parsing | `PORT`, validated 1–65535, default 3000, invalid → warning + 3000 | N/A |
| Express 4/5 wildcard | Detects major version; uses `*` or `/*splat` | N/A |
| Secrets | `dotenv` → `process.env` | `env.*` copied into `process.env` by the adapter (never overwrites existing keys) |

### 4.3 Request lifecycle (metadata route with cache)

```mermaid
sequenceDiagram
    participant B as Browser
    participant E as Cloudflare edge
    participant R as CloudflareRouter
    participant C as cachedResponse()
    participant P as TMDBProvider
    participant T as TMDB API

    B->>E: GET /api/search?q=inception&provider=all&audience=mature
    E->>R: fetch(request, env) — /api/* routed first
    R->>R: env → process.env bridge, CORS headers
    R->>C: cachedResponse(originalUrl, 300, fetcher)
    alt Cache hit (key = normalized path + sorted query)
        C-->>R: Response + X-Cache: HIT
    else In-flight twin request
        C-->>R: clone() of shared promise
    else Miss
        C->>P: provider.search(q, page, type, audience, languages, countryIso)
        P->>T: /3/search/multi (+ language, region, kids params)
        T-->>P: results
        P-->>C: MediaItem[] (filtered, deduped, logo-enriched)
        C->>C: store if ok && body not "items":[]; Cache-Control max-age=300, swr=600
        C-->>R: Response + X-Cache: MISS
    end
    R-->>B: JSON (status/headers copied from cached Response)
```

### 4.4 Source tree map

```text
Invenio-ultimate/
├── src/
│   ├── worker/                 # Authoritative deployed API
│   │   ├── entry.ts            # Worker fetch(): /api/* → router, else ASSETS
│   │   ├── index.ts            # registerWorkerRoutes(): the shared route table
│   │   ├── cloudflare-adapter.ts  # Express-shaped Web API shim
│   │   ├── models.ts           # Re-export of shared DTOs
│   │   ├── routes/             # 11 route modules (25 endpoints)
│   │   ├── providers/          # 5 provider classes + registry.ts
│   │   └── lib/                # cache, maturity, taste, http, parse, errors, auth
│   ├── app/                    # React application
│   │   ├── App.tsx             # View state machine + auth/profile gates
│   │   ├── routes/             # Home, Search, Details, Player, Watchlist, Person
│   │   ├── components/         # 28 UI components (player, profiles, sheets, cards…)
│   │   ├── hooks/              # useSearch, useDetails, useStreams, useWatchlist, …
│   │   ├── lib/                # api client, clerk, profiles, notes, settings, i18n…
│   │   └── i18n/               # en.json, ar.json
│   ├── components/             # Earlier/legacy presentational components
│   ├── providers/              # Legacy Node-side registry (gemini_ai, dhakaflix, …)
│   ├── db/                     # Drizzle client + 17-table schema
│   ├── shared/                 # types.ts (DTOs) + embed-hosts.ts (allowlist)
│   ├── main.tsx                # Fail-closed bootstrap + PWA registration
│   └── index.css               # Tailwind v4 entry
├── invenio-SDK/                # Workspace package (131 providers, CLI, extractors)
├── drizzle/                    # Generated migrations
├── dist/                       # Vite build output (assets + _worker.js bundle)
├── server.ts                   # Local Express shell
├── vite.config.ts              # React + Tailwind + PWA, Clerk key define
├── wrangler.toml               # Single-Worker deployment config
└── AGENTS.md                   # Agent/developer guardrails (read it)
```

---

## 5. Technology stack

> **Correction notice:** the previous README claimed Hono, React 18, `@cloudflare/vite-plugin`, and a split Pages deployment. None of that is installed or configured. The table below reflects `package.json` and `wrangler.toml`.

| Layer | Actual technology | Version range | Role |
|---|---|---|---|
| Language | TypeScript (strict, `.js` import suffixes) | `^7.0.2` | Both client and Worker; `allowImportingTsExtensions`-style imports |
| Client framework | React + ReactDOM | `^19.0.1` | Single-page app, no router library (state-driven views) |
| Client build | Vite | `^8.3.0` | `vite build` → `dist/`; plain Vite, **no** Cloudflare Vite plugin |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite` | `^4.3.3` | Utility-first, glassmorphic dark theme |
| PWA | `vite-plugin-pwa` + Workbox | `^2.0.0` | Auto-update service worker, font runtime caches |
| Local server | Express | `^4.21.2` | Dev/prod Node shell for the shared route table |
| Edge runtime | Cloudflare Workers + Wrangler | `^4.148.0` | `nodejs_compat`, assets binding, observability |
| Auth | `@clerk/react`, `@clerk/backend` | `^6.17.5`, `^3.33.1` | Session gate + Bearer-token verification |
| Database | `@neondatabase/serverless` + `drizzle-orm` / `drizzle-kit` | `^1.2.2`, `^0.45.4` | Serverless Postgres, typed schema/migrations |
| Metadata | TMDB v3 (REST) | — | Search, trending, details, people, collections, images |
| Playback | `bingeapi.st` iframe + `hls.js` fallback | `^1.7.3` | One iframe stream per title; HLS utilities remain available |
| Parsing | Cheerio | `^1.2.0` | HTML scraping (4KHDHub class; legacy providers) |
| Embeds | `lucide-react`, `motion` | `^0.546.0`, `^12.23.24` | Icons and motion/animation |
| Visualization | `react-globe.gl`, `topojson-client`, `world-atlas` | `^2.38.0`, `^3.1.0`, `^2.0.2` | Region picker globe |
| Avatars | `@dicebear/core`, `@dicebear/styles` | `^10.7.0`, `^10.6.0` | Deterministic profile avatars |
| Analytics | `@microsoft/clarity`, `ua-parser-js` | `^1.0.2`, `^2.0.10` | Client Clarity + server-side session metadata |
| AI (legacy) | `@google/genai` | `^2.4.0` | Node-side `gemini_ai` provider only |
| Validation | Zod | `^4.6.7` | Available for payload validation |
| SDK | local `invenio-sdk` workspace | `1.0.0-beta.2` | 131 provider scrapers, extractors, CLI — **not imported at runtime** |
| (installed, unused) | `react-router-dom` | `^7.18.4` | Navigation is `useState` in `app/App.tsx` |
| (build helper) | `esbuild` via `npx` | implicit | `build` script calls it, but it is not a declared devDependency |

---

## 6. API reference

### 6.1 Route catalog

All 25 routes are registered by `src/worker/index.ts`. Paths are relative to the deployment origin. "Auth" means a Clerk Bearer token is required and verified server-side.

| # | Method | Path | Auth | Cache TTL | Purpose |
|---:|---|---|---|---|---|
| 1 | GET | `/api/health` | — | none (`no-cache`) | Liveness + whether a TMDB key is configured |
| 2 | GET | `/api/providers` | — | response `max-age=3600` | Enabled provider descriptors |
| 3 | GET | `/api/search` | — | 300 s | Multi/category/trending search |
| 4 | GET | `/api/taste` | — | 120 s | Onboarding "mood" poster picks |
| 5 | GET | `/api/details/:provider/:id` | — | 1800 s | Full metadata, credits, seasons, videos |
| 6 | GET | `/api/trailer/:provider/:id` | — | 3600 s | Trailer key/URL + video list |
| 7 | GET | `/api/streams/:provider/:id` | — | 120 s | Playable stream list |
| 8 | GET | `/api/person/:id` | — | 3600 s | Person bio, credits, known-for |
| 9 | GET | `/api/collections` | — | 600 s | 14 curated TMDB film collections |
| 10 | GET | `/api/collection/:id` | — | none | One collection by numeric id |
| 11 | GET | `/api/proxy` | same-origin caller | none | Media/HLS gateway (see §9) |
| 12 | GET | `/api/account/state` | ✅ | none | Full cloud snapshot for a signed-in user |
| 13 | POST | `/api/account/sync` | ✅ | none | Replace cloud state with client snapshot |
| 14 | POST | `/api/analytics/session` | optional | none | Create analytics session |
| 15 | POST | `/api/analytics/batch` | optional | none | Batch screen/activity events |
| 16 | POST | `/api/analytics/session/end` | optional | none | Close a session |
| 17 | POST | `/api/details/rate` | ✅ | none | like / love / not / delete |
| 18 | POST | `/api/details/watched-title` | ✅ | none | Mark/unmark a title watched |
| 19 | POST | `/api/details/watched-episode` | ✅ | none | Mark/unmark an episode watched |
| 20 | POST | `/api/details/not-interested` | ✅ | none | Hide a recommendation |
| 21 | POST | `/api/playback/position` | ✅ | none | Save resume position |
| 22 | POST | `/api/settings/platform` | ✅ | none | Account-level language/region settings |
| 23 | POST | `/api/notes/save` | ✅ | none | Upsert a markdown note |
| 24 | POST | `/api/notes/delete` | ✅ | none | Delete a note by id |
| 25 | POST | `/api/analytics/cleanup` | ✅ | none | Purge analytics older than 90 days |

`OPTIONS` on any path is answered `204` by the adapter with `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type, Authorization, Range`.

### 6.2 Content endpoints in detail

#### `GET /api/search`

| Param | Type | Default | Behavior |
|---|---|---|---|
| `q` | string | `''` | Empty query → trending instead of search |
| `provider` | string | `all` | `all`, a registered provider id, or a *virtual* filter |
| `page` | integer | `1` | Passed to TMDB |
| `audience` / `kids` | `mature` / `kids` or `kids=1` | `mature` | Kids mode applies `filterForAudience()` |
| `languages` | CSV ISO codes | — | First code becomes `with_original_language` |
| `countryIso` | ISO country code | — | Becomes TMDB `region` / origin-country filter |
| `category` | string | `all` | Sent by the client but **not read** by the Worker route |

Virtual `provider` values (`movie`, `series`, `kdrama`, `genre-*`, or any unregistered id) are converted into a *type filter* and routed through TMDB. Response: `{ items, provider, audience, cached: false }`. De-duplication key: lowercased/trimmed title + year.

#### `GET /api/taste`

| Param | Type | Default | Notes |
|---|---|---|---|
| `count` | integer | 8 | Clamped to **1–16** |
| `audience` / `kids=1` | enum | `mature` | Kids filtering applies |
| `seed` | string | `''` | Deterministic FNV-1a rotation of picks/pages |
| `languages` / `lang` | CSV | — | Matched against ~30 language names/codes |
| `countryIso`, `countryName` | string | — | Adds a country-specific discovery pass |

Combines up to 4 language passes (pages 1–2), keeps only postered items, then falls back to a 45-item curated `FALLBACK_TASTE` list if discovery yields nothing. Response: `{ items, audience, count, cached: false }`.

#### `GET /api/details/:provider/:id`

`id` formats: `tmdb-<n>`, `tmdb-movie-<n>`, `tmdb-tv-<n>`, `tmdb-collection-<n>`. `?season=<n>` selects a TV season (default 1). If the resolved provider has no credits yet, the route performs a TMDB lookup with a normalized title (strips `(…)`, `[…]`, `4K/UHD/HDR/BluRay/1080p/…`, `S01 E02`, punctuation) and merges cast, crew, director, and logo. Failures here are non-fatal. Unknown provider → `404 NOT_FOUND`.

#### `GET /api/streams/:provider/:id`

Query hints: `season`, `episode` (integers **0–99**), `title`, `originalTitle` (≤200 chars), `year` (`1880–2100`), `type` (`movie`/`series`), `languages` (≤5 codes, ≤12 chars each). Bad season/episode → `400 BAD_REQUEST`. Unknown provider → `404 NOT_FOUND`.

With only `tmdb` registered, the response is exactly one stream:

```json
{
  "streams": [{
    "title": "BingeAPI Stream",
    "url": "https://bingeapi.st/embed/movie/<id>?color=ff0006&bg=d02f2f&servers=91,92,82,88,84,93,87,86,85,94,80,81",
    "quality": "Auto",
    "type": "iframe",
    "format": "iframe",
    "provider": "bingeapi"
  }],
  "provider": "tmdb"
}
```

TV IDs use `/embed/tv/<id>/<season>/<episode>` (defaults `1/1`).

#### Other content endpoints

| Endpoint | Notes |
|---|---|
| `/api/trailer/:provider/:id` | Calls `details(id)`; returns `{ id, title, trailerKey, trailerUrl, videos }`; synthesizes a YouTube watch URL when only a key exists |
| `/api/person/:id` | Always uses the TMDB provider regardless of the path id; accepts numeric ids or `tmdb-person-`/`person-` prefixes; name strings trigger a search |
| `/api/collections` | 14 hard-coded TMDB collection ids; optional `countryIso` promotes locally relevant collections to the front; any error → `{ collections: [] }` |
| `/api/collection/:id` | Strips `tmdb-collection-`, parses an integer, falls back to static collection data |
| `/api/providers` | Currently `[{ "name": "tmdb", "displayName": "TMDB (Real Metadata & Trends)", "enabled": true }]` |
| `/api/health` | `{ status: 'ok', timestamp, hasTmdbKey }` — `hasTmdbKey` excludes the literal placeholder `YOUR_TMDB_API_KEY` |

### 6.3 Error model

| Status | Code / body | Where it comes from |
|---|---|---|
| 400 | `BAD_REQUEST` | Invalid season/episode; missing collection id |
| 401 | `{ error: 'Unauthorized' }` | Missing/invalid Clerk Bearer token on data routes |
| 403 | Plain text | Proxy caller check or SSRF guard |
| 404 | `NOT_FOUND` or `Not Found: METHOD /path` | Unknown provider/person/collection or unmatched route |
| 413 | `Upstream response too large` | Proxy body > 200 MB |
| 500 | `INTERNAL_ERROR` or `PARSE_ERROR` | Route exceptions, HTML parse failures |
| 502 | `UPSTREAM_ERROR` / `Upstream redirect blocked` | HTTP helper retries exhausted; proxy 3xx |
| 504 | `{ error: 'Request timed out', status: 504 }` | Adapter race when a handler resolves without responding |
| upstream status | `Upstream proxy error: …` | Non-OK upstream response in proxy |

Structured errors follow `ApiError = { error, code, status }` (`src/shared/types.ts`). `AppError` subclasses: `UpstreamError` (502), `ParseError` (500), `NotFoundError` (404).

---

## 7. Caching system

`src/worker/lib/cache.ts` implements an **in-process Map**, not the Cloudflare Cache API (despite its doc comment). It is per-isolate and therefore not shared across colos.

```mermaid
flowchart TD
    A["cachedResponse(url, ttl, fetcher)"] --> B["normalizeKey(): path + query sorted by key/value"]
    B --> C{"entry exists<br/>and not expired?"}
    C -->|yes| D["LRU touch; X-Cache: HIT"]
    C -->|no| E{"in-flight promise<br/>for this key?"}
    E -->|yes| F["await + clone() shared response"]
    E -->|no| G["run fetcher()"]
    G --> H{"response.ok?"}
    H -->|no| I["return uncached as-is"]
    H -->|yes| J{"body contains<br/>items:[] or streams:[]?"}
    J -->|yes| K["return MISS, do not cache"]
    J -->|no| L["evict oldest expiresAt<br/>if size ≥ 500"]
    L --> M["store body + Cache-Control:<br/>max-age=ttl, swr=2×ttl"]
    M --> N["return X-Cache: MISS"]
```

| Route | TTL | `stale-while-revalidate` |
|---|---:|---:|
| `/api/streams`, `/api/taste` | 120 s | 240 s |
| `/api/search` | 300 s | 600 s |
| `/api/collections` | 600 s | 1200 s |
| `/api/details` | 1800 s | 3600 s |
| `/api/trailer`, `/api/person` | 3600 s | 7200 s |

Key rules: query **values** are part of the key (so `seed`/`languages` vary it) but query **order** is normalized away; empty result sets are deliberately never cached; concurrent identical requests share one upstream fetch; 500 entries maximum with oldest-`expiresAt` eviction.

---

## 8. Provider system

### 8.1 Live worker registry vs. dormant classes

```mermaid
flowchart LR
    R["registry.ts<br/>providers = { tmdb: TMDBProvider }"] --> API["API routes call getProvider(name)"]
    R -.->|"exported but NOT registered"| S["StremioProvider"]
    R -.->|"exported but NOT registered"| D["DramachiProvider"]
    R -.->|"exported but NOT registered"| F["FourKHDHubProvider"]
    R -.->|"exported but NOT registered"| C["CircleFtpProvider"]
    API -->|"null for unregistered names"| E404["404 NOT_FOUND"]
```

| Class | `name` | Registered? | Live behavior if called directly |
|---|---|---|---|
| `TMDBProvider` | `tmdb` | ✅ | Real search/details/trending/people; one BingeAPI iframe stream |
| `StremioProvider` | `stremio` | ❌ | Cinemeta catalog search/details; `streams()` always `[]` |
| `DramachiProvider` | `dramachi` | ❌ | NodeObjects search; static details; `streams()` always `[]` |
| `FourKHDHubProvider` | `fourkhdhub` | ❌ | Cheerio scrape of `4khdhub.one`; static details; `streams()` always `[]` |
| `CircleFtpProvider` | `circleftp` | ❌ | FTP REST API posts; FNV-1a fallback ids; `streams()` always `[]` |

`enabled = true` on an unregistered class has no effect. `enabledProviders()` only sees the registry object. The old README's "Providers List" table described these dormant classes as enabled — that is no longer accurate for the deployed API.

### 8.2 Two more provider worlds

| Tree | Used by | Cache | Notes |
|---|---|---|---|
| `src/worker/providers/` | Live API routes | `lib/cache.ts` (per-isolate, TTL-based) | Authoritative for deployment |
| `src/providers/` | Legacy/Node code only | 5-minute in-memory `Map` | Contains `gemini_ai`, `dhakaflix`, `stremio`, `tmdb`, `dramachi`, `circleftp`, `4khdhub`; **not imported by worker routes** |
| `invenio-SDK/src/providers/` | Standalone SDK / CLI | None (caller-controlled) | 131 scrapers; 17 use `cfFetch` + GhostFetch |

A fix in one tree does **not** apply to the others. Check imports before editing.

### 8.3 Kids/maturity filtering

`src/worker/lib/maturity.ts` is shared conceptually with the client's `filterForAudience()`. For `audience === 'kids'`:

| Rule | Value |
|---|---|
| Blocked genre IDs | Horror 27, Crime 80, Thriller 53, War 10752, Documentary 99, Sci-Fi 878 |
| Safe genre IDs | Animation 16, Family 10751, Kids 10762, Comedy 35, Adventure 12, Fantasy 14, Music 10402 |
| Conditional | Drama 18 (exported but unused by `isKidSafe`) |
| Safe certifications | G, GP, PG, TV-G, TV-Y, TV-Y7, TV-Y7-FV, TV-PG |
| Adult certification regex | `R`, `NC-17`, `NR`, `TVMA`, `MA`, `M15+`, `M18`, `15`, `16`, `18`, `18A`, `21+`, `X`, `XXX`, `AdultsOnly`, `T13`, `PG13`, `12A`, `UA` (normalizes spaces/punctuation first) |
| Explicit title/genre blocks | marvel, star wars, spider, avenger, runner, maze, michel/michael, documentary, sci-fi, science fiction |
| Safe-studio overrides | disney, pixar, dreamworks, illumination, nickelodeon, cartoon network |
| TMDB movie params | `include_adult=false`, `certification_country=US`, `certification.lte=PG`, `without_genres=27|80|53|10752|99|878` |
| TMDB TV params | `include_adult=false`, `without_genres=27|80|53|10752|99|878` |

Unknown titles default to **denied** in kids mode. `MediaItem` carries `adult`, `certification`, `genreIds`, `releaseDate`, `originalLanguage`, and `originCountry` specifically to make this filtering precise.

---

## 9. The `/api/proxy` gateway

The proxy exists so browser video elements can fetch third-party media with custom `Referer`/`Origin`/`User-Agent` headers and so HLS playlists can be rewritten to keep every segment on the same origin.

### 9.1 Decision flow

```mermaid
flowchart TD
    A["GET /api/proxy?url=...[&referer][&origin][&user-agent]"] --> B{"url present?"}
    B -->|no| C["400 Missing url parameter"]
    B -->|yes| D{"caller Host header matches Origin/Referer<br/>or caller is localhost/127.0.0.1?"}
    D -->|no| E["403 same-origin only"]
    D -->|yes| F{"isSsrfSafe(url)?"}
    F -->|no| G["403 SSRF Guard"]
    F -->|yes| H["fetch: HTTPS, redirect:'manual', 10 s timeout,<br/>UA + optional Referer/Origin + Range"]
    H --> I{"3xx?"}
    I -->|yes| J["502 Upstream redirect blocked"]
    I -->|no| K{"ok or 206?"}
    K -->|no| L["pass upstream status"]
    K -->|yes| M{"Content-Length > 200 MB?"}
    M -->|yes| N["413 Upstream response too large"]
    M -->|no| O{"is m3u8?"}
    O -->|yes| P["rewrite URI lines + URI='…'/URI=\"…\" attrs<br/>to /api/proxy?url=…; Content-Type mpegurl; no-cache"]
    O -->|no| Q["buffer ≤200 MB; forward Range headers + 206;<br/>Content-Type from upstream or video/MP2T"]
```

### 9.2 SSRF blocklist

| Category | Blocked values |
|---|---|
| Scheme | Anything not `https:` |
| Exact hosts | `localhost`, `127.0.0.1`, `0.0.0.0`, `::1`, `::`, `100.100.100.200` |
| IPv4 ranges | `127.0.0.0/8`, `10.0.0.0/8`, `192.168.0.0/16`, `172.16.0.0/12`, `169.254.0.0/16` |
| IPv6 | `fe80:*`, `fc00::/7` (hosts starting `fc`/`fd` containing `:`), bracketed `::1`/`::` |
| Obfuscated IPs | any `0x`, octal-looking `0<digit>`, or all-digit hostnames |
| Internal names | `internal`, `local`, `invalid`, and their subdomains |
| Wildcard DNS | `nip.io`, `*.nip.io`, `sslip.io`, `*.sslip.io` |

**Critical nuance:** the same-origin check reads **only request headers** (`Origin`, then `Referer`/`Referrer`). The `referer`/`origin` **query** parameters are upstream values embedded by the m3u8 rewriter and are attacker-controlled — they can never satisfy the caller check. This is why a stream that works in the app UI may fail when pasted directly into a new tab or called cross-site (403, *not* CORS).

Other limits: 10 s upstream timeout, no redirects (3xx → 502), 200 MB cap (→413 both from `Content-Length` and after buffering), `Range` passthrough with `206` preservation, and rewritten HLS `EXT-X-KEY`/`EXT-X-MAP` URI attributes.

> **Operational note:** the proxy is unauthenticated (beyond same-origin), so anyone can use the deployed origin as a bandwidth relay. Add signed URLs or rate limiting before broadly advertising the URL.

---

## 10. Persistence & data model

17 Drizzle tables in `src/db/schema.ts`, backed by Neon Postgres via `@neondatabase/serverless`.

```mermaid
erDiagram
    USERS ||--o{ PROFILES : owns
    USERS ||--o| PLATFORM_SETTINGS : configures
    USERS ||--o{ SESSIONS : generates
    PROFILES ||--o{ WATCHLIST_ITEMS : has
    PROFILES ||--o{ NOTES : writes
    PROFILES ||--o{ CONTINUE_WATCHING : tracks
    PROFILES ||--o{ MEDIA_LISTS : creates
    PROFILES ||--o{ RATINGS : rates
    PROFILES ||--o{ WATCHED_TITLES : marks
    PROFILES ||--o{ WATCHED_EPISODES : marks
    PROFILES ||--o{ NOT_INTERESTED : hides
    PROFILES ||--o{ PLAYBACK_POSITIONS : resumes
    MEDIA_LISTS ||--o{ MEDIA_LIST_ITEMS : contains
    SESSIONS ||--o{ SCREEN_EVENTS : records
    SESSIONS ||--o{ ACTIVITY_EVENTS : records

    USERS {
        text id PK
        text email
        text first_name
        text last_name
        text image_url
        jsonb onboarding
        text active_profile_id
        timestamptz created_at
    }
    PROFILES {
        text id PK
        text user_id FK
        text name
        text avatar
        jsonb avatar_config
        jsonb taste_favorites
        boolean is_kids
        text pin_hash
    }
    WATCHLIST_ITEMS {
        text user_id PK
        text profile_id PK
        text media_id PK
        jsonb media
        bigint added_at
    }
    NOTES {
        uuid id PK
        text user_id
        text profile_id
        text media_id
        text content
        timestamptz updated_at
    }
    CONTINUE_WATCHING {
        text user_id PK
        text profile_id PK
        text media_id PK
        text episode_id PK
        integer current_time
        integer duration
        jsonb media
    }
    SESSIONS {
        uuid id PK
        text user_id FK
        text profile_id
        timestamptz started_at
        text browser
        text os
        text device_type
        text ip_hash
    }
```

| Table group | Tables | Purpose |
|---|---|---|
| Identity | `users`, `profiles`, `profile_settings` | Mirrors Clerk users; per-profile avatars, taste, PIN hash, kids flag, playback settings |
| Library | `watchlist_items`, `continue_watching`, `media_lists`, `media_list_items` | Per-profile watchlist, resume state, custom lists with ordered `MediaItem` snapshots |
| Notes & signals | `notes`, `ratings`, `watched_titles`, `watched_episodes`, `not_interested`, `playback_positions` | Markdown notes and details-screen engagement |
| Platform | `platform_settings` | Account-level interface language and content region/country |
| Analytics | `sessions`, `screen_events`, `activity_events` | Device/browser/UTM metadata, screen timings, activity; cleanup deletes rows older than 90 days |

Auth on these routes is `getAuthUserId()`: `Authorization: Bearer <token>` verified with `@clerk/backend verifyToken()` using `CLERK_SECRET_KEY`. `GET /api/account/state` upserts the user row and returns a full snapshot; `POST /api/account/sync` replaces profile + library + details state from the client. All 14 data routes are defined in `src/worker/routes/data.ts`.

Local persistence is layered too: `localStorage` is the immediate source for profiles/settings/watchlist, then a one-time migration (`migrateToCloud.ts`) and hydration (`hydrateFromCloud.ts`) reconcile it with Neon once a Clerk session exists.

---

## 11. Frontend application

### 11.1 Bootstrap: fail-closed by design

```mermaid
flowchart TD
    A["index.html boot watchdog"] --> B["src/main.tsx"]
    B --> C{"isClerkEnabled()?<br/>key exists, not placeholder,<br/>starts pk_test_/pk_live_"}
    C -->|no| D["Render 'Authentication is not configured'<br/>(never the app)"]
    C -->|yes| E["BootErrorBoundary → ClerkProvider → App"]
    E --> F{"App: isSignedIn<br/>(useUser || useAuth || clerk.session)?"}
    F -->|no| G["AuthScreen (email-code only)"]
    F -->|yes| H{"activeProfile?"}
    H -->|no| I["ProfileGate (create/select profile)"]
    H -->|yes| J["Main UI"]
    D --> K["markBooted(): window.__invenioBooted = true<br/>+ clear invenio_boot_recovery"]
    J --> K
```

Removed bypasses (do not reintroduce): fake "code sent", accept-any-code, and the `invenio_local_auth` localStorage flag. `AuthScreen` may only advance when Clerk reports `status === 'complete'` and a session id. Because `VITE_*` is inlined at build time, a key change requires **rebuild + redeploy**. The Clerk dashboard must have email-code verification enabled or no code will ever arrive.

### 11.2 View state machine

`src/app/App.tsx` owns navigation in local state — there is no React Router (the dependency is installed but unused).

```mermaid
stateDiagram-v2
    [*] --> AuthScreen: no session
    AuthScreen --> ProfileGate: signed in, no profile
    ProfileGate --> Home: profile selected
    Home --> Search: isSearchOpen
    Search --> Details: select title
    Home --> Details: select title
    Details --> Player: press Play
    Search --> Player: press Play
    Home --> Watchlist: activeTab = watchlist
    Watchlist --> Details: select title
    Details --> Person: click cast/crew
    Player --> Home: Back
    Details --> Home: Close
    Search --> Home: Close
    Watchlist --> Home: tab change
    Person --> Details: click credit
    Home --> SettingsOverlay: open settings
    Home --> ProfileSelector: switch profile
```

| View | File | What it does |
|---|---|---|
| Home | `src/app/routes/Home.tsx` | Trending rows, provider/category filters, infinite scroll, continue watching, collections |
| Search | `src/app/routes/Search.tsx` | Query results, provider pills, empty/error states |
| Details | `src/app/routes/Details.tsx` | Hero, seasons/episodes, cast/crew, videos, recommendations, ratings, watchlist, notes, person links |
| Player | `src/app/routes/Player.tsx` | Stream picker, `ScopedPlayer` embed, fullscreen, next-episode logic |
| Watchlist | `src/app/routes/Watchlist.tsx` | Watchlist + custom collection folders |
| Person | `src/app/routes/Person.tsx` | Biography sheet (markdown), filmography carousel |

### 11.3 Components & hooks

| Area | Key files | Notes |
|---|---|---|
| Layout/nav | `Layout.tsx`, `Header.tsx`, `ScrollNavButtons.tsx` | Responsive shell, tab bar, horizontal row scrolling |
| Media cards | `MediaCard.tsx`, `MediaGrid.tsx`, `NetflixCard.tsx`, `MovieRow.tsx`, `PosterWall.tsx`, `WatchlistCard.tsx` | Poster/backdrop presentation |
| Player | `ScopedPlayer.tsx`, `VideoPlayer.tsx` (two copies), `GlassPlayButton.tsx` | Allowlisted iframe playback; HLS-capable video player |
| Auth/profiles | `AuthScreen.tsx`, `ProfileGate.tsx`, `ProfileSelectionScreen.tsx`, `ProfilePinScreen.tsx`, `ProfileCustomizationScreen.tsx`, `UserProfileScreen.tsx` | Clerk code flow + profile management |
| Overlays | `NotesSheet.tsx`, `BiographySheet.tsx`, `MediaDetailsModal.tsx`, `SearchBottomSheet.tsx`, `PlatformSettingsScreen.tsx` | Markdown notes/bios, settings |
| Onboarding | `TastePicker.tsx`, `ProviderPicker.tsx`, `ContentRegionPicker.tsx`, `RegionGlobe.tsx` | Mood, providers, globe-based region selection |
| Feedback | `Loading.tsx`, `EmptyState.tsx`, `ErrorState.tsx`, `MobilePWAInstallCard.tsx`, `PWAInstallButton.tsx` | States and install prompts |
| Hooks | `useSearch`, `useDetails`, `useStreams`, `useWatchlist`, `useProfileCollections`, `useAnalytics`, `usePWAInstall`, `useUserCountry` | Data fetching and local/cloud state |
| Libraries | `api.ts`, `authFetch.ts`, `clerk.ts`, `profiles.ts`, `notes.ts`, `settings.ts`, `pin.ts`, `dicebear.ts`, `markdown.tsx`, `format.ts`, `countries.ts`, `migrateToCloud.ts`, `hydrateFromCloud.ts` | Client-side domain logic |

Client fetches use `AbortSignal.timeout(10_000)` (30 s for streams); `authFetch.ts` attaches Clerk tokens to authenticated calls.

#### 11.3.1 View details worth knowing

| View | Notable behavior |
|---|---|
| Home | 11 curated adult rows + 20 kids rows (`RAW_HOME_ROWS` / `RAW_KIDS_ROWS`), module-level `genreRowsCache`, 7-segment Netflix-style billboard (`NetflixBillboard.tsx`, 5 s rotation, swipe >50 px), "Surprise Me", infinite scroll within 300 px of bottom, continue-watching hides items at ≥90% progress |
| Search | Sticky glassmorphic input, type/genre/decade/family filters, live `CollectionFolderCard` via `detectCollectionInQuery()`, first 6 results in a "Top Results" row |
| Details (2717 lines) | Hero + trailer lightbox (YouTube regex + native fullscreen + paging), season tabs, episode grid, **"Ratings by Episode"** and **"Ratings by Film"** bar charts, derived movie rating categories (Story/Directing/Acting/Visuals/Sound/Pacing/Overall), cast & crew → person, trailers, posters, photos, reviews, recommendations, share via `navigator.share` + clipboard fallback, `NotesSheet` |
| Player | `PlayerRoute` is a 16-line wrapper over `app/components/VideoPlayer.tsx`. `hls.js` direct playback with failover: two HLS network errors → enable proxy, two media errors → `recoverMediaError()` then next mirror. Iframe streams go to `ScopedPlayer` with an 8 s load timeout → auto-advance. Resume via `pos_<provider|mediaId|episode>` localStorage; progress throttled to 5 s and POSTed to `/api/playback/position`; ≥0.9 marks watched and clears continue-watching |
| Watchlist | Three view modes (`large-grid`, `wide-covers`, `compact`), independent "Your Lists" folders with create/rename/delete, sort by added/title/year |
| Person | Biography sheet with markdown, auto-sliding filmography marquee (`scrollLeft += 0.6` per frame, duplicated list, pause on hover/touch) |

#### 11.3.2 Onboarding & profile rules

`AuthScreen.tsx` implements a 7-step flow: `landing → signup(0) → OTP(0.5) → profiles(1) → kids(2) → DOB/gender(3) → content region(4) → interface language(5) → taste(6)`. Signup requires 6-digit email code and advances only on `status === 'complete'` **and** a session id; sign-in uses strict email+password with a first-factor OTP path. Password strength: 8–72 chars with mixed case, number, symbol, no personal info. Interface languages: 7 (`ar/ja/de/es/pt/fr/en`, Arabic RTL); 31 language names available. `SUPPORTED_INTERFACE_LANGUAGES`, `evaluatePasswordStrength`, and friendly Clerk error mappers live in this file.

Profiles (`profiles.ts`): `MAX_PROFILES = 6`, `MIN_PROFILES = 1`, `MAX_KIDS_PROFILES = 1`, `MAX_ADULT_PROFILES = 5`; exactly one kids profile is enforced, primary is always adult. PIN is SHA-256 (`'invenio-pin:' + pin`); `ProfilePinScreen` and `ProfileGate` lock for 30 s after 5 failed attempts. Writes debounce 1500 ms into `POST /api/account/sync`. `ProfileCustomizationScreen` renders DiceBear avatars locally (7 styles, schema-validated options → SVG data URI) — no HTTP avatar service.

#### 11.3.3 Local/session storage inventory

All access is wrapped in `try/catch`. `localStorage` is the immediate source of truth; cloud sync is best-effort.

| Key | Purpose |
|---|---|
| `invenio_profiles`, `invenio_active_profile`, `invenio_profile_data:<id>`, `invenio_onboarding` | Profiles + onboarding state |
| `invenio_platform_settings`, `invenio_interface_language` | Settings (RTL applied to `<html>`) |
| `invenio_watchlist`, `invenio_history`, `cinebox_history` | Legacy global keys, migrated into profiles |
| `invenio_watched_titles[:<pid>]`, `invenio_watched_episodes[:<pid>]`, `invenio_not_interested[:<pid>]`, `invenio_ratings[:<pid>]` | Details-screen signals |
| `invenio_notes:<pid>:<mediaId>` | Markdown notes cache |
| `invenio_profile_taste:<id>`, `invenio_analytics_consent`, `invenio_migrated_v1` | Taste picks, consent, one-shot migration flag |
| `invenio:country` | Detected country (24 h TTL, `api.country.is`, 2.5 s timeout) |
| `pos_<provider|mediaId|episode>` | Playback resume position in seconds |
| **sessionStorage:** `invenio_boot_recovery`, `invenio_feed_bucket_seed`, `inv_session_id` | Boot watchdog, feed shuffle bucket (rotates every 180 s), analytics session |

`i18n/en.json` and `i18n/ar.json` each contain **504 keys**; `{var}` substitution and Arabic normalization are handled by `i18n/index.ts`. `useAnalytics` respects consent (on unless explicitly `'0'`), batches events via `keepalive`, and closes sessions with `navigator.sendBeacon()` on `pagehide`.

### 11.4 Embed allowlist

`src/shared/embed-hosts.ts` is the **single source of truth**, dependency-free so both Worker and browser can import it:

```mermaid
flowchart LR
    E["TMDBProvider.streams()<br/>emits bingeapi.st URL"] --> A["KNOWN_EMBED_HOSTS<br/>youtube.com · youtube-nocookie.com<br/>player.vimeo.com · bingeapi.st"]
    A --> S["ScopedPlayer.isAllowedEmbedUrl()"]
    S -->|"https + exact host or *.subdomain"| I["Render iframe (autoplay; fullscreen)"]
    S -->|"anything else"| B["BlockedEmbed: 'This embed host is not allowed.'"]
```

`ScopedPlayer` additionally: attempts native fullscreen on mount (with one retry on iframe load), closes on `Escape`, uses `referrerPolicy="strict-origin-when-cross-origin"`, and neutralizes the iframe to `about:blank` on unmount. **Never fork a second host list** — a host emitted by a provider but missing from this file is blocked at playback.

### 11.5 PWA & boot resilience

| Setting | Value | Why |
|---|---|---|
| Manifest | `INVENIO — Media Discovery & Streaming`, `display: standalone`, theme `#0b0f19` | Installable app |
| Update strategy | `registerType: 'autoUpdate'`, `skipWaiting`, `clientsClaim` | Fresh deploys take over immediately |
| Precache | `**/*.{js,css,ico,png,svg,woff,woff2}`, max 8 MB | **Never** precache `index.html` |
| Navigation fallback | `navigateFallback: undefined` | Navigations always hit network for current asset hashes; avoids stale-hash blank screens |
| Runtime caches | Google Fonts + gstatic, `CacheFirst`, 1 year, 10 entries | Perf without stale SPA shell |
| Dev | `devOptions.enabled: true`, `type: 'module'` | Service worker active in dev |
| Boot watchdog | inline in `index.html`, `invenio_boot_recovery` in `sessionStorage` | One-shot recovery from stale-cache incidents; cleared by `markBooted()` |
| Updates | registration checks `r.update()` hourly | Long-lived tabs refresh SW |

---

## 12. Authentication & safety model

```mermaid
flowchart TB
    subgraph Edge["Client edge"]
        K["VITE_CLERK_PUBLISHABLE_KEY<br/>(build-time, pk_test_/pk_live_)"] --> CP["ClerkProvider"]
        CP --> S["Live Clerk session"]
    end
    S --> G["App.tsx: isSignedIn gate"]
    G --> P["Profile gate + kids audience"]
    P --> F["filterForAudience() on every visible list"]

    subgraph Server["Server / Worker"]
        B["Authorization: Bearer token"] --> V["verifyToken(CLERK_SECRET_KEY)"]
        V --> U["user id or 401"]
    end

    subgraph Network["Network boundary"]
        PR["/api/proxy: same-origin headers + SSRF guard"]
        EM["iframes: embed-host allowlist"]
    end
```

| Control | Implementation | Failure mode |
|---|---|---|
| Missing/invalid publishable key | `isClerkEnabled()` in `src/app/lib/clerk.ts` | Fail-closed notice, app never mounts |
| Boot exception | `BootErrorBoundary` in `main.tsx` | Explanatory error screen, never a bypass |
| Session gate | `isSignedIn` from `useUser`/`useAuth`/`clerk.session` | `AuthScreen` |
| Data-route auth | Clerk `verifyToken` + `Bearer` header | 401 |
| Kids mode | `filterForAudience()` in client and worker | Mature items filtered at both layers |
| Profile isolation | Switch resets tab, search, details, player state | No cross-profile leakage |
| Segment proxying | Caller header check + SSRF blocklist | 403 |
| Embed sandbox | `KNOWN_EMBED_HOSTS` | `BlockedEmbed` |
| Secrets | Worker `[vars]` are non-secret; keys via `wrangler secret` | No secrets in git |

---

## 13. The `invenio-SDK` package

A local workspace dependency (`"invenio-sdk": "file:./invenio-SDK"`), version `1.0.0-beta.2`, describing itself as *"TypeScript SDK for searching and streaming content across 131 CloudStream provider sources"*. It has its own `AGENTS.md` and a binding `CODE_OF_CONTRACT.md`.

> **Current status: dormant.** No file in the app or Worker imports `invenio-sdk`; commit `ae9f7d0` deleted `src/worker/providers/invenio-sdk.ts`, `src/worker/lib/invenio-aggregator.ts`, the `/api/sdk/*` routes, and the `predev`/`predeploy` SDK build hooks. The dependency and `sdk:build`/`sdk:update` scripts remain. `invenio-SDK/dist/` is **gitignored**, so a clean checkout must run `npm run sdk:build` before typechecking. `test_import.mjs` is the one-off smoke script that still exercises the package.

### 13.1 Structure

| Path | Role |
|---|---|
| `src/index.ts` | Public exports: `Invenio`, core classes, `SCRAPER_REGISTRY`, debug helpers |
| `src/core/Invenio.ts` | Facade: `search → getDetails → getStreams`, plus `watch`, `getTrending`, `getProviders` |
| `src/core/ProviderRouter.ts` | Parallel `searchAll` with 8 in flight, 8 s per-provider timeout, `allSettled` isolation, dedupe by URL |
| `src/core/StreamResolver.ts` | `loadLinks` with timeout, `parseQuality`, `sortByQuality` |
| `src/core/PluginRegistry.ts`, `RepositoryManager.ts` | Extension and data-management primitives |
| `src/types/index.ts` | `ProviderScraper` contract: `{ id, name, language, types, search, load, loadLinks(data, season?, episode?) }` |
| `src/providers/<Language>/` | Arabic 39 · Multi 39 · German 26 · Brazilian 11 · English 9 · Hindi 7 = **131** (10 `enabled: false`, 121 enabled; 17 `requiresCloudflare: true`) |
| `src/extractors/` | 10 host extractors: doodstream, filemoon, gdflix, hubcloud, okru, streamtape, streamwish, vidhide, vidmoly, voe — **not re-exported from the root barrel** |
| `src/scrapers/index.ts` | `SCRAPERS` array → `SCRAPER_REGISTRY` keyed by id; `validateRegistry()` checks duplicates, non-empty id/name/language/types, and the three required methods |
| `src/cloudflare/` | `cfFetch`, cookie mirror, capability probe, Cloudflare-specific errors |
| `src/debug/` | Opt-in observer/logger/probe/doctor (`new Invenio({ debug: true })`) |
| `src/cli/` | Zero-dependency CLI (`bin: invenio`) |
| `kotlin-source/` | Read-only Kotlin reference ports — never imported at runtime |

### 13.2 CLI

```bash
npm run sdk:build          # install + tsc → invenio-SDK/dist
node invenio-SDK/dist/cli/index.js search "Inception" --language en --json
node invenio-SDK/dist/cli/index.js doctor "Inception" --language en --type Movie
node invenio-SDK/dist/cli/index.js providers --language ar --json
```

Commands: `search`, `details`, `streams`, `play`, `doctor`, `providers`. Flags: `--provider`, `--language`, `--type`, `--page`, `--season`, `--episode`, `--timeout`, `--json`, `--debug`.

### 13.3 Cloudflare-protected providers

17 providers set `requiresCloudflare: true` and route **all** GETs through `cfFetch` (GhostFetch, a ~15 MB TLS-fingerprint-spoofing engine — no browser, no solver). On Workers/Vercel Edge/Deno they are silently skipped (`CloudflareUnsupportedError` is never caught in scrapers). Override with `INVENIO_CLOUDFLARE=full|disabled|unsupported`; long-lived processes must call `cfFetchCleanup()` at shutdown.

### 13.4 Testing & status

```bash
npm --prefix invenio-SDK test        # 347 mocked unit + contract tests, no network
npm --prefix invenio-SDK run test:e2e # LIVE sites, ~30 s/test — never the default
```

`PROVIDER_STATUS.md` tracks `queued / done / blocked` and tier with `lastVerified` dates; `done` downgrades to `unverified` after 30 days. The contract test validates scraper shape only, not live behavior. `docs/PLAYBACK_VERIFICATION.md` has probe-verified search → details → streams chains with copy-pasteable `mpv` commands (Aflaam, Dubbindo, MediaCCC); HLS chains are not yet verified.

> **SDK docs drift:** `CODE_OF_CONTRACT.md` is binding but stale (says 53 providers, 7 extractors, `camoufox-js`; reality is 131, 10, `ghostfetch`). `SDK_STREAMING_AUDIT.md` describes the deleted `/api/sdk/*` pipeline. `README.md` badges say 1.0.0/347 tests while the package is `1.0.0-beta.2`. `npm run lint` in the SDK is stale (no ESLint dependency).

---

## 14. Configuration reference

| Variable | Scope | Required | Default | Consumed by | If missing |
|---|---|---|---|---|---|
| `VITE_CLERK_PUBLISHABLE_KEY` | Build-time client + Worker `[vars]` | **Yes** | — | `main.tsx`, `vite.config.ts` | Fail-closed "Authentication is not configured" screen |
| `CLERK_SECRET_KEY` | Worker secret / `.env` | For data routes | — | `worker/lib/auth.ts` | All authenticated data routes return 401 |
| `DATABASE_URL` | Worker secret / `.env` | For data routes | — | `src/db/client.ts` | `getDb()` throws `DATABASE_URL is not set` |
| `TMDB_API_KEY` | Worker secret / `.env` | Optional | demo fallback key | TMDB provider, taste, collections | Real metadata degrades to demo key + static fallbacks |
| `STREMIO_ADDON_URL` | Worker var | Optional | `https://v3-cinemeta.strem.io` | `StremioProvider` (unregistered) | Default used |
| `APP_URL` | Worker `[vars]` / `.env` | Optional | `https://invenio.workers.dev` | Links/redirects | — |
| `PORT` | `.env` (local) | Optional | `3000` | `server.ts` | Invalid values warn and fall back to 3000 |
| `GEMINI_API_KEY` | `.env` | Optional | — | Legacy `src/providers/gemini_ai.ts` | Gemini features unavailable |
| `DISABLE_HMR` | shell env | Agent aid | — | `vite.config.ts` | `true` disables HMR and file watching |
| `INVENIO_CLOUDFLARE` | SDK env | Optional | auto-probe | SDK `cfFetch` | Runtime probing decides |
| `CLOUDFLARE_API_TOKEN` | shell env | Deploy only | — | Wrangler | Use `npx wrangler login` instead |

> `cloudflare-adapter.ts` copies string `env.*` values into `process.env` at request time (guarded by `nodejs_compat`, never overwriting existing keys). New Worker code should read from `env` directly where practical.

**Build-time key gotcha:** `vite.config.ts` first reads `process.env.VITE_CLERK_PUBLISHABLE_KEY`, then falls back to parsing the key out of `wrangler.toml`, then `''`, and injects it with `define`. Adding a key in the dashboard alone has no effect until rebuild + redeploy.

---

## 15. Build & deployment

### 15.1 Deployment flow

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant npm as npm scripts
    participant Vite as Vite build
    participant Wrangler as Wrangler
    participant CF as Cloudflare edge

    Dev->>npm: npm run deploy:dry
    npm->>Vite: vite build → dist/ (SPA + PWA assets)
    Vite-->>npm: assets
    npm->>Wrangler: wrangler deploy --dry-run (validation, no auth)
    Dev->>npm: npm run deploy
    npm->>Vite: vite build → dist/
    npm->>Wrangler: wrangler deploy
    Wrangler->>CF: upload Worker (src/worker/entry.ts) + dist/ as ONE unit
    CF-->>Dev: https://invenio.<subdomain>.workers.dev
    Note over CF: /api/* → Worker code; everything else → ASSETS (SPA fallback)
```

### 15.2 Scripts

| Script | Command | Effect |
|---|---|---|
| `dev` / `start` | `tsx server.ts` | Express + Vite middleware on `PORT` |
| `build` | `vite build && npx esbuild src/worker/entry.ts --bundle … --outfile=dist/_worker.js` | Client assets **and** a bundled worker file |
| `deploy` | `vite build && wrangler deploy` | Production deploy |
| `deploy:dry` | `vite build && wrangler deploy --dry-run` | Bundle validation without auth |
| `deploy:pages` | `vite build && wrangler pages deploy dist` | Legacy Pages path — **not** the current architecture |
| `dev:worker` | `vite build && wrangler dev` | Local full-stack parity |
| `lint` | `tsc --noEmit` | Typecheck only (no ESLint, no app tests) |
| `preview`, `clean`, `cf:types` | Vite preview / rm -rf / `wrangler types` | Utilities |
| `secret:tmdb` | `wrangler secret put TMDB_API_KEY` | Store production secret |
| `sdk:build` / `sdk:update` | npm prefix + tsc / git pull + build | Maintain the local SDK |
| `db:generate` / `db:migrate` / `db:studio` | `drizzle-kit …` | Schema migration workflow |

> **Note:** `build` emits `dist/_worker.js` via esbuild, but `wrangler.toml: main` points to `src/worker/entry.ts` and Wrangler bundles TypeScript itself. Do not assume the prebundled file is what production executes; verify against `wrangler.toml` before relying on it.

### 15.3 First-time setup

```bash
npx wrangler login
# or: export CLOUDFLARE_API_TOKEN="<token>"  (Workers Scripts: Edit, Account Settings: Read)

cp .dev.vars.example .dev.vars          # fill local secrets
npm run secret:tmdb                      # production TMDB key (encrypted)
npx wrangler secret list                 # verify
npm run deploy:dry                       # validate bundle + assets
npm run deploy                           # real deploy
```

Optional custom domain: uncomment `[[routes]]` in `wrangler.toml`, or use the Cloudflare dashboard → Workers & Pages → invenio → Custom Domains.

### 15.4 Observability

`wrangler.toml` enables logs (head sampling 1, invocation logs, persist), traces (head sampling 1, persist), and issue detection at 100% for debugging. Smart Placement is available but commented out.

### 15.5 Worker caveats

| Caveat | Detail |
|---|---|
| `process.env` | Doesn't natively exist; adapter bridges `env.*` via `nodejs_compat` |
| `Buffer` | Unavailable; proxy uses `Uint8Array`, 4KHDHub uses Web `btoa` |
| Memory cache | Per-isolate; 20–600 s TTLs are fine, but it is not durable/shared |
| Subrequest limit | ~50 per invocation; cold `/api/collections` fans out ~70 TMDB calls — cache saves you |
| 25 s race | Timer starts **after** the handler promise resolves; a handler that never resolves isn't covered |
| Proxy abuse | Same-origin, SSRF-guarded, but unauthenticated — add rate limiting before publicizing |
| Env leakage | `wrangler types` can pick up `.env` keys into generated types; secrets still come from `wrangler secret` |

---

## 16. Testing & verification

| Command | Scope | Network? |
|---|---|---|
| `npm run lint` | App + Worker typecheck (`tsc --noEmit`) | No |
| `npx tsx verify.tsx` | One-off DiceBear avatar render/sanitize check (not a suite) | No |
| `src/app/components/ScopedPlayer.test.tsx` | Component test file present, but the app has no configured test runner | — |
| `npm run sdk:build` | Required once on a clean checkout — SDK `dist/` is gitignored | No |
| `npm --prefix invenio-SDK test` | 347 mocked unit + contract tests | No (`nock`) |
| `npm --prefix invenio-SDK run test:e2e` | Live provider end-to-end tests, ~30 s each | **Yes** — never the default |
| `npx vitest run <path>` | Single SDK test | No |

Manual smoke checklist after a deploy: `GET /api/health`, `GET /api/providers`, `GET /api/search?q=…`, open a title → details → play, sign out → `AuthScreen`, remove the Clerk key → fail-closed screen, paste a `/api/proxy` URL directly → expect 403.

---

## 17. Known limitations & stale documentation

| Item | Reality | Action |
|---|---|---|
| Old README "Hono, React 18, Cloudflare Vite plugin" | Actual: Express 4, React 19, plain Vite + PWA plugin | Corrected in this document |
| Old README provider table | Four worker provider classes exist but only `tmdb` is registered | Trust `registry.ts` |
| Old README "Pages/Wrangler split" | Single Worker with `ASSETS` binding | Trust `wrangler.toml` |
| `CLOUDFLARE_DEPLOY.md` Option 1 (Pages Functions) | Contradicts single-Worker config | Follow `CLOUDFLARE_WORKER_DEPLOY.md` and `wrangler.toml` |
| `AGENTS.md` references `src/worker/providers/vidrift.ts` | File was deleted; BingeAPI embeds replaced it | `embed-hosts.ts` is the current allowlist source |
| `AGENTS.md` says `build` is `vite build` only | `package.json` also runs an esbuild worker bundle | Trust `package.json` |
| `cache.ts` doc says "Cloudflare Cache API" | It is a per-isolate `Map` | Don't assume cross-colo sharing |
| `api.ts` sends `category`, worker search ignores it | Category is effectively a client-side concept | — |
| `LANGUAGE_COUNTRY_MAP` / `COUNTRY_NAMES` | Hard-coded country/language lists; keep in sync if adding locales | — |
| `MORE` tiers in SDK `PROVIDER_STATUS.md` | Status table is a dated measurement, not a guarantee | Re-run doctor before relying |
| `moviebox.rs` / `dhakaflix.rs` in `SKIPPED.md` | Rust-repo paths; intentionally never ported | Do not re-enable |
| `vite.config.ts` HMR block | Agent-editing aid keyed on `DISABLE_HMR` | Do not modify |
| SDK installed but unused | No runtime imports; `/api/sdk/*`, aggregator, and pre-build hooks deleted in `ae9f7d0`; `SDK_STREAMING_AUDIT.md` describes a pipeline that no longer exists | Don't rely on SDK routes; run `npm run sdk:build` manually if you need the package |
| SDK `CODE_OF_CONTRACT.md` | Says 53 providers / 7 extractors / `camoufox-js`; actual 131 / 10 / `ghostfetch` | For SDK work, follow `invenio-SDK/AGENTS.md` + source |
| `ScopedPlayer.test.tsx` | Stale: expects a click-to-activate sandbox state the component no longer has; imports `vitest`/testing-library absent from root deps | Do not treat it as an active suite |
| `CLOUDFLARE_DEPLOY.md` | Option 1 recommends Pages Functions; Option 2 invents `src/worker-cloudflare-entry.ts`, `invenio-api`, 2024 compat date, `VITE_API_URL` | Use `CLOUDFLARE_WORKER_DEPLOY.md` + `wrangler.toml` |
| `CLOUDFLARE_WORKER_DEPLOY.md` | Says `deploy:dry` expects 19 asset files (build now emits more); written as if SDK provider routes still exist | Trust the build output, not the count |
| Legacy `src/providers/` | 5-minute `Map` cache; still registers static demo `dhakaflix` (contradicting `SKIPPED.md`) and `gemini_ai` (`gemini-2.5-flash`, 6 suggested items, 3 hardcoded fallbacks) | Never assume fixes here affect the live API |
| Proxy large-file limitation (`SDK_STREAMING_AUDIT.md` 3.2, OPEN P0) | 10 s total timeout + 200 MB cap → 413 for large MP4 range requests (e.g. 1.7 GB Aflaam file) | Known issue; streaming direct large files may fail |
| `wrangler.toml` `issue_detection` | Wrangler warns the field is unsupported | Harmless warning |
| `scripts/generate-icons.js` | Uses `sharp`, which is not a declared dependency | Icons are pre-generated in `public/`; script is a utility |
| `metadata.json` | Declares `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` for a legacy/Node-only provider | No live Worker route uses Gemini |

---

## 18. Troubleshooting

| Symptom | Likely cause | Fix / check |
|---|---|---|
| "Authentication is not configured" | Missing/invalid/placeholder `VITE_CLERK_PUBLISHABLE_KEY` | Set a real `pk_test_`/`pk_live_` key, then **rebuild + redeploy** |
| No verification code arrives | Clerk dashboard lacks email-code verification | Enable it in Clerk settings |
| Blank screen after deploy | Stale SW served old `index.html` with missing hashed assets | Ensure `navigateFallback: undefined`; check boot watchdog recovery |
| Stream works in app, 403 in a new tab | Proxy same-origin caller check requires `Origin`/`Referer` | Test with page-origin headers; localhost is also allowed |
| "This embed host is not allowed" | Provider emitted a host missing from `embed-hosts.ts` | Add it there only — never fork a second list |
| `Too many subrequests` on collections | ~70 TMDB fan-out on a cold isolate | Warm the cache; reduce fan-out |
| 504 from an API route | Handler resolved without sending a response | Ensure every handler path calls `res.send`/`res.json` |
| 401 on account/notes/settings routes | Missing Bearer token or `CLERK_SECRET_KEY` | Check `authFetch.ts`, `wrangler secret list` |
| `DATABASE_URL is not set` | Neon URL absent in runtime env | Set as Worker secret / `.env` |
| Generic/empty search results | TMDB key missing or upstream failure → fallback curator list | Set `TMDB_API_KEY`; check `/api/health.hasTmdbKey` |
| Kids profile still shows mature title | Missing certification/genre fields on the item | Ensure `MediaItem` carries `adult`, `certification`, `genreIds` |
| `npm install` fails in CI | A `bun.lock` was restored | Delete it; use `package-lock.json` |
| `tsc`/Vite can't resolve `invenio-sdk` on a clean clone | SDK `dist/` is gitignored and build hooks were removed | Run `npm run sdk:build` once |
| Large MP4 stream returns 413 | Proxy 200 MB cap + 10 s timeout before buffering | Known limitation (audit 3.2) — try another mirror |
| Vite `__dirname` warning in build | Native config loader notice | Harmless |
| Wrangler warns about `issue_detection` | Unsupported config field | Harmless |

---

## 19. Repository map & document index

### Top-level files

| File | Purpose |
|---|---|
| `README.md` | This document — the comprehensive entry point |
| `AGENTS.md` | Agent guardrails, gotchas, authoritative-ish architecture notes (verify against config) |
| `SKIPPED.md` | Deliberately skipped providers and why |
| `CLOUDFLARE_WORKER_DEPLOY.md` | Current single-Worker deployment notes and caveats |
| `CLOUDFLARE_DEPLOY.md` | Older deployment doc — Option 1 contradicts current architecture |
| `SDK_STREAMING_AUDIT.md` | Audit of SDK streaming behavior |
| `prompts.md` | Historical prompt/spec material |
| `server.ts` | Local Express shell |
| `vite.config.ts` / `tsconfig.json` | Build and typecheck config |
| `wrangler.toml` | Deployment config (authoritative for routing) |
| `drizzle.config.ts` / `neon.ts` / `drizzle/` | Database tooling; 4 migrations: `0000` core tables, `0001` details tables, `0002` `taste_favorites`, `0003` notes (drops `liked_items`) |
| `verify.tsx` / `test_import.mjs` / `scripts/generate-icons.js` | One-off DiceBear render check, SDK smoke test, icon generator |
| `_preview.html` / `_vite_preview.config.ts` | Standalone `TastePicker` preview (port 5199, `/api` → 3111) |
| `index.html` | SPA shell, SEO/meta tags, boot watchdog |
| `public/` | PWA icons, logos, verified brand assets |

### SDK sub-repo documents

| Document | Role |
|---|---|
| `invenio-SDK/README.md` | Install, CLI, debug mode, Cloudflare note, coverage |
| `invenio-SDK/CODE_OF_CONTRACT.md` | **Binding** contract — overrides prompts on conflict |
| `invenio-SDK/AGENTS.md` | Commands, scope, module rules, architecture, testing |
| `invenio-SDK/PROVIDER_STATUS.md` | 131-provider status/tier/verification tracking |
| `invenio-SDK/RoadMap.md` | Planned work |
| `invenio-SDK/docs/PLAYBACK_VERIFICATION.md` | Probe-verified playback chains |
| `invenio-SDK/docs/CHAIN_VERIFICATION.md`, `HLS_VERIFICATION.md`, `LANGUAGE_SWEEP.md` | Verification records |

---

<div align="center">

**Rule of thumb:** when docs and config disagree, trust `wrangler.toml`, `package.json`, and the source in `src/worker/` — they describe what actually ships.

</div>
