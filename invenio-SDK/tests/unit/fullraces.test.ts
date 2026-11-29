import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { fullRacesScraper } from '../../src/providers/Multi/FullRaces.js';

const MAIN_HTML = `<html><body>
<div class="short_item"><div class="short_content"><h3><a href="/race-1">Monaco GP Full Race</a></h3></div>
<div class="poster"><img src="/img/p.jpg"/></div></div>
</body></html>`;

const SEARCH_HTML = `<html><body>
<div class="statvidp"><div class="tit33fdsq"><a href="/race-2">Silverstone GP</a></div>
<div class="fhkds54sa"><img src="/img/s.jpg"/></div></div>
</body></html>`;

const LOAD_HTML = `<html><body>
<h1>Monaco GP Full Race</h1>
<div class="full_img"><img src="/img/f.jpg"/></div>
<nav class="gp-bar"><a class="gp-src" href="https://filemoon.sx/e/abc123"><b>Race</b></a></nav>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/f.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://fullraces.com').get('/f1-race-replays/').query(true).reply(200, MAIN_HTML).persist();
  nock('https://fullraces.com').get('/search/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://fullraces.com').get('/race-1').reply(200, LOAD_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('fullRacesScraper', () => {
  it('has the expected class id and series/live types', () => {
    expect(fullRacesScraper.id).toBe('FullRaces');
    expect(fullRacesScraper.language).toBe('en');
    expect(fullRacesScraper.types).toContain('TvSeries');
  });

  it('getMainPage parses short_item cards', async () => {
    const results = await fullRacesScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Monaco GP Full Race');
    expect(results[0].url).toBe('https://fullraces.com/race-1');
    expect(results[0].provider).toBe('FullRaces');
  });

  it('search parses statvidp rows', async () => {
    const results = await fullRacesScraper.search('silverstone');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Silverstone GP');
  });

  it('load builds one episode per session link', async () => {
    const loaded = await fullRacesScraper.load('https://fullraces.com/race-1');
    expect(loaded.title).toBe('Monaco GP Full Race');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(1);
    expect(loaded.episodes![0].url).toBe('https://filemoon.sx/e/abc123');
  });

  it('loadLinks resolves a direct embed URL', async () => {
    const streams = await fullRacesScraper.loadLinks('https://filemoon.sx/e/abc123');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/f.m3u8');
    expect(streams[0].provider).toBe('FullRaces');
  });
});
