import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { iwtoScraper } from '../../src/providers/Multi/IWTO.js';

const MAIN_HTML = `<html><body><ul class="post-lst">
<li><article><h2>The Office Season 1</h2><a class="lnk-blk" href="/season/the-office-1">x</a><img src="/img/s1.jpg"/></article></li>
<li><article><h2>The Office Movie Night</h2><a class="lnk-blk" href="/movie-night">x</a><img src="/img/m.jpg"/></article></li>
</ul></body></html>`;

const SEARCH_INDEX = [
  {
    name: 'The Office Season 2',
    url: 'https://iwatchtheoffice.cc/season/the-office-2',
    poster: 'https://img/p2.jpg',
  },
  { name: 'Office Bloopers', url: 'https://iwatchtheoffice.cc/bloopers', poster: 'https://img/b.jpg' },
];

const LOAD_SERIES_HTML = `<html><head><meta property="og:image" content="/img/poster.jpg"/></head><body>
<h1>The Office Season 1</h1>
<article class="post-single-video"><div class="description">Dunder Mifflin antics.</div></article>
<ul id="episode_by_temp">
<li><a class="lnk-blk" href="/ep/pilot"></a><h2>1x1 Pilot</h2><img src="/img/e1.jpg"/></li>
<li><a class="lnk-blk" href="/ep/diversity"></a><h2>1x2 Diversity Day</h2><img src="/img/e2.jpg"/></li>
</ul></body></html>`;

const LOAD_MOVIE_HTML = `<html><head><meta property="og:image" content="/img/mposter.jpg"/></head><body>
<h1>Office Bloopers</h1>
<article class="post-single-video"><div class="description">Funny outtakes.</div></article>
</body></html>`;

const LINKS_HTML = `<html><body><aside id="aa-options"><div class="video">
<iframe data-src="https://filemoon.sx/e/abc123"></iframe>
</div></aside></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://iwatchtheoffice.cc').get('/episodes').reply(200, MAIN_HTML).persist();
  nock('https://iwatchtheoffice.cc').get('/season/the-office-1').reply(200, LOAD_SERIES_HTML).persist();
  nock('https://iwatchtheoffice.cc').get('/bloopers').reply(200, LOAD_MOVIE_HTML).persist();
  nock('https://iwatchtheoffice.cc').get('/ep/pilot').reply(200, LINKS_HTML).persist();
  nock('https://raw.githubusercontent.com')
    .get('/Kraptor123/Cs-Karma/refs/heads/master/IWTOSearch')
    .query(true)
    .reply(200, SEARCH_INDEX)
    .persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('iwtoScraper', () => {
  it('has the expected class id, en language and Movie/TvSeries types', () => {
    expect(iwtoScraper.id).toBe('IWTO');
    expect(iwtoScraper.language).toBe('en');
    expect(iwtoScraper.types).toEqual(['Movie', 'TvSeries']);
  });

  it('getMainPage splits Season titles to TvSeries', async () => {
    const results = await iwtoScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].type).toBe('TvSeries');
    expect(results[0].url).toBe('https://iwatchtheoffice.cc/season/the-office-1');
    expect(results[1].type).toBe('Movie');
  });

  it('search filters the static index case-insensitively and sorts', async () => {
    const results = await iwtoScraper.search('office');
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Office Bloopers');
    expect(results[1].type).toBe('TvSeries');
    const none = await iwtoScraper.search('zzz-no-match');
    expect(none).toHaveLength(0);
  });

  it('load parses series episodes with season/episode numbers', async () => {
    const loaded = await iwtoScraper.load('https://iwatchtheoffice.cc/season/the-office-1');
    expect(loaded.title).toBe('The Office Season 1');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1 });
    expect(loaded.episodes![1]).toMatchObject({ season: 1, episode: 2 });
    expect(loaded.description).toContain('Dunder Mifflin');
  });

  it('load parses movie pages with bare-url data', async () => {
    const loaded = await iwtoScraper.load('https://iwatchtheoffice.cc/bloopers');
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toBe('https://iwatchtheoffice.cc/bloopers');
  });

  it('loadLinks resolves aa-options iframes via extractStream', async () => {
    const streams = await iwtoScraper.loadLinks('https://iwatchtheoffice.cc/ep/pilot');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('IWTO');
  });
});
