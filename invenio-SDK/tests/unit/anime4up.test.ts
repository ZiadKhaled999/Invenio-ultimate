import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { anime4upScraper } from '../../src/providers/Arabic/Anime4up.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://w1.anime4up.rest';

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  // ---- main page: one widget, two card styles ----
  nock(BASE)
    .get('/')
    .reply(
      200,
      `<div class="main-widget"><div class="main-didget-head"><h3>الأكثر مشاهدة</h3></div>` +
        `<div class="themexblock"><a href="/anime/naruto"></a><h3>Naruto</h3><img data-image="/p.jpg"></div>` +
        `<div class="anime-card-container"><a href="/anime/bleach"></a><h3>Bleach</h3><div class="image" data-src="/b.jpg"></div></div>` +
        `</div>`
    )
    .persist();

  // ---- search ----
  nock(BASE)
    .get('/')
    .query(true)
    .reply(
      200,
      `<div class="anime-grid"><div class="anime-card-themex">` +
        `<div class="anime-card-title"><h3><a href="/anime/naruto">Naruto</a></h3></div>` +
        `<img data-image="/p.jpg"><div class="anime-card-type">Anime</div>` +
        `</div></div>`
    )
    .persist();

  // ---- series page: first-ep link -> sidebar episode list ----
  nock(BASE)
    .get('/anime/naruto')
    .reply(
      200,
      `<h1 class="anime-details-title">Naruto</h1>` +
        `<div class="anime-thumbnail"><img data-image="/posters/naruto.jpg"></div>` +
        `<p class="anime-story">A ninja story</p>` +
        `<ul class="anime-genres"><li><a>Action</a></li></ul>` +
        `<div class="anime-info">بداية العرض: 2002</div>` +
        `<div class="anime-info">TV</div>` +
        `<div class="anime-external-links"><a class="anime-first-ep" href="/episode/1">First</a></div>`
    )
    .persist();
  nock(BASE)
    .get('/episode/1')
    .reply(
      200,
      `<ul class="all-episodes-list"><li><a href="/episode/1">الحلقة 1</a></li>` +
        `<li><a href="/episode/2">الحلقة 2</a></li></ul>`
    )
    .persist();

  // ---- movie page: no episode links ----
  nock(BASE)
    .get('/anime/movie-1')
    .reply(
      200,
      `<h1 class="anime-details-title">Movie One</h1>` +
        `<div class="anime-thumbnail"><img src="/posters/m1.jpg"></div>` +
        `<p class="anime-story">Movie plot</p>` +
        `<div class="anime-info">فيلم</div>`
    )
    .persist();

  // ---- watch page: server embed + duplicate download link (dedupe check) ----
  nock(BASE)
    .get('/episode/9')
    .reply(
      200,
      `<ul id="episode-servers"><li data-watch="https://filemoon.sx/e/abc123">Filemoon</li></ul>` +
        `<div class="download-list"><table class="table"><tbody>` +
        `<tr><td class="td-link"><a href="https://filemoon.sx/e/abc123">DL</a></td></tr>` +
        `</tbody></table></div>`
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

describe('anime4upScraper (CF provider)', () => {
  it('is flagged requiresCloudflare and registered as Anime4up/ar', () => {
    expect(anime4upScraper.id).toBe('Anime4up');
    expect(anime4upScraper.language).toBe('ar');
    expect(anime4upScraper.requiresCloudflare).toBe(true);
    expect(anime4upScraper.types).toEqual(['Anime', 'Movie']);
  });

  it('getMainPage flattens widget cards with image fallbacks', async () => {
    const main = await anime4upScraper.getMainPage?.(1);
    expect(main).toHaveLength(2);
    expect(main?.[0]).toMatchObject({ name: 'Naruto', provider: 'Anime4up', type: 'Anime' });
    expect(main?.[0]?.url).toBe('https://w1.anime4up.rest/anime/naruto');
    expect(main?.[1]?.poster).toBe('https://w1.anime4up.rest/b.jpg');
  });

  it('search returns anime cards', async () => {
    const results = await anime4upScraper.search('naruto');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ name: 'Naruto', type: 'Anime', provider: 'Anime4up' });
    expect(results[0]?.url).toBe('https://w1.anime4up.rest/anime/naruto');
  });

  it('load resolves a series with year and sidebar episodes', async () => {
    const loaded = await anime4upScraper.load('https://w1.anime4up.rest/anime/naruto');
    expect(loaded.type).toBe('Anime');
    expect(loaded.title).toBe('Naruto');
    expect(loaded.year).toBe(2002);
    expect(loaded.description).toBe('A ninja story');
    expect(loaded.data).toBe('https://w1.anime4up.rest/anime/naruto');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    expect(loaded.episodes?.[0]).toMatchObject({ season: 1 });
    expect(loaded.episodes?.[0]?.data).toBe('https://w1.anime4up.rest/episode/1');
  });

  it('load resolves a movie without episodes', async () => {
    const loaded = await anime4upScraper.load('https://w1.anime4up.rest/anime/movie-1');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('Movie One');
    expect(loaded.episodes ?? []).toHaveLength(0);
  });

  it('loadLinks routes the embed through extractStream and dedupes', async () => {
    const streams = await anime4upScraper.loadLinks('https://w1.anime4up.rest/episode/9');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('Anime4up');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });
});
