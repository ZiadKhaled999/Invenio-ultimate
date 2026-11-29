import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { movixScraper } from '../../src/providers/Multi/Movix.js';

const MAIN_PAGE = {
  results: [
    {
      id: 101,
      title: 'Film A',
      poster_path: '/pa.jpg',
      backdrop_path: null,
      vote_average: 7.5,
    },
  ],
  total_pages: 3,
};

const SEARCH_RES = {
  results: [
    { id: 201, title: 'Search Film', media_type: 'movie', poster_path: '/ps.jpg' },
    { id: 202, name: 'Search Show', media_type: 'tv', poster_path: null },
    { id: 203, name: 'Some Actor', media_type: 'person' },
    { id: 204, title: null, name: null, media_type: 'movie' },
  ],
  total_pages: 1,
};

const MOVIE_DETAIL = {
  id: 301,
  title: 'Movie Detail',
  overview: 'A great film',
  poster_path: '/pm.jpg',
  backdrop_path: '/bm.jpg',
  release_date: '2024-05-01',
  imdb_id: 'tt1234567',
  origin_country: ['US'],
  genres: [{ id: 28, name: 'Action' }],
  seasons: null,
};

const TV_DETAIL = {
  id: 401,
  name: 'Show Detail',
  overview: 'A great show',
  poster_path: '/pt.jpg',
  release_date: null,
  first_air_date: '2023-01-10',
  imdb_id: 'tt7654321',
  origin_country: ['JP'],
  genres: [{ id: 16, name: 'Animation' }],
  seasons: [{ season_number: 0 }, { season_number: 1 }],
};

const SEASON_ONE = {
  episodes: [
    { episode_number: 1, name: 'Pilot', overview: 'Begin', still_path: null, air_date: '2023-01-10' },
    { episode_number: 2, name: 'Second', overview: null, still_path: null, air_date: null },
  ],
};

const LINKS_MOVIE = JSON.stringify({
  links: [{ url: 'https://cdn.example/film-1080p.m3u8' }],
});

const OLD_KEY = process.env['TMDB_API_KEY'];
const OLD_MOVIX = process.env['MOVIX_URL'];

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  process.env['TMDB_API_KEY'] = 'test-key';
  process.env['MOVIX_URL'] = 'https://movix.test';

  nock('https://api.themoviedb.org').get('/3/movie/now_playing').query(true).reply(200, MAIN_PAGE).persist();
  nock('https://api.themoviedb.org').get('/3/search/multi').query(true).reply(200, SEARCH_RES).persist();
  nock('https://api.themoviedb.org').get('/3/movie/301').query(true).reply(200, MOVIE_DETAIL).persist();
  nock('https://api.themoviedb.org').get('/3/tv/401').query(true).reply(200, TV_DETAIL).persist();
  nock('https://api.themoviedb.org').get('/3/tv/401/season/1').query(true).reply(200, SEASON_ONE).persist();
  nock('https://api.movix.test').get('/api/links/movie/301').query(true).reply(200, LINKS_MOVIE).persist();
  nock('https://api.movix.test')
    .get(/\/api\/.*/)
    .query(true)
    .reply(200, '{}')
    .persist();
  nock('https://frembed.surf').get(/.*/).query(true).reply(200, '{}').persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
  if (OLD_KEY === undefined) delete process.env['TMDB_API_KEY'];
  else process.env['TMDB_API_KEY'] = OLD_KEY;
  if (OLD_MOVIX === undefined) delete process.env['MOVIX_URL'];
  else process.env['MOVIX_URL'] = OLD_MOVIX;
});

describe('movixScraper', () => {
  it('has the expected class id, fr language and Movie/TvSeries/Anime/Live types', () => {
    expect(movixScraper.id).toBe('Movix');
    expect(movixScraper.language).toBe('fr');
    expect(movixScraper.types).toEqual(['Movie', 'TvSeries', 'Anime', 'Live']);
  });

  it('getMainPage uses the Nouveaux Films fallback section', async () => {
    const results = await movixScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Film A');
    expect(results[0].url).toBe('movie/101');
    expect(results[0].poster).toBe('https://image.tmdb.org/t/p/w500/pa.jpg');
  });

  it('search skips persons and untitled entries', async () => {
    const results = await movixScraper.search('query');
    expect(results.map((r) => r.name).sort()).toEqual(['Search Film', 'Search Show']);
    expect(results.find((r) => r.name === 'Search Show')!.type).toBe('TvSeries');
  });

  it('load parses a movie detail', async () => {
    const loaded = await movixScraper.load('movie/301');
    expect(loaded.title).toBe('Movie Detail');
    expect(loaded.type).toBe('Movie');
    expect(loaded.year).toBe(2024);
    expect(loaded.data).toBe('movie/301');
  });

  it('load detects anime and fetches season episodes', async () => {
    const loaded = await movixScraper.load('tv/401');
    expect(loaded.type).toBe('Anime');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1, name: 'Pilot' });
    expect(loaded.episodes![0].data).toBe('tv/401-1-1');
  });

  it('loadLinks resolves inline m3u8 from the endpoint fan-out', async () => {
    const streams = await movixScraper.loadLinks('movie/301');
    const inline = streams.find((s) => s.url === 'https://cdn.example/film-1080p.m3u8');
    expect(inline).toBeDefined();
    expect(inline!.type).toBe('hls');
    expect(inline!.quality).toBe('1080p');
    for (const s of streams) expect(s.provider).toBe('Movix');
  });
});
