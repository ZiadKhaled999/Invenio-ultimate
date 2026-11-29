import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { wcoflixScraper } from '../../src/providers/Multi/Wcoflix.js';

const MAIN_HTML = `<html><body><div class="recent-release-main"><div id="sidebar_right">
<ul class="items"><li><div class="img"><img src="/img/c1.jpg"/></div>
<div class="recent-release-episodes"><a href="https://www.wcoforever.net/anime/show-one">Show One Episode 1</a></div>
</li></ul></div></div></body></html>`;

const SEARCH_HTML = `<html><body><ul class="items"><li><div class="img"><img src="/img/c2.jpg"/></div>
<div class="recent-release-episodes"><a href="https://www.wcoforever.net/anime/show-two">Show Two Episode 1</a></div>
</li></ul></body></html>`;

const LOAD_HTML = `<html><body>
<h2><span class="film-name">Show One</span></h2>
<div id="sidebar_cat"><img class="img5" src="/img/poster.jpg"/><p>A cartoon.</p></div>
<div id="episodeList">
<a class="dark-episode-item" href="/watch/show-one-s1-e1" data-season="s1" data-lang="sub"><span>Season 1 Episode 1</span></a>
<a class="dark-episode-item" href="/watch/show-one-s1-e1-dub" data-season="s1" data-lang="dub"><span>Season 1 Episode 1</span></a>
</div></body></html>`;

const EPISODE_HTML = `<html><body><iframe src="https://filemoon.sx/e/xyz789"></iframe></body></html>`;
const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://cdn.example/w.m3u8"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://www.wcoforever.net').get('/').reply(200, MAIN_HTML).persist();
  nock('https://www.wcoflix.tv').post('/search').reply(200, SEARCH_HTML).persist();
  nock('https://www.wcoforever.net').get('/anime/show-one').reply(200, LOAD_HTML).persist();
  nock('https://www.wcoforever.net').get('/watch/show-one-s1-e1').reply(200, EPISODE_HTML).persist();
  nock('https://filemoon.sx').get('/e/xyz789').reply(200, FILEMOON_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('wcoflixScraper', () => {
  it('has the expected class id, en language and Anime/Others types', () => {
    expect(wcoflixScraper.id).toBe('Wcoflix');
    expect(wcoflixScraper.language).toBe('en');
    expect(wcoflixScraper.types).toEqual(['Anime', 'Others']);
  });

  it('getMainPage parses sidebar cards', async () => {
    const results = await wcoflixScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Show One Episode 1');
    expect(results[0].type).toBe('TvSeries');
  });

  it('search posts catara/konuara and parses cards', async () => {
    const results = await wcoflixScraper.search('show two');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Show Two Episode 1');
  });

  it('load merges sub and dub episodes', async () => {
    const loaded = await wcoflixScraper.load('https://www.wcoforever.net/anime/show-one');
    expect(loaded.title).toBe('Show One');
    expect(loaded.type).toBe('TvSeries');
    expect(loaded.episodes).toHaveLength(2);
    expect(loaded.episodes![0]).toMatchObject({ season: 1, episode: 1 });
  });

  it('loadLinks routes the episode iframe via extractStream', async () => {
    const loaded = await wcoflixScraper.load('https://www.wcoforever.net/anime/show-one');
    const streams = await wcoflixScraper.loadLinks(loaded.data, 1, 1);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe('https://cdn.example/w.m3u8');
    expect(streams[0].provider).toBe('Wcoflix');
  });
});
