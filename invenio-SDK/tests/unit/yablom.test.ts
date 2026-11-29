import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { yablomScraper } from '../../src/providers/Multi/Yablom.js';

const CATEGORY_JSON = JSON.stringify({
  films: [
    { title: 'Film One', poster: '/p/one.jpg', link: 'https://yablom.com/film/one' },
    { title: 'Film Two', poster: '/p/two.jpg', link: 'https://yablom.com/film/two' },
  ],
  hasMore: false,
});

const SEARCH_JSON = JSON.stringify({
  films: [{ title: 'Searched Film', poster: '/p/s.jpg', link: 'https://yablom.com/film/s' }],
  hasMore: false,
});

const LOAD_HTML = `<html><body>
<div class="film-detail-title">Some Movie (2021)</div>
<div class="film-detail-header"><img src="/p/poster.jpg"/></div>
<div id="film-synopsis-text">A great story</div>
<a class="film-detail-cat">Drama</a>
</body></html>`;

const LINKS_HTML = `<html><body>
<div class="film-detail-title">Some Movie (2021)</div>
<div class="film-player"><iframe src="https://filemoon.sx/e/abc123"></iframe></div>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://yablom.com').get('/euvcw7/api_category.php').query(true).reply(200, CATEGORY_JSON).persist();
  nock('https://yablom.com').get('/euvcw7/api_search.php').query(true).reply(200, SEARCH_JSON).persist();
  nock('https://yablom.com').get('/film/one').reply(200, LOAD_HTML).persist();
  nock('https://yablom.com').get('/film/play').reply(200, LINKS_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('yablomScraper', () => {
  it('has the expected class id, fr language and Movie type', () => {
    expect(yablomScraper.id).toBe('Yablom');
    expect(yablomScraper.language).toBe('fr');
    expect(yablomScraper.types).toEqual(['Movie']);
  });

  it('getMainPage aggregates category sections', async () => {
    const results = await yablomScraper.getMainPage!();
    expect(results).toHaveLength(8);
    expect(results[0].name).toBe('Film One');
    expect(results[0].url).toBe('https://yablom.com/film/one');
    expect(results[0].poster).toBe('https://yablom.com/p/one.jpg');
    expect(results[0].provider).toBe('Yablom');
  });

  it('search parses api_search films', async () => {
    const results = await yablomScraper.search('film');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Searched Film');
  });

  it('load parses title/year/poster/plot', async () => {
    const loaded = await yablomScraper.load('https://yablom.com/film/one');
    expect(loaded.title).toBe('Some Movie');
    expect(loaded.year).toBe(2021);
    expect(loaded.description).toBe('A great story');
    expect(loaded.poster).toBe('https://yablom.com/p/poster.jpg');
    expect(loaded.data).toBe('https://yablom.com/film/one');
    expect(loaded.type).toBe('Movie');
  });

  it('loadLinks routes the player iframe via extractStream', async () => {
    const streams = await yablomScraper.loadLinks('https://yablom.com/film/play');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('Yablom');
  });
});
