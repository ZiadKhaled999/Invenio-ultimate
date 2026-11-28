import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { aflaamScraper } from '../../src/providers/Arabic/Aflaam.js';
import { alooyScraper, __resetAlooyDomainForTests } from '../../src/providers/Arabic/Alooy.js';
import { syriaScraper } from '../../src/providers/Arabic/Syria.js';
import { dimaToonScraper } from '../../src/providers/Arabic/DimaToon.js';
import { tunScraper } from '../../src/providers/Arabic/Tun.js';
import { akwamScraper } from '../../src/providers/Arabic/Akwam.js';
import { ceeScraper } from '../../src/providers/Arabic/Cee.js';
import { eishkScraper } from '../../src/providers/Arabic/Eishk.js';
import { gessehScraper } from '../../src/providers/Arabic/Eseek.js';
import { lodyScraper } from '../../src/providers/Arabic/Lody.js';
import { youtubeArScraper } from '../../src/providers/Arabic/YoutubeAr.js';

const b64 = (s: string): string => Buffer.from(s, 'utf-8').toString('base64');

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  __resetAlooyDomainForTests();

  // ---- Aflaam ----
  const aflaamCard =
    '<div class="item"><a class="box" href="/movie/1"></a><h3 class="entry-title">Film One</h3><picture><img src="/p1.jpg"></picture></div>';
  nock('https://aflaam.com').get('/search').query(true).reply(200, aflaamCard).persist();
  nock('https://aflaam.com').get('/series').reply(200, aflaamCard).persist();
  nock('https://aflaam.com')
    .get('/movie/1')
    .reply(
      200,
      '<h1 class="font-size-44">Film One</h1>' +
        '<a class="movie-poster"><img src="/p1.jpg"></a>' +
        '<div id="movie-tab-2"><div class="widget-body"><p>Plot one</p></div></div>' +
        '<div class="movie-container"><div class="d-flex">سنة الإنتاج : 2023</div></div>' +
        '<div class="qualities"><a class="link-show" href="/watch/1">w</a></div>',
    )
    .persist();
  nock('https://aflaam.com')
    .get('/watch/1')
    .reply(200, '<video id="player"><source src="http://cdn/aflaam720.mp4" size="720"></video>')
    .persist();
  nock('https://aflaam.com')
    .get('/series/9')
    .reply(
      200,
      '<h1 class="font-size-44">Series Nine</h1><div id="movie-tab-1">' +
        '<div class="entry-box-3"><a href="/ep/1"><h3 class="entry-title">1 First</h3><span class="font-size-50">1</span></a></div>' +
        '<div class="entry-box-3"><a href="/ep/2"><h3 class="entry-title">2 Second</h3><span class="font-size-50">2</span></a></div>' +
        '</div>',
    )
    .persist();

  // ---- Alooy ----
  nock('https://fitnur.com')
    .get('/alooytv')
    .reply(200, '<html><a href="https://n.alooytv14.xyz/">go</a></html>')
    .persist();
  const alooyCard =
    '<div><div class="movie-title"><h3><a href="/w/1">Show One</a></h3></div><img class="lazy" data-src="http://cdn/p1.jpg"></div>';
  for (const p of ['/tv-series.html', '/genre/ramadan-kleeji-2026.html', '/genre/ramadan-arabi-2026.html', '/genre/turki.html', '/genre/farisi.html']) {
    nock('https://n.alooytv14.xyz').get(p).reply(200, `<div class="movie-container">${alooyCard}</div>`).persist();
  }
  nock('https://n.alooytv14.xyz').get('/search').query(true).reply(200, `<div class="movie-container">${alooyCard}</div>`).persist();
  nock('https://n.alooytv14.xyz')
    .get('/w/1')
    .reply(
      200,
      '<h1>Show One</h1><div class="tab-content"><div class="col-md-3"><img src="http://cdn/p1.jpg"></div>' +
        '<div class="col-md-9"><p>Desc</p></div></div><div class="season"><a class="btn-ep" href="/e/1">الحلقة 1</a></div>',
    )
    .persist();
  nock('https://n.alooytv14.xyz').get('/e/1').reply(200, '<video><source src="http://cdn/alooy1.mp4"></video>').persist();

  // ---- Syria ----
  nock('https://d.syrlive.com')
    .get('/')
    .reply(
      200,
      '<div class="match-container"><div class="right-team"><span class="team-name">Real</span><img data-src="http://cdn/r.png"></div>' +
        '<div class="left-team"><span class="team-name">Barca</span></div><div class="result">VS</div><a href="/matches/1">m</a></div>' +
        '<div class="AY-PItem"><div class="AY-PostTitle"><a href="/news/1">News One</a></div><img data-src="http://cdn/n1.jpg"></div>',
    )
    .persist();
  nock('https://www.syrlive.com')
    .get('/')
    .query(true)
    .reply(200, '<div class="AY-PItem"><div class="AY-PostTitle"><a href="/news/1">News One</a></div><img data-src="http://cdn/n1.jpg"></div>')
    .persist();
  nock('https://www.syrlive.com')
    .get('/matches/1')
    .reply(
      200,
      '<div class="EntryTitle">Real vs Barca</div><meta property="og:image" content="http://cdn/m1.jpg">' +
        '<div class="AY-MatchInfo"><table><tr><th>البطولة</th><td>الدوري</td></tr></table></div>' +
        '<div class="entry-content"><iframe src="https://player.syria-player.live/p/1"></iframe></div>',
    )
    .persist();
  nock('https://player.syria-player.live')
    .get('/p/1')
    .reply(200, `x AlbaPlayerControl('${b64('http://cdn/x.m3u8')}') y`)
    .persist();

  // ---- DimaToon ----
  nock('https://www.dima-toon.com')
    .get('/')
    .reply(
      200,
      '<div id="cartoon-list"><div class="cartoon-item"><a href="/series/7"><p>Toon Seven</p><img src="http://cdn/t7.jpg"></a></div></div>' +
        '<div id="cartoon-episodes-container"><div class="episode-card"><a href="/cartoon-episode/8"><p>Ep Eight</p></a></div></div>',
    )
    .persist();
  nock('https://www.dima-toon.com')
    .get('/')
    .query(true)
    .reply(
      200,
      '<article class="eael-grid-post"><a class="eael-grid-post-link" href="/series/7">Toon Seven</a><img data-src="http://cdn/t7.jpg"></article>',
    )
    .persist();
  nock('https://www.dima-toon.com')
    .get('/cartoon-episode/8')
    .reply(
      200,
      '<h1 class="xpro-post-title">Ep Eight</h1><video class="easy-video-player"><source src="http://cdn/dt8.mp4"></video>',
    )
    .persist();
  nock('https://www.dima-toon.com')
    .get('/series/7')
    .reply(
      200,
      '<h1 class="anime-title">Toon Seven</h1><div class="cartoon-image"><img src="http://cdn/t7.jpg"></div>' +
        '<div class="brief-story"><p>Fun</p></div><div class="episodes-grid"><div class="episode-box"><a href="/cartoon-episode/8">الحلقة 8</a></div></div>',
    )
    .persist();

  // ---- Tun (Blogger JSON) ----
  const tunFeed = {
    feed: {
      entry: [
        {
          title: { $t: 'Film A' },
          link: [{ rel: 'alternate', href: 'https://ttunflix.blogspot.com/2024/01/film-a.html' }],
          'media$thumbnail': { url: 'https://x/s72-c/img.jpg' },
          content: { $t: '' },
        },
      ],
    },
  };
  nock('https://ttunflix.blogspot.com').get('/feeds/posts/default').query(true).reply(200, tunFeed).persist();
  nock('https://ttunflix.blogspot.com')
    .get('/2024/01/film-a.html')
    .reply(200, '<h1 class="entry-title">Film A</h1><a href="/p/player1.html">watch</a>')
    .persist();
  nock('https://ttunflix.blogspot.com')
    .get('/p/player1.html')
    .reply(200, '<html>play https://video.wixstatic.com/video/abc123/file.mp4 end</html>')
    .persist();

  // ---- Akwam ----
  const akwamCard =
    '<div class="col-lg-auto col-md-4 col-6"><h3 class="entry-title"><a href="/movie/5">Film Five</a></h3>' +
    '<a href="/movie/5"><img data-src="http://cdn/f5.jpg"></a></div>';
  nock('https://ak.sv').get(/^\/(movies|series|shows)/).query(true).reply(200, akwamCard).persist();
  nock('https://ak.sv').get('/search').query(true).reply(200, akwamCard).persist();
  nock('https://ak.sv')
    .get('/movie/5')
    .reply(200, '<h1 class="entry-title">Film Five</h1><meta name="description" content="Nice film">')
    .persist();
  nock('https://ak.sv')
    .get('/episode/9')
    .reply(200, '<a class="link-show" href="/watch/9">w</a>')
    .persist();
  nock('https://ak.sv')
    .get('/watch/9')
    .reply(200, '<source src="http://cdn/ak9.mp4" size="1080p">')
    .persist();

  // ---- Cee (JSON API) ----
  nock('https://cee.buzz')
    .get('/api/android/newlyVideosItems/level/0/offset/12/page/1/')
    .reply(200, [{ nb: '101', en_title: 'Cee Film', imgObjUrl: 'http://cdn/c1.jpg', kind: 1 }])
    .persist();
  nock('https://cee.buzz')
    .get('/api/android/AdvancedSearch')
    .query(true)
    .reply(200, (uri: string) =>
      uri.includes('type=movies')
        ? [{ nb: '101', en_title: 'Cee Film', imgObjUrl: 'http://cdn/c1.jpg', kind: 1 }]
        : [{ nb: '202', en_title: 'Cee Series', imgObjUrl: 'http://cdn/c2.jpg', kind: 2 }],
    )
    .persist();
  nock('https://cee.buzz')
    .get('/api/android/allVideoInfo/id/101')
    .reply(200, {
      nb: '101', en_title: 'Cee Film', imgObjUrl: 'http://cdn/c1.jpg', kind: 1,
      year: '2022', ar_content: 'desc', translations: [{ file: 'http://cdn/s1.srt', name: 'Arabic' }],
    })
    .persist();
  nock('https://cee.buzz')
    .get('/api/android/allVideoInfo/id/202')
    .reply(200, { nb: '202', en_title: 'Cee Series', imgObjUrl: 'http://cdn/c2.jpg', kind: 2 })
    .persist();
  nock('https://cee.buzz')
    .get('/api/android/videoSeason/id/202')
    .reply(200, [{ nb: '301', en_title: 'E1', imgObjUrl: 'p', episodeNummer: '1', season: '1' }])
    .persist();
  nock('https://cee.buzz')
    .get('/api/android/transcoddedFiles/id/101')
    .reply(200, [{ videoUrl: 'http://cdn/c101_720.mp4', resolution: '720p' }])
    .persist();

  // ---- Eishk ----
  nock('https://3esk.onl')
    .get('/search/test/')
    .reply(
      200,
      `<ul class="search-page"><li class="type_item_box"><a class="type_item" data-clse="${b64('/movies/3')}" title="Film Three"><img data-image="http://cdn/e3.jpg"></a></li></ul>`,
    )
    .persist();
  nock('https://3esk.onl')
    .get('/movies/3')
    .reply(
      200,
      '<form action="https://3esk.onl/watch1"><input type="hidden" name="a" value="1"><button class="single-watch-btn" name="go" value="1">w</button></form>' +
        '<div class="single_info"><h1 class="title">Film Three مترجم</h1></div>' +
        '<div class="poster-wrapper"><img src="http://cdn/e3.jpg"></div>' +
        '<div class="description"><span data-nosnippet>Story</span></div>',
    )
    .persist();
  nock('https://3esk.onl')
    .post('/watch1')
    .reply(200, 'var myUrl = "https://3esk.onl/go2"; myInput.value = "NEWS123";')
    .persist();
  nock('https://3esk.onl')
    .post('/go2')
    .reply(200, '<iframe src="https://3esk.onl/embed/1/xyz"></iframe>')
    .persist();
  nock('https://3esk.onl')
    .get('/embed/1/xyz')
    .reply(200, 'play http://cdn/e1.m3u8 end')
    .persist();
  nock('https://3esk.onl').get(/\/embed\/[2-5]\/xyz/).reply(200, 'nothing here').persist();

  // ---- Eseek (Gesseh) ----
  nock('https://qeseh.net')
    .get('/')
    .query(true)
    .reply(
      200,
      '<article class="post"><a href="https://qeseh.net/movies/4"><div class="title">Film Four</div><img data-src="http://cdn/g4.jpg"></a></article>',
    )
    .persist();
  nock('https://qeseh.net')
    .get('/movies/4')
    .reply(
      200,
      '<div class="info"><h1>Film Four</h1></div><div class="cover"><div class="img" style="background:url(\'http://cdn/g4c.jpg\')"></div></div>' +
        `<div class="story">A story</div><a class="fullscreen-clickable" href="https://player.example/w?post=${b64(JSON.stringify({ servers: [{ name: 'express', id: 'http://cdn/g4.mp4' }], backUrl: 'https://qeseh.net/movies/4' }))}">x</a>`,
    )
    .persist();
  nock('https://player.example').get('/w').query(true).reply(200, '<html><ul class="serversList"></ul></html>').persist();

  // ---- Lody ----
  nock('https://lodynet.watch')
    .get('/')
    .reply(
      200,
      '<div class="IndexNewlyField"><div class="IndexFieldTitle"><a>New</a></div>' +
        '<div class="ItemNewlyField"><a href="/m/1"></a><div class="NewlyTitle">Film L1</div><div class="NewlyCover" data-src="http://cdn/l1.jpg"></div></div></div>',
    )
    .persist();
  nock('https://lodynet.watch')
    .get('/wp-content/themes/Lodynet2020/Api/RequestSearch.php')
    .query(true)
    .reply(200, ['meta', [{ Title: 'Show L', Url: '/s/2', Cover: 'http://cdn/l2.jpg' }]])
    .persist();
  nock('https://lodynet.watch')
    .get('/s/2')
    .reply(200, '<div id="CoverSingle" data-src="http://cdn/l2b.jpg"></div>')
    .persist();
  nock('https://lodynet.watch')
    .get('/m/1')
    .reply(
      200,
      '<h1 id="PrimaryTitle">Film L1</h1><div id="ContentDetails"><p>Desc L</p></div>' +
        '<div id="CoverSingle" data-src="http://cdn/l1.jpg"></div><div id="DateDetails" content="2021-05-01"></div>',
    )
    .persist();
  nock('https://lodynet.watch')
    .get('/e/5')
    .reply(
      200,
      '<script>SeoData.Id = 55; "TokenVidlo": "?t=abc"; ' +
        `ServersWatch: [{"Name":"vidlo fast","Embed":"${b64('https://vidlo.example/e/1')}","Id":null,"Encrypted":false}]</script>`,
    )
    .persist();
  nock('https://vidlo.example')
    .get('/e/1')
    .query(true)
    .reply(200, 'junk sources: [{file: "http://cdn/l5_720.mp4", label: "720p"}] tail')
    .persist();

  // ---- YoutubeAr ----
  const ytSearchHtml =
    '<html><body><script>var ytInitialData = {"contents":{"x":[{"videoRenderer":{"videoId":"dQw4w9WgXcQ",' +
    '"title":{"simpleText":"Never"},"thumbnail":{"thumbnails":[{"url":"//i.ytimg.com/x.jpg"}]}}}]}};</script></body></html>';
  nock('https://www.youtube.com').get('/results').query(true).reply(200, ytSearchHtml).persist();
  const ytWatchHtml =
    '<html><body><script>var ytInitialPlayerResponse = {"videoDetails":{"title":"Never","shortDescription":"d",' +
    '"thumbnail":{},"isLiveContent":false},"streamingData":{"formats":[{"itag":18,"url":"http://cdn/yt18.mp4","qualityLabel":"360p"}]}};</script></body></html>';
  nock('https://www.youtube.com').get('/watch').query(true).reply(200, ytWatchHtml).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('Arabic Batch A providers', () => {
  it('Aflaam: search / series load / loadLinks', async () => {
    const results = await aflaamScraper.search('one');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.provider).toBe('Aflaam');
    const series = await aflaamScraper.load('https://aflaam.com/series/9');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes).toHaveLength(2);
    const streams = await aflaamScraper.loadLinks('https://aflaam.com/movie/1');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.quality).toBe('720p');
  });

  it('Alooy: main / search / load / loadLinks', async () => {
    const main = await alooyScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(5);
    const results = await alooyScraper.search('one');
    expect(results[0]?.provider).toBe('AlooyTvProvider');
    const loaded = await alooyScraper.load('https://n.alooytv14.xyz/w/1');
    expect(loaded.episodes).toHaveLength(1);
    const streams = await alooyScraper.loadLinks('https://n.alooytv14.xyz/e/1');
    expect(streams[0]?.url).toBe('http://cdn/alooy1.mp4');
  });

  it('Syria: main has Live + Movie / loadLinks decodes Alba payload', async () => {
    const main = await syriaScraper.getMainPage?.(1);
    expect((main ?? []).map((r) => r.type)).toContain('Live');
    const loaded = await syriaScraper.load('https://www.syrlive.com/matches/1');
    expect(loaded.type).toBe('Live');
    const streams = await syriaScraper.loadLinks('https://www.syrlive.com/matches/1');
    expect(streams[0]?.url).toBe('http://cdn/x.m3u8');
    expect(streams[0]?.type).toBe('hls');
  });

  it('DimaToon: main / search / series load / direct loadLinks', async () => {
    const main = await dimaToonScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(2);
    const results = await dimaToonScraper.search('toon');
    expect(results[0]?.url).toBe('https://www.dima-toon.com/series/7');
    const series = await dimaToonScraper.load('https://www.dima-toon.com/series/7');
    expect(series.episodes?.[0]?.episode).toBe(8);
    const streams = await dimaToonScraper.loadLinks('https://www.dima-toon.com/cartoon-episode/8');
    expect(streams[0]?.url).toBe('http://cdn/dt8.mp4');
  });

  it('Tun: feed search / wixstatic movie load + 4-quality loadLinks', async () => {
    const results = await tunScraper.search('film');
    expect(results[0]?.provider).toBe('tunProvider');
    expect(results[0]?.poster).toBe('https://x/w400/img.jpg');
    const loaded = await tunScraper.load('https://ttunflix.blogspot.com/2024/01/film-a.html');
    expect(loaded.type).toBe('Movie');
    const streams = await tunScraper.loadLinks(loaded.data);
    expect(streams).toHaveLength(4);
    expect(streams[0]?.quality).toBe('1080p');
  });

  it('Akwam: search / movie load / watch-page loadLinks', async () => {
    const results = await akwamScraper.search('five');
    expect(results[0]?.type).toBe('Movie');
    const loaded = await akwamScraper.load('https://ak.sv/movie/5#http://cdn/f5.jpg');
    expect(loaded.type).toBe('Movie');
    expect(loaded.poster).toBe('http://cdn/f5.jpg');
    const streams = await akwamScraper.loadLinks('https://ak.sv/episode/9');
    expect(streams[0]?.quality).toBe('1080p');
  });

  it('Cee: main / interleaved search / series load / links+subs', async () => {
    const main = await ceeScraper.getMainPage?.(1);
    expect(main?.[0]?.provider).toBe('CeeProvider');
    const results = await ceeScraper.search('cee');
    expect(results).toHaveLength(2);
    const series = await ceeScraper.load('https://cee.buzz/v/202');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes?.[0]?.name).toContain('الموسم 1');
    const streams = await ceeScraper.loadLinks('101');
    expect(streams[0]?.quality).toBe('720p');
    expect(streams[0]?.subtitles[0]?.url).toBe('http://cdn/s1.srt');
  });

  it('Eishk: base64 search / movie load / multi-step loadLinks', async () => {
    const results = await eishkScraper.search('test');
    expect(results[0]?.url).toBe('https://3esk.onl/movies/3');
    const loaded = await eishkScraper.load('https://3esk.onl/movies/3');
    expect(loaded.title).toBe('Film Three');
    const streams = await eishkScraper.loadLinks('https://3esk.onl/movies/3');
    expect(streams).toHaveLength(1);
    expect(streams[0]?.type).toBe('hls');
  });

  it('Eseek: search / movie load / express-server loadLinks', async () => {
    const results = await gessehScraper.search('four');
    expect(results[0]?.provider).toBe('GessehProvider');
    const loaded = await gessehScraper.load('https://qeseh.net/movies/4');
    expect(loaded.poster).toBe('http://cdn/g4c.jpg');
    const streams = await gessehScraper.loadLinks('https://qeseh.net/movies/4');
    expect(streams[0]?.url).toBe('http://cdn/g4.mp4');
  });

  it('Lody: main / search poster harvest / movie load / vidlo loadLinks', async () => {
    const main = await lodyScraper.getMainPage?.(1);
    expect((main ?? []).length).toBeGreaterThan(0);
    const results = await lodyScraper.search('lody');
    expect(results[0]?.poster).toBe('http://cdn/l2b.jpg');
    const loaded = await lodyScraper.load('https://lodynet.watch/m/1');
    expect(loaded.year).toBe(2021);
    const streams = await lodyScraper.loadLinks('https://lodynet.watch/e/5');
    expect(streams[0]?.quality).toBe('720p');
    expect(streams[0]?.type).toBe('mp4');
  });

  it('YoutubeAr: relabeled search / video load / itag loadLinks', async () => {
    const results = await youtubeArScraper.search('never');
    expect(results[0]?.provider).toBe('YoutubeAr');
    expect(results[0]?.language).toBe('ar');
    const loaded = await youtubeArScraper.load('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(loaded.title).toBe('Never');
    const streams = await youtubeArScraper.loadLinks('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(streams[0]?.provider).toBe('YoutubeAr');
    expect(streams[0]?.url).toBe('http://cdn/yt18.mp4');
  });
});
