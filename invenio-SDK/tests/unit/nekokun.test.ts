import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { nekokunScraper } from '../../src/providers/Multi/Nekokun.js';

const CARD = `<article class="bs"><div class="bsx"><a href="/anime/naruto">x</a></div>
<div class="tt"><h2>Naruto</h2></div><div class="limit"><img data-src="/img/n.jpg"/></div></article>`;
const LIST_HTML = `<html><body><div class="listupd">${CARD}</div></body></html>`;

const LOAD_HTML = `<html><body>
<h1 class="entry-title">Naruto</h1>
<div class="thumb"><img src="/img/t.jpg"/></div>
<div class="entry-content"><p>Ninja story</p></div>
<div class="spe"><span>Tipe: TV Series</span><span>Dirilis: 2002</span></div>
<div class="eplister"><ul>
<li><a href="/n-eps-2">E2</a><div class="epl-num">2</div></li>
<li><a href="/n-eps-1">E1</a><div class="epl-num">1</div></li>
</ul></div>
</body></html>`;

const EP_HTML = `<html><body>
<div class="player-embed"><iframe src="https://filemoon.sx/e/abc123"></iframe></div>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/k.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://nekokun.my.id').get('/anime/').query(true).reply(200, LIST_HTML).persist();
  nock('https://nekokun.my.id').get('/').query(true).reply(200, LIST_HTML).persist();
  nock('https://nekokun.my.id').get('/anime/naruto').reply(200, LOAD_HTML).persist();
  nock('https://nekokun.my.id').get('/n-eps-1').reply(200, EP_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('nekokunScraper', () => {
  it('has the expected class id, id language and Anime type', () => {
    expect(nekokunScraper.id).toBe('Nekokun');
    expect(nekokunScraper.language).toBe('id');
    expect(nekokunScraper.types).toEqual(['Anime']);
  });

  it('getMainPage parses listupd cards', async () => {
    const results = await nekokunScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Naruto');
    expect(results[0].url).toBe('https://nekokun.my.id/anime/naruto');
  });

  it('search parses listupd cards', async () => {
    const results = await nekokunScraper.search('naruto');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Naruto');
  });

  it('load reverses eplister into ascending episodes', async () => {
    const loaded = await nekokunScraper.load('https://nekokun.my.id/anime/naruto');
    expect(loaded.title).toBe('Naruto');
    expect(loaded.year).toBe(2002);
    expect(loaded.type).toBe('Anime');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].episode).toBe(1);
  });

  it('loadLinks resolves the player iframe via extractStream', async () => {
    const streams = await nekokunScraper.loadLinks('https://nekokun.my.id/n-eps-1');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/k.m3u8');
    expect(streams[0].provider).toBe('Nekokun');
  });
});
