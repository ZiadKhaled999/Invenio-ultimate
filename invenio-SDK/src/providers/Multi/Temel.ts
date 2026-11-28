// Port of kotlin-source/Multi/Temel.kt
// (class Temel, display name "Temel").
//
// BLOCKED (PRE-BLOCKED stub in Kotlin source): the Kotlin file is an
// unfilled provider template — `mainUrl = "https://"` (no real site),
// and `loadLinks()` is a `// TODO` that fetches the page and returns true
// without extracting anything. There is no selectable site to port against.
//
// Faithfully ported as a minimal registered stub mirroring the template's
// shape: MAIN_URL "https://", search returns [], load throws an informative
// error, loadLinks returns []. The intended HTML selectors (div.items
// article / div.flbaslik cards, search div.icerik div / div.title a,
// load h1 + og:image/og:description + div.extra span.C year) are documented
// here so a future worker can fill them in once a real domain is known.
//
// Port-arounds:
// - No network calls are made (mainUrl is not a usable origin).
// - TvType.Movie => TS type 'Movie' (unchanged); score/actors/trailer from
//   the template's load() have no TS LoadResult fields and are dropped.

import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'Temel';
const PROVIDER_NAME = 'Temel';

// Faithful to Kotlin: the template never filled in a real domain.
const MAIN_URL = 'https://';
const TIMEOUT = 10000;

void MAIN_URL;
void TIMEOUT;

async function getMainPage(): Promise<MediaResult[]> {
  return [];
}

// NOTE: the Kotlin template's search() hits `${mainUrl}/?s=` but mainUrl is
// "https://", so no request can succeed. Mirrored here: search returns [].
async function search(_query: string): Promise<MediaResult[]> {
  return [];
}

async function load(url: string): Promise<LoadResult> {
  throw new Error(`[${PROVIDER_ID}] provider is a stub (mainUrl "https://"); cannot load ${url}`);
}

async function loadLinks(_data: string): Promise<StreamResult[]> {
  return [];
}

export const temelScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'tr',
  types: ['Movie'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
