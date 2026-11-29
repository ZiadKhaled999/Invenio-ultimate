import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { gnulaHDScraper } from '../../src/providers/Multi/GnulaHD.js';

const MAIN = 'https://ww3.gnulahd.nu';

const MAIN_HTML = `<html><body><div class="gnrd-grid">
<a class="gnrd-card" title="Dune" href="/pelicula/dune/"><img src="/img/dune.jpg?w=200"/></a>
</div></body></html>`;

const SEARCH_JSON = {
  results: [
    { title: 'Dune', url: '/pelicula/dune/', img: '/img/dune.jpg?w=200', type: 'Pelicula' },
    { title: 'Breaking Bad', url: '/serie/breaking-bad/', img: '/img/bb.jpg', type: 'Serie' },
  ],
};

const SERIES_HTML = `<html><body>
<h1 class="gnrd-fi-title">Breaking Bad</h1>
<span class="gnrd-eyebrow">Serie 2008</span>
<meta property="og:image" content="/img/bb.jpg"/>
<p class="gnrd-fi-syn">A chemistry teacher turns bad.</p>
<a class="gnrd-epc" href="/ep/bb-s1e1/" data-id="42" data-t="abcdef" data-s="1" data-e="1"><span class="gnrd-epc-n">1x1</span><span class="gnrd-epc-title">Pilot</span></a>
<a class="gnrd-epc" href="/ep/bb-s1e2/" data-id="43" data-t="abcdef" data-s="1" data-e="2"><span class="gnrd-epc-n">1x2</span><span class="gnrd-epc-title">Cat's in the Bag</span></a>
</body></html>`;

const MOVIE_HTML = `<html><body>
<h1 class="gnrd-fi-title">Dune</h1>
<span class="gnrd-eyebrow">Pelicula 2021</span>
<meta property="og:image" content="/img/dune.jpg"/>
<p class="gnrd-fi-syn">Desert epic.</p>
<div class="gnrd-player" data-id="7"></div>
</body></html>`;

function xorEncryptPayload(payload: object): string {
  const raw = Buffer.from(JSON.stringify(payload), 'utf-8');
  const key = Buffer.from([103, 78, 55, 100]);
  const out = Buffer.alloc(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = (raw[i] as number) ^ (key[i % 4] as number);
  }
  return out.toString('base64');
}

const PLAYER_JSON = {
  p: xorEncryptPayload({
    langs: [{ label: 'Latino', servers: [{ title: 'Filemoon', src: 'https://filemoon.sx/e/gnula1' }] }],
  }),
};

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/gnula.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock(MAIN).get('/ver/').query(true).reply(200, MAIN_HTML).persist();
  nock(MAIN).get('/wp-json/gnrd/v1/search').query(true).reply(200, SEARCH_JSON).persist();
  nock(MAIN).get('/serie/breaking-bad/').reply(200, SERIES_HTML).persist();
  nock(MAIN).get('/pelicula/dune/').reply(200, MOVIE_HTML).persist();
  nock(MAIN).get('/wp-json/gnrd/v1/player').query(true).reply(200, PLAYER_JSON).persist();
  nock('https://filemoon.sx').get('/e/gnula1').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('gnulaHDScraper', () => {
  it('has the expected class id, mx language and movie+series+anime types', () => {
    expect(gnulaHDScraper.id).toBe('GnulaHD');
    expect(gnulaHDScraper.language).toBe('mx');
    expect(gnulaHDScraper.types).toEqual(['Movie', 'TvSeries', 'Anime']);
  });

  it('getMainPage parses gnrd-card grid', async () => {
    const results = await gnulaHDScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Dune');
    expect(results[0].url).toBe(`${MAIN}/pelicula/dune/`);
  });

  it('search parses JSON results with type mapping', async () => {
    const results = await gnulaHDScraper.search('dune');
    expect(results).toHaveLength(2);
    expect(results[0].type).toBe('Movie');
    expect(results[1].type).toBe('TvSeries');
    expect(results[1].url).toBe(`${MAIN}/serie/breaking-bad/`);
  });

  it('load parses series episodes in reversed order with linkData', async () => {
    const loaded = await gnulaHDScraper.load(`${MAIN}/serie/breaking-bad/`);
    expect(loaded.title).toBe('Breaking Bad');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.year).toBe(2008);
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].episode).toBe(2);
    expect(loaded.episodes![0].season).toBe(1);
    expect(loaded.episodes![0].data).toContain('?id=43&t=abcdef');
  });

  it('loadLinks decrypts the player payload and routes servers via extractStream', async () => {
    const streams = await gnulaHDScraper.loadLinks(`${MAIN}/ep/bb-s1e1/?id=42&t=abcdef`);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/gnula.m3u8');
    expect(streams[0].provider).toBe('GnulaHD');
  });
});
