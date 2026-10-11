import { TMDBProvider } from './tmdb.js';
import { VidSrcProvider } from './vidsrc.js';
import { CircleFtpProvider } from './circleftp.js';
import { DramachiProvider } from './dramachi.js';
import { StremioProvider } from './stremio.js';
import { FourKHDHubProvider } from './fourkhdhub.js';
import type { MediaProvider } from './types.js';

export const providers: Record<string, MediaProvider> = {
  tmdb: new TMDBProvider(),
  vidsrc: new VidSrcProvider(),
  circleftp: new CircleFtpProvider(),
  dramachi: new DramachiProvider(),
  stremio: new StremioProvider(),
  fourkhdhub: new FourKHDHubProvider(),
};

export const enabledProviders = (): MediaProvider[] =>
  Object.values(providers).filter((p) => p.enabled);

export function getProvider(name: string): MediaProvider | null {
  return providers[name] ?? null;
}
