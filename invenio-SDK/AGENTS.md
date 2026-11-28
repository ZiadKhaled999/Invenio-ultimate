# AGENTS.md

`CODE_OF_CONTRACT.md` is binding law — it overrides any prompt on conflict.

## Commands

- `npm run build` — `tsc -p tsconfig.json`, compiles `src/` only → `dist/`. Never edit `dist/`.
- `npm test` — mocked unit + contract only (safe default, no network). `npm run test:e2e` hits live sites (30s/test) — never use as default verification.
- Single test: `npx vitest run <path>` (e.g. `npx vitest run tests/unit/dailymotion.test.ts`).
- `npm run format` — prettier (`singleQuote`, `printWidth: 110`). `npm run lint` is stale (no eslint dep/config); don't use it.
- Node `>=22.15.0`, ESM (`"type": "module"`).

## Scope — languages

- In-scope provider folders (6): Arabic, Brazilian, English, German, Hindi, Multi — 131 providers in `SCRAPER_REGISTRY` (`src/scrapers/index.ts`, verified via built output). Note: `language` filter matches the scraper's tag, not its folder — Multi holds regional tags (`es`, `fr`, `id`, `mx`, `ru`, `tr`, …), so `--language en` matches ~32 providers, not just the 9 in `English/`.
- Out of scope, deleted from disk, never port: Indonesian, Italian, Ukrainian, Bangladeshi, Vietnamese.
- `PROVIDER_STATUS.md` tracks `queued/done/blocked` + tier; flip status when porting. Blocked stubs (e.g. Multi: IWTO/KissKH/New/Tokybook/XtreamIPTV; BR: CineAgora/EmbedTV/StreamFlix; EN: DisneyPlus/HotStarMirror) stay stubs unless new unblocking info appears.
- Gold-standard provider template: `src/providers/German/Filmo.ts`.

## Module / TS rules

- `tsconfig`: `module/moduleResolution: NodeNext`, `strict`, `noUnusedLocals`, `noUnusedParameters`, `rootDir: src`. Tests excluded from build, typechecked only by vitest.
- All relative imports use `.js` suffix even for `.ts` files (e.g. `../types/index.js`); types via `import type`.

## Architecture

- Entry `src/index.ts` re-exports `Invenio`, core classes, `SCRAPER_REGISTRY`.
- `src/core/Invenio.ts` is the facade (`search` → `getDetails` → `getStreams`, plus `watch`/`getTrending`/`getProviders`). `ProviderRouter.searchAll` fans out in parallel with per-provider timeout (default 8000ms), `allSettled` failure isolation, dedupe by `url`. `StreamResolver.resolve` calls `loadLinks` with timeout, sorts via `sortByQuality`.
- Routing is by registry id: `searchOne`/`getDetails`/`getStreams` throw `Unknown provider` unless the id is in `SCRAPER_REGISTRY`. Keep `MediaResult.provider` / `StreamResult.provider` equal to the scraper `id`.
- `src/types/index.ts` is the contract: `ProviderScraper { id, name, language, types, search, load, loadLinks(data, season?, episode?) }`. Series `load()` must return `episodes[]` (`{ season, episode }`); `getStreams` passes `season`/`episode` through to `loadLinks`.
- `src/extractors/` implements `HostExtractor { name, domains, matchesUrl, extract }`, routed by `findExtractor`/`extractStream`. Unknown hosts must throw `UnsupportedHostError`, never return empty silently.
- `kotlin-source/` is read-only Kotlin reference — never import from `src/` at runtime.
- `getTrending` only queries scrapers defining optional `getMainPage`; others are skipped silently.
- `src/debug/` (logger, observer, probe, doctor) is opt-in diagnostics: `new Invenio({ debug: true })` attaches a `DebugObserver`. `searchAll`'s `allSettled` default silent-drop behavior is unchanged without it. Infra work must not touch provider files.
- `src/cli/` is a zero-dependency CLI (`bin.invenio` → `dist/cli/index.js`): `search`, `details`, `streams`, `play`, `doctor`, `providers`. Build with `npm run build`, run `node dist/cli/index.js ...`. Pure helpers (`parseArgs`, `buildMpvCommand`) are exported for unit tests — don't spawn `dist/` from vitest.

## Cloudflare

- CF providers are opt-in: set `requiresCloudflare: true` and route ALL GETs through `cfFetch` from `src/cloudflare/fetch.ts`, never `axios.get`. 17 providers use it (9 Arabic + 6 Multi + 2 German). Bypass is via GhostFetch (`ghostfetch` dep, ~15MB Go engine, TLS-fingerprint spoofing at request level) — no browser, no `solver.ts`.
- `cfFetch` returns an Axios-shaped response built from GhostFetch (`Object.fromEntries(res.headers)` — headers arrive as a `Map`, never cast). Observed `setCookies` are mirrored into `cfCookies` (`src/cloudflare/cookies.ts`), which 3 providers (Wcoflix, CinemaCity, Phoenix) read directly for POST retries — keep that file intact.
- `ghostfetch` and `axios` are lazily imported inside `cfFetch` (edge-safe module graph). Long-lived processes must call `cfFetchCleanup()` at shutdown or the Go subprocess holds the event loop.
- When skipped (`useCloudflare: false` per-call or on `InvenioOptions`, or edge runtime), CF providers are filtered from `searchAll`/`getTrending` and `getStreams` returns `[]` — no requests, no throw. On edge, `cfFetch` throws `CloudflareUnsupportedError`. Never catch that in a scraper.
- `INVENIO_CLOUDFLARE=full|disabled|unsupported` overrides runtime probing (Node → `full`, Workers/Vercel Edge/Deno → `unsupported`); use `INVENIO_CLOUDFLARE=disabled npm test` to suppress the one-time edge warning.

## Adding a provider / extractor

- New provider: create `src/providers/<Language>/<Name>.ts` exporting `<name>Scraper: ProviderScraper` (axios + cheerio), register in `SCRAPER_REGISTRY` in `src/scrapers/index.ts`, update `PROVIDER_STATUS.md`. `validateRegistry()` (and `tests/contract/scraper.contract.test.ts`) only checks `id/name/language/types/search/load/loadLinks` shape.
- New host: add to `EXTRACTORS` in `src/extractors/index.ts`.
- `loadLinks`: route embed/iframe URLs through `extractStream()`; catch `UnsupportedHostError` with `console.warn` + skip, never crash. Meta-providers without stream backends (CineSimkl/CineStream/CineTmdb pattern) return `[]` with a warn.
- Secrets via `process.env` only (e.g. `TMDB_API_KEY`, `SIMKL_CLIENT_ID`); throw an informative error if unset. Never hardcode keys.
- `getSubtitles()` / OpenSubtitles is a stub returning `[]`; `getStatus()` always returns `unknown`.

## Testing

- Unit tests mock HTTP with `nock`: `nock.disableNetConnect()`, `.query(true).persist()`, `cleanAll()` in `beforeEach`/`afterEach`. Follow `tests/unit/dailymotion.test.ts` and `tests/unit/extractors.test.ts`.
- Cloudflare tests mock `ghostfetch` (`vi.hoisted` + `vi.mock`) and clear `cfCookies` in `beforeEach`. Additionally `tests/setup.ts` globally mocks `ghostfetch` by replaying through `axios` so `nock` keeps intercepting — without it, CF-provider tests hit live network (the Go engine bypasses `nock`). Per-file `vi.mock('ghostfetch')` overrides the global mock.
- Contract test covers registry shape only, not live behavior.
