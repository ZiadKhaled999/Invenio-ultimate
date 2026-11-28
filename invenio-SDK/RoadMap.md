# invenio-sdk — RoadMap

Public API (locked):
```typescript
import { Invenio } from 'invenio-sdk';
const invenio = new Invenio({ language: 'ar', timeout: 8000 });

// Core (1:1 with Kotlin providers)
const results = await invenio.search({ query: 'Inception', type: 'Movie' });
const details = await invenio.getDetails({ url: results[0].url, provider: results[0].provider });
const streams = await invenio.getStreams({ data: details.data, provider: results[0].provider });

// Convenience
const trending = await invenio.getTrending({ type: 'Movie' });           // aggregated getMainPage()
const best = await invenio.watch({ query: 'Inception', type: 'Movie', subtitles: 'ar' });
const subs = await invenio.getSubtitles({ query: 'Inception', year: 2010, language: 'ar' });
// Series flow — one search fans out to all providers (servers); user picks
// server (= provider/language) → season → episode → quality + subs
const series = await invenio.search({ query: 'Breaking Bad', type: 'TvSeries' });
const show = await invenio.getDetails({ url: series[0].url, provider: series[0].provider });
// show.episodes → [{ season: 1, episode: 1 }, { season: 1, episode: 2 }, ...]
const ep = await invenio.getStreams({ data: show.data, provider: series[0].provider, season: 1, episode: 1, subtitles: 'ar' });
const providers = invenio.getProviders({ language: 'ar' });              // for UI pickers / status badges
```

Kotlin reference source on disk: 6 supported language folders, 133 files
(`Arabic/` 39, `Brazilian/` 11, `English/` 11, `German/` 26,
`Hindi/` 7, `Multi/` 39). The 5 unsupported languages (`Bangladeshi/` 19, `Indonesian/` 45,
`Italian/` 60, `Ukrainian/` 21, `Vietnamese/` 3; 148 files) have been deleted and
will never be ported.

---

## Phase 0 — Foundation

- [ ] 0.1 `package.json` (`invenio-sdk`), strict `tsconfig.json`, eslint + prettier
- [ ] 0.2 Runtime deps: `axios`, `cheerio`. Dev deps: `vitest`, `nock` (HTTP mocking)
- [ ] 0.3 Move the 6 supported Kotlin language folders under `kotlin-source/` (read-only reference, never imported by `src/`)
- [ ] 0.4 `src/types/index.ts` — `ProviderScraper`, `MediaResult`, `LoadResult` (incl. `episodes?: Episode[]` — **required for series**: `Episode = { season, episode, name?, url? }`, carried straight from Kotlin `load()`), `StreamResult`, `Subtitle` (`{ url, lang, label, source }` — replaces `any[]` in `StreamResult.subtitles`), `PluginMetadata`, `InvenioOptions` (incl. optional `opensubtitlesKey`)
- [ ] 0.5 `PROVIDER_STATUS.md` at root — one row per provider: `language | provider | kotlin file | status (queued/porting/done/blocked) | tier`
- **Exit:** `npm run build` passes, types import cleanly, status file lists all 133 supported providers as `queued` (148 deprecated providers excluded).

## Phase 1 — Core (`src/core/`, ~500 lines)

