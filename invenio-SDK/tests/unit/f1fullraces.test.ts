import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import {
  f1FullracesScraper,
  mixdropIdDecode,
} from '../../src/providers/Multi/F1Fullraces.js';

const MAIN_HTML = `<html><body><div id="masonry">
<article><h2 class="entry-title"><a href="/race-1">Monaco GP 2025 Full Race</a></h2>
<img src="/img/r1.jpg"/></article>
</div></body></html>`;

const LOAD_HTML = `<html><head><meta property="og:image" content="/img/og.jpg"/></head><body>
<h1>Monaco GP 2025 Full Race</h1>
</body></html>`;

const LINKS_HTML = `<html><body>
<div id="netu"><iframe src="https://filemoon.sx/e/abc123"></iframe></div>
<div id="drive"><a href="https://unknown-host.example/f/1">Drive</a></div>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/r.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://f1fullraces.com').get('/').reply(200, MAIN_HTML).persist();
  nock('https://f1fullraces.com').get('/').query(true).reply(200, MAIN_HTML).persist();
  nock('https://f1fullraces.com').get('/race-1').reply(200, LOAD_HTML).persist();
  nock('https://f1fullraces.com').get('/race-links').reply(200, LINKS_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('f1FullracesScraper', () => {
  it('has the expected class id', () => {
    expect(f1FullracesScraper.id).toBe('F1Fullraces');
    expect(f1FullracesScraper.language).toBe('en');
  });

  it('mixdropIdDecode round-trips a hex-triplet payload', () => {
    const plain = 'abc123';
    const encoded = '07b022' + [...plain].map((c) => c.charCodeAt(0).toString(16).padStart(3, '0')).join('') + '07d';
    expect(mixdropIdDecode(encoded)).toBe(plain);
    expect(mixdropIdDecode('not-valid')).toBe('');
  });

  it('getMainPage passes href@@@poster data', async () => {
    const results = await f1FullracesScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Monaco GP 2025 Full Race');
    expect(results[0].url).toBe(
      'https://f1fullraces.com/race-1@@@https://f1fullraces.com/img/r1.jpg',
    );
    expect(results[0].provider).toBe('F1Fullraces');
  });

  it('load splits the @@@ payload and keeps the passed poster', async () => {
    const loaded = await f1FullracesScraper.load(
      'https://f1fullraces.com/race-1@@@https://f1fullraces.com/img/r1.jpg',
    );
    expect(loaded.title).toBe('Monaco GP 2025 Full Race');
    expect(loaded.poster).toBe('https://f1fullraces.com/img/r1.jpg');
    expect(loaded.data).toBe('https://f1fullraces.com/race-1');
  });

  it('loadLinks extracts iframes and skips unknown hosts', async () => {
    const streams = await f1FullracesScraper.loadLinks('https://f1fullraces.com/race-links');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/r.m3u8');
    expect(streams[0].provider).toBe('F1Fullraces');
  });
});
