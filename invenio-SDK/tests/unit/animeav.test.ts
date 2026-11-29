import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { animeAVScraper } from '../../src/providers/Multi/AnimeAV.js';

const MAIN_HTML = `<html><body><section><h2>Ultimos episodios</h2><div class="grid">
<article><h3>Naruto</h3><a href="/anime/naruto">x</a><img src="/img/n.jpg"/></article>
</div></section></body></html>`;

const SEARCH_HTML = `<html><body><div class="grid grid-cols-2">
<article class="group/item"><h3>Bleach</h3><a href="/anime/bleach">x</a><img src="/img/b.jpg"/></article>
</div></body></html>`;

const LOAD_HTML = `<html><body><h1>Naruto</h1>
<div class="entry text-lead"><p>Ninja story</p></div>
<img class="aspect-poster" src="/img/poster.jpg"/>
<script>var sveltekit = {data: {media:{id:42}, title:"Naruto", synopsis:"Ninja story", startDate:"2002-10-03", episodes:[{id:1,number:1},{id:2,number:2}]}};</script>
</body></html>`;

const LINKS_HTML = `<html><body><script>var x = {embeds:{SUB:[{server:"Filemoon",url:"https://filemoon.sx/e/abc123"}],DUB:[]},downloads:[]};</script></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://animeav1.com').get('/').reply(200, MAIN_HTML).persist();
  nock('https://animeav1.com').get('/catalogo').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://animeav1.com').get('/anime/naruto').reply(200, LOAD_HTML).persist();
  nock('https://animeav1.com').get('/media/naruto/1').reply(200, LINKS_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('animeAVScraper', () => {
  it('has the expected class id, mx language and Anime type', () => {
    expect(animeAVScraper.id).toBe('AnimeAV');
    expect(animeAVScraper.language).toBe('mx');
    expect(animeAVScraper.types).toEqual(['Anime']);
  });

  it('getMainPage parses episode grid cards', async () => {
    const results = await animeAVScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Naruto');
    expect(results[0].url).toBe('https://animeav1.com/anime/naruto');
  });

  it('search parses catalog cards', async () => {
    const results = await animeAVScraper.search('bleach');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Bleach');
  });

  it('load parses sveltekit episodes', async () => {
    const loaded = await animeAVScraper.load('https://animeav1.com/anime/naruto');
    expect(loaded.title).toBe('Naruto');
    expect(loaded.year).toBe(2002);
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].data).toBe('https://animeav1.com/media/naruto/1');
  });

  it('loadLinks resolves SUB embeds via extractStream', async () => {
    const streams = await animeAVScraper.loadLinks('https://animeav1.com/media/naruto/1');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('AnimeAV');
  });
});
