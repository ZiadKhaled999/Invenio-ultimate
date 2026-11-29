import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { jpFilmsScraper } from '../../src/providers/Multi/JPFilms.js';

const MAIN = 'https://kodasusaka.com';

const MAIN_HTML = `<html><body>
<article class="group"><a href="/movies/spirited-away"><img src="/img/sa.jpg"/></a><h3>Spirited Away</h3></article>
</body></html>`;

const MOVIE_HTML = `<html><body>
<h1 class="cls-info-title">Spirited Away</h1>
<div class="cls-poster-lg"><img src="/img/sa.jpg"/></div>
<div class="cls-prose">A girl enters a spirit world.</div>
<a class="cls-badge" href="/year/2001">2001</a>
<nav class="cls-crumb"><a href="/movies">Movies</a></nav>
<a class="cls-btn-watch" href="/watch/spirited-away">Watch</a>
</body></html>`;

const SERIES_HTML = `<html><body>
<h1 class="cls-info-title">One Piece</h1>
<div class="cls-poster-lg"><img src="/img/op.jpg"/></div>
<div class="cls-prose">Pirates.</div>
<a class="cls-badge" href="/year/1999">1999</a>
<nav class="cls-crumb"><a href="/tv-series">TV</a><a href="/tv-series/one-piece">OP</a></nav>
<span class="cls-badge cls-badge-ep">2 Episodes</span>
<a class="cls-btn-watch" href="/watch/one-piece">Watch</a>
</body></html>`;

const NEXT_HTML = `<html><body><script>self.__next_f.push([1,"{\\\"id\\\":9,\\\"name\\\":\\\"EP\\\",\\\"slug\\\":\\\"ep\\\",\\\"lang\\\":\\\"en\\\",\\\"season\\\":1,\\\"number\\\":1,\\\"sources_url\\\":\\\"https://api.example.com/sources/9\\\"}"])</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock(MAIN).get('/movies').reply(200, MAIN_HTML).persist();
  nock(MAIN).get('/search').query(true).reply(200, MAIN_HTML).persist();
  nock(MAIN).get('/movies/spirited-away').reply(200, MOVIE_HTML).persist();
  nock(MAIN).get('/tv-series/one-piece').reply(200, SERIES_HTML).persist();
  nock(MAIN).get('/watch/spirited-away').reply(200, NEXT_HTML).persist();
  nock('https://api.example.com')
    .get('/sources/9')
    .reply(200, '{"file":"https://cdn.example.com\\/videos\\/abc\\/"}')
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('jpFilmsScraper', () => {
  it('has the expected class id, en language and movie+series types', () => {
    expect(jpFilmsScraper.id).toBe('JPFilms');
    expect(jpFilmsScraper.language).toBe('en');
    expect(jpFilmsScraper.types).toEqual(['Movie', 'TvSeries']);
  });

  it('getMainPage parses article.group cards', async () => {
    const results = await jpFilmsScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Spirited Away');
    expect(results[0].url).toBe(`${MAIN}/movies/spirited-away`);
  });

  it('search parses article.group cards', async () => {
    const results = await jpFilmsScraper.search('spirited');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Spirited Away');
  });

  it('load parses a movie with watchUrl data', async () => {
    const loaded = await jpFilmsScraper.load(`${MAIN}/movies/spirited-away`);
    expect(loaded.title).toBe('Spirited Away');
    expect(loaded.type).toBe('Movie');
    expect(loaded.year).toBe(2001);
    expect(loaded.data).toBe(`${MAIN}/watch/spirited-away`);
  });

  it('load parses a series into numbered episodes', async () => {
    const loaded = await jpFilmsScraper.load(`${MAIN}/tv-series/one-piece`);
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].season).toBe(1);
    expect(loaded.episodes![1].data).toBe(`${MAIN}/watch/one-piece?ep=2`);
  });

  it('loadLinks resolves sources_url to a direct m3u8 link', async () => {
    const streams = await jpFilmsScraper.loadLinks(`${MAIN}/watch/spirited-away`);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example.com/videos/abc/index.json');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].provider).toBe('JPFilms');
  });
});
