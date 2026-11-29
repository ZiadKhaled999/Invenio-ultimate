import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { streamedScraper } from '../../src/providers/Multi/Streamed.js';

const MATCHES = [
  {
    id: 'm1',
    title: 'Arsenal vs Chelsea',
    category: 'football',
    date: 1893456000000,
    popular: true,
    sources: [
      { id: 'b1', source: 'alpha' },
      { id: 'b2', source: 'beta' },
    ],
    poster: '/api/images/badge/xyz.webp',
  },
  {
    id: 'm2',
    title: 'Lakers vs Celtics',
    category: 'basketball',
    date: 1893456000,
    popular: false,
    sources: [{ id: 'b3', source: 'alpha' }],
    poster: 'https://cdn.example/badge.png',
  },
  {
    id: 'm3',
    title: 'No Source Match',
    category: 'tennis',
    date: null,
    popular: false,
    sources: [],
    poster: null,
  },
];

const STREAMS_ALPHA_B1 = [
  {
    id: 'b1',
    streamNo: 1,
    language: 'English',
    embedUrl: 'https://cdn.example/live-b1.m3u8',
    source: 'alpha',
    hd: true,
    viewers: '120',
  },
  {
    id: 'b1',
    streamNo: 2,
    language: 'Spanish',
    embedUrl: 'https://filemoon.sx/e/xyz789',
    source: 'alpha',
    hd: false,
    viewers: 5,
  },
];

const STREAMS_BETA_B2: unknown[] = [];

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/embed.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://streamed.pk')
    .get('/api/matches/live/popular')
    .query(true)
    .reply(200, JSON.stringify(MATCHES))
    .persist();
  nock('https://streamed.pk')
    .get('/api/matches/all')
    .query(true)
    .reply(200, JSON.stringify(MATCHES))
    .persist();
  nock('https://streamed.pk')
    .get('/api/stream/alpha/b1')
    .query(true)
    .reply(200, JSON.stringify(STREAMS_ALPHA_B1))
    .persist();
  nock('https://streamed.pk')
    .get('/api/stream/beta/b2')
    .query(true)
    .reply(200, JSON.stringify(STREAMS_BETA_B2))
    .persist();
  nock('https://filemoon.sx').get('/e/xyz789').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('streamedScraper', () => {
  it('has the expected class id, en language and Live type', () => {
    expect(streamedScraper.id).toBe('Streamed');
    expect(streamedScraper.language).toBe('en');
    expect(streamedScraper.types).toEqual(['Live']);
  });

  it('getMainPage drops matches without sources', async () => {
    const results = await streamedScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Arsenal vs Chelsea');
    expect(results[0].url).toBe('https://streamed.pk/watch/b1');
    expect(results[0].poster).toBe('https://streamed.pk/api/images/badge/xyz.webp');
    expect(results[1].poster).toBe('https://streamed.pk/api/images/badge/m2.webp');
  });

  it('search filters by normalized query and ranks startsWith first', async () => {
    const results = await streamedScraper.search('arsenal');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Arsenal vs Chelsea');
    const bySource = await streamedScraper.search('b3');
    expect(bySource.map((r) => r.name)).toContain('Lakers vs Celtics');
  });

  it('load resolves a match by source id with countdown description', async () => {
    const loaded = await streamedScraper.load('https://streamed.pk/watch/b1');
    expect(loaded.title).toBe('Arsenal vs Chelsea');
    expect(loaded.type).toBe('Live');
    expect(loaded.data).toBe('https://streamed.pk/watch/b1');
    expect(loaded.description).toContain('Maça kalan süre:');
    expect(loaded.description).toContain('Mevcut kaynak sayısı: 2');
  });

  it('loadLinks resolves inline m3u8 and embed fallback via extractStream', async () => {
    const streams = await streamedScraper.loadLinks('https://streamed.pk/watch/b1');
    const urls = streams.map((s) => s.url);
    expect(urls).toContain('https://cdn.example/live-b1.m3u8');
    expect(urls).toContain('https://cdn.example/embed.m3u8');
    for (const s of streams) expect(s.provider).toBe('Streamed');
    const inline = streams.find((s) => s.url === 'https://cdn.example/live-b1.m3u8')!;
    expect(inline.type).toBe('hls');
  });
});
