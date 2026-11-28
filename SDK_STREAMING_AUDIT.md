# SDK & Streaming Audit — Findings and Fix Log

> **Status:** living document. Last updated **2026-11-28**.
> **Scope:** `invenio-SDK/` (the `file:` dependency) and the app's streaming pipeline
> (`src/worker/routes/streams.ts`, `src/worker/routes/proxy.ts`,
> `src/worker/providers/invenio-sdk.ts`, `src/worker/lib/invenio-aggregator.ts`,
> `src/app/hooks/useStreams.ts`, `src/app/components/VideoPlayer.tsx`).
> **Environment:** Node v24.22.2, npm 11.19.1, Wrangler 4.150.0.

---

## 1. How the pieces fit

### SDK (`invenio-SDK/`, 131 providers)

- Entry `src/index.ts` exports `Invenio`, `ProviderRouter`, `StreamResolver`,
  `SCRAPER_REGISTRY`, `parseQuality`, `sortByQuality`, extractors, debug helpers.
- `Invenio` facade: `search` → `getDetails` → `getStreams` (+ `watch`,
  `getTrending`, `getProviders`, `probe`, `getSubtitles` stub).
- `ProviderRouter.searchAll` fans out to matching scrapers in parallel,
  per-provider timeout (default 8 s), `allSettled` failure isolation,
  dedupe by `url`.
- `StreamResolver.resolve` calls `scraper.loadLinks(data, season, episode)`
  with a timeout, then sorts quality-descending. Unknown provider → throws.
- Edge behavior: `CLOUDFLARE_CAPABILITY` in `src/cloudflare/capability.ts`.
  On Workers (`caches.default` present) it is `unsupported`, so CF-requiring
  providers are filtered from `searchAll`/`getTrending` and `getStreams`
  returns `[]` instead of throwing.

### App streaming pipeline

1. `GET /api/sdk/providers` → `listSdkProviders` (metadata only).
2. `GET /api/sdk/search?q=…` → `searchSdkCatalog` → SDK `search`.
3. `GET /api/streams/:provider/:id` (`src/worker/routes/streams.ts`) →
   `cachedResponse(reqUrl, 120s)` → `getProvider(provider).streams(...)`.
4. `InvenioSdkProvider.streams` (`src/worker/providers/invenio-sdk.ts`):
   - decode id `sdk~<providerId>~<base64url(url)>`;
   - **direct path:** `getDetails` + `getStreams`;
   - **fallback path:** if empty and a title hint exists,
     `resolveStreamsByQuery` → SDK search → title/year/type scoring
     (`scoreCandidate`) → top 10 providers resolved in parallel.
5. `mapStreamResult` drops non-playable URLs (HTML/embed/private hosts) and
   maps to `StreamInfo` (`quality`, `type`, `headers`, `subtitles`).
6. Frontend `useStreams` → `VideoPlayer`; HLS via `hls.js`.
   Streams with `headers` (Referer/Origin/UA) or `isUseProxy` go through
   `/api/proxy`; HLS manifests are rewritten so segments/keys also go through it.

---

## 2. Test log (what was run, what happened)

### SDK offline suite (safe, no network)

```bash
npx vitest run --root invenio-SDK \
  tests/unit/extractors.test.ts \
  tests/contract/scraper.contract.test.ts \
  tests/unit/debug \
  tests/unit/cloudflare/fetch-edge.test.ts
```

**Result:** 6 files, **55 tests passed** (2.5 s). Covers extractors
(streamtape/dood/filemoon/voe/vidhide/vidmoly/streamwish), registry contract,
debug observer/doctor/probe, and CF edge behavior.

### SDK build / provider sanity

```bash
npm --prefix invenio-SDK run build     # tsc → invenio-SDK/dist
```

**Result:** OK. `SCRAPER_REGISTRY` = **131 providers**; `validateRegistry()` = `[]`.
`parseQuality('4K'|'1080p'|'HD')` = `4000 | 1080 | 0`.
`StreamResolver` fake-scraper checks: sorts `4K,1080p,720p`, unknown provider
throws, timeout fires.

### Root typecheck

```bash
npm run lint   # tsc --noEmit
```

- **Before** SDK build: **FAILS** with `TS2307: Cannot find module 'invenio-sdk'`
  (plus downstream `unknown` errors) because `invenio-SDK/dist` is gitignored
  and the `file:` install does not compile it.
- **After** `npm run sdk:build`: **passes**.

### Worker bundle

```bash
npx wrangler deploy --dry-run --outdir /tmp/opencode/wrangler-dry
```

**Result:** bundles OK — 31 asset files, **2564 KiB / 556 KiB gzip**.
(Warns only about the unsupported `observability.issue_detection` field.)

### Express dev server (`npm run dev`, port 3000)

| Endpoint | Result |
|---|---|
| `GET /api/health` | 200 |
| `GET /api/providers` | 200, 6 providers |
| `GET /api/sdk/providers?language=en&type=Movie` | 200, 10 providers |
| `GET /api/sdk/search?q=Inception&type=Movie` | 200, **87 results in 5.7 s** |
| `GET /api/streams/invenio/<Filmo id>` | 200, **4 streams in 10.9 s** |

