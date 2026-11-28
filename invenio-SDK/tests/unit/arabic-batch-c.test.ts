import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { cimaClubScraper } from '../../src/providers/Arabic/CimaClub.js';
import { replaymatchScraper } from '../../src/providers/Arabic/Replaymatch.js';
import { animeRiftScraper, __resetRiftForTests } from '../../src/providers/Arabic/AnimeRift.js';
import { animeWitcherScraper, __resetWitcherForTests } from '../../src/providers/Arabic/AnimeWitcher.js';
import { cimaTnScraper } from '../../src/providers/Arabic/CimaTn.js';
import { shahidWBasScraper } from '../../src/providers/Arabic/ShahidWBas.js';
import { topCinemaScraper } from '../../src/providers/Arabic/TopCinema.js';
import { tuniflixScraper } from '../../src/providers/Arabic/Tuniflix.js';
import { famelackScraper, __resetFamelackForTests } from '../../src/providers/Arabic/Famelack.js';
import { viuScraper, __resetViuForTests } from '../../src/providers/Arabic/Viu.js';
import { wecimaScraper, __resetWecimaForTests } from '../../src/providers/Arabic/Wecima.js';

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
  __resetRiftForTests();
  __resetWitcherForTests();
  __resetFamelackForTests();
  __resetViuForTests();
  __resetWecimaForTests();

  // ---- CimaClub ----
  const ccCard =
    '<div class="Small--Box"><a href="https://cimacub.com/series/1"></a>' +
    '<div class="inner--title"><h2>Show CC1</h2></div>' +
    '<img data-src="http://cdn/cc1.jpg"><span class="number">1</span></div>';
  nock('https://cimacub.com')
    .get(encodeURI('/category/افلام-اجنبي/'))
    .reply(200, `<div class="BlocksHolder">${ccCard}</div>`)
    .persist();
  nock('https://cimacub.com')
    .get(/category/)
    .reply(200, `<div class="BlocksHolder">${ccCard}</div>`)
    .persist();
  nock('https://cimacub.com').get('/').query(true).reply(200, `<div class="BlocksHolder">${ccCard}</div>`).persist();
  nock('https://cimacub.com')
    .get('/series/1')
    .reply(
      200,
      '<h1 class="PostTitle">Show CC1</h1><div class="MainSingle"><div class="left"><div class="image">' +
        '<img src="http://cdn/cc1.jpg"></div></div></div><div class="StoryArea"><p>Story قصة العرض</p></div>' +
        '<div class="TaxContent"><a href="/release-year/2024">2024</a></div>' +
        '<section class="allseasonss"><div class="Small--Box"><a href="https://cimacub.com/season/1">' +
        '<span class="epnum"><span>1</span></span> S1</a></div></section>',
    )
    .persist();
  nock('https://cimacub.com')
    .get('/season/1')
    .reply(
      200,
      '<section class="allepcont"><div class="row"><a href="https://cimacub.com/ep/4">' +
        '<div class="ep-info"><h2>Ep Four</h2></div><span class="epnum">4</span></a></div></section>',
    )
    .persist();
  nock('https://cimacub.com')
    .post('/ep/4/watch/')
    .reply(200, '<ul id="watch"><li data-watch="https://unknown-host.example/cc1"></li></ul>')
    .persist();

  // ---- Replaymatch ----
  const rmCard =
    '<li class="post-item"><h2 class="post-title"><a href="/m/1">Real vs Barca 2024</a></h2>' +
    '<a class="post-thumb"><img src="http://cdn/rm1.jpg"></a></li>';
  nock('https://fullmatchshows.com').get('/').reply(200, `<ul id="posts-container">${rmCard}</ul>`).persist();
  nock('https://fullmatchshows.com').get(/\/leagues\//).reply(200, `<ul id="posts-container">${rmCard}</ul>`).persist();
  nock('https://fullmatchshows.com').get('/').query(true).reply(200, `<ul id="posts-container">${rmCard}</ul>`).persist();
  nock('https://fullmatchshows.com')
    .get('/m/1')
    .reply(
      200,
      '<h1 class="post-title entry-title">Real vs Barca 2024</h1>' +
        '<figure class="single-featured-image"><img src="http://cdn/rm1.jpg"></figure>' +
        '<div class="entry-content entry clearfix"><p>Full match replay</p></div>',
    )
    .persist();
  nock('https://fullmatchshows.com')
    .get('/m/1/embed')
    .reply(200, '<html><body>player pl.init(\"http://cdn/rm1.m3u8\") end</body></html>')
    .persist();
  nock('https://fullmatchshows.com')
    .get('/m/1/watch')
    .reply(200, '<html><body><iframe src=\"https://player.example/v/1\"></iframe></body></html>')
    .persist();
  nock('https://player.example').get('/v/1').reply(200, 'x pl.init(\"http://cdn/rm1.m3u8\") y').persist();

  // ---- AnimeRift ----
  nock('https://firebaseinstallations.googleapis.com')
    .post('/v1/projects/anime-rift-4142e/installations')
    .reply(200, { fid: 'fid1', authToken: { token: 'ftok1' } })
    .persist();
  nock('https://firebaseremoteconfig.googleapis.com')
    .post('/v1/projects/536921039715/namespaces/firebase:fetch')
    .reply(200, { entries: { anime_rift_android_gateway_base_url_v4: 'https://gateway.anime-rift.com' } })
    .persist();
  nock('https://gateway.anime-rift.com')
    .post('/auth/register/device')
    .reply(200, { sessionKey: 'sk1' })
    .persist();
  nock('https://gateway.anime-rift.com')
    .get('/library/home_content')
    .query(true)
    .reply(200, {
      sections: [
        { sectionTitle: 'Top', items: [{ _id: 'a1', title: 'Rift One', medium_picture: 'http://cdn/r1.jpg' }] },
      ],
    })
    .persist();
  nock('https://gateway.anime-rift.com')
    .post('/library/search')
    .query(true)
    .reply(200, { items: [{ _id: 'a1', title: 'Rift One', medium_picture: 'http://cdn/r1.jpg' }] })
    .persist();
  nock('https://gateway.anime-rift.com')
    .get('/library/details/a1')
    .reply(200, { item: { _id: 'a1', title: 'Rift One', synopsis: 'Story R', main_picture: 'http://cdn/r1.jpg' } })
    .persist();
  nock('https://gateway.anime-rift.com')
    .get('/library/episodes/a1')
    .query(true)
    .reply(200, { items: [{ _id: 'e7', episode_number: 7, thumbnail: 'http://cdn/re7.jpg' }] })
    .persist();
  nock('https://gateway.anime-rift.com')
    .post('/library/episode/sources')
    .reply(200, {
      items: [
        { _id: 'h1', server_name: 'Rift', provider: 'rift-streamer', sub_title: 'ar_main', qualities: ['720P'] },
      ],
    })
    .persist();
  nock('https://gateway.anime-rift.com')
    .post('/library/episode/source/can_play')
    .reply(200, { sessionId: 'sess1' })
    .persist();
  nock('https://gateway.anime-rift.com').put('/ads_manager/claim').reply(200, {}).persist();
  nock('https://gateway.anime-rift.com')
    .post('/library/episode/source/direct_link')
    .reply(200, {
      url_response: true,
      videoUrl: 'http://cdn/rift720.mp4',
      http_headers: { 'X-Custom': '1' },
      tracks: [{ file: 'http://cdn/rift_ar.srt', label: 'Arabic', language: 'ar' }],
    })
    .persist();

  // ---- AnimeWitcher ----
  const witcherHit = {
    objectID: 'w1', name: 'Witcher One', poster_uri: 'http://cdn/w1.jpg', anime_id: 'w1',
  };
  nock('https://D8LH9I7ZL7-dsn.algolia.net')
    .post('/1/indexes/recent/query')
    .reply(200, { hits: [witcherHit] })
    .persist();
  nock('https://D8LH9I7ZL7-dsn.algolia.net')
    .post('/1/indexes/series/query')
    .reply(200, (uri: string, body: { params?: string }) =>
      String(body?.params ?? '').includes('filters=')
        ? { hits: [{ ...witcherHit, story: 'Story W', details: { year: '2021' } }] }
        : { hits: [witcherHit] },
    )
    .persist();
  nock('https://firestore.googleapis.com')
    .get('/v1/projects/animewitcher-1c66d/databases/(default)/documents/anime_list/w1/episodes_summery/summery')
    .query(true)
    .reply(200, {
      fields: {
        episodes: {
          arrayValue: {
            values: [
              {
                mapValue: {
                  fields: {
                    doc_id: { stringValue: 'd3' },
                    number: { integerValue: '3' },
                    thumb_uri: { stringValue: 'http://cdn/wd3.jpg' },
                    title_translated: { mapValue: { fields: { ar: { stringValue: 'الحلقة 3' } } } },
                  },
                },
              },
            ],
          },
        },
      },
    })
    .persist();
  nock('https://firestore.googleapis.com')
    .get('/v1/projects/animewitcher-1c66d/databases/(default)/documents/anime_list/w1/episodes/d3/servers2/all_servers')
    .query(true)
    .reply(200, {
      fields: {
        servers: {
          arrayValue: {
            values: [
              {
                mapValue: {
                  fields: {
                    name: { stringValue: 'KF' },
                    quality: { stringValue: '1080p' },
                    link: { stringValue: 'https://kraken.example/f/1' },
                    original_link: { stringValue: '' },
                  },
                },
              },
            ],
          },
        },
      },
    })
    .persist();
  nock('https://firestore.googleapis.com')
    .get('/v1/projects/animewitcher-1c66d/databases/(default)/documents/Settings/servers/servers/KF')
    .query(true)
    .reply(200, { fields: { word1: { stringValue: 'START' }, word2: { stringValue: 'END' } } })
    .persist();
  nock('https://kraken.example').get('/f/1').reply(200, 'x STARThttps://cdn/kf1080.mp4END y').persist();

  // ---- CimaTn ----
  const ctCard =
    '<a class="itempost" href="https://www.cimatn.com/film-one"><span id="item-name">Film CT1</span>' +
    '<img src="https://img/s72-c/pic.jpg"></a>';
  nock('https://www.cimatn.com')
    .get(/search\/label/)
    .reply(200, `<div id="holder">${ctCard}</div>`)
    .persist();
  nock('https://www.cimatn.com')
    .get('/search')
    .query(true)
    .reply(200, `<div id="holder">${ctCard}</div>`)
    .persist();
  nock('https://www.cimatn.com')
    .get('/film-one')
    .reply(
      200,
      '<h1 class="PostTitle">Film CT1</h1><div id="poster"><img src="https://img/pic.jpg"></div>' +
        '<div class="StoryArea">Story CT</div><div data-secure-url="1"></div>',
    )
    .persist();
  nock('https://www.cimatn.com')
    .get('/feeds/posts/default')
    .query(true)
    .reply(
      200,
      '{"feed":{"entry":[{"title":{"$t":"Film CT1"},"link":[{"rel":"alternate","href":"https:\\/\\/www.cimatn.com\\/film-one"}]}]}}',
    )
    .persist();
  nock('https://www.cimatn.com')
    .get('/series-one')
    .reply(
      200,
      '<h1 class="PostTitle">Series CT1</h1>' +
        '<div class="allepcont"><div class="row"><a href="https://www.cimatn.com/e/6"><h2>الحلقة 6</h2></a></div></div>',
    )
    .persist();
  nock('https://www.cimatn.com')
    .get('/e/6')
    .reply(200, '<html><body><iframe src="https://unknown-host.example/ct6"></iframe></body></html>')
    .persist();

  // ---- ShahidWBas ----
  const wbCard =
    '<li><a href="https://w30.shahidwbas.tv/watch.php?vid=11" title="Show WB1"></a>' +
    '<div class="caption"><h3><a>Show WB1</a></h3></div><img src="http://cdn/wb1.jpg"></li>';
  nock('https://w30.shahidwbas.tv')
    .get('/index.php')
    .reply(200, `<ul class="pm-ul-browse-videos">${wbCard}</ul>`)
    .persist();
  nock('https://w30.shahidwbas.tv')
    .post('/ajax-search.php')
    .reply(200, wbCard)
    .persist();
  nock('https://w30.shahidwbas.tv')
    .get('/watch.php')
    .query(true)
    .reply(
      200,
      '<h1>Show WB1</h1><meta property="og:image" content="http://cdn/wb1.jpg">' +
        '<div class="SeasonsBox"><div class="SeasonsBoxUL"><button class="tablinks">الموسم 1</button></div>' +
        '<div id="Season0"><a href="https://w30.shahidwbas.tv/watch.php?vid=12">الحلقة 2</a>' +
        '<a href="https://w30.shahidwbas.tv/watch.php?vid=11">الحلقة 1</a></div></div>',
    )
    .persist();
  nock('https://w30.shahidwbas.tv')
    .get('/play.php')
    .query(true)
    .reply(
      200,
      '<ul class="list_servers"><li data-embed="<iframe src=\'https://liiivideo.com/e/1\'></iframe>">' +
        '<strong>Vip</strong></li></ul>',
    )
    .persist();
  nock('https://liiivideo.com').get('/e/1').reply(200, 'x file: \"https://liiivideo.com/m/master.m3u8\" y').persist();
  nock('https://liiivideo.com')
    .get('/m/master.m3u8')
    .reply(
      200,
      '#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\nseg720.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=854x480\nseg480.m3u8',
    )
    .persist();

  // ---- TopCinema ----
  const tcCard =
    '<div class="Small--Box"><a href="https://web8.topcinema.cam/s/1" title="Show TC1 مسلسل"></a>' +
    '<img data-src="http://cdn/tc1.jpg"></div>';
  nock('https://web8.topcinema.cam')
    .get('/')
    .reply(
      200,
      `<div class="Slides--Main"><div class="Slides--Item">${tcCard}</div></div>` +
        `<section class="Two--Items"><div class="Title--Box"><h3>New</h3></div><div class="Posts--List">${tcCard}</div></section>`,
    )
    .persist();
  nock('https://web8.topcinema.cam')
    .get('/search/')
    .query(true)
    .reply(200, `<div class="Posts--List">${tcCard}</div>`)
    .persist();
  nock('https://web8.topcinema.cam')
    .get('/s/1')
    .reply(
      200,
      '<h1 class="post-title"><a>Show TC1</a></h1><div class="MainSingle"><div class="left"><div class="image">' +
        '<img src="http://cdn/tc1.jpg"></div></div></div><div class="story"><p>Story TC</p></div>' +
        '<section class="tabs"></section>' +
        '<section class="allseasonss"><div class="Small--Box Season"><a href="https://web8.topcinema.cam/season/1">' +
        '<span class="epnum">الموسم 1</span></a></div></section>',
    )
    .persist();
  nock('https://web8.topcinema.cam')
    .get('/season/1')
    .reply(
      200,
      '<div class="allepcont"><div class="row"><a href="https://web8.topcinema.cam/e/2"><h2>Ep Two</h2>' +
        '<span class="epnum">الحلقة 2</span></a></div><div class="row"><a href="https://web8.topcinema.cam/e/1">' +
        '<h2>Ep One</h2><span class="epnum">الحلقة 1</span></a></div></div>',
    )
    .persist();
  nock('https://web8.topcinema.cam')
    .get('/e/1/watch/')
    .reply(
      200,
      '<div class="player--iframe"><iframe src="https://vidtube.example/e/1"></iframe></div>' +
        '<ul class="watch--servers--list"></ul>',
    )
    .persist();
  nock('https://web8.topcinema.cam').get('/e/1/download/').reply(200, '<html></html>').persist();
  nock('https://vidtube.example')
    .get('/e/1')
    .reply(200, '{file:\"http://cdn/tc1720.mp4\",label:\"720p\"}')
    .persist();

  // ---- Tuniflix ----
  const tfCard =
    '<article class="TPost B"><a href="https://tuniflix.site/serie/1"></a><div class="Title">Show TF1</div>' +
    '<div class="Image"><img data-src="//cdn/tf1.jpg"></div><span class="TpTv">Serie</span></article>';
  for (const p of ['/movies/page/1', '/series/page/1', '/tg/tunisian-movies/page/1', '/tg/arabic-movies/page/1', '/tg/turkish-series/page/1']) {
    nock('https://tuniflix.site').get(p).reply(200, tfCard).persist();
  }
  nock('https://tuniflix.site').get('/').query(true).reply(200, tfCard).persist();
  nock('https://tuniflix.site')
    .get('/serie/1')
    .reply(
      200,
      '<h1 class="Title">Show TF1</h1><div class="Description"><p>Story TF</p></div>' +
        '<div class="Image"><img class="TPostBg" src="//cdn/tf1b.jpg"></div><span class="Date">2023</span>' +
        '<div class="SeasonBx"><div class="Title"><a href="https://tuniflix.site/season/1">S1</a></div></div>',
    )
    .persist();
  nock('https://tuniflix.site')
    .get('/season/1')
    .reply(
      200,
      '<h1 class="Title">Season 2</h1><div class="TPTblCn"><table><tr><td class="Num">5</td>' +
        '<td class="MvTbTtl"><a href="https://tuniflix.site/e/5">Ep Five</a></td></tr></table></div>',
    )
    .persist();
  nock('https://tuniflix.site')
    .get('/e/5')
    .reply(200, '<html><body><iframe src="https://unknown-host.example/tf5"></iframe></body></html>')
    .persist();

  // ---- Famelack ----
  nock('https://raw.githubusercontent.com')
    .get('/famelack/famelack-data/refs/heads/main/tv/raw/categories/all.json')
    .reply(200, [
      { name: 'Ch One', country: 'IQ', sources: { streams: ['http://cdn/f1.m3u8'] } },
      { name: 'NoSrc', country: 'IQ', sources: {} },
    ])
    .persist();
  nock('https://raw.githubusercontent.com')
    .get('/famelack/famelack-data/refs/heads/main/tv/raw/countries_metadata.json')
    .reply(200, { iq: { country: 'Iraq', hasChannels: true }, xx: { country: 'Nowhere', hasChannels: false } })
    .persist();

  // ---- Viu ----
  nock('https://api-gateway-global.viu.com')
    .post('/api/auth/token')
    .reply(200, { token: 'vtok', expires_in: 3600 })
    .persist();
  nock('https://api-gateway-global.viu.com')
    .get('/api/mobile')
    .query((q) => (q as Record<string, string>)['r'] === '/home/index')
    .reply(200, {
      data: {
        banner: [{ seriesId: 's1', seriesName: 'Viu One', coverLandscapeImageUrl: 'http://cdn/v1.jpg' }],
        grid: [{ name: 'G', product: [{ productId: 'm9', title: 'Viu Film', is_movie: 1 }] }],
      },
    })
    .persist();
  nock('https://api-gateway-global.viu.com')
    .get('/api/mobile')
    .query((q) => (q as Record<string, string>)['r'] === '/search/video')
    .reply(200, {
      data: {
        series: [{ seriesId: 's1', seriesName: 'Viu One' }],
        movie: [{ productId: 'm9', title: 'Viu Film' }],
      },
    })
    .persist();
  nock('https://api-gateway-global.viu.com')
    .get('/api/mobile')
    .query((q) => (q as Record<string, string>)['r'] === '/vod/product-list')
    .reply(200, {
      data: {
        product_list: [
          { product_id: 'p2', ccs_product_id: 'ccs2', number: 2, synopsis: 'Ep Two - x', cover_image_url: 'http://cdn/v2.jpg' },
          { product_id: 'p1', ccs_product_id: 'ccs1', number: 1, synopsis: 'Ep One - x', cover_image_url: 'http://cdn/v1.jpg' },
        ],
      },
    })
    .persist();
  nock('https://api-gateway-global.viu.com')
    .get('/api/mobile')
    .query((q) => (q as Record<string, string>)['r'] === '/vod/detail')
    .reply(200, {
      data: {
        current_product: {
          subtitle: [{ name: 'Arabic', iso_code: 'ar', url: 'http://cdn/v_ar.srt' }],
        },
      },
    })
    .persist();
  nock('https://api-gateway-global.viu.com')
    .get('/api/playback/distribute')
    .query(true)
    .reply(200, { data: { stream: { url: { HD_720: 'http://cdn/viu720.m3u8', SD_480: 'http://cdn/viu480.mp4' } } } })
    .persist();

  // ---- Wecima ----
  nock('https://wecima.ac').get('/').reply(200, '<html>home</html>').persist();
  const wcGrid =
    '<div class="Grid--WecimaPosts"><div class="GridItem"><a href="https://wecima.ac/watch/f1"></a>' +
    '<h2>Film W1</h2><span class="BG--GridItem" data-src="http://cdn/w1.jpg"></span></div></div>';
  for (const p of ['/seriestv', '/movies', '/category/arabic-movies', '/category/foreign-movies', '/category/arabic-series', '/category/foreign-series']) {
    nock('https://wecima.ac').get(p).reply(200, wcGrid).persist();
  }
  nock('https://wecima.ac')
    .post('/search')
    .reply(200, {
      status: 'ok',
      results: [
        { title: 'Film W1', slug: 'film-w1', image: 'http://cdn/w1.jpg', istv: 0 },
        { title: 'Show W2', slug: 'show-w2', image: 'http://cdn/w2.jpg', istv: 1 },
        { title: 'Hidden', slug: 'x', istv: 2 },
      ],
    })
    .persist();
  nock('https://wecima.ac')
    .get('/series/show-w2')
    .reply(
      200,
      '<div class="Title--Content--Single-begin"><h1>Show W2</h1></div>' +
        '<wecima class="separated--top" style="--img:url(http://cdn/w2.jpg)"></wecima>' +
        '<div class="StoryMovieContent">Story W</div>' +
        '<div class="List--Seasons--Episodes"><a class="SeasonsEpisodes" data-id="99" data-season="3">الموسم 3</a></div>',
    )
    .persist();
  nock('https://wecima.ac')
    .post('/ajax/Episode')
    .reply(200, '<a class="hoverable activable" href="https://wecima.ac/w/e1"><span class="episodetitle">الحلقة 1</span></a>')
    .persist();
  const w64 = Buffer.from('http://cdn/w1.mp4', 'utf-8').toString('base64');
  nock('https://wecima.ac')
    .get('/w/e1')
    .reply(
      200,
      `<ul class="WatchServersList"><li><btn data-url="${w64}">S1</btn></li></ul>`,
    )
    .persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('Arabic Batch C providers', () => {
  it('CimaClub: sections / search / season load / skip-path loadLinks', async () => {
    const main = await cimaClubScraper.getMainPage?.(1);
    expect((main ?? []).length).toBeGreaterThan(0);
    expect(main?.[0]?.provider).toBe('CimaClub');
    const results = await cimaClubScraper.search('show');
    expect(results[0]?.type).toBe('TvSeries');
    const series = await cimaClubScraper.load('https://cimacub.com/series/1');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes?.[0]?.episode).toBe(4);
    const streams = await cimaClubScraper.loadLinks('https://cimacub.com/ep/4');
    expect(streams).toEqual([]);
  });

  it('Replaymatch: league fan-out main / dual-pattern search / pl.init loadLinks', async () => {
    const main = await replaymatchScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(23);
    const results = await replaymatchScraper.search('real');
    expect(results[0]?.provider).toBe('FullMatchShows');
    const loaded = await replaymatchScraper.load('https://fullmatchshows.com/m/1');
    expect(loaded.type).toBe('Movie');
    const streams = await replaymatchScraper.loadLinks('https://fullmatchshows.com/m/1/watch');
    expect(streams[0]?.url).toBe('http://cdn/rm1.m3u8');
    expect(streams[0]?.quality).toBe('720p');
  });

  it('AnimeRift: home / search / episode load / direct_link loadLinks', async () => {
    const main = await animeRiftScraper.getMainPage?.(1);
    expect(main?.[0]?.provider).toBe('AnimeRift');
    const results = await animeRiftScraper.search('rift');
    expect(results[0]?.url).toContain('/details/a1');
    const loaded = await animeRiftScraper.load('https://gateway.anime-rift.com/api/v4/library/details/a1');
    expect(loaded.episodes?.[0]?.name).toBe('الحلقة 7');
    const streams = await animeRiftScraper.loadLinks('a1|h1|1');
    expect(streams[0]?.url).toBe('http://cdn/rift720.mp4');
    expect(streams[0]?.headers?.['X-Custom']).toBe('1');
    expect(streams[0]?.subtitles[0]?.url).toBe('http://cdn/rift_ar.srt');
  });

  it('AnimeWitcher: recent / series search / firestore load / KF loadLinks', async () => {
    const main = await animeWitcherScraper.getMainPage?.(1);
    expect(main?.[0]?.provider).toBe('AnimeWitcher');
    const results = await animeWitcherScraper.search('witcher');
    expect(results[0]?.url).toContain('/watch/w1');
    const loaded = await animeWitcherScraper.load('https://animewitcher.com/watch/w1?data=%7B%7D');
    expect(loaded.episodes?.[0]?.episode).toBe(3);
    expect(loaded.episodes?.[0]?.name).toBe('الحلقة 3');
    const streams = await animeWitcherScraper.loadLinks('w1|d3');
    expect(streams[0]?.url).toBe('https://cdn/kf1080.mp4');
    expect(streams[0]?.quality).toBe('1080p');
    expect(streams[0]?.headers?.['Referer']).toBe('https://krakenfiles.com/');
  });

  it('CimaTn: label sections / search / film feed load / series allepcont load', async () => {
    const main = await cimaTnScraper.getMainPage?.(1);
    expect((main ?? []).length).toBeGreaterThan(0);
    const results = await cimaTnScraper.search('film');
    expect(results[0]?.poster).toBe('https://img/w600/pic.jpg');
    const movie = await cimaTnScraper.load('https://www.cimatn.com/film-one');
    expect(movie.type).toBe('Movie');
    expect(movie.data).toBe('https://cimatunisa.blogspot.com/film-one');
    const series = await cimaTnScraper.load('https://www.cimatn.com/series-one');
    expect(series.episodes?.[0]?.episode).toBe(6);
    const streams = await cimaTnScraper.loadLinks('https://www.cimatn.com/e/6');
    expect(streams).toEqual([]);
  });

  it('ShahidWBas: index main / ajax search / season-tab load / liiivideo loadLinks', async () => {
    const main = await shahidWBasScraper.getMainPage?.(1);
    expect(main?.[0]?.provider).toBe('ShahidWBas');
    const results = await shahidWBasScraper.search('wb');
    expect(results[0]?.url).toBe('https://w30.shahidwbas.tv/watch.php?vid=11');
    const series = await shahidWBasScraper.load('https://w30.shahidwbas.tv/watch.php?vid=11');
    expect(series.type).toBe('TvSeries');
    expect(series.episodes).toHaveLength(2);
    expect(series.episodes?.[0]?.season).toBe(1);
    const streams = await shahidWBasScraper.loadLinks('https://w30.shahidwbas.tv/play.php?vid=11');
    expect(streams).toHaveLength(2);
    expect(streams[0]?.quality).toBe('720p');
    expect(streams[0]?.type).toBe('hls');
  });

  it('TopCinema: slider main / search / reversed season load / vidtube loadLinks', async () => {
    const main = await topCinemaScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(2);
    const results = await topCinemaScraper.search('tc');
    expect(results[0]?.type).toBe('TvSeries');
    const series = await topCinemaScraper.load('https://web8.topcinema.cam/s/1');
    expect(series.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    const streams = await topCinemaScraper.loadLinks(
      'https://web8.topcinema.cam/e/1/watch/||https://web8.topcinema.cam/e/1/download/',
    );
    expect(streams[0]?.url).toBe('http://cdn/tc1720.mp4');
    expect(streams[0]?.quality).toBe('720p');
  });

  it('Tuniflix: sections / search / season-2 load / skip-path loadLinks', async () => {
    const main = await tuniflixScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(5);
    expect(main?.[0]?.poster).toBe('https://cdn/tf1.jpg');
    const results = await tuniflixScraper.search('tf');
    expect(results[0]?.type).toBe('TvSeries');
    const series = await tuniflixScraper.load('https://tuniflix.site/serie/1');
    expect(series.episodes?.[0]?.season).toBe(2);
    expect(series.episodes?.[0]?.episode).toBe(5);
    const streams = await tuniflixScraper.loadLinks('https://tuniflix.site/e/5');
    expect(streams).toEqual([]);
  });

  it('Famelack: country-grouped main / filtered search / Live load / direct loadLinks', async () => {
    const main = await famelackScraper.getMainPage?.(1);
    expect(main).toHaveLength(1);
    expect(main?.[0]?.provider).toBe('Famelack');
    const results = await famelackScraper.search('one');
    expect(results).toHaveLength(1);
    const loaded = await famelackScraper.load('http://cdn/f1.m3u8#Ch%20One');
    expect(loaded.title).toBe('Ch One');
    expect(loaded.type).toBe('Live');
    const streams = await famelackScraper.loadLinks('http://cdn/f1.m3u8#Ch%20One');
    expect(streams[0]?.type).toBe('hls');
  });

  it('Viu: home / search / product-list load / playback+subs loadLinks', async () => {
    const main = await viuScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(2);
    const results = await viuScraper.search('viu');
    expect(results).toHaveLength(2);
    const series = await viuScraper.load('https://www.viu.com/load?type=series&id=s1');
    expect(series.episodes?.map((e) => e.episode)).toEqual([1, 2]);
    const streams = await viuScraper.loadLinks(JSON.stringify({ ccs: 'ccs1', pid: 'p1' }));
    expect(streams).toHaveLength(2);
    expect(streams[0]?.quality).toBe('720p');
    expect(streams[0]?.subtitles[0]?.url).toBe('http://cdn/v_ar.srt');
  });

  it('Wecima: sections / JSON search / ajax-season load / skip-path loadLinks', async () => {
    const main = await wecimaScraper.getMainPage?.(1);
    expect((main ?? []).length).toBe(6);
    const results = await wecimaScraper.search('w');
    expect(results).toHaveLength(2);
    expect(results.find((r) => r.type === 'TvSeries')?.url).toBe('https://wecima.ac/series/show-w2');
    const series = await wecimaScraper.load('https://wecima.ac/series/show-w2');
    expect(series.episodes?.[0]?.season).toBe(3);
    expect(series.episodes?.[0]?.episode).toBe(1);
    const streams = await wecimaScraper.loadLinks('https://wecima.ac/w/e1');
    expect(streams).toEqual([]);
  });
});
