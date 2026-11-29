import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { animeWorldScraper } from '../../src/providers/Multi/AnimeWorld.js';

const CARD = `<div class="item"><a class="name" href="/play/abc">One Piece</a><img src="/img/o.jpg"/></div>`;
const LIST_HTML = `<html><body><div class="film-list">${CARD}</div></body></html>`;

const LOAD_HTML = `<html><body>
<h2 class="title">One Piece</h2>
<div class="thumb"><img src="/img/t.jpg"/></div>
<div class="desc">Pirate story</div>
<dl class="meta"><dd>2024</dd></dl>
<ul class="episodes"><li class="episode"><a data-id="ep99" data-episode-num="3">E3</a></li></ul>
</body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://animeworld.ac').get('/updated').reply(200, LIST_HTML).persist();
  nock('https://animeworld.ac').get('/filter').query(true).reply(200, LIST_HTML).persist();
  nock('https://animeworld.ac').get('/play/abc').reply(200, LOAD_HTML).persist();
  nock('https://animeworld.ac').get('/ep/ep99').reply(200, LOAD_HTML).persist();
  nock('https://animeworld.ac').get('/api/episode/info').query(true).reply(200, { grabber: 'https://cdn.example/e.mp4' }).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('animeWorldScraper', () => {
  it('has the expected class id, it language and Anime type', () => {
    expect(animeWorldScraper.id).toBe('AnimeWorld');
    expect(animeWorldScraper.language).toBe('it');
    expect(animeWorldScraper.types).toEqual(['Anime']);
  });

  it('getMainPage parses film-list cards', async () => {
    const results = await animeWorldScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('One Piece');
    expect(results[0].url).toBe('https://animeworld.ac/play/abc');
  });

  it('search parses film-list cards', async () => {
    const results = await animeWorldScraper.search('piece');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('One Piece');
  });

  it('load parses data-id episodes', async () => {
    const loaded = await animeWorldScraper.load('https://animeworld.ac/play/abc');
    expect(loaded.title).toBe('One Piece');
    expect(loaded.episodes).toHaveLength(1);
    expect(loaded.episodes![0].episode).toBe(3);
    expect(loaded.episodes![0].data).toBe('ep99');
  });

  it('loadLinks resolves the grabber API to a direct mp4', async () => {
    const streams = await animeWorldScraper.loadLinks('https://animeworld.ac/ep/ep99');
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/e.mp4');
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].provider).toBe('AnimeWorld');
  });
});
