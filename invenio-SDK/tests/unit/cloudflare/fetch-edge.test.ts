import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from 'vitest';
import nock from 'nock';

vi.mock('../../../src/cloudflare/capability.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/cloudflare/capability.js')>();
  return { ...actual, CLOUDFLARE_CAPABILITY: 'unsupported' };
});

import { cfFetch } from '../../../src/cloudflare/fetch.js';
import { CloudflareUnsupportedError } from '../../../src/cloudflare/errors.js';

describe('cfFetch on unsupported runtimes', () => {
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

  it('throws CloudflareUnsupportedError instead of solving', async () => {
    await expect(cfFetch('https://protected.example/page')).rejects.toBeInstanceOf(
      CloudflareUnsupportedError,
    );
  });
});
