import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { elifScraper } from '../../src/providers/Arabic/Elif.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://n.elif.news';

const CARD = (href: string, title: string): string =>
  `<li><div class="pm-video-thumb"><img src="/t.jpg"></div>` +
  `<div class="caption"><h3><a href="${href}">${title}</a></h3></div></li>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  // ---- main page (homepage entry /home12) ----
  nock(BASE)
    .get('/home12')
    .reply(
      200,
      `<ul class="pm-ul-browse-videos">` +
        CARD('/watch-movie-1', 'Film One') +
        CARD('/watch-series-1', 'Series One') +
        `</ul>`
    )
    .persist();

  // ---- search ----
  nock(BASE)
    .get('/search.php')
    .query(true)
    .reply(200, `<ul id="pm-grid">${CARD('/movie-2', 'Film Two')}</ul>`)
    .persist();

  // ---- movie page (with filemoon embedUrl) ----
  nock(BASE)
    .get('/movie-1')
    .reply(
      200,
      `<h1 itemprop="name">Film One</h1>` +
        `<meta property="og:image" content="/p1.jpg">` +
        `<meta property="og:description" content="Plot one">` +
        `<link itemprop="embedUrl" href="https://filemoon.sx/e/abc123">`
    )
    .persist();

  // ---- series page: anchors listed newest-first, load() reverses ----
  nock(BASE)
    .get('/series-1')
    .reply(
      200,
      `<h1 itemprop="name">Series One</h1>` +
        `<meta property="og:image" content="/s.jpg">` +
        `<meta property="og:description" content="Series plot">` +
        `<div id="Season0">` +
        `<a href="/ep-2" title="الحلقة 2">e2</a>` +
        `<a href="/ep-1" title="الحلقة 1">e1</a>` +
        `</div>`
    )
    .persist();

  // ---- xtgo detail page -> player page -> vidspeed server -> direct m3u8 ----
  nock(BASE)
    .get('/movie-xtgo')
    .reply(
      200,
      `<h1 itemprop="name">Film Xtgo</h1>` +
        `<meta property="og:image" content="/px.jpg">` +
        `<div id="BiBplayer"><a class="xtgo" href="/player-1">watch</a></div>`
    )
    .persist();
  nock(BASE)
    .get('/player-1')
    .reply(200, `<div class="embeding"><ul><li data-embed="https://vidspeed.example/e/1"></li></ul></div>`)
    .persist();
  nock('https://vidspeed.example')
    .get('/e/1')
    .reply(
      200,
      `<html><body><script>var x={file:"https://cdn.example.com/v/master.m3u8"};</script></body></html>`
    )
    .persist();
  nock('https://cdn.example.com').get('/v/master.m3u8').reply(200, '#EXTM3U').persist();

  // ---- filemoon embed (player-sources HTML, as in the Egydead test) ----
  nock('https://filemoon.sx')
    .get('/e/abc123')
    .reply(
      200,
      '<html><body><script>var player={sources:[{file:"https://filemoon.sx/v/abc/master.m3u8"}]};</script></body></html>'
    )
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('elifScraper', () => {
  it('is flagged requiresCloudflare and registered as ElifNewsProvider/ar', () => {
    expect(elifScraper.id).toBe('ElifNewsProvider');
    expect(elifScraper.language).toBe('ar');
    expect(elifScraper.requiresCloudflare).toBe(true);
    expect(elifScraper.types).toEqual(['Movie', 'TvSeries', 'Anime']);
  });

  it('getMainPage returns movie + series cards', async () => {
    const main = await elifScraper.getMainPage?.(1);
    expect(main).toHaveLength(2);
    expect(main?.[0]).toMatchObject({ name: 'Film One', provider: 'ElifNewsProvider', type: 'Movie' });
    expect(main?.[1]).toMatchObject({ type: 'TvSeries' });
    expect(main?.[0]?.url).toBe('https://n.elif.news/watch-movie-1');
  });

  it('search returns cards', async () => {
    const results = await elifScraper.search('two');
    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe('Film Two');
  });

  it('load resolves a movie', async () => {
    const loaded = await elifScraper.load('https://n.elif.news/movie-1');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('Film One');
    expect(loaded.description).toBe('Plot one');
    expect(loaded.data).toBe('https://n.elif.news/movie-1');
  });

  it('load reverses series episodes with index+1 numbering', async () => {
    const loaded = await elifScraper.load('https://n.elif.news/series-1');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.[0]).toMatchObject({ season: 1, episode: 1 });
    expect(loaded.episodes?.[0]?.data).toContain('/ep-1');
    expect(loaded.episodes?.[1]).toMatchObject({ season: 1, episode: 2 });
  });

  it('loadLinks routes the embedUrl through extractStream', async () => {
    const streams = await elifScraper.loadLinks('https://n.elif.news/movie-1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('ElifNewsProvider');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });

  it('loadLinks resolves the xtgo server chain to a direct m3u8', async () => {
    const streams = await elifScraper.loadLinks('https://n.elif.news/movie-xtgo');
    expect(streams).toHaveLength(1);
    expect(streams[0]).toMatchObject({
      url: 'https://cdn.example.com/v/master.m3u8',
      type: 'hls',
      provider: 'ElifNewsProvider',
    });
    expect(streams[0]?.headers.Referer).toBe('https://vidspeed.example/');
  });
});
