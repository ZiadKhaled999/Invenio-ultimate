# Phase 2 (CF solver) + Phase 5 (Tier 2) — implementation task brief

Status: **green baseline** — `npm run build` (tsc strict) passes, `npm test` = 6/6 (4 Dailymotion
mocked + 2 contract tests). `npm run test` excludes `*.e2e.test.ts`. Dailymotion is the live
end-to-end reference. 12 providers registered in `SCRAPER_REGISTRY`; 281 rows in
`PROVIDER_STATUS.md` (Dailymotion = `done`). All imports use ESM `.js` suffixes; run
`npx tsc -p tsconfig.json --noEmit` after every change.

## What this brief covers
- Phase 2 (Cloudflare solver + `cfFetch` wrapper) — the compatibility enabler.
- Phase 5 (Tier 2 bulk ports) split into independent (non-CF) and dependent (CF Arabic) batches.
- Phase 3.7 (subtitles) is **out of scope here** — it stays queued until extractors are proven
  against the new providers in the live sweep.

## Dependency graph (why this is two phases run together)
- non-CF Tier-2 providers (all languages) = **independent**, port in parallel, zero solver dependency.
- CF Arabic providers (Anim3rb, Anime4up, Cimalight, Egydead, Elif, Faselhd, Witanime) = **depend
  on Phase 2.1**. They import `cfFetch` + `cloudflareSolver`, never raw `axios`.
- So: build the solver AND port non-CF Tier 2 at the same time; start CF Arabic the moment
  2.1 verifies. No ordering conflict — they share no file.

---

## PHASE 2 — Cloudflare solver (`src/cloudflare/`)

### Files to create
1. `src/cloudflare/solver.ts`
2. `src/cloudflare/fetch.ts` (the `cfFetch` thin wrapper)
3. `src/cloudflare/cookies.ts` (in-memory + disk cache, per-host `cf_clearance`)
4. `tests/unit/cloudflare/solver.test.ts` (mocked JS challenge page)

### 2.1 `src/cloudflare/solver.ts` (contract — port agents depend on this shape)
- `import { launch } from '@camoufox/camoufox'`  (add `@camoufox/camoufox` to `package.json` deps;
  Node 22.15+ required — already enforced by `engines`).
- `export interface SolveResult { cookies: Record<string, string>; finalUrl: string }`.
- `export interface SolverOptions { headless?: boolean; maxWaitMs?: number; userAgent?: string }`
  (default UA `Mozilla/5.0 (Linux; Android 13; ...) Chrome/137.0.0.0 Mobile Safari/...` — matches
  the Kotlin `EXACT_USER_AGENT` in `CloudflareSolver.kt`).
