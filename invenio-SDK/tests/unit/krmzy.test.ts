import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { krmzyScraper } from '../../src/providers/Multi/Krmzy.js';

const MAIN = 'https://krmzy.org';

const MAIN_HTML = `<html><body><article class="postEp">
<div class="block-post"><a href="/series/al-hayba/"><div class="imgSer" style="background-image: url(/img/hayba.jpg);"></div></a><div class="title">Al Hayba</div></div>
</article></body></html>`;

const SERIES_HTML = `<html><body>
<h1>Al Hayba</h1>
<meta property="og:image" content="/img/hayba.jpg"/>
<div class="story">A mountain drama.</div>
<div class="extra"><span class="C"><a>2020</a></span></div>
<article class="postEp">
<div class="block-post"><a title="Episode 1" href="/ep/al-hayba-1/"><div class="imgSer" style="background-image: url(/img/e1.jpg);"></div></a><div class="episodeNum"><span>الحلقة</span><span>1</span></div></div>
<div class="block-post"><a title="Episode 2" href="/ep/al-hayba-2/"><div class="imgSer" style="background-image: url(/img/e2.jpg);"></div></a><div class="episodeNum"><span>الحلقة</span><span>2</span></div></div>
</article>
</body></html>`;

const MOVIE_HTML = `<html><body>
<h1>Some Film</h1>
<meta property="og:image" content="/img/film.jpg"/>
<div class="story">A film.</div>
</body></html>`;

const EP_HTML = `<html><body><a class="fullscreen-clickable" href="/watch/xyz/">fullscreen</a></body></html>`;

const PLAYER_HTML = `<html><body><ul class="serversList">
<li data-server="https://filemoon.sx/e/krm1" data-name="Filemoon"></li>
<li data-server="okserver123" data-name="OK RU"></li>
<li data-server="proid9" data-name="Pro Server"></li>
</ul></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/krm.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock(MAIN).get('/').reply(200, MAIN_HTML).persist();
  nock(MAIN).get('/search/al-hayba/').reply(200, MAIN_HTML).persist();
  nock(MAIN).get('/series/al-hayba/').reply(200, SERIES_HTML).persist();
  nock(MAIN).get('/film/some-film/').reply(200, MOVIE_HTML).persist();
  nock(MAIN).get('/ep/al-hayba-1/').reply(200, EP_HTML).persist();
  nock(MAIN).get('/watch/xyz/').reply(200, PLAYER_HTML).persist();
  nock('https://filemoon.sx').get('/e/krm1').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('krmzyScraper', () => {
  it('has the expected class id, ar language and TvSeries type', () => {
    expect(krmzyScraper.id).toBe('Krmzy');
    expect(krmzyScraper.language).toBe('ar');
    expect(krmzyScraper.types).toEqual(['TvSeries']);
  });

  it('getMainPage parses block-post cards', async () => {
    const results = await krmzyScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Al Hayba');
    expect(results[0].url).toBe(`${MAIN}/series/al-hayba/`);
  });

  it('search parses block-post cards', async () => {
    const results = await krmzyScraper.search('al-hayba');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Al Hayba');
  });

  it('load parses a series with numbered episodes', async () => {
    const loaded = await krmzyScraper.load(`${MAIN}/series/al-hayba/`);
    expect(loaded.title).toBe('Al Hayba');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.year).toBe(2020);
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0].season).toBe(1);
    expect(loaded.episodes![0].episode).toBe(1);
    expect(loaded.episodes![0].data).toBe(`${MAIN}/ep/al-hayba-1/`);
  });

  it('load falls back to movie data with see/ suffix', async () => {
    const loaded = await krmzyScraper.load(`${MAIN}/film/some-film/`);
    expect(loaded.type).toBe('Movie');
    expect(loaded.data).toBe(`${MAIN}/film/some-film/see/`);
  });

  it('loadLinks routes servers, skips ok.ru and returns direct Pro m3u8', async () => {
    const streams = await krmzyScraper.loadLinks(`${MAIN}/ep/al-hayba-1/`);
    const urls = streams.map((s) => s.url);
    expect(urls).toContain('https://cdn.example/krm.m3u8');
    expect(urls).toContain('https://w.larhu.website/hls/proid9.m3u8');
    expect(streams.every((s) => s.provider === 'Krmzy')).toBe(true);
  });
});
