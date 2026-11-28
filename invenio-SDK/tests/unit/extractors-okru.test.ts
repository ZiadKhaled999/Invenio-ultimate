import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { okruExtractor } from '../../src/extractors/okru.js';

const OKRU_OPTIONS = {
  flashVars: {
    metadata: JSON.stringify({
      videos: [{ url: 'https://cdn.example.com/v.m3u8', name: '720p' }],
    }),
  },
};

function fixturePage(): string {
  const escaped = JSON.stringify(OKRU_OPTIONS).replace(/"/g, '&quot;');
  return `<html><body><div data-module="OKVideo" data-options="${escaped}"></div></body></html>`;
}

describe('okruExtractor', () => {
  beforeEach(() => {
    nock.cleanAll();
    nock.disableNetConnect();
    nock('https://ok.ru').get('/videoembed/123').query(true).reply(200, fixturePage()).persist();
    nock('https://ok.ru').get('/empty').query(true).reply(200, '<html></html>').persist();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  it('matchesUrl accepts ok.ru and odnoklassniki.ru', () => {
    expect(okruExtractor.matchesUrl('https://ok.ru/videoembed/123')).toBe(true);
    expect(okruExtractor.matchesUrl('https://www.odnoklassniki.ru/video/456')).toBe(true);
    expect(okruExtractor.matchesUrl('https://example.com/x.mp4')).toBe(false);
  });

  it('extract returns streams from the metadata blob', async () => {
    const streams = await okruExtractor.extract('https://ok.ru/videoembed/123');
    expect(streams.length).toBeGreaterThan(0);
    expect(streams[0].url).toBe('https://cdn.example.com/v.m3u8');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].quality).toBe('720p');
  });

  it('extract throws on a page with no streams', async () => {
    await expect(okruExtractor.extract('https://ok.ru/empty')).rejects.toThrow();
  });
});
