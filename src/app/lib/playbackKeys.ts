/**
 * Canonical key shared by the player, the cloud sync payload and hydration.
 * Uses `|` (never `:` or `_`) so keys survive the `mediaId:episodeKey`
 * envelope used by /api/account/state without ambiguous splitting.
 */
export function episodeKeyFor(
  provider: string,
  mediaId: string,
  episodeNumber: number | string
): string {
  return `${provider}|${mediaId}|${episodeNumber}`;
}

export function resumeKeyFor(
  provider: string,
  mediaId: string,
  episodeNumber: number | string
): string {
  return `pos_${episodeKeyFor(provider, mediaId, episodeNumber)}`;
}
