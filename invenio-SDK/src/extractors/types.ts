import type { StreamResult } from '../types/index.js';

/**
 * Each extractor resolves an embed page URL into direct stream links.
 */
export interface HostExtractor {
  /** Human name, e.g. 'Streamtape'. Also used as StreamResult.provider. */
  name: string;
  /** Domain fragments this extractor handles, e.g. ['streamtape.com']. */
  domains: string[];
  matchesUrl(url: string): boolean;
  extract(url: string, referer?: string): Promise<StreamResult[]>;
}
