# Full-Chain Verification

Tested: 2026-10-08 via `doctor --chain` (search → load → loadLinks → probe, 15s per layer).
Raw JSON: `/tmp/chain-en.json`, `/tmp/chain-de.json`, `/tmp/chain-ar.json` (sandbox-local).

```bash
node dist/cli/index.js doctor "Inception" --chain --language en --json
node dist/cli/index.js doctor "Tatort" --chain --language de --json
node dist/cli/index.js doctor "فيلم" --chain --language ar --json
```

| Language | Query | Total | Full chain | Load fail | Streams fail | Probe fail | Empty at search |
|---|---|---|---|---|---|---|---|
| en | Inception | 26 | 1 | 1 | 6 | 0 | 18 |
| de | Tatort | 26 | 1 | 1 | 7 | 0 | 17 |
| ar | فيلم | 39 | 2 | 1 | 7 | 1 | 28 |

## Full chains (probe reachable)

| Provider | Streams | First stream URL (probe reachable) |
|---|---|---|
| NetflixMirrorProvider | 3 | https://net52.cc/hls/82034837.m3u8?in=unknown::ln |
| MediaCCC | 3 | https://cdn.media.ccc.de/events/fossgis/2014/h264-hd/…-Tatort…mp4 (redirect chain, final 200) |
| Aflaam | 4 | https://af3.downet.net/download/1791538514/…/Rush.Hour.1.1998.720p.BRrip.aflaa…mp4 |
| GessehProvider | 4 | https://v.turkvearab.com/embed-r6m5be94m93c.html |

## Notable partial chains (load ok, streams fail — extractor gap, not site death)

- en: DailymotionProvider, InternetArchiveProvider, TwitchProvider, YoutubeProvider (`No playable YouTube streams`), PrimeVideoMirrorProvider, WatchWrestling
- de: Aniworld, Filmo, Filmpalast, FlixiTV, KinoKing, Megakino, Serienstream
- ar: Esheaq (unregistered hosts: vdesk/vidspeed/cdnplus/anafast), eishk, LodyNet, YoutubeAr, Asia2tvProvider, AnimeWitcher, Tuniflix; AlooyTvProvider resolved 2 streams but probe got `Invalid URL`

## Caveats (read before drawing conclusions)

- **Single query per language.** `empty`-at-search is expected for off-topic indexes (e.g. anime providers on "Inception") — it is not a failure signal and caused no status demotions.
- **CF providers untestable in this sandbox.** Camoufox downloaded (663 MB) but cannot launch (`libgtk-3.so.0` missing), so all 9 Arabic + 6 Multi + 2 German CF providers error at the solve step here. Their status is "untested", not "dead".
- **10 disabled providers excluded by design** (`enabled: false` — 5 stubs + 5 dead; they are not in the totals above).
- **Aflaam and GessehProvider have no `PROVIDER_STATUS.md` rows yet** (Arabic table is incomplete); their full-chain result is recorded here only. NetflixMirrorProvider and MediaCCC were flipped to `verified`.

## Verdict

Real working providers (full chain, probe reachable): **4 of 91 swept**.
Per the shipping bar (≥50): **not yet** — but the number is a floor, not a ceiling: one query per language plus sandbox-blocked CF solving undercounts heavily. Next: re-sweep with per-language queries and a CF-capable runner before judging v1 readiness.
