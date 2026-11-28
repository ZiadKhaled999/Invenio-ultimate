import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { animeYTXScraper } from '../../src/providers/Multi/AnimeYTX.js';

const MAIN_HTML = `<html><body>
<article class="aniyt-episode-card"><div class="aniyt-episode-body"><h3><a href="/e1">Solo Leveling E1</a></h3></div>
<a class="aniyt-episode-media" href="/ver/solo-1"><img data-src="/img/s.jpg"/></a>
<span class="aniyt-card-code">Episodio 1</span></article>
</body></html>`;

const LOAD_HTML = `<html><head><title>Solo Leveling Sub Español - AnimeYT</title></head><body>
<div class="aniyt-detail-copy"><h1>Solo Leveling</h1></div>
<div class="aniyt-detail-poster"><img data-src="/img/p.jpg"/></div>
<div class="aniyt-detail-synopsis"><p>Hunter story</p></div>
<dt>Estreno</dt>
<article class="aniyt-episode-card"><a href="/ver/solo-1">x</a>
<span class="aniyt-card-code">Episodio 1</span></article>
</body></html>`;

const EP_HTML = `<html><body>
<iframe src="https://filemoon.sx/e/abc123"></iframe>
</body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/y.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://animeyt.cc').get('/').reply(200, MAIN_HTML).persist();
  nock('https://animeyt.cc').get('/tv/solo-leveling').reply(200, LOAD_HTML).persist();
  nock('https://animeyt.cc').get('/ver/solo-1').reply(200, EP_HTML).persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('animeYTXScraper', () => {
  it('has the Kotlin class id, es language and Anime type', () => {
    expect(animeYTXScraper.id).toBe('AnimeYTX');
    expect(animeYTXScraper.language).toBe('es');
    expect(animeYTXScraper.types).toEqual(['Anime']);
  });

  it('search returns [] (Kotlin override is commented out)', async () => {
    await expect(animeYTXScraper.search('solo')).resolves.toEqual([]);
  });

  it('getMainPage parses episode cards', async () => {
    const results = await animeYTXScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Solo Leveling E1');
    expect(results[0].url).toBe('https://animeyt.cc/ver/solo-1');
  });

  it('load parses series episodes from /tv/ pages', async () => {
    const loaded = await animeYTXScraper.load('https://animeyt.cc/tv/solo-leveling');
    expect(loaded.title).toBe('Solo Leveling');
    expect(loaded.type).toBe('Anime');
    expect(loaded.episodes).toHaveLength(1);
    expect(loaded.episodes![0].episode).toBe(1);
  });

  it('loadLinks resolves plain iframes via extractStream', async () => {
    const streams = await animeYTXScraper.loadLinks('https://animeyt.cc/ver/solo-1');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/y.m3u8');
    expect(streams[0].provider).toBe('AnimeYTX');
  });
});