### Worker dev (`wrangler dev`, port 8787)

| Endpoint | Result |
|---|---|
| `GET /api/health` | 200 |
| `GET /api/sdk/providers?language=en&type=Movie` | 200 |
| `GET /api/sdk/search?q=Inception&type=Movie` | 200, 86 results in 5.5 s |
| `GET /api/streams/invenio/<Aflaam id>` | 200, 4 streams in 4.8 s |

**Conclusion:** the SDK module graph (axios + cheerio, `nodejs_compat`) loads
and runs on workerd; search and stream resolution work in the deployed runtime.

### Direct SDK chain (search → details → streams → probe)

8 exact-title `Inception` matches tested:

| Provider | Streams | Notes |
|---|---|---|
| **Aflaam** | **4** | 1080p/720p MP4, `Referer: https://aflaam.com/`; probe `206` ✓ |
| Filmo | 0 | direct path empty; fallback found Aflaam |
| Filmpalast | 0 | unsupported hosts: firestream, odysseusa, voe, vidsonic |
| KinoKing | 0 | upstream literal `${url}` forwarded to extractor |
| CineStream | 0 | explicit stub: needs CineStreamExtractors pack |
| OKRU | 1 | wrong title (Russian film), probe `400` |
| Filmo (route) | 4 | via `resolveStreamsByQuery` fallback → Aflaam |

### Proxy behavior (both Express and Worker)

| Case | Result |
|---|---|
| No `Origin`/`Referer` caller | **403** (same-origin guard) |
| `http://127.0.0.1/...` target | **403** (SSRF guard) |
| Public HLS manifest | **200**, segments/keys rewritten through `/api/proxy` |
| MP4 `Range: bytes=0-1023` | **206**, 1024 bytes |
| MP4 `Range: bytes=0-` (browser style) | **413** on a 1.7 GB file |

---

## 3. Issues

### 3.1 SDK `dist` missing on a clean checkout — **FIXED (commit `7c97fb3`)**

`invenio-SDK/dist` is gitignored and the `file:` dependency is a symlink, so a
fresh clone has no `invenio-sdk` module. `npm run deploy` used to be only
`vite build && wrangler deploy`, which does not compile the SDK.

**Applied:** `package.json` now has:

```jsonc
"predev": "npm run sdk:build",
"prestart": "npm run sdk:build",
"predev:worker": "npm run sdk:build",
"predeploy": "npm run sdk:build",
"predeploy:dry": "npm run sdk:build",
"sdk:build": "npm --prefix invenio-SDK install && npm --prefix invenio-SDK run build"
```

`.gitignore` also now ignores `dev-dist/` and `.wrangler/`.

**Remaining gap:** `npm run lint` / `npm run build` still have no `prelint` /
`prebuild`, so `tsc --noEmit` fails on a clean checkout until the SDK is built.
Consider adding `"prelint": "npm run sdk:build"` (or a `postinstall`).

---

### 3.2 Proxy 413s large direct MP4s — **OPEN (P0)**

File: `src/worker/routes/proxy.ts` (approx. lines 163–184, 249–257).

Two bugs combine:

1. **`signal: AbortSignal.timeout(10000)` covers the entire body.** Even if the
   body is streamed, the download is aborted 10 s after the request starts.
2. **The 200 MB `Content-Length` check runs before buffering, and the body is
   buffered with `arrayBuffer()`.** Browsers request `Range: bytes=0-`, the
   upstream answers `206` with the *full* remaining length (e.g. 1.7 GB), so the
   proxy returns `413` and the movie never plays.

**Fix A — timeout only until headers arrive:**

```ts
const controller = new AbortController();
const headerTimer = setTimeout(() => controller.abort(), 15000);
let fetchRes: Response;
try {
  fetchRes = await fetch(targetUrl, {
    headers: fetchHeaders,
    redirect: 'manual',
    signal: controller.signal,
  });
} finally {
  clearTimeout(headerTimer);
}
```

**Fix B — stream instead of buffering; cap only non-ranged downloads:**

```ts
const isRanged = Boolean(rangeHeader);
if (!isRanged && contentLength > MAX_BYTES) {
  res.status(413).send('Upstream response too large');
  return;
}
// ...set Content-Type / Content-Range / Accept-Ranges / Content-Length...
if (fetchRes.body && typeof (res as any).sendStream === 'function') {
  (res as any).sendStream(fetchRes.body, fetchRes.status);       // Worker
} else if (fetchRes.body) {
  const { Readable } = await import('node:stream');
  res.status(fetchRes.status);
  Readable.fromWeb(fetchRes.body as any).pipe(res as any);        // Express
} else {
  res.status(fetchRes.status).end();
}
```

**Fix C — add a streaming method to the Worker adapter** in
`src/worker/cloudflare-adapter.ts` (the mock `res` only has `send`/`json`):

