import { Express, Request, Response } from 'express';

function isSsrfSafe(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    // Strict: only https
    if (parsed.protocol !== 'https:') return false;

    const rawHostname = parsed.hostname.toLowerCase();
    // Strip brackets for IPv6 comparison (WHATWG may retain them)
    const hostname = rawHostname.replace(/^\[|\]$/g, '');

    // Exact blocks
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' ||
      hostname === '::1' ||
      hostname === '::' ||
      hostname === '100.100.100.200'
    ) {
      return false;
    }

    // 127.0.0.0/8 loopback range
    if (hostname.startsWith('127.')) return false;

    // 10.0.0.0/8
    if (hostname.startsWith('10.')) return false;

    // 192.168.0.0/16
    if (hostname.startsWith('192.168.')) return false;

    // 172.16.0.0/12 (172.16-31)
    const m172 = hostname.match(/^172\.(\d+)\./);
    if (m172) {
      const second = parseInt(m172[1], 10);
      if (second >= 16 && second <= 31) return false;
    }

    // 169.254.0.0/16 link-local
    if (hostname.startsWith('169.254.')) return false;

    // IPv6 link-local / unique-local / loopback / unspecified
    if (
      hostname === '[::1]' ||
      hostname === '[::]' ||
      rawHostname === '[::1]' ||
      rawHostname === '[::]'
    ) {
      return false;
    }
    if (hostname.startsWith('fe80:') || hostname.startsWith('fe80::')) return false;
    // fc00::/7 covers fc00-fdff (fc + fd)
    if (hostname.startsWith('fc') || hostname.startsWith('fd')) {
      // Only treat as blocked when it looks like IPv6 (contains ':')
      if (hostname.includes(':')) return false;
    }

    // Hex / octal / decimal IP encodings commonly used to bypass SSRF guards
    // e.g. 0x7f.0x0.0x0.0x1, 0177.0.0.1, 2130706433
    if (/0x/i.test(hostname)) return false;
    if (/(^|\.)0\d/.test(hostname)) return false;
    if (/^\d+$/.test(hostname)) return false;

    // Internal hostnames
    if (
      hostname === 'internal' ||
      hostname === 'local' ||
      hostname === 'invalid' ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.invalid')
    ) {
      return false;
    }

    // Wildcard-DNS helpers that can resolve to internal addresses
    if (hostname === 'nip.io' || hostname.endsWith('.nip.io')) return false;
    if (hostname === 'sslip.io' || hostname.endsWith('.sslip.io')) return false;

    return true;
  } catch (e) {
    return false;
  }
}

function buildProxiedUrl(
  abs: string,
  referer?: string,
  origin?: string,
  userAgent?: string
): string {
  let out = `/api/proxy?url=${encodeURIComponent(abs)}`;
  if (referer) out += `&referer=${encodeURIComponent(referer)}`;
  if (origin) out += `&origin=${encodeURIComponent(origin)}`;
  if (userAgent) out += `&user-agent=${encodeURIComponent(userAgent)}`;
  return out;
}

/**
 * Same-site guard: only our own pages may use the proxy (browsers always send
 * Origin on CORS fetches and Referer on same-origin fetches / <video>).
 * NOTE: only *headers* count here — req.query.referer/origin carry the
 * *upstream's* values (embedded by the m3u8 rewriter) and are attacker-
 * controlled, so they must never satisfy this check.
 */
