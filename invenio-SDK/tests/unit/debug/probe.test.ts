import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { probeStream } from '../../../src/debug/probe.js';
import type { StreamResult } from '../../../src/types/index.js';

function stream(url: string): StreamResult {
  return {
    url,
    quality: '1080p',
    type: 'hls',
    headers: { Referer: 'https://example.com/' },
    subtitles: [],
    provider: 'TestProvider',
  };
}

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('probeStream', () => {
  it('detects a valid m3u8 playlist and counts segments', async () => {
    nock('https://cdn.example.com')
      .get('/master.m3u8')
      .query(true)
      .reply(200, '#EXTM3U\n#EXTINF:10,\nseg1.ts\n#EXTINF:10,\nseg2.ts\n', {
        'Content-Type': 'application/vnd.apple.mpegurl',
      })
      .persist();

    const probe = await probeStream(stream('https://cdn.example.com/master.m3u8'));
    expect(probe.reachable).toBe(true);
    expect(probe.status).toBe(200);
    expect(probe.isPlaylist).toBe(true);
    expect(probe.segmentCount).toBe(2);
  });

  it('marks non-2xx responses unreachable but still reports status', async () => {
    nock('https://cdn.example.com').get('/gone.m3u8').query(true).reply(404, 'nope').persist();

    const probe = await probeStream(stream('https://cdn.example.com/gone.m3u8'));
    expect(probe.reachable).toBe(false);
    expect(probe.status).toBe(404);
    expect(probe.isPlaylist).toBe(false);
  });

  it('reports a connection error without throwing', async () => {
    nock('https://cdn.example.com').get('/fail.m3u8').query(true).replyWithError('socket hang up').persist();

    const probe = await probeStream(stream('https://cdn.example.com/fail.m3u8'));
    expect(probe.reachable).toBe(false);
    expect(probe.error).toBeDefined();
  });
});
