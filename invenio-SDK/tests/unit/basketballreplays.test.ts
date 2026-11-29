import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { basketballReplaysScraper } from '../../src/providers/Multi/BasketballReplays.js';

const MAIN_HTML = `<html><body>
<div id="entryID1"><div class="h_post_title"><a href="/match-1">Lakers vs Celtics 2024</a></div>
<div class="h_post_img"><img src="/img/1.jpg"/></div></div>
</body></html>`;

const SEARCH_HTML = `<html><body>
<table class="eBlock"><tr><td><div class="eTitle"><a href="/match-2">Bulls vs Knicks</a></div></td></tr></table>
</body></html>`;

const LOAD_HTML = `<html><head><meta name="description" content="Full game replay"/></head><body>
<h1 class="h_title">Lakers vs Celtics 2024</h1>
<div class="full_img"><img src="/img/full.jpg"/></div>
</body></html>`;

const LINKS_HTML = `<html><body>
<div class="h_post_desc"><iframe src="https://filemoon.sx/e/abc123"></iframe>
<iframe src="https://unknown-host.example/e/1"></iframe></div>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/v.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://basketballreplays.net').get('/').reply(200, MAIN_HTML).persist();
  nock('https://basketballreplays.net').get('/search/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://basketballreplays.net').get('/match-1').reply(200, LOAD_HTML).persist();
  nock('https://basketballreplays.net').get('/match-links').reply(200, LINKS_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('basketballReplaysScraper', () => {
  it('has the expected class id and Live/Others types', () => {
    expect(basketballReplaysScraper.id).toBe('BasketballReplays');
    expect(basketballReplaysScraper.language).toBe('en');
    expect(basketballReplaysScraper.types).toContain('Others');
  });

  it('getMainPage parses entry cards', async () => {
    const results = await basketballReplaysScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Lakers vs Celtics 2024');
    expect(results[0].url).toBe('https://basketballreplays.net/match-1');
    expect(results[0].provider).toBe('BasketballReplays');
  });

  it('search parses table rows', async () => {
    const results = await basketballReplaysScraper.search('bulls');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Bulls vs Knicks');
    expect(results[0].url).toBe('https://basketballreplays.net/match-2');
  });

  it('load extracts title, poster, description and year', async () => {
    const loaded = await basketballReplaysScraper.load('https://basketballreplays.net/match-1');
    expect(loaded.title).toBe('Lakers vs Celtics 2024');
    expect(loaded.year).toBe(2024);
    expect(loaded.description).toBe('Full game replay');
    expect(loaded.data).toBe('https://basketballreplays.net/match-1');
  });

  it('loadLinks extracts filemoon and skips unknown hosts', async () => {
    const streams = await basketballReplaysScraper.loadLinks('https://basketballreplays.net/match-links');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/v.m3u8');
    expect(streams[0].type).toBe('hls');
    expect(streams[0].provider).toBe('BasketballReplays');
  });
});
