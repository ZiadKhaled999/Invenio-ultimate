import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import nock from 'nock';
import { streamtapeExtractor } from '../../src/extractors/streamtape.js';
import { doodstreamExtractor } from '../../src/extractors/doodstream.js';
import { filemoonExtractor } from '../../src/extractors/filemoon.js';
import { voeExtractor } from '../../src/extractors/voe.js';
import { vidhideExtractor } from '../../src/extractors/vidhide.js';
import { vidmolyExtractor } from '../../src/extractors/vidmoly.js';
import { streamwishExtractor } from '../../src/extractors/streamwish.js';
import {
  extractStream,
  findExtractor,
  UnsupportedHostError,
  EXTRACTORS,
} from '../../src/extractors/index.js';

// ---------------------------------------------------------------------------
// URLs under test. Embed host and CDN/final host are distinct where the
// implementation distinguishes them (streamtape, dood).
// ---------------------------------------------------------------------------
const STREAMTAPE_URL = 'https://streamtape.com/e/abc123';
const STREAMTAPE_NOLINK_URL = 'https://streamtape.com/e/nolink123';
const STREAMTAPE_VIDEO_PATH = '/get_video';
const STREAMTAPE_FINAL_URL = 'https://cdn.streamtape.com/video.mp4';

const DOOD_URL = 'https://dood.watch/e/abc123';
const DOOD_NOLINK_URL = 'https://dood.watch/e/nolink123';
const DOOD_PASS_PATH = '/pass_md5/abcdef123';
const DOOD_FINAL_URL = 'https://dood.host/d/xyz123';

const DOOD_PLAYMOGO_URL = 'https://playmogo.com/e/abc123';
const DOOD_PLAYMOGO_HTML = `<html><body><script>$.get('/pass_md5/abcdef123', function(data){ var u = data; });</script></body></html>`;

const FILEMOON_URL = 'https://filemoon.sx/e/abc123';
const FILEMOON_NOLINK_URL = 'https://filemoon.sx/e/nolink123';
const FILEMOON_FILE_URL = 'https://filemoon.sx/v/abc/master.m3u8';

const VOE_URL = 'https://voe.sx/e/abc123';
const VOE_BAD_URL = 'https://voe.sx/e/bad123';
// Base64 of 'https://voe.sx/v/video.m3u8'
const VOE_B64 = 'aHR0cHM6Ly92b2Uuc3gvdi92aWRlby5tM3U4';
const VOE_FINAL_URL = 'https://voe.sx/v/video.m3u8';

const VIDHIDE_URL = 'https://vidhidepro.com/e/abc123';
const VIDHIDE_HLS_URL = 'https://vidhidepro.com/v/1.m3u8';
const VIDHIDE_MP4_URL = 'https://vidhidepro.com/v/1_480.mp4';

const VIDMOLY_URL = 'https://vidmoly.to/embed/abc123';
const VIDMOLY_NOLINK_URL = 'https://vidmoly.to/embed/nolink';
const VIDMOLY_M3U8_URL = 'https://h-vidmoly-com.master.m3u8';
const VIDMOLY_HTML = `<html><body><script>var sources = ["${VIDMOLY_M3U8_URL}"];</script></body></html>`;
const VIDMOLY_NOFILE_HTML = `<html><body><p>No video here</p></body></html>`;

const STREAMWISH_URL = 'https://streamwish.to/e/abc123';
const STREAMWISH_NOLINK_URL = 'https://streamwish.to/e/nolink';
const STREAMWISH_M3U8_URL = 'https://streamwish.com/streams/abc123/master.m3u8';
const STREAMWISH_HTML = `<html><body><script>eval(function(p,a,c,k,e,d){return 'var file="${STREAMWISH_M3U8_URL}";';});</script></body></html>`;
const STREAMWISH_NOFILE_HTML = `<html><body><p>No video here</p></body></html>`;

const UNKNOWN_URL = 'https://example.com/video/123';

const STREAMTAPE_HTML = `<html><body><div id="robotlink">...</div><script>document.getElementById('robotlink').innerHTML = "//streamtape.com/get_video?id=abc&token=xyz"</script></body></html>`;
const STREAMTAPE_NOLINK_HTML = `<html><body><p>No video here</p></body></html>`;

