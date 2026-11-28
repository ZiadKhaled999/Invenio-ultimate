import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { faselhdScraper } from '../../src/providers/Arabic/Faselhd.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://web31312x.faselhdx.bid';

const POST = (href: string, title: string): string =>
  `<div class="postDiv"><a href="${href}"></a><div class="h4">${title}</div><img data-src="/p.jpg"></div>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  // ---- main page (/main): slider + blockList + most-watched ----
  nock(BASE)
    .get('/main/')
    .reply(
      200,
      `<div id="homeSlide"><div class="swiper-slide"><a href="/movie/slider-1"></a>` +
        `<div class="h1"><a>Slider Film</a></div><div class="poster"><img src="/slider.jpg"></div></div></div>` +
        `<section id="blockList"><div class="blockHead"><div class="h3">أفلام</div></div>` +
        POST('/movie/block-1', 'Block Film') +
        `</section>` +
        `<div class="slider"><div class="h4">الأكثر مشاهدة</div><div class="itemviews">` +
        POST('/series/watched-1', 'Watched Series') +
        `</div></div>`
    )
    .persist();

  // ---- search: direct hits only when the query contains s=direct ----
  nock(BASE)
    .get('/')
    .query(true)
    .reply(200, (uri) => {
      if (typeof uri === 'string' && uri.includes('s=direct')) {
        return `<div id="postList">${POST('/movie/direct-1', 'Direct Film')}</div>`;
      }
      return `<div id="postList"></div>`;
    })
    .persist();
  nock(BASE).post('/wp-admin/admin-ajax.php').reply(200, POST('/movie/ajax-1', 'Ajax Film')).persist();

  // ---- movie page (no seasons, no epAll) ----
  nock(BASE)
    .get('/movie/1/')
    .reply(
      200,
      `<div class="singleInfo"><div class="title h1">Film One</div></div>` +
        `<meta itemprop="image" content="/p1.jpg">` +
        `<div class="singleDesc"><p>Plot one</p></div>`
    )
    .persist();

  // ---- series season page (current season onclick == page URL) ----
  nock(BASE)
    .get('/series/1/')
    .reply(
      200,
      `<div class="singleInfo"><div class="title h1">Series One الموسم 1</div></div>` +
        `<div class="seasonDiv" onclick="window.location.href='/series/1'">` +
        `<div class="title">الموسم 1</div></div>` +
        `<div id="epAll"><a href="/ep/1">حلقة 1</a><a href="/ep/2">حلقة 2</a></div>`
    )
    .persist();

  // ---- episode page with a filemoon iframe ----
  nock(BASE)
    .get('/ep/1/')
    .reply(200, `<html><body><iframe src="https://filemoon.sx/e/abc123"></iframe></body></html>`)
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

describe('faselhdScraper (CF provider)', () => {
  it('is flagged requiresCloudflare and registered as FASELHD/ar', () => {
    expect(faselhdScraper.id).toBe('FASELHD');
    expect(faselhdScraper.language).toBe('ar');
    expect(faselhdScraper.requiresCloudflare).toBe(true);
    expect(faselhdScraper.types).toEqual(['Movie', 'TvSeries', 'Anime']);
  });

  it('getMainPage flattens slider + block + most-watched cards', async () => {
    const main = await faselhdScraper.getMainPage?.();
    expect(main).toHaveLength(3);
    expect(main?.[0]).toMatchObject({ name: 'Slider Film', provider: 'FASELHD', type: 'Movie' });
    expect(main?.[0]?.url).toBe('https://web31312x.faselhdx.bid/movie/slider-1');
    expect(main?.[1]?.name).toBe('Block Film');
    expect(main?.[2]?.name).toBe('Watched Series');
  });

  it('search returns direct results', async () => {
    const results = await faselhdScraper.search('direct');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ name: 'Direct Film', provider: 'FASELHD' });
  });

  it('search falls back to admin-ajax when direct results are empty', async () => {
    const results = await faselhdScraper.search('ajaxonly');
    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe('Ajax Film');
  });

  it('load resolves a movie page', async () => {
    const loaded = await faselhdScraper.load('https://web31312x.faselhdx.bid/movie/1');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('Film One');
    expect(loaded.description).toBe('Plot one');
    expect(loaded.poster).toBe('https://web31312x.faselhdx.bid/p1.jpg');
    expect(loaded.data).toBe('https://web31312x.faselhdx.bid/movie/1');
  });

  it('load discovers current-season episodes', async () => {
    const loaded = await faselhdScraper.load('https://web31312x.faselhdx.bid/series/1');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.map((e) => e.season)).toEqual([1, 1]);
    expect(loaded.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    expect(loaded.episodes?.[0]?.data).toContain('/ep/1');
  });

  it('loadLinks routes the iframe embed through extractStream', async () => {
    const streams = await faselhdScraper.loadLinks('https://web31312x.faselhdx.bid/ep/1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('FASELHD');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });
});
