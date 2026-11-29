import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { animejaraScraper } from '../../src/providers/Multi/Animejara.js';

const MAIN_HTML = `<html><body><div class="anime-grid">
<a class="ep-card" href="/episode/naruto-1x1/"><div class="ep-info"><div class="ep-name">Naruto</div></div>
<div class="ep-poster-wrap"><span class="ep-tag">EP 1</span><img data-src="/img/n.jpg"/></div></a>
</div></body></html>`;

const SEARCH_HTML = `<html><body><div class="anime-grid"><div class="anime-card-wrapper">
<a class="anime-card" href="/anime/bleach">x</a><h3 class="card-title">Bleach</h3>
<div class="card-poster-wrapper"><img class="card-poster" src="/img/b.jpg"/></div>
</div></div></body></html>`;

const LOAD_HTML = `<html><body>
<h1 class="anime-title-desktop">Naruto</h1>
<div class="poster-container"><img class="main-poster-img" src="/img/p.jpg"/></div>
<div class="anime-sinopsis-contenedor"><div>Ninja story</div></div>
<script>const ANIME_SLUG = 'naruto'; const TEMPORADAS_DATA = [{"numero_temporada":1,"episodios":[{"numero_episodio":"1","poster_episodio":"","nombre_episodio":"Llega Naruto"}]}];</script>
</body></html>`;

const EP_HTML = `<html><body>
<div id="reproductor-wrapper"><iframe id="iframe-video" src="https://player.example/w/1"></iframe></div>
</body></html>`;

const PLAYER_HTML = `<html><body><ul id="logo-list">
<li onclick='playVideo("https://filemoon.sx/e/abc123")'>S1</li>
<li onclick='playVideo("https://unknown-host.example/e/9")'>S2</li>
</ul></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/j.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://animejara.com').get('/inicio').reply(200, MAIN_HTML).persist();
  nock('https://animejara.com').get('/catalogo/').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://animejara.com').get('/anime/naruto').reply(200, LOAD_HTML).persist();
  nock('https://animejara.com').get('/episode/naruto-1x1/').reply(200, EP_HTML).persist();
  nock('https://player.example').get('/w/1').reply(200, PLAYER_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('animejaraScraper', () => {
  it('has the expected class id, mx language and Anime type', () => {
    expect(animejaraScraper.id).toBe('Animejara');
    expect(animejaraScraper.language).toBe('mx');
    expect(animejaraScraper.types).toEqual(['Anime']);
  });

  it('getMainPage parses episode cards with tags', async () => {
    const results = await animejaraScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Naruto - EP 1');
    expect(results[0].url).toBe('https://animejara.com/episode/naruto-1x1/');
  });

  it('search parses catalog cards', async () => {
    const results = await animejaraScraper.search('bleach');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Bleach');
  });

  it('load normalises episode URLs and parses TEMPORADAS_DATA', async () => {
    const loaded = await animejaraScraper.load('https://animejara.com/episode/naruto-1x1/');
    expect(loaded.title).toBe('Naruto');
    expect(loaded.url).toBe('https://animejara.com/anime/naruto');
    expect(loaded.episodes).toHaveLength(1);
    expect(loaded.episodes![0].data).toBe('https://animejara.com/episode/naruto-1x1/');
  });

  it('loadLinks follows the player iframe and skips unknown hosts', async () => {
    const streams = await animejaraScraper.loadLinks('https://animejara.com/episode/naruto-1x1/');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/j.m3u8');
    expect(streams[0].provider).toBe('Animejara');
  });
});
