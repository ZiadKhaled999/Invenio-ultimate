import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { asia2tvScraper } from '../../src/providers/Arabic/Asia2tv.js';
import { cinemanaScraper } from '../../src/providers/Arabic/Cinemana.js';
import { myCimaScraper, __resetMyCimaForTests } from '../../src/providers/Arabic/MyCima.js';
import { phoenixScraper } from '../../src/providers/Arabic/Phoenix.js';
import { shahid4uScraper } from '../../src/providers/Arabic/Shahid4u.js';
import { brstejScraper } from '../../src/providers/Arabic/Bristeg.js';
import { krmziScraper } from '../../src/providers/Arabic/Krmzi.js';
import { tukScraper } from '../../src/providers/Arabic/Tuk.js';
import { yacinScraper, __resetYacinForTests } from '../../src/providers/Arabic/Yacin.js';
import { animercoScraper, __resetAnimercoForTests } from '../../src/providers/Arabic/Animerco.js';

const b64 = (s: string): string => Buffer.from(s, 'utf-8').toString('base64');
const BASE_KEY = 'c!xZj+N9&G@Ev@vw';

function yacinEnc(json: string, t: string): string {
  const key = Buffer.from(BASE_KEY + t, 'utf-8');
  const raw = Buffer.from(json, 'utf-8');
  const out = Buffer.alloc(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw[i]! ^ key[i % key.length]!;
  return out.toString('base64');
}

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  __resetMyCimaForTests();
  __resetYacinForTests();
  __resetAnimercoForTests();

  // ---- Asia2tv ----
  const asiaCard =
    '<div class="box-item"><div class="postmovie-photo"><a title="Drama One" href="/drama/one"></a></div>' +
    '<div class="image"><img data-src="http://cdn/a1.jpg"></div></div>';
  for (const p of ['/category/asian-drama/', '/category/asian-drama/korean/', '/category/asian-drama/japanese/', '/category/asian-movies/', '/completed-dramas/']) {
    nock('https://ww1.asia2tv.pw').get(p).reply(200, asiaCard).persist();
  }
  nock('https://ww1.asia2tv.pw').get('/').query(true).reply(200, asiaCard).persist();
  nock('https://ww1.asia2tv.pw')
    .get('/drama/one')
    .reply(
      200,
      '<h1><span class="title">Drama One</span></h1><div class="getcontent"><p>Story</p></div>' +
        '<div class="loop-episode"><a href="/watch/e2"><div class="titlepisode">الحلقة 2</div></a>' +
        '<a href="/watch/e1"><div class="titlepisode">الحلقة 1</div></a></div>',
    )
    .persist();
  nock('https://ww1.asia2tv.pw')
    .get('/watch/e1')
    .reply(200, '<ul class="server-list-menu"><li data-server="https://unknown-host.example/v/9"></li></ul>')
    .persist();

  // ---- Cinemana (JSON API) ----
  nock('https://cinemana.shabakaty.cc')
    .get('/api/android/newlyVideosItems/level/0/offset/12/page/1/')
    .reply(200, [{ nb: '11', ar_title: 'فيلم سينمانا', en_title: 'Cine Film', imgObjUrl: 'http://cdn/ci1.jpg', kind: 1 }])
    .persist();
  nock('https://cinemana.shabakaty.cc')
    .get('/api/android/AdvancedSearch')
    .query(true)
    .reply(200, (uri: string) =>
      uri.includes('type=movies')
        ? [{ nb: '11', ar_title: 'فيلم سينمانا', en_title: 'Cine Film', imgObjUrl: 'http://cdn/ci1.jpg', kind: 1 }]
        : [{ nb: '22', ar_title: 'مسلسل سينمانا', en_title: 'Cine Series', imgObjUrl: 'http://cdn/ci2.jpg', kind: 2 }],
    )
    .persist();
  nock('https://cinemana.shabakaty.cc')
    .get('/api/android/allVideoInfo/id/11')
    .reply(200, {
      nb: '11', ar_title: 'فيلم سينمانا', en_title: 'Cine Film', imgObjUrl: 'http://cdn/ci1.jpg',
      kind: 1, year: '2023', ar_content: 'قصة',
      translations: [
        { file: 'http://cdn/ci1.srt', name: 'Arabic', extention: 'srt' },
        { file: 'http://cdn/ci1.ass', name: 'Arabic', extention: 'ass' },
      ],
    })
    .persist();
  nock('https://cinemana.shabakaty.cc')
    .get('/api/android/allVideoInfo/id/22')
    .reply(200, { nb: '22', ar_title: 'مسلسل سينمانا', en_title: 'Cine Series', kind: 2 })
    .persist();
  nock('https://cinemana.shabakaty.cc')
    .get('/api/android/videoSeason/id/22')
    .reply(200, [{ nb: '33', ar_title: 'ح1', en_title: 'E1', episodeNummer: '1', season: '2' }])
    .persist();
  nock('https://cinemana.shabakaty.cc')
    .get('/api/android/transcoddedFiles/id/11')
    .reply(200, [{ videoUrl: 'http://cdn/ci11_720.mp4', resolution: '720p' }])
    .persist();

  // ---- MyCima ----
  nock('https://mycima.living').get('/').reply(200, '<html>home</html>').persist();
  const mycimaGrid =
    '<div id="MainFiltar"><div class="GridItem"><div class="Thumb--GridItem"><a href="/s/1"></a></div>' +
    '<span class="BG--GridItem" style="background:url(http://cdn/m1.jpg)"></span>' +
    '<strong>My Show<span class="year">2022</span></strong></div></div>';
  nock('https://mycima.living').get('/filtering/').query(true).reply(200, mycimaGrid).persist();
  nock('https://mycima.living')
    .get('/s/1')
    .reply(
      200,
      '<div class="Title--Content--Single-begin"><h1>My Show</h1></div>' +
        '<input name="post_id" value="123456">' +
        '<div class="StoryMovieContent">Story M</div>' +
        '<div class="SeasonsList"><ul><li><a data-season="7">الموسم 2</a></li></ul></div>',
    )
    .persist();
  nock('https://mycima.living')
    .post('/wp-content/themes/mycima/Ajaxt/Single/Episodes.php')
    .reply(200, '<a href="/e/3">الحلقة 3</a>')
    .persist();
  nock('https://mycima.living')
    .get('/e/3')
    .reply(
      200,
      '<div class="Title--Content--Single-begin"><h1>My Show</h1></div>' +
        '<ul id="watch"><li data-watch="https://unknown-host.example/v/5">سيرفر 1</li></ul>',
    )
    .persist();

  // ---- Phoenix ----
  nock('https://anime-phoenix.com')
    .get('/')
    .reply(
      200,
      '<main><a class="FJ-Phoenix-Anastasia-EpCard" href="/anime/1">' +
        '<span class="FJ-Phoenix-Anastasia-EpCard-Name">Phoenix One</span>' +
        '<img src="http://cdn/ph1.jpg"></a></main>',
    )
    .persist();
  nock('https://anime-phoenix.com')
    .get('/search/')
    .query(true)
    .reply(200, '<html>var x = {\"nonce\" : \"abc123def456\"};</html>')
    .persist();
  nock('https://anime-phoenix.com')
    .post('/wp-admin/admin-ajax.php')
    .reply(200, {
      success: true,
      data: {
        results: [
          { title_ar: 'فينيكس واحد', title_en: 'Phoenix One', url: '/anime/1', thumbnail_url: 'http://cdn/ph1.jpg', item_type: 'anime' },
        ],
      },
    })
    .persist();
  nock('https://anime-phoenix.com')
    .get('/anime/1')
    .reply(
      200,
      '<h1 class="FJ-Phoenix-Hero-Title">Phoenix One</h1>' +
        '<div class="FJ-Phoenix-Hero-Poster"><img src="http://cdn/ph1.jpg"></div>' +
        '<div class="FJ-Phoenix-Desc-Full">Desc P</div>',
    )
    .persist();
  nock('https://anime-phoenix.com')
    .get('/anime/1/episodes/')
    .reply(
      200,
      '<div id="episodesGrid"><a class="FJ-episode-wrap" href="/ep/2">' +
        '<span class="FJ-Phoenix-Anastasia-EpCard-Name">الحلقة 2</span></a>' +
        '<a class="FJ-episode-wrap" href="/ep/1">' +
        '<span class="FJ-Phoenix-Anastasia-EpCard-Name">الحلقة 1</span></a></div>',
    )
    .persist();
  const phBlob = b64(encodeURIComponent(JSON.stringify({ name: 'S1', type: 'direct', link: 'http://cdn/ph1.mp4' })));
  nock('https://anime-phoenix.com')
    .get('/ep/1')
    .reply(200, `<a class="server-link" data-server="${phBlob}">s</a>`)
    .persist();

  // ---- Shahid4u ----
  nock('https://shahed4u.im')
    .get('/')
    .reply(
      200,
      '<div class="glide"><li class="glide__slide"><a class="show card" href="/film/1">' +
        '<p class="title">Film S1</p><img data-src="http://cdn/s1.jpg"></a></li></div>',
    )
    .persist();
  for (const c of ['مسلسلات-اجنبي', 'مسلسلات-عربي', 'مسلسلات-تركية', 'مسلسلات-انمي']) {
    nock('https://shahed4u.im')
      .get(encodeURI(`/category/${c}`))
      .query(true)
      .reply(
        200,
        '<div class="shows-container row"><div class="col-6"><a class="show card" href="/film/1">' +
          '<p class="title">Film S1</p><img src="http://cdn/s1.jpg"></a></div></div>',
      )
      .persist();
  }
  nock('https://shahed4u.im')
    .get('/search')
    .query(true)
    .reply(
      200,
      '<div class="shows-container row"><div class="col-6"><a class="show card" href="/film/1">' +
        '<p class="title">Film S1</p></a></div></div>',
    )
    .persist();
  nock('https://shahed4u.im')
    .get('/film/1')
    .reply(
      200,
      '<span class="title">Film S1</span><span class="description">Desc S</span>' +
        '<div class="poster-side"><img src="http://cdn/s1.jpg"></div>' +
        '<div class="w-100 bg-main rounded my-4"><a class="epss" href="/season/1">الموسم 1</a></div>',
    )
    .persist();
  nock('https://shahed4u.im')
    .get('/season/1')
    .reply(
      200,
      '<span class="title">Film S1</span>' +
        '<div class="w-100 bg-main rounded my-4"><a class="epss" href="/episode/5">الحلقة 5</a></div>',
    )
    .persist();
  nock('https://shahed4u.im')
    .get('/watch/1')
    .reply(200, '<div class="entry"><iframe src="http://cdn/sh1.m3u8"></iframe></div>')
    .persist();
  nock('https://shahed4u.im').get('/download/1').reply(200, '<html></html>').persist();

  // ---- Bristeg ----
  const brCard =
    '<li><div class="pm-video-thumb"><img data-echo="http://cdn/b1.jpg"></div>' +
    '<div class="caption"><h3><a href="/view-serie.php?id=4" title="Show B4">Show B4</a></h3></div></li>';
  for (const p of ['/index.php', '/category818.php', '/category.php', '/newvideo.php']) {
    nock('https://amd.brstej.com').get(p).query(true).reply(200, `<ul class="pm-ul-browse-videos">${brCard}</ul>`).persist();
  }
  nock('https://amd.brstej.com')
    .get('/search.php')
    .query(true)
    .reply(200, `<ul class="pm-ul-browse-videos">${brCard}</ul>`)
    .persist();
  nock('https://amd.brstej.com')
    .get('/view-serie.php')
    .query(true)
    .reply(
      200,
      '<div class="pm-video-heading"><h1>Show B4</h1></div>' +
        '<meta property="og:image" content="http://cdn/b4.jpg">' +
        '<div class="SeasonsBoxUL"><ul><li data-serie="1">الموسم 1</li></ul></div>' +
        '<div class="SeasonsEpisodes" data-serie="1"><a href="/ep/7" title="Ep Seven"><em>7</em></a></div>',
    )
    .persist();
  nock('https://amd.brstej.com')
    .get('/ep/7')
    .reply(
      200,
      '<a class="xtgo" href="/play/7">watch</a>' +
        '<div id="WatchServers"><button class="watchButton" data-embed-url="https://emb.example/e/1">سيرفر 1</button></div>',
    )
    .persist();
  nock('https://amd.brstej.com')
    .get('/play/7')
    .reply(
      200,
      '<div id="WatchServers"><button class="watchButton" data-embed-url="https://emb.example/e/1">سيرفر 1</button></div>',
    )
    .persist();
  nock('https://emb.example').get('/e/1').reply(200, 'var x = 1; file: \"http://cdn/br7_720.mp4\";').persist();

  // ---- Krmzi ----
  nock('https://krmzi.org')
    .get('/series-list/page/1')
    .reply(
      200,
      '<article class="postEp"><a href="https://krmzi.org/s/1"><div class="title">Show K1</div>' +
        '<div class="imgSer" style="background:url(http://cdn/k1.jpg)"></div></a></article>',
    )
    .persist();
  nock('https://krmzi.org')
    .get('/')
    .query(true)
    .reply(
      200,
      '<div class="block-post"><a href="https://krmzi.org/s/1" title="Show K1">' +
        '<div class="title">Show K1</div></a></div>',
    )
    .persist();
  nock('https://krmzi.org')
    .get('/s/1')
    .reply(
      200,
      '<div class="info"><h1>Show K1</h1></div><div class="story">Story K</div>' +
        '<article class="postEp"><a href="https://krmzi.org/e/2"><div class="title">Ep Two</div>' +
        '<div class="episodeNum"><span>xx</span><span>2</span></div></a></article>' +
        '<article class="postEp"><a href="https://krmzi.org/e/1"><div class="title">Ep One</div>' +
        '<div class="episodeNum"><span>xx</span><span>1</span></div></a></article>',
    )
    .persist();
  nock('https://krmzi.org')
    .get('/e/1')
    .reply(200, '<a class="fullscreen-clickable" href="https://watch.example/w/1">w</a>')
    .persist();
  nock('https://watch.example')
    .get('/w/1')
    .reply(
      200,
      '<ul class="serversList"><li data-server="dQw4w9WgXcQ" data-name="youtube"></li></ul>',
    )
    .persist();

  // ---- Tuk ----
  const tukCard =
    '<div class="Block--Item"><a href="https://tuktukhd.com/m/1" title="Film T1"></a>' +
    '<img data-src="http://cdn/t1.jpg"><div class="title">Film T1</div></div>';
  for (const p of ['/recent/page/1', '/category/movies-2/page/1', '/category/series-1/page/1']) {
    nock('https://tuktukhd.com').get(p).reply(200, tukCard).persist();
  }
  nock('https://tuktukhd.com')
    .get('/category/movies-2/افلام-مدبلجة/page/1')
    .reply(200, tukCard)
    .persist();
  nock('https://tuktukhd.com')
    .get('/')
    .query(true)
    .reply(200, `${tukCard}${tukCard.replace('Film T1', 'فيلم Film T1')}`)
    .persist();
  nock('https://tuktukhd.com')
    .get('/m/1')
    .reply(
      200,
      '<h1 class="post-title"><a>Film T1 مترجم</a></h1><div class="story"><p>Story T</p></div>' +
        '<div class="MainSingle"><div class="left"><div class="image"><img src="http://cdn/t1.jpg"></div></div></div>' +
        '<div class="allseasonss"><div class="Block--Item"><a href="https://tuktukhd.com/season/1"><h3>الموسم 1</h3></a></div></div>',
    )
    .persist();
  nock('https://tuktukhd.com')
    .get('/season/1')
    .reply(
      200,
      '<div class="allepcont"><a href="https://tuktukhd.com/e/9"><div class="ep-info"><h2>Ep Nine</h2></div>' +
        '<span class="epnum">9</span></a></div>',
    )
    .persist();
  nock('https://tuktukhd.com')
    .get('/e/9')
    .reply(200, `<iframe id="main-video-frame" data-crypt="${b64('https://tuktuk-player.example/m/9')}"></iframe>`)
    .persist();
  nock('https://tuktuk-player.example').get('/m/9').reply(200, '{\"version\":\"v9\"}', { 'Set-Cookie': ['XSRF-TOKEN=tok9; Path=/'] });
  nock('https://tuktuk-player.example')
    .get('/m/9')
    .reply(200, {
      props: {
        streams: {
          data: [
            {
              resolution: '1080', label: 'FHD',
              mirrors: [{ link: 'https://vip.example/hls9/abc123/master.m3u8?x=1', symbol: 'TukTukVIP', driver: 'vip' }],
            },
          ],
        },
      },
    })
    .persist();
  nock('https://vip.example').get('/hls9/abc123/master.m3u8').query(true).reply(200, 'play https://cdn.vip.example/hls9/abc123/master.m3u8 end').persist();

  // ---- Yacin (Firebase + XOR API) ----
  nock('https://firebaseinstallations.googleapis.com')
    .post('/v1/projects/ycntv-7a08e/installations')
    .reply(200, { authToken: { token: 'tok123' } })
    .persist();
  nock('https://firebaseremoteconfig.googleapis.com')
    .post('/v1/projects/692330584196/namespaces/firebase:fetch')
    .reply(200, { state: 'NO_CHANGE' })
    .persist();
  const t1 = 'hdr1';
  nock('https://def11.ycnapi.com')
    .get('/api/categories')
    .reply(200, yacinEnc(JSON.stringify({ data: [{ id: 'c1', name: 'Sport' }] }), t1), { t: t1 })
    .persist();
  nock('https://def11.ycnapi.com')
    .get('/api/categories/c1/channels')
    .reply(
      200,
      yacinEnc(JSON.stringify({ data: [{ id: 'ch1', name: 'قناة واحد', logo: 'http://cdn/ya1.png' }] }), t1),
      { t: t1 },
    )
    .persist();
  nock('https://def11.ycnapi.com')
    .get('/api/channel/ch1')
    .reply(
      200,
      yacinEnc(
        JSON.stringify({ data: [{ name: 'S1', url: 'http://cdn/ya_ch1.m3u8', headers: { Referer: 'http://r.example/' } }] }),
        t1,
      ),
      { t: t1 },
    )
    .persist();

  // ---- Animerco ----
  nock('https://gat.animerco.org').get('/').reply(200, '<html>gate</html>').persist();
  nock('https://gat.animerco.org')
    .get('/')
    .query(true)
    .reply(
      200,
      '<div class="search-card"><a class="image" href="https://gat.animerco.org/anime/5" data-src="http://cdn/an5.jpg"></a>' +
        '<div class="info"><h3>Anime Five</h3></div></div>',
    )
    .persist();
  nock('https://gat.animerco.org')
    .get('/page/2/')
    .query(true)
    .reply(200, '<html></html>')
    .persist();
  nock('https://gat.animerco.org')
    .get('/anime/5')
    .reply(
      200,
      '<div class="media-title"><h1>Anime Five</h1></div>' +
        '<div class="anime-card"><div class="image" data-src="http://cdn/an5.jpg"></div></div>' +
        '<div class="media-story"><div class="content"><p>Story A</p></div></div>' +
        '<div class="media-info"><li>النوع <span>مسلسل</span></li></div>' +
        '<div class="media-seasons"><ul class="episodes-lists"><li><a class="title" href="https://gat.animerco.org/season/1">S1</a></li></ul></div>',
    )
    .persist();
  nock('https://gat.animerco.org')
    .get('/season/1')
    .reply(
      200,
      '<div class="media-title"><h1>Anime Five الموسم 1</h1></div>' +
        '<ul class="episodes-lists" id="filter"><li data-number="3"><a class="title" href="https://gat.animerco.org/ep/3"><h3>Ep 3</h3></a></li></ul>',
    )
    .persist();
  nock('https://gat.animerco.org')
    .get('/ep/3')
    .reply(
      200,
      '<script id="dt_main_ajax-js-extra">var x = {\"nonce\" : \"abc123\"};</script>' +
        '<ul class="server-list"><li><a class="option" data-post="55" data-nume="2" data-type="x"><span class="server">S1</span></a></li></ul>',
    )
    .persist();
  nock('https://gat.animerco.org')
    .post('/wp-admin/admin-ajax.php')
    .reply(200, { embed_url: 'https://vid.example/player.php?id=1', type: 'iframe' })
    .persist();
  nock('https://vid.example')
    .get('/player.php')
    .query(true)
    .reply(200, 'play http://cdn/ani3.m3u8 tail')
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('Arabic Batch B providers', () => {
  it('Asia2tv: main / search / reversed series load / skip-path loadLinks', async () => {
    const main = await asia2tvScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(5);
    const results = await asia2tvScraper.search('drama');
    expect(results[0]?.provider).toBe('Asia2tvProvider');
    const series = await asia2tvScraper.load('https://ww1.asia2tv.pw/drama/one');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    const streams = await asia2tvScraper.loadLinks('https://ww1.asia2tv.pw/watch/e1');
    expect(streams).toEqual([]);
  });

  it('Cinemana: main / scored search / season-2 load / links+ass-first subs', async () => {
    const main = await cinemanaScraper.getMainPage?.(1);
    expect(main?.[0]?.provider).toBe('Cinemana');
    const results = await cinemanaScraper.search('سينمانا');
    expect(results.length).toBeGreaterThan(0);
    const series = await cinemanaScraper.load('https://cinemana.shabakaty.cc/v/22');
    expect(series.episodes?.[0]?.season).toBe(2);
    expect(series.episodes?.[0]?.name).toContain('الموسم 2');
    const streams = await cinemanaScraper.loadLinks('11');
    expect(streams[0]?.quality).toBe('720p');
    expect(streams[0]?.subtitles[0]?.url).toBe('http://cdn/ci1.ass');
  });

  it('MyCima: search / season-2 load via Episodes.php / skip-path loadLinks', async () => {
    const results = await myCimaScraper.search('show');
    expect(results[0]?.provider).toBe('MyCimaProvider');
    const series = await myCimaScraper.load('https://mycima.living/s/1');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes?.[0]?.season).toBe(2);
    expect(series.episodes?.[0]?.episode).toBe(3);
    const streams = await myCimaScraper.loadLinks('https://mycima.living/e/3');
    expect(streams).toEqual([]);
  });

  it('Phoenix: ajax search / episodes load / direct loadLinks', async () => {
    const results = await phoenixScraper.search('فينيكس');
    expect(results[0]?.name).toBe('فينيكس واحد');
    const series = await phoenixScraper.load('https://anime-phoenix.com/anime/1');
    expect(series.episodes).toHaveLength(2);
    expect(series.episodes?.[0]?.episode).toBe(1);
    const streams = await phoenixScraper.loadLinks('https://anime-phoenix.com/ep/1');
    expect(streams[0]?.url).toBe('http://cdn/ph1.mp4');
  });

  it('Shahid4u: slider main / search / season load / direct m3u8 loadLinks', async () => {
    const main = await shahid4uScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(5);
    const results = await shahid4uScraper.search('film');
    expect(results[0]?.provider).toBe('Shahid4u');
    const series = await shahid4uScraper.load('https://shahed4u.im/film/1');
    expect(series.episodes?.[0]?.episode).toBe(5);
    const streams = await shahid4uScraper.loadLinks('https://shahed4u.im/film/1');
    expect(streams[0]?.url).toBe('http://cdn/sh1.m3u8');
    expect(streams[0]?.type).toBe('hls');
  });

  it('Bristeg: search / season grid load / direct file loadLinks', async () => {
    const results = await brstejScraper.search('show');
    expect(results[0]?.type).toBe('TvSeries');
    const series = await brstejScraper.load('https://amd.brstej.com/view-serie.php?id=4');
    expect(series.episodes?.[0]?.episode).toBe(7);
    const streams = await brstejScraper.loadLinks('https://amd.brstej.com/ep/7');
    expect(streams[0]?.url).toBe('http://cdn/br7_720.mp4');
  });

  it('Krmzi: search / reversed series load / youtube loadLinks', async () => {
    const results = await krmziScraper.search('k1');
    expect(results[0]?.provider).toBe('Krmzi');
    const series = await krmziScraper.load('https://krmzi.org/s/1');
    expect(series.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    const streams = await krmziScraper.loadLinks('https://krmzi.org/e/1');
    expect(streams[0]?.url).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('Tuk: deduped search / season load / TukTukVIP loadLinks', async () => {
    const results = await tukScraper.search('film');
    expect(results).toHaveLength(1);
    expect(results[0]?.name).toBe('Film T1');
    const series = await tukScraper.load('https://tuktukhd.com/m/1');
    expect(series.episodes?.[0]?.episode).toBe(9);
    const streams = await tukScraper.loadLinks('https://tuktukhd.com/e/9');
    expect(streams[0]?.quality).toBe('1080p');
    expect(streams[0]?.type).toBe('hls');
  });

  it('Yacin: categories main / filtered search / LinkData load / channel loadLinks', async () => {
    const main = await yacinScraper.getMainPage?.(1);
    expect(main?.[0]?.provider).toBe('YacineTVProvider');
    expect(main?.[0]?.type).toBe('Live');
    const results = await yacinScraper.search('واحد');
    expect(results).toHaveLength(1);
    const linkJson = JSON.stringify({ id: 'ch1', name: 'قناة واحد', poster: 'http://cdn/ya1.png' });
    const loaded = await yacinScraper.load(linkJson);
    expect(loaded.type).toBe('Live');
    const streams = await yacinScraper.loadLinks(linkJson);
    expect(streams[0]?.url).toBe('http://cdn/ya_ch1.m3u8');
    expect(streams[0]?.headers?.['Referer']).toBe('http://r.example/');
  });

  it('Animerco: deduped search / season load / player-page loadLinks', async () => {
    const results = await animercoScraper.search('anime');
    expect(results[0]?.provider).toBe('Animerco');
    const series = await animercoScraper.load('https://gat.animerco.org/anime/5');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes?.[0]?.episode).toBe(3);
    const streams = await animercoScraper.loadLinks('https://gat.animerco.org/ep/3');
    expect(streams[0]?.url).toBe('http://cdn/ani3.m3u8');
    expect(streams[0]?.type).toBe('hls');
  });
});
