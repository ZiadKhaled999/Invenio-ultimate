/**
 * Cloudflare Worker and Pages Functions adapter for the Express worker routes.
 * This bridges Express-style app.get() / req / res APIs into standard Web API Request/Response.
 */

function toBodyInit(body: any): BodyInit | null | undefined {
  if (body == null) return body;
  const Buf = (globalThis as unknown as { Buffer?: { isBuffer(b: unknown): boolean } }).Buffer;
  if (typeof Buf !== 'undefined' && Buf.isBuffer(body)) {
    const buf = body as unknown as Uint8Array & { buffer: ArrayBuffer; byteOffset: number; byteLength: number };
    // Copy into a standalone ArrayBuffer so detached/shared memory can't leak.
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  }
  return body as BodyInit;
}

export class CloudflareRouter {
  private routes: Array<{
    method: 'GET' | 'POST' | 'OPTIONS';
    path: string;
    regex: RegExp;
    paramNames: string[];
    handler: (req: any, res: any) => Promise<void>;
  }> = [];

  get(path: string, handler: (req: any, res: any) => Promise<void>) {
    this.addRoute('GET', path, handler);
  }

  post(path: string, handler: (req: any, res: any) => Promise<void>) {
    this.addRoute('POST', path, handler);
  }

  private addRoute(method: 'GET' | 'POST' | 'OPTIONS', path: string, handler: any) {
    const paramNames: string[] = [];
    // Convert Express-style path parameters, e.g., /api/details/:provider/:id to regex.
    // Static segments are escaped so characters like '.' don't become regex.
    const tokens = path.split(/:([a-zA-Z0-9_]+)/g);
    let regexPath = '';
    tokens.forEach((token, idx) => {
      if (idx % 2 === 1) {
        paramNames.push(token);
        regexPath += '([^/]+)';
      } else {
        regexPath += token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      }
    });
    const regex = new RegExp(`^${regexPath}$`);
    this.routes.push({ method, path, regex, paramNames, handler });
  }

  async handle(request: Request, env?: Record<string, unknown>): Promise<Response> {
    // Workers/Pages expose secrets via env, not process.env.
    // Bridge them so existing `process.env.TMDB_API_KEY` reads keep working.
    // Guarded: `process` is undefined in Workers without nodejs_compat.
    // Never overwrite an already-set key (avoids mutating global env).
    if (env && typeof env === 'object') {
      const proc = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process;
      if (proc?.env) {
        for (const [k, v] of Object.entries(env)) {
          if (typeof v === 'string' && v.length > 0) {
            try {
              if (!proc.env[k]) {
                proc.env[k] = v;
              }
            } catch { /* ignore */ }
          }
        }
      }
    }
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method as 'GET' | 'POST' | 'OPTIONS';

    const originHeader = request.headers.get('origin') || undefined;
    const allowedOrigin = (() => {
      if (!originHeader) return null;
      try {
        const parsed = new URL(originHeader);
        const origHost = parsed.hostname.toLowerCase();
        if (origHost === 'localhost' || origHost === '127.0.0.1') return originHeader;
        if (origHost === url.hostname.toLowerCase()) return originHeader;
        const appUrl = (globalThis as unknown as { process?: { env?: Record<string, string> } }).process?.env?.APP_URL;
        if (appUrl && parsed.origin === new URL(appUrl).origin) return originHeader;
      } catch {
        return null;
      }
      return null;
    })();

    const corsHeaders = (): Record<string, string> => (
      allowedOrigin
        ? { 'Access-Control-Allow-Origin': allowedOrigin, Vary: 'Origin' }
        : {}
    );

    // CORS preflight
    if (method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...corsHeaders(),
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
        },
      });
    }

    const route = this.routes.find((r) => r.method === method && r.regex.test(path));
    if (!route) {
      return new Response(
        JSON.stringify({ error: `Not Found: ${method} ${path}`, status: 404 }),
        {
          status: 404,
          headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        }
      );
    }

    const match = path.match(route.regex);
    const params: Record<string, string> = {};
    if (match) {
      route.paramNames.forEach((name, idx) => {
        const raw = match[idx + 1] ?? '';
        try {
          params[name] = decodeURIComponent(raw);
        } catch {
          params[name] = raw;
        }
      });
    }

    // Parse query params
    const query: Record<string, string> = {};
    url.searchParams.forEach((val, key) => {
      query[key] = val;
    });

    // Mock Express Request
    const req = {
      method,
      url: request.url,
      path: url.pathname,
      originalUrl: url.pathname + url.search,
      params,
      query,
      headers: Object.fromEntries(request.headers.entries()),
      json: async () => request.json(),
    };

    // Mock Express Response with resolver promise
    let status = 200;
    const headers = new Headers(corsHeaders());
    let bodySent = false;
    let resolvePromise: (res: Response) => void;
    const responsePromise = new Promise<Response>((resolve) => {
      resolvePromise = resolve;
    });

    const res = {
      status(s: number) {
        status = s;
        return this;
      },
      setHeader(name: string, val: string) {
        headers.set(name, val);
        return this;
      },
      send(body: any) {
        if (bodySent) return;
        bodySent = true;
        resolvePromise(new Response(toBodyInit(body), { status, headers }));
      },
      json(data: any) {
        if (bodySent) return;
        bodySent = true;
        headers.set('Content-Type', 'application/json');
        resolvePromise(new Response(JSON.stringify(data), { status, headers }));
      },
    };

    try {
      await route.handler(req as any, res as any);
      const timeout = new Promise<Response>((resolve) =>
        setTimeout(
          () =>
            resolve(
              new Response(JSON.stringify({ error: 'Request timed out', status: 504 }), {
                status: 504,
                headers: { 'Content-Type': 'application/json', ...corsHeaders() },
              })
            ),
          25000
        )
      );
      return await Promise.race([responsePromise, timeout]);
    } catch (err: any) {
      return new Response(
        JSON.stringify({ error: err.message || 'Internal Cloudflare Router Error' }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...corsHeaders() },
        }
      );
    }
  }
}
