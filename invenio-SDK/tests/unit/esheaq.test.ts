import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { esheaqScraper } from '../../src/providers/Multi/Esheaq.js';

const MAIN_HTML = `<html><body><div class="load-post">
<article><a href="/film/one" title="Film One"><img data-image="/img/1.jpg"/></a></article>
<article><a href="/film/two" title="Film Two"><div class="imgBg" style="background:url(/img/2.jpg);"></div></a></article>
</div></body></html>`;

const SEARCH_HTML = `<html><body><div class="load-post">
<article><a href="/film/hit" title="Hit Film"><img data-image="/img/h.jpg"/></a></article>
</div></body></html>`;

const SERIES_HTML = `<html><head><meta property="og:image" content="/img/og.jpg"/></head>
<body><h1>Series One</h1><div class="story"><p>Drama story</p></div>
<div class="extra"><span class="C"><a>2021</a></span></div>
<div id="epiList">
<article><a href="https://3sk.quest/ep/1" title="Ep One"><img data-image="/img/e1.jpg"/></a>
<div class="episodeNum"><span>#</span><span>3</span></div></article>
<article><a href="https://3sk.quest/ep/2" title="Ep Two"><img data-image="/img/e2.jpg"/></a>
<div class="episodeNum"><span>#</span><span>bad</span></div></article>
</div></body></html>`;

const MOVIE_HTML = `<html><head><meta property="og:image" content="/img/m.jpg"/></head>
<body><h1>Movie One</h1><div class="story"><p>Action story</p></div>
<div class="extra"><span class="C"><a>2020</a></span></div></body></html>`;

const WATCH_HTML = `<html><body><div class="secContainer"><ul class="serversList">
<li data-src="https://server.example/v/1"></li>
<li data-src="https://server.example/v/2"></li>
</ul></div></body></html>`;

const VSERVER_HTML = `<html><body><iframe src="https://filemoon.sx/e/abc123"></iframe></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://3sk.quest').get('/e3blk2h43q').reply(200, MAIN_HTML).persist();
  nock('https://3sk.quest').get('/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://3sk.quest').get('/series/one').reply(200, SERIES_HTML).persist();
  nock('https://3sk.quest').get('/movie/one').reply(200, MOVIE_HTML).persist();
  nock('https://3sk.quest').get('/movie/one/see/').reply(200, WATCH_HTML).persist();
  nock('https://server.example').get('/v/1').reply(200, VSERVER_HTML).persist();
  nock('https://server.example').get('/v/2').reply(200, VSERVER_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('esheaqScraper', () => {
  it('has the expected class id, ar language and Movie type', () => {
    expect(esheaqScraper.id).toBe('Esheaq');
    expect(esheaqScraper.language).toBe('ar');
    expect(esheaqScraper.types).toEqual(['Movie']);
  });

  it('getMainPage parses cards with data-image and imgBg-style posters', async () => {
    const results = await esheaqScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Film One');
    expect(results[0].url).toBe('https://3sk.quest/film/one');
    expect(results[0].poster).toBe('https://3sk.quest/img/1.jpg');
    expect(results[1].poster).toBe('https://3sk.quest/img/2.jpg');
  });

  it('search parses cards', async () => {
    const results = await esheaqScraper.search('hit');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Hit Film');
  });

  it('load returns TvSeries with episodes when epiList exists', async () => {
    const loaded = await esheaqScraper.load('https://3sk.quest/series/one');
    expect(loaded.title).toBe('Series One');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.year).toBe(2021);
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 3, name: 'Ep One' });
    expect(loaded.episodes![0].data).toBe('https://3sk.quest/ep/1see/');
    expect(loaded.episodes![1].episode).toBe(2);
  });

  it('load returns Movie with see/ data when no episodes', async () => {
    const loaded = await esheaqScraper.load('https://3sk.quest/movie/one');
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toBe('https://3sk.quest/movie/one/see/');
  });

  it('loadLinks resolves servers via extractStream', async () => {
    const streams = await esheaqScraper.loadLinks('https://3sk.quest/movie/one/see/');
    expect(streams.length).toBeGreaterThanOrEqual(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('Esheaq');
  });
});
