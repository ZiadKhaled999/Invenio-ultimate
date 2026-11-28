import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { anim3rbScraper } from '../../src/providers/Arabic/Anim3rb.js';
import { cfCookies } from '../../src/cloudflare/cookies.js';

const BASE = 'https://anime3rb.com';

const CARD = (href: string, title: string, num: string): string =>
  `<a class="video-card" href="${href}"><h3 class="title-name">${title}</h3>` +
  `<img src="/img/p.jpg"><p class="number">${num}</p></a>`;

const LANDING =
  `<script src="/js/livewire.min.js" data-csrf="csrf123"></script>` +
  `<form wire:id="abc" wire:snapshot="{&quot;data&quot;:{}}"></form>` +
  `<div><div><div><h2>الأنميات المثبتة</h2><div class="glide">` +
  `<div class="glide__slide">${CARD('/anime/naruto', 'ناروتو بترجمة عربي', 'الحلقة 12')}</div>` +
  `<div class="glide__slide">${CARD('/anime/bleach', 'بليتش', 'الحلقة 3')}</div>` +
  `<div class="glide__slide glide__slide--clone">${CARD('/anime/clone', 'مكرر', 'الحلقة 1')}</div>` +
  `</div></div></div></div>` +
  `<div id="videos">${CARD('/anime/op', 'ون بيس', 'الحلقة 100')}</div>` +
  `<div><div><div><h3>آخر الأنميات المضافة</h3><div class="glide">` +
  `<div class="glide__slide">${CARD('/anime/aot', 'هجوم العمالقة', 'الحلقة 7')}</div>` +
  `</div></div></div></div>`;

const SEARCH_HTML =
  `<a class="simple-title-card" href="/anime/film-x"><h4>فيلم القلعة</h4>` +
  `<img src="/img/f.jpg"><span class="badge">Movie</span></a>` +
  `<a class="simple-title-card" href="/anime/naruto"><h4>ناروتو</h4>` +
  `<img src="/img/n.jpg"><span class="badge">مسلسل</span></a>`;

const SERIES_HTML =
  `<h1>ناروتو الحلقة 5</h1><img alt="بوستر ناروتو" src="/img/n.jpg">` +
  `<p class="synopsis">قصة النينجا</p><div class="video-list">` +
  `<a href="/ep/1"><div class="video-data"><span>الحلقة 1</span><span>البداية</span></div>` +
  `<img src="/e1.jpg"></a>` +
  `<a href="/ep/2"><div class="video-data"><span>الحلقة 2</span><span>القتال</span></div>` +
  `<img src="/e2.jpg"></a></div>`;

const MOVIE_HTML =
  `<h1>فيلم القلعة</h1><img alt="بوستر الفيلم" src="/img/f.jpg">` + `<p class="synopsis">ملخص الفيلم</p>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  cfCookies.clear();

  nock(BASE).get('/').reply(200, LANDING).persist();
  nock(BASE)
    .post('/livewire/update')
    .reply(200, { components: [{ effects: { html: SEARCH_HTML } }] })
    .persist();

  nock(BASE).get('/anime/naruto').reply(200, SERIES_HTML).persist();
  nock(BASE).get('/anime/film-x').reply(200, MOVIE_HTML).persist();

  // Generic filemoon embed routed through extractStream.
  nock(BASE)
    .get('/ep/1')
    .reply(200, '<html><body><iframe src="https://filemoon.sx/e/abc123"></iframe></body></html>')
    .persist();
  nock('https://filemoon.sx')
    .get('/e/abc123')
    .reply(
      200,
      '<html><body><script>var player={sources:[{file:"https://filemoon.sx/v/abc/master.m3u8"}]};</script></body></html>'
    )
    .persist();

  // Vid3rb inline path: escaped player URL + video_sources JSON.
  nock(BASE)
    .get('/ep/2')
    .reply(
      200,
      '<html><body><script>var u="https:\\/\\/video.vid3rb.com\\/player\\/xyz789";</script></body></html>'
    )
    .persist();
  nock('https://video.vid3rb.com')
    .get('/player/xyz789')
    .reply(
      200,
      'var video_sources = [{"src":"https://cdn.example.com/v720.mp4","label":"720p","premium":"false"},' +
        '{"src":"https://cdn.example.com/vip.mp4","label":"1080p","premium":"true"}];'
    )
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('anim3rbScraper', () => {
  it('is flagged requiresCloudflare and registered as Anime3rb/ar', () => {
    expect(anim3rbScraper.id).toBe('Anime3rb');
    expect(anim3rbScraper.language).toBe('ar');
    expect(anim3rbScraper.requiresCloudflare).toBe(true);
    expect(anim3rbScraper.types).toEqual(['Anime']);
  });

  it('getMainPage flattens pinned + latest + added, excluding clones', async () => {
    const main = await anim3rbScraper.getMainPage?.(1);
    expect(main).toHaveLength(4);
    expect(main?.[0]).toMatchObject({ name: 'ناروتو', provider: 'Anime3rb' });
    expect(main?.[0]?.url).toBe('https://anime3rb.com/anime/naruto');
    expect(main?.map((r) => r.name)).not.toContain('مكرر');
  });

  it('search posts the Livewire query and maps movie badges', async () => {
    const results = await anim3rbScraper.search('naruto');
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ name: 'فيلم القلعة', type: 'Movie' });
    expect(results[1]).toMatchObject({ name: 'ناروتو', type: 'Anime' });
  });

  it('load strips the episode suffix and reverses .video-list into episodes', async () => {
    const loaded = await anim3rbScraper.load('https://anime3rb.com/anime/naruto');
    expect(loaded.type).toBe('Anime');
    expect(loaded.title).toBe('ناروتو');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes?.[0]).toMatchObject({ season: 1, episode: 2 });
    expect(loaded.episodes?.[0]?.data).toContain('/ep/2');
  });

  it('load without .video-list anchors resolves a Movie', async () => {
    const loaded = await anim3rbScraper.load('https://anime3rb.com/anime/film-x');
    expect(loaded.type).toBe('Movie');
    expect(loaded.title).toBe('فيلم القلعة');
  });

  it('loadLinks routes a filemoon embed through extractStream', async () => {
    const streams = await anim3rbScraper.loadLinks('https://anime3rb.com/ep/1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.provider).toBe('Anime3rb');
    expect(streams[0]?.url).toBe('https://filemoon.sx/v/abc/master.m3u8');
  });

  it('loadLinks parses vid3rb video_sources and skips premium', async () => {
    const streams = await anim3rbScraper.loadLinks('https://anime3rb.com/ep/2');
    expect(streams).toHaveLength(1);
    expect(streams[0]).toMatchObject({
      url: 'https://cdn.example.com/v720.mp4',
      quality: '720p',
      provider: 'Anime3rb',
    });
  });
});
