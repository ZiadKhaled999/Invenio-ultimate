import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';
import { temelScraper } from '../../src/providers/Multi/Temel.js';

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

describe('temelScraper', () => {
  it('has the expected class id, tr language and Movie type', () => {
    expect(temelScraper.id).toBe('Temel');
    expect(temelScraper.language).toBe('tr');
    expect(temelScraper.types).toEqual(['Movie']);
  });

  it('getMainPage returns [] for the stub (no site configured)', async () => {
    await expect(temelScraper.getMainPage!()).resolves.toEqual([]);
  });

  it('search returns [] without hitting the network', async () => {
    await expect(temelScraper.search('film')).resolves.toEqual([]);
  });

  it('load throws an informative stub error', async () => {
    await expect(temelScraper.load('https:///film/x')).rejects.toThrow('stub');
  });

  it('loadLinks returns []', async () => {
    await expect(temelScraper.loadLinks('{}')).resolves.toEqual([]);
  });
});
