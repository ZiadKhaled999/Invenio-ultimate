import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { yoTurkishScraper } from '../../src/providers/Multi/YoTurkish.js';

const LIST_HTML = `<html><body>
<div class="item tooltipstered"><a title="Show One" href="/series/show-one"><img src="/img/one.jpg"/></a><span class="imdb">8.5</span></div>
<div class="item tooltipstered"><a title="Show Two" href="/series/show-two"><img src="/img/two.jpg"/></a></div>
</body></html>`;

const LOAD_HTML = `<html><body>
<h1>Show One</h1>
<meta property="og:image" content="/img/poster.jpg"/>
<div class="desc shorting"><p>A Turkish series</p></div>
<span><a href="/year/2020">2020</a></span>
<div id="episodes">
<a class="episod" href="/ep/3">Episode 3</a>
<a class="episod" href="/ep/2">Episode 2</a>
<a class="episod" href="/ep/1">Episode 1</a>
</div>
</body></html>`;

const LINKS_HTML = `<html><body>
<iframe src="https://filemoon.sx/e/abc123"></iframe>
<video><source src="https://cdn.example/stream.m3u8"/></video>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/fm.m3u8"}]};</script></body></html>`;

const SECTIONS = [
  '/series/',
  '/genre/adventure/',
  '/genre/action/',
  '/genre/romance/',
  '/genre/drama/',
  '/genre/comedy/',
  '/genre/crime/',
  '/genre/family/',
  '/genre/history/',
  '/genre/mystery/',
  '/genre/thriller/',
  '/genre/war/',
  '/genre/horror/',
];

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  for (const section of SECTIONS) {
    nock('https://yoturkish.to').get(section).reply(200, LIST_HTML).persist();
  }
  nock('https://yoturkish.to').get('/').query(true).reply(200, LIST_HTML).persist();
  nock('https://yoturkish.to').get('/series/show-one').reply(200, LOAD_HTML).persist();
  nock('https://yoturkish.to').get('/ep/1').reply(200, LINKS_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('yoTurkishScraper', () => {
  it('has the expected class id, en language and TvSeries type', () => {
    expect(yoTurkishScraper.id).toBe('YoTurkish');
    expect(yoTurkishScraper.language).toBe('en');
    expect(yoTurkishScraper.types).toEqual(['TvSeries']);
  });

  it('getMainPage flattens all genre sections', async () => {
    const results = await yoTurkishScraper.getMainPage!();
    expect(results).toHaveLength(SECTIONS.length * 2);
    expect(results[0].name).toBe('Show One');
    expect(results[0].url).toBe('https://yoturkish.to/series/show-one');
    expect(results[0].type).toBe('TvSeries');
  });

  it('search parses tooltipstered cards', async () => {
    const results = await yoTurkishScraper.search('show');
    expect(results).toHaveLength(2);
    expect(results[1].name).toBe('Show Two');
  });

  it('load parses series details with reversed episodes', async () => {
    const loaded = await yoTurkishScraper.load('https://yoturkish.to/series/show-one');
    expect(loaded.title).toBe('Show One');
    expect(loaded.year).toBe(2020);
    expect(loaded.description).toBe('A Turkish series');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(3);
    expect(loaded.episodes![0].episode).toBe(1);
    expect(loaded.episodes![0].season).toBe(1);
    expect(loaded.episodes![0].data).toBe('https://yoturkish.to/ep/1');
  });

  it('loadLinks harvests direct m3u8 plus embed hosts', async () => {
    const streams = await yoTurkishScraper.loadLinks('https://yoturkish.to/ep/1');
    const urls = streams.map((s) => s.url);
    expect(urls).toContain('https://cdn.example/stream.m3u8');
    expect(urls).toContain('https://cdn.example/fm.m3u8');
    for (const s of streams) expect(s.provider).toBe('YoTurkish');
  });
});
