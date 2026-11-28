import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';

const { mockGhostFetch, mockGhostFetchCleanup } = vi.hoisted(() => {
  return { mockGhostFetch: vi.fn(), mockGhostFetchCleanup: vi.fn() };
});

vi.mock('ghostfetch', () => ({
  ghostFetch: mockGhostFetch,
  ghostFetchCleanup: mockGhostFetchCleanup,
}));

import { cfFetch, cfFetchCleanup } from '../../../src/cloudflare/fetch.js';
import { cfCookies } from '../../../src/cloudflare/cookies.js';

function ghostResponse(body: string, setCookies: string[] = []) {
  return {
    status: 200,
    statusText: 'OK',
    headers: new Map([['content-type', 'text/html']]),
    text: async () => body,
    setCookies,
  };
}

describe('cfFetch (ghostfetch-backed)', () => {
  beforeEach(() => {
    nock.cleanAll();
    nock.disableNetConnect();
    vi.clearAllMocks();
    cfCookies.clear();
    mockGhostFetch.mockResolvedValue(ghostResponse('<html>real</html>', ['cf_clearance=tok123; Path=/']));
  });

  afterEach(() => {
    nock.cleanAll();
  });

  afterAll(() => {
    nock.enableNetConnect();
  });

  it('calls ghostFetch with the Chrome_131 profile and returns an Axios-shaped response', async () => {
    const res = await cfFetch('https://protected.example/page');
    expect(mockGhostFetch).toHaveBeenCalledTimes(1);
    expect(mockGhostFetch.mock.calls[0][0]).toBe('https://protected.example/page');
    expect(mockGhostFetch.mock.calls[0][1]).toMatchObject({ browser: 'Chrome_131' });
    expect(res.status).toBe(200);
    expect(res.data).toBe('<html>real</html>');
    expect(res.headers).toMatchObject({ 'content-type': 'text/html' });
  });

  it('syncs observed Set-Cookie values into the shared jar', async () => {
    await cfFetch('https://protected.example/page');
    expect(cfCookies.get('protected.example')).toMatchObject({ cf_clearance: 'tok123' });
  });

  it('uses axios, not ghostFetch, when skipCloudflare is true', async () => {
    nock('https://plain.example').get('/p').query(true).reply(200, 'plain body').persist();
    const res = await cfFetch('https://plain.example/p', { skipCloudflare: true });
    expect(mockGhostFetch).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.data).toBe('plain body');
  });

  it('cfFetchCleanup resolves without throwing', async () => {
    await expect(cfFetchCleanup()).resolves.toBeUndefined();
  });
});
