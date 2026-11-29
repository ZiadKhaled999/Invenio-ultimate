import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { footreplaysScraper } from '../../src/providers/Multi/Footreplays.js';

const CARD = `<div class="p-wrap">
<a class="p-category cat-football" href="/england/">England</a>
<h4 class="entry-title"><a class="p-flink" title="Arsenal vs Chelsea" href="/match-1">Arsenal vs Chelsea</a></h4>
<div class="p-featured"><img src="/img/m.jpg"/></div>
</div>`;

const MAIN_HTML = `<html><body>${CARD}</body></html>`;

const LOAD_HTML = `<html><head><meta property="og:description" content="Replay"/></head><body>
<h1 class="s-title">Arsenal vs Chelsea</h1>
<div class="s-feat"><img src="/img/feat.jpg"/></div>
<time class="updated-date" datetime="2024-03-02"></time>
<table class="video-table"><thead><tr><th colspan="2">Server A</th></tr></thead>
<tbody><tr><td>Part 1</td><td><a class="play-button" onclick="loadVideo('//embed.example/v/1')">Play</a></td></tr>
</tbody></table>
</body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://www.footreplays.com').get('/england/').reply(200, MAIN_HTML).persist();
  nock('https://www.footreplays.com').get('/').query(true).reply(200, MAIN_HTML).persist();
  nock('https://www.footreplays.com').get('/match-1').reply(200, LOAD_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('footreplaysScraper', () => {
  it('has the expected class id and Others type', () => {
    expect(footreplaysScraper.id).toBe('Footreplays');
    expect(footreplaysScraper.language).toBe('en');
    expect(footreplaysScraper.types).toEqual(['Others']);
  });

  it('getMainPage parses league cards', async () => {
    const results = await footreplaysScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Arsenal vs Chelsea');
    expect(results[0].url).toBe('https://www.footreplays.com/match-1');
    expect(results[0].provider).toBe('Footreplays');
  });

  it('search parses cards too', async () => {
    const results = await footreplaysScraper.search('arsenal');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Arsenal vs Chelsea');
  });

  it('load builds episodes from video-table rows', async () => {
    const loaded = await footreplaysScraper.load('https://www.footreplays.com/match-1');
    expect(loaded.title).toBe('Arsenal vs Chelsea');
    expect(loaded.year).toBe(2024);
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(1);
    expect(loaded.episodes![0].data).toBe('//embed.example/v/1|Server A - Part 1');
  });

  it('loadLinks skips unsupported hosts without throwing', async () => {
    const streams = await footreplaysScraper.loadLinks('//embed.example/v/1|Server A - Part 1');
    expect(streams).toEqual([]);
  });
});
