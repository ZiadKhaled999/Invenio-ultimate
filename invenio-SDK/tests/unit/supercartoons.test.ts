import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { superCartoonsScraper } from '../../src/providers/Multi/SuperCartoons.js';

const GRID_HTML = `<html><body><section class="ts-thumbnail-view">
<article><h3 class="title">Tom Chases Jerry</h3><a href="/tom-chases-jerry">x</a><img src="/img/t.jpg"/></article>
<article><h3 class="title">Tom and Jerry</h3><a href="/serie/tom-and-jerry/">x</a><img src="/img/s.jpg"/></article>
</section></body></html>`;

const SEARCH_HTML = `<html><body><section class="ts-thumbnail-view">
<article><h3 class="title">Pink Panther</h3><a href="/pink-panther">x</a><img src="/img/p.jpg"/></article>
</section></body></html>`;

const LOAD_HTML = `<html><head>
<meta property="og:title" content="Tom Chases Jerry"/>
<meta property="og:image" content="https://img.example/poster.jpg"/>
</head><body><div class="post-content"><p>A cat. A mouse.</p></div></body></html>`;

const LINKS_HTML = `<html><body><script>jwplayer("v").setup({file: 'https://cdn.example/toon.mp4'});</script></body></html>`;
const LINKS_EMPTY = `<html><body><p>no player here</p></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://www.supercartoons.net').get('/').reply(200, GRID_HTML).persist();
  nock('https://www.supercartoons.net').get('/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://www.supercartoons.net').get('/tom-chases-jerry').reply(200, LOAD_HTML).persist();
  nock('https://www.supercartoons.net').get('/watch/toon').reply(200, LINKS_HTML).persist();
  nock('https://www.supercartoons.net').get('/watch/empty').reply(200, LINKS_EMPTY).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('superCartoonsScraper', () => {
  it('has the expected class id, en language and Others type', () => {
    expect(superCartoonsScraper.id).toBe('SuperCartoons');
    expect(superCartoonsScraper.language).toBe('en');
    expect(superCartoonsScraper.types).toEqual(['Others']);
  });

  it('getMainPage skips /serie/ hrefs', async () => {
    const results = await superCartoonsScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Tom Chases Jerry');
    expect(results[0].type).toBe('Others');
  });

  it('search parses thumbnail cards', async () => {
    const results = await superCartoonsScraper.search('panther');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Pink Panther');
  });

  it('load uses og:title and post-content plot', async () => {
    const loaded = await superCartoonsScraper.load('https://www.supercartoons.net/tom-chases-jerry');
    expect(loaded.title).toBe('Tom Chases Jerry');
    expect(loaded.description).toBe('A cat. A mouse.');
    expect(loaded.type).toBe('Others');
  });

  it('loadLinks extracts the file: url as a direct stream', async () => {
    const streams = await superCartoonsScraper.loadLinks('https://www.supercartoons.net/watch/toon');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/toon.mp4');
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].provider).toBe('SuperCartoons');
  });

  it('loadLinks returns [] when no file: match exists', async () => {
    const streams = await superCartoonsScraper.loadLinks('https://www.supercartoons.net/watch/empty');
    expect(streams).toEqual([]);
  });
});
