# Playback Verification

Probe-verified on 2026-10-07 from a Linux cloud sandbox (Node 22, direct egress, no VPN).

> **Scope honesty:** all three chains below resolve to **direct mp4 files**
> (`reachable: true` via HTTP 206 range probe), not HLS playlists
> (`isPlaylist: false`, `segmentCount: 0`). No `isPlaylist: true` chain was
> achievable in this run — see *HLS gap* at the bottom. `mpv` plays direct
> mp4 eagerly, so these commands are still the correct final playback test.

| Provider | Language | Query | Streams | Probe Result | mpv Command |
|---|---|---|---|---|---|
| Aflaam | ar | Inception | 4 (1080p/720p mp4) | reachable=true (206), isPlaylist=false | `mpv "<url>" --http-header-fields="Referer: https://aflaam.com/"` |
| Dubbindo | id | Inception | 2 (720p/360p mp4) | reachable=true (206), isPlaylist=false | `mpv "https://stream.dubbindo.site/upload/videos/2021/07/44mjuzHiu2wggkFYLYSH_25_0d69debb90d156ed49855aea2767a125_video_720p_converted.mp4" --http-header-fields="Referer: https://www.dubbindo.site/"` |
| MediaCCC | de | Inception (search ignores query, returns latest) | 4 (1080p/576p mp4+webm) | reachable=true (206), isPlaylist=false | `mpv "https://cdn.media.ccc.de/events/all_systems_go/2019/h264-hd/asg2019-147-eng-iwd_-_State_of_the_union_hd.mp4"` |

## Chains (search → details → streams → probe)

1. **Aflaam** (`Aflaam`, ar): search "Inception" → 1 result (`Inception`,
   `https://aflaam.com/movie/81/inception-4`) → details OK → 4 direct-mp4
   streams on `af3.downet.net` → all probed 206. ⚠️ URLs are
   **timestamp-signed and rot within minutes** — re-run `streams` for a fresh
   URL before playing; do not copy the URL from this file.
2. **Dubbindo** (`Dubbindo`, id): search "Inception" → 1 result
   (`Inception (2010) Dubbing Indonesia`) → details OK → 2 direct-mp4
   streams on `stream.dubbindo.site` → both probed 206. URLs look stable.
3. **MediaCCC** (`MediaCCC`, de): search returns latest videos regardless of
   query (layer-2 smell, documented) → details on first result OK (full
   recordings JSON) → 4 direct mp4/webm streams on `cdn.media.ccc.de` →
   all probed 206. URLs stable.

## Attempted but not verifiable (same session)

- Filmo (de): search ✓ exact match, details ✓, **0 streams** (no supported embeds).
- Dailymotion: 26 search hits, details ✓, **0 streams** live (site metadata changed; unit tests still pass mocked).
- Youtube: signature-protected formats, no playable streams.
- PrimeVideoMirror: details ✓, **0 streams** (needs `t_hash_t` cookie).
- Tuniflix, Yablom: details ✓, **0 streams** (only unsupported embed hosts).
- Flixlatam: 12 embeds found, all unsupported (incl. voe.sx — see Voe note).
- MoviesDrive: HubCloud hosts, no extractor. OKRU: no ok.ru extractor.
- LayarKaca: details 403. KissKH: search flaps HTTP 451.

## HLS gap (blocker)

No provider in the current registry yields a probe-verified
`isPlaylist: true` chain today. HLS-capable paths are all closed:
mirror family needs `t_hash_t` cookies, CF-challenged sites enforce TLS
fingerprinting (axios 403 even with valid `cf_clearance`), ok.ru has no
extractor, and the Voe extractor fails live (`Voe: no source found` —
site changed obfuscation; `matchesUrl` matches but `extract()` finds no
source, and callers mislabel it "unsupported host"). Closing this gap
means repairing the Voe extractor or adding browser-backed fetching —
both scoped follow-ups, not v1 blockers for direct-mp4 playback.
