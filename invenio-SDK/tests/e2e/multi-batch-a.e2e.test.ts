import { describe, it, expect } from 'vitest';
import { Invenio } from '../../src/index.js';

// Batch A (sports) live smoke tests. Run with `npm run test:e2e` only.
describe('multi batch A live search', () => {
  it(
    'BasketballReplays returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Lakers', provider: 'BasketballReplays' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  it(
    'Footballia returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Arsenal', provider: 'Footballia' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  it(
    'Footreplays returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Arsenal', provider: 'Footreplays' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  it(
    'WatchWrestling returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'WrestleMania', provider: 'WatchWrestling' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  // f1fullraces.com is unreachable (DNS/connect timeout as of 2026-10-07).
  it.skip('F1Fullraces returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Monaco', provider: 'F1Fullraces' });
    expect(r.length).toBeGreaterThan(0);
  });

  // fullraces.com answers 403 to non-browser traffic (WAF) as of 2026-10-07.
  it.skip('FullRaces returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Monaco', provider: 'FullRaces' });
    expect(r.length).toBeGreaterThan(0);
  });
});
