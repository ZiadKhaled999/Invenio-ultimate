import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { flixlatamScraper } from '../../src/providers/Multi/Flixlatam.js';

const MAIN_HTML = `<html><body>
<article class="item"><div class="poster"><a href="/pelicula/amor"><img src="/img/a.jpg" alt="Amor"/></a></div><div class="data"><h3><a href="/pelicula/amor">Amor</a></h3></div><div class="rating">7.5</div></article>
<article class="item tvshows"><div class="poster"><a href="/series/luna"><img src="/img/l.jpg" alt="Luna"/></a></div><div class="data"><h3><a href="/series/luna">Luna</a></h3></div></article>
</body></html>`;

const SEARCH_HTML = `<html><body>
<article class="item"><div class="poster"><a href="/pelicula/amor"><img src="/img/a.jpg" alt="Amor"/></a></div><div class="data"><h3><a href="/pelicula/amor">Amor</a></h3><span>2023</span></div></article>
</body></html>`;

const LOAD_HTML = `<html><body>
<div class="data"><h1>Amor Eterno</h1></div>
<meta property="og:image" content="/img/poster.jpg"/>
<meta property="og:description" content="A love story"/>
<div class="extra"><span class="date"><a>2023</a></span></div>
<div class="sgeneros"><a>Drama</a><a>Romance</a></div>
</body></html>`;

const SERIES_LOAD_HTML = `<html><body>
<div class="data"><h1>Luna</h1></div>
<meta property="og:image" content="/img/luna.jpg"/>
<ul class="episodios">
<li><span class="numerando">1-1</span><div class="episodiotitle"><a href="/ep/luna-1x1">Pilot</a></div><div class="imagen"><img src="/img/e1.jpg"/></div></li>
<li><span class="numerando">1-2</span><div class="episodiotitle"><a href="/ep/luna-1x2">Second</a></div><div class="imagen"><img src="/img/e2.jpg"/></div></li>
</ul>
</body></html>`;

const DETAIL_HTML = `<html><body><div class="play"><iframe src="https://embed69.example/e/abc"></iframe></div></body></html>`;
const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/a.m3u8"}]};</script></body></html>`;

// Build an embed69-style page whose PoW (difficulty 1) and AES payload are
// generated for real, so loadLinks exercises the genuine decrypt path.
function buildEmbedHtml(secretUrl: string): string {
  const challenge = 'testchallenge';
  const salt = 'testsalt';
  let nonce = 0;
  for (;;) {
    const hex = createHash('sha256').update(`${challenge}${nonce}`, 'utf8').digest('hex');
    if (hex.startsWith('0')) break;
    nonce++;
  }
  const key = createHash('sha256').update(`${challenge}${nonce}${salt}`, 'utf8').digest().subarray(0, 32);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-cbc', key, iv);
  const enc = Buffer.concat([cipher.update(secretUrl, 'utf8'), cipher.final()]);
  const payload = Buffer.concat([iv, enc]).toString('base64');
  const dataLink = JSON.stringify([{ sortedEmbeds: [{ link: payload }], downloadEmbeds: [] }]);
  return `<html><body><script>const POW_CHALLENGE = '${challenge}';const POW_DIFFICULTY = 1;const POW_SALT = '${salt}';let dataLink = ${dataLink};</script></body></html>`;
}

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://flixlatam.com').get('/peliculas').query(true).reply(200, MAIN_HTML).persist();
  nock('https://flixlatam.com').get('/peliculas').reply(200, MAIN_HTML).persist();
  nock('https://flixlatam.com').get('/search').query(true).reply(200, SEARCH_HTML).persist();
  nock('https://flixlatam.com').get('/pelicula/amor').reply(200, LOAD_HTML).persist();
  nock('https://flixlatam.com').get('/series/luna').reply(200, SERIES_LOAD_HTML).persist();
  nock('https://flixlatam.com').get('/pelicula/amor/watch').reply(200, DETAIL_HTML).persist();
  nock('https://embed69.example')
    .get('/e/abc')
    .reply(200, buildEmbedHtml('https://filemoon.sx/e/abc123'))
    .persist();
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('flixlatamScraper', () => {
  it('has the expected class id, mx language and four types', () => {
    expect(flixlatamScraper.id).toBe('Flixlatam');
    expect(flixlatamScraper.language).toBe('mx');
    expect(flixlatamScraper.types).toEqual(['Movie', 'TvSeries', 'AsianDrama', 'Anime']);
  });

  it('getMainPage parses movie and series cards', async () => {
    const results = await flixlatamScraper.getMainPage!();
    expect(results).toHaveLength(2);
    expect(results[0].name).toBe('Amor');
    expect(results[0].type).toBe('Movie');
    expect(results[1].type).toBe('TvSeries');
  });

  it('search parses result cards', async () => {
    const results = await flixlatamScraper.search('amor');
    expect(results).toHaveLength(1);
    expect(results[0].url).toBe('https://flixlatam.com/pelicula/amor');
  });

  it('load parses a movie page', async () => {
    const loaded = await flixlatamScraper.load('https://flixlatam.com/pelicula/amor');
    expect(loaded.title).toBe('Amor Eterno');
    expect(loaded.year).toBe(2023);
    expect(loaded.type).toBe('Movie');
    expect(loaded.episodes).toBeUndefined();
  });

  it('load parses series episodes with S-E numbers', async () => {
    const loaded = await flixlatamScraper.load('https://flixlatam.com/series/luna');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![1]).toMatchObject({ season: 1, episode: 2 });
  });

  it('loadLinks solves PoW, decrypts and resolves via extractStream', async () => {
    const streams = await flixlatamScraper.loadLinks('https://flixlatam.com/pelicula/amor/watch');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/a.m3u8');
    expect(streams[0].provider).toBe('Flixlatam');
  });
});
