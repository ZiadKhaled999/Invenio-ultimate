// Single source of truth for "is real Clerk auth available?".
// Auth is fail-closed: without a valid publishable key the app must show a
// "not configured" screen — it must NEVER fall back to a fake local login.
// VITE_* vars are baked in at `vite build` time, so a key added to the
// Cloudflare dashboard only takes effect after a rebuild + redeploy.

export function getClerkPublishableKey(): string | undefined {
  const k = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
  if (!k || k === 'pk_test_YOUR_KEY_HERE') return undefined;
  return k;
}

export function isClerkEnabled(): boolean {
  const k = getClerkPublishableKey();
  return !!k && (k.startsWith('pk_test_') || k.startsWith('pk_live_'));
}

export const AUTH_NOT_CONFIGURED_MESSAGE =
  'Sign-up is unavailable: authentication is not configured on this deployment. Set VITE_CLERK_PUBLISHABLE_KEY and redeploy — no account was created.';
