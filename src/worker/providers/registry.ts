import { TMDBProvider } from './tmdb.js';
import { AniListProvider } from './anilist.js';
import type { MediaProvider } from './types.js';

export const providers: Record<string, MediaProvider> = {
  tmdb: new TMDBProvider(),
  anilist: new AniListProvider(),
};

export const enabledProviders = (): MediaProvider[] =>
  Object.values(providers).filter((p) => p.enabled);

export function getProvider(name: string): MediaProvider | null {
  return providers[name] ?? null;
}
