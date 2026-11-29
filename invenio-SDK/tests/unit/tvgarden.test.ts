import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { tvGardenScraper } from '../../src/providers/Multi/TVGarden.js';

const METADATA = {
  US: { country: 'United States', hasChannels: true, channelCount: 2 },
  DE: { country: 'Germany', hasChannels: true, channelCount: 1 },
  XX: { country: 'Nowhere', hasChannels: false, channelCount: 0 },
};

const US_CHANNELS = [
  {
    nanoid: 'a1',
    name: 'News 24',
    stream_urls: ['https://cdn.example/news24.m3u8'],
    youtube_urls: [],
    country: 'US',
    isGeoBlocked: false,
  },
  {
    nanoid: 'a2',
    name: 'Sports TV',
    stream_urls: [],
    youtube_urls: ['https://www.youtube.com/watch?v=abc123'],
    country: 'US',
    isGeoBlocked: false,
  },
];

const DE_CHANNELS = [
  {
    nanoid: 'b1',
    name: 'Kino Kanal',
    stream_urls: ['https://cdn.example/kino.m3u8'],
    youtube_urls: [],
    country: 'DE',
    isGeoBlocked: false,
  },
];

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://tvgarden.world').get('/api/tv/countries_metadata.json').reply(200, METADATA).persist();
  nock('https://tvgarden.world').get('/api/tv/countries/us.json').reply(200, US_CHANNELS).persist();
  nock('https://tvgarden.world').get('/api/tv/countries/de.json').reply(200, DE_CHANNELS).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('tvGardenScraper', () => {
  it('has the expected class id, en language and Live type', () => {
    expect(tvGardenScraper.id).toBe('TVGarden');
    expect(tvGardenScraper.language).toBe('en');
    expect(tvGardenScraper.types).toEqual(['Live']);
  });

  it('getMainPage flattens country channel lists to Live results', async () => {
    const results = await tvGardenScraper.getMainPage!();
    expect(results).toHaveLength(3);
    expect(results[0].type).toBe('Live');
    expect(results[0].url).toBe('https://cdn.example/news24.m3u8');
    expect(results[0].poster).toBe('https://tvgarden.world/apple-touch-icon.png');
  });

  it('search filters channels by name case-insensitively', async () => {
    const results = await tvGardenScraper.search('kino');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Kino Kanal');
  });

  it('load resolves the channel name for a known stream url', async () => {
    const loaded = await tvGardenScraper.load('https://cdn.example/kino.m3u8');
    expect(loaded.title).toBe('Kino Kanal');
    expect(loaded.type).toBe('Live');
    expect(loaded.data).toBe('https://cdn.example/kino.m3u8');
  });

  it('load falls back to Live TV for unknown urls', async () => {
    const loaded = await tvGardenScraper.load('https://cdn.example/unknown.m3u8');
    expect(loaded.title).toBe('Live TV');
  });

  it('loadLinks returns direct hls streams and skips youtube', async () => {
    const streams = await tvGardenScraper.loadLinks('https://cdn.example/news24.m3u8');
    expect(streams).toHaveLength(1);
    expect(streams[0].type).toBe('hls');
    expect(streams[0].provider).toBe('TVGarden');
    const yt = await tvGardenScraper.loadLinks('https://www.youtube.com/watch?v=abc123');
    expect(yt).toEqual([]);
  });
});
