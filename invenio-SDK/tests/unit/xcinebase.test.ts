import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { xCineBaseScraper } from '../../src/providers/German/XCineBase.js';

const BASE_URL = 'https://xcine.online';

const BROWSE_RESPONSE = {
  movies: [
    {
      _id: '12345',
      title: 'Test Movie',
      original_title: 'Test Movie Original',
      poster_path: '/test.jpg',
      backdrop_path: '/backdrop.jpg',
      year: 2024,
      rating: '8.5',
      genres: 'Action, Drama',
      overview: 'A test movie.',
      tv: 0,
      streams: [{ _id: 's1', stream: 'https://voe.sx/e/abc123', e: null, e_title: null }],
    },
  ],
};

const WATCH_RESPONSE = {
  _id: '12345',
  tv: 0,
  title: 'Test Movie',
  poster_path: '/poster.jpg',
  backdrop_path: '/backdrop.jpg',
  year: 2024,
  rating: '8.5',
  genres: 'Action',
  storyline: 'A great movie.',
  cast: 'Actor One, Actor Two',
  streams: [
    { _id: 's1', stream: 'https://voe.sx/e/abc123' },
    { _id: 's2', stream: 'https://streamtape.com/e/def456' },
  ],
};

const TV_WATCH_RESPONSE = {
  _id: '67890',
  tv: 1,
  title: 'Test Series',
  poster_path: '/series.jpg',
  backdrop_path: null,
  year: 2023,
  rating: '7.0',
  genres: 'Drama',
  storyline: 'A great series.',
  cast: 'Actor A',
  streams: [
    { _id: 's1', stream: 'https://voe.sx/e/ep1', e: 1, e_title: 'Pilot' },
    { _id: 's2', stream: 'https://voe.sx/e/ep2', e: 2, e_title: 'Episode 2' },
  ],
};

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock(BASE_URL)
    .get('/data/browse/')
    .query(true)
    .reply(200, BROWSE_RESPONSE)
    .persist();

  nock(BASE_URL)
    .get('/data/watch/')
    .query(true)
    .reply(200, WATCH_RESPONSE)
    .persist();

  nock(BASE_URL)
    .get('/data/related_movies/')
    .query(true)
    .reply(200, [])
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('xCineBaseScraper', () => {
  it('has correct provider metadata', () => {
    expect(xCineBaseScraper.id).toBe('XCineProvider');
    expect(xCineBaseScraper.name).toBe('XCine');
    expect(xCineBaseScraper.language).toBe('de');
    expect(xCineBaseScraper.types).toContain('Movie');
    expect(xCineBaseScraper.types).toContain('TvSeries');
  });

  it('search returns MediaResult from browse API', async () => {
    const results = await xCineBaseScraper.search('Test Movie');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Test Movie');
    expect(results[0].provider).toBe('XCineProvider');
    expect(results[0].type).toBe('Movie');
    expect(results[0].url).toBe(JSON.stringify({ id: '12345' }));
  });

  it('getMainPage returns MediaResult list', async () => {
    const results = await xCineBaseScraper.getMainPage();
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].provider).toBe('XCineProvider');
  });

  it('load returns LoadResult with correct title and type for movies', async () => {
    const loaded = await xCineBaseScraper.load(JSON.stringify({ id: '12345' }));
    expect(loaded.title).toBe('Test Movie');
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toContain('links');
  });

  it('load returns LoadResult with episodes for TV series', async () => {
    nock.cleanAll();
    nock.disableNetConnect();
    nock(BASE_URL)
      .get('/data/browse/')
      .query(true)
      .reply(200, BROWSE_RESPONSE)
      .persist();
    nock(BASE_URL)
      .get('/data/watch/')
      .query(true)
      .reply(200, TV_WATCH_RESPONSE)
      .persist();

    const loaded = await xCineBaseScraper.load(JSON.stringify({ id: '67890' }));
    expect(loaded.title).toBe('Test Series');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toBeDefined();
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes!.map((e) => e.episode)).toContain(1);
    expect(loaded.episodes!.map((e) => e.episode)).toContain(2);
  });
});