const DOOD_HTML = `<html><body><script>$.get('/pass_md5/abcdef123', function(data){ var u = data; });</script></body></html>`;
const DOOD_NOLINK_HTML = `<html><body><p>No video here</p></body></html>`;

const FILEMOON_HTML = `<html><body><script>var player={sources:[{file:"https://filemoon.sx/v/abc/master.m3u8"}]};</script></body></html>`;
const FILEMOON_NOFILE_HTML = `<html><body><p>No sources here</p></body></html>`;

const VOE_HTML = `<html><body><script>var cfg={"source":"${VOE_B64}"};</script></body></html>`;
const VOE_GARBAGE_HTML = `<html><body><script>var cfg={"source":"%%%NOT-BASE64%%%"};</script></body></html>`;

const VIDHIDE_HTML = `<html><body><script>var player={sources:[{file:"https://vidhidepro.com/v/1.m3u8",label:"720p"},{file:"https://vidhidepro.com/v/1_480.mp4",label:"480p"}]};</script></body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  // ---- Streamtape ----
  nock('https://streamtape.com').get('/e/abc123').reply(200, STREAMTAPE_HTML).persist();
  nock('https://streamtape.com')
    .get('/e/nolink123')
    .reply(200, STREAMTAPE_NOLINK_HTML)
    .persist();
  // get_video requested with maxRedirects: 0 — implementation reads Location.
  nock('https://streamtape.com')
    .get(STREAMTAPE_VIDEO_PATH)
    .query(true)
    .reply(302, '', { Location: STREAMTAPE_FINAL_URL })
    .persist();
  nock('http://streamtape.com')
    .get(STREAMTAPE_VIDEO_PATH)
    .query(true)
    .reply(302, '', { Location: STREAMTAPE_FINAL_URL })
    .persist();
  // Robustness: if an implementation follows the redirect, the target exists.
  nock('https://cdn.streamtape.com').get('/video.mp4').reply(200, 'videodata').persist();

  // ---- Doodstream ----
  nock('https://dood.watch').get('/e/abc123').reply(200, DOOD_HTML).persist();
  nock('https://dood.watch').get('/e/nolink123').reply(200, DOOD_NOLINK_HTML).persist();
  nock('https://dood.watch').get(DOOD_PASS_PATH).reply(200, DOOD_FINAL_URL).persist();
  nock('http://dood.watch').get(DOOD_PASS_PATH).reply(200, DOOD_FINAL_URL).persist();

  // ---- PlayMogo (Doodstream alias) ----
  nock('https://playmogo.com').get('/e/abc123').reply(200, DOOD_PLAYMOGO_HTML).persist();
  nock('https://playmogo.com').get(DOOD_PASS_PATH).reply(200, DOOD_FINAL_URL).persist();

  // ---- Filemoon ----
  nock('https://filemoon.sx').get('/e/abc123').reply(200, FILEMOON_HTML).persist();
  nock('https://filemoon.sx').get('/e/nolink123').reply(200, FILEMOON_NOFILE_HTML).persist();

  // ---- Voe ----
  nock('https://voe.sx').get('/e/abc123').reply(200, VOE_HTML).persist();
  nock('https://voe.sx').get('/e/bad123').reply(200, VOE_GARBAGE_HTML).persist();

  // ---- Vidhide ----
  nock('https://vidhidepro.com').get('/e/abc123').reply(200, VIDHIDE_HTML).persist();

  // ---- Vidmoly ----
  nock('https://vidmoly.to').get('/embed/abc123').reply(200, VIDMOLY_HTML).persist();
  nock('https://vidmoly.to').get('/embed/nolink').reply(200, VIDMOLY_NOFILE_HTML).persist();

  // ---- StreamWish ----
  nock('https://streamwish.to').get('/e/abc123').reply(200, STREAMWISH_HTML).persist();
  nock('https://streamwish.to').get('/e/nolink').reply(200, STREAMWISH_NOFILE_HTML).persist();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('matchesUrl', () => {
  it('streamtape matches a streamtape URL', () => {
    expect(streamtapeExtractor.matchesUrl(STREAMTAPE_URL)).toBe(true);
  });
  it('streamtape rejects a non-streamtape URL', () => {
    expect(streamtapeExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });

  it('doodstream matches a dood URL', () => {
    expect(doodstreamExtractor.matchesUrl(DOOD_URL)).toBe(true);
  });
  it('doodstream rejects a non-dood URL', () => {
    expect(doodstreamExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });

  it('doodstream matches a playmogo URL (alias)', () => {
    expect(doodstreamExtractor.matchesUrl(DOOD_PLAYMOGO_URL)).toBe(true);
  });

  it('filemoon matches a filemoon URL', () => {
    expect(filemoonExtractor.matchesUrl(FILEMOON_URL)).toBe(true);
  });
  it('filemoon rejects a non-filemoon URL', () => {
    expect(filemoonExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });

  it('voe matches a voe URL', () => {
    expect(voeExtractor.matchesUrl(VOE_URL)).toBe(true);
  });
  it('voe rejects a non-voe URL', () => {
    expect(voeExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });

  it('vidhide matches a vidhide URL', () => {
    expect(vidhideExtractor.matchesUrl(VIDHIDE_URL)).toBe(true);
  });
  it('vidhide rejects a non-vidhide URL', () => {
    expect(vidhideExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });

  it('vidmoly matches a vidmoly URL', () => {
    expect(vidmolyExtractor.matchesUrl(VIDMOLY_URL)).toBe(true);
  });
  it('vidmoly rejects a non-vidmoly URL', () => {
    expect(vidmolyExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });

  it('streamwish matches a streamwish URL', () => {
    expect(streamwishExtractor.matchesUrl(STREAMWISH_URL)).toBe(true);
  });
  it('streamwish rejects a non-streamwish URL', () => {
    expect(streamwishExtractor.matchesUrl(UNKNOWN_URL)).toBe(false);
  });
});

describe('extractor registry', () => {
  it('EXTRACTORS has length 10', () => {
    expect(EXTRACTORS).toHaveLength(10);
  });

  it('findExtractor routes a streamtape URL to Streamtape', () => {
    expect(findExtractor(STREAMTAPE_URL)?.name.toLowerCase()).toContain('streamtape');
  });
  it('findExtractor routes a dood URL to Doodstream', () => {
    expect(findExtractor(DOOD_URL)?.name.toLowerCase()).toContain('dood');
  });

  it('findExtractor routes a playmogo URL to Doodstream (alias)', () => {
    expect(findExtractor(DOOD_PLAYMOGO_URL)?.name.toLowerCase()).toContain('dood');
  });
  it('findExtractor routes a filemoon URL to Filemoon', () => {
    expect(findExtractor(FILEMOON_URL)?.name.toLowerCase()).toContain('filemoon');
  });
  it('findExtractor routes a voe URL to Voe', () => {
    expect(findExtractor(VOE_URL)?.name.toLowerCase()).toContain('voe');
  });
  it('findExtractor routes a vidhide URL to Vidhide', () => {
    expect(findExtractor(VIDHIDE_URL)?.name.toLowerCase()).toContain('vidhide');
  });

  it('findExtractor routes a vidmoly URL to Vidmoly', () => {
    expect(findExtractor(VIDMOLY_URL)?.name.toLowerCase()).toContain('vidmoly');
  });

  it('findExtractor routes a streamwish URL to StreamWish', () => {
    expect(findExtractor(STREAMWISH_URL)?.name.toLowerCase()).toContain('streamwish');
  });

  it('findExtractor returns undefined for an unknown host', () => {
    expect(findExtractor(UNKNOWN_URL)).toBeUndefined();
  });

  it('extractStream rejects with UnsupportedHostError for an unknown host', async () => {
    await expect(extractStream(UNKNOWN_URL)).rejects.toThrow(UnsupportedHostError);
  });
});

describe('streamtapeExtractor.extract', () => {
  it('resolves the robotlink get_video redirect to 1 mp4 result', async () => {
    const results = await streamtapeExtractor.extract(STREAMTAPE_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('mp4');
    expect(results[0].url).toBe(STREAMTAPE_FINAL_URL);
    expect(results[0].provider.toLowerCase()).toContain('streamtape');
  });

  it('rejects with /no video link/ when the page has no robotlink', async () => {
    await expect(streamtapeExtractor.extract(STREAMTAPE_NOLINK_URL)).rejects.toThrow(
      /no video link/i,
    );
  });
});

describe('doodstreamExtractor.extract', () => {
  it('resolves pass_md5 to 1 mp4 result on the dood host', async () => {
    const results = await doodstreamExtractor.extract(DOOD_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('mp4');
    expect(results[0].url.startsWith('https://dood.host')).toBe(true);
    expect(results[0].provider.toLowerCase()).toContain('dood');
  });

  it('resolves pass_md5 to 1 mp4 result on playmogo.com (alias)', async () => {
    const results = await doodstreamExtractor.extract(DOOD_PLAYMOGO_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('mp4');
    expect(results[0].url.startsWith('https://dood.host')).toBe(true);
    expect(results[0].provider.toLowerCase()).toContain('dood');
  });

  it('rejects when the page has no pass_md5 path', async () => {
    await expect(doodstreamExtractor.extract(DOOD_NOLINK_URL)).rejects.toThrow();
  });
});

describe('filemoonExtractor.extract', () => {
  it('resolves sources file to 1 hls result', async () => {
    const results = await filemoonExtractor.extract(FILEMOON_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('hls');
    expect(results[0].url).toBe(FILEMOON_FILE_URL);
    expect(results[0].provider.toLowerCase()).toContain('filemoon');
  });

  it('rejects when the page has no file', async () => {
    await expect(filemoonExtractor.extract(FILEMOON_NOLINK_URL)).rejects.toThrow();
  });
});

describe('voeExtractor.extract', () => {
  it('decodes base64 source to 1 hls result', async () => {
    const results = await voeExtractor.extract(VOE_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('hls');
    expect(results[0].url).toBe(VOE_FINAL_URL);
    expect(results[0].provider.toLowerCase()).toContain('voe');
  });

  it('rejects on a garbage source value', async () => {
    await expect(voeExtractor.extract(VOE_BAD_URL)).rejects.toThrow();
  });
});

describe('vidhideExtractor.extract', () => {
  it('resolves 2 sources to 720p hls + 480p mp4', async () => {
    const results = await vidhideExtractor.extract(VIDHIDE_URL);
    expect(results).toHaveLength(2);

    const hls = results.find((r) => r.url === VIDHIDE_HLS_URL);
    const mp4 = results.find((r) => r.url === VIDHIDE_MP4_URL);
    expect(hls).toBeDefined();
    expect(mp4).toBeDefined();
    expect(hls!.type).toBe('hls');
    expect(mp4!.type).toBe('mp4');
    expect(hls!.quality.toLowerCase()).toContain('720');
    expect(mp4!.quality.toLowerCase()).toContain('480');
    for (const r of results) {
      expect(r.provider.toLowerCase()).toContain('vidhide');
    }
  });
});

describe('vidmolyExtractor.extract', () => {
  it('resolves m3u8 URL from embed page to 1 hls result', async () => {
    const results = await vidmolyExtractor.extract(VIDMOLY_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('hls');
    expect(results[0].url).toBe(VIDMOLY_M3U8_URL);
    expect(results[0].provider.toLowerCase()).toContain('vidmoly');
  });

  it('rejects when the page has no m3u8', async () => {
    await expect(vidmolyExtractor.extract(VIDMOLY_NOLINK_URL)).rejects.toThrow();
  });
});

describe('streamwishExtractor.extract', () => {
  it('unpacks P.A.C.K.E.R and extracts m3u8 to 1 hls result', async () => {
    const results = await streamwishExtractor.extract(STREAMWISH_URL);
    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('hls');
    expect(results[0].url).toBe(STREAMWISH_M3U8_URL);
    expect(results[0].provider.toLowerCase()).toContain('streamwish');
  });

  it('rejects when the page has no m3u8 even after unpacking', async () => {
    await expect(streamwishExtractor.extract(STREAMWISH_NOLINK_URL)).rejects.toThrow();
  });
});
