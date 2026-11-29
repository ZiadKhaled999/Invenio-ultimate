import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { kissKHScraper } from '../../src/providers/Multi/KissKH.js';

const LIST_JSON = JSON.stringify({
  data: [
    { id: 11, title: 'Moonlight', thumbnail: 'https://img.example/m.jpg', label: 'SUB', episodesCount: 16 },
    { id: 12, title: 'Raw Show', thumbnail: 'https://img.example/r.jpg', label: 'RAW', episodesCount: 4 },
  ],
});

const SEARCH_JSON = JSON.stringify([
  { id: 11, title: 'Moonlight', thumbnail: 'https://img.example/m.jpg', label: 'SUB', episodesCount: 16 },
]);

const DRAMA_JSON = {
  id: 11,
  title: 'Moonlight',
  description: 'A drama',
  releaseDate: '2023-05-01',
  status: 'Completed',
  type: 'TVSeries',
  country: 'South Korea',
  thumbnail: 'https://img.example/m.jpg',
  episodes: [
    { id: 101, number: 1, sub: 1 },
    { id: 102, number: 2, sub: 1 },
  ],
};

const SOURCES_JSON = { Video: 'https://cdn.example/moon.m3u8', ThirdParty: null };
const SUBS_JSON = JSON.stringify([{ src: 'https://sub.example/moon.en.vtt', label: 'English' }]);

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://kisskh.id').get('/api/DramaList/List').query(true).reply(200, LIST_JSON).persist();
  nock('https://kisskh.id').get('/api/DramaList/Search').query(true).reply(200, SEARCH_JSON).persist();
  nock('https://kisskh.id').get('/api/DramaList/Drama/11').query(true).reply(200, DRAMA_JSON).persist();
  nock('https://script.google.com')
    .get(/macros.*exec/)
    .query(true)
    .reply(200, JSON.stringify({ key: 'kkey123' }))
    .persist();
  nock('https://kisskh.id')
    .get('/api/DramaList/Episode/101.png')
    .query(true)
    .reply(200, SOURCES_JSON)
    .persist();
  nock('https://kisskh.id').get('/api/Sub/101').query(true).reply(200, SUBS_JSON).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('kissKHScraper', () => {
  it('has the expected class id, en language and three types', () => {
    expect(kissKHScraper.id).toBe('KissKH');
    expect(kissKHScraper.language).toBe('en');
    expect(kissKHScraper.types).toEqual(['Movie', 'TvSeries', 'AsianDrama']);
  });

  it('getMainPage parses list and skips RAW entries', async () => {
    const results = await kissKHScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Moonlight');
    expect(results[0].url).toBe('https://kisskh.id/Moonlight/11');
  });

  it('search parses results', async () => {
    const results = await kissKHScraper.search('moon');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Moonlight');
  });

  it('load builds reversed series episodes with payload data', async () => {
    const loaded = await kissKHScraper.load('https://kisskh.id/Moonlight/11');
    expect(loaded.title).toBe('Moonlight');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.year).toBe(2023);
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].episode).toBe(2);
    const payload = JSON.parse(loaded.episodes![0].data as string) as { epsId: number };
    expect(payload.epsId).toBe(102);
  });

  it('loadLinks resolves m3u8 directly with subtitles attached', async () => {
    const loaded = await kissKHScraper.load('https://kisskh.id/Moonlight/11');
    const ep1 = loaded.episodes!.find((e) => e.episode === 1);
    const streams = await kissKHScraper.loadLinks(ep1!.data as string, 1, 1);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/moon.m3u8');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].provider).toBe('KissKH');
    expect(streams[0].subtitles).toHaveLength(1);
    expect(streams[0].subtitles[0].url).toBe('https://sub.example/moon.en.vtt');
  });
});
