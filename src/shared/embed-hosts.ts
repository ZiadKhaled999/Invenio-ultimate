// Single source of truth for iframe embed hosts the player may load.
//
// WHY THIS EXISTS: provider stream builders (src/worker/providers/vidrift.ts)
// emit embed URLs, and the player allowlist (src/app/components/ScopedPlayer.tsx)
// decides which hosts may render. These two lists MUST agree — every host a
// provider emits that is missing here is blocked at playback with
// "This embed host is not allowed" and burned as a failed mirror.
// Keep this file dependency-free (no process.env) so both the Worker
// (Node) and the browser bundle can import it.

// Hosts Vidrift stream builders emit (embed domains + fallback mirrors).
export const VIDRIFT_EMBED_DOMAINS = [
  'embed.vidrift.net',
] as const;

export const VIDRIFT_ALTERNATIVE_HOSTS = [
  'vidrift.net',
] as const;

// Hosts historically allowed by the player that no provider currently emits
// (direct links, trailers). Kept so existing playback keeps working.
const LEGACY_ALLOWED_HOSTS = [
  'autoembed.cc',
  '2embed.cc',
  'embed.su',
  'videasy.net',
  'www.youtube.com',
  'player.vimeo.com',
] as const;

export const KNOWN_EMBED_HOSTS: readonly string[] = [
  ...VIDRIFT_EMBED_DOMAINS,
  ...VIDRIFT_ALTERNATIVE_HOSTS,
  ...LEGACY_ALLOWED_HOSTS,
];

/** https-only, exact-host or subdomain match (suffix tricks like evilvidlink.pro do not match). */
export function isAllowedEmbedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return KNOWN_EMBED_HOSTS.some(
      (base) => host === base || host.endsWith(`.${base}`)
    );
  } catch {
    return false;
  }
}
