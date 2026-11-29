import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { xtreamIPTVScraper } from '../../src/providers/Multi/XtreamIPTV.js';

beforeEach(() => {
  nock.cleanAll();
  nock.disableNetConnect();
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.enableNetConnect();
});

describe('xtreamIPTVScraper', () => {
  it('has the expected class id, en language and Live type', () => {
    expect(xtreamIPTVScraper.id).toBe('XtreamIPTV');
    expect(xtreamIPTVScraper.language).toBe('en');
    expect(xtreamIPTVScraper.types).toEqual(['Live']);
  });

  it('search returns [] (needs user-supplied server triple)', async () => {
    const results = await xtreamIPTVScraper.search('foo');
    expect(results).toEqual([]);
  });

  it('getMainPage returns [] (needs user-supplied server triple)', async () => {
    const results = await xtreamIPTVScraper.getMainPage!();
    expect(results).toEqual([]);
  });

  it('load throws an informative missing-server error', async () => {
    await expect(xtreamIPTVScraper.load('{}')).rejects.toThrow(
      '[XtreamIPTV] requires a user-supplied Xtream server'
    );
  });

  it('loadLinks throws an informative missing-server error', async () => {
    await expect(xtreamIPTVScraper.loadLinks('{}')).rejects.toThrow('XTREAM_URL');
  });
});
