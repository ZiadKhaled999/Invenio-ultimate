import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { registerWorkerRoutes } from './src/worker/index.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

function parsePort(raw: string | undefined): number {
  // Cloud Run / container sets PORT=8080 for nginx reverse proxy; dev server must always bind to 3000.
  if (!raw || raw === '8080') return 3000;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0 || n > 65535) {
    console.warn(`[server] Invalid PORT=${JSON.stringify(raw)} — falling back to 3000.`);
    return 3000;
  }
  return n;
}

const PORT = parsePort(process.env.DEV_PORT || process.env.PORT);

app.use(express.json({ limit: '5mb' }));

// Same-origin / configured-origin CORS policy for API routes
function resolveAllowedOrigin(originHeader: string | undefined, hostHeader: string | undefined): string | null {
  if (!originHeader) return null;
  try {
    const parsed = new URL(originHeader);
    const reqHost = (hostHeader || '').split(':')[0].toLowerCase();
    const origHost = parsed.hostname.toLowerCase();
    if (origHost === 'localhost' || origHost === '127.0.0.1') return originHeader;
    if (reqHost && origHost === reqHost) return originHeader;
    const appUrl = process.env.APP_URL;
    if (appUrl) {
      const appOrigin = new URL(appUrl).origin;
      if (parsed.origin === appOrigin) return originHeader;
    }
  } catch {
    return null;
  }
  return null;
}

app.use((req, res, next) => {
  const allowedOrigin = resolveAllowedOrigin(req.headers.origin, req.headers.host);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// Register worker API & SEO routes (/api/*, /sitemap.xml, /robots.txt, /llms.txt)
registerWorkerRoutes(app);

// Apply baseline security headers across Express routes
const { applySeoToHtml, buildSecurityHeadersMap, resolveSeoForPath } = await import('./src/worker/lib/seo-meta.js');
app.use((req, res, next) => {
  const sec = buildSecurityHeadersMap(req.headers.host);
  for (const [k, v] of Object.entries(sec)) {
    res.setHeader(k, v);
  }
  next();
});

// Vite middleware for development or Static serve for production
if (process.env.NODE_ENV === 'production') {
  const fs = await import('fs');
  app.use(express.static(path.join(__dirname, 'dist'), { index: false }));
  const expressMajor = Number((express as unknown as { version?: string }).version?.split('.')[0] || '4');
  const wildcard = expressMajor >= 5 ? '/*splat' : '*';
  app.get(wildcard, async (req: Request, res: Response) => {
    try {
      const indexPath = path.join(__dirname, 'dist', 'index.html');
      const rawHtml = fs.readFileSync(indexPath, 'utf-8');
      const reqUrl = new URL(req.originalUrl || '/', 'https://invenio-ultimate.pages.dev');
      const meta = await resolveSeoForPath(reqUrl.pathname, reqUrl.search, process.env.APP_URL);
      const html = applySeoToHtml(rawHtml, meta);
      res
        .status(meta.isNotFound ? 404 : 200)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'X-Robots-Tag': meta.robots,
          Link: `<${meta.canonicalUrl}>; rel="canonical"`,
        })
        .send(html);
    } catch {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    }
  });
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'custom',
  });
  app.use(vite.middlewares);
  const devHandler = async (req: Request, res: Response, next: (e?: unknown) => void) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.originalUrl.startsWith('/api/')) {
      next();
      return;
    }
    try {
      const url = req.originalUrl;
      const fs = await import('fs');
      const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
      const parsed = new URL(url || '/', 'https://invenio-ultimate.pages.dev');
      const meta = await resolveSeoForPath(parsed.pathname, parsed.search, process.env.APP_URL);
      const seoHtml = applySeoToHtml(indexHtml, meta);
      const template = await vite.transformIndexHtml(url, seoHtml);
      res
        .status(meta.isNotFound ? 404 : 200)
        .set({
          'Content-Type': 'text/html; charset=utf-8',
          'X-Robots-Tag': meta.robots,
          Link: `<${meta.canonicalUrl}>; rel="canonical"`,
        })
        .send(template);
    } catch (e) {
      vite.ssrFixStacktrace(e as Error);
      next(e);
    }
  };
  app.use(devHandler);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`INVENIO Express Worker Server running on http://0.0.0.0:${PORT}`);
});