function callerHostname(req: Request): string | undefined {
  const origin = req.headers.origin as string | undefined;
  const referer = (req.headers.referer || req.headers.referrer) as string | undefined;
  const raw = origin || referer;
  if (!raw) return undefined;
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function isAllowedProxyCaller(req: Request): boolean {
  const caller = callerHostname(req);
  if (!caller) return false;
  const ownHost = String((req.headers.host as string) || '').split(':')[0].toLowerCase();
  if (ownHost && caller === ownHost) return true;
  // Local dev: page (vite localhost) calling API on another port/host.
  if (caller === 'localhost' || caller === '127.0.0.1') return true;
  return false;
}

export function registerProxyRoute(app: Express): void {
  app.get('/api/proxy', async (req: Request, res: Response) => {
    try {
      const targetUrl = req.query.url as string;
      const referer = (req.query.referer as string) || (req.headers.referer as string);
      const origin = (req.query.origin as string) || (req.headers.origin as string);
      const userAgent = (req.query['user-agent'] as string) || (req.headers['user-agent'] as string);

      if (!targetUrl) {
        res.status(400).send('Missing url parameter');
        return;
      }

      if (!isAllowedProxyCaller(req)) {
        res.status(403).send('Proxy access restricted to site playback (same-origin only)');
        return;
      }

      if (!isSsrfSafe(targetUrl)) {
        res.status(403).send('Forbidden target address (SSRF Guard)');
        return;
      }

      const fetchHeaders: Record<string, string> = {
        'User-Agent': userAgent || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MovieBoxProxy/1.0',
      };
      if (referer) fetchHeaders['Referer'] = referer;
      if (origin) fetchHeaders['Origin'] = origin;
      const rangeHeader = req.headers.range as string | undefined;
      if (rangeHeader) fetchHeaders['Range'] = rangeHeader;

      const fetchRes = await fetch(targetUrl, {
        headers: fetchHeaders,
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });

      // Reject redirects explicitly (manual mode surfaces 3xx as responses)
      if (fetchRes.status >= 300 && fetchRes.status < 400) {
        res.status(502).send('Upstream redirect blocked');
        return;
      }

      if (!fetchRes.ok && fetchRes.status !== 206) {
        res.status(fetchRes.status).send(`Upstream proxy error: ${fetchRes.statusText}`);
        return;
      }

      // Enforce Content-Length cap of 200MB before buffering
      const MAX_BYTES = 200 * 1024 * 1024;
      const contentLengthRaw = fetchRes.headers.get('content-length');
      if (contentLengthRaw) {
        const contentLength = Number(contentLengthRaw);
        if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
          res.status(413).send('Upstream response too large');
          return;
        }
      }

      const contentType = fetchRes.headers.get('content-type') || '';
      const isM3u8 =
        /\.m3u8(\?|$)/i.test(targetUrl) ||
        contentType.includes('mpegurl') ||
        contentType.includes('x-mpegURL');

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Range');

      if (isM3u8) {
        const text = await fetchRes.text();
        const baseUrl = new URL(targetUrl);

        const lines = text.split(/\r?\n/);
        const rewritten = lines
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
              let out = line;
              // Handle both double- and single-quoted URI attributes (e.g. EXT-X-KEY / EXT-X-MAP)
              out = out.replace(/URI="([^"]+)"/g, (_m, p1) => {
                try {
                  const abs = new URL(p1, baseUrl.href).href;
                  return `URI="${buildProxiedUrl(abs, referer, origin, userAgent)}"`;
                } catch {
                  return _m;
                }
              });
              out = out.replace(/URI='([^']+)'/g, (_m, p1) => {
                try {
                  const abs = new URL(p1, baseUrl.href).href;
                  return `URI='${buildProxiedUrl(abs, referer, origin, userAgent)}'`;
                } catch {
                  return _m;
                }
              });
              return out;
            }

            try {
              const absUrl = new URL(trimmed, baseUrl.href).href;
              return buildProxiedUrl(absUrl, referer, origin, userAgent);
            } catch {
              return line;
            }
          })
          .join('\n');

        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(rewritten);
      } else {
        res.setHeader('Content-Type', contentType || 'video/MP2T');
        // Forward range-related headers and preserve 206 status
        const contentRange = fetchRes.headers.get('content-range');
        if (contentRange) res.setHeader('Content-Range', contentRange);
        const acceptRanges = fetchRes.headers.get('accept-ranges');
        if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
        const upstreamLength = fetchRes.headers.get('content-length');
        if (upstreamLength) res.setHeader('Content-Length', upstreamLength);
        res.status(fetchRes.status);
        const buffer = await fetchRes.arrayBuffer();
        if (buffer.byteLength > MAX_BYTES) {
          res.status(413).send('Upstream response too large');
          return;
        }
        res.send(new Uint8Array(buffer));
      }
    } catch (err: any) {
      res.status(500).send(`Proxy internal error: ${err.message}`);
    }
  });
}
