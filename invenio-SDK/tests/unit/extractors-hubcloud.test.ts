import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { hubcloudExtractor } from '../../src/extractors/hubcloud.js';

describe('hubcloudExtractor', () => {
  beforeEach(() => {
    nock.cleanAll();
    nock.disableNetConnect();
    nock('https://hubcloud.example.com')
      .get('/drive/123')
      .query(true)
      .reply(200, '<html><body><a href="https://hubcloud.example.com/dl/123">Download</a></body></html>')
      .persist();
    nock('https://hubcloud.example.com')
      .get('/dl/123')
      .query(true)
      .reply(302, '', { Location: 'https://cdn.example.com/f.mp4' })
      .persist();
    nock('https://hubcloud.example.com').get('/empty').query(true).reply(200, '<html></html>').persist();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  it('matchesUrl accepts hubcloud-family domains', () => {
    expect(hubcloudExtractor.matchesUrl('https://hubcloud.example.com/drive/123')).toBe(true);
    expect(hubcloudExtractor.matchesUrl('https://hubdrive.example.com/x')).toBe(true);
    expect(hubcloudExtractor.matchesUrl('https://example.com/x.mp4')).toBe(false);
  });

  it('extract follows the download button to the final file', async () => {
    const streams = await hubcloudExtractor.extract('https://hubcloud.example.com/drive/123');
    expect(streams.length).toBeGreaterThan(0);
    expect(streams[0].url).toBe('https://cdn.example.com/f.mp4');
  });

  it('extract throws on a page with no download link', async () => {
    await expect(hubcloudExtractor.extract('https://hubcloud.example.com/empty')).rejects.toThrow();
  });
});
