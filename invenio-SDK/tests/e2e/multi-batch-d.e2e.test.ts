import { describe, it, expect } from 'vitest';
import { Invenio } from '../../src/index.js';

// Batch D (long-tail multi) live smoke tests. Run with `npm run test:e2e` only.
describe('multi batch D live search', () => {
  it('DocumentaryArea returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'planet', provider: 'DocumentaryArea' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('Dubbindo returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Naruto', provider: 'Dubbindo' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('Esheaq returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    // Arabic catalogue: query in Arabic.
    const r = await sdk.search({ query: 'فيلم', provider: 'Esheaq' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('Flixlatam returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'amor', provider: 'Flixlatam' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('DoramasLatinoX returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Amor', provider: 'DoramasLatinoX' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('IWTO returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    // Search is served from a GitHub-hosted static index, not the site.
    const r = await sdk.search({ query: 'The Office', provider: 'IWTO' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  // kisskh.id answers HTTP 200 on / but every /api/* endpoint answers HTTP 451
  // "Unavailable For Legal Reasons" (Cloudflare geo-block) to curl + Node as of 2026-10-07.
  it.skip('KissKH returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Moonlight', provider: 'KissKH' });
    expect(r.length).toBeGreaterThan(0);
  });

  // New.kt is an unfilled template stub (mainUrl = "https://") — pre-blocked.
  it.skip('New returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Test', provider: 'New' });
    expect(r.length).toBeGreaterThan(0);
  });

  it('OKRU returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    // Russian catalogue: query in Russian.
    const r = await sdk.search({ query: 'фильм', provider: 'OKRU' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('SuperCartoons returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Tom', provider: 'SuperCartoons' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  it('TVGarden returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    // Search sweeps countries alphabetically with a 25-country cap, so the
    // query must match early-alphabet catalogues (e.g. AE 'Ajman TV').
    const r = await sdk.search({ query: 'TV', provider: 'TVGarden' });
    expect(r.length).toBeGreaterThan(0);
  }, 30000);

  // tokybook.com is NXDOMAIN (bare + www) and "temporarily closing" per press as of 2026-10-07.
  it.skip('Tokybook returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'Harry Potter', provider: 'Tokybook' });
    expect(r.length).toBeGreaterThan(0);
  });

  // XtreamIPTV needs a user-supplied server URL + credentials by design — pre-blocked.
  it.skip('XtreamIPTV returns results', async () => {
    const sdk = new Invenio({ timeout: 15000 });
    const r = await sdk.search({ query: 'News', provider: 'XtreamIPTV' });
    expect(r.length).toBeGreaterThan(0);
  });
});
