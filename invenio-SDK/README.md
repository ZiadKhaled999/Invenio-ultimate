# invenio-sdk

TypeScript SDK for searching and streaming content across 131 CloudStream provider sources.

[![version](https://img.shields.io/badge/version-1.0.0-blue)](package.json)
[![tests](https://img.shields.io/badge/tests-347_passing-green)](tests/)
[![license](https://img.shields.io/badge/license-UNLICENSED-red)](package.json)

## Install

```bash
npm install invenio-sdk
```

> **Beta note (temporary):** `1.0.0-beta.2` is not on the npm registry yet — the publisher's npm account
> was auto-suspended during token setup, and publishing is blocked until npm support lifts it.
> Until then, install the identical tarball from the GitHub prerelease:
>
> ```bash
> npm i https://github.com/weroperking/invenio-SDK/releases/download/v1.0.0-beta.2/invenio-sdk-1.0.0-beta.2.tgz
> ```
>
> Once the account is restored, the same version ships as `npm i invenio-sdk@beta`.

Requires Node `>=22.15.0` (ESM). For the CLI binary: `npm link` (or global install), then `invenio …`.

## Quick start

```typescript
import { Invenio } from 'invenio-sdk';
const invenio = new Invenio();
const results = await invenio.search({ query: 'Inception', type: 'Movie' });
const details = await invenio.getDetails({ url: results[0].url, provider: results[0].provider });
const streams = await invenio.getStreams({ data: details.data, provider: results[0].provider });
```

Full chain in one call: `invenio.watch({ query, type, season, episode })`. Other methods: `getTrending`, `getProviders`, `getSubtitles` (stub), `getStatus`.

## Debug mode

```typescript
const invenio = new Invenio({ debug: true }); // or INVENIO_DEBUG=1
await invenio.search({ query: 'Inception' });
// [invenio] search("Inception") across 131 providers...
//   ✅ EgyDead (412ms) — 5 results
//   ⚪ Faselhd (388ms) — 0 results
//   ❌ StreamFlix (8012ms) — Timeout search StreamFlix after 8000ms
//   ☁️ Anime4up (0ms) — CF provider skipped
// [invenio] search("Inception") done in 8120ms — 5 results | 1 ok, 1 empty, 1 failed, 1 skipped
```

Opt-in: without `debug: true`, `searchAll()` keeps its silent `allSettled` drop. Programmatic access: `invenio.getObserver()?.getAttempts()`. Also exported: namespaced `log`, `probeStream`, `runDoctor`.

## CLI

```bash
npm run build
node dist/cli/index.js <command> [args] [flags]  # or: invenio <command> …
```

| Command | Example |
|---|---|
| `search <query>` | `invenio search "Inception" --language en --json` |
| `details <url> --provider <id>` | `invenio details "https://…" --provider EgyDead` |
| `streams <data> --provider <id>` | `invenio streams "<data>" --provider EgyDead --season 1 --episode 2` |
| `play <data> --provider <id>` | `invenio play "<data>" --provider EgyDead` (resolves + probes) |
| `doctor <query>` | `invenio doctor "Inception" --language en --type Movie` |
| `providers` | `invenio providers --language ar --json` |

Flags: `--provider`, `--language`, `--type`, `--page`, `--season`, `--episode`, `--timeout <ms>`, `--json`, `--debug`. Exit `0`/`1`.

The doctor reports `ok` / `empty` / `timeout` / `error` / `skipped-*` per provider (8 in flight, registry order kept). `--type Movie` filters out category noise.

> **Language tags:** `language` matches the provider's tag, not the content's language — `--language en` matches 32 providers, not just the 11 English ones.

## Cloudflare-protected providers

Cloudflare-protected providers use [GhostFetch](https://www.npmjs.com/package/ghostfetch) — a ~15MB TLS-fingerprint-spoofing HTTP client. No browser engine is downloaded.

- Node >= 22 required
- Works on Linux, macOS, Windows (x64 + arm64)
- Automatically disabled on edge runtimes (Cloudflare Workers, Vercel Edge) — those providers are skipped silently with a one-time warning.
- To opt out globally on Node: `INVENIO_CLOUDFLARE=disabled npm start`
- To opt out per-query: `invenio.search({ query: '...', useCloudflare: false })`

## Coverage

See [`PROVIDER_STATUS.md`](PROVIDER_STATUS.md) — ~110 live providers across 12 language tags (ar, de, en, pt, hi + Multi-region tags). **That table is a measurement, not an assertion:** rows carry `lastVerified` dates and `done` downgrades to `unverified` after 30 days without a doctor run.

## Playback verification

See [`docs/PLAYBACK_VERIFICATION.md`](docs/PLAYBACK_VERIFICATION.md) — probe-verified search → details → streams → reachable chains (Aflaam, Dubbindo, MediaCCC) with copy-pasteable `mpv` commands. Probes assert reachability, not watchability: run the `mpv` commands yourself for the final word.

## Contributing

Read [`CODE_OF_CONTRACT.md`](CODE_OF_CONTRACT.md) (binding — overrides any other instruction) and [`AGENTS.md`](AGENTS.md) (commands, architecture, conventions) before touching code. Short version: providers live in `src/providers/<Language>/`, register in `SCRAPER_REGISTRY`, axios + cheerio, `.js` import suffixes, secrets via `process.env`, `kotlin-source/` is read-only reference, mocked tests via `nock` (`npm test`), never run `test:e2e` by default.

## License

UNLICENSED — see `package.json`. All rights reserved.
