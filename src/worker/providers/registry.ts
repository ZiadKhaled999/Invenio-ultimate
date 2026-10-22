import { TMDBProvider } from './tmdb.js';
import { VidriftProvider } from './vidrift.js';
import { CircleFtpProvider } from './circleftp.js';
import { DramachiProvider } from './dramachi.js';
import { StremioProvider } from './stremio.js';
import { FourKHDHubProvider } from './fourkhdhub.js';
import type { MediaProvider } from './types.js';

export const providers: Record<string, MediaProvider> = {
  tmdb: new TMDBProvider(),
  vidrift: new VidriftProvider(),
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
