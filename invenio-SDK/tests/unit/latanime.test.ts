import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { latanimeScraper } from '../../src/providers/Multi/Latanime.js';

const MAIN = 'https://latanime.org';
const FILEMOON_URL = 'https://filemoon.sx/e/lat1';
const ENC = Buffer.from(FILEMOON_URL, 'utf-8').toString('base64');

const MAIN_HTML = `<html><body>
<div class="col-6"><a href="/anime/naruto"><img src="/img/naruto.jpg"/></a><h3>Naruto</h3></div>
</body></html>`;

const SEARCH_HTML = `<html><body>
<div class="col-md-4"><a href="/ver/bleach-episodio-1"><img data-src="/img/bleach.jpg"/></a><h2>Bleach</h2></div>
</body></html>`;

const LOAD_HTML = `<html><body>
<div class="col-lg-9"><h2>Naruto</h2><p class="opacity-75">A ninja story.</p></div>
<div class="serieimgficha"><img src="/img/naruto-poster.jpg"/></div>
<div style="overflow-y: auto; max-height: 300px;">
<a href="/ver/naruto-episodio-1">Capitulo 1</a>
<a href="/ver/naruto-episodio-2">Capitulo 2</a>
</div>
</body></html>`;

const EP_HTML = `<html><body>
<ul class="cap_repro"><li><a data-player="${ENC}">Server 1</a></li></ul>
<div class="descarga2"><div><a href="https://pixeldrain.com/u/dlfile1">Download</a></div></div>
</body></html>`;

const PLAYER_HTML = `<html><body><iframe src="${FILEMOON_URL}"></iframe></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/lat.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock(MAIN).get('/').reply(200, MAIN_HTML).persist();
  nock(MAIN).get('/buscar').query(true).reply(200, SEARCH_HTML).persist();
  nock(MAIN).get('/anime/naruto').reply(200, LOAD_HTML).persist();
  nock(MAIN).get('/ver/naruto-episodio-1').reply(200, EP_HTML).persist();
  nock(MAIN).get('/reproductor').query(true).reply(200, PLAYER_HTML).persist();
  nock('https://filemoon.sx').get('/e/lat1').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('latanimeScraper', () => {
  it('has the expected class id, mx language and Anime type', () => {
    expect(latanimeScraper.id).toBe('Latanime');
    expect(latanimeScraper.language).toBe('mx');
    expect(latanimeScraper.types).toEqual(['Anime']);
  });

  it('getMainPage parses card grid', async () => {
    const results = await latanimeScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Naruto');
    expect(results[0].url).toBe(`${MAIN}/anime/naruto`);
  });

  it('search rewrites /ver/ hrefs to /anime/ slugs', async () => {
    const results = await latanimeScraper.search('bleach');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Bleach');
    expect(results[0].url).toBe(`${MAIN}/anime/bleach`);
  });

  it('load parses title, poster and Capitulo episodes', async () => {
    const loaded = await latanimeScraper.load(`${MAIN}/anime/naruto`);
    expect(loaded.title).toBe('Naruto');
    expect(loaded.type).toBe('Anime');
    expect(loaded.description).toBe('A ninja story.');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].season).toBe(1);
    expect(loaded.episodes![0].episode).toBe(1);
    expect(loaded.episodes![0].data).toBe(`${MAIN}/ver/naruto-episodio-1`);
  });

  it('loadLinks resolves player embeds and pixeldrain downloads', async () => {
    const streams = await latanimeScraper.loadLinks(`${MAIN}/ver/naruto-episodio-1`);
    const urls = streams.map((s) => s.url);
    expect(urls).toContain('https://cdn.example/lat.m3u8');
    expect(urls).toContain('https://pixeldrain.com/api/file/dlfile1?download');
    expect(streams.every((s) => s.provider === 'Latanime')).toBe(true);
  });
});
