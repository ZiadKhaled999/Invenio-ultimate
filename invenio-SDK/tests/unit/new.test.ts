import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { newScraper } from '../../src/providers/Multi/New.js';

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

describe('newScraper', () => {
  it('has the expected class id, en language and Movie type', () => {
    expect(newScraper.id).toBe('New');
    expect(newScraper.language).toBe('en');
    expect(newScraper.types).toEqual(['Movie']);
  });

  it('search returns [] (no usable mainUrl)', async () => {
    const results = await newScraper.search('foo');
    expect(results).toEqual([]);
  });

  it('getMainPage returns [] (no usable mainUrl)', async () => {
    const results = await newScraper.getMainPage!();
    expect(results).toEqual([]);
  });

  it('load throws an informative stub error', async () => {
    await expect(newScraper.load('https://example.com/x')).rejects.toThrow(
      '[New] provider is a stub (mainUrl "https://")'
    );
  });

  it('loadLinks returns [] (template TODO extracts nothing)', async () => {
    const streams = await newScraper.loadLinks('https://example.com/x');
    expect(streams).toEqual([]);
  });
});
