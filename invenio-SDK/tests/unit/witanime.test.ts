import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { witAnimeScraper } from '../../src/providers/Arabic/Witanime.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://witanime.you';
const FILEMOON_EMBED = 'https://filemoon.sx/e/abc123';

/** Builds the reversed-base64 x18c resource blob the provider decodes. */
function reverseB64(s: string): string {
  return Buffer.from(s, 'utf-8').toString('base64').split('').reverse().join('');
}

/** Builds `var processedEpisodeData = '<b64>.<b64>'` via char-wise XOR. */
function encodeEpisodes(eps: Array<Record<string, string>>): string {
  const json = JSON.stringify(eps);
  const key = 'secretkey123';
  const xored = [...json]
    .map((ch, i) => String.fromCharCode(ch.charCodeAt(0) ^ key.charCodeAt(i % key.length)))
    .join('');
  return `${Buffer.from(xored, 'utf-8').toString('base64')}.${Buffer.from(key, 'utf-8').toString('base64')}`;
}

const EPISODE_PAYLOAD = encodeEpisodes([
  { url: `${BASE}/episode/1`, number: '1' },
  { url: `${BASE}/episode/2`, number: '2' },
]);

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  // ---- main page: one anime widget + one episodes widget ----
  nock(BASE)
    .get('/')
    .reply(
      200,
      `<div class="main-widget"><div class="main-didget-head"><h3>أحدث الأنميات</h3></div>` +
        `<div class="anime-card-container"><a class="overlay" href="/anime/one"></a>` +
        `<div class="anime-card-title"><a>Anime One</a></div><img src="/p1.jpg"></div></div>` +
        `<div class="main-widget"><div class="main-didget-head"><h3>حلقات جديدة</h3></div>` +
        `<div class="episodes-card-container"><div class="ep-card-anime-title">` +
        `<a href="/anime/two">Anime Two</a></div>` +
        `<div class="episodes-card-title"><a>الحلقة 3</a></div><img src="/p2.jpg"></div></div>`
    )
    .persist();

  // ---- search ----
  nock(BASE)
    .get('/')
    .query(true)
    .reply(
      200,
      `<div class="anime-list-content"><div class="anime-card-container">` +
        `<div class="anime-card-poster"><a href="/anime/three"></a></div>` +
        `<div class="anime-card-title"><h3><a>Anime Three</a></h3></div>` +
        `<img class="img-responsive" src="/p3.jpg"></div></div>`
    )
    .persist();

  // ---- series page with XOR-obfuscated episodes ----
  nock(BASE)
    .get('/anime/one')
    .reply(
      200,
      `<h1 class="anime-details-title">Anime One</h1>` +
        `<div class="anime-thumbnail"><img src="/p1.jpg"></div>` +
        `<p class="anime-story">Story one</p>` +
        `<div class="anime-info">النوع: مسلسل</div>` +
        `<script>var processedEpisodeData = '${EPISODE_PAYLOAD}';</script>`
    )
    .persist();

  // ---- movie page, no episode payload ----
  nock(BASE)
    .get('/movie/1')
    .reply(
      200,
      `<h1 class="anime-details-title">Movie One</h1>` +
        `<div class="anime-thumbnail"><img src="/m1.jpg"></div>` +
        `<p class="anime-story">Movie story</p>` +
        `<div class="anime-info">النوع: Movie</div>`
    )
    .persist();

  // ---- episode page: server-link registry pointing at a filemoon embed ----
  const zT = Buffer.from(JSON.stringify({ '0': { r: reverseB64(FILEMOON_EMBED) } }), 'utf-8').toString(
    'base64'
  );
  const zV = Buffer.from('{}', 'utf-8').toString('base64');
  nock(BASE)
    .get('/episode/1')
    .reply(
      200,
      `<a class="server-link" data-server-id="0"><span class="ser-name">Filemoon</span></a>` +
        `<script>var _zT="${zT}"; var _zV="${zV}";</script>`
    )
    .persist();
  nock('https://filemoon.sx')
    .get('/e/abc123')
    .reply(
      200,
      '<html><body><script>var player={sources:[{file:"https://filemoon.sx/v/abc/master.m3u8"}]};</script></body></html>'
    )
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('witAnimeScraper', () => {
  it('is flagged requiresCloudflare and registered as WitAnime/ar', () => {
    expect(witAnimeScraper.id).toBe('WitAnime');
    expect(witAnimeScraper.language).toBe('ar');
    expect(witAnimeScraper.requiresCloudflare).toBe(true);
    expect(witAnimeScraper.types).toEqual(['Anime']);
  });

  it('getMainPage flattens anime + episode widgets', async () => {
    const main = await witAnimeScraper.getMainPage?.(1);
    expect(main).toHaveLength(2);
    expect(main?.[0]).toMatchObject({ name: 'Anime One', provider: 'WitAnime' });
    expect(main?.[0]?.url).toBe('https://witanime.you/anime/one');
    expect(main?.[1]?.name).toBe('Anime Two - الحلقة 3');
  });

  it('search returns cards', async () => {
    const results = await witAnimeScraper.search('three');
    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe('Anime Three');
    expect(results[0]?.url).toBe('https://witanime.you/anime/three');
  });

  it('load decodes the XOR episode payload into season-1 episodes', async () => {
    const loaded = await witAnimeScraper.load('https://witanime.you/anime/one');
    expect(loaded.type).toBe('Anime');
    expect(loaded.title).toBe('Anime One');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    expect(loaded.episodes?.[0]).toMatchObject({
      season: 1,
      episode: 1,
      data: 'https://witanime.you/episode/1',
    });
  });

  it('load resolves a movie page without episodes', async () => {
    const loaded = await witAnimeScraper.load('https://witanime.you/movie/1');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('Movie One');
    expect(loaded.episodes ?? []).toHaveLength(0);
  });

  it('loadLinks decodes the server registry and routes the embed through extractStream', async () => {
    const streams = await witAnimeScraper.loadLinks('https://witanime.you/episode/1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('WitAnime');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });
});
