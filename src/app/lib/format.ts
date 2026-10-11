/**
 * Formatting utilities for runtime, year, and ratings.
 */

export function formatRuntime(minutes?: number): string {
  if (!minutes) return '2h 00m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function formatRating(rating?: number): string {
  if (!rating) return '8.5';
  return rating.toFixed(1);
}
