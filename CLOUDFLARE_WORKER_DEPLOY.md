# Deploy: single Worker (API + SPA static assets, one deployment)

One `wrangler deploy` uploads `dist/` + the API Worker as a single unit.
No Pages project, no split deployments.

## What was wired

| File | Purpose |
|---|---|
| `src/worker/entry.ts` | Worker entry. `/api/*` → `CloudflareRouter`; everything else → `env.ASSETS.fetch()` (SPA fallback) |
| `wrangler.toml` | `main`, `assets.directory=./dist`, `binding=ASSETS`, `not_found_handling=single-page-application`, `run_worker_first=["/api/*"]`, `nodejs_compat` |
| `.dev.vars.example` | Template for local `wrangler dev` secrets (copy to `.dev.vars`, gitignored) |
| `worker-configuration.d.ts` | Generated Worker types (gitignored). Safe to regenerate with `npm run cf:types` — all `res.json()` sites now carry assertions, so `tsc` stays green |
| `package.json` | `deploy`, `deploy:dry`, `dev:worker`, `cf:types`, `secret:tmdb` scripts |

`functions/` (Pages Functions) was deleted — wrangler ignores it, nothing imported it.
`src/worker/entry.ts` is now the single entry point.

## First-time setup (needs a Cloudflare token)

1. Login (pick one):
   ```bash
   npx wrangler login
   # or headless:
   export CLOUDFLARE_API_TOKEN="<token>"   # needs Workers Scripts:Edit + Workers KV? no — just Workers deploy perms
   ```
   Token: dash → My Profile → API Tokens → create with **Workers Scripts: Edit**, **Account Settings: Read**.
2. Local secrets:
   ```bash
   cp .dev.vars.example .dev.vars   # fill real TMDB key
   ```
3. Production secret (never in `wrangler.toml` / git):
   ```bash
   npm run secret:tmdb        # prompts, stores encrypted
   npx wrangler secret list   # verify
   ```
4. Deploy:
   ```bash
   npm run deploy:dry   # no auth needed — validates bundle + assets (19 files expected)
   npm run deploy       # real deploy → prints https://invenio.<subdomain>.workers.dev
   ```
5. Local full-stack dev (mimics prod routing incl. SPA fallback):
   ```bash
   npm run dev:worker   # vite build + wrangler dev
   ```
   Keep `npm run dev` (tsx server.ts) only for backend-only hacking.

## Caveats (read before prod)

- **Routing**: asset match wins except `/api/*`, which always hits Worker code first (`run_worker_first` array also disables the navigate-header shortcut, so even pasting an `/api/` URL in the address bar returns JSON, not `index.html`).
- **`process.env`**: doesn't exist in Workers. `cloudflare-adapter.ts` now guards with `globalThis.process` + `nodejs_compat` flag. New code must read secrets from `env`, not `process.env`.
- **`Buffer`**: gone in Workers. Proxy already sends `Uint8Array`; `fourkhdhub` uses Web `btoa`. Don't reintroduce `Buffer`.
- **Memory cache is per-isolate** (`lib/cache.ts` Map): not shared across Colo/Workers. Fine for 20s–600s TTLs; don't treat as durable.
- **Subrequest limit**: ~50/invocation. Cold `/api/collections` fans out ~70 TMDB calls — warm cache saves you; consider lowering fan-out if you see `Too many subrequests`.
- **Proxy abuse**: `/api/proxy` is SSRF-guarded but still open (no auth). Anyone can burn your bandwidth. Add signed URLs or rate limiting before announcing the URL.
- **Env leakage**: `wrangler types` picked up `.env` keys into `worker-configuration.d.ts`. Secrets still come from `wrangler secret put`, not the toml — keep it that way.
- **Custom domain**: uncomment `[[routes]]` in `wrangler.toml` or set in dashboard → Workers & Pages → invenio → Custom Domains.
- **Vite `__dirname` warning** in build log: harmless (native config loader notice).
