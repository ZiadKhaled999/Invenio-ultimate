# Master Live Streaming & IPTV Blueprint

> **Objective:** Build, manage, and scale a 100% free, highly resilient live streaming, IPTV, FAST mirror, custom 24/7 channel (Tunarr), and dynamic token-resolver architecture that rivals commercial cable and IPTV services.

---

## 1. Executive Summary & Core Philosophy

When building a zero-budget, high-reliability live streaming stack, legality-agnostic scraping requires understanding upstream mechanics, token rotations, and failure modes. 

- **Residential IP is Mandatory:** Datacenter IPs (AWS, GCP, DigitalOcean) are actively blocked or throttled by Pluto, Roku, Tubi, and `thetvapp.to`. Run your core services on a residential home server (e.g., Raspberry Pi 4 / mini-PC) or home-hosted node, exposed via Cloudflare Tunnels.
- **Resolver-First Architecture:** Never embed short-lived tokens or raw stream URLs in static playlists or client players. Route every playback request through a local microservice resolver that extracts fresh tokens on demand and issues a 302 redirect.
- **Multi-Upstream Redundancy:** Never rely on a single source for a channel. Maintain ranked fallback candidates and automated health checks.

---

## 2. The Source Ladder (Ranked by Reliability & Utility)

| Tier | Source | Carries | Confidence |
|---|---|---|---|
| **1** | **iptv-org** (per-channel files) | News, public feeds, international locals | **[H]** Stable for years |
| **2** | **i.mjh.nz** FAST mirrors | Pluto, Samsung, Roku, Plex, Stirr (thousands of 24/7 channels + EPG) | **[H]** High stability pattern |
| **3** | **app-m3u-generator** | Tubi, Xumo, LG, DistroTV, Local Now | **[M]** Rotates periodically |
| **4** | **thetvapp.to** | Cable networks, sports, local affiliates | **[M]** Token & User-Agent gated |
| **5** | **tvpass.org** | Cable + locals + sports (signed M3U + EPG) | **[M]** Signed URLs expire hourly |
| **6** | **daddylive / streamed** | Live sports, PPV, premium cable | **[L]** Domains & embed hosts change frequently |
| **7** | **Adult Swim Live / Toonami Aftermath** | 24/7 curated cartoon and anime loops | **[H]** Long-running direct streams |
| **8** | **Archive.org** | Full season dumps for custom scheduled channels | **[H]** Permanent storage |

---

## 3. Detailed Source Integration Guide

### 3.1 iptv-org (Cherry-Picked Per-Channel Pull)
Avoid the monolithic 10,000-channel index. Pull individual US channels directly:
```bash
# Pull US channel list
curl -s "https://api.github.com/repos/iptv-org/iptv/contents/streams?ref=master" \
  | jq -r '.[].name' | grep '^us_' > us_files.txt

# Download specific networks
while read f; do
  curl -sL "https://raw.githubusercontent.com/iptv-org/iptv/master/streams/$f" >> raw/iptvorg_us.m3u
done < <(grep -Ei 'abcnews|aljazeera|cbc|nbcnews|cbsnews|skynews|bloomberg|cnbc|pbs' us_files.txt)
```

### 3.2 FAST Services via `i.mjh.nz`
The absolute highest-value endpoint set. Use direct M3U8 + XMLTV guides:
```text
https://i.mjh.nz/PlutoTV/us.m3u8        + https://i.mjh.nz/PlutoTV/us.xml
https://i.mjh.nz/SamsungTVPlus/us.m3u8 + https://i.mjh.nz/SamsungTVPlus/us.xml
https://i.mjh.nz/Roku/.m3u8            + https://i.mjh.nz/Roku/.xml
https://i.mjh.nz/Plex/us.m3u8          + https://i.mjh.nz/Plex/us.xml
https://i.mjh.nz/Stirr/us.m3u8         + https://i.mjh.nz/Stirr/us.xml
https://i.mjh.nz/PBS/.m3u8
```

### 3.3 TheTVApp.to (Cable & Sports)
- Guide endpoint: `https://thetvapp.to/tv` **[H]**
- Channel page pattern: `https://thetvapp.to/tv/{slug}-live-stream/` (e.g., `espn-live-stream`, `disney-channel-live-stream`) **[M]**
- Manifest pattern: `https://thetvapp.to/hls/{channel}/{token}/master.m3u8` **[M]**
- *Rule:* Requires both `User-Agent` and `Referer: https://thetvapp.to/` headers to prevent 403 Forbidden errors.

