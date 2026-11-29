import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { layarKacaScraper } from '../../src/providers/Multi/LayarKaca.js';

const MAIN_HTML = `<html><head><title>Popular</title></head><body>
<div class="gallery-grid"><article><a href="https://tv12.lk21official.cc/movie/alpha/">
<h3>Alpha Movie</h3><img data-src="https://img.example/a.jpg"/>
</a></article></div></body></html>`;

const SEARCH_JSON = {
  data: [{ slug: 'https://tv12.lk21official.cc/movie/bravo/', title: 'Bravo', poster: 'b.jpg', rating: 8.1 }],
};

const MOVIE_HTML = `<html><head><title>Alpha Movie (2023)</title>
<meta property="og:image" content="https://img.example/poster.jpg"/></head><body>
<div class="movie-info"><h1>Alpha Movie (2023)</h1></div>
<div class="meta-info">A great movie.</div></body></html>`;

const SERIES_HTML = `<html><head><title>Drama Show</title>
<meta property="og:image" content="https://img.example/s.jpg"/></head><body>
<div class="movie-info"><h1>Drama Show (2022)</h1></div>
<div class="meta-info">A series.</div>
<script id="season-data" type="application/json">{"1": [{"slug": "ep-one", "episode_no": 1, "s": 1}, {"slug": "ep-two", "episode_no": 2, "s": 1}]}</script>
</body></html>`;

const PLAYER_LIST_HTML = `<html><head><title>Link Movie</title></head><body>
<ul id="player-list"><li><a href="https://player.example/p1">Server 1</a></li></ul>
</body></html>`;

const PLAYER_PAGE_HTML = `<html><body><iframe src="https://filemoon.sx/e/abc123"></iframe></body></html>`;
const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://tv12.lk21official.cc').get('/populer').reply(200, MAIN_HTML).persist();
  nock('https://gudangvape.com').get('/search.php').query(true).reply(200, SEARCH_JSON).persist();
  nock('https://tv12.lk21official.cc').get('/movie/alpha/').reply(200, MOVIE_HTML).persist();
  nock('https://tv12.lk21official.cc').get('/series/show/').reply(200, SERIES_HTML).persist();
  nock('https://tv12.lk21official.cc').get('/movie/link-movie').reply(200, PLAYER_LIST_HTML).persist();
  nock('https://player.example').get('/p1').reply(200, PLAYER_PAGE_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('layarKacaScraper', () => {
  it('has the expected class id, id language and Movie/TvSeries types', () => {
    expect(layarKacaScraper.id).toBe('LayarKaca');
    expect(layarKacaScraper.language).toBe('id');
    expect(layarKacaScraper.types).toEqual(['Movie', 'TvSeries']);
  });

  it('getMainPage parses gallery-grid cards', async () => {
    const results = await layarKacaScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Alpha Movie');
    expect(results[0].url).toBe('https://tv12.lk21official.cc/movie/alpha/');
  });

  it('search parses gudangvape JSON results', async () => {
    const results = await layarKacaScraper.search('bravo');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Bravo');
    expect(results[0].poster).toBe('https://static-jpg.lk21.party/wp-content/uploads/b.jpg');
  });

  it('load parses a movie page with bare-URL data', async () => {
    const loaded = await layarKacaScraper.load('https://tv12.lk21official.cc/movie/alpha/');
    expect(loaded.title).toBe('Alpha Movie (2023)');
    expect(loaded.year).toBe(2023);
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toBe('https://tv12.lk21official.cc/movie/alpha/');
  });

  it('load parses season-data JSON into episodes', async () => {
    const loaded = await layarKacaScraper.load('https://tv12.lk21official.cc/series/show/');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1 });
    expect(loaded.episodes![1].url).toBe('https://tv6.nontondrama.my/ep-two');
  });

  it('loadLinks resolves player iframes via extractStream', async () => {
    const streams = await layarKacaScraper.loadLinks('https://tv12.lk21official.cc/movie/link-movie');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('LayarKaca');
  });
});
