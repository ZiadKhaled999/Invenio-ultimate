/**
 * Runtime capability detection for the Cloudflare solver.
 *
 * The solver requires:
 *   - Node.js fs access (for the cookie cache)
 *   - A full browser binary (camoufox-js / Playwright Firefox)
 *
 * Both are unavailable on edge runtimes (Cloudflare Workers, Vercel Edge,
 * Deno Deploy). This module detects the environment once at module load
 * and exposes a single constant the rest of the code reads.
 *
 * Override precedence:
 *   1. INVENIO_CLOUDFLARE env var ('full' | 'disabled' | 'unsupported')
 *   2. Runtime probe (Workers / Vercel Edge / Deno Deploy / Node)
 */

export type CloudflareCapability = 'full' | 'disabled' | 'unsupported';

function detect(): CloudflareCapability {
  const g = globalThis as Record<string, unknown>;

  // 1) Explicit override (Node only)
  if (typeof process !== 'undefined' && process.env) {
    const override = process.env['INVENIO_CLOUDFLARE'];
    if (override === 'full' || override === 'disabled' || override === 'unsupported') {
      return override;
    }
  }

  // 2) Cloudflare Workers: caches.default exists, no Node fs
  const caches = g['caches'] as { default?: unknown } | undefined;
  if (caches?.default !== undefined) return 'unsupported';

  // 3) Vercel Edge Runtime
  if ('EdgeRuntime' in g) return 'unsupported';

  // 4) Deno Deploy (Deno global but no fs.readFile)
  const deno = g['Deno'] as { readFile?: unknown } | undefined;
  if (deno && typeof deno.readFile !== 'function') return 'unsupported';

  // 5) Node.js (or Bun, which mimics Node)
  if (typeof process !== 'undefined' && process.versions?.node) return 'full';

  return 'unsupported';
}

export const CLOUDFLARE_CAPABILITY: CloudflareCapability = detect();

export const CLOUDFLARE_CAPABILITY_REASON: Record<CloudflareCapability, string> = {
  full: 'Node runtime with fs + browser binary support',
  disabled: 'Disabled via INVENIO_CLOUDFLARE env var',
  unsupported: 'Edge runtime detected (no fs, no browser binary)',
};

let warned = false;

/**
 * Emits a single one-time console warning when running in an unsupported
 * runtime. Safe to call from hot paths — subsequent calls are no-ops.
 */
export function warnUnsupportedOnce(): void {
  if (warned || CLOUDFLARE_CAPABILITY !== 'unsupported') return;
  warned = true;
  console.warn(
    '[invenio] Cloudflare-protected providers are unavailable in this runtime ' +
      '(edge runtime detected: no fs, no browser binary). ' +
      'They will be skipped silently. ' +
      'Set INVENIO_CLOUDFLARE=disabled to suppress this notice.',
  );
}

/**
 * Decide whether the Cloudflare layer should run for this call.
 * `userRequested` comes from the SDK surface (SearchParams.useCloudflare).
 */
export function resolveCloudflareAllowed(userRequested?: boolean): boolean {
  if (CLOUDFLARE_CAPABILITY !== 'full') return false;
  if (userRequested === false) return false;
  return true;
}
