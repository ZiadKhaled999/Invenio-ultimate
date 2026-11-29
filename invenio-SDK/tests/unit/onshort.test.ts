import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { onShortScraper } from '../../src/providers/Multi/OnShort.js';

const MAIN_HTML = `<html><body>
<article class="series-card"><a href="/drama/short-one/"><img src="/img/s1.jpg"/></a><h3>Short One</h3></article>
</body></html>`;

const SEARCH_JSON = {
  results: [
    {
      id: 7,
      title: 'Short Two',
      url: 'https://onshort.net/drama/short-two/',
      cover: '/img/s2.jpg',
      total: 10,
    },
  ],
  count: 1,
};

const LOAD_HTML = `<html><head>
<meta property="og:image" content="https://onshort.net/img/poster.jpg"/>
<meta property="og:description" content="A short drama."/></head><body>
<h1>Short One</h1>
<div id="onshort-player" data-post="99" data-platform="shortmax"></div>
<button class="episode-button" data-episode="1">1</button>
<button class="episode-button" data-episode="2">2</button>
</body></html>`;

const EPISODE_JSON = {
  url: null,
  quality: '720',
  sources: { '720': 'https://cdn.example/v.m3u8' },
  subtitles: [{ url: 'https://cdn.example/en.vtt', lang: 'en', label: 'English' }],
};

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://onshort.net').get('/platform/shortmax/').reply(200, MAIN_HTML).persist();
  nock('https://onshort.net')
    .get('/wp-json/onshort-theme/v1/search')
    .query(true)
    .reply(200, SEARCH_JSON)
    .persist();
  nock('https://onshort.net').get('/drama/short-one/').reply(200, LOAD_HTML).persist();
  nock('https://onshort.net')
    .get('/wp-json/onshort-shortmax/v1/series/99/episode/1')
    .query(true)
    .reply(200, EPISODE_JSON)
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('onShortScraper', () => {
  it('has the expected class id, en language and AsianDrama type', () => {
    expect(onShortScraper.id).toBe('OnShort');
    expect(onShortScraper.language).toBe('en');
    expect(onShortScraper.types).toEqual(['AsianDrama']);
  });

  it('getMainPage parses series cards', async () => {
    const results = await onShortScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Short One');
    expect(results[0].url).toBe('https://onshort.net/drama/short-one/');
  });

  it('search parses JSON results', async () => {
    const results = await onShortScraper.search('short');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Short Two');
    expect(results[0].poster).toBe('https://onshort.net/img/s2.jpg');
  });

  it('load builds episodes from episode buttons', async () => {
    const loaded = await onShortScraper.load('https://onshort.net/drama/short-one/');
    expect(loaded.title).toBe('Short One');
    expect(loaded.description).toBe('A short drama.');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![1].data).toBe('https://onshort.net/drama/short-one/||2');
  });

  it('loadLinks returns direct M3U8 streams with subtitles', async () => {
    const loaded = await onShortScraper.load('https://onshort.net/drama/short-one/');
    const streams = await onShortScraper.loadLinks(loaded.data, 1, 1);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/v.m3u8');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].quality).toBe('720p');
    expect(streams[0].subtitles[0].url).toBe('https://cdn.example/en.vtt');
    expect(streams[0].provider).toBe('OnShort');
  });
});
