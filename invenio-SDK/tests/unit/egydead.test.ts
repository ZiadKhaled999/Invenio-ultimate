import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { egydeadScraper } from '../../src/providers/Arabic/Egydead.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://tv10.egydead.live';

const CARD = (href: string, title: string): string =>
  `<li class="movieItem"><a href="${href}"></a><h1 class="BottomTitle">${title}</h1><img src="/p.jpg"></li>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  // ---- main page: pinned + one section ----
  nock(BASE)
    .get('/')
    .reply(
      200,
      `<div class="pin-posts-list"><h1 class="TitleMaster"><em>المميز</em></h1><ul>` +
        CARD('/film/1', 'Film One') +
        `</ul></div>` +
        `<section class="main-section"><h1 class="TitleMaster"><em>أفلام</em></h1><ul>` +
        CARD('/serie/1', 'Series One') +
        `</ul></section>`
    )
    .persist();

  // ---- search ----
  nock(BASE)
    .get('/')
    .query(true)
    .reply(200, `<ul class="posts-list">${CARD('/film/2', 'Film Two')}</ul>`)
    .persist();

  // ---- movie page ----
  nock(BASE)
    .get('/film/1')
    .reply(
      200,
      `<meta property="og:title" content="Film One">` +
        `<meta property="og:image" content="/p1.jpg">` +
        `<div class="singleStory">Plot one</div>` +
        `<div class="LeftBox"><li><span>السنه</span><a>2023</a></li></div>`
    )
    .persist();

  // ---- series entry: two seasons ----
  nock(BASE)
    .get('/serie/1')
    .reply(
      200,
      `<meta property="og:title" content="Series One">` +
        `<meta property="og:image" content="/s.jpg">` +
        `<div class="singleStory">Series plot</div>` +
        `<div class="seasons-list"><ul><li class="movieItem"><a href="/season/1">s1</a></li>` +
        `<li class="movieItem"><a href="/season/2">s2</a></li></ul></div>`
    )
    .persist();
  for (const [seasonPath, seasonTitle, epNum] of [
    ['/season/1', 'الموسم 1', 1],
    ['/season/2', 'الموسم 2', 2],
  ] as Array<[string, string, number]>) {
    nock(BASE)
      .get(seasonPath)
      .reply(
        200,
        `<meta property="og:title" content="${seasonTitle}">` +
          `<div class="EpsList"><ul><li><a href="/episode/${epNum}" title="حلقة ${epNum}">حلقة ${epNum}</a></li></ul></div>`
      )
      .persist();
  }

  // ---- watch page: warm-up GET + View=1 POST with a filemoon embed ----
  nock(BASE).get('/episode/1').reply(200, '<html>warm</html>').persist();
  nock(BASE)
    .post('/episode/1')
    .query({ view: 'watch' })
    .reply(
      200,
      `<ul class="donwload-servers-list"><li><span class="ser-name">Filemoon</span>` +
        `<a class="ser-link" href="https://filemoon.sx/e/abc123">w</a></li></ul>`
    )
    .persist();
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

describe('egydeadScraper (Batch D CF pilot)', () => {
  it('is flagged requiresCloudflare and registered as EgyDead/ar', () => {
    expect(egydeadScraper.id).toBe('EgyDead');
    expect(egydeadScraper.language).toBe('ar');
    expect(egydeadScraper.requiresCloudflare).toBe(true);
    expect(egydeadScraper.types).toEqual(['Movie', 'TvSeries']);
  });

  it('getMainPage flattens pinned + section cards', async () => {
    const main = await egydeadScraper.getMainPage?.(1);
    expect(main).toHaveLength(2);
    expect(main?.[0]).toMatchObject({ name: 'Film One', provider: 'EgyDead' });
    expect(main?.[0]?.url).toBe('https://tv10.egydead.live/film/1');
  });

  it('search returns cards', async () => {
    const results = await egydeadScraper.search('two');
    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe('Film Two');
  });

  it('load resolves a /film/ movie with year', async () => {
    const loaded = await egydeadScraper.load('https://tv10.egydead.live/film/1');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('Film One');
    expect(loaded.year).toBe(2023);
    expect(loaded.data).toBe('https://tv10.egydead.live/film/1');
  });

  it('load discovers seasons and episodes', async () => {
    const loaded = await egydeadScraper.load('https://tv10.egydead.live/serie/1');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.map((e) => e.season).sort()).toEqual([1, 2]);
    expect(loaded.episodes?.[0]?.data).toContain('/episode/');
  });

  it('loadLinks posts View=1 and routes the embed through extractStream', async () => {
    const streams = await egydeadScraper.loadLinks('https://tv10.egydead.live/episode/1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('EgyDead');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });
});
