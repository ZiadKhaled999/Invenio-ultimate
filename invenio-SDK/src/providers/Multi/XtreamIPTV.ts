// Port of kotlin-source/Multi/XtreamIPTV.kt
// (class XtreamIPTV, display name "Xtream IPTV (Live)").
//
// BLOCKED (PRE-BLOCKED stub — user-configured server required, evidence
// date 2026-10-07): the Kotlin provider is an Xtream-Codes API client BY
// DESIGN. It requires a user-supplied server URL + username + password
// (`mainUrl = "server,user,pass"` triple, split on "," in getMainPage) and
// has NO static site default in-file. Porting against a guessed domain is
// forbidden, so no network calls are made and no server is hardcoded here.
//
// How it would work (for a future worker implementing user-configured
// support):
// - Config: `mainUrl` holds "serverUrl,user,pass"; apiURL =
//   `{serverUrl}/player_api.php?username={user}&password={pass}`;
//   stream base = `{serverUrl}/{user}/{pass}/`.
// - getMainPage: GET `{apiURL}&action=get_live_categories` (Category JSON:
//   category_id/category_name/parent_id) + GET
//   `{apiURL}&action=get_live_streams` (Stream JSON: num/name/stream_id/
//   stream_icon/category_id/...); groups streams by category into
//   HomePageLists of LiveSearchResponses whose url is the Data JSON.
// - load: parses the Data JSON from url ({num,name,stream_id,...}) into a
//   Live load response (poster = stream_icon).
// - loadLinks: builds the stream url as
//   `{serverUrl}/{user}/{pass}/{stream_id}` (INFER_TYPE, Unknown quality).
//
// Port-arounds:
// - Stub is dependency-free (no axios/cheerio/env reads): load and
//   loadLinks throw an informative error pointing at the XTREAM_URL
//   "server,user,pass" triple configuration.
// - TvType.Live => TS type 'Live' (unchanged).

import type { LoadResult, MediaResult, ProviderScraper, StreamResult } from '../../types/index.js';

const PROVIDER_ID = 'XtreamIPTV';
const PROVIDER_NAME = 'Xtream IPTV (Live)';

const TIMEOUT = 10000;

void TIMEOUT;

const CONFIG_HINT =
  '[XtreamIPTV] requires a user-supplied Xtream server (server URL + username + password); ' +
  'no static site exists — configure XTREAM_URL ("server,user,pass")';

// NOTE: needs a user-supplied "server,user,pass" triple; no static origin
// exists, so getMainPage/search cannot run without configuration.
async function getMainPage(): Promise<MediaResult[]> {
  return [];
}

async function search(_query: string): Promise<MediaResult[]> {
  return [];
}

async function load(url: string): Promise<LoadResult> {
  void url;
  throw new Error(CONFIG_HINT);
}

async function loadLinks(_data: string): Promise<StreamResult[]> {
  throw new Error(CONFIG_HINT);
}

export const xtreamIPTVScraper: ProviderScraper = {
  id: PROVIDER_ID,
  name: PROVIDER_NAME,
  language: 'en',
  types: ['Live'],
  enabled: false,
  getMainPage,
  search,
  load,
  loadLinks,
};
