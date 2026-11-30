import { verifyToken } from '@clerk/backend';

export async function getAuthUserId(req: any): Promise<string | null> {
  const auth = (req.headers?.authorization || req.headers?.Authorization) as string | undefined;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return null;
  try {
    const payload = await verifyToken(token, { secretKey });
    return (payload?.sub as string) ?? null;
  } catch {
    return null;
  }
}

const SESSION_END_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSigningSecret(): string | null {
  const s = process.env.ANALYTICS_SIGNING_SECRET || process.env.CLERK_SECRET_KEY;
  return s && s.length > 0 ? s : null;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const bin = atob(padded);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function hmacSign(secret: string, message: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return new Uint8Array(sig);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Mints a short-lived HMAC-SHA256 token binding `(sessionId, userId)` so
 * `navigator.sendBeacon` on tab close can authenticate `/api/analytics/session/end`
 * without custom Authorization headers.
 */
export async function mintSessionEndToken(sessionId: string, userId: string): Promise<string | null> {
  const secret = getSigningSecret();
  if (!secret || !sessionId || !userId) return null;
  const exp = Date.now() + SESSION_END_TTL_MS;
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify({ sid: sessionId, uid: userId, exp })));
  const sig = await hmacSign(secret, payloadB64);
  return `${payloadB64}.${toBase64Url(sig)}`;
}

export async function verifySessionEndToken(
  token: unknown,
  expectedSessionId: string,
): Promise<string | null> {
  if (typeof token !== 'string' || !expectedSessionId) return null;
  const secret = getSigningSecret();
  if (!secret) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  const providedSig = fromBase64Url(sigB64);
  if (!providedSig) return null;

  const expectedSig = await hmacSign(secret, payloadB64);
  if (!constantTimeEqual(providedSig, expectedSig)) return null;

  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      sid?: string;
      uid?: string;
      exp?: number;
    };
    if (
      parsed.sid !== expectedSessionId ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}