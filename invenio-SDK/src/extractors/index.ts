import type { StreamResult } from '../types/index.js';
import type { HostExtractor } from './types.js';
import { streamtapeExtractor } from './streamtape.js';
import { doodstreamExtractor } from './doodstream.js';
import { filemoonExtractor } from './filemoon.js';
import { voeExtractor } from './voe.js';
import { vidhideExtractor } from './vidhide.js';
import { vidmolyExtractor } from './vidmoly.js';
import { streamwishExtractor } from './streamwish.js';
import { okruExtractor } from './okru.js';
import { gdflixExtractor } from './gdflix.js';
import { hubcloudExtractor } from './hubcloud.js';

export class UnsupportedHostError extends Error {
  url: string;
  constructor(url: string) {
    super(
      `Unsupported host for URL "${url}". Supported hosts: ${EXTRACTORS.map((e) => e.name).join(', ')}`,
    );
    this.name = 'UnsupportedHostError';
    this.url = url;
  }
}

export const EXTRACTORS: HostExtractor[] = [
  streamtapeExtractor,
  doodstreamExtractor,
  filemoonExtractor,
  voeExtractor,
  vidhideExtractor,
  vidmolyExtractor,
  streamwishExtractor,
  okruExtractor,
  gdflixExtractor,
  hubcloudExtractor,
];

export function findExtractor(url: string): HostExtractor | undefined {
  for (const extractor of EXTRACTORS) {
    try {
      if (extractor.matchesUrl(url)) return extractor;
    } catch {
      continue;
    }
  }
  return undefined;
}

export async function extractStream(url: string, referer?: string): Promise<StreamResult[]> {
  const extractor = findExtractor(url);
  if (!extractor) throw new UnsupportedHostError(url);
  return extractor.extract(url, referer);
}