### 3.4 Custom 24/7 Channels via Tunarr + Archive.org
Instead of relying on unstable commercial feeds for shows like *Adventure Time*, *Bob's Burgers*, or *Family Guy*:
1. Download full series dumps from Archive.org using `yt-dlp` or `ia` CLI.
2. Mount storage into **Tunarr** (`ghcr.io/chrisbenincasa/tunarr:latest`).
3. Build customized, ad-free linear channels with complete XMLTV program guides.

---

## 4. The FastAPI Dynamic Token Resolver

A Python FastAPI microservice that intercepts playback requests, scrapes fresh short-lived stream tokens on demand, caches them briefly, and redirects players via HTTP 302.

```python
from fastapi import FastAPI, HTTPException, Response
import httpx, os, time

app = FastAPI(title="Streaming Token Resolver")
UA = os.environ.get("UA", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36")
REF = {"thetvapp": "https://thetvapp.to/", "tvpass": "https://tvpass.org/"}
CACHE, TTL = {}, 240

@app.get("/r/{src}/{path:path}")
async def resolve(src: str, path: str):
    key = f"{src}/{path}"
    if key in CACHE and time.time() - CACHE[key][1] < TTL:
        return Response(status_code=302, headers={"Location": CACHE[key][0]})
    
    base_domain = "to" if src == "thetvapp" else "org"
    url = f"https://{src}.{base_domain}/{path}"
    
    async with httpx.AsyncClient(follow_redirects=True, timeout=12) as client:
        r = await client.get(url, headers={"User-Agent": UA, "Referer": REF.get(src, "https://google.com")})
    
    manifests = [line for line in r.text.splitlines() if line.startswith("http") and ".m3u8" in line]
    if not manifests:
        raise HTTPException(status_code=502, detail="No active manifest found")
    
    resolved_url = manifests[0]
    CACHE[key] = (resolved_url, time.time())
    return Response(status_code=302, headers={"Location": resolved_url})
```

---

## 5. Automated Discovery & Rotation Script (`discover.sh`)

A daily cron script that self-heals broken links and regenerates clean playlists:

```bash
#!/usr/bin/env bash
set -uo pipefail
UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
TITLES='adventure time|bobs burgers|dexter|family guy|disney channel|nickelodeon|comedy central|adult swim|cartoon network|a&e|amc|espn|nfl network|nba tv'

mkdir -p raw found

# Refresh bulk FAST mirrors
curl -sL "https://i.mjh.nz/PlutoTV/us.m3u8" > raw/pluto.m3u
curl -sL "https://i.mjh.nz/SamsungTVPlus/us.m3u8" > raw/samsung.m3u
curl -sL "https://tvpass.org/playlist/m3u" > raw/tvpass.m3u

# Filter curated channels
grep -iE "$TITLES" raw/*.m3u > found/curated_matches.m3u || true
echo "Discovery complete: $(wc -l < found/curated_matches.m3u) streams indexed."
```

---

## 6. Production Docker Stack (`docker-compose.yml`)

```yaml
version: '3.8'

services:
  resolver:
    build: ./resolver
    ports:
      - "9000:9000"
    environment:
      - UA=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36
    restart: unless-stopped

  dispatcharr:
    image: ghcr.io/dispatcharr/dispatcharr:latest
    ports:
      - "9191:9191"
    volumes:
      - dispatcharr_data:/data
    restart: unless-stopped

  mediamtx:
    image: bluenviron/mediamtx:latest
    ports:
      - "8888:8888"
    restart: unless-stopped

  tunarr:
    image: ghcr.io/chrisbenincasa/tunarr:latest
    ports:
      - "8000:8000"
    volumes:
      - /mnt/media:/media
      - tunarr_config:/config
    restart: unless-stopped

volumes:
  dispatcharr_data:
    driver: local
  tunarr_config:
    driver: local
```

---

## 7. Operational Hardening & Gotchas

1. **Fan-Out Proxying:** Never stream directly from Pluto/Samsung to multiple simultaneous viewers; use MediaMTX (`/mux`) as an upstream relay.
2. **FFmpeg Reconnect Flags:** When piping streams, always enforce:
   `-reconnect 1 -reconnect_streamed 1 -reconnect_delay_max 5 -c copy -bsf:a aac_adtstoasc`
3. **Cloudflare Cache Bypass:** Ensure HLS master manifests (`*.m3u8`) and transport streams (`*.ts`, `*.m4s`) bypass edge caching to prevent serving expired tokens.
4. **Browser Automation Fallback:** For streams protected by `SAMPLE-AES` DRM or complex JS challenges, drive headless Playwright instances to capture live media session keys.
