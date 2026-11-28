import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { cimaLightScraper } from '../../src/providers/Arabic/Cimalight.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://r.cimalight.co';

const CARD = (href: string, title: string, poster: string): string =>
  `<li><a href="${href}" title="${title}"><img src="${poster}"></a>` +
  `<h3><a href="${href}">${title}</a></h3></li>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  // ---- main16: featured + one section + sidebar fallback ----
  nock(BASE)
    .get('/main16')
    .reply(
      200,
      `<ul id="pm-carousel_featured">${CARD('/movie/feat', 'فيلم مميز', '/f.jpg')}</ul>` +
        `<div class="section"><div class="pm-section-head"><h2><a>أفلام عربي</a></h2></div>` +
        `<ul class="pm-ul-carousel">${CARD('/movie/1', 'فيلم واحد', '/p1.jpg')}</ul></div>` +
        `<div class="block-series">${CARD('/series/1', 'مسلسل جانبي', '/s.jpg')}</div>`
    )
    .persist();

  // ---- search ----
  nock(BASE)
    .get('/search.php')
    .query(true)
    .reply(200, `<ul id="pm-grid">${CARD('/movie/2', 'فيلم اثنان', '/p2.jpg')}</ul>`)
    .persist();

  // ---- movie page ----
  nock(BASE)
    .get('/movie/1')
    .reply(
      200,
      `<h1 itemprop="name">فيلم تجريبي</h1>` +
        `<div class="video-bibplayer-poster" style="background:url(/mp.jpg)"></div>` +
        `<div itemprop="description"><p>Movie plot</p></div>`
    )
    .persist();

  // ---- series page: one season, two episodes ----
  nock(BASE)
    .get('/series/1')
    .reply(
      200,
      `<h1 itemprop="name">مسلسل تجريبي</h1>` +
        `<div class="video-bibplayer-poster" style="background-image:url('/sp.jpg')"></div>` +
        `<div itemprop="description"><p>Series plot</p></div>` +
        `<div class="SeasonsBox"></div>` +
        `<button onclick="openTab('season1')">الموسم 1</button>` +
        `<div class="SeasonsEpisodesMain"><div class="tabcontent" id="season1">` +
        `<ul><li><a href="/episode/1">الحلقة 1</a></li>` +
        `<li><a href="/episode/2">الحلقة 2</a></li></ul></div></div>`
    )
    .persist();

  // ---- loadLinks: detail -> a.xtgo intermediate -> filemoon embed ----
  nock(BASE)
    .get('/watch/1')
    .reply(200, '<html><body><a class="xtgo" href="/inter/1">watch</a></body></html>')
    .persist();
  nock(BASE)
    .get('/inter/1')
    .reply(200, `<div class="embeding"><ul><li data-embed="https://filemoon.sx/e/abc123"></li></ul></div>`)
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

describe('cimaLightScraper', () => {
  it('is flagged requiresCloudflare and registered as CimaLightProvider/ar', () => {
    expect(cimaLightScraper.id).toBe('CimaLightProvider');
    expect(cimaLightScraper.language).toBe('ar');
    expect(cimaLightScraper.requiresCloudflare).toBe(true);
    expect(cimaLightScraper.types).toEqual(['Movie', 'TvSeries']);
  });

  it('getMainPage flattens featured + sections + sidebar', async () => {
    const main = await cimaLightScraper.getMainPage?.(1);
    expect(main).toHaveLength(3);
    expect(main?.[0]).toMatchObject({ name: 'فيلم مميز', provider: 'CimaLightProvider' });
    expect(main?.[0]?.url).toBe('https://r.cimalight.co/movie/feat');
    expect(main?.find((r) => r.url.endsWith('/series/1'))?.type).toBe('TvSeries');
  });

  it('search returns ul#pm-grid cards', async () => {
    const results = await cimaLightScraper.search('اثنان');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ name: 'فيلم اثنان', provider: 'CimaLightProvider' });
  });

  it('load resolves a movie page', async () => {
    const loaded = await cimaLightScraper.load('https://r.cimalight.co/movie/1');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('فيلم تجريبي');
    expect(loaded.description).toBe('Movie plot');
    expect(loaded.poster).toBe('https://r.cimalight.co/mp.jpg');
    expect(loaded.data).toBe('https://r.cimalight.co/movie/1');
  });

  it('load resolves a series with reversed season episodes', async () => {
    const loaded = await cimaLightScraper.load('https://r.cimalight.co/series/1');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.map((e) => e.episode)).toEqual([2, 1]);
    expect(loaded.episodes?.[0]).toMatchObject({ season: 1, url: 'https://r.cimalight.co/episode/2' });
    expect(loaded.episodes?.[0]?.data).toBe('https://r.cimalight.co/episode/2');
  });

  it('loadLinks follows a.xtgo and routes the embed through extractStream', async () => {
    const streams = await cimaLightScraper.loadLinks('https://r.cimalight.co/watch/1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('CimaLightProvider');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });
});
