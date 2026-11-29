import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { sokujaScraper } from '../../src/providers/Multi/Sokuja.js';

const MAIN_HTML = `<html><body><div class="grid">
<a class="group" href="https://x6.sokuja.uk/anime/naruto/"><h3>Naruto</h3><img src="/img/n.jpg"/></a>
</div></body></html>`;

const SEARCH_HTML = `<html><body><div class="grid">
<a class="group" href="https://x6.sokuja.uk/anime/bleach/"><h3>Bleach</h3><img src="/img/b.jpg"/></a>
</div></body></html>`;

const MOVIE_HTML = `<html><head>
<script type="application/ld+json">{"@type":"Movie","image":"https://x6.sokuja.uk/img/m.jpg"}</script>
</head><body><h1>Anime Film Subtitle Indonesia</h1>
<div class="prose"><p>A film.</p></div>
<dl><dt>Tipe</dt><dd>Movie</dd></dl>
<div class="space-y-1"><a href="/watch/film-1/">Watch</a></div>
</body></html>`;

const SERIES_HTML = `<html><head>
<script type="application/ld+json">{"@type":"TVSeries","image":"https://x6.sokuja.uk/img/s.jpg"}</script>
</head><body><h1>Long Anime Subtitle Indonesia</h1>
<div class="prose"><p>A series.</p></div>
<dl><dt>Tahun</dt><dd>2021</dd><dt>Tipe</dt><dd>TV</dd></dl>
<script>var data = {"episodes":[{"slug":"long-anime-episode-2","episodeNumber":2,"createdAt":"2021-02-01T00:00:00"},{"slug":"long-anime-episode-1","episodeNumber":1,"createdAt":"2021-01-01T00:00:00"}],"episodesTotal":2};</script>
</body></html>`;

const EPISODE_PAGE = `<html><body><script>var episodeId = 98765;</script></body></html>`;
const MIRRORS_JSON = {
  mirrors: [{ serverName: 'ServerA', embedUrl: 'https://cdn.example/ep1.m3u8', quality: 'HD' }],
};

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://x6.sokuja.uk').get('/anime/').query(true).reply(200, MAIN_HTML).persist();
  nock('https://x6.sokuja.uk').get('/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://x6.sokuja.uk').get('/anime/film/').reply(200, MOVIE_HTML).persist();
  nock('https://x6.sokuja.uk').get('/anime/series/').reply(200, SERIES_HTML).persist();
  nock('https://x6.sokuja.uk').get('/long-anime-episode-1/').reply(200, EPISODE_PAGE).persist();
  nock('https://x6.sokuja.uk').get('/api/video-mirrors/').query(true).reply(200, MIRRORS_JSON).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('sokujaScraper', () => {
  it('has the expected class id, id language and Anime type', () => {
    expect(sokujaScraper.id).toBe('Sokuja');
    expect(sokujaScraper.language).toBe('id');
    expect(sokujaScraper.types).toEqual(['Anime']);
  });

  it('getMainPage parses grid cards', async () => {
    const results = await sokujaScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Naruto');
  });

  it('search parses grid cards', async () => {
    const results = await sokujaScraper.search('bleach');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Bleach');
  });

  it('load strips the Subtitle Indonesia suffix for movies', async () => {
    const loaded = await sokujaScraper.load('https://x6.sokuja.uk/anime/film/');
    expect(loaded.title).toBe('Anime Film');
    expect(loaded.type).toBe('Anime');
    expect(loaded.data).toBe('https://x6.sokuja.uk/watch/film-1/');
  });

  it('load parses and reverses embedded episodes JSON', async () => {
    const loaded = await sokujaScraper.load('https://x6.sokuja.uk/anime/series/');
    expect(loaded.year).toBe(2021);
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].episode).toBe(1);
    expect(loaded.episodes![0].season).toBe(1);
  });

  it('loadLinks returns mirror embed URLs as direct streams', async () => {
    const loaded = await sokujaScraper.load('https://x6.sokuja.uk/anime/series/');
    const streams = await sokujaScraper.loadLinks(loaded.data, 1, 1);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/ep1.m3u8');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].provider).toBe('Sokuja');
  });
});