- [ ] 1.1 `RepositoryManager.ts` — fetch `repo.json` + `plugins.json` per repo URL, disk/memory cache with TTL, `sourceAvailable` detection (has Kotlin vs `.cs3`-only)
- [ ] 1.2 `PluginRegistry.ts` — filter plugins by `language` + `type`; maps plugin → scraper id
- [ ] 1.3 `ProviderRouter.ts` — parallel `search()` fan-out, per-provider timeout, failure isolation, result merge + dedupe
- [ ] 1.4 `StreamResolver.ts` — calls `scraper.loadLinks()`, routes embed URLs through host extractors, sorts by quality
- [ ] 1.5 `Invenio.ts` — public class: `constructor(options)`, `search()`, `getDetails()` (returns `episodes[]` for series), `getStreams()` (accepts `season`/`episode`/`subtitles`, passed through to `loadLinks(data, season, episode)` like Kotlin)
- [ ] 1.6 `src/scrapers/index.ts` — `SCRAPER_REGISTRY: Record<string, ProviderScraper>` (+ validation that every entry implements the interface)
- [ ] 1.7 Convenience API on `Invenio` — `getTrending()` (aggregates scrapers' `getMainPage()`), `watch()` (search → getDetails → getStreams → best quality; takes `season`/`episode` for series and optional `subtitles: '<lang>'` that also resolves subs), `getProviders()` (registry listing for UI, filterable by `language` + `type` so the app can render "server" cards per title), `setLanguage()`/`setOptions()`, `getStatus()` (per-provider health from last E2E result)
- **Exit:** Dailymotion (already ported) works end-to-end through `new Invenio()` — search → getDetails → getStreams return real links; `watch()` returns best stream in one call.

## Phase 2 — Cloudflare solver (`src/cloudflare/solver.ts`)

- [ ] 2.1 `@camoufox/camoufox` integration (Node 22.15+), headless session helper
- [ ] 2.2 Cookie caching — solve once per domain, reuse `cf_clearance` until expiry
- [ ] 2.3 `solve(url): Promise<Cookie[]>` API consumed by scrapers; fallback to plain axios when no challenge
- [ ] 2.4 Unit tests with mocked challenge pages; one live test against a known CF-protected provider
- **Exit:** solver bypasses Cloudflare on a live test domain; unblocks the 7 Arabic providers (Anim3rb, Anime4up, Cimalight, Egydead, Elif, Faselhd, Witanime).
- **Depends on:** Phase 1 (resolver calls the solver).

## Phase 3 — Host extractors (`src/extractors/`)

Replaces Kotlin's `loadExtractor()`. Port top hosts first (~80% coverage):
- [ ] 3.1 Streamtape, 3.2 Doodstream, 3.3 Filemoon, 3.4 Voe, 3.5 Vidhide
- [ ] 3.6 Extractor auto-router: URL pattern → extractor module; unknown hosts return a clear `UnsupportedHost` error (never silent)
- [ ] 3.7 Subtitle sources (`src/subtitles/`) — OpenSubtitles API client (uses `opensubtitlesKey` from options; skipped gracefully when absent) + 2–3 keyless scraped subtitle providers as zero-config fallback; backing `getSubtitles()` and the `subtitles` param of `watch()`
- **Exit:** each extractor has a live test resolving a real embed URL to `.m3u8`/`.mp4`.

## Phase 4 — Tier 1 providers (JSON APIs, fast wins)

Dailymotion ✅ already done. Then:
- [ ] 4.1 InternetArchive, 4.2 Invidious, 4.3 Twitch, 4.4 YouTube, 4.5 NetflixMirror, 4.6 DisneyPlus, 4.7 HotStarMirror, 4.8 PrimeVideoMirror, 4.9 StreamFlix, 4.10 CineAgora, 4.11 EmbedTV
- **Exit:** each passes the provider contract test (Phase 8.2) + one live E2E search.

## Phase 5 — Tier 2 bulk ports (simple HTML scrapers, ~200 providers)

One language at a time, easiest first:
- [ ] 5.1 English → 5.2 Hindi → 5.3 German → 5.4 Brazilian → 5.5 Multi → 5.6 Arabic (non-CF)
- Per provider: port `search` → `load` → `loadLinks`, register in `SCRAPER_REGISTRY`, flip status in `PROVIDER_STATUS.md`
- **Exit per language:** all providers `done` or `blocked` (with reason), contract tests green.

## Phase 6 — Tier 3 Cloudflare providers (~10)

- [ ] 6.1 The 7 Arabic CF providers via solver from Phase 2
- [ ] 6.2 Any Tier 2 provider discovered behind CF during Phase 5
- **Depends on:** Phase 2.

## Phase 7 — Tier 4 encrypted / special (~20)

Providers with custom crypto/obfuscation (e.g. TukTukcima-style AES chains). Port case-by-case, document the cipher in the provider file header.

## Phase 8 — End-to-end test suite (`tests/`)

```
tests/
├── unit/
│   ├── core/            ← router (mocked scrapers), registry, resolver
│   ├── extractors/      ← one file per extractor, mocked HTTP via nock
│   └── cloudflare/      ← solver, mocked challenge pages
├── contract/
│   └── scraper.contract.test.ts   ← runs against EVERY registry entry (see 8.2)
├── e2e/
│   ├── search.e2e.test.ts         ← live: search returns results per language
│   ├── details.e2e.test.ts        ← live: getDetails returns title + data
│   ├── streams.e2e.test.ts        ← live: getStreams returns ≥1 playable URL (HEAD-check)
│   └── fixtures.ts                ← known-good query per provider (e.g. "Inception"/Movie)
└── helpers.ts
```

- [ ] 8.1 **Unit tests** — mocked HTTP only, run on every commit. Target: `src/core/*`, each extractor, solver logic.
- [ ] 8.2 **Contract test** (most important) — for each `SCRAPER_REGISTRY` entry, assert: implements all 4 methods; `search('Inception')` returns `MediaResult[]` with `url`+`provider`; `getDetails()` returns `LoadResult` with non-empty `data`; `getStreams()` returns ≥1 `StreamResult` with `url`+`quality` and typed `subtitles: Subtitle[]`. Plus API-level tests: `getTrending()` non-empty per language, `watch()` returns stream (+ subs when `subtitles: 'ar'`), `watch()` with `season`/`episode` resolves episode-specific streams, `getSubtitles()` returns ≥1 Arabic sub for a known title, `getProviders()` matches registry. Series scrapers additionally assert `getDetails()` returns non-empty `episodes[]` with `season`/`episode` numbers. Runs mocked in CI, live nightly.
- [ ] 8.3 **Live E2E** (`*.e2e.test.ts`, excluded from default `npm test`, run via `npm run test:e2e`) — real network against a rotating sample: 1 provider per language for search/details/streams; full sweep nightly in CI with retries; failures auto-file the provider as `blocked` in `PROVIDER_STATUS.md`.
- [ ] 8.4 **Registry coverage test** — every `.kt` file under `kotlin-source/` has a matching registry entry or an explicit `blocked` reason; fails CI on drift.
- [ ] 8.5 **Performance budget** — `search()` across one language resolves within `timeout + 2s`; router cancels stragglers (assert with fake timers).
- **Exit:** `npm test` (unit + contract mocked) green on every commit; `npm run test:e2e` green on sampled providers; nightly full sweep reporting.

## Phase 9 — Docs & publish

- [ ] 9.1 `README.md` — install, 3-call quickstart, language list, `InvenioOptions` reference
- [ ] 9.2 `PROVIDER_STATUS.md` kept current (CI check in 8.4 enforces it)
- [ ] 9.3 Publish `invenio-sdk` v0.1.0 (core + Tier 1), then minor versions per language completed

---

**Suggested execution order:** 0 → 1 → 8.1/8.2 skeleton (write contract test early, it drives all ports) → 3 → 4 → 2 → 5 → 6 → 7 → 8.3 → 9.