```ts
sendStream(body: ReadableStream | null, statusOverride?: number) {
  if (bodySent) return;
  bodySent = true;
  if (statusOverride) status = statusOverride;
  resolvePromise(new Response(body, { status, headers }));
},
```

**Evidence:** the Aflaam `Inception.2010.1080p...mp4` is 1,745,860,332 bytes.
Direct `curl -r 0-1023` → `206`; through `/api/proxy` with `Range: bytes=0-`
→ `413` on both Express and Worker. With `bytes=0-1023` the proxy returns
`206`/1024 bytes, proving Range passthrough itself works.

---

### 3.3 Search results dominated by catalog noise — **OPEN (P1)**

Files: `src/worker/providers/invenio-sdk.ts` (line ~79),
`src/worker/lib/invenio-aggregator.ts`.

`NetflixMirrorProvider` ignores the query and returns its whole catalog
(20 unrelated rows for "Inception"). `InvenioSdkProvider.search` returns
`results.slice(0, 40)` with no relevance filtering or interleaving, so junk
can fill the visible list. The raw `/api/sdk/search` response for `Inception`
had 87 results, 14 providers, and included 20 Netflix catalog rows.

**Fix:** export a title matcher from the aggregator (reuse `normalizeTitle` +
token recall), filter before slicing, and round-robin across providers:

```ts
const relevant = results.filter((r) => isRelevantTitle(r.name, q));
const pool = relevant.length > 0 ? relevant : results; // never blank odd titles
// bucket by r.provider, then take 1–2 per provider per pass until 40
```

Keep `/api/sdk/search` raw for debugging, or add an opt-in `?relevant=1`.

---

### 3.4 Provider coverage gaps — **OPEN (P2)**

- **KinoKing** (`invenio-SDK/src/providers/German/KinoKing.ts` ~line 249):
  forwards an upstream literal `${url}` token to `extractStream`. Guard with
  `if (!/^https?:\/\//.test(link)) continue;`.
- **Filmpalast** (`FilmpalastProvider.ts`): emits firestream / odysseusa /
  voe / vidsonic embeds with no matching extractor → 0 streams. Add extractors
  or mark the provider degraded.
- **CineStream**: explicit stub (`loadLinks needs the CineStreamExtractors
  source pack; skipping`).
- The `resolveStreamsByQuery` fallback masks these by silently switching to
  Aflaam; that is why the route still returns playable streams.

---

### 3.5 Minor

- `wrangler.toml` uses `observability.issue_detection`, which Wrangler 4.150
  reports as an unexpected field (warning only).
- Local test artifacts: `invenio-SDK/dist` was built (gitignored) and
  `.wrangler/` was created (now gitignored). Both dev servers were stopped.

---

## 4. Verification checklist (after fixes)

```bash
# 1. Build + typecheck from a clean state
npm run sdk:build
npm run lint

# 2. SDK mocked suite (offline)
npx vitest run --root invenio-SDK \
  tests/unit/extractors.test.ts tests/contract \
  tests/unit/debug tests/unit/cloudflare/fetch-edge.test.ts

# 3. Worker bundle
npx wrangler deploy --dry-run

# 4. Local dev
npm run dev
curl -s "http://127.0.0.1:3000/api/sdk/search?q=Inception&type=Movie" | head -c 400
#   → no NetflixMirror catalog noise
curl -s "http://127.0.0.1:3000/api/streams/invenio/<Aflaam id>?title=Inception&year=2010&type=movie"
#   → 4 streams

# 5. Proxy large MP4 (expect 206/streaming, NOT 413)
curl -s -o /dev/null -w "%{http_code}\n" \
  -H "Origin: http://localhost:3000" \
  -H "Range: bytes=0-" \
  "http://127.0.0.1:3000/api/proxy?url=<encoded Aflaam mp4>&referer=https%3A%2F%2Faflaam.com%2F"

# 6. Worker runtime smoke
npx wrangler dev --port 8787
curl -s "http://127.0.0.1:8787/api/sdk/search?q=Inception&type=Movie" | head -c 400
```

---

## 5. Reproduction commands used for this audit

```bash
# SDK unit/contract (offline)
npx vitest run --root invenio-SDK tests/unit/extractors.test.ts \
  tests/contract/scraper.contract.test.ts tests/unit/debug \
  tests/unit/cloudflare/fetch-edge.test.ts

# SDK build
npm --prefix invenio-SDK run build

# Typecheck
npm run lint

# Express dev
npm run dev
curl "http://127.0.0.1:3000/api/sdk/search?q=Inception&type=Movie"

# Worker dev
npx wrangler dev --port 8787
curl "http://127.0.0.1:8787/api/sdk/search?q=Inception&type=Movie"

# Proxy guards
curl -H "Origin: http://localhost:3000" \
  "http://127.0.0.1:3000/api/proxy?url=http%3A%2F%2F127.0.0.1%2Fetc"        # 403 SSRF
curl "http://127.0.0.1:3000/api/proxy?url=https%3A%2F%2Fexample.com%2Fa.m3u8" # 403 caller
```
