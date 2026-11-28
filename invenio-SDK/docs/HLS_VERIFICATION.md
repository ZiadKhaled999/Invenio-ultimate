# HLS Chain Verification

Tested: 2026-10-07
Provider: Aniworld (`Aniworld`, de)
Query: "Tatort" (returned unrelated catalog item — layer-2 smell, chained anyway)

## Result
fail

## Evidence
- Search: 1 result (`Kaiju No. 8`, `https://aniworld.to/anime/stream/kaiju-no-8`)
- Details: OK, 23 episodes; episode-1 data token:
  `https://aniworld.to/anime/stream/kaiju-no-8/staffel-1/episode-1`
  (note: series-page URL as `data` yields 0 streams silently — the episode URL is required)
- Extractors invoked (12 embeds): `voe.sx` ×3, `aniworld.to/redirect` ×3,
  `filemoon.to` ×3, `vidmoly.biz` ×3 — all failed, 0 streams
- Extractor output URL: none (no extractor returned a URL)
- Probe: never reached (no streams to probe)
- `voe.sx/e/8auyb7mloeew` → extractor FAIL `Voe: no source found`;
  raw: HTTP 200, 759 bytes, JS-redirect stub requiring `localStorage` +
  script execution (`<title>Redirecting...</title>`) — unpassable without a browser
- `filemoon.to/d/7j10cxwlklqp` → extractor FAIL `Filemoon: no file source found`;
  raw: HTTP 200, 1605 bytes, `Byse Frontend` SPA shell — site redesigned, old regex finds nothing
- `vidmoly.biz/embed-*.html` → `UnsupportedHostError` (no extractor registered)

## Brazilian cross-check (extractor-wide, not provider-specific)
- Flixlatam (`Flixlatam`, mx): 12 embeds incl. `voe.sx/e/hyr1jxoqtz9e` →
  same `Voe: no source found` failure. Same extractor, same failure, different
  provider family. The breakage is in the extractors/sites, not the providers.

## Conclusion
The HLS path is broken at the extractor layer, not the provider layer:
providers correctly discover embeds and route them through `extractStream()`,
but Voe now gates behind browser-executed JS, Filemoon redesigned into an
SPA shell, and Vidmoly was never ported. Repair means browser-backed
extraction (Voe), a Filemoon rewrite against the new frontend, and a new
Vidmoly extractor — all out of scope for v1. Direct-mp4 chains
(Aflaam/Dubbindo/MediaCCC) remain the verified playback path.
