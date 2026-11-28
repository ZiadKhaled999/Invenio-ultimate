// Single source of truth for iframe embed hosts the player may load
// (trailers / direct embedded videos only; third-party stream aggregators
// have been removed in favor of invenio-sdk direct stream resolution).
// Keep this file dependency-free (no process.env) so both the Worker
// (Node) and the browser bundle can import it.

const TRAILER_EMBED_HOSTS = [
  'www.youtube.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com',
] as const;

export const KNOWN_EMBED_HOSTS: readonly string[] = [
  ...TRAILER_EMBED_HOSTS,
];

/** https-only, exact-host or subdomain match. */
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
