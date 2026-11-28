import type { MediaItem, MediaDetails, StreamInfo, StreamHint, MaturityAudience, PersonDetails } from '../../shared/types.js';

/**
 * Provider interface contract for MovieBox ported providers.
 */
export interface MediaProvider {
  readonly name: string;
  readonly displayName: string;
  readonly enabled: boolean;
  search(query: string, page?: number, type?: string, audience?: MaturityAudience, languages?: string[], countryIso?: string): Promise<MediaItem[]>;
  details(id: string, season?: number): Promise<MediaDetails>;
  streams(id: string, season?: number, episode?: number, hint?: StreamHint): Promise<StreamInfo[]>;
  person?(id: string | number): Promise<PersonDetails | null>;
}
