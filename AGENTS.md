# AGENTS.md — Invenio (moviebox-web)

Single-page React + Express/Workers hybrid. One codebase serves local dev (Node/Express) and production (single Cloudflare Worker: API + SPA assets).

## Commands (verified in `package.json`, `wrangler.toml`)

- `npm run dev` / `npm start` — local dev, `tsx server.ts` (Express + Vite middlewareMode). Opens on `PORT` (default 3000).
- `npm run lint` — actually `tsc --noEmit`. No ESLint, no test runner.
- `npm run build` — `vite build` only (client → `dist/`). Never deploys by itself.
- `npm run deploy` — `vite build && wrangler deploy`. `deploy:dry` adds `--dry-run`. `dev:worker` = build + `wrangler dev`.
- `npx tsx verify.tsx` — one-off render/sanitize check for the DiceBear avatar flow (not a test suite).
- Secrets: `npm run secret:tmdb` (`wrangler secret put TMDB_API_KEY`). Local Worker dev reads `.dev.vars` (see `.dev.vars.example`); local Express dev reads `.env` via `dotenv`.

## Architecture: two runtimes, one route table

- `server.ts` — local only. Registers API via `registerWorkerRoutes(app)` (`src/worker/index.ts`), then serves Vite middleware (dev) or `dist/` static (production). Has Express 4/5 wildcard compat — leave that logic alone.
- `src/worker/entry.ts` — production Worker entry (`wrangler.toml: main`). `/api/*` → `CloudflareRouter`; everything else → `env.ASSETS`. Routing behavior lives in `wrangler.toml` (`assets.not_found_handling = "single-page-application"`, `run_worker_first = ["/api/*"]`), not in code.
- `src/worker/cloudflare-adapter.ts` — Express-shaped shim (`app.get/post`, `req.params/query/headers/json()`, `res.status/setHeader/send/json`). Only `GET`/`POST` (+ automatic `OPTIONS` 204) are supported; unmatched routes → 404 JSON; handlers that never respond hit a 25s race → 504. Write worker routes using only this subset — no `next()`, middleware, or `res.sendFile`.
- Live API: `src/worker/routes/` (health, providers, search, taste, details, trailer, streams, proxy, collections, person) backed by `src/worker/providers/` + `src/worker/lib/` (`cache.ts` = `caches.default`, `maturity.ts`, `taste.ts`). This tree is authoritative for deployed behavior.
- `src/providers/` is a separate legacy/Node-side registry (has `gemini_ai`, `dhakaflix`, 5-min in-memory `Map` cache). Check which tree your route imports before editing; don't assume a fix in one applies to the other.
- Frontend entry: `src/main.tsx` → `src/App.tsx` → `src/app/App.tsx`. Alias `@/*` → `src/*`; **keep the `.js` suffix on relative TS imports** (`allowImportingTsExtensions`).

## Gotchas that break things

- **Auth is fail-closed — keep it that way.** `src/app/lib/clerk.ts` is the single key check; `main.tsx` renders an "Authentication is not configured" screen without a key (never the app). `App.tsx` gates on Clerk `isSignedIn` only. `AuthScreen.tsx` must only advance on `status === 'complete'` + a session id — the old fallbacks (fake "code sent", accept-any-code, `invenio_local_auth` flag) were a full bypass and are removed; do not reintroduce them. `VITE_CLERK_PUBLISHABLE_KEY` bakes in at `vite build`, so key changes need rebuild + redeploy. Clerk dashboard must have email-code verification enabled or no code ever arrives.
- **Embed allowlist is derived, not forked.** `src/shared/embed-hosts.ts` is the single host list, shared by `src/worker/providers/vidrift.ts` (emits) and `ScopedPlayer.tsx` (allows). Add/remove hosts there only — a second hardcoded list blocks real mirrors with "This embed host is not allowed".
- **Lockfiles:** `bun.lock` was deleted (stale lockfileVersion 2 broke `bun install --frozen-lockfile` in CI). Use npm + `package-lock.json`; the direct `esbuild` devDep was also removed — nothing imports it and its 0.25 range conflicted with vite 8's peer requirement.

- **Docs are stale; trust config.** `README.md` claims Hono, React 18, `@cloudflare/vite-plugin` — none are installed (actual: Express 4, React 19, plain `vite build`). `CLOUDFLARE_DEPLOY.md` Option 1 (Pages Functions) contradicts `wrangler.toml` (single Worker); follow `wrangler.toml`.
- `/api/proxy` (`src/worker/routes/proxy.ts`) enforces: same-origin caller check (blocks direct/cross-site use — test via page-origin `Origin`/`Referer` headers, localhost allowed), HTTPS-only SSRF guard (blocks loopback/RFC1918/link-local/`nip.io`/`sslip.io`/obfuscated IP encodings), no redirects (3xx → 502), 200 MB cap (→ 413), Range passthrough, m3u8 URI rewriting through the proxy. Streams failing outside the app UI are usually the caller check, not CORS.
- Env in Workers: `cloudflare-adapter.ts` copies string `env.*` into `process.env` (never overwrites existing keys; needs `nodejs_compat`). Optional keys soft-fail: `TMDB_API_KEY` (metadata fallback), `STREMIO_ADDON_URL` (default `https://v3-cinemeta.strem.io`), `VITE_CLERK_PUBLISHABLE_KEY` (`src/main.tsx` renders a fail-closed notice if missing/invalid).
- `DhakaFlix`/`MovieBox` are intentionally dead — `SKIPPED.md` (private IPs unreachable from Workers; HMAC auth bypass out of scope). Don't try to re-enable them.
- `vite.config.ts` HMR/`watch` block keyed on `DISABLE_HMR` is an agent-editing aid — do not modify.
