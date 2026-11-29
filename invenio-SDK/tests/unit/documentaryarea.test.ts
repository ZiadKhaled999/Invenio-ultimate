import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { documentaryAreaScraper } from '../../src/providers/Multi/DocumentaryArea.js';

const MAIN_HTML = `<html><body><div class="col-md-8">
<article><h2><a href="/doc/oceans">Oceans</a></h2><img data-src="/img/o.jpg"/></article>
<article><h2><a href="/doc/space">Space</a></h2><img src="/img/s.jpg"/></article>
</div></body></html>`;

const EMPTY_HTML = `<html><body><div class="col-md-8"></div></body></html>`;

const SEARCH_HTML = `<html><body><div class="col-md-8">
<article><h2><a href="/doc/oceans-deep">Oceans Deep</a></h2><img data-src="/img/od.jpg"/></article>
</div></body></html>`;

const LOAD_HTML = `<html><head><meta property="og:image" content="/img/og.jpg"/></head>
<body><h1>Oceans</h1><div class="comments"><p>Deep sea story</p></div>
<div id="imagen"><img data-src="/img/big.jpg"/></div>
<div class="s-author"><p>By Author 2019</p></div></body></html>`;

const LINKS_HTML = `<html><body><script>var player = {sources: [
{file: "https://www.documentaryarea.com/videoHD.php?id=42", label: "HD"},
{file: "https://cdn.example/subs/en.srt", label: "English"}
]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://www.documentaryarea.com').get('/').reply(200, MAIN_HTML).persist();
  nock('https://www.documentaryarea.com').get('/').query(true).reply(200, EMPTY_HTML).persist();
  nock('https://www.documentaryarea.com')
    .get(/\/results\/search=.*/)
    .query(true)
    .reply(200, SEARCH_HTML)
    .persist();
  nock('https://www.documentaryarea.com')
    .get('/doc/oceans')
    .reply(200, LOAD_HTML, { 'Set-Cookie': ['PHPSESSID=sess123; path=/'] })
    .persist();
  nock('https://www.documentaryarea.com').get('/doc/oceans-deep').reply(200, LINKS_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('documentaryAreaScraper', () => {
  it('has the expected class id, en language and Documentary type', () => {
    expect(documentaryAreaScraper.id).toBe('DocumentaryArea');
    expect(documentaryAreaScraper.language).toBe('en');
    expect(documentaryAreaScraper.types).toEqual(['Documentary']);
  });

  it('getMainPage fetches two pages and dedupes by url', async () => {
    const results = await documentaryAreaScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Oceans');
    expect(results[0].url).toBe('https://www.documentaryarea.com/doc/oceans');
    expect(results[0].poster).toBe('https://www.documentaryarea.com/img/o.jpg');
    expect(results[0].type).toBe('Documentary');
  });

  it('search parses article cards', async () => {
    const results = await documentaryAreaScraper.search('oceans');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Oceans Deep');
    expect(results[0].url).toBe('https://www.documentaryarea.com/doc/oceans-deep');
  });

  it('load captures title, poster, plot, year and PHPSESSID cookie data', async () => {
    const loaded = await documentaryAreaScraper.load('https://www.documentaryarea.com/doc/oceans');
    expect(loaded.title).toBe('Oceans');
    expect(loaded.poster).toBe('https://www.documentaryarea.com/img/big.jpg');
    expect(loaded.description).toContain('Deep sea story');
    expect(loaded.year).toBe(2019);
    expect(loaded.type).toBe('Documentary');
    const parsed = JSON.parse(loaded.data) as { pageUrl: string; cookie: string };
    expect(parsed.pageUrl).toBe('https://www.documentaryarea.com/doc/oceans');
    expect(parsed.cookie).toBe('sess123');
  });

  it('loadLinks returns HD/SD variants with subtitles', async () => {
    const data = JSON.stringify({
      pageUrl: 'https://www.documentaryarea.com/doc/oceans-deep',
      cookie: 'sess123',
    });
    const streams = await documentaryAreaScraper.loadLinks(data);
    expect(streams).toHaveLength(2);
    expect(streams[0].url).toContain('videoHD.php');
    expect(streams[0].quality).toBe('HD');
    expect(streams[1].url).toContain('video.php');
    expect(streams[1].quality).toBe('SD');
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].subtitles).toHaveLength(1);
    expect(streams[0].subtitles[0].lang).toBe('English');
    expect(streams[0].subtitles[0].url).toBe('https://cdn.example/subs/en.srt');
    expect(streams[0].provider).toBe('DocumentaryArea');
  });
});
