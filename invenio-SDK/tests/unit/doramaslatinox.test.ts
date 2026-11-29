import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { doramasLatinoXScraper } from '../../src/providers/Multi/DoramasLatinoX.js';

const MAIN_HTML = `<html><body>
<article class="item"><div class="poster"><a href="/drama/one"><img src="/img/1.jpg"/></a></div>
<div class="data"><h3><a href="/drama/one">Drama One</a></h3></div></article>
<article class="item tvshows"><div class="poster"><a href="/drama/two"><img data-src="/img/2.jpg"/></a></div>
<div class="data"><h3><a href="/drama/two">Drama Two</a></h3></div></article>
</body></html>`;

const SEARCH_HTML = `<html><body><div class="result-item">
<article><div class="image"><div class="thumbnail"><img src="/img/h.jpg"/></div></div>
<div class="details"><div class="title"><a href="/drama/hit">Hit Drama</a></div></div></article>
</div></body></html>`;

const SERIES_HTML = `<html><head>
<meta property="og:image" content="/img/og.jpg"/>
<meta property="og:description" content="A great drama"/>
</head><body><h1>Drama One</h1><div class="extra"><span>2022</span></div>
<ul class="episodios">
<a href="/ep/1-1"><div class="numerando">1 - 1</div><div class="episodiotitle">Pilot<img src="/img/t1.jpg"/></div></a>
<a href="/ep/1-2"><div class="numerando">1 - 2</div><div class="episodiotitle">Second</div></a>
</ul></body></html>`;

const MOVIE_HTML = `<html><head>
<meta property="og:image" content="/img/m.jpg"/>
<meta property="og:description" content="A film"/>
</head><body><h1>Film One</h1><div class="extra"><span>2020</span></div></body></html>`;

const EPISODE_HTML = `<html><body>
<ul><li class="dooplay_player_option" data-post="7" data-type="tv" data-nume="1"></li>
<li class="dooplay_player_option" data-post="" data-type="tv" data-nume="2"></li>
</ul></body></html>`;

const EMBED_PAGE_HTML = `<html><body><iframe src="https://filemoon.sx/e/abc123"></iframe></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://doramafox.es').get('/movies/').reply(200, MAIN_HTML).persist();
  nock('https://doramafox.es').get('/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://doramafox.es').get('/drama/one').reply(200, SERIES_HTML).persist();
  nock('https://doramafox.es').get('/film/one').reply(200, MOVIE_HTML).persist();
  nock('https://doramafox.es').get('/ep/1-1').reply(200, EPISODE_HTML).persist();
  nock('https://doramafox.es')
    .get('/wp-json/dooplayer/v2/7/tv/1')
    .reply(200, { embed_url: 'https:\\/\\/embed.example\\/play\\/7' })
    .persist();
  nock('https://embed.example').get('/play/7').reply(200, EMBED_PAGE_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('doramasLatinoXScraper', () => {
  it('has the expected class id, mx language and AsianDrama type', () => {
    expect(doramasLatinoXScraper.id).toBe('DoramasLatinoX');
    expect(doramasLatinoXScraper.language).toBe('mx');
    expect(doramasLatinoXScraper.types).toEqual(['AsianDrama']);
  });

  it('getMainPage parses article.item cards', async () => {
    const results = await doramasLatinoXScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Drama One');
    expect(results[0].url).toBe('https://doramafox.es/drama/one');
    expect(results[0].type).toBe('AsianDrama');
    expect(results[1].poster).toBe('https://doramafox.es/img/2.jpg');
  });

  it('search parses result-item cards', async () => {
    const results = await doramasLatinoXScraper.search('hit');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Hit Drama');
    expect(results[0].url).toBe('https://doramafox.es/drama/hit');
  });

  it('load returns TvSeries with S-E episodes when episodios exist', async () => {
    const loaded = await doramasLatinoXScraper.load('https://doramafox.es/drama/one');
    expect(loaded.title).toBe('Drama One');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.year).toBe(2022);
    expect(loaded.description).toBe('A great drama');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1, name: 'Pilot' });
    expect(loaded.episodes![1]).toMatchObject({ season: 1, episode: 2 });
  });

  it('load returns Movie with url data when no episodios', async () => {
    const loaded = await doramasLatinoXScraper.load('https://doramafox.es/film/one');
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toBe('https://doramafox.es/film/one');
  });

  it('loadLinks resolves dooplayer embed via extractStream', async () => {
    const streams = await doramasLatinoXScraper.loadLinks('https://doramafox.es/ep/1-1');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('DoramasLatinoX');
  });
});
