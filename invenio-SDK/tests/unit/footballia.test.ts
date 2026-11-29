import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { footballiaScraper } from '../../src/providers/Multi/Footballia.js';

const VIDEO_URL = 'https://cdn.footballia.net/match123.mp4';
const VIDEO_B64 = Buffer.from(VIDEO_URL).toString('base64');

const CATEGORY_HTML = `<html><body>
<ul class="pagination"><li><a>1</a></li><li><a>2</a></li></ul>
<div class="search-results"><div class="tab-content"><table><tbody>
<tr><td class="playing_date hidden-xs">2024-05-01</td>
<td><span class="logo"><img src="/img/t.png"/></span>
<div class="hidden-md hidden-lg"><a href="/matches/abc">Arsenal vs Chelsea</a></div></td></tr>
</tbody></table></div></div>
</body></html>`;

const TEAM_PAGE_HTML = `<html><body>
<div class="search-results"><div class="tab-content"><table><tbody>
<tr><td class="playing_date hidden-xs">2024-04-01</td>
<td><div class="hidden-md hidden-lg"><a href="/matches/def">Arsenal vs Spurs</a></div></td></tr>
</tbody></table></div></div>
</body></html>`;

const LOAD_HTML = `<html><head>
<meta property="og:image" content="/img/og.jpg"/>
<meta property="og:description" content="Historic match"/>
</head><body>
<h1>Arsenal vs Chelsea 2024</h1>
<div class="extra"><span class="C"><a>2024</a></span></div>
<script>var x = new Video("${VIDEO_B64}");</script>
</body></html>`;

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();

  nock('https://footballia.net').get('/search_by_team').query(true).reply(200, [{ name: 'Arsenal', slug: 'arsenal' }]).persist();
  nock('https://footballia.net').get('/tr/teams/arsenal').query(true).reply(200, TEAM_PAGE_HTML).persist();
  nock('https://footballia.net').get('/tr/matches').reply(200, CATEGORY_HTML).persist();
  nock('https://footballia.net').get('/tr/matches').query(true).reply(200, CATEGORY_HTML).persist();
  nock('https://footballia.net').get('/matches/abc').reply(200, LOAD_HTML).persist();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('footballiaScraper', () => {
  it('has the expected class id and Live type', () => {
    expect(footballiaScraper.id).toBe('Footballia');
    expect(footballiaScraper.language).toBe('en');
    expect(footballiaScraper.types).toEqual(['Live']);
  });

  it('getMainPage parses match rows with dates', async () => {
    const results = await footballiaScraper.getMainPage!();
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Arsenal vs Chelsea - 2024-05-01');
    expect(results[0].url).toBe('https://footballia.net/matches/abc');
    expect(results[0].provider).toBe('Footballia');
  });

  it('search resolves teams then match rows', async () => {
    const results = await footballiaScraper.search('arsenal');
    expect(results).toHaveLength(1);
    expect(results[0].name).toBe('Arsenal vs Spurs - 2024-04-01');
  });

  it('load base64-decodes the Video() payload', async () => {
    const loaded = await footballiaScraper.load('https://footballia.net/matches/abc');
    expect(loaded.title).toBe('Arsenal vs Chelsea 2024');
    expect(loaded.year).toBe(2024);
    expect(loaded.data).toBe(VIDEO_URL);
    expect(loaded.type).toBe('Live');
  });

  it('loadLinks returns the direct video as mp4', async () => {
    const streams = await footballiaScraper.loadLinks(VIDEO_URL);
    expect(streams).toHaveLength(1);
    expect(streams[0].url).toBe(VIDEO_URL);
    expect(streams[0].type).toBe('mp4');
    expect(streams[0].provider).toBe('Footballia');
  });
});
