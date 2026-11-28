import { describe, it, expect, vi, afterEach } from 'vitest';
import { DebugObserver } from '../../../src/debug/observer.js';
import { ProviderRouter } from '../../../src/core/ProviderRouter.js';
import type { ProviderScraper } from '../../../src/types/index.js';

function fakeScraper(id: string, search: ProviderScraper['search']): ProviderScraper {
  return {
    id,
    name: id,
    language: 'en',
    types: ['Movie'],
    search,
    load: () => Promise.reject(new Error('not implemented')),
    loadLinks: () => Promise.reject(new Error('not implemented')),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DebugObserver', () => {
  it('collects attempts and prints a summary', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const observer = new DebugObserver();

    observer.onSearchStart('Inception', 3);
    observer.onProviderAttempt({
      providerId: 'A',
      providerName: 'A',
      phase: 'search',
      startedAtMs: 0,
      durationMs: 10,
      status: 'ok',
      resultCount: 2,
    });
    observer.onProviderAttempt({
      providerId: 'B',
      providerName: 'B',
      phase: 'search',
      startedAtMs: 0,
      durationMs: 5,
      status: 'empty',
    });
    observer.onProviderAttempt({
      providerId: 'C',
      providerName: 'C',
      phase: 'search',
      startedAtMs: 0,
      durationMs: 8000,
      status: 'timeout',
    });
    observer.onSearchEnd('Inception', 2, 100);

    expect(observer.getAttempts()).toHaveLength(3);
    const summary = logSpy.mock.calls.at(-1)?.[0] as string;
    expect(summary).toContain('1 ok, 1 empty, 1 failed, 0 skipped');
  });

  it('resets attempts on a new search', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const observer = new DebugObserver();
    observer.onSearchStart('a', 1);
    observer.onProviderAttempt({
      providerId: 'A',
      providerName: 'A',
      phase: 'search',
      startedAtMs: 0,
      durationMs: 1,
      status: 'ok',
      resultCount: 1,
    });
    observer.onSearchStart('b', 1);
    expect(observer.getAttempts()).toHaveLength(0);
  });
});

describe('ProviderRouter observer', () => {
  it('reports ok/empty/error attempts without changing results', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const observer = new DebugObserver();
    const router = new ProviderRouter(
      {
        ok: fakeScraper('ok', () =>
          Promise.resolve([
            { name: 'M', url: 'https://x/1', provider: 'ok', providerName: 'ok', type: 'Movie' },
          ])
        ),
        empty: fakeScraper('empty', () => Promise.resolve([])),
        boom: fakeScraper('boom', () => Promise.reject(new Error('site down'))),
      },
      { observer }
    );

    const results = await router.searchAll('q');
    expect(results).toHaveLength(1);

    const attempts = observer.getAttempts();
    expect(attempts).toHaveLength(3);
    expect(attempts.find((a) => a.providerId === 'ok')?.status).toBe('ok');
    expect(attempts.find((a) => a.providerId === 'empty')?.status).toBe('empty');
    const failed = attempts.find((a) => a.providerId === 'boom');
    expect(failed?.status).toBe('error');
    expect(failed?.error).toContain('site down');
  });

  it('works without an observer (default silent-drop behavior)', async () => {
    const router = new ProviderRouter({
      boom: fakeScraper('boom', () => Promise.reject(new Error('site down'))),
    });
    await expect(router.searchAll('q')).resolves.toEqual([]);
  });
});
