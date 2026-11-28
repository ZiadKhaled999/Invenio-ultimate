import { describe, it, expect } from 'vitest';
import { Invenio } from '../../src/index.js';

// Batch B (anime) live smoke tests. Run with `npm run test:e2e` only.
describe('multi batch B live search', () => {
  it(
    'AnimeAV returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Naruto', provider: 'AnimeAV' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  it(
    'AnimeWorld returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Naruto', provider: 'AnimeWorld' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  // animejara.com answers HTTP 403 to Node/TLS fingerprints on all pages
  // (curl succeeds; axios fails) — bot-mitigation WAF as of 2026-10-07.
  it.skip('Animejara returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Naruto', provider: 'Animejara' });
    expect(r.length).toBeGreaterThan(0);
  });

  it(
    'Nekokun returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'One Piece', provider: 'Nekokun' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  it(
    'Subsplease returns results',
    async () => {
      const sdk = new Invenio({ timeout: 15000 });
      const r = await sdk.search({ query: 'Solo Leveling', provider: 'Subsplease' });
      expect(r.length).toBeGreaterThan(0);
    },
    30000,
  );

  // animeyt.cc answers HTTP 403 to plain requests (Cloudflare, needs solver) as of 2026-10-07.
  it.skip('AnimeYTX returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Naruto', provider: 'AnimeYTX' });
    expect(r.length).toBeGreaterThan(0);
  });
});
