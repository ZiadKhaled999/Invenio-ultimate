import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { runChainDoctor } from '../../src/debug/doctor.js';
import type { ProviderScraper } from '../../src/types/index.js';

function fakeScraper(
  id: string,
  impl: Partial<Pick<ProviderScraper, 'search' | 'load' | 'loadLinks' | 'enabled'>>,
): ProviderScraper {
  return {
    id,
    name: id,
    language: 'en',
    types: ['Movie'],
    search: async () => [],
    load: async (url: string) => ({ url, title: id, data: `${id}:data`, type: 'Movie' }),
    loadLinks: async () => [],
    ...impl,
  };
}

const STREAM_URL = 'https://cdn.example.com/v.m3u8';

describe('runChainDoctor', () => {
  beforeEach(() => {
    nock.cleanAll();
    nock.disableNetConnect();
    nock('https://cdn.example.com')
      .get('/v.m3u8')
      .query(true)
      .reply(200, '#EXTM3U\n#EXTINF:10,\nseg1.ts\n')
      .persist();
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  it('reports a full chain when all layers succeed', async () => {
    const scrapers = {
      Full: fakeScraper('Full', {
        search: async () => [
          { name: 'M', url: 'https://x.example/m', provider: 'Full', providerName: 'Full', type: 'Movie' },
        ],
        loadLinks: async () => [
          { url: STREAM_URL, quality: '720p', type: 'hls', headers: {}, subtitles: [], provider: 'Full' },
        ],
      }),
    };
    const [r] = await runChainDoctor(scrapers, 'q', 5000);
    expect(r.status).toBe('ok');
    expect(r.detailsOk).toBe(true);
    expect(r.streamsOk).toBe(true);
    expect(r.streamsCount).toBe(1);
    expect(r.probeOk).toBe(true);
    expect(r.probeIsPlaylist).toBe(true);
    expect(r.failureLayer).toBeUndefined();
  });

  it('marks failureLayer search when search returns nothing', async () => {
    const [r] = await runChainDoctor({ Empty: fakeScraper('Empty') }, 'q', 5000);
    expect(r.status).toBe('empty');
    expect(r.failureLayer).toBe('search');
  });

  it('marks failureLayer load when load throws', async () => {
    const scrapers = {
      BadLoad: fakeScraper('BadLoad', {
        search: async () => [
          { name: 'M', url: 'https://x.example/m', provider: 'BadLoad', providerName: 'BadLoad', type: 'Movie' },
        ],
        load: async () => {
          throw new Error('Title not found');
        },
      }),
    };
    const [r] = await runChainDoctor(scrapers, 'q', 5000);
    expect(r.status).toBe('error');
    expect(r.failureLayer).toBe('load');
  });

  it('marks failureLayer streams when loadLinks returns []', async () => {
    const scrapers = {
      NoStreams: fakeScraper('NoStreams', {
        search: async () => [
          { name: 'M', url: 'https://x.example/m', provider: 'NoStreams', providerName: 'NoStreams', type: 'Movie' },
        ],
      }),
    };
    const [r] = await runChainDoctor(scrapers, 'q', 5000);
    expect(r.status).toBe('empty');
    expect(r.failureLayer).toBe('streams');
    expect(r.detailsOk).toBe(true);
  });

  it('skips disabled providers', async () => {
    const scrapers = { Off: fakeScraper('Off', { enabled: false }) };
    const reports = await runChainDoctor(scrapers, 'q', 5000);
    expect(reports).toHaveLength(0);
  });
});
