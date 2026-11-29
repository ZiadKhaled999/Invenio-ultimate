import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { okruScraper } from '../../src/providers/Multi/OKRU.js';

const SHOWCASE_HTML = `<html><body>
<div class="ugrid_i"><div class="video-card">
<a class="video-card_n">Comedy Hit</a>
<a class="video-card_lk" href="/video/111">x</a>
<img class="video-card_img" src="https://img.example/c.jpg"/>
</div></div>
<video-channels-vitrine-slider data-props='{"id":"9","x":"y","href":"https://ok.ru/video/c777","name":"Serial One","imageUrl":"https://img.example/s.jpg"}'></video-channels-vitrine-slider>
</body></html>`;

const SEARCH_HTML = `<html><body><video-search-result data-props='{"videos":{"list":[{"name":"Fallback","movie":{"id":"222","title":"Search Hit","thumbnail":{"small":"https://img.example/s.jpg","big":"https://img.example/b.jpg"}}}],"hasMore":false}}'></video-search-result></body></html>`;

const FILM_HTML = `<html><head>
<meta property="og:title" content="Film Title"/>
<meta property="og:image" content="https://img.example/f.jpg"/>
<meta property="og:video:secure_url" content="https://cdn.example/film.mp4"/>
<title>Fallback Title</title>
</head><body></body></html>`;

const ALBUM_HTML = `<html><head><title>Album Title</title></head><body>
<h3 class="album-info_name">Album Title</h3>
<div class="ugrid_i js-seen-item-movie"><div class="video-card" data-id="333">
<a class="video-card_n">Part One</a><img class="video-card_img" src="https://img.example/a1.jpg"/>
</div></div>
<div class="ugrid_i js-seen-item-movie"><div class="video-card" data-id="334">
<a class="video-card_n">Part Two</a><img class="video-card_img" src="https://img.example/a2.jpg"/>
</div></div>
</body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://ok.ru').get('/video/showcase').reply(200, SHOWCASE_HTML).persist();
  nock('https://ok.ru').post('/video/showcase').query(true).reply(200, SHOWCASE_HTML).persist();
  nock('https://ok.ru').post('/video/search').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://ok.ru').get('/video/999').reply(200, FILM_HTML).persist();
  nock('https://ok.ru').get('/video/c555').reply(200, ALBUM_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('okruScraper', () => {
  it('has the expected class id, ru language and Movie/TvSeries types', () => {
    expect(okruScraper.id).toBe('OKRU');
    expect(okruScraper.language).toBe('ru');
    expect(okruScraper.types).toEqual(['Movie', 'TvSeries']);
  });

  it('getMainPage parses grid cards plus the serial slider branch', async () => {
    const results = await okruScraper.getMainPage!();
    expect(results).toHaveLength(2);
    const serial = results.find((r) => r.type === 'TvSeries');
    expect(serial?.name).toBe('Serial One');
    expect(serial?.url).toBe('https://ok.ru/video/c777');
    const movie = results.find((r) => r.type === 'Movie');
    expect(movie?.url).toBe('https://ok.ru/video/111');
  });

  it('search parses video-search-result data-props JSON', async () => {
    const results = await okruScraper.search('hit');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Search Hit');
    expect(results[0].url).toBe('https://ok.ru/video/222');
    expect(results[0].poster).toBe('https://img.example/b.jpg');
  });

  it('load parses a non-album film via og:video meta', async () => {
    const loaded = await okruScraper.load('https://ok.ru/video/999');
    expect(loaded.title).toBe('Film Title');
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toBe('https://cdn.example/film.mp4');
  });

  it('load parses an album into TvSeries episodes', async () => {
    const loaded = await okruScraper.load('https://ok.ru/video/c555');
    expect(loaded.title).toBe('Album Title');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].season).toBe(1);
  });

  it('loadLinks returns direct m3u8/mp4 streams inline', async () => {
    const streams = await okruScraper.loadLinks('https://cdn.example/film.mp4');
    expect(streams).toHaveLength(1);
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].provider).toBe('OKRU');
  });
});
