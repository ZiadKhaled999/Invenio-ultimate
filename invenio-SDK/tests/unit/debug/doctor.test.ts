import { describe, it, expect } from 'vitest';
import { runDoctor } from '../../../src/debug/doctor.js';
import type { MediaResult, ProviderScraper } from '../../../src/types/index.js';

function fakeScraper(
  id: string,
  overrides: Partial<ProviderScraper> & { search: ProviderScraper['search'] }
): ProviderScraper {
  return {
    name: id,
    language: 'en',
    types: ['Movie'],
    load: () => Promise.reject(new Error('not implemented')),
    loadLinks: () => Promise.reject(new Error('not implemented')),
    ...overrides,
    id,
  };
}

function hit(id: string): MediaResult {
  return { name: 'M', url: `https://x/${id}`, provider: id, providerName: id, type: 'Movie' };
}

describe('runDoctor', () => {
  it('reports ok / empty / error per provider', async () => {
    const reports = await runDoctor(
      {
        ok: fakeScraper('ok', { search: () => Promise.resolve([hit('ok')]) }),
        empty: fakeScraper('empty', { search: () => Promise.resolve([]) }),
        boom: fakeScraper('boom', { search: () => Promise.reject(new Error('site down')) }),
      },
      'Inception'
    );

    expect(reports).toHaveLength(3);
    expect(reports.find((r) => r.providerId === 'ok')).toMatchObject({
      status: 'ok',
      resultCount: 1,
    });
    expect(reports.find((r) => r.providerId === 'empty')?.status).toBe('empty');
    const boom = reports.find((r) => r.providerId === 'boom');
    expect(boom?.status).toBe('error');
    expect(boom?.error).toContain('site down');
  });

  it('reports timeout for hanging providers', async () => {
    const reports = await runDoctor(
      {
        slow: fakeScraper('slow', { search: () => new Promise<never>(() => undefined) }),
      },
      'Inception',
      50
    );
    expect(reports[0].status).toBe('timeout');
  });

  it('passes through the requiresCloudflare flag on Node', async () => {
    const reports = await runDoctor(
      {
        cf: fakeScraper('cf', {
          requiresCloudflare: true,
          search: () => Promise.resolve([hit('cf')]),
        }),
      },
      'q'
    );
    // On Node (capability 'full') the CF provider runs normally.
    expect(reports[0].requiresCloudflare).toBe(true);
    expect(reports[0].status).toBe('ok');
  });

  it('filters by content type when types are given', async () => {
    const reports = await runDoctor(
      {
        movie: fakeScraper('movie', { search: () => Promise.resolve([hit('movie')]) }),
        live: fakeScraper('live', {
          types: ['Live'],
          search: () => Promise.resolve([hit('live')]),
        }),
      },
      'q',
      8000,
      { types: ['Movie'] }
    );
    expect(reports.map((r) => r.providerId)).toEqual(['movie']);
  });

  it('keeps registry order under concurrency', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const scrapers = Object.fromEntries(
      ids.map((id, i) => [
        id,
        fakeScraper(id, {
          // Later providers resolve faster — order must still match input.
          search: () =>
            new Promise<MediaResult[]>((resolve) =>
              setTimeout(() => resolve([hit(id)]), (ids.length - i) * 10)
            ),
        }),
      ])
    );
    const reports = await runDoctor(scrapers, 'q', 8000, { concurrency: 3 });
    expect(reports.map((r) => r.providerId)).toEqual(ids);
    expect(reports.every((r) => r.status === 'ok')).toBe(true);
  });
});
