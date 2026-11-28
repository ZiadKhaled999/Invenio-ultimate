// Port of kotlin-source/Multi/New.kt
// (class New, display name "New").
//
// BLOCKED (PRE-BLOCKED stub in Kotlin source, evidence date 2026-10-07):
// the Kotlin file is an unfilled provider template — `mainUrl = "https://"`
// (no real site), search hits `${mainUrl}/search/...`-style dead URLs, and
// `loadLinks()` is a `// TODO` that fetches the page and returns true
// without extracting anything. There is no selectable site to port against.
//
// Faithfully ported as a minimal registered stub mirroring the template's
// shape: MAIN_URL "https://", search returns [], load throws an informative
// error, loadLinks returns []. The intended HTML selectors from the template
// are documented here so a future worker can fill them in once a real
// domain is known:
// - getMainPage: `div.items article` cards; title `div.flbaslik`, href `a`,
//   poster `img[data-src]`.
// - search: `${mainUrl}/search/{query}/page/{page}`; `div.item` cards;
//   title+href `div.title a`, poster `img[src]`.
// - load: title `h1`, poster `meta[property=og:image]`, description
//   `meta[property=og:description]`, year `div.extra span.C a`.
//   (Recommendations `div.srelacionados article`, actors `span.valor a`,
//   trailer `embed/(...)` regex, score/duration/tags parsed in Kotlin.)
//
// Port-arounds:
// - No network calls are made (mainUrl is not a usable origin).
// - Kotlin bodies use TvType.NSFW but supportedTypes = {Movie}; TS has no
//   NSFW MediaType, so types stay ['Movie'] per supportedTypes.
// - Score/actors/trailer/recommendations/tags/duration from the template's
//   load() have no TS LoadResult fields and are dropped.

import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'New';
const PROVIDER_NAME = 'New';

// Faithful to Kotlin: the template never filled in a real domain.
const MAIN_URL = 'https://';
const TIMEOUT = 10000;

void MAIN_URL;
void TIMEOUT;

async function getMainPage(): Promise<MediaResult[]> {
  return [];
}

// NOTE: the Kotlin template's search() hits `${mainUrl}/search/...` but
// mainUrl is "https://", so no request can succeed. Mirrored here: [].
async function search(_query: string): Promise<MediaResult[]> {
  return [];
}

async function load(url: string): Promise<LoadResult> {
  throw new Error(`[${PROVIDER_ID}] provider is a stub (mainUrl "https://"); cannot load ${url}`);
}

async function loadLinks(_data: string): Promise<StreamResult[]> {
  return [];
}

export const newScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Movie'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