- `export class CloudflareSolver` with:
  - `constructor(options?: SolverOptions)`
  - `solve(url: string): Promise<SolveResult>` — launches a **single shared** headless Camoufox
    browser (lazily, reused across calls), navigates to `url`, and waits until the Kotlin-equivalent
    "ready" condition flips true: page no longer contains `"just a moment"` / `"checking your
    browser"` AND `document.readyState === 'complete'` AND the URL is stable (>1.5s) — mirrors
    `Elif/CloudflareSolver.kt` lines 167-208. Then reads `cf_clearance` (and any other name=value
    pairs) from `document.cookie`-equivalent via Juggler, returns `{ cookies, finalUrl }`.
    Reject with `Error('Cloudflare solve timeout for <url>')` past `maxWaitMs` (default 60000,
    matching Kotlin's `60000` polling guard at line 92). Cleanup: close tab, keep browser alive.
- `export const cloudflareSolver = new CloudflareSolver()` (module singleton).
- **NOT** a generic "solve any page" blocker: `solve()` only runs when the caller *knows* a
  challenge is present. It is the CF providers' retry path, not middleware on every request.

### 2.2 `src/cloudflare/cookies.ts`
- `export class CookieJar` with `get(host): Record<string,string> | undefined`,
  `set(host, cookies: Record<string,string>, expiresAtMs?: number)`, in-memory map.
- `export const cfCookies = new CookieJar()` (singleton) — pre-populated from a disk cache at
  `node_modules/.cache/invenio-cf-cookies.json` (best-effort; if read fails, start empty — never
  fatal). On `set`, persist. Matches Kotlin pattern of `savedCookies` reused across threads (line 34,
  82-85 of `egydeadProvider.kt`).
- Lifetime: drop entries older than 30 min (Kotlin relies on `cf_clearance` expiring server-side;
  30 min is a safe staleness cap).

### 2.3 `src/cloudflare/fetch.ts` (the compatibility shim CF ports use)
```ts
export interface CfFetchOptions extends AxiosRequestConfig {
  skipCloudflare?: boolean  // non-CF providers don't import this; only here for testability
}
export async function cfFetch(url: string, opts?: CfFetchOptions): Promise<AxiosResponse>
```
Behaviour (the wire pattern every CF provider follows):
1. `axios.get(url, { headers, timeout: 30 })`.
2. If `status in [403, 503, 429]` **and** `opts.skipCloudflare !== true`:
   - check `cfCookies.get(host)`; if it already has `cf_clearance`, retry once with that Cookie.
   - else `solver.solve(url)` → store cookies via `cfCookies.set(host, result.cookies)` → retry
     with `Cookie` header built from the result.
3. Return final response. Throw the last error if the retry still fails.
- This is the *single* import CF providers use for page fetches — they never touch raw `axios`
  for the challenge-prone pages (`mainUrl`, search, episode pages, watch page). Direct stream
  CDNs (after `loadLinks`) may use raw axios.

### 2.4 Tests
- `solver.test.ts`: mock the Camoufox `launch` + a `page` double; assert `solve` polls until the
  `"just a moment"` string disappears, returns `cf_clearance` from cookies, and respects
  `maxWaitMs`. Mocked only (no live browser) — fast on every commit.
- One **live** test (`tests/e2e/cloudflare.e2e.test.ts`): `cfFetch('https://...')` against one of
  the 7 CF provider domains must return non-200-challenge (e.g. 200 with real content). Excluded
  from `npm test`; runs under `test:e2e`.

### 2.5 Verification gate
- `@camoufox/camoufox` resolvable in `tsc` (types exist even if browser can't launch in CI).
- `npx tsc -p tsconfig.json --noEmit` clean for the 4 new files.
- Mocked solver unit test passes.

---

## PHASE 5 — Tier 2 bulk ports (simple HTML scrapers, ~200 providers)

### Unit of work (identical for every provider)
Per provider subagent:
1. Read `kotlin-source/<lang>/<Provider>.kt`.
2. Port to `src/providers/<Lang>/<Provider>.ts` exporting `export const <name>Scraper: ProviderScraper`.
   - `id` = Kotlin `MainAPI` subclass name; `name`/`language`/`types` from the Kotlin overrides
     (`types` maps Kotlin `TvType` → `MediaType` union; a provider with no `supportedTypes` gets
     `['Others']`).
   - Use `cfFetch` (not raw axios) for all main-site page fetches **if** the provider is one of
     the 7 CF Arabic ones; use axios otherwise.
   - HTTP: axios, 10s timeout, browser UA. HTML: cheerio. Regex: `new RegExp(...)`. Kotlin
     `fixUrl`/`fixUrlNull` → a local `resolveUrl(raw, base)` helper.
   - `load()` returns `LoadResult` with `data` = whatever `loadLinks` needs, and `episodes[]`? for
     series (Kotlin `newEpisode()` → `Episode = { season, episode, name, data }`).
   - `loadLinks(data, season?, episode?)` → `StreamResult[]`. For Kotlin `loadExtractor(url)`:
     `try { return await extractStream(url, referer) } catch (e: UnsupportedHostError) { console.warn(...); }`
     then continue collecting other links (never reject for one bad embed).
   - No `getMainPage` if the Kotlin one uses Android-only APIs (`MainPageRequest`,
     `HomePageResponse`) with no clean HTTP translation — leave it off; `getTrending` will simply
     skip it.
3. Add to `PROVIDER_STATUS.md`: set status `done`/`blocked` + tier `2`, or `done_cf`/`blocked` for
   the CF Arabic ones.
4. Append the import + registry line to `src/scrapers/index.ts`.
5. Run `npx tsc -p tsconfig.json --noEmit` (fix only errors in the provider file; missing-module
   errors from a not-yet-written registry line are expected during fan-out and resolved after).

The `src/scrapers/index.ts` edit is **last** and done by the orchestrator (not the port agents) to
avoid write contention — each port agent only touches its own `<Provider>.ts` + the status file.

### Batch A — non-CF Tier 2 (independent; port in parallel while solver builds)
Order = easiest first (matches roadmap 5.2 → 5.9):

| # | Language | Kotlin dir | Providers (id = file stem) | Notes |
|---|----------|-----------|---------------------------|-------|
| 1 | **English** | `English/` | `InvidiousProvider`, `TwitchProvider`, `NetflixMirrorProvider`, `DisneyPlusProvider`, `HotStarMirrorProvider`, `PrimeVideoMirrorProvider`, `YoutubeProvider` | already partially live from Tier 1 probe — wire + fix |
| 2 | **Hindi** | `Hindi/` | `BollyflixProvider`, `CineStreamProvider`, `MoviesDriveProvider`, `MoviesmodProvider`, `NetflixMirrorProvider`, `OnlineMoviesHindit`, `VegaMovies` | CSX repo; NetflixMirror duplicate-id handled by language-scoped registry? NO — registry is global; name collisions get `<Lang>_<id>` suffix (see §Batch C) |
| 3 | **German** | `German/` | `ARD`, `Arte`, `C3TV`, `Discovery`, `EinschaltenIn`, `FilmPalast`, `HDFilme`, `IptvOrg`, `Kinoger`, `Megakino`, `Moflix`, `Netzkino`, `Serienstream`, `Southpark`, `SpiegelTV`, `Xcine` | |
| 4 | **Brazilian** | `Brazilian/` | `AnimeFire`, `Anitube`, `CineAgora`, `DattebayoBR`, `Doramogo`, `EmbedTV`, `Goyabu`, `MendigoFlix`, `PobreFlix`, `ReiDosEmbeds`, `StreamFlix` | CineAgora (1150 lines) + StreamFlix (962) are the heavy ones |
| 5 | **Bangladeshi** | `Bangladeshi/` | `BDIXCloudTVProvider`, `BanglaPlexProvider`, `BdixBdipTVProvider`, `BdixDhakaFlix`, `BdixICCFtpProvider`, `BdixMyMovieBazarTVProvider`, `BdixRoarZoneTVProvider`, `CircleFtpProvider`, `DflixMoviesProvider`, `DflixSeriesProvider`, `EmwBDProvider`, `FootReplaysProvider`, `FullReplaysProvider`, `FullyMazaProvider`, `MoviPKProvider`, `Mp4MoviezProvider`, `NineKMoviesProvider`, `TheMoviesFlixProvider`, `WatchMoviesPkProvider` | |
| 6 | **Ukrainian** | `Ukrainian/` | `20 providers` — skip `CloudSyncProvider` (no MainAPI; it's a sync service), port the other 20 | |
| 7 | **Indonesian** | `Indonesian/` | 58 providers — fan out 5–6 agents, 10 providers each | heaviest batch |
| 8 | **Italian** | `Italian/` | 47 providers — fan out 4–5 agents | doGior (22 modules) + ItalianProvider (17) |
| 9 | **Multi** | `Multi/` | 38 (cs-karma) — note `Krmzy`/`Latanime`/`LayarKaca`/`TVGarden` also exist in other languages; registry dedupes by id (first wins) — see §Batch C | |
| 10 | **Vietnamese** | `Vietnamese/` | 3: `IPTVProvider`, `MonPlayerProvider`, `XtreamIPTVProvider` | |

Total Batch A ≈ 200 providers.

### Batch B — non-CF Arabic (independent of solver; the rest of Arabic)
From `kotlin-source/Arabic/` minus the 7 CF ones = 28 providers:
`Akwam`, `animerift`, `tuniflix`, `cimatn`, `lody`, `eishk`, `Shahid4u`, `Asia2tv`, `MyCimaProvider`,
`alooy`, `viu`, `syria`, `bristegProvider`, `krmzy`, `tuk` (TukTukcima — embeds `videoland.kt`),
`CimaClubProvider`, `eseek`, `Cee`, `wecimaProvider`, `topcinemaProvider`, `youtube`, `dt` (dima-toon),
`CinemanaProvider`, `yacin`, `tvgarden`, `Animerco`, `Phoenix`, `shahidwbas`, `aflaam`.

Note: `Arabic/youtube.kt` vs `English/YoutubeProvider.kt` — different providers, same theme.

### Batch C — Phase 2.1 gate → CF Arabic (7, dependent)
**Only start after Phase 2.1 verifies (mocked solver test green).**
- `Anim3rb`, `Anime4up`, `Cimalight`, `Egydead`, `Elif`, `Faselhd`, `Witanime`.
- Pattern: replace every `app.get(url, headers)` in the Kotlin with `cfFetch(url, { headers, timeout })`.
  On 403/503/429, `cfFetch` solves + retries internally — the provider code itself stays simple.
- Kotlin `android.webkit.CookieManager` cookie harvesting (egydead lines 70-73) → drop; `cfFetch`
  manages cookies centrally.
- Kotlin per-thread Mutex → drop; `cfFetch`'s cookie cache is process-wide.

### Registry ID-collision policy (the "itch" case the user raised)
Two providers from different repos can share a Kotlin class name (e.g. `YouTubeProvider` in both
`English/` and `Italian/`). Policy:
- Registry key = `id`. If a collision is detected when wiring `src/scrapers/index.ts`, suffix the
  later one: `YouTubeProvider` + `Italian_YouTubeProvider`. The port agent must set
  `scraper.id` to the **uniquely-suffixed** value at write time? NO — `id` should stay faithful to
  the Kotlin class name; dedup-suffixing happens at **registry assembly time** in
  `src/scrapers/index.ts` (orchestrator step). Provider `name`/`provider` field on results is
  unaffected. Document in status file which collisions happened.

---

## CROSS-CUTTING RULES (every subagent)
- **File discipline:** one `.ts` file per provider; imports use `.js` suffix; `import type` for types.
- **No `npm install`** inside agents — the orchestrator runs it once after adding
  `@camoufox/camoufox` (Phase 2) and after Phase 4 (already done, deps exist).
- **Test discipline:** each provider passes the contract test (8.2 shape: all 4 methods, `search`
  returns `MediaResult[]` with `url`+`provider`, `getDetails` non-empty `data`, `getStreams` ≥1
  `StreamResult` with `url`+`quality`). Live E2E (8.3) only for the sampler.
- **Status discipline:** flip `PROVIDER_STATUS.md` row to `done | N` or `blocked (reason) | N`
  as each provider finishes; blocked reason examples: `backend 503`, `TLS mismatch`,
  `Kotlin uses Android WebView API not portable`, `site gone` (404/DMCA).
- **Verify each gate:** `npx tsc -p tsconfig.json --noEmit` after the provider file; `npm run build`
  + `npm test` after registry wiring.

## END STATE THIS BRIEF DELIVERS
- Phase 2.1–2.4: CF solver live, `cfFetch` shim ready, 1 mocked + 1 live test.
- Phase 5 Batch A (non-CF Tier 2): ~200 providers ported, registered, type-checked.
- Phase 5 Batch B: 28 non-CF Arabic providers ported.
- Registry collision policy documented + applied.
- `PROVIDER_STATUS.md` near-complete (Arabic CF still gated; ~285 rows left `queued`).
- The CF Arabic 7 ports (Phase 6.1) then start immediately on Phase 2.1 verification, using the
  `cfFetch` shim — that is the compatibility bridge this brief guarantees.
