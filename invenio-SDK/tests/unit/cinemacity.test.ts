import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { cinemaCityScraper } from '../../src/providers/Multi/CinemaCity.js';

const MAIN_HTML = `<html><body>
<div class="dar-short_item"><a href="https://cinemacity.cc/movies/hero-2024">Hero (2024)</a><img src="/p/hero.jpg"/></div>
<div class="dar-short_item"><a href="https://cinemacity.cc/tv-series/show-one">Show One S01</a><img src="/p/show.jpg"/></div>
</body></html>`;

const SEARCH_HTML = `<html><body>
<div class="dle-fast_item"><a href="https://cinemacity.cc/movies/hero-2024">Hero (2024)</a><img src="/p/hero.jpg"/></div>
</body></html>`;

const playerPayload = `file:'[{"title":"Movie","file":"https://cdn.example/movie-1080.m3u8","subtitle":"[EN]https://cdn.example/en.vtt,[TR]https://cdn.example/tr.vtt"}]'`;
const LOAD_MOVIE_HTML = `<html><body>
<h1>Hero</h1>
<div class="dar-full_poster"><img src="/p/herofull.jpg"/></div>
<div class="ta-full_text1">An action film</div>
<div class="dar-full_meta"><span><a href="/genre/action">Action</a></span></div>
<script>eval(atob("${Buffer.from(playerPayload).toString('base64')}"))</script>
</body></html>`;

const seriesPayload = `file:'[{"title":"Season 1","folder":[{"title":"Episode 1","file":"https://cdn.example/s1e1.m3u8","subtitle":""},{"title":"Episode 2","file":"https://cdn.example/s1e2.mp4","subtitle":""}]}]'`;
const LOAD_SERIES_HTML = `<html><body>
<h1>Show One</h1>
<div class="dar-full_poster"><img src="/p/showfull.jpg"/></div>
<div class="ta-full_text1">A series</div>
<div class="dar-full_meta"><span><a href="/genre/drama">Drama</a></span></div>
<script>eval(atob("${Buffer.from(seriesPayload).toString('base64')}"))</script>
</body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://cinemacity.cc').get('/movies/').reply(200, MAIN_HTML).persist();
  nock('https://cinemacity.cc').get('/tv-series/').reply(200, MAIN_HTML).persist();
  nock('https://cinemacity.cc').get('/xfsearch/genre/animation/').reply(200, MAIN_HTML).persist();
  nock('https://cinemacity.cc').get('/xfsearch/genre/documentary/').reply(200, MAIN_HTML).persist();
  nock('https://cinemacity.cc')
    .post('/engine/ajax/controller.php')
    .query(true)
    .reply(200, SEARCH_HTML)
    .persist();
  nock('https://cinemacity.cc').get('/movies/hero-2024').reply(200, LOAD_MOVIE_HTML).persist();
  nock('https://cinemacity.cc').get('/tv-series/show-one').reply(200, LOAD_SERIES_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('cinemaCityScraper', () => {
  it('has the expected class id, en language and Movie/TvSeries types', () => {
    expect(cinemaCityScraper.id).toBe('CinemaCity');
    expect(cinemaCityScraper.language).toBe('en');
    expect(cinemaCityScraper.types).toContain('Movie');
    expect(cinemaCityScraper.types).toContain('TvSeries');
  });

  it('getMainPage splits movie vs series cards', async () => {
    const results = await cinemaCityScraper.getMainPage!();
    expect(results.length).toBeGreaterThan(0);
    const movie = results.find((r) => r.url.includes('/movies/'));
    const series = results.find((r) => r.url.includes('/tv-series/'));
    expect(movie?.name).toBe('Hero');
    expect(movie?.type).toBe('Movie');
    expect(series?.name).toBe('Show One');
    expect(series?.type).toBe('TvSeries');
  });

  it('search posts the ajax form and parses cards', async () => {
    const results = await cinemaCityScraper.search('hero');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Hero');
    expect(results[0].url).toBe('https://cinemacity.cc/movies/hero-2024');
  });

  it('load decodes the movie player payload into data', async () => {
    const loaded = await cinemaCityScraper.load('https://cinemacity.cc/movies/hero-2024');
    expect(loaded.title).toBe('Hero');
    expect(loaded.description).toBe('An action film');
    expect(loaded.type).toBe('Movie');
    const video = JSON.parse(loaded.data) as { url: string };
    expect(video.url).toBe('https://cdn.example/movie-1080.m3u8');
  });

  it('load decodes season folders into episodes', async () => {
    const loaded = await cinemaCityScraper.load('https://cinemacity.cc/tv-series/show-one');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1, name: 'Episode 1' });
    expect(JSON.parse(loaded.episodes![1].data as string)).toMatchObject({
      url: 'https://cdn.example/s1e2.mp4',
    });
  });

  it('loadLinks returns the direct link with quality and subtitles', async () => {
    const data = JSON.stringify({
      url: 'https://cdn.example/movie-1080.m3u8',
      subtitles: '[EN]https://cdn.example/en.vtt,[TR]https://cdn.example/tr.vtt',
    });
    const streams = await cinemaCityScraper.loadLinks(data);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/movie-1080.m3u8');
    expect(streams[0].quality).toBe('1080p');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].provider).toBe('CinemaCity');
    expect(streams[0].subtitles).toHaveLength(2);
    expect(streams[0].subtitles[0]).toMatchObject({ lang: 'EN', url: 'https://cdn.example/en.vtt' });
  });
});
