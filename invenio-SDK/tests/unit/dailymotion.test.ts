import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { dailymotionScraper } from '../../src/providers/English/Dailymotion.js';

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://api.dailymotion.com')
    .get('/videos')
    .query(true)
    .reply(200, { list: [{ id: 'x1', title: 'T', thumbnail_360_url: 'p' }] })
    .persist();

  nock('https://api.dailymotion.com')
    .get('/video/x1')
    .query(true)
    .reply(200, { id: 'x1', title: 'T', description: 'D', thumbnail_720_url: 'p2' })
    .persist();

  nock('https://www.dailymotion.com')
    .get('/player/metadata/video/x1')
    .reply(200, {
      qualities: {
        '480': { url: 'http://cdn/x480.mp4', type: 'video/mp4' },
        '720': { url: 'http://cdn/x720.m3u8', type: 'application/x-mpegURL' },
        auto: { url: 'http://cdn/auto' },
      },
    })
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('dailymotionScraper', () => {
  it('search returns 1 MediaResult with provider Dailymotion', async () => {
    const results = await dailymotionScraper.search('test query');
    expect(results).toHaveLength(1);
    expect(results[0].provider).toBe('Dailymotion');
    expect(results[0].name).toBe('T');
    expect(results[0].url).toBe('https://www.dailymotion.com/video/x1');
  });

  it('load returns data x1 for a valid video url', async () => {
    const loaded = await dailymotionScraper.load('https://www.dailymotion.com/video/x1');
    expect(loaded.data).toBe('x1');
    expect(loaded.title).toBe('T');
  });

  it('load rejects for a non-dailymotion url', async () => {
    await expect(dailymotionScraper.load('https://example.com/nope')).rejects.toThrow();
  });

  it('loadLinks returns 2 streams sorted 720p first with correct types', async () => {
    const streams = await dailymotionScraper.loadLinks('x1');
    expect(streams).toHaveLength(2);
    expect(streams[0].quality).toBe('720p');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].url).toBe('http://cdn/x720.m3u8');
    expect(streams[1].quality).toBe('480p');
    expect(streams[1].type).toBe('mp4');
    expect(streams[1].url).toBe('http://cdn/x480.mp4');
  });
});
