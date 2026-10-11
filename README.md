# INVENIO (moviebox-web)

A full-stack media platform running entirely on Cloudflare Workers edge runtime.
Aggregates streaming media from open sources ported from the Rust `MovieBox-Tui` project.

## Tech Stack
- **Language**: TypeScript (strict mode)
- **Backend Framework**: Hono & Express Server middleware
- **Frontend Framework**: React 18
- **Build Tool**: Vite + @cloudflare/vite-plugin
- **Styling**: Tailwind CSS
- **Video Player**: `hls.js` with native fallback
- **Parsing**: Cheerio
- **Caching**: Cloudflare Cache API (`caches.default`)
- **Deployment**: Cloudflare Workers / Wrangler

## Providers List
| Provider | Type | Status | Note |
|---|---|---|---|
| **CircleFTP** | FTP REST API | Enabled | Ported from Rust `circleftp.rs` |
| **Dramachi** | Asian Dramas API | Enabled | Ported from Rust `dramachi.rs` |
| **Stremio** | Cinemeta Addon Protocol | Enabled | Configurable via `STREMIO_ADDON_URL` |
| **4KHDHub** | Web Scraper & Mirrors | Enabled | Cheerio scraper ported from Rust `4khdhub.rs` |
| **DhakaFlix** | Private IPs | Skipped | Documented in `SKIPPED.md` (unreachable from Workers) |
| **MovieBox** | Closed Sign Signatures | Skipped | Documented in `SKIPPED.md` (requires auth bypass) |

## Environment Variables
- `STREMIO_ADDON_URL`: Optional custom Stremio addon manifest base URL (default: `https://v3-cinemeta.strem.io`).
- `TMDB_API_KEY`: Optional TMDB v3 API Key for real TMDB metadata.
- `PORT`: Development server port (default: `3000`).

## How to Run
```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Open browser at http://localhost:3000
```

## How to Deploy
```bash
# Build Vite client assets
npm run build

# Deploy to Cloudflare Workers
npm run deploy
```

## Troubleshooting
- **CORS Blocked Streams**: Check that the video player uses the `/api/proxy` route for third-party media nodes requiring custom `Referer` or `User-Agent` headers.
- **SSRF Errors**: The proxy endpoint includes an SSRF guard blocking access to private IPs (e.g. `127.0.0.1`, `10.x`, `172.16.x`).
