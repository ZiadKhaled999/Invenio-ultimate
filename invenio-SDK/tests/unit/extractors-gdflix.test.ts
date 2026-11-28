import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { gdflixExtractor } from '../../src/extractors/gdflix.js';

describe('gdflixExtractor', () => {
  beforeEach(() => {
    nock.cleanAll();
    nock.disableNetConnect();
    nock('https://gdflix.example.com')
      .get('/file/abc')
      .query(true)
      .reply(
        200,
        '<html><head><meta http-equiv="refresh" content="0; url=https://dl.example.com/movie.mkv"></head></html>'
      )
      .persist();
    nock('https://gdflix.example.com').get('/empty').query(true).reply(200, '<html></html>').persist();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  it('matchesUrl accepts gdflix-family domains', () => {
    expect(gdflixExtractor.matchesUrl('https://gdflix.example.com/file/abc')).toBe(true);
    expect(gdflixExtractor.matchesUrl('https://gdlink.example.com/x')).toBe(true);
    expect(gdflixExtractor.matchesUrl('https://gdriveplayer.example.com/x')).toBe(true);
    expect(gdflixExtractor.matchesUrl('https://example.com/x.mp4')).toBe(false);
  });

  it('extract follows the meta-refresh redirect target', async () => {
    const streams = await gdflixExtractor.extract('https://gdflix.example.com/file/abc');
    expect(streams.length).toBeGreaterThan(0);
    expect(streams[0].url).toBe('https://dl.example.com/movie.mkv');
  });

  it('extract throws on a page with no direct link', async () => {
    await expect(gdflixExtractor.extract('https://gdflix.example.com/empty')).rejects.toThrow();
  });
});
