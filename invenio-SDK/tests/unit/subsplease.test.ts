import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { subspleaseScraper } from '../../src/providers/Multi/Subsplease.js';

const LATEST_JSON = JSON.stringify({
  abc123: { page: 'solo-leveling', episode: '12', show: 'Solo Leveling', image_url: '/img/s.jpg' },
});

const SHOW_HTML = `<html><body>
<h1 class="entry-title">Solo Leveling</h1>
<div id="secondary"><img src="/img/p.jpg"/></div>
<div class="series-syn"><p>Hunter story</p></div>
<table id="show-release-table" sid="999"></table>
</body></html>`;

const SHOW_JSON = JSON.stringify({
  episode: {
    e12: { episode: '12', downloads: [{ res: '1080p', magnet: 'magnet:?xt=abc' }] },
    e11: { episode: '11v2', downloads: [{ res: '720p', magnet: 'magnet:?xt=def' }] },
  },
});

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  const isLatest = (q: unknown) => (q as Record<string, string>)['f'] === 'latest';
  const isSearch = (q: unknown) => (q as Record<string, string>)['f'] === 'search';
  const isShow = (q: unknown) => (q as Record<string, string>)['f'] === 'show';
  nock('https://subsplease.org').get('/api/').query(isLatest).reply(200, LATEST_JSON).persist();
  nock('https://subsplease.org').get('/api/').query(isSearch).reply(200, LATEST_JSON).persist();
  nock('https://subsplease.org').get('/api/').query(isShow).reply(200, SHOW_JSON).persist();
  nock('https://subsplease.org').get('/shows/solo-leveling/').reply(200, SHOW_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('subspleaseScraper', () => {
  it('has the expected class id, en language and Anime type', () => {
    expect(subspleaseScraper.id).toBe('Subsplease');
    expect(subspleaseScraper.language).toBe('en');
    expect(subspleaseScraper.types).toEqual(['Anime']);
  });

  it('getMainPage maps the latest schedule', async () => {
    const results = await subspleaseScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Solo Leveling - 12');
    expect(results[0].url).toBe('https://subsplease.org/shows/solo-leveling/');
  });

  it('search maps show entries', async () => {
    const results = await subspleaseScraper.search('solo');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Solo Leveling');
  });

  it('load parses versioned episodes sorted desc', async () => {
    const loaded = await subspleaseScraper.load('https://subsplease.org/shows/solo-leveling/');
    expect(loaded.title).toBe('Solo Leveling');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].episode).toBe(12);
    expect(loaded.episodes![1].episode).toBe(11);
  });

  it('loadLinks skips magnets (no magnet stream type) and returns []', async () => {
    const loaded = await subspleaseScraper.load('https://subsplease.org/shows/solo-leveling/');
    const streams = await subspleaseScraper.loadLinks(loaded.episodes![0].data!);
    expect(streams).toEqual([]);
  });
});
