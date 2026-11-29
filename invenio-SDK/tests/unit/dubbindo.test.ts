import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { dubbindoScraper } from '../../src/providers/Multi/Dubbindo.js';

const MAIN_HTML = `<html><body><div class="container">
<div class="col-md-3"><a href="/watch/1"><h4>Drakor One</h4><img src="/img/1.jpg"/></a></div>
<div class="col-md-3"><a href="/watch/2"><h4>Drakor Two</h4><img src="/img/2.jpg"/></a></div>
</div></body></html>`;

const SEARCH_HTML = `<html><body>
<div class="col-md-12"><a href="/watch/9"><h4>Search Hit</h4><img src="/img/9.jpg"/></a></div>
</body></html>`;

const SEARCH_P2_HTML = `<html><body>
<div class="col-md-12"><a href="/watch/10"><h4>Page Two Hit</h4><img src="/img/10.jpg"/></a></div>
</body></html>`;

const LOAD_HTML = `<html><head><meta property="og:image" content="/img/og.jpg"/></head>
<body><h1>Drakor One</h1><div class="watch-video-description"><p>Love story</p></div>
</body></html>`;

const LINKS_HTML = `<html><body><script>
var a = "https://cdn.example/vid_720p.mp4";
var b = "https://cdn.example/vid_1080p.mp4";
var c = "https://cdn.example/vid_720p.mp4";
</script><script>var d = "https://cdn.example/other.mp4";</script></body></html>`;

const NO_MP4_HTML = `<html><body><script>var x = "nothing here";</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://www.dubbindo.site').get('/videos/latest').query(true).reply(200, MAIN_HTML).persist();
  nock('https://www.dubbindo.site').get('/search').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://www.dubbindo.site').get('/page/2/search').query(true).reply(200, SEARCH_P2_HTML).persist();
  nock('https://www.dubbindo.site').get('/watch/1').reply(200, LOAD_HTML).persist();
  nock('https://www.dubbindo.site').get('/watch/9').reply(200, LINKS_HTML).persist();
  nock('https://www.dubbindo.site').get('/watch/empty').reply(200, NO_MP4_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('dubbindoScraper', () => {
  it('has the expected class id, id language and AsianDrama type', () => {
    expect(dubbindoScraper.id).toBe('Dubbindo');
    expect(dubbindoScraper.language).toBe('id');
    expect(dubbindoScraper.types).toEqual(['AsianDrama']);
  });

  it('getMainPage parses latest cards', async () => {
    const results = await dubbindoScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Drakor One');
    expect(results[0].url).toBe('https://www.dubbindo.site/watch/1');
    expect(results[0].type).toBe('AsianDrama');
  });

  it('search uses /search on page 1 and /page/N/search later', async () => {
    const p1 = await dubbindoScraper.search('hit');
    expect(p1).toHaveLength(1);
    expect(p1[0].name).toBe('Search Hit');
    const p2 = await dubbindoScraper.search('hit', 2);
    expect(p2).toHaveLength(1);
    expect(p2[0].name).toBe('Page Two Hit');
  });

  it('load parses title, poster and plot with url data', async () => {
    const loaded = await dubbindoScraper.load('https://www.dubbindo.site/watch/1');
    expect(loaded.title).toBe('Drakor One');
    expect(loaded.poster).toBe('https://www.dubbindo.site/img/og.jpg');
    expect(loaded.description).toBe('Love story');
    expect(loaded.data).toBe('https://www.dubbindo.site/watch/1');
    expect(loaded.type).toBe('AsianDrama');
  });

  it('loadLinks collects distinct mp4s with parsed quality', async () => {
    const streams = await dubbindoScraper.loadLinks('https://www.dubbindo.site/watch/9');
    expect(streams).toHaveLength(3);
    const byUrl = Object.fromEntries(streams.map((s) => [s.url, s.quality]));
    expect(byUrl['https://cdn.example/vid_720p.mp4']).toBe('720p');
    expect(byUrl['https://cdn.example/vid_1080p.mp4']).toBe('1080p');
    expect(byUrl['https://cdn.example/other.mp4']).toBe('Unknown');
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].headers).toEqual({ Referer: 'https://www.dubbindo.site/' });
    expect(streams[0].provider).toBe('Dubbindo');
  });

  it('loadLinks returns [] when no mp4 found', async () => {
    const streams = await dubbindoScraper.loadLinks('https://www.dubbindo.site/watch/empty');
    expect(streams).toEqual([]);
  });
});
