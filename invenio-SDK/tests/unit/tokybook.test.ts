import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { tokybookScraper } from '../../src/providers/Multi/Tokybook.js';

const MAIN_BODY = {
  content: [
    { title: 'Dune', dynamicSlugId: 'dune-slug', coverImage: 'https://img.example/dune.jpg' },
    { title: 'It', dynamicSlugId: 'it-slug', coverImage: 'https://img.example/it.jpg' },
  ],
};

const INSTANT_BODY = {
  content: [
    { title: 'Dune Messiah', dynamicSlugId: 'dune-messiah', coverImage: 'https://img.example/dm.jpg' },
  ],
};

const POST_DETAILS = {
  audioBookId: 'books/dune-id',
  postDetailToken: 'tok-1',
  title: 'Dune',
  coverImage: 'https://img.example/dune.jpg',
  description: '<p>Desert saga.</p>',
};

const PLAYLIST = {
  streamToken: 'st-9',
  tracks: [
    { src: 'https://cdn.example/dune-p1.mp3', trackTitle: 'Chapter 1' },
    { src: 'https://cdn.example/dune-p2.mp3', trackTitle: '' },
  ],
};

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://tokybook.com').post('/api/v1/search/audiobooks').reply(200, MAIN_BODY).persist();
  nock('https://tokybook.com').post('/api/v1/search/instant').reply(200, INSTANT_BODY).persist();
  nock('https://tokybook.com').post('/api/v1/search/post-details').reply(200, POST_DETAILS).persist();
  nock('https://tokybook.com').post('/api/v1/playlist').reply(200, PLAYLIST).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('tokybookScraper', () => {
  it('has the expected class id, en language and Others type', () => {
    expect(tokybookScraper.id).toBe('Tokybook');
    expect(tokybookScraper.language).toBe('en');
    expect(tokybookScraper.types).toEqual(['Others']);
  });

  it('getMainPage maps content items to post urls', async () => {
    const results = await tokybookScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].url).toBe('https://tokybook.com/post/dune-slug');
    expect(results[0].type).toBe('Others');
  });

  it('search posts the instant endpoint', async () => {
    const results = await tokybookScraper.search('dune');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Dune Messiah');
  });

  it('load chains post-details + playlist into track episodes', async () => {
    const loaded = await tokybookScraper.load('https://tokybook.com/post/dune-slug');
    expect(loaded.title).toBe('Dune');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.description).toBe('Desert saga.');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1, name: 'Chapter 1' });
    expect(loaded.episodes![0].data).toBe('dune-id|st-9|https://cdn.example/dune-p1.mp3');
    expect(loaded.episodes![1].name).toBe('Part 2');
  });

  it('loadLinks returns direct mp3 streams from pipe data', async () => {
    const streams = await tokybookScraper.loadLinks('dune-id|st-9|https://cdn.example/dune-p1.mp3');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/dune-p1.mp3');
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].provider).toBe('Tokybook');
  });
});
