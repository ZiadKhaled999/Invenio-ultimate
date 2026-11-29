import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { watchWrestlingScraper } from '../../src/providers/Multi/WatchWrestling.js';

const CARD = `<div class="item"><h2 class="entry-title">WrestleMania 40</h2>
<a href="/mania-40">link</a><img src="/img/w.jpg"/></div>`;

const MAIN_HTML = `<html><body><div class="loop-content">${CARD}</div></body></html>`;

const LOAD_HTML = `<html><body>
<h1 class="entry-title">WrestleMania 40</h1>
<img class="size-full" src="/img/full.jpg"/>
<div class="entry-content"><p>Big event</p></div>
</body></html>`;

const LINKS_HTML = `<html><body><div id="displayContent">
<div class="episodeRepeater"><h1>Watch Dailymotion HD</h1>
<a href="https://mid.example/v/1">Part 1</a></div>
</div></body></html>`;

const MID_HTML = `<html><body><iframe src="https://fast.example/e/1"></iframe></body></html>`;
const FAST_HTML = `<html><body><iframe src="https://filemoon.sx/e/abc123"></iframe></body></html>`;
const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/w.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://watchwrestling.ae').get('/page/1/').reply(200, MAIN_HTML).persist();
  nock('https://watchwrestling.ae').get('/').query(true).reply(200, MAIN_HTML).persist();
  nock('https://watchwrestling.ae').get('/mania-40').reply(200, LOAD_HTML).persist();
  nock('https://watchwrestling.ae').get('/mania-links').reply(200, LINKS_HTML).persist();
  nock('https://mid.example').get('/v/1').reply(200, MID_HTML).persist();
  nock('https://fast.example').get('/e/1').reply(200, FAST_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('watchWrestlingScraper', () => {
  it('has the expected class id and Live type', () => {
    expect(watchWrestlingScraper.id).toBe('WatchWrestling');
    expect(watchWrestlingScraper.language).toBe('en');
    expect(watchWrestlingScraper.types).toEqual(['Live']);
  });

  it('getMainPage parses loop items', async () => {
    const results = await watchWrestlingScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('WrestleMania 40');
    expect(results[0].url).toBe('https://watchwrestling.ae/mania-40');
    expect(results[0].provider).toBe('WatchWrestling');
  });

  it('search parses loop items', async () => {
    const results = await watchWrestlingScraper.search('mania');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('WrestleMania 40');
  });

  it('load extracts title, poster and description', async () => {
    const loaded = await watchWrestlingScraper.load('https://watchwrestling.ae/mania-40');
    expect(loaded.title).toBe('WrestleMania 40');
    expect(loaded.description).toBe('Big event');
    expect(loaded.data).toBe('https://watchwrestling.ae/mania-40');
  });

  it('loadLinks follows the 3-hop iframe chain to filemoon', async () => {
    const streams = await watchWrestlingScraper.loadLinks('https://watchwrestling.ae/mania-links');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/w.m3u8');
    expect(streams[0].provider).toBe('WatchWrestling');
  });
});
